import AsyncStorage from "@react-native-async-storage/async-storage";
import * as AppleAuthentication from "expo-apple-authentication";
import { GoogleSignin } from "@react-native-google-signin/google-signin";
import * as Sentry from "@sentry/react-native";

import api, {
  saveTokens,
  clearTokens,
  getRefreshToken,
  LOGOUT_REQUEST_TIMEOUT_MS,
} from "../services/api";
import { track } from "../services/analytics";
import { markOnboardingPending, markProfileReviewPending } from "./storageHelper";
import { Config } from "../constants/config";
import { AppError } from "../types";
import { logError } from "../services/errors";

const post = async (url: string, data: unknown) => {
  try {
    const response = await api.post(url, data, { withCredentials: false });
    return response?.data;
  } catch (e) {
    logError(e, "AUTH API ERROR");
    throw e;
  }
};

export const Login = async (email: string, password: string) => {
  const { access, refresh } = await post("/api-auth/login/", {
    email,
    password,
  });

  await saveTokens({
    access,
    refresh,
  });

  track("login", { method: "email" });

  return access;
};

/**
 * What a sign-in into an account that is waiting to be erased is refused with
 * (409, AccountPendingDeletion on the backend). The credentials were right, so
 * the answer carries a token that cancels the deletion.
 */
export interface PendingDeletion {
  restoreToken: string;
  // The day the data is erased, "YYYY-MM-DD".
  deletionDate: string;
}

export const getPendingDeletion = (error: unknown): PendingDeletion | null => {
  const data = (error as AppError | undefined)?.response?.data;
  if (data?.code !== "account_pending_deletion" || !data.restore_token)
    return null;
  return {
    restoreToken: data.restore_token,
    deletionDate: data.deletion_date ?? "",
  };
};

/**
 * Cancel the deletion. Returns the tokens instead of saving them: saveTokens
 * swaps the navigator, and the caller has a sheet to close before that.
 */
export const restoreAccount = async (
  token: string,
): Promise<{ access: string; refresh: string }> => {
  const { access, refresh } = await post("/myapi/account/restore/", { token });
  return { access, refresh };
};

export const CreateUser = async (
  email: string,
  password: string,
  username: string,
) => {
  const data = await post("/api-auth/registration/?agree_terms=1", {
    email,
    username,
    password1: password,
    password2: password,
    agree_terms: true,
  });
  // There is no token here yet: the email has to be confirmed, and the person
  // comes back to the app through the `Login` screen. The flag lies in
  // AsyncStorage and survives this path — otherwise the onboarding would only
  // reach Apple/Google users.
  await markOnboardingPending();
  await markProfileReviewPending();
  track("sign_up", { method: "email" });
  return data;
};

/**
 * Ask for a password-reset letter.
 *
 * Answers 200 for an unknown address too — the server deliberately does not
 * say whether an account exists, so the screen can only ever report "sent".
 */
export const requestPasswordReset = async (email: string) => {
  await post("/api-auth/password/reset/", { email });
};

/**
 * Finish the reset with the pair carried by the link from the letter.
 *
 * `uid`/`token` are the two halves of the last path segment — linking.ts
 * splits it, because the token itself contains a dash.
 */
export const confirmPasswordReset = async ({
  uid,
  token,
  password,
}: {
  uid: string;
  token: string;
  password: string;
}) => {
  await post("/api-auth/password/reset/confirm/", {
    uid,
    token,
    new_password1: password,
    new_password2: password,
  });
};

/**
 * Change (or, for a social-only account, set) the password.
 *
 * `oldPassword` is required of everyone who has one and rejected for everyone
 * who has not — the backend drops the field for an account with no usable
 * password (CustomPasswordChangeSerializer), so sending it there would be a
 * 400. The caller decides by `profile.has_usable_password`.
 */
export const changePassword = async ({
  oldPassword,
  password,
}: {
  oldPassword?: string;
  password: string;
}) => {
  await post("/api-auth/password/change/", {
    ...(oldPassword ? { old_password: oldPassword } : {}),
    new_password1: password,
    new_password2: password,
  });
};

