const { withAppDelegate } = require("@expo/config-plugins");

// Calls FirebaseApp.configure() on iOS.
//
// @react-native-firebase/app does this itself, but up to v26 it looks for
// `factory.startReactNative(` in AppDelegate.swift. Since Expo SDK 58 that call
// lives in SceneDelegate, so the plugin only prints a warning and skips the
// step: the app builds, and Firebase is never initialized. v27 knows the new
// template, but it requires dynamic frameworks for every pod — a migration of
// its own. The anchor below is the one v27 uses.
//
// The insertion throws when the anchor is missing instead of skipping it: a
// silent no-op would ship an iOS build without analytics.
//
// Drop this plugin together with the move to @react-native-firebase v27+.

const CONFIGURE = "FirebaseApp.configure()";
const ANCHOR =
  /^([ \t]*)return super\.application\(application, didFinishLaunchingWithOptions: launchOptions\)/m;

module.exports = function withFirebaseConfigure(config) {
  return withAppDelegate(config, (config) => {
    let { contents } = config.modResults;
    if (!contents.includes(CONFIGURE)) {
      if (!ANCHOR.test(contents)) {
        throw new Error(
          "withFirebaseConfigure: didFinishLaunchingWithOptions was not found in AppDelegate.swift — the prebuild template changed, check where FirebaseApp.configure() belongs now.",
        );
      }
      contents = contents.replace(ANCHOR, (line, indent) => `${indent}${CONFIGURE}\n${line}`);
    }
    if (!/^import FirebaseCore$/m.test(contents)) {
      contents = contents.replace(/^import React$/m, "import FirebaseCore\nimport React");
    }
    config.modResults.contents = contents;
    return config;
  });
};
