import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import { useTheme, ThemeColors } from "../../store/theme-context";

interface CatalogPhotosCardProps {
  onAnswer: (allowed: boolean) => void;
}

// The same question, in the same words, as the sheet of useCatalogPhotosConsent.
const CatalogPhotosCard = ({ onAnswer }: CatalogPhotosCardProps) => {
  const { t } = useTranslation();
  const { Colors } = useTheme();
  const styles = stylesFn(Colors);

  return (
    <View style={styles.card} testID="catalog-photos-card">
      <Text style={styles.title}>{t("catalog_photos_title")}</Text>
      <Text style={styles.text}>{t("catalog_photos_text")}</Text>
      <View style={styles.buttons}>
        <Pressable
          style={({ pressed }) => [styles.button, pressed && styles.pressed]}
          onPress={() => onAnswer(false)}
          accessibilityRole="button"
          testID="catalog-photos-decline"
        >
          <Text style={styles.decline}>{t("catalog_photos_decline")}</Text>
        </Pressable>
        <Pressable
          style={({ pressed }) => [styles.button, pressed && styles.pressed]}
          onPress={() => onAnswer(true)}
          accessibilityRole="button"
          testID="catalog-photos-allow"
        >
          <Text style={styles.allow}>{t("catalog_photos_allow")}</Text>
        </Pressable>
      </View>
    </View>
  );
};

export default CatalogPhotosCard;

const stylesFn = (Colors: ThemeColors) =>
  StyleSheet.create({
    card: {
      marginTop: 12,
      padding: 12,
      borderWidth: 1,
      borderColor: Colors.border,
      borderRadius: 10,
      backgroundColor: Colors.primary100,
    },
    title: {
      fontSize: 15,
      fontWeight: "600",
      color: Colors.textMain,
    },
    text: {
      marginTop: 4,
      fontSize: 13,
      lineHeight: 18,
      color: Colors.textSecondary,
    },
    buttons: {
      flexDirection: "row",
      justifyContent: "flex-end",
      flexWrap: "wrap",
      gap: 8,
      marginTop: 8,
    },
    button: {
      paddingHorizontal: 12,
      paddingVertical: 10,
    },
    pressed: {
      opacity: 0.6,
    },
    decline: {
      fontSize: 14,
      color: Colors.textSecondary,
    },
    allow: {
      fontSize: 14,
      fontWeight: "600",
      color: Colors.main100,
    },
  });
