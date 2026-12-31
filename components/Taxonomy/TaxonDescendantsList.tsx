import { ReactNode, useMemo, useState } from "react";
import {
  SectionList,
  View,
  Text,
  StyleSheet,
  Pressable,
  RefreshControl,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { useNavigation } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useOpenSpecies } from "../../hooks/useOpenSpecies";
import { SpeciesLayout } from "../../hooks/useSpeciesViewMode";

import SearchInput from "../ui/SearchInput";
import SortLine from "../Sort/SortLine";
import { createSearchMatcher } from "../../util/speciesSearch";
import { compareNames } from "../../util/compareNames";
import EmptyState from "../Empty/EmptyState";
import TaxonRow from "./TaxonRow";
import SpeciesTile, { PHOTO_GRID_COLUMNS } from "./SpeciesTile";
import { GRID_GAP } from "../ui/ItemsList";
import { useTheme, ThemeColors } from "../../store/theme-context";
import { latinPart } from "../../util/taxonomy";
import { AppStackNavigationProp, TaxonDescendant } from "../../types";

interface GenusSection {
  genus: TaxonDescendant | null;
  data: TaxonDescendant[];
}

interface TaxonDescendantsListProps {
  // The flat depth-ordered tree a family/genus detail carries: each genus
  // (depth 4) is followed by its own species (depth 5).
  descendants: TaxonDescendant[];
  // A genus page is a single group, so repeating its name above the species
  // would just be noise — only families need the per-genus headers.
  showGroupHeaders?: boolean;
  // Same values as the list endpoint's `o` (name/-name/ioc_id/-ioc_id), but
  // applied locally: the whole subtree is already here, and it arrives in
  // taxonomic order, so "ioc_id" is simply the order it came in.
  sort?: string | null;
  // Opens the host's sort sheet; without it the list doesn't name its order.
  onSortPress?: () => void;
  emptyMessage: string;
  listHeader?: ReactNode;
  // The subtree comes from the parent screen's query, so refreshing it is
  // that screen's job — this just wires up the gesture.
  onRefresh?: () => void;
  isRefreshing?: boolean;
  // Rows or the photo grid (useSpeciesViewMode).
  layout?: SpeciesLayout;
  showCaptions?: boolean;
}

// SectionList has no numColumns, so the grid is built by hand: the species
// are cut into rows of tiles. The plain list goes through the same path with
// rows of one, which keeps a single SectionList for both layouts.
const toRows = (
  species: TaxonDescendant[],
  size: number,
): TaxonDescendant[][] => {
  const rows: TaxonDescendant[][] = [];
  for (let i = 0; i < species.length; i += size)
    rows.push(species.slice(i, i + size));
  return rows;
};

const sortSections = (
  sections: GenusSection[],
  sort: string | null,
): GenusSection[] => {
  if (!sort || sort === "ioc_id") return sections;
  if (sort === "-ioc_id")
    return sections
      .slice()
      .reverse()
      .map((s) => ({ ...s, data: s.data.slice().reverse() }));

  const direction = sort.startsWith("-") ? -1 : 1;
  const byName = (a: string, b: string) => direction * compareNames(a, b);

  return sections
    .map((section) => ({
      ...section,
      data: section.data
        .slice()
        .sort((a, b) => byName(a.d_name_lang, b.d_name_lang)),
    }))
    .sort((a, b) => byName(a.genus?.d_name ?? "", b.genus?.d_name ?? ""));
};

const groupByGenus = (descendants: TaxonDescendant[]): GenusSection[] => {
  const sections: GenusSection[] = [];

  for (const d of descendants) {
    if (d.depth < 5) {
      sections.push({ genus: d, data: [] });
      continue;
    }
    // Species arriving before any genus (shouldn't happen, but the tree is
    // built from raw depths) still need somewhere to go.
    if (sections.length === 0) sections.push({ genus: null, data: [] });
    sections[sections.length - 1].data.push(d);
  }

  return sections;
};

const LIST_PADDING = 8;

