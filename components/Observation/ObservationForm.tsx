import { useEffect, Dispatch, SetStateAction } from "react";
import { Text, Pressable, StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Ionicons } from "@expo/vector-icons";

import DropdownInput from "../ui/DropdownInput";
import DateInput from "../ui/DateInput";
import TimeChip from "../ui/TimeChip";
import {
  fetchMyCountries,
  fetchMyPlaces,
  fetchSpecies,
} from "../../util/fetches";
import { useLanguage } from "../../store/language-context";
import { roundCoords, formatDateLong } from "../../util/helpers";
import { nestedActions, nestedButton } from "../../util/nestedButton";
import { suggestDateFromPhotos } from "../../util/photoDateSuggestion";
import SpeciesOptionRow from "../ui/SpeciesOptionRow";
import Input from "../ui/Input";
import Section from "../ui/Section";
import PrivacyToggle from "../ui/PrivacyToggle";
import PlaceBlock from "../Place/PlaceBlock";
import { useLocation } from "../../store/location-context";
import { useDropdownQuery } from "../../hooks/useDropdownQuery";
import { useTheme } from "../../store/theme-context";
import { useFilters } from "../../store/filters-context";
import { useLocationUnavailable } from "../../hooks/useLocationUnavailable";
import ObservationPhotoPicker from "./ObservationPhotoPicker";
import {
  ObservationFormData,
  ObservationPhoto,
  PickedPhoto,
  PlaceDropdownItem,
  SpeciesDropdownItem,
  Errors,
  Coords,
} from "../../types";

interface ObservationFormProps {
  formData: ObservationFormData;
  setFormData: Dispatch<SetStateAction<ObservationFormData>>;
  errors: Errors;
  setErrors: Dispatch<SetStateAction<Errors>>;
  territoryValue: number | null;
  setTerritoryValue: (value: number | null) => void;
  placeValue: number | null;
  setPlaceValue: (value: number | null) => void;
  onAddNewPlace: (coords?: Coords) => void;
  placeData: PlaceDropdownItem | null;
  setPlaceData: Dispatch<SetStateAction<PlaceDropdownItem | null>>;
  isEditMode?: boolean;
  speciesValue: number | null;
  setSpeciesValue: Dispatch<SetStateAction<number | null>>;
  speciesData: SpeciesDropdownItem | null;
  setSpeciesData: Dispatch<SetStateAction<SpeciesDropdownItem | null>>;
  isDiaryMode?: boolean;
  // Date-only string. A diary owns the date of its observations, so in diary
  // mode it is shown read-only instead of the date field.
  diaryDate?: string | null;
  onEditDiary: () => void;
  existingSpecies: Set<number | string>;
  photos: ObservationPhoto[];
  onPickPhotos: (photos: PickedPhoto[]) => void;
  onRemovePhoto: (photo: ObservationPhoto) => void;
  // Raised by the editor for a just-created diary: its first observation
  // starts with picking species, so the list opens by itself.
  openSpeciesSignal?: number;
  // Species chosen in the picker's multi-select mode. Holds two or more items
  // or is empty — a single pick goes through speciesValue as before. Passing
  // the setter is what enables the mode (only for a new diary observation,
  // where the list is always multi-select).
  // Whole items, not ids: the editor needs each one's speciesData to show the
  // offline-created observations before they sync.
  multiSpecies?: SpeciesDropdownItem[];
  setMultiSpecies?: (items: SpeciesDropdownItem[]) => void;
}

