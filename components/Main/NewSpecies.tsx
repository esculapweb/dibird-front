import { FC, useCallback } from "react";
import { StyleSheet, Text, View, TouchableOpacity } from "react-native";
import { useTranslation } from "react-i18next";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";

import WidgetError from "./WidgetError";
import { useTheme, ThemeColors } from "../../store/theme-context";
import SpeciesRowsSkeleton from "./SpeciesRowsSkeleton";
import { useList } from "../../hooks/useList";
import { useActivity } from "../../hooks/useActivity";
import SpeciesThumb from "../Taxonomy/SpeciesThumb";
import { useOpenSpecies } from "../../hooks/useOpenSpecies";
import { formatDateShort } from "../../util/helpers";
import { fetchStat } from "../../util/fetches";
import { StaleTime } from "../../constants/staleTime";
import { whileFocused } from "../../util/whileFocused";
import { Filters, AppStackNavigationProp, SpeciesItem } from "../../types";

const H_PAD = 16;
const IMAGE_SIZE = 48;

interface NewSpeciesProps {
  filters: Filters;
  filtersLoaded: boolean;
  // See Sparkline's prop of the same name.
  isFocused?: boolean;
}

const NewSpecies: FC<NewSpeciesProps> = ({ filters, filtersLoaded, isFocused }) => {
  const navigation = useNavigation<AppStackNavigationProp>();
  const openSpecies = useOpenSpecies();
  const { t } = useTranslation();
  const { Colors } = useTheme();
  const styles = stylesFn(Colors);
  const focusOptions =
    isFocused === undefined ? undefined : whileFocused(isFocused);

  const fetchStatSeen = useCallback(
    (
      filters: Filters,
      sort: string | null,
      search: string | null,
      page: number,
    ) => {
      const { place: _place, species: _species, ...seenFilters } = filters;
      return fetchStat(
        { ...seenFilters, seen: true },
        sort ?? undefined,
        search ?? "",
        page,
      );
    },
    [],
  );

  const {
    data: newSpeciesData,
    isLoading,
    isError,
    refetch,
  } = useList({
    screenName: "Stat",
    fetchFunction: fetchStatSeen,
    filters,
    sort: "-seen,-date_time",
    tabsMode: "seen",
    enabled: filtersLoaded,
    staleTime: StaleTime.FIVE_MINUTES,
    focusOptions,
  });

  // How many species are new for the period — the activity chart's total in
  // its "new species" mode. Same query key as the Sparkline, so it is served
  // from that cache. The list below shows only the three latest of them, and
  // "all" opens exactly this many.
  const { data: activity } = useActivity(filters, "newSpecies", focusOptions);
  const newTotal = activity?.meta?.total ?? 0;

  const isYearFilter =
    filters?.date?.type === "year" || filters?.date?.type === "this_year";

  const data = newSpeciesData?.pages?.[0]?.results?.slice(0, 3) ?? [];

  const handleNavigate = (item: SpeciesItem) => {
    navigation.navigate("Observations", {
      filtersOverride: {
        territory: filters.territory ?? null,
        place: null,
        species: item.species_id,
        speciesName: item.sp_name_lang,
        date: filters.date ?? null,
      },
    });
  };

  if (isLoading) {
    return (
      <>
        <View style={styles.sectionHeader}>
          <Text style={styles.groupLabel}>{t("new_species")}</Text>
        </View>
        <SpeciesRowsSkeleton imageSize={IMAGE_SIZE} />
      </>
    );
  }

  if (isError && data.length === 0)
    return <WidgetError title={t("new_species")} onRetry={refetch} />;
  if (data.length === 0) return null;

  return (
    <>
      <View style={styles.sectionHeader}>
        <Text style={styles.groupLabel} testID="new-species-title">
          {t("new_species")}
          {newTotal > 0 ? ` · ${newTotal}` : ""}
        </Text>
        <TouchableOpacity
          onPress={() =>
            navigation.navigate("Stat", {
              filtersOverride: {
                ...filters,
                place: null,
                species: null,
              },
              seenMode: "seen",
              o: "-seen,-date_time",
            })
          }
          hitSlop={8}
        >
          <View style={styles.seeAllRow}>
            <Text style={styles.seeAll}>{t("all")}</Text>
            {/* An icon, not a "→" in the text: some Android system fonts
                draw that character as garbage. */}
            <Ionicons name="arrow-forward" size={14} color={Colors.main100} />
          </View>
        </TouchableOpacity>
      </View>

      <View style={styles.nsList}>
        {data.map((item, i) => {
          const dateShort = formatDateShort(item.min_date);
          if (!dateShort) return null;
          const { d, y } = dateShort;
          return (
            <TouchableOpacity
              key={item.species_id}
              style={[
                styles.nsRow,
                i < data.length - 1 ? styles.nsRowDivider : null,
              ]}
              activeOpacity={0.7}
              onPress={() => handleNavigate(item)}
            >
              <SpeciesThumb
                thumb={item.sp_thumb}
                size={IMAGE_SIZE}
                radius={12}
                onPress={() => openSpecies(item.segment, "new_species")}
                testID={`new-species-thumb-${item.species_id}`}
              />
              <View style={styles.nsNames}>
                <Text style={styles.nsCommon} numberOfLines={2}>
                  {item.sp_name_lang}
                </Text>
                <Text style={styles.nsLatin} numberOfLines={1}>
                  {item.sp_latin}
                </Text>
              </View>
              <Text style={styles.nsDate}>
                {d}
                {!isYearFilter && <Text>{`\n${y}`}</Text>}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </>
  );
};

export default NewSpecies;

const stylesFn = (Colors: ThemeColors) =>
  StyleSheet.create({
    sectionHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginTop: 4,
      marginBottom: 0,
    },
    groupLabel: {
      fontSize: 15,
      fontWeight: "600",
      color: Colors.textMain,
      marginLeft: H_PAD,
      marginBottom: 8,
    },
    seeAllRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      marginRight: H_PAD,
    },
    seeAll: {
      fontSize: 14,
      fontWeight: "500",
      color: Colors.main100,
    },
    nsList: {
      marginHorizontal: H_PAD,
      borderRadius: 14,
      overflow: "hidden",
      marginBottom: 12,
    },
    nsRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingHorizontal: 14,
      paddingVertical: 10,
      backgroundColor: Colors.primary100,
    },
    nsRowDivider: {
      borderBottomWidth: 0.5,
      borderBottomColor: Colors.divider,
    },
    nsNames: { flex: 1 },
    nsCommon: {
      fontSize: 15,
      fontWeight: "500",
      color: Colors.textMain,
    },
    nsLatin: {
      fontSize: 13,
      color: Colors.textSecondary,
      fontStyle: "italic",
      marginTop: 2,
    },
    nsDate: {
      fontSize: 13,
      color: Colors.textSecondary,
      flexShrink: 0,
      textAlign: "right",
    },
  });
