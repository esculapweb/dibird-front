import { ReactNode } from "react";
import {
  Modal,
  View,
  Text,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { useTheme, ThemeColors } from "../../store/theme-context";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { MODAL_SUPPORTED_ORIENTATIONS } from "../../constants/modalOrientations";

import IconButton from "./IconButton";

const ICON_SIZE = 18;
const BUTTON_SIZE = 36;

interface ModalWrapperProps {
  children: ReactNode;
  onClose: () => void;
  onApply?: () => void;
  visible: boolean;
  title?: string;
  onSort?: () => void;
  showSortIcon?: boolean;
}

const ModalWrapper = ({
  children,
  onClose,
  onApply,
  visible,
  title,
  onSort,
  showSortIcon,
}: ModalWrapperProps) => {
  const { t } = useTranslation();
  const { Colors } = useTheme();
  const styles = stylesFn(Colors);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      supportedOrientations={MODAL_SUPPORTED_ORIENTATIONS}
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={56}
      >
        {/* Left/right too: in landscape the modal runs to the screen edges and
            the camera cutout sits at one side, over the list rows. Bottom:
            nothing is pinned under the content, so without it the end of the
            list stopped under the home indicator / navigation bar. */}
        <SafeAreaView
          edges={["top", "left", "right", "bottom"]}
          style={{ flex: 1, backgroundColor: Colors.backgroundMain }}
        >
          <View style={styles.header}>
            <IconButton
              onPress={onClose}
              accessibilityLabel={t("close")}
              testID="modal-close-button"
              icon="close-circle"
              size={BUTTON_SIZE}
              tintColor={Colors.radioBorder}
            />

            {title && (
              <Text style={styles.title} numberOfLines={1}>
                {title}
              </Text>
            )}

            {showSortIcon && onSort && (
              <View style={styles.sortWrapper}>
                <IconButton
                  onPress={onSort}
                  accessibilityLabel={t("sorting")}
                  icon="swap-vertical"
                  size={ICON_SIZE}
                  tintColor={Colors.textSecondary}
                />
              </View>
            )}

            {onApply && (
              <IconButton
                onPress={onApply}
                accessibilityLabel={t("apply")}
                icon="checkmark-circle"
                size={BUTTON_SIZE}
                tintColor={Colors.main100}
              />
            )}
          </View>
          {children}
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
};

export default ModalWrapper;

const stylesFn = (Colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: Colors.backgroundMain,
    },
    header: {
      height: 56,
      paddingHorizontal: 16,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: Colors.border,
    },
    title: {
      flex: 1,
      textAlign: "center",
      fontSize: 16,
      fontWeight: "600",
      color: Colors.textMain,
    },
    sortWrapper: {
      borderWidth: 1,
      borderColor: Colors.textSecondary,
      borderRadius: 14,
      width: 28,
      height: 28,
      alignItems: "center",
      justifyContent: "center",
    },
  });
