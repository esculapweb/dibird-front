import { ReactNode } from "react";
import { View, ScrollView, StyleSheet, RefreshControl } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-aware-scroll-view";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import BackgroundScene2 from "./BackgroundScene2";
import { StyleType } from "../../types";
import { useContentWidth } from "../../hooks/useContentWidth";

interface LayoutProps {
  children: ReactNode;
  top?: ReactNode;
  bottom?: ReactNode;
  withKeyboard?: boolean;
  withScroll?: boolean;
  // In the scrolling variants this goes onto the scroll *content*, not the
  // ScrollView: on Android padding on the ScrollView itself shifts the content
  // down without adding to the scroll range, so the last that-many dp of the
  // screen could never be scrolled into view (landscape profile, 2026-12-17).
  // Callers only pass padding here.
  style?: StyleType;
  contentContainerStyle?: StyleType;
  hideBackground?: boolean;
  // Pull to refresh for the `withScroll` layout — the screen's own data is
  // cached and won't revalidate on its own for a while.
  onRefresh?: () => void;
  isRefreshing?: boolean;
}

const Layout = ({
  children,
  top,
  bottom,
  withKeyboard = false,
  withScroll = false,
  style,
  contentContainerStyle,
  hideBackground = false,
  onRefresh,
  isRefreshing,
}: LayoutProps) => {
  const maxWidth = useContentWidth();
  const insets = useSafeAreaInsets();

  // The screen runs under the home indicator (iOS) and the edge-to-edge
  // navigation bar (Android), so without this the end of a scrolled screen
  // stopped under them — in landscape the last form row was cut off. A
  // spacer rather than contentContainerStyle padding: it adds to whatever
  // padding the screen sets itself instead of replacing it. Not needed when
  // a `bottom` element is pinned below the scroll: that element sits above
  // the inset itself (FlatButtonBottom).
  const bottomSpacer = !bottom && <View style={{ height: insets.bottom }} />;

  return (
    <View style={styles.container}>
      {!hideBackground && <BackgroundScene2 />}
      {withKeyboard ? (
        <KeyboardAwareScrollView
          contentContainerStyle={[styles.kyeboardAware, style]}
          style={{ width: "100%", maxWidth }}
          keyboardShouldPersistTaps="handled"
          enableOnAndroid
          extraScrollHeight={100}
        >
          {top}
          {children}
          {bottomSpacer}
        </KeyboardAwareScrollView>
      ) : withScroll ? (
        <ScrollView
          style={[styles.inner, { maxWidth }]}
          contentContainerStyle={[style, contentContainerStyle]}
          refreshControl={
            onRefresh ? (
              <RefreshControl
                refreshing={!!isRefreshing}
                onRefresh={onRefresh}
              />
            ) : undefined
          }
        >
          {top}
          {children}
          {bottomSpacer}
        </ScrollView>
      ) : (
        <View style={[styles.inner, style, { maxWidth }]}>
          {top}
          {children}
        </View>
      )}
      {bottom && <View style={styles.bottom}>{bottom}</View>}
    </View>
  );
};

export default Layout;

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
  },
  kyeboardAware: {
    flexGrow: 1,
    width: "100%",
  },
  inner: {
    flex: 1,
    width: "100%",
  },
  bottom: {
    width: "100%",
    alignSelf: "stretch",
  },
});
