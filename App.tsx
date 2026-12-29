import { useState, useEffect, ReactNode, useRef } from "react";
import "react-native-gesture-handler";
import "react-native-reanimated";
import { StatusBar } from "expo-status-bar";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import Navigation from "./navigation/Navigation";
import "./services/i18n";
import { QueryClientProvider } from "@tanstack/react-query";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import * as Sentry from "@sentry/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import * as Notifications from "expo-notifications";

import AuthContextProvider, { useAuth } from "./store/auth-context";
import { ProfileProvider } from "./store/profile-context";
import { AlertSettingsProvider } from "./store/alert-settings-context";
import { OnboardingProvider } from "./store/onboarding-context";
import { FiltersProvider } from "./store/filters-context";
import { LocationProvider } from "./store/location-context";
import { LanguageProvider } from "./store/language-context";
import { ThemeProvider, useTheme } from "./store/theme-context";
import KeyboardAwareToast from "./components/ui/KeyboardAwareToast";
import { initGoogleSignIn } from "./util/auth";
import { runMigrations } from "./services/db/client";
import GlobalBottomSheet from "./components/Providers/GlobalBottomSheet";
import CustomSplash from "./components/ui/CustomSplash";
import { initSentry } from "./services/sentry";
import { initObserve } from "./services/observe";
import { ObserveRoot } from "expo-observe";
import { usePushNotifications } from "./hooks/usePushNotifications";
import { useLocation } from "./store/location-context";
import { useLanguage } from "./store/language-context";
import { useAlertSettings } from "./store/alert-settings-context";
import type { AlertSettingsPatch } from "./services/alertSettings";
import { distanceKm } from "./util/helpers";
import type { Coords } from "./types";
import { queryClient } from "./services/queryClient";
import { restoreQueryCache, startPersistingQueryCache } from "./services/queryPersist";
import { useObservationSync } from "./hooks/Observation/useObservationSync";
import { useDiarySync } from "./hooks/Diary/useDiarySync";
import { usePlaceSync } from "./hooks/Place/usePlaceSync";
import { useNotificationSync } from "./hooks/Notification/useNotificationSync";
import { useSpeciesImagePrefetch } from "./hooks/useSpeciesImagePrefetch";
import { useAppUpdateNotifications } from "./hooks/useAppUpdateNotifications";
import {
  initAnalyticsConsent,
  useAnalyticsConsent,
} from "./services/analyticsConsent";
import AnalyticsConsentScreen from "./screens/AnalyticsConsentScreen";
import { incrementLaunchCount } from "./util/storageHelper";
import { checkForOtaUpdate } from "./services/otaUpdate";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

initSentry();
initObserve();

initGoogleSignIn();

const appInitPromise: Promise<void> = (async () => {
  // First: on an installation that predates the question Firebase starts in the
  // "on" state it remembers, and this is what switches it off. Never throws.
  await initAnalyticsConsent();

  try {
    await runMigrations();
  } catch (e) {
    Sentry.captureException(e, {
      tags: { context: "db-migrations" },
    });
    throw e;
  }

  try {
    // Hydrates the React Query cache from the previous session before the
    // splash screen hides, so the first-mounted screen paints from
    // last-known data instead of an empty cache — see services/queryPersist.ts.
    await restoreQueryCache();
  } catch (e) {
    Sentry.captureException(e, {
      tags: { context: "query-cache-restore" },
      level: "warning",
    });
  }
  startPersistingQueryCache();

  // Not awaited: it must not hold the splash screen.
  void incrementLaunchCount();

  await checkForOtaUpdate();
})();

const AuthConsumerWrapper = ({ children }: { children: ReactNode }) => {
  const { isAuthenticated, isInitializing } = useAuth();
  return (
    <ProfileProvider
      isAuthenticated={isAuthenticated}
      isInitializing={isInitializing}
    >
      <AlertSettingsProvider
        isAuthenticated={isAuthenticated}
        isInitializing={isInitializing}
      >
        <OnboardingProvider
          isAuthenticated={isAuthenticated}
          isInitializing={isInitializing}
        >
          {children}
        </OnboardingProvider>
      </AlertSettingsProvider>
    </ProfileProvider>
  );
};

// How far the stored point has to move before it is worth asking the geocoder
// for the country again. Closer than that it almost never changes, and every
// extra synchronous resolve is an external request under a rate limit.
const TERRITORY_RESOLVE_KM = 50;