/** Send the account-confirmation letter again. */
export const resendVerificationEmail = async (email: string) => {
  await post("/api-auth/registration/resend-email/", { email });
};

export const Logout = async (onLogoutCallback: () => void) => {
  try {
    let refresh: string | null = null;
    try {
      refresh = await getRefreshToken();
    } catch {}

    if (refresh) {
      try {
        await api.post(
          "/api-auth/logout/",
          { refresh },
          { timeout: LOGOUT_REQUEST_TIMEOUT_MS },
        );
      } catch (e) {
        const err = e as AppError;
        if (err.response?.status !== 401) logError(err, "Logout request");
      }
    }
  } finally {
    try {
      await GoogleSignin.signOut();
    } catch (e) {
      logError(e, "GoogleSignin.signOut");
    }
    try {
      await clearTokens();
    } catch (e) {
      logError(e, "clearTokens");
    }
    try {
      await AsyncStorage.multiRemove([
        "profile",
        "filters",
        "sorting",
        // "global" holds the filter values, "filters_inited" the flag that says
        // they have already been seeded from the profile — they must go
        // together, otherwise the next login finds no filters but a flag saying
        // they were set, and initGlobalFilters() leaves the user on "all
        // countries, all time". AppStack's onLogout callback wipes both via
        // resetFilters(), but it is only registered once AppNavigator mounts:
        // a session killed by a failed token refresh during the splash screen
        // (another device rotated the refresh token) never reaches it.
        "global",
        "filters_inited",
      ]);
    } catch (e) {
      logError(e, "AsyncStorage.multiRemove");
    }

    if (typeof onLogoutCallback === "function") onLogoutCallback();
  }
};

export const initGoogleSignIn = () => {
  GoogleSignin.configure({
    webClientId: Config.googleWebClientId,
    iosClientId: Config.googleIosClientId,
    offlineAccess: false,
    scopes: ["profile", "email"],
  });
};

/**
 * Everything Google-side of a sign-in: the SDK dialog and the two tokens.
 *
 * Split out of LoginWithGoogle so that connecting a provider to an account
 * that is already signed in (connectGoogle) can reuse it — the difference
 * between the two flows is only which endpoint the tokens go to, and that
 * `LoginWithGoogle` drops the current session first while a connect must keep
 * it.
 *
 * Returns null, not an error, when the person backs out of the dialog or the
 * device has no usable Play Services: neither is a failure to report.
 */
const getGoogleTokens = async (): Promise<{
  idToken: string;
  accessToken: string;
} | null> => {
  try {
    await GoogleSignin.hasPlayServices({
      showPlayServicesUpdateDialog: true,
    });
  } catch (e) {
    Sentry.captureException(e, {
      tags: { auth_provider: "google" },
      extra: { step: "hasPlayServices" },
    });
    return null;
  }

  const userInfo = await GoogleSignin.signIn();

  if (!userInfo?.data) {
    return null;
  }

  const tokens = await GoogleSignin.getTokens();

  const idToken = userInfo.data.idToken;
  const accessToken = tokens.accessToken;

  if (!idToken || !accessToken) {
    throw new Error("Google: missing tokens");
  }

  return { idToken, accessToken };
};

/**
 * The Apple half of a sign-in — same split, same reason, as for Google.
 *
 * Besides the identity token both callers send `authorizationCode`: the backend
 * trades it for the token it has to revoke when the account is deleted (an App
 * Store requirement, myapi/services/apple_tokens.py). It works once and lives
 * for five minutes, so it cannot be sent later.
 */
const getAppleCredential = () =>
  AppleAuthentication.signInAsync({
    requestedScopes: [
      AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
      AppleAuthentication.AppleAuthenticationScope.EMAIL,
    ],
  });

