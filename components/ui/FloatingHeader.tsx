import { View, StyleSheet, TouchableOpacity } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { LinearGradient } from "expo-linear-gradient";
import { useNavigation } from "@react-navigation/native";

import { useTheme } from "../../store/theme-context";
import { StyleType, AnyDrawerNavigationProp } from "../../types";

const H_PAD = 16;

const BurgerButton = ({
  onPress,
  style,
}: {
  onPress: () => void;
  style?: StyleType;
}) => {
  const { t } = useTranslation();
  const { Colors } = useTheme();

  return (
    <TouchableOpacity
      onPress={onPress}
      hitSlop={8}
      style={style}
      accessibilityRole="button"
      accessibilityLabel={t("open_menu")}
      testID="burger-menu-button"
    >
      <View style={[styles.line, { backgroundColor: Colors.textMain }]} />
      <View style={[styles.line, { backgroundColor: Colors.textMain }]} />
      <View style={[styles.line, { backgroundColor: Colors.textMain }]} />
    </TouchableOpacity>
  );
};

const FloatingHeader = ({ children }: { children?: React.ReactNode }) => {
  const { isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<AnyDrawerNavigationProp>();
  const NAVBAR_HEIGHT = insets.top + 60;

  return (
    // The header floats over the screen's own scroll view, so it must not
    // swallow touches: "box-none" lets a drag started anywhere in the strip
    // reach the content underneath (pull to refresh lives up here), while the
    // buttons below still get their taps.
    <View
      style={[styles.container, { height: NAVBAR_HEIGHT + 20 }]}
      pointerEvents="box-none"
    >
      <LinearGradient
        colors={
          isDark
            ? ["rgba(18,18,18,0.95)", "rgba(18,18,18,0.4)", "rgba(18,18,18,0)"]
            : [
                "rgba(247,246,242,0.95)",
                "rgba(247,246,242,0.4)",
                "rgba(247,246,242,0)",
              ]
        }
        locations={[0, 0.4, 0.85]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
      <View
        style={[styles.row, { paddingTop: insets.top + 8 }]}
        pointerEvents="box-none"
      >
        <BurgerButton onPress={() => navigation.openDrawer()} />
        {children}
      </View>
    </View>
  );
};

export default FloatingHeader;

const styles = StyleSheet.create({
  line: { width: 22, height: 2, borderRadius: 1, marginBottom: 5 },
  container: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: H_PAD,
    paddingBottom: 14,
  },
});
