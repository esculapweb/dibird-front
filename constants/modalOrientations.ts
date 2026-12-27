import type { ModalProps } from "react-native";

// iOS presents a react-native <Modal> in portrait only unless told otherwise:
// opened while the app is in landscape, it spins the whole UI to portrait,
// and the app snaps back when it closes. The app itself rotates
// (orientation: "default" in app.config.js), so every Modal passes this.
// Android ignores the prop.
export const MODAL_SUPPORTED_ORIENTATIONS: ModalProps["supportedOrientations"] =
  ["portrait", "landscape"];
