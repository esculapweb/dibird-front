jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts ? `${key}:${JSON.stringify(opts)}` : key,
  }),
}));
jest.mock("../../services/bottomSheet", () => ({
  BottomSheet: { show: jest.fn(), hide: jest.fn() },
}));
jest.mock("../../services/api", () => ({ saveTokens: jest.fn() }));
jest.mock("../../util/helpers", () => ({
  formatDateLong: (iso: string) => {
    const d = new Date(iso);
    return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
  },
}));
jest.mock("../../util/auth", () => ({
  restoreAccount: jest.fn(),
  getPendingDeletion: jest.fn(),
}));
jest.mock("../useApiError", () => ({
  useApiError: () => ({ showErrorToast: mockShowErrorToast }),
}));

import { renderHook } from "@testing-library/react-native";

import { BottomSheet } from "../../services/bottomSheet";
import { saveTokens } from "../../services/api";
import { getPendingDeletion, restoreAccount } from "../../util/auth";
import { useAccountRestore } from "../useAccountRestore";

const mockShowErrorToast = jest.fn();
const show = BottomSheet.show as jest.Mock;
const hide = BottomSheet.hide as jest.Mock;
const save = saveTokens as jest.Mock;
const restore = restoreAccount as jest.Mock;

const offer = async () => {
  (getPendingDeletion as jest.Mock).mockReturnValue({
    restoreToken: "signed",
    deletionDate: "2027-01-28",
  });
  const { result } = await renderHook(() => useAccountRestore());
  return result.current(new Error("409"));
};

beforeEach(() => jest.clearAllMocks());

it("leaves any other error to the caller", async () => {
  (getPendingDeletion as jest.Mock).mockReturnValue(null);
  const { result } = await renderHook(() => useAccountRestore());

  expect(result.current(new Error("wrong password"))).toBe(false);
  expect(show).not.toHaveBeenCalled();
});

it("offers to restore the account and names the day it is erased", async () => {
  expect(await offer()).toBe(true);

  const sheet = show.mock.calls[0][0];
  expect(sheet.title).toBe("restore_account_title");
  // Not the 27th: a bare "2027-01-28" is UTC midnight, which is still the day
  // before in the Americas.
  expect(sheet.description).toContain("2027-1-28");
  expect(restore).not.toHaveBeenCalled();
});

// saveTokens swaps AuthStack for AppStack; a sheet still open at that moment
// loses its closing animation and hangs above the app.
it("closes the sheet before the tokens switch the navigator", async () => {
  const tokens = { access: "a", refresh: "r" };
  restore.mockResolvedValue(tokens);
  await offer();

  await show.mock.calls[0][0].onConfirm();

  expect(restore).toHaveBeenCalledWith("signed");
  expect(save).toHaveBeenCalledWith(tokens);
  expect(hide.mock.invocationCallOrder[0]).toBeLessThan(
    save.mock.invocationCallOrder[0],
  );
});

it("does not sign in when the server refuses, and shows its reason", async () => {
  const refusal = { response: { data: { detail: "sign in again" } } };
  restore.mockRejectedValue(refusal);
  await offer();
  const { onConfirm, onError } = show.mock.calls[0][0];

  await expect(onConfirm()).rejects.toBe(refusal);
  expect(save).not.toHaveBeenCalled();

  onError(refusal);
  const extractor = mockShowErrorToast.mock.calls[0][2];
  expect(extractor(refusal)).toEqual({
    title: "restore_account_failed",
    message: "sign in again",
  });
});
