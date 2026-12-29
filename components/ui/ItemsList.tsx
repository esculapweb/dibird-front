import { Fragment, useMemo } from "react";
import {
  FlatList,
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  FlatListProps,
  ListRenderItem,
  RefreshControl,
} from "react-native";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useTheme, ThemeColors } from "../../store/theme-context";
import EmptyState from "../Empty/EmptyState";
import { EmptyStateProps, ItemSection } from "../../types";

interface ItemsListProps<T> {
  data: T[];
  onEndReached?: () => void;
  isLoadingMore?: boolean;
  renderItem: ListRenderItem<T>;
  keyExtractor: (item: T, index: number) => string;
  emptyType?: "filtered" | string;
  onClear?: () => void;
  noItems?: EmptyStateProps;
  listHeader?: FlatListProps<T>["ListHeaderComponent"];
  // Pull to refresh. Lists are cached (some for a day) and revalidate on
  // their own schedule; this is the way to ask for fresh data right now.
  onRefresh?: () => void;
  isRefreshing?: boolean;
  // A grid instead of rows (the species photo layout). Each item gets an
  // equal-width cell, so renderItem only has to fill the width it is given.
  numColumns?: number;
  // Pass when nothing sits between the list and the bottom of the screen.
  // The screen runs under the home indicator / edge-to-edge navigation bar,
  // so without it the last row stopped under them (landscape, 2026-12-17).
  // Off by default: a list above a tab bar must not get it — the bar already
  // clears the inset, and the list would end in an empty gap.
  bottomInset?: boolean;
  // Splits the items into titled groups. Groups come in the order of their
  // first item and items keep theirs inside a group; items without a section
  // are drawn with no header. Pass a stable function — a new one regroups.
  getSection?: (item: T) => ItemSection | null;
  // For a list under a search field pinned above it: scrolling the results is
  // the only way to get the keyboard off them.
  keyboardDismissMode?: FlatListProps<T>["keyboardDismissMode"];
}

type SectionedRow<T> =
  | { type: "header"; section: ItemSection; count: number }
  | { type: "items"; items: T[] };

// FlatList's numColumns knows nothing of groups, so the rows are cut by hand,
// as in TaxonDescendantsList: a group's last row must end where the group does.
const toSectionedRows = <T,>(
  data: T[],
  getSection: (item: T) => ItemSection | null,
  size: number,
): SectionedRow<T>[] => {
  const groups = new Map<
    string | null,
    { section: ItemSection | null; items: T[] }
  >();
  for (const item of data) {
    const section = getSection(item);
    const group = groups.get(section?.key ?? null);
    if (group) group.items.push(item);
    else groups.set(section?.key ?? null, { section, items: [item] });
  }

  const rows: SectionedRow<T>[] = [];
  for (const { section, items } of groups.values()) {
    if (section) rows.push({ type: "header", section, count: items.length });
    for (let i = 0; i < items.length; i += size)
      rows.push({ type: "items", items: items.slice(i, i + size) });
  }
  return rows;
};

const LIST_PADDING = 8;

export const LIST_SIDE_PADDING = 12;

// Space between grid cells, in both directions.
export const GRID_GAP = 6;

