// The query and the one-time announcement of new levels. A real QueryClient:
// what matters is that the mark survives until the server has been told, and
// that everything is asked again after that.
jest.mock("../../store/language-context", () => ({
  useLanguage: () => ({ language: mockLanguage }),
}));
jest.mock("../../store/profile-context", () => ({
  useProfile: () => ({ profile: mockProfile }),
}));
jest.mock("../../util/fetches", () => ({
  fetchAchievements: jest.fn(),
  markAchievementsSeen: jest.fn(),
  setMainGoal: jest.fn(),
}));
jest.mock("../useApiError", () => ({
  useApiError: () => ({ showErrorToast: mockShowErrorToast }),
}));
jest.mock("../../services/analytics", () => ({ track: jest.fn() }));
jest.mock("../../services/errors", () => ({ logError: jest.fn() }));

import { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react-native";

import { track } from "../../services/analytics";
import { logError } from "../../services/errors";
import {
  fetchAchievements,
  markAchievementsSeen,
  setMainGoal,
} from "../../util/fetches";
import { Achievement } from "../../types";
import {
  resetAnnouncedAchievements,
  useAchievements,
  useSetMainGoal,
  useTakeNewAchievements,
} from "../useAchievements";

const mockShowErrorToast = jest.fn();
let mockLanguage = "en";
let mockProfile: { user: number } | null = { user: 1 };
let queryClient: QueryClient;

const level = (code: string, is_new = true): Achievement => ({
  code,
  chain: code.split(":")[0],
  level: Number(code.split(":")[1]),
  title: code,
  achieved_at: "2026-05-10T00:00:00Z",
  is_new,
});

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
);

beforeEach(() => {
  jest.clearAllMocks();
  resetAnnouncedAchievements();
  mockLanguage = "en";
  mockProfile = { user: 1 };
  queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity },
      // Or a finished mutation's timer keeps jest from exiting.
      mutations: { gcTime: Infinity },
    },
  });
  (markAchievementsSeen as jest.Mock).mockResolvedValue(undefined);
  (fetchAchievements as jest.Mock).mockResolvedValue({
    goals: [],
    nearest: null,
    achieved: [],
  });
});

afterEach(() => queryClient.clear());

it("asks again in another language: the texts are the server's", async () => {
  const { rerender } = await renderHook(() => useAchievements(), { wrapper });
  await waitFor(() => expect(fetchAchievements).toHaveBeenCalledTimes(1));

  mockLanguage = "ru";
  await rerender(undefined);
  await waitFor(() => expect(fetchAchievements).toHaveBeenCalledTimes(2));
});

it("returns the new levels once, tells the server and refetches", async () => {
  const invalidate = jest.spyOn(queryClient, "invalidateQueries");
  const { result } = await renderHook(() => useTakeNewAchievements(), { wrapper });
  const achieved = [level("species:10"), level("species:1", false)];

  let fresh: Achievement[] = [];
  await act(async () => {
    fresh = result.current(achieved);
  });

  expect(fresh.map((item) => item.code)).toEqual(["species:10"]);
  expect(markAchievementsSeen).toHaveBeenCalledWith(["species:10"]);
  expect(track).toHaveBeenCalledWith("achievement_earned", {
    chain: "species",
    level: 10,
  });
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ["Achievements"] });

  // The same cached answer again, e.g. the screen opened after the toast.
  expect(result.current(achieved)).toEqual([]);
  expect(markAchievementsSeen).toHaveBeenCalledTimes(1);
});

it("offline: not repeated in this session, and nothing is thrown", async () => {
  (markAchievementsSeen as jest.Mock).mockRejectedValue(new Error("offline"));
  const { result } = await renderHook(() => useTakeNewAchievements(), { wrapper });

  await act(async () => {
    expect(result.current([level("species:10")])).toHaveLength(1);
  });
  expect(logError).toHaveBeenCalled();
  expect(result.current([level("species:10")])).toEqual([]);
});

it("another account on the same phone gets its own", async () => {
  const { result, rerender } = await renderHook(() => useTakeNewAchievements(), {
    wrapper,
  });
  await act(async () => {
    result.current([level("species:10")]);
  });

  mockProfile = { user: 2 };
  await rerender(undefined);
  await act(async () => {
    expect(result.current([level("species:10")])).toHaveLength(1);
  });
});

it("waits for the profile", async () => {
  mockProfile = null;
  const { result } = await renderHook(() => useTakeNewAchievements(), { wrapper });
  expect(result.current([level("species:10")])).toEqual([]);
  expect(result.current(undefined)).toEqual([]);
  expect(markAchievementsSeen).not.toHaveBeenCalled();
});

describe("the goal for the main screen", () => {
  const cached = (main_goal: string) => ({
    goals: [],
    nearest: null,
    main_goal,
    achieved: [],
  });
  const choiceIn = (language: string) =>
    queryClient.getQueryData<{ main_goal: string }>(["Achievements", language])
      ?.main_goal;

  beforeEach(() => {
    queryClient.setQueryData(["Achievements", "en"], cached("auto"));
    queryClient.setQueryData(["Achievements", "ru"], cached("auto"));
  });

  it("changes at once, in every language, and is asked again after", async () => {
    let answer = () => {};
    (setMainGoal as jest.Mock).mockReturnValue(
      new Promise<void>((resolve) => (answer = resolve)),
    );
    const invalidate = jest.spyOn(queryClient, "invalidateQueries");
    const { result } = await renderHook(() => useSetMainGoal(), { wrapper });

    await act(async () => result.current.mutate("families"));
    expect(choiceIn("en")).toBe("families");
    expect(choiceIn("ru")).toBe("families");
    expect((setMainGoal as jest.Mock).mock.calls[0][0]).toBe("families");
    expect(invalidate).not.toHaveBeenCalled();

    await act(async () => answer());
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["Achievements"] });
    expect(track).toHaveBeenCalledWith("main_goal_chosen", { goal: "families" });
  });

  it("is taken back with a toast when the server has not got it", async () => {
    (setMainGoal as jest.Mock).mockRejectedValue(new Error("offline"));
    const { result } = await renderHook(() => useSetMainGoal(), { wrapper });

    await act(async () => result.current.mutate("none"));
    await waitFor(() => expect(mockShowErrorToast).toHaveBeenCalledTimes(1));
    expect(choiceIn("en")).toBe("auto");
    expect(choiceIn("ru")).toBe("auto");
    expect(track).not.toHaveBeenCalled();
  });
});
