import "react-native-gesture-handler/jestSetup";

// Gesture Handler 3 asks worklets for the UI runtime right after import, and
// there is none under jest: the plain worklets implementation throws from a
// setImmediate and takes the whole suite down.
jest.mock(
  "react-native-gesture-handler/lib/module/handlers/gestures/installUIRuntimeBindings",
  () => ({ installUIRuntimeBindings: jest.fn() }),
);

jest.mock("@react-native-firebase/analytics", () => ({
  getAnalytics: jest.fn(() => ({})),
  setAnalyticsCollectionEnabled: jest.fn(async () => {}),
  logEvent: jest.fn(async () => {}),
  setUserId: jest.fn(async () => {}),
  setUserProperties: jest.fn(async () => {}),
  resetAnalyticsData: jest.fn(async () => {}),
}));

jest.mock("@sentry/react-native", () => ({
  wrap: (component) => component,
  captureException: jest.fn(),
  captureMessage: jest.fn(),
  addBreadcrumb: jest.fn(),
  init: jest.fn(),
}));

// A TurboModule with no JS fallback: importing it at all throws under jest.
// MapL uses it, and MapL now sits behind every place dropdown (the picker's map
// view in SelectListModal), so any screen with one would need a local mock.
jest.mock("@react-native-clipboard/clipboard", () => ({ setString: jest.fn() }));

// Same story: requireNativeModule throws at import without the native side,
// and the diary screen imports the voice checklist (Notion #291). Off by
// default — a screen test sees no microphone button; useSpeechInput's own test
// mocks the module with events.
jest.mock("expo-speech-recognition", () => ({
  ExpoSpeechRecognitionModule: {
    isRecognitionAvailable: jest.fn(() => false),
    supportsOnDeviceRecognition: jest.fn(() => false),
    requestPermissionsAsync: jest.fn(async () => ({ granted: false, canAskAgain: false })),
    start: jest.fn(),
    stop: jest.fn(),
    abort: jest.fn(),
  },
  useSpeechRecognitionEvent: jest.fn(),
}));

// EAS Observe (Notion #437) is a native module too. Its components are reduced
// to pass-throughs: ObserveNavigationProvider would otherwise insist on a real
// container ref, and screen tests mock navigationRef with a bare object.
jest.mock("expo-observe", () => {
  const ObserveRoot = ({ children }) => children;
  ObserveRoot.wrap = (Component) => Component;
  return {
    Observe: {
      configure: jest.fn(),
      setConsent: jest.fn(async () => {}),
      markInteractive: jest.fn(),
      logEvent: jest.fn(),
      reportError: jest.fn(),
      setGlobalAttributes: jest.fn(),
    },
    ObserveRoot,
    ObserveErrorBoundary: ({ children }) => children,
    ObserveInteractiveMarker: () => null,
    useObserve: () => ({ markInteractive: jest.fn() }),
  };
});
jest.mock("expo-observe/integrations/react-navigation", () => ({
  ObserveNavigationProvider: ({ children }) => children,
}));

jest.mock("./services/db/client", () => ({
  db: {},
  sqliteDb: {},
  runMigrations: jest.fn(async () => {}),
}));