const TaxonDescendantsList = ({
  descendants,
  showGroupHeaders = false,
  sort = null,
  onSortPress,
  emptyMessage,
  listHeader,
  onRefresh,
  isRefreshing,
  layout = "list",
  showCaptions = true,
}: TaxonDescendantsListProps) => {
  const { t } = useTranslation();
  const { Colors } = useTheme();
  const styles = stylesFn(Colors);
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<AppStackNavigationProp>();
  const openSpecies = useOpenSpecies();
  const [search, setSearch] = useState("");

  // Everything is already in memory (one detail request brings the whole
  // subtree), so filtering is local and instant — no debounce needed.
  const sections = useMemo(() => {
    const grouped = sortSections(groupByGenus(descendants), sort);
    if (!search.trim()) return grouped.filter((s) => s.data.length > 0);

    // Any of the names — Latin, English, Russian — whatever the UI language
    // (Notion #497); ё in the query decided over genera and species alike.
    const matches = createSearchMatcher(
      search,
      grouped.flatMap((s) => (s.genus ? [s.genus, ...s.data] : s.data)),
      (d: TaxonDescendant) => [d.d_name, d.d_name_lang, d.d_name_en, d.d_name_ru],
    );
    return grouped
      .map((section) => {
        if (section.genus && matches(section.genus)) return section;
        return { ...section, data: section.data.filter(matches) };
      })
      .filter((section) => section.data.length > 0);
  }, [descendants, search, sort]);

  const isPhotos = layout === "photos";
  // The genus grouping belongs to the list only, the way the checklist's
  // grid drops its order/family headers: the grid is one run of birds. A
  // section without a genus draws no header (see renderSectionHeader).
  // Flattened after filtering, and re-sorted as a whole by name — sorted per
  // genus, the gallery would read A–Z several times over. Taxonomic order
  // needs nothing: the sections already follow one another in it.
  const rowSections = useMemo(() => {
    if (!isPhotos)
      return sections.map((section) => ({
        genus: section.genus,
        count: section.data.length,
        data: toRows(section.data, 1),
      }));

    const species = sections.flatMap((section) => section.data);
    if (sort === "name" || sort === "-name") {
      const direction = sort === "name" ? 1 : -1;
      species.sort(
        (a, b) => direction * compareNames(a.d_name_lang, b.d_name_lang),
      );
    }
    if (species.length === 0) return [];
    return [
      {
        genus: null,
        count: species.length,
        data: toRows(species, PHOTO_GRID_COLUMNS),
      },
    ];
  }, [sections, isPhotos, sort]);

  const renderTile = (item: TaxonDescendant) => (
    <SpeciesTile
      title={item.d_name_lang}
      thumb={item.thumb}
      statusCode={item.d_status}
      showCaption={showCaptions}
      onPress={() => openSpecies(item.d_segment, "taxon_group")}
      testID={`species-tile-${item.d_segment}`}
    />
  );

  return (
    <SectionList
      testID="items-list"
      // Same reason as ItemsList's key: a list that changes shape under
      // mounted rows is better remounted than recycled.
      key={layout}
      sections={rowSections}
      keyExtractor={(row) => row[0].d_segment}
      stickySectionHeadersEnabled={false}
      contentContainerStyle={[
        styles.list,
        // Nothing sits under this list (the group page has no tab bar), so
        // its end has to clear the home indicator / navigation bar itself.
        { paddingBottom: LIST_PADDING + insets.bottom },
        sections.length === 0 && { flexGrow: 1 },
      ]}
      ListHeaderComponent={
        <>
          {listHeader}
          <SearchInput
            value={search}
            onChange={setSearch}
            onClear={() => setSearch("")}
            placeholder={t("search")}
          />
          {onSortPress && <SortLine sort={sort} onPress={onSortPress} />}
        </>
      }
      renderSectionHeader={({ section }) => {
        if (!showGroupHeaders || !section.genus) return null;
        const genus = section.genus;
        return (
          <Pressable
            style={({ pressed }) => [
              styles.genusHeader,
              pressed && styles.genusHeaderPressed,
            ]}
            onPress={() =>
              navigation.navigate("TaxonGroupDetail", {
                segment: genus.d_segment,
                rank: 4,
              })
            }
          >
            <Text style={styles.genusName} numberOfLines={1}>
              {genus.d_name}
            </Text>
            <Text style={styles.genusCount}>{section.count}</Text>
            <Ionicons
              name="chevron-forward"
              size={16}
              color={Colors.textSecondary}
            />
          </Pressable>
        );
      }}
      renderItem={({ item: row }) => {
        if (isPhotos)
          return (
            <View style={styles.gridRow}>
              {row.map((item) => (
                <View
                  key={item.d_segment}
                  style={[
                    styles.cell,
                    { width: `${100 / PHOTO_GRID_COLUMNS}%` },
                  ]}
                >
                  {renderTile(item)}
                </View>
              ))}
            </View>
          );

        const item = row[0];
        return (
          <TaxonRow
            title={item.d_name_lang}
            latin={latinPart(item.d_name, item.d_name_lang)}
            thumb={item.thumb}
            statusCode={item.d_status}
            onPress={() => openSpecies(item.d_segment, "taxon_group")}
          />
        );
      }}
      ListEmptyComponent={
        search ? (
          <EmptyState
            icon="search-outline"
            message={t("nothing_found")}
            actions={[{ label: t("reset_filters"), onPress: () => setSearch("") }]}
          />
        ) : (
          <EmptyState icon="leaf-outline" message={emptyMessage} />
        )
      }
      refreshControl={
        onRefresh ? (
          <RefreshControl
            refreshing={!!isRefreshing}
            onRefresh={onRefresh}
            tintColor={Colors.textMain}
            colors={[Colors.textMain]}
          />
        ) : undefined
      }
      initialNumToRender={12}
      maxToRenderPerBatch={10}
      windowSize={5}
      removeClippedSubviews
    />
  );
};

export default TaxonDescendantsList;

const stylesFn = (Colors: ThemeColors) =>
  StyleSheet.create({
    list: { paddingHorizontal: 12, paddingVertical: LIST_PADDING },
    // The same cell geometry as ItemsList's grid — see there.
    gridRow: { flexDirection: "row", marginHorizontal: -GRID_GAP / 2 },
    cell: { padding: GRID_GAP / 2 },
    genusHeader: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingHorizontal: 4,
      paddingTop: 14,
      paddingBottom: 6,
    },
    genusHeaderPressed: { opacity: 0.6 },
    genusName: {
      flex: 1,
      fontSize: 13,
      fontWeight: "700",
      fontStyle: "italic",
      color: Colors.textMain,
    },
    genusCount: {
      fontSize: 12,
      fontWeight: "600",
      color: Colors.textSecondary,
    },
  });
