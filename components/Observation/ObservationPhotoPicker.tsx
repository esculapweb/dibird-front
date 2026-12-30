import { useState } from "react";
import { View, Text, StyleSheet } from "react-native";
import * as ImagePicker from "expo-image-picker";
import * as ImageManipulator from "expo-image-manipulator";
import { useTranslation } from "react-i18next";

import ObservationPhotos from "./ObservationPhotos";
import { useApiError } from "../../hooks/useApiError";
import { BottomSheet } from "../../services/bottomSheet";
import { useTheme, ThemeColors } from "../../store/theme-context";
import { MAX_OBSERVATION_PHOTOS } from "../../constants/config";
import { ObservationPhoto, PickedPhoto } from "../../types";
import { exifTakenAt, exifTakenDay } from "../../util/exifDate";

// Long side of a stored photo. An observation photo is looked at, not printed,
// and every one of them has to survive in documentDirectory until the network
// comes back — a full-resolution phone shot is several megabytes of that.
const MAX_DIMENSION = 1600;

interface ObservationPhotoPickerProps {
  photos: ObservationPhoto[];
  onPicked: (photos: PickedPhoto[]) => void;
  onRemove: (photo: ObservationPhoto) => void;
}

const ObservationPhotoPicker = ({
  photos,
  onPicked,
  onRemove,
}: ObservationPhotoPickerProps) => {
  const { t } = useTranslation();
  const { Colors } = useTheme();
  const styles = stylesFn(Colors);
  const [busy, setBusy] = useState(false);
  const { showErrorToast } = useApiError();

  const remaining = MAX_OBSERVATION_PHOTOS - photos.length;

  const pickPhotos = async () => {
    if (busy || remaining <= 0) return;
    setBusy(true);

    try {
      // No permission gate before the picker — see the same comment in
      // components/Profile/Avatar.tsx: launchImageLibraryAsync needs none on
      // either platform, and asking for one only produced iOS's limited-access
      // grant and a hard block on Android 12 and older.
      //
      // Gallery only, never launchCameraAsync: the expo-image-picker config
      // plugin in app.config.js blocks the camera permission outright, so a
      // camera capture would need a new native build (see app.config.js).
      // `allowsEditing` is deliberately absent — it is mutually exclusive with
      // multiple selection.
      // No `quality` here: it only applies when the picker re-encodes, and
      // every asset is re-encoded below anyway (resize + compress). Asking for
      // it twice cost a JPEG generation and its losses for nothing.
      // `exif` is a JS option, no native change: the shooting date has to be
      // read here, before the re-encode below strips EXIF (util/exifDate.ts).
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsMultipleSelection: true,
        selectionLimit: remaining,
        exif: true,
      });

      // The picker can come back with nothing at all (cancelled, or dismissed
      // without a selection) — a normal outcome, not a failure.
      if (result.canceled || !result.assets || result.assets.length === 0) {
        return;
      }

      const picked: PickedPhoto[] = [];
      for (const asset of result.assets.slice(0, remaining)) {
        const takenAt = exifTakenAt(asset.exif);
        const takenDay = exifTakenDay(asset.exif);
        const manipulated = await ImageManipulator.manipulateAsync(
          asset.uri,
          [{ resize: { width: MAX_DIMENSION } }],
          { compress: 0.8, format: ImageManipulator.SaveFormat.JPEG },
        );
        picked.push({ uri: manipulated.uri, takenAt, takenDay });
      }

      onPicked(picked);
    } catch (e) {
      showErrorToast(e, "ObservationPhotoPicker");
    } finally {
      setBusy(false);
    }
  };

  const confirmRemove = (photo: ObservationPhoto) => {
    BottomSheet.show({
      title: t("remove_photo_title"),
      description: t("remove_photo_message"),
      confirmText: t("remove"),
      cancelText: t("cancel"),
      danger: true,
      onConfirm: () => onRemove(photo),
    });
  };

  return (
    <View>
      <ObservationPhotos
        photos={photos}
        onAdd={pickPhotos}
        onRemove={confirmRemove}
        addDisabled={busy || remaining <= 0}
      />
      <Text style={styles.hint}>
        {remaining <= 0
          ? t("photo_limit_reached", { count: MAX_OBSERVATION_PHOTOS })
          : t("observation_photos_hint")}
      </Text>
    </View>
  );
};

export default ObservationPhotoPicker;

const stylesFn = (Colors: ThemeColors) =>
  StyleSheet.create({
    hint: {
      marginTop: 6,
      fontSize: 11,
      color: Colors.textSecondary,
    },
  });
