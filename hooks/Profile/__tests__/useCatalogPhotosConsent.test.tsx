jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);
jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: mockT }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));
jest.mock("../../../store/profile-context", () => ({
  useProfile: () => ({ profile: mockProfile, updateProfile: mockUpdateProfile }),
}));
jest.mock("../../../services/bottomSheet", () => ({ BottomSheet: { show: jest.fn() } }));
jest.mock("../../../services/analytics", () => ({ track: jest.fn() }));
jest.mock("../../../services/errors", () => ({
  hasShownErrorThisSession: () => mockErrorShown,
}));
jest.mock("../../useApiError", () => ({
  useApiError: () => ({ showErrorToast: mockShowErrorToast }),
}));
// When the sheet may appear is promptMoment's business, covered by the review
// prompt's suite; here the editor closes when a test says so.
jest.mock("../../../services/promptMoment", () => ({
  currentRoute: () => mockRoute,
  promptAfterLeaving: (...args: unknown[]) => mockPromptAfterLeaving(...args),
}));

import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, renderHook } from "@testing-library/react-native";

import { useCatalogPhotosConsent } from "../useCatalogPhotosConsent";
import { BottomSheet } from "../../../services/bottomSheet";
import { track } from "../../../services/analytics";
import { E2E_IOS_PROFILE_ID } from "../../../util/e2eAccounts";

type MockProfile = { user: number; private?: boolean; catalog_photos?: boolean | null };

const mockT = (key: string) => key;
const mockUpdateProfile = jest.fn();
const mockShowErrorToast = jest.fn();
const mockPromptAfterLeaving = jest.fn();
const mockShow = BottomSheet.show as jest.Mock;
let mockProfile: MockProfile | null;
let mockRoute: { key: string; name: string } | undefined;
let mockErrorShown = false;

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  mockProfile = { user: 42, catalog_photos: null };
  mockRoute = { key: "editor-1", name: "ObservationEditor" };
  mockErrorShown = false;
  mockUpdateProfile.mockResolvedValue(undefined);
  mockPromptAfterLeaving.mockImplementation((_key: string, ask: () => void) => {
    ask();
    return true;
  });
});

const setup = async () => (await renderHook(() => useCatalogPhotosConsent())).result;

const saveWithPhoto = async () => {
  const result = await setup();
  await act(async () => {
    await result.current.askAfterPhotos();
  });
};

describe("after a photo is saved", () => {
  it("asks once the editor is gone, and stores a yes", async () => {
    await saveWithPhoto();

    expect(mockPromptAfterLeaving).toHaveBeenCalledWith("editor-1", expect.any(Function));
    expect(mockShow).toHaveBeenCalledTimes(1);
    await act(async () => mockShow.mock.calls[0][0].onConfirm());

    expect(mockUpdateProfile).toHaveBeenCalledWith({ catalog_photos: true });
    expect(track).toHaveBeenCalledWith("catalog_photos_answered", {
      answer: "yes",
      source: "after_photo",
    });
  });

  it("stores a no as an answer too", async () => {
    await saveWithPhoto();
    await act(async () => mockShow.mock.calls[0][0].onCancel());
    expect(mockUpdateProfile).toHaveBeenCalledWith({ catalog_photos: false });
  });

  // Swiped away: nothing is stored in the profile, and the sheet has had its
  // one chance.
  it("does not come back after being left without an answer", async () => {
    await saveWithPhoto();
    await saveWithPhoto();
    expect(mockShow).toHaveBeenCalledTimes(1);
    expect(mockUpdateProfile).not.toHaveBeenCalled();
  });

  it("keeps its chance when another question took the moment", async () => {
    mockPromptAfterLeaving.mockReturnValueOnce(false);
    await saveWithPhoto();
    expect(mockShow).not.toHaveBeenCalled();

    await saveWithPhoto();
    expect(mockShow).toHaveBeenCalledTimes(1);
  });

  it("keeps its chance when something has just failed", async () => {
    mockErrorShown = true;
    await saveWithPhoto();
    expect(mockShow).not.toHaveBeenCalled();

    mockErrorShown = false;
    await saveWithPhoto();
    expect(mockShow).toHaveBeenCalledTimes(1);
  });

  it.each<[string, () => void]>([
    ["already said yes", () => (mockProfile = { user: 42, catalog_photos: true })],
    ["already said no", () => (mockProfile = { user: 42, catalog_photos: false })],
    ["has a private profile", () => (mockProfile = { user: 42, private: true })],
    ["is an e2e account", () => (mockProfile = { user: E2E_IOS_PROFILE_ID })],
    ["has no profile loaded", () => (mockProfile = null)],
    ["is in the onboarding", () => (mockRoute = { key: "o", name: "Onboarding" })],
    ["has no screen to leave", () => (mockRoute = undefined)],
  ])("does not ask someone who %s", async (_who, arrange) => {
    arrange();
    await saveWithPhoto();
    expect(mockPromptAfterLeaving).not.toHaveBeenCalled();
  });
});

describe("needsAnswer", () => {
  it.each<[MockProfile | null, boolean]>([
    [{ user: 42 }, true],
    [{ user: 42, catalog_photos: null }, true],
    [{ user: 42, catalog_photos: false }, false],
    [{ user: 42, catalog_photos: true }, false],
    [{ user: 42, private: true }, false],
    [null, false],
  ])("%j -> %s", async (profile, expected) => {
    mockProfile = profile;
    expect((await setup()).current.needsAnswer).toBe(expected);
  });
});

it("reports an answer that could not be saved", async () => {
  const error = new Error("server said no");
  mockUpdateProfile.mockRejectedValue(error);
  const result = await setup();

  await act(async () => {
    await result.current.answer(true, "collection");
  });
  expect(mockShowErrorToast).toHaveBeenCalledWith(error, "catalogPhotosConsent");
});
