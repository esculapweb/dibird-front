import { useState } from "react";
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  TouchableOpacity,
  TextInputProps,
  KeyboardTypeOptions,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { BirdSVG } from "./Svgs";

import { BottomSheetTextInput } from "@gorhom/bottom-sheet";
import { useTheme, ThemeColors } from "../../store/theme-context";
import { IconType } from "../../types";

interface InputProps {
  label?: string;
  keyboardType?: KeyboardTypeOptions;
  secure?: boolean;
  onUpdateValue: (value: string) => void;
  value: string;
  isInvalid?: boolean;
  error?: string;
  multiline?: boolean;
  icon?: IconType;
  birdSvg?: boolean;
  placeholder?: string;
  textContentType?: TextInputProps["textContentType"];
  autoComplete?: TextInputProps["autoComplete"];
  // Off by default: most inputs here are emails, usernames and passwords.
  // Free text (a message, a note) wants the keyboard's usual help back.
  autoCapitalize?: TextInputProps["autoCapitalize"];
  autoCorrect?: boolean;
  maxLength?: number;
  minHeight?: number;
  testID?: string;
  // Inside a @gorhom/bottom-sheet the plain TextInput is invisible to the
  // sheet's keyboard handling — it would stay put under the keyboard.
  inBottomSheet?: boolean;
}

const Input = ({
  label,
  keyboardType,
  secure,
  onUpdateValue,
  value,
  isInvalid,
  error,
  multiline,
  icon,
  birdSvg,
  placeholder,
  textContentType,
  autoComplete,
  autoCapitalize = "none",
  autoCorrect = false,
  maxLength,
  minHeight,
  testID,
  inBottomSheet = false,
}: InputProps) => {
  const { t } = useTranslation();
  const { Colors } = useTheme();
  const styles = stylesFn(Colors);
  const [isSecure, setIsSecure] = useState(secure);
  const TextInputComponent = inBottomSheet ? BottomSheetTextInput : TextInput;

  const toggleSecure = () => {
    setIsSecure((prev) => !prev);
  };

  return (
    <View style={styles.inputContainer}>
      {label && (
        <Text style={[styles.label, isInvalid && styles.labelInvalid]}>
          {label}
        </Text>
      )}
      <View style={[styles.inputWrapper, isInvalid && styles.inputInvalid]}>
        <TextInputComponent
          testID={testID}
          style={[
            styles.input,
            isInvalid && styles.inputInvalid,
            minHeight !== undefined && { minHeight, textAlignVertical: "top" },
          ]}
          autoCapitalize={autoCapitalize}
          autoCorrect={autoCorrect}
          maxLength={maxLength}
          keyboardType={keyboardType}
          secureTextEntry={isSecure}
          onChangeText={onUpdateValue}
          value={value}
          multiline={multiline}
          placeholder={placeholder}
          placeholderTextColor={Colors.textSecondary}
          textContentType={textContentType}
          autoComplete={autoComplete}
        />
        {secure && (
          <TouchableOpacity
            onPress={toggleSecure}
            style={styles.iconSecure}
            accessibilityRole="button"
            accessibilityLabel={isSecure ? t("show_password") : t("hide_password")}
            testID={testID ? `${testID}-toggle-visibility` : undefined}
          >
            <Ionicons
              name={isSecure ? "eye-off-outline" : "eye-outline"}
              size={24}
              color={Colors.textMain}
            />
          </TouchableOpacity>
        )}
        {icon && (
          <Ionicons name={icon} size={20} color={Colors.textSecondary} />
        )}
        {birdSvg && <BirdSVG size={20} color={Colors.textMain} />}
      </View>
      {error && <Text style={styles.errorText}>{error}</Text>}
    </View>
  );
};

export default Input;

const stylesFn = (Colors: ThemeColors) =>
  StyleSheet.create({
    inputContainer: {
      marginBottom: 16,
    },
    label: {
      color: Colors.textMain,
      marginBottom: 4,
    },
    labelInvalid: {
      color: Colors.error500,
    },
    inputWrapper: {
      flexDirection: "row",
      alignItems: "center",
      borderColor: Colors.border,
      borderWidth: 1,
      backgroundColor: Colors.primary100,
      borderRadius: 4,
      paddingHorizontal: 8,
    },
    input: {
      flex: 1,
      paddingVertical: 8,
      fontSize: 16,
      color: Colors.textMain,
    },
    inputInvalid: {
      backgroundColor: Colors.error100,
      borderColor: Colors.error500,
    },
    iconSecure: {
      marginLeft: 4,
    },
    errorText: {
      fontSize: 13,
      color: Colors.error500,
      marginTop: 6,
      marginLeft: 4,
    },
  });
