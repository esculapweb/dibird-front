const variants = {
  development: {
    name: "DiBird (Dev)",
    bundleIdentifier: "com.dibird.app.dev",
    icon: "./assets/icon-dev.png",
    googleServicesFile: "./GoogleService-Info.dev.plist",
  },
  preview: {
    name: "DiBird (Preview)",
    bundleIdentifier: "com.dibird.app.preview",
    icon: "./assets/icon-preview.png",
    googleServicesFile: "./GoogleService-Info.preview.plist",
  },
  production: {
    name: "DiBird",
    bundleIdentifier: "com.dibird.app",
    icon: "./assets/icon.png",
    googleServicesFile: "./GoogleService-Info.plist",
  },
};

const env = process.env.EXPO_PUBLIC_ENV ?? "production";
const variant = variants[env];

// A typo'd or unexpected EXPO_PUBLIC_ENV used to blow up further down with a
// bare "cannot read property 'name' of undefined". Fail here instead, naming
// the culprit — silently falling back to a variant would be worse: it can ship
// production bundle ids and Google services into a dev build.
if (!variant) {
  throw new Error(
    `Unknown EXPO_PUBLIC_ENV "${env}". Expected one of: ${Object.keys(
      variants,
    ).join(", ")}.`,
  );
}

// Web paths the app claims as App Links / Universal Links. Must stay in sync
// with linking.ts (what getStateFromPath can resolve) AND with the backend's
// /.well-known/apple-app-site-association — a path missing from either side
// opens in the browser instead of the app.
const APP_LINK_PATHS = [
  "/accounts/confirm-email/",
  // The link in the password-reset letter. The website's own reset *form*
  // (/accounts/password/reset/) is deliberately not claimed: someone who
  // reached that page in a browser should stay there.
  "/accounts/password/reset/key/",
  "/accounts/login/",
  "/accounts/signup/",
  "/my/",
  "/users/",
  // Legal pages — the same content the in-app StaticScreen renders.
  "/privacy/",
  "/terms/",
  // Countries catalogue and the two-country comparison.
  "/territory/",
  "/territory_compare/",
  // Taxonomy catalogue lists and the taxon detail pages.
  "/species/",
  "/extinct/",
  "/order/",
  "/family/",
  "/genus/",
];

// Purpose strings for voice input of species (Notion #291, expo-speech-recognition).
// One constant for every plugin that writes NSMicrophoneUsageDescription:
// expo-image-picker and expo-audio each write their own value (or, with
// `false`, delete the key and block RECORD_AUDIO), and the last plugin to run
// wins. The Russian copy is in LOCALES below.
const MICROPHONE_USAGE =
  "DiBird uses the microphone so you can dictate the names of the birds you see when your hands are busy, for example to add species to a checklist. It listens to your speech, not to birdsong.";
const SPEECH_RECOGNITION_USAGE =
  "DiBird uses speech recognition to turn the bird names you say into species in your observations and checklists.";
const FACE_ID_USAGE = "Used to sign in to DiBird using Face ID.";
const LOCATION_USAGE =
  "DiBird uses your location to send you push alerts when rare birds are spotted nearby (your approximate coordinates are stored on our servers), to sort birdwatching spots by distance, and to display them on the map.";
const PHOTO_LIBRARY_USAGE =
  "DiBird uses your photo library so you can attach photos to your birdwatching observations and select a profile picture. For example, you can add a photo of the bird you saw, or choose an image from your gallery to set or update your avatar.";

