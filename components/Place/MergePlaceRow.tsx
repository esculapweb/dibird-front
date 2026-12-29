import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useTranslation } from "react-i18next";

import { useTheme, ThemeColors } from "../../store/theme-context";
import { normalizeDistance } from "../../util/helpers";
import { Config } from "../../constants/config";
import { PlaceItem } from "../../types";

interface MergePlaceRowProps {
  place: PlaceItem;
  /** Null for the place the merge was started from: it is what distances are measured from. */
  distanceM: number | null;
  selected: boolean;
  /** Absent for that same place — it always takes part. */
  onToggle?: () => void;
  isKeeper: boolean;
  onKeep: () => void;
}

const MergePlaceRow = ({
  place,
  distanceM,
  selected,
  onToggle,
  isKeeper,
  onKeep,
}: MergePlaceRowProps) => {
  const { t } = useTranslation();
  const { Colors } = useTheme();
  const styles = stylesFn(Colors);

  const facts = [
    distanceM != null ? normalizeDistance(distanceM) : null,
    t("activity_observations_count", { count: place.observation_count }),
  ].filter(Boolean);

  return (
    <View style={[styles.card, selected && styles.cardSelected]}>
      <Pressable
        onPress={onToggle}
        disabled={!onToggle}
        testID={`merge-place-${place.id}`}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: selected, disabled: !onToggle }}
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      >
        <Ionicons
          name={selected ? "checkbox" : "square-outline"}
          size={24}
          color={selected ? Colors.main100 : Colors.textSecondary}
          style={!onToggle && styles.locked}
        />

        {place.preview ? (
          <Image
            source={{ uri: `${Config.mediaUrl}/${place.preview}` }}
            style={styles.preview}
            contentFit="cover"
            cachePolicy="disk"
          />
        ) : (
          <View style={[styles.preview, styles.previewEmpty]}>
            <Ionicons
              name="location-outline"
              size={20}
              color={Colors.textSecondary}
            />
          </View>
        )}

        <View style={styles.text}>
          <Text style={styles.name} numberOfLines={2}>
            {place.name}
          </Text>
          <Text style={styles.facts}>{facts.join(" · ")}</Text>
        </View>
      </Pressable>

      {/* A row of its own rather than a second control beside the name: the
          names are long, and next to the checkbox the two taps would be easy
          to mix up. */}
      {selected && (
        <Pressable
          onPress={onKeep}
          disabled={isKeeper}
          testID={`merge-keep-${place.id}`}
          accessibilityRole="radio"
          accessibilityState={{ checked: isKeeper }}
          style={({ pressed }) => [styles.keep, pressed && styles.pressed]}
        >
          <Ionicons
            name={isKeeper ? "radio-button-on" : "radio-button-off"}
            size={18}
            color={isKeeper ? Colors.main100 : Colors.textSecondary}
          />
          <Text style={[styles.keepText, isKeeper && styles.keepTextActive]}>
            {isKeeper ? t("merge_places_kept") : t("merge_places_keep")}
          </Text>
        </Pressable>
      )}
    </View>
  );
};

export default MergePlaceRow;

const stylesFn = (Colors: ThemeColors) =>
  StyleSheet.create({
    card: {
      borderWidth: 1,
      borderColor: Colors.border,
      borderRadius: 12,
      backgroundColor: Colors.primary100,
      overflow: "hidden",
    },
    cardSelected: {
      borderColor: Colors.main100,
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      padding: 10,
    },
    pressed: {
      backgroundColor: Colors.primary200,
    },
    locked: {
      opacity: 0.5,
    },
    preview: {
      width: 48,
      height: 48,
      borderRadius: 8,
      backgroundColor: Colors.imageBg,
    },
    previewEmpty: {
      justifyContent: "center",
      alignItems: "center",
      backgroundColor: Colors.primary300,
    },
    text: {
      flex: 1,
    },
    name: {
      fontSize: 15,
      fontWeight: "600",
      color: Colors.textMain,
    },
    facts: {
      fontSize: 12,
      color: Colors.textSecondary,
      marginTop: 2,
    },
    keep: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingHorizontal: 13,
      paddingVertical: 10,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: Colors.border,
    },
    keepText: {
      fontSize: 14,
      color: Colors.textMain,
    },
    keepTextActive: {
      fontWeight: "600",
      color: Colors.main100,
    },
  });
