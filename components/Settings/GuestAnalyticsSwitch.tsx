import { Platform, StyleSheet, Switch, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";

import { ThemeColors, useTheme } from "../../store/theme-context";
import {
  answerAnalyticsConsent,
  useAnalyticsConsent,
} from "../../services/analyticsConsent";

/**
 * The analytics switch in the guest drawer. A guest has no Settings, and taking
 * the consent back must be as easy as giving it was. Laid out like the language
 * and theme switchers it sits above, not like a settings row.
 */
const GuestAnalyticsSwitch = () => {
  const { t } = useTranslation();
  const { Colors } = useTheme();
  const styles = stylesFn(Colors);
  const consent = useAnalyticsConsent();

  return (
    <View style={styles.container}>
      <Ionicons
        name="stats-chart-outline"
        size={22}
        color={Colors.textMain}
      />
      <Text style={styles.title}>{t("settings_analytics")}</Text>
      <Switch
        value={consent === true}
        onValueChange={(value) => {
          void answerAnalyticsConsent(value);
        }}
        testID="guest-analytics-switch"
        trackColor={{ true: Colors.main100 }}
        thumbColor={Platform.OS === "android" ? Colors.primary100 : undefined}
      />
    </View>
  );
};

export default GuestAnalyticsSwitch;

const stylesFn = (Colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      flexDirection: "row",
      alignItems: "center",
      gap: 16,
      paddingHorizontal: 16,
      paddingVertical: 8,
    },
    title: {
      flex: 1,
      fontSize: 14,
      color: Colors.textMain,
    },
  });