// iOS permission prompts per language: Expo writes them to
// <lang>.lproj/InfoPlist.strings and adds the files to the Xcode project. The
// own plugin that used to do this only wrote the files, so they never reached
// the app: Russian iPhones showed English prompts and the App Store listed
// English as the only language (Notion #526).
//
// A localized string wins over Info.plist, so a purpose string changed above
// has to be changed in Russian too. English reuses the constants; it is listed
// because the App Store takes the app's languages from the .lproj folders.
// No ASCII double quotes inside: Expo does not escape them.
const LOCALES = {
  en: {
    ios: {
      NSFaceIDUsageDescription: FACE_ID_USAGE,
      NSLocationWhenInUseUsageDescription: LOCATION_USAGE,
      NSMicrophoneUsageDescription: MICROPHONE_USAGE,
      NSPhotoLibraryUsageDescription: PHOTO_LIBRARY_USAGE,
      NSSpeechRecognitionUsageDescription: SPEECH_RECOGNITION_USAGE,
    },
  },
  ru: {
    ios: {
      NSFaceIDUsageDescription: "Нужно для входа в DiBird по Face ID.",
      NSLocationWhenInUseUsageDescription:
        "DiBird использует геолокацию, чтобы присылать уведомления о редких птицах поблизости (ваши примерные координаты хранятся на наших серверах), сортировать места наблюдений по расстоянию и показывать их на карте.",
      NSMicrophoneUsageDescription:
        "DiBird использует микрофон, чтобы вы могли надиктовывать названия увиденных птиц, когда руки заняты, — например, добавлять виды в чек-лист. Приложение слушает вашу речь, а не пение птиц.",
      NSPhotoLibraryUsageDescription:
        "DiBird использует медиатеку, чтобы вы могли прикреплять фото к наблюдениям и выбирать фото профиля. Например, можно добавить снимок увиденной птицы или выбрать изображение из галереи для аватара.",
      NSSpeechRecognitionUsageDescription:
        "DiBird использует распознавание речи, чтобы превращать произнесённые вами названия птиц в виды в наблюдениях и чек-листах.",
    },
  },
};

// linking.ts strips the locale prefix before matching, so every path also has
// a Russian twin on the site.
const LOCALIZED_APP_LINK_PATHS = APP_LINK_PATHS.flatMap((path) => [
  path,
  `/ru${path}`,
]);

