import { ReactNode, useEffect, useRef, useCallback, useState } from "react";
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  Platform,
  Animated,
  LayoutAnimation,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import DateTimePicker, {
  DateTimePickerEvent,
} from "@react-native-community/datetimepicker";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import * as Haptics from "expo-haptics";
import { useTheme, ThemeColors } from "../../store/theme-context";
import { toDateOnly } from "../../util/helpers";
import { nestedActions, nestedButton } from "../../util/nestedButton";
import { StyleType } from "../../types";

const nativeGesture = Gesture.Native().shouldCancelWhenOutside(false);

const formatDate = (dateStr: string | Date | null, locale = "ru"): string => {
  if (!dateStr) return "";
  const d = new Date(dateStr + "T00:00:00");
  return d.toLocaleDateString(locale, {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
};

const toPickerDate = (value: string | Date | null): Date => {
  if (!value) return new Date();
  if (value instanceof Date) return value;
  return new Date(value + "T00:00:00");
};

const getTodayEnd = (): Date => {
  const d = new Date();
  d.setHours(23, 59, 59, 999);
  return d;
};

interface DateInputProps {
  label?: string;
  value: string | Date | null;
  onChange: (value: string | null) => void;
  placeholder: string;
  error: boolean | string | null | undefined;
  minimumDate?: string | Date | undefined;
  allowClear?: boolean;
  disabled?: boolean;
  style?: StyleType;
  testID?: string;
  // Rendered inside the field itself, right of the icons, behind a divider.
  // Date and time are one thing ("when") and share one row — see the time chip
  // in ObservationForm. Kept inside the field so the field itself stays full
  // width: the iOS panel below it holds a three-wheel spinner that a half-width
  // column would squeeze.
  trailing?: ReactNode;
  // Every other caller records something that already happened, hence the
  // default cap at today; a reminder picks a day ahead and passes false.
  capAtToday?: boolean;
  // Called as the picker opens. On iOS the wheel unfolds below the field, so a
  // field at the bottom of a half-open sheet needs the room made for it.
  onOpen?: () => void;
}

const DateInput = ({
  label,
  value,
  onChange,
  placeholder = "Select date",
  error,
  minimumDate,
  allowClear = true,
  disabled = false,
  style,
  testID,
  trailing,
  capAtToday = true,
  onOpen,
}: DateInputProps) => {
  const { t, i18n } = useTranslation();
  const { Colors, theme } = useTheme();
  const styles = stylesFn(Colors);

  const today = getTodayEnd();
  const maximumDate = capAtToday ? today : undefined;

  // The date the Android dialog was opened with; null while it is closed.
  //
  // The dialog must see the same `value` and `onChange` for as long as it is up.
  // The picker calls its native open() again whenever either changes, and on a
  // dialog already on screen that is updateDate(value): the day the user has
  // just tapped silently goes back to the form's one, and OK saves that. Forms
  // pass an inline onChange and an empty field means "now", so any re-render of
  // the form would do it (caught by e2e 2026-12-29). Hence the date fixed at
  // opening here and the ref below.
  const [androidPickerDate, setAndroidPickerDate] = useState<Date | null>(null);
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);
  const [iosOpen, setIosOpen] = useState(false);
  const [tempDate, setTempDate] = useState(() => toPickerDate(value));

  const scaleAnim = useRef(new Animated.Value(1)).current;

  const animatePress = useCallback(
    (toValue: number) => {
      Animated.spring(scaleAnim, {
        toValue,
        useNativeDriver: true,
        speed: 30,
        bounciness: 4,
      }).start();
    },
    [scaleAnim],
  );

  const handleFieldPress = useCallback(() => {
    if (disabled) return;
    Haptics.selectionAsync();
    // The same press folds an open iOS wheel.
    if (!iosOpen) onOpen?.();

    if (Platform.OS === "android") {
      setAndroidPickerDate(toPickerDate(value));
    } else {
      setTempDate(toPickerDate(value));
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      setIosOpen((prev) => !prev);
    }
  }, [disabled, value, iosOpen, onOpen]);

  const handleAndroidChange = useCallback(
    (event: DateTimePickerEvent, selectedDate: Date | undefined) => {
      setAndroidPickerDate(null);
      if (event.type === "set" && selectedDate) {
        onChangeRef.current(toDateOnly(selectedDate));
        Haptics.selectionAsync();
      }
    },
    [],
  );

  const handleIosChange = useCallback(
    (_event: DateTimePickerEvent, selectedDate: Date | undefined) => {
      if (!selectedDate) return;
      setTempDate(selectedDate);
      onChange(toDateOnly(selectedDate));
    },
    [onChange],
  );

  const handleClose = useCallback(() => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setIosOpen(false);
    if (!value) onChange(toDateOnly(tempDate));
  }, [value, tempDate, onChange]);

  const handleToday = useCallback(() => {
    const now = new Date();
    if (Platform.OS === "ios") {
      setTempDate(now);
    } else {
      setAndroidPickerDate(null);
    }
    onChange(toDateOnly(now));
    Haptics.selectionAsync();
  }, [onChange]);

  const handleClear = useCallback(() => {
    onChange(null);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  }, [onChange]);

  const minDateObj = minimumDate ? toPickerDate(minimumDate) : undefined;

  const canClear = !!(allowClear && value && !disabled);

  const isOpen = Platform.OS === "ios" ? iosOpen : false;

  return (
    <View style={style}>
      {label && <Text style={styles.label}>{label}</Text>}

      <Animated.View style={{ transform: [{ scale: scaleAnim }] }}>
        <Pressable
          testID={testID}
          onPress={handleFieldPress}
          onPressIn={() => !disabled && animatePress(0.97)}
          onPressOut={() => animatePress(1)}
          style={({ pressed }) => [
            styles.input,
            error && styles.errorBorder,
            disabled && styles.inputDisabled,
            isOpen && styles.inputOpen,
            pressed && !disabled && styles.inputPressed,
          ]}
          disabled={disabled}
          {...nestedActions([
            canClear && {
              name: "clear",
              label: t("clear_date"),
              onPress: handleClear,
            },
          ])}
        >
          <Text
            style={[
              styles.text,
              !!trailing && styles.textFlex,
              !value && styles.placeholder,
              disabled && styles.textDisabled,
            ]}
            numberOfLines={1}
          >
            {value ? formatDate(value, i18n.language) : placeholder}
          </Text>

          <View style={styles.icons}>
            {canClear && (
              <Pressable
                onPress={handleClear}
                hitSlop={8}
                {...nestedButton(t("clear_date"))}
              >
                <Ionicons
                  name="close-circle"
                  size={18}
                  color={Colors.dropdownIcon}
                />
              </Pressable>
            )}
            <Ionicons
              name={isOpen ? "chevron-up" : "calendar"}
              size={20}
              color={Colors.textSecondary}
            />
          </View>

          {trailing ? (
            <View style={styles.trailing}>
              <View style={styles.trailingDivider} />
              {trailing}
            </View>
          ) : null}
        </Pressable>
      </Animated.View>

      {error && !isOpen && <Text style={styles.error}>{error}</Text>}

      {Platform.OS === "android" && androidPickerDate && (
        <DateTimePicker
          value={androidPickerDate}
          mode="date"
          display="default"
          maximumDate={maximumDate}
          onChange={handleAndroidChange}
          {...(minDateObj ? { minimumDate: minDateObj } : {})}
        />
      )}

      {Platform.OS === "ios" && iosOpen && (
        <View style={styles.panel}>
          <View style={styles.panelHeader}>
            <Pressable
              onPress={handleToday}
              style={({ pressed }) => [
                styles.todayBtn,
                pressed && styles.todayBtnPressed,
              ]}
            >
              <Ionicons name="today-outline" size={14} color={Colors.main100} />
              <Text style={styles.todayText}>{t("today")}</Text>
            </Pressable>
            <Pressable onPress={handleClose} hitSlop={8}>
              <Text style={styles.doneText}>{t("done")}</Text>
            </Pressable>
          </View>
          <GestureDetector gesture={nativeGesture}>
            <DateTimePicker
              value={tempDate}
              mode="date"
              display="spinner"
              maximumDate={maximumDate}
              themeVariant={theme === "dark" ? "dark" : "light"}
              onChange={handleIosChange}
              style={styles.picker}
              {...(minDateObj ? { minimumDate: minDateObj } : {})}
            />
          </GestureDetector>
        </View>
      )}
    </View>
  );
};