const ObservationForm = ({
  formData,
  setFormData,
  errors,
  setErrors,
  territoryValue,
  setTerritoryValue,
  speciesValue,
  setSpeciesValue,
  placeValue,
  setPlaceValue,
  onAddNewPlace,
  speciesData,
  setSpeciesData,
  placeData,
  setPlaceData,
  isDiaryMode = false,
  isEditMode = false,
  diaryDate,
  onEditDiary,
  existingSpecies,
  photos,
  onPickPhotos,
  onRemovePhoto,
  openSpeciesSignal,
  multiSpecies = [],
  setMultiSpecies,
}: ObservationFormProps) => {
  const { t } = useTranslation();
  const { language } = useLanguage();
  const { Colors } = useTheme();
  const {
    locationCoords,
    locationAvailable,
    permissionStatus,
    requestLocation,
  } = useLocation();
  const { date } = useFilters();

  useEffect(() => {
    if (!territoryValue) return;
    if (permissionStatus === "denied") return;
    if (locationAvailable) return;

    requestLocation();
  }, [territoryValue]);

  const handleLocationUnavailable = useLocationUnavailable();

  const isDiaryCreate = isDiaryMode && !isEditMode;
  const isDiaryEdit = isDiaryMode && isEditMode;
  const hideDiaryFields = isDiaryCreate || isDiaryEdit;
  const allowMultiSpecies = isDiaryCreate && !!setMultiSpecies;
  const isMultiSpecies = allowMultiSpecies && multiSpecies.length > 1;
  const multiSpeciesIds = multiSpecies.map((item) => item.value);

  const {
    query: queryMyCountries,
    sort: countriesSort,
    onSortChange: onCountriesSortChange,
  } = useDropdownQuery({
    type: "CountriesDropdown",
    queryFn: (sort) => fetchMyCountries(false, sort),
    params: [language],
    enabled: !hideDiaryFields,
  });

  const {
    query: queryPlaces,
    sort: placesSort,
    onSortChange: onPlacesSortChange,
  } = useDropdownQuery({
    type: "PlacesDropdown",
    queryFn: (sort) => fetchMyPlaces(territoryValue, locationCoords, sort),
    params: [territoryValue, roundCoords(locationCoords)],
    enabled: !!territoryValue && !hideDiaryFields,
    locationAvailable,
    requestLocation,
    permissionStatus,
    onLocationUnavailable: handleLocationUnavailable,
  });

  const {
    query: querySpecies,
    sort: speciesSort,
    onSortChange: onSpeciesSortChange,
  } = useDropdownQuery({
    type: "SpeciesDropdown",
    queryFn: (sort) => fetchSpecies(territoryValue, sort, date),
    params: [territoryValue, language, date],
    enabled: !!territoryValue && date !== undefined,
  });

  useEffect(() => {
    if (!querySpecies.data || !speciesValue) return;
    const found = querySpecies.data.find((item) => item.value === speciesValue);
    if (!found) {
      setSpeciesValue(null);
      return;
    }
    // The label for an already set species. useEditorForm looks it up in the
    // react-query cache once, on mount — and a freshly created account has no
    // dropdown cache yet, so a field with `defaultSpecies` (from a species page,
    // from the statistics) looked empty while holding a value. The list has
    // arrived — take the label from it.
    if (!speciesData) setSpeciesData(found);
    // Dependencies are curated: speciesData is deliberately not here — the effect
    // already runs when the list arrives, and re-running because of its own write
    // is pointless.
  }, [querySpecies.data]);

  // speciesValue keeps the first of several chosen species, so the required
  // field check and everything else built around a single species keep
  // working; the editor reads the whole set from multiSpecies on save.
  const applySpeciesSelection = (values: (string | number)[]) => {
    const items = values
      .map((value) => querySpecies.data?.find((item) => item.value === value))
      .filter((item): item is SpeciesDropdownItem => !!item);
    const first = (items[0]?.value as number | undefined) ?? null;
    setMultiSpecies?.(items.length > 1 ? items : []);
    setSpeciesValue(first);
    setSpeciesData(items[0] ?? null);
    setFormData((prev) => ({ ...prev, species: first }));
    setErrors((prev) => ({ ...prev, species: undefined }));
  };

  const removeSpecies = (id: SpeciesDropdownItem["value"]) =>
    applySpeciesSelection(multiSpeciesIds.filter((v) => v !== id));
  const removeSpeciesLabel = (option: SpeciesDropdownItem) =>
    `${t("remove")}: ${option.name_lang ?? option.label}`;

  const renderMultiSpecies = (open: () => void) => (
    <Pressable
      onPress={open}
      style={[
        styles.multiSpecies,
        { borderColor: Colors.border, backgroundColor: Colors.primary100 },
      ]}
      {...nestedActions(
        multiSpecies.map((option) => ({
          name: `remove-${option.value}`,
          label: removeSpeciesLabel(option),
          onPress: () => removeSpecies(option.value),
        })),
      )}
      testID="multi-species-summary"
    >
      <View style={styles.multiSpeciesHeader}>
        <Text style={[styles.multiSpeciesTitle, { color: Colors.textMain }]}>
          {t("species_selected_count", { count: multiSpecies.length })}
        </Text>
        <Ionicons name="create-outline" size={18} color={Colors.main100} />
      </View>
      <View style={styles.chips}>
        {multiSpecies.map((option) => {
          const id = option.value;
          return (
            <View
              key={id}
              style={[styles.chip, { backgroundColor: Colors.main300 }]}
            >
              <Text
                style={[styles.chipText, { color: Colors.textMain }]}
                numberOfLines={1}
              >
                {option.name_lang ?? option.label}
              </Text>
              <Pressable
                onPress={() => removeSpecies(id)}
                hitSlop={8}
                {...nestedButton(removeSpeciesLabel(option))}
                testID={`multi-species-remove-${id}`}
              >
                <Ionicons
                  name="close-circle"
                  size={16}
                  color={Colors.textSecondary}
                />
              </Pressable>
            </View>
          );
        })}
      </View>
      <Text style={[styles.multiSpeciesHint, { color: Colors.textSecondary }]}>
        {t("multi_species_after_save_hint")}
      </Text>
    </Pressable>
  );

  // Optional, and never filled in on its own: the chip stays empty until the
  // user picks a time (see TimeChip).
  const timeChip = (
    <TimeChip
      value={formData.time ?? null}
      onChange={(newTime) =>
        setFormData((prev) => ({ ...prev, time: newTime }))
      }
      testID="observation-time-chip"
    />
  );

  // Photo year: a photo more than three days off the observation's date does
  // not count, and the author used to learn it only after saving. Offered, not
  // applied: the photo may be the one that is wrong. A diary owns the date of
  // its observations, so there is nothing to change there.
  const photoDay = hideDiaryFields
    ? null
    : suggestDateFromPhotos(photos, formData.date_time);

  const applyPhotoDay = () => {
    setFormData((prev) => ({ ...prev, date_time: photoDay }));
    setErrors((prev) => ({ ...prev, date_time: undefined }));
  };

  // formatDateLong parses with Date(), which reads a bare "YYYY-MM-DD" as UTC
  // and lands on the previous day west of Greenwich — the explicit local
  // midnight keeps the diary's own date.
  const diaryDateText = diaryDate
    ? formatDateLong(`${diaryDate}T00:00:00`)
    : null;

  const DiaryBanner = () => (
    <Pressable
      onPress={onEditDiary}
      style={[
        styles.diaryBanner,
        {
          backgroundColor: Colors.primary300,
          borderColor: Colors.border,
        },
      ]}
    >
      <View style={styles.diaryBannerLeft}>
        <View style={styles.diaryBannerTop}>
          <Ionicons
            name="book-outline"
            size={15}
            color={Colors.textSecondary}
          />
          <Text style={[styles.diaryBannerText, { color: Colors.textMain }]}>
            {t("diary_fields_hint")}
          </Text>
        </View>
        <View style={styles.diaryBannerFields}>
          <View style={styles.diaryBannerField}>
            <Ionicons
              name="flag-outline"
              size={12}
              color={Colors.textSecondary}
            />
            <Text
              style={[
                styles.diaryBannerFieldText,
                { color: Colors.textSecondary },
              ]}
            >
              {t("country")}
            </Text>
          </View>
          <View style={styles.diaryBannerField}>
            <Ionicons
              name="calendar-outline"
              size={12}
              color={Colors.textSecondary}
            />
            <Text
              style={[
                styles.diaryBannerFieldText,
                { color: Colors.textSecondary },
              ]}
            >
              {t("date")}
            </Text>
          </View>
          <View style={styles.diaryBannerField}>
            <Ionicons
              name="location-outline"
              size={12}
              color={Colors.textSecondary}
            />
            <Text
              style={[
                styles.diaryBannerFieldText,
                { color: Colors.textSecondary },
              ]}
            >
              {t("place")}
            </Text>
          </View>
          <View style={styles.diaryBannerField}>
            <Ionicons
              name="lock-closed-outline"
              size={12}
              color={Colors.textSecondary}
            />
            <Text
              style={[
                styles.diaryBannerFieldText,
                { color: Colors.textSecondary },
              ]}
            >
              {t("privacy")}
            </Text>
          </View>
        </View>
      </View>
      <Ionicons name="chevron-forward" size={15} color={Colors.textSecondary} />
    </Pressable>
  );

  return (
    <View style={styles.container}>
      <Section
        title={t("section_main")}
        required
        collapsible={!hideDiaryFields}
      >
        {!hideDiaryFields && (
          <DropdownInput
            placeholder={t("select_country")}
            value={territoryValue}
            setValue={(val) => {
              setTerritoryValue(val as number | null);
              setFormData((prev) => ({
                ...prev,
                territory: val as number | null,
              }));
              setErrors((prev) => ({ ...prev, territory: undefined }));
              setPlaceValue(null);
            }}
            query={queryMyCountries}
            error={errors.territory}
            type="CountriesDropdown"
            sort={countriesSort}
            onSortChange={onCountriesSortChange}
          />
        )}

        <DropdownInput
          placeholder={t("select_species")}
          value={speciesValue}
          setValue={(val) => {
            setMultiSpecies?.([]);
            setSpeciesValue(val as number);
            setFormData((prev) => ({ ...prev, species: val as number }));
            setErrors((prev) => ({ ...prev, species: undefined }));
            const found = querySpecies.data?.find((item) => item.value === val);
            setSpeciesData(found ?? null);
          }}
          query={querySpecies}
          disabled={!territoryValue}
          error={errors.species}
          renderOption={({
            item,
            selected,
            onSelect,
            onClose,
            index,
            multiple,
            checked,
            onToggle,
          }) => (
            <SpeciesOptionRow
              item={item}
              selected={selected}
              onSelect={onSelect}
              onClose={onClose}
              disabled={existingSpecies?.has(item.value)}
              index={index}
              multiple={multiple}
              checked={checked}
              onToggle={onToggle}
            />
          )}
          allowMultiple={allowMultiSpecies}
          selectedValues={isMultiSpecies ? multiSpeciesIds : undefined}
          onConfirmMultiple={applySpeciesSelection}
          renderTrigger={isMultiSpecies ? renderMultiSpecies : undefined}
          speciesData={speciesData ?? undefined}
          openSignal={openSpeciesSignal}
          type="SpeciesDropdown"
          sort={speciesSort}
          onSortChange={onSpeciesSortChange}
        />

        {hideDiaryFields ? (
          <View
            style={[
              styles.diaryDateRow,
              {
                borderColor: Colors.border,
                backgroundColor: Colors.primary100,
              },
            ]}
            testID="observation-diary-date"
          >
            <Ionicons
              name="book-outline"
              size={16}
              color={Colors.textSecondary}
            />
            <Text
              style={[styles.diaryDateText, { color: Colors.textSecondary }]}
              numberOfLines={1}
            >
              {diaryDateText ?? t("diary_date")}
            </Text>
            <View
              style={[styles.divider, { backgroundColor: Colors.border }]}
            />
            {timeChip}
          </View>
        ) : (
          <DateInput
            testID="observation-date-input"
            value={formData.date_time ?? null}
            onChange={(newDate) => {
              setFormData((prev) => ({ ...prev, date_time: newDate }));
              setErrors((prev) => ({ ...prev, date_time: undefined }));
            }}
            placeholder={t("observation_date")}
            error={errors.date_time}
            allowClear={false}
            style={{ marginVertical: 16 }}
            trailing={timeChip}
          />
        )}

        {!hideDiaryFields && (
          <PrivacyToggle
            value={formData.private ?? false}
            onChange={(val) =>
              setFormData((prev) => ({ ...prev, private: val }))
            }
          />
        )}
      </Section>

      {!hideDiaryFields && (
        <Section
          title={t("section_where")}
          hint={t("optional")}
          collapsible={true}
        >
          <PlaceBlock
            territoryValue={territoryValue}
            placeValue={placeValue}
            setPlaceValue={setPlaceValue}
            setFormData={setFormData}
            onAddNewPlace={onAddNewPlace}
            queryPlaces={queryPlaces}
            sort={placesSort}
            onSortChange={onPlacesSortChange}
            placeData={placeData}
            setPlaceData={setPlaceData}
            locationAvailable={locationAvailable}
            onLocationUnavailable={handleLocationUnavailable}
            showLocationPrivacy={!formData.private && !!placeValue}
            privateLocation={formData.location_private}
            setPrivateLocation={(val: boolean) =>
              setFormData((prev) => ({ ...prev, location_private: val }))
            }
          />
        </Section>
      )}

      {/* A photo belongs to one observation, so it can't be shared across
          several species — they get photos one by one after saving. */}
      {!isMultiSpecies && (
        <Section
          title={t("section_photos")}
          hint={t("optional")}
          collapsible={true}
          collapsed={photos.length === 0}
        >
          <ObservationPhotoPicker
            photos={photos}
            onPicked={onPickPhotos}
            onRemove={onRemovePhoto}
          />
          {photoDay && (
            <Pressable
              onPress={applyPhotoDay}
              style={({ pressed }) => [
                styles.photoDay,
                {
                  borderColor: Colors.border,
                  backgroundColor: Colors.primary300,
                },
                pressed && styles.pressed,
              ]}
              accessibilityRole="button"
              testID="observation-photo-date-hint"
            >
              <Ionicons
                name="calendar-outline"
                size={18}
                color={Colors.main100}
              />
              <View style={styles.photoDayTexts}>
                <Text style={{ color: Colors.textMain }}>
                  {t("photo_date_hint", { date: formatDateLong(photoDay) })}
                </Text>
                <Text style={[styles.photoDayAction, { color: Colors.main100 }]}>
                  {t("photo_date_apply")}
                </Text>
              </View>
            </Pressable>
          )}
        </Section>
      )}

      {/* Count and notes are per species too: one value copied into every
          observation of the set would be wrong for all but one of them. */}
      {!isMultiSpecies && (
        <Section
          title={t("section_details")}
          hint={t("optional")}
          collapsible={true}
          collapsed={formData.quantity == null && !formData.notes}
        >
          <Input
            value={
              formData?.quantity != null ? formData.quantity.toString() : ""
            }
            keyboardType="numeric"
            onUpdateValue={(val) =>
              setFormData((prev) => ({
                ...prev,
                quantity: val?.trim() === "" ? null : Number(val.trim()),
              }))
            }
            error={errors.quantity}
            isInvalid={!!errors.quantity}
            placeholder={t("quantity_placeholder")}
            birdSvg
          />
          <Input
            value={formData.notes ?? ""}
            onUpdateValue={(val) =>
              setFormData((prev) => ({ ...prev, notes: val }))
            }
            error={errors.notes}
            isInvalid={!!errors.notes}
            icon="document-text-outline"
            placeholder={t("add_a_note")}
            multiline
          />
        </Section>
      )}
      {isDiaryEdit && <DiaryBanner />}
    </View>
  );
};

