import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { EdgeInsets, useSafeAreaInsets } from "react-native-safe-area-context";

import Layout from "../components/ui/Layout";
import ModalWrapper from "../components/ui/ModalWrapper";
import StaticPage from "../components/Static/StaticPage";
import { ThemeColors, useTheme } from "../store/theme-context";
import { answerAnalyticsConsent } from "../services/analyticsConsent";

/**
 * The analytics question, shown once before anything else (App.tsx renders it
 * instead of the navigator, so there is no navigation here). There is no way
 * past it without an answer, but both answers lead on.
 */
const AnalyticsConsentScreen = () => {
  const { t } = useTranslation();
  const { Colors } = useTheme();
  const insets = useSafeAreaInsets();
  const styles = stylesFn(Colors, insets);

  const [saving, setSaving] = useState(false);
  const [policyVisible, setPolicyVisible] = useState(false);

  const answer = (granted: boolean) => {
    setSaving(true);
    void answerAnalyticsConsent(granted);
  };

  // One style for both on purpose: refusing must not be harder or less visible
  // than agreeing, otherwise the consent is not freely given.
  const renderButton = (label: string, granted: boolean, testID: string) => (
    <Pressable
      onPress={() => answer(granted)}
      disabled={saving}
      accessibilityRole="button"
      testID={testID}
      style={({ pressed }) => [
        styles.button,
        (pressed || saving) && styles.buttonDimmed,
      ]}
    >
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  );

  return (
    <Layout>
      <ScrollView
        contentContainerStyle={styles.container}
        testID="analytics-consent"
      >
        <View style={styles.iconCircle}>
          <Ionicons
            name="stats-chart-outline"
            size={44}
            color={Colors.main100}
          />
        </View>
        <Text style={styles.title}>{t("analytics_consent_title")}</Text>
        <Text style={styles.text}>{t("analytics_consent_text")}</Text>
        <Text style={styles.text}>{t("analytics_consent_recipients")}</Text>
        <Text style={styles.text}>{t("analytics_consent_change")}</Text>

        <View style={styles.buttons}>
          {renderButton(
            t("analytics_consent_allow"),
            true,
            "analytics-consent-allow",
          )}
          {renderButton(
            t("analytics_consent_decline"),
            false,
            "analytics-consent-decline",
          )}
        </View>

        <Text
          style={styles.link}
          onPress={() => setPolicyVisible(true)}
          accessibilityRole="link"
        >
          {t("privacy_policy")}
        </Text>
      </ScrollView>

      {/* Not a link to the site: on Android the app itself claims /privacy/
          (APP_LINK_PATHS in app.config.js) and would come back to this very
          question. */}
      <ModalWrapper
        visible={policyVisible}
        onClose={() => setPolicyVisible(false)}
        title={t("privacy_policy")}
      >
        <StaticPage page="Privacy" />
      </ModalWrapper>
    </Layout>
  );
};

export default AnalyticsConsentScreen;

const stylesFn = (Colors: ThemeColors, insets: EdgeInsets) =>
  StyleSheet.create({
    container: {
      flexGrow: 1,
      justifyContent: "center",
      paddingHorizontal: 28,
      paddingTop: insets.top + 24,
      paddingBottom: insets.bottom + 24,
    },
    iconCircle: {
      alignSelf: "center",
      width: 96,
      height: 96,
      borderRadius: 48,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: Colors.main300,
      marginBottom: 24,
    },
    title: {
      fontSize: 22,
      fontWeight: "600",
      textAlign: "center",
      color: Colors.textMain,
      marginBottom: 16,
    },
    text: {
      fontSize: 15,
      lineHeight: 22,
      color: Colors.textSecondary,
      marginBottom: 12,
    },
    buttons: {
      gap: 12,
      marginTop: 12,
    },
    button: {
      minHeight: 48,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: Colors.main100,
      backgroundColor: Colors.primary100,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 20,
      paddingVertical: 12,
    },
    buttonDimmed: {
      opacity: 0.6,
    },
    buttonText: {
      fontSize: 16,
      fontWeight: "600",
      textAlign: "center",
      color: Colors.main100,
    },
    link: {
      alignSelf: "center",
      padding: 12,
      marginTop: 8,
      fontSize: 14,
      textDecorationLine: "underline",
      color: Colors.main100,
    },
  });