const Root = () => {
  const { theme } = useTheme();
  const [splashFinished, setSplashFinished] = useState(false);
  const { isAuthenticated } = useAuth();
  const { locationCoords, requestLocation } = useLocation();
  const { language } = useLanguage();
  const { save, settings } = useAlertSettings();
  const didAutoSave = useRef(false);
  const analyticsConsent = useAnalyticsConsent();

  usePushNotifications(isAuthenticated);
  useObservationSync(isAuthenticated);
  useDiarySync(isAuthenticated);
  usePlaceSync(isAuthenticated);
  useNotificationSync(isAuthenticated);
  useSpeciesImagePrefetch(isAuthenticated);
  useAppUpdateNotifications(isAuthenticated);

  // Silently: signing in is no reason for a system dialog about location. For
  // those who already granted the permission nothing changes (there was no
  // dialog anyway), and on a fresh install it pops up where it starts to make
  // sense — on the alerts card, in the place editor, when sorting by distance.
  // The coordinates are needed by the effect below (lat/lon in the alert
  // settings), but on their own they are not a reason.
  useEffect(() => {
    if (!isAuthenticated) {
      didAutoSave.current = false;
      return;
    }
    requestLocation(undefined, { prompt: false });
  }, [isAuthenticated]);

  // The settings are awaited too: they decide whether to ask for a synchronous
  // country resolve, and with `null` that cannot be told.
  useEffect(() => {
    if (!locationCoords || !language || !isAuthenticated || !settings) return;
    if (didAutoSave.current) return;
    didAutoSave.current = true;

    const lat = Math.round(locationCoords[1] * 100) / 100;
    const lon = Math.round(locationCoords[0] * 100) / 100;

    // Only a reverse geocode of the coordinates sets the territory on the
    // settings, and in a plain PATCH the backend defers it to a background
    // task: the response comes back with the old territory, and the label of
    // "rare nearby" would only refresh on the next launch. `sync` is asked for
    // exactly where it changes something: there is no country yet, or the point
    // moved far enough that the country could have changed. Calling it on every
    // start is not an option — it is an external request to a geocoder with its
    // own rate limit.
    const known: Coords | null =
      settings.location_lat != null && settings.location_lon != null
        ? [settings.location_lon, settings.location_lat]
        : null;
    const needsTerritory =
      !settings.territory_data?.id ||
      !known ||
      distanceKm(known, [lon, lat]) > TERRITORY_RESOLVE_KM;

    save(
      { lat, lon, language } satisfies AlertSettingsPatch,
      needsTerritory,
    );
  }, [locationCoords, language, isAuthenticated, settings]);

  if (!splashFinished) {
    return (
      <CustomSplash
        onFinish={() => setSplashFinished(true)}
        waitFor={appInitPromise}
      />
    );
  }

  return (
    <>
      <StatusBar style={theme === "dark" ? "light" : "dark"} />
      <BottomSheetModalProvider>
        {/* Instead of the navigator, not above it: a screen mounted underneath
            would report its first events before there is an answer. A link or a
            push that started the app waits for the navigator as usual. */}
        {analyticsConsent === null ? <AnalyticsConsentScreen /> : <Navigation />}
        <GlobalBottomSheet />
      </BottomSheetModalProvider>
      {/* After the provider, not inside it: the provider draws the sheet in a
          portal above all of its children, so a toast in there stays hidden
          until the sheet closes — and a sheet that reports an error while open
          (the voice checklist) looks like it silently did nothing. */}
      <KeyboardAwareToast />
    </>
  );
};

const AppContent = () => {
  const { Colors } = useTheme();

  return (
    <GestureHandlerRootView
      style={{ flex: 1, backgroundColor: Colors.backgroundMain }}
    >
      <AuthConsumerWrapper>
        <FiltersProvider>
          <LocationProvider>
            <Root />
          </LocationProvider>
        </FiltersProvider>
      </AuthConsumerWrapper>
    </GestureHandlerRootView>
  );
};

export default Sentry.wrap(function App() {
  // No errorBoundaryFallback: a root boundary would replace React Native's
  // default crash behaviour that Sentry relies on. Render errors still reach
  // Observe through the global ErrorUtils handler, just without the component
  // stack. ObserveRoot is here for the time-to-first-render mark.
  return (
    <ObserveRoot>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <LanguageProvider>
            <ThemeProvider>
              <AuthContextProvider>
                <AppContent />
              </AuthContextProvider>
            </ThemeProvider>
          </LanguageProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </ObserveRoot>
  );
});