export default ObservationForm;

const styles = StyleSheet.create({
  container: {
    padding: 12,
  },
  multiSpecies: {
    borderWidth: 1,
    borderRadius: 8,
    padding: 10,
    gap: 8,
  },
  multiSpeciesHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  multiSpeciesTitle: {
    fontSize: 16,
    fontWeight: "600",
  },
  multiSpeciesHint: {
    fontSize: 12,
  },
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    maxWidth: "100%",
    borderRadius: 14,
    paddingVertical: 4,
    paddingLeft: 10,
    paddingRight: 6,
  },
  chipText: {
    fontSize: 14,
    flexShrink: 1,
  },
  diaryDateRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    height: 40,
    marginVertical: 16,
    paddingHorizontal: 8,
    borderWidth: 1,
    borderRadius: 6,
  },
  diaryDateText: {
    flex: 1,
    fontSize: 16,
  },
  photoDay: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 10,
    padding: 10,
    borderWidth: 1,
    borderRadius: 8,
  },
  photoDayTexts: {
    flex: 1,
    gap: 2,
  },
  photoDayAction: {
    fontWeight: "600",
  },
  pressed: {
    opacity: 0.6,
  },
  divider: {
    width: StyleSheet.hairlineWidth,
    height: 22,
  },
  diaryBanner: {
    flexDirection: "row",
    alignItems: "center",
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 12,
  },
  diaryBannerLeft: {
    flex: 1,
  },
  diaryBannerText: {
    fontSize: 13,
    flex: 1,
  },
  diaryBannerTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  diaryBannerFields: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
    marginTop: 8,
  },
  diaryBannerField: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },
  diaryBannerFieldText: {
    fontSize: 11,
  },
});