export const LoginWithGoogle = async () => {
  try {
    Sentry.addBreadcrumb({
      category: "auth",
      message: "Google sign in started",
      level: "info",
    });

    const googleTokens = await getGoogleTokens();

    if (!googleTokens) {
      return null;
    }

    const { idToken, accessToken } = googleTokens;

    await clearTokens();

    Sentry.addBreadcrumb({
      category: "auth",
      message: "Sending Google tokens to backend",
      level: "info",
    });

    const result = await post("/auth/google/?agree_terms=1", {
      access_token: accessToken,
      id_token: idToken,
    });

    const { access, refresh, is_new_user } = result;

    // Strictly before `saveTokens`: that one switches the auth context from the
    // inside (`notifyTokenUpdate` → `authenticate` in store/auth-context.tsx), and
    // `OnboardingProvider` reads the flag on `isAuthenticated` turning true and
    // makes no second attempt. Written afterwards, it would not reach the disk by
    // the time of the read, and the newcomer would land straight on the dashboard.
    if (is_new_user) {
      await markOnboardingPending();
      await markProfileReviewPending();
    }

    await saveTokens({ access, refresh });

    const eventName = is_new_user ? "sign_up" : "login";

    track(eventName, { method: "google" });

    Sentry.addBreadcrumb({
      category: "auth",
      message: `Google auth success: ${eventName}`,
      level: "info",
    });

    return access;
  } catch (e) {
    const error = e as AppError;

    // A timeout, a lost connection or a 5xx of the backend call is the
    // interceptor's to report (services/api.ts), which it already did — or
    // deliberately skipped while offline. Capturing it here too put every such
    // failure into Sentry twice, the second copy as a separate issue titled with
    // the localized toast text ("Сервер долго отвечает", REACT-NATIVE-H). What
    // remains — Google SDK errors, missing tokens, a refused 400/401 — has no
    // other report.
    if (error.isTimeout || error.isNetworkError || error.isServerError) {
      throw error;
    }

    // Not a failure: the person is about to be offered their account back.
    if (getPendingDeletion(error)) throw error;

    Sentry.captureException(error, {
      tags: {
        auth_provider: "google",
      },
      extra: {
        message: error.message,
        status: error.response?.status,
        data: error.response?.data,
      },
    });

    throw error;
  }
};

export const LoginWithApple = async () => {
  const credential = await getAppleCredential();

  const { identityToken, authorizationCode, fullName } = credential;
  if (!identityToken) throw new Error("Apple: no identity_token");

  const { access, refresh, is_new_user } = await post(
    "/auth/apple/?agree_terms=1",
    {
      access_token: identityToken,
      id_token: identityToken,
      code: authorizationCode ?? undefined,
      first_name: fullName?.givenName ?? "",
      last_name: fullName?.familyName ?? "",
    },
  );

  // See the comment in LoginWithGoogle: the flag has to reach the disk before
  // saveTokens switches the auth context.
  if (is_new_user) {
    await markOnboardingPending();
    await markProfileReviewPending();
  }
  await saveTokens({ access, refresh });
  const eventName = is_new_user ? "sign_up" : "login";
  track(eventName, { method: "apple" });
  return access;
};

/**
 * Attach Google to the account that is already signed in.
 *
 * No `agree_terms` here, unlike the sign-in endpoints: the terms were accepted
 * when the account was created, and the backend skips that gate entirely for a
 * connect (CustomSocialAccountAdapter.pre_social_login).
 *
 * Returns false when the person backed out of the provider's dialog — the
 * screen shows nothing in that case.
 */
export const connectGoogle = async () => {
  // Sign out of Google first, or the SDK hands back the session already on the
  // device without showing a picker — and "connect a different account" would
  // silently re-attach the very account that is connected already.
  try {
    await GoogleSignin.signOut();
  } catch (e) {
    logError(e, "GoogleSignin.signOut");
  }

  const tokens = await getGoogleTokens();
  if (!tokens) return false;

  await post("/auth/google/connect/", {
    access_token: tokens.accessToken,
    id_token: tokens.idToken,
  });

  return true;
};

/** Attach Apple to the account that is already signed in. */
export const connectApple = async () => {
  const { identityToken, authorizationCode, fullName } =
    await getAppleCredential();
  if (!identityToken) throw new Error("Apple: no identity_token");

  await post("/auth/apple/connect/", {
    access_token: identityToken,
    id_token: identityToken,
    code: authorizationCode ?? undefined,
    first_name: fullName?.givenName ?? "",
    last_name: fullName?.familyName ?? "",
  });

  return true;
};