export default DateInput;

const stylesFn = (Colors: ThemeColors) =>
  StyleSheet.create({
    label: { fontSize: 14, marginBottom: 4, color: Colors.textMain },
    input: {
      height: 40,
      borderWidth: 1,
      borderColor: Colors.border,
      borderRadius: 6,
      paddingHorizontal: 8,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      backgroundColor: Colors.primary100,
    },
    inputOpen: {
      borderBottomLeftRadius: 0,
      borderBottomRightRadius: 0,
      borderBottomColor: Colors.primary200,
    },
    inputPressed: { backgroundColor: Colors.primary200 },
    inputDisabled: { opacity: 0.5 },
    text: { fontSize: 16, color: Colors.textMain },
    textFlex: { flex: 1 },
    placeholder: { color: Colors.textSecondary },
    textDisabled: { color: Colors.textSecondary },
    icons: { flexDirection: "row", alignItems: "center", gap: 6 },
    trailing: { flexDirection: "row", alignItems: "center", gap: 8 },
    trailingDivider: {
      width: StyleSheet.hairlineWidth,
      height: 22,
      marginLeft: 8,
      backgroundColor: Colors.border,
    },
    error: { marginTop: 4, fontSize: 12, color: Colors.error500 },
    errorBorder: { borderColor: Colors.error500 },
    panel: {
      borderWidth: 1,
      borderTopWidth: 0,
      borderColor: Colors.border,
      borderBottomLeftRadius: 6,
      borderBottomRightRadius: 6,
      backgroundColor: Colors.primary100,
      overflow: "hidden",
    },
    panelHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderBottomWidth: 1,
      borderBottomColor: Colors.border,
    },
    todayBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingVertical: 4,
      paddingHorizontal: 10,
      borderRadius: 6,
      backgroundColor: Colors.main300,
    },
    todayBtnPressed: { opacity: 0.7 },
    todayText: { fontSize: 13, fontWeight: "500", color: Colors.main100 },
    doneText: { fontSize: 15, fontWeight: "600", color: Colors.main100 },
    picker: { alignSelf: "stretch" },
  });