export default {
  expo: {
    name: variant.name,
    slug: "dibird",
    owner: "esculapweb",
    version: "27.01.0",
    // Explicit "default" instead of omitting the key: without it the Android
    // config plugin leaves android:screenOrientation untouched, so a stale
    // "portrait" from an earlier prebuild would survive `prebuild --no-clean`.
    orientation: "default",
    scheme: "dibird",
    userInterfaceStyle: "automatic",
    icon: variant.icon,
    locales: LOCALES,
    updates: {
      fallbackToCacheTimeout: 0,
      url: "https://u.expo.dev/37f32021-5695-4c3a-a023-a5e8c07346ce",
    },
    ios: {
      bundleIdentifier: variant.bundleIdentifier,
      supportsTablet: true,
      requireFullScreen: true,
      associatedDomains: ["applinks:dibird.com"],
      googleServicesFile: variant.googleServicesFile,
      entitlements: {
        "aps-environment": env === "development" ? "development" : "production",
      },
      infoPlist: {
        NSFaceIDUsageDescription: FACE_ID_USAGE,
        NSLocationWhenInUseUsageDescription: LOCATION_USAGE,
        NSPhotoLibraryUsageDescription: PHOTO_LIBRARY_USAGE,
        ITSAppUsesNonExemptEncryption: false,
        LSApplicationQueriesSchemes: ["mailto"],
        UIBackgroundModes: ["fetch", "remote-notification"],
      },
      // Merged by prebuild into the app's PrivacyInfo.xcprivacy, on top of the
      // template's required-reason APIs. Pods declare what they collect on
      // their own (Sentry, expo-observe: crash, performance, diagnostics); this
      // list is what the app's own code sends — to our backend, to Firebase
      // Analytics (which gets our user ID via setAnalyticsUserId, hence
      // "linked") and the country Expo derives from Observe's dispatch IP, which
      // Expo's store-privacy-declarations page says to add here (OBSERVE_PLAN.md
      // §5). It must match the App Privacy questionnaire item for item — the
      // table is in STORE_RELEASE_STEPS.md §1 (Notion #502).
      //
      // One entry per type: mergePrivacyInfo unions the purposes of duplicate
      // entries but keeps Linked from the first, so Coarse Location is a single
      // linked entry (alert area of the account + IP country for analytics).
      // Places store coordinates with 4 decimals (~11 m) — Apple's threshold
      // for precise location is 3; alert settings round to 2 (~1 km).
      // Audio is absent on purpose: dictation runs with
      // requiresOnDeviceRecognition and no sound leaves the phone
      // (hooks/useSpeechInput.ts).
      privacyManifests: {
        NSPrivacyCollectedDataTypes: [
          ["EmailAddress", ["AppFunctionality"]],
          ["Name", ["AppFunctionality"]],
          ["UserID", ["AppFunctionality", "Analytics"]],
          ["DeviceID", ["AppFunctionality", "Analytics"]],
          ["PreciseLocation", ["AppFunctionality"]],
          ["CoarseLocation", ["AppFunctionality", "Analytics"]],
          ["PhotosorVideos", ["AppFunctionality"]],
          ["OtherUserContent", ["AppFunctionality"]],
          ["ProductInteraction", ["Analytics"]],
        ].map(([type, purposes]) => ({
          NSPrivacyCollectedDataType: `NSPrivacyCollectedDataType${type}`,
          NSPrivacyCollectedDataTypeLinked: true,
          NSPrivacyCollectedDataTypeTracking: false,
          NSPrivacyCollectedDataTypePurposes: purposes.map(
            (purpose) => `NSPrivacyCollectedDataTypePurpose${purpose}`,
          ),
        })),
      },
    },
    android: {
      package: "com.dibird.app",
      googleServicesFile: "./google-services.json",
      adaptiveIcon: {
        foregroundImage: "./assets/adaptive-icon.png",
        backgroundColor: "#ffffff",
        monochromeImage: "./assets/adaptive-icon-mono.png",
      },
      permissions: [
        "android.permission.ACCESS_COARSE_LOCATION",
        "android.permission.ACCESS_FINE_LOCATION",
        "POST_NOTIFICATIONS",
      ],
      intentFilters: [
        {
          action: "VIEW",
          autoVerify: true,
          data: LOCALIZED_APP_LINK_PATHS.map((pathPrefix) => ({
            scheme: "https",
            host: "dibird.com",
            pathPrefix,
          })),
          category: ["BROWSABLE", "DEFAULT"],
        },
      ],
    },
    plugins: [
      [
        "expo-build-properties",
        {
          android: {
            enableMinifyInReleaseBuilds: true,
            enableShrinkResourcesInReleaseBuilds: true,
            // compileSdk/targetSdk are not pinned: the defaults (37/36 since
            // SDK 58) satisfy Play, which requires target 36 for updates from
            // the end of August 2026. Expo's root project plugin reads them
            // from RN's version catalog (react-native/gradle/libs.versions.toml).
          },
        },
      ],
      [
        "expo-splash-screen",
        {
          image: "./assets/splash-icon.png",
          backgroundColor: "#ffffff",
          dark: {
            image: "./assets/splash-icon.png",
            backgroundColor: "#1b1b1b",
          },
          imageWidth: 150,
        },
      ],
      [
        // We never ask for temporary full accuracy; by default the plugin puts
        // its boilerplate purpose string into Info.plist (since SDK 58).
        "expo-location",
        { locationFullAccuracyPermission: false },
      ],
      "expo-secure-store",
      "expo-localization",
      "expo-apple-authentication",
      [
        "@react-native-google-signin/google-signin",
        {
          iosUrlScheme:
            "com.googleusercontent.apps.135122891711-h2vjlr2ute6gtdfjk6ag8pb2bp2o1a71",
        },
      ],
      "@react-native-community/datetimepicker",
      "@maplibre/maplibre-react-native",
      [
        "@sentry/react-native/expo",
        {
          url: "https://sentry.io/",
          project: "react-native",
          organization: "dibirdcom",
          // Without the Gradle plugin only the legacy sentry.gradle runs (JS
          // source maps), so R8-obfuscated Android stack traces stayed
          // unreadable in Sentry (PLAY_INSIGHTS_PLAN.md, "out of scope" #1).
          // The plugin uploads the ProGuard mapping of minified (release)
          // variants; needs SENTRY_AUTH_TOKEN, which every EAS environment has.
          experimental_android: {
            enableAndroidGradlePlugin: true,
            autoUploadProguardMapping: true,
            includeProguardMapping: true,
            // Native symbols are out of scope here and would also be uploaded
            // for every debug (dev client) build.
            uploadNativeSymbols: false,
            autoUploadNativeSymbols: false,
            includeNativeSources: false,
          },
        },
      ],
      [
        "expo-notifications",
        {
          icon: "./assets/notification-icon.png",
          color: "#ffffff",
          sounds: [],
        },
      ],
      "./plugins/withModularHeaders",
      "./plugins/withDevMenuDefaults",
      "@react-native-firebase/app",
      "./plugins/withFirebaseConfigure",
      // Off until the person agrees (services/analyticsConsent.ts); the Firebase
      // half of the same default is in firebase.json.
      ["expo-observe", { consent: "not-granted" }],
      [
        // The plugin is applied by autolinking even without this entry — it is
        // here only to switch the extras off. The picker takes photos from the
        // gallery only (components/Profile/Avatar.tsx, launchImageLibraryAsync),
        // yet by default it drags in CAMERA (for video capture) plus its default
        // purpose string in Info.plist. `false` does not merely skip the
        // permission, it blocks it — including from other plugins.
        //
        // The microphone is no longer `false`: that would delete
        // NSMicrophoneUsageDescription and block RECORD_AUDIO that voice input
        // (expo-speech-recognition) needs. A string instead of omitting the key
        // keeps the plugin's boilerplate "Allow DiBird to access your
        // microphone" out of Info.plist.
        "expo-image-picker",
        {
          microphonePermission: MICROPHONE_USAGE,
          cameraPermission: false,
        },
      ],
      [
        "expo-audio",
        {
          // Recordings are only played back
          // (components/Taxonomy/TaxonSoundRow.tsx), nothing is recorded here.
          // The microphone string is still passed: `false` would delete the
          // key voice input relies on, and omitting it would put the plugin's
          // boilerplate in its place. RECORD_AUDIO comes from
          // expo-speech-recognition, so this plugin doesn't add it.
          microphonePermission: MICROPHONE_USAGE,
          recordAudioAndroid: false,
          // There is no background playback. Otherwise the plugin adds
          // FOREGROUND_SERVICE + FOREGROUND_SERVICE_MEDIA_PLAYBACK with its own
          // service (Play requires a separate declaration for those) and
          // UIBackgroundModes: audio (Apple 2.5.4 — a declared but unused
          // background mode).
          enableBackgroundPlayback: false,
        },
      ],
      "expo-font",
      "expo-image",
      "expo-sharing",
      "expo-sqlite",
      "expo-asset",
      [
        // Voice input of species (Notion #291). On-device recognition: iOS
        // SFSpeechRecognizer, Android SpeechRecognizer. Adds RECORD_AUDIO and
        // a <queries> entry for the Google app's recognition service.
        "expo-speech-recognition",
        {
          microphonePermission: MICROPHONE_USAGE,
          speechRecognitionPermission: SPEECH_RECOGNITION_USAGE,
        },
      ],
    ],
    extra: {
      eas: {
        projectId: "37f32021-5695-4c3a-a023-a5e8c07346ce",
      },
    },
    runtimeVersion: {
      policy: "appVersion",
    },
  },
};
