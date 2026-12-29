import {
  createContext,
  useState,
  useEffect,
  useContext,
  useCallback,
  useRef,
  ReactNode,
} from "react";
import * as LocalAuthentication from "expo-local-authentication";
import * as SecureStore from "expo-secure-store";

import { setOnTokenUpdate } from "../services/authService";
import { Logout } from "../util/auth";
import { setOnUnauthorized } from "../services/api";
import i18n from "../services/i18n";
import { shouldUseBiometrics } from "../services/bio";
import { unregisterPushToken } from "../util/fetches";
import { logError } from "../services/errors";
import { prepareForSession } from "../services/localUserData";
import { cancelAllPlaceReminders } from "../services/placeReminders";
import { loadPushToken, clearPushToken } from "../util/storageHelper";

interface AuthContextType {
  token: string | null;
  isAuthenticated: boolean;
  isInitializing: boolean;
  authenticate: (access: string | null) => Promise<void>;
  logout: () => Promise<void>;
}

let onLogoutCallback: (() => void) | null = null;

export const setOnLogout = (fn: (() => void) | null) => {
  onLogoutCallback = fn;
};

const AuthContext = createContext<AuthContextType | null>(null);

export const AuthContextProvider = ({ children }: { children: ReactNode }) => {
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [isInitializing, setIsInitializing] = useState(true);

  const hasSessionRef = useRef(false);
  useEffect(() => {
    hasSessionRef.current = !!authToken;
  }, [authToken]);

  const authenticate = useCallback(async (access: string | null) => {
    // Only for a session that starts. A token refreshed within a running one
    // belongs to the same user, and waiting there could let a logout slip in
    // between and be undone by the setAuthToken below.
    if (access && !hasSessionRef.current) await prepareForSession(access);
    setAuthToken(access);
    if (access) await SecureStore.setItemAsync("access", access);
  }, []);

  const logout = useCallback(async () => {
    // The token registration stored, not a fresh getExpoPushTokenAsync: that
    // waits on APNs/FCM with no timeout and could hang logout for good (see
    // PUSH_TOKEN_KEY in util/storageHelper). No stored token means nothing was
    // registered, so there is nothing to unregister either.
    const pushToken = await loadPushToken();
    if (pushToken) {
      try {
        await unregisterPushToken(pushToken);
      } catch (e) {
        logError(e, "Unregister push token");
      } finally {
        // Cleared even on failure: once the session is gone it can no longer
        // be unregistered anyway, and the next login registers its own.
        await clearPushToken();
      }
    }

    await cancelAllPlaceReminders();

    try {
      await Logout(() => {
        setAuthToken(null);
        onLogoutCallback?.();
      });
    } catch (e) {
      logError(e, "Logout error");
      setAuthToken(null);
      onLogoutCallback?.();
    }
  }, []);

  useEffect(() => {
    const restoreToken = async () => {
      try {
        if (await shouldUseBiometrics()) {
          const res = await LocalAuthentication.authenticateAsync({
            promptMessage: i18n.t("unlock_message"),
            fallbackLabel: i18n.t("unlock_fallback"),
          });
          if (!res.success) {
            return;
          }
        }
        const storedToken = await SecureStore.getItemAsync("access");
        if (storedToken) {
          // The app may have been killed between saving this token and the
          // check in `authenticate`.
          await prepareForSession(storedToken);
          setAuthToken(storedToken);
        }
      } catch (e) {
        if (__DEV__) console.warn("SecureStore unavailable on restore:", e);
      } finally {
        setIsInitializing(false);
      }
    };

    restoreToken();
  }, []);

  useEffect(() => {
    setOnTokenUpdate(authenticate);
  }, [authenticate]);

  useEffect(() => {
    setOnUnauthorized(logout);
    return () => setOnUnauthorized(null);
  }, [logout]);

  const value = {
    token: authToken,
    isAuthenticated: !!authToken,
    isInitializing,
    authenticate: authenticate,
    logout: logout,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export default AuthContextProvider;

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context)
    throw new Error("AuthContext must be used within AuthContextProvider");
  return context;
};
