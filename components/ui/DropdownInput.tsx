import { useState, useEffect, useRef, ReactElement } from "react";
import {
  Pressable,
  Text,
  View,
  StyleSheet,
  ActivityIndicator,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";

import SelectListModal from "./SelectListModal";
import { useTheme, ThemeColors } from "../../store/theme-context";
import { nestedActions, nestedButton } from "../../util/nestedButton";
import SpeciesDropdown from "./SpeciesDropdown";
import PlaceDropdown from "./PlaceDropdown";
import {
  Coords,
  DropdownItem,
  IconType,
  PlaceDropdownItem,
  SpeciesDropdownItem,
  QueryType,
} from "../../types";

interface DropdownInputProps<T extends string | number | null = string | number | null> {
  title?: string;
  placeholder?: string;
  value: T;
  setValue: (value: T) => void;
  error?: string;
  allowReset?: boolean;
  query: QueryType;
  disabled?: boolean;
  disabledMessage?: string;
  renderOption?: (props: {
    item: DropdownItem;
    selected: string | number | null;
    onSelect: (value: string | number | null) => void;
    onClose: () => void;
    index: number;
    multiple?: boolean;
    checked?: boolean;
    onToggle?: (value: string | number) => void;
  }) => ReactElement | null;
  speciesData?: SpeciesDropdownItem;
  placeData?: PlaceDropdownItem | null;
  isLocating?: boolean;
  type?: string;
  sort?: string;
  onSortChange?: (newSort: string | number | boolean | null) => void;
  locationAvailable?: boolean;
  onLocationUnavailable?: () => void;
  useDefault?: boolean;
  // Opens the list without a tap when the number changes. 0 (the default)
  // means "never asked", so a fresh mount stays closed — see the species
  // dropdown in ObservationForm, opened on arrival for a just-created diary.
  openSignal?: number;
  // Multi-select, see SelectListModal. The single `value`/`setValue` pair keeps
  // working as before; a confirmed set arrives through onConfirmMultiple.
  allowMultiple?: boolean;
  selectedValues?: (string | number)[];
  onConfirmMultiple?: (values: (string | number)[]) => void;
  // Replaces the built-in field with a custom one that opens the same list.
  renderTrigger?: (open: () => void) => ReactElement;
  // Places only: a map tap on empty ground, see SelectListModal.
  onPickPoint?: (coords: Coords) => void;
}

const DropdownInput = <T extends string | number | null>({
  title,
  placeholder,
  value,
  setValue,
  error,
  allowReset,
  query,
  disabled = false,
  disabledMessage,
  renderOption,
  speciesData,
  placeData,
  isLocating,
  type,
  sort,
  onSortChange,
  locationAvailable = true,
  onLocationUnavailable,
  useDefault = false,
  openSignal = 0,
  allowMultiple = false,
  selectedValues,
  onConfirmMultiple,
  renderTrigger,
  onPickPoint,
}: DropdownInputProps<T>) => {
  const { t } = useTranslation();
  const { Colors } = useTheme();
  const styles = stylesFn(Colors);
  const translatedPlaceholder = placeholder || t("select");

  const [search, setSearch] = useState("");
  const [label, setLabel] = useState("");
  const [modalVisible, setModalVisible] = useState(false);
  const [icon, setIcon] = useState<string | null>(null);
  const [iconLabel, setIconLabel] = useState<IconType | null>(null);

  const onSelectValue = (selectedValue: string | number | null) => {
    const option = query.data?.find((o) => o.value === selectedValue);
    setValue(selectedValue as T);
    setLabel(option?.label || "");
    setIcon(option?.icon || null);
    setIconLabel(option?.iconLabel || null);
    setModalVisible(false);
  };

  const displayText =
    disabled && !label
      ? disabledMessage || translatedPlaceholder
      : label || translatedPlaceholder;

  const openModal = () => {
    if (disabled || query.isLoading || query.isError || isLocating) {
      return;
    }
    setSearch("");
    setModalVisible(true);
  };

  // A signal that arrives while the list can't open yet (e.g. right on mount,
  // before the options query has loaded) is kept pending and honored once it
  // can — otherwise openModal's early return would swallow it. The ref makes
  // each signal open the list at most once; a failed query drops it, so a
  // later successful refetch doesn't pop the list up out of nowhere.
  const handledSignal = useRef(0);
  useEffect(() => {
    if (!openSignal || openSignal === handledSignal.current) return;
    if (query.isError) {
      handledSignal.current = openSignal;
      return;
    }
    if (disabled || query.isLoading || isLocating) return;
    handledSignal.current = openSignal;
    openModal();
    // Dependencies are curated: only a new signal, or a pending one becoming
    // openable, opens the list — the rest of openModal's closure must not.
  }, [openSignal, disabled, query.isLoading, query.isError, isLocating]);

  const clearValue = () => {
    setValue(null as T);
    setLabel("");
    setIcon(null);
    setIconLabel(null);
  };

  useEffect(() => {
    if (value === null || value === undefined) {
      setLabel("");
      setIcon(null);
      setIconLabel(null);
      return;
    }

    if (!Array.isArray(query.data)) return;

    const option = query.data.find((o) => o.value === value);

    if (option) {
      setLabel(option.label);
      setIcon(option.icon || null);
      setIconLabel(option.iconLabel || null);
    } else {
      setLabel("");
      setIcon(null);
      setIconLabel(null);
    }
  }, [value, query.data]);

  const canRetry = !!(query.isError && query.refetch);
  const canClear = !!(
    !disabled &&
    value &&
    allowReset &&
    !query.isLoading &&
    !query.isError
  );

  return (
    <>
      {renderTrigger ? (
        renderTrigger(openModal)
      ) : (type === "SpeciesDropdown" && !useDefault) ? (
        <SpeciesDropdown
          speciesData={speciesData}
          value={value}
          disabled={disabled}
          error={error}
          onPress={openModal}
          query={query}
        />
      ) : (type === "PlacesDropdown" && !useDefault) ? (
        <PlaceDropdown
          placeData={placeData ?? null}
          value={value}
          disabled={disabled}
          error={error}
          onPress={openModal}
          onClear={allowReset ? clearValue : undefined}
          query={query}
        />
      ) : (
        <View style={styles.wrapper}>
          {title && (
            <Text style={[styles.title, error && styles.titleError]}>
              {title}
            </Text>
          )}

          <Pressable
            onPress={openModal}
            {...nestedActions([
              canRetry && {
                name: "retry",
                label: t("try_again"),
                onPress: () => query.refetch?.(),
              },
              canClear && {
                name: "clear",
                label: t("clear_selection"),
                onPress: clearValue,
              },
            ])}
            testID={type ? `dropdown-trigger-${type}` : undefined}
            style={[
              styles.select,
              error && { borderColor: Colors.error500 },
              disabled && !label && styles.disabled,
            ]}
          >
            <View style={styles.left}>
              {query.isLoading && (
                <Text
                  style={[
                    styles.text,
                    !label && { color: Colors.dropdownIcon },
                  ]}
                  numberOfLines={1}
                  ellipsizeMode="tail"
                >
                  {t("loading_")}
                </Text>
              )}
              {query.isError && (
                <Text
                  style={[styles.text, { color: Colors.error500 }]}
                  numberOfLines={1}
                  ellipsizeMode="tail"
                >
                  {t("failed_to_load_data")}
                </Text>
              )}
              {!query.isLoading && !query.isError && (
                <>
                  {iconLabel && (
                    <View style={styles.icon}>
                      <Ionicons
                        name={iconLabel}
                        size={14}
                        color={Colors.yellow}
                      />
                    </View>
                  )}
                  {icon && <Text style={styles.icon}>{icon}</Text>}
                  <Text
                    style={[
                      styles.text,
                      !label &&
                        disabled && {
                          color: Colors.dropdownIcon,
                          fontStyle: disabled ? "italic" : "normal",
                        },
                    ]}
                    numberOfLines={1}
                    ellipsizeMode="tail"
                  >
                    {displayText}
                  </Text>
                </>
              )}
            </View>

            <View style={styles.right}>
              {query.isLoading && (
                <ActivityIndicator
                  size="small"
                  color={Colors.dropdownIcon}
                  style={{ marginRight: 6 }}
                />
              )}
              {canRetry && (
                <Pressable
                  onPress={query.refetch}
                  style={styles.retryIcon}
                  hitSlop={12}
                  {...nestedButton(t("try_again"))}
                >
                  <Ionicons name="refresh" size={18} color={Colors.main100} />
                </Pressable>
              )}

              {canClear && (
                <Pressable
                  onPress={clearValue}
                  hitSlop={8}
                  style={styles.clear}
                  {...nestedButton(t("clear_selection"))}
                >
                  <Ionicons
                    name="close-circle"
                    size={18}
                    color={Colors.dropdownIcon}
                  />
                </Pressable>
              )}

              {disabled && (
                <Ionicons
                  name="lock-closed"
                  size={20}
                  color={Colors.dropdownIcon}
                  style={{ marginLeft: 4 }}
                />
              )}

              {!disabled && !query.isLoading && !query.isError && (
                <Ionicons
                  name="chevron-down"
                  size={20}
                  color={Colors.dropdownIcon}
                />
              )}
            </View>
          </Pressable>

          {error && <Text style={styles.errorText}>{error}</Text>}
        </View>
      )}

      <SelectListModal
        visible={modalVisible}
        options={query.data || []}
        selected={value as string | number | null}
        search={search}
        setSearch={setSearch}
        onClose={() => setModalVisible(false)}
        onSelect={onSelectValue}
        title={title}
        renderOption={renderOption}
        type={type}
        sort={sort}
        onSortChange={onSortChange}
        locationAvailable={locationAvailable}
        onLocationUnavailable={onLocationUnavailable}
        allowMultiple={allowMultiple}
        selectedValues={selectedValues}
        onConfirmMultiple={(values) => {
          onConfirmMultiple?.(values);
          setModalVisible(false);
        }}
        mapEnabled={type === "PlacesDropdown"}
        onPickPoint={onPickPoint}
      />
    </>
  );
};

export default DropdownInput;

const stylesFn = (Colors: ThemeColors) =>
  StyleSheet.create({
    wrapper: { marginBottom: 16 },
    title: { marginBottom: 4, fontSize: 14, color: Colors.textMain },
    titleError: { color: Colors.error500 },
    select: {
      height: 40,
      paddingHorizontal: 8,
      borderWidth: 1,
      borderColor: Colors.border,
      borderRadius: 4,
      backgroundColor: Colors.primary100,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    left: {
      flexDirection: "row",
      alignItems: "center",
      flex: 1,
      marginRight: 8,
    },
    icon: { fontSize: 18, marginRight: 6 },
    text: { fontSize: 16, flex: 1, color: Colors.textMain },
    right: { flexDirection: "row", alignItems: "center" },
    clear: { marginRight: 4 },
    errorText: {
      fontSize: 13,
      color: Colors.error500,
      marginTop: 6,
      marginLeft: 4,
    },
    retryIcon: { marginRight: 6 },
    disabled: {
      opacity: 0.7,
    },
  });