const ItemsList = <T,>({
  data,
  onEndReached,
  isLoadingMore,
  renderItem,
  keyExtractor,
  emptyType,
  onClear,
  noItems,
  listHeader,
  onRefresh,
  isRefreshing,
  numColumns = 1,
  bottomInset = false,
  getSection,
  keyboardDismissMode,
}: ItemsListProps<T>) => {
  const { Colors } = useTheme();
  const styles = useMemo(() => stylesFn(Colors), [Colors]);
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const isGrid = numColumns > 1;

  // Fixed-width cells rather than flex: 1 items, so a half-empty last row
  // keeps its tiles the size of every other row's instead of stretching them.
  const gridRenderItem: ListRenderItem<T> = (info) => (
    <View style={[styles.cell, { width: `${100 / numColumns}%` }]}>
      {renderItem(info)}
    </View>
  );

  const sectionedRows = useMemo(
    () => (getSection ? toSectionedRows(data, getSection, numColumns) : null),
    [data, getSection, numColumns],
  );

  const renderSectionedRow: ListRenderItem<SectionedRow<T>> = ({
    item: row,
    index,
    separators,
  }) => {
    if (row.type === "header")
      return (
        <View style={styles.sectionHeader} testID={`section-${row.section.key}`}>
          <Text
            style={styles.sectionTitle}
            numberOfLines={1}
            accessibilityRole="header"
          >
            {row.section.title}
          </Text>
          <Text style={styles.sectionCount}>{row.count}</Text>
        </View>
      );

    const renderCell = isGrid ? gridRenderItem : renderItem;
    return (
      <View style={isGrid && [styles.sectionRow, styles.gridRow]}>
        {row.items.map((item, i) => (
          <Fragment key={keyExtractor(item, i)}>
            {renderCell({ item, index, separators })}
          </Fragment>
        ))}
      </View>
    );
  };

  const getEmptyProps = (): EmptyStateProps | null => {
    if (!emptyType) return null;

    if (emptyType === "filtered") {
      return {
        icon: "search-outline",
        message: t("nothing_found"),
        actions: [
          { label: t("reset_filters"), onPress: onClear ?? (() => {}) },
        ],
      };
    }

    return noItems ?? null;
  };

  const emptyProps = getEmptyProps();

  const listProps = {
    testID: "items-list",
    contentContainerStyle: [
      styles.list,
      bottomInset && { paddingBottom: LIST_PADDING + insets.bottom },
      data.length === 0 && { flexGrow: 1 },
    ],
    onEndReached: () => {
      if (!isLoadingMore && data.length > 0) {
        onEndReached?.();
      }
    },
    onEndReachedThreshold: 0.5,
    ListHeaderComponent: listHeader,
    ListEmptyComponent:
      data.length === 0 && emptyProps ? (
        <EmptyState key="empty-state" {...(emptyProps as EmptyStateProps)} />
      ) : undefined,
    ListFooterComponent: isLoadingMore ? (
      <ActivityIndicator
        key="footer-loader"
        size="small"
        color={Colors.textMain}
        style={{ marginVertical: 10 }}
      />
    ) : undefined,
    refreshControl: onRefresh ? (
      <RefreshControl
        refreshing={!!isRefreshing}
        onRefresh={onRefresh}
        tintColor={Colors.textMain}
        colors={[Colors.textMain]}
      />
    ) : undefined,
    // Without this a tap on a row while the header's search field has
    // focus is spent on dismissing the keyboard, so the first tap looks
    // like it did nothing (same as SelectListModal's list).
    keyboardShouldPersistTaps: "handled" as const,
    keyboardDismissMode,
    initialNumToRender: 12,
    maxToRenderPerBatch: 10,
    windowSize: 5,
    removeClippedSubviews: true,
  };

  if (sectionedRows)
    return (
      <FlatList
        {...listProps}
        key="sections"
        data={sectionedRows}
        keyExtractor={(row, index) =>
          row.type === "header"
            ? `section-${row.section.key}`
            : keyExtractor(row.items[0], index)
        }
        renderItem={renderSectionedRow}
      />
    );

  return (
    <FlatList
      {...listProps}
      // FlatList can't change numColumns on a mounted list (it throws), so
      // switching rows ↔ grid has to mount a fresh one.
      key={`columns-${numColumns}`}
      data={data}
      keyExtractor={keyExtractor}
      renderItem={isGrid ? gridRenderItem : renderItem}
      numColumns={numColumns}
      // The cells' padding makes the gaps; pulling each row out by half a
      // gap keeps the outer tiles flush with the header above them.
      columnWrapperStyle={isGrid ? styles.gridRow : undefined}
    />
  );
};

export default ItemsList;

const stylesFn = (Colors: ThemeColors) =>
  StyleSheet.create({
    list: {
      paddingHorizontal: LIST_SIDE_PADDING,
      paddingVertical: LIST_PADDING,
    },
    gridRow: { marginHorizontal: -GRID_GAP / 2 },
    cell: { padding: GRID_GAP / 2 },
    sectionRow: { flexDirection: "row" },
    // Matches the genus headers of TaxonDescendantsList.
    sectionHeader: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingHorizontal: 4,
      paddingTop: 14,
      paddingBottom: 6,
    },
    sectionTitle: {
      flex: 1,
      fontSize: 13,
      fontWeight: "700",
      color: Colors.textMain,
    },
    sectionCount: { fontSize: 12, color: Colors.textSecondary },
  });
