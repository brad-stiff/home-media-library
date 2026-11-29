import { ReactNode, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { BucketSummary } from '../lib/catalogOverview';
import { radius, spacing, typeScale, useTheme } from '../lib/theme';
import { ChevronIcon } from './icons';

const MAX_COLUMNS = 3;
const MIN_TILE = spacing.xl * 4;

type CatalogOverviewProps = {
  titleCount: number;
  bucketCount: number;
  titleSingular: string;
  titlePlural: string;
  bucketSingular: string;
  bucketPlural: string;
  sectionLabel: string;
  allLabel: string;
  emptyFilterMessage: string;
  buckets: BucketSummary[];
  onOpenBucket: (key: string) => void;
  onOpenAll: () => void;
  bottomPad: number;
  filtering: boolean;
  refreshing: boolean;
  onRefresh: () => void;
  footer?: ReactNode;
};

type PadTile = { key: string; pad: true };
type GridTile = BucketSummary | PadTile;

function tally(count: number, singular: string, plural: string): string {
  return `${count.toLocaleString()} ${count === 1 ? singular : plural}`;
}

function gridTiles(buckets: BucketSummary[], columns: number): GridTile[] {
  if (buckets.length === 0) return [];
  const remainder = buckets.length % columns;
  if (remainder === 0) return buckets;
  return [
    ...buckets,
    ...Array.from({ length: columns - remainder }, (_, index) => ({ key: `pad-${index}`, pad: true as const })),
  ];
}

function isPad(item: GridTile): item is PadTile {
  return 'pad' in item;
}

function columnCount(listWidth: number): number {
  if (listWidth <= 0) return 2;
  const row = listWidth - spacing.md * 2;
  const fitted = Math.floor((row + spacing.sm) / (MIN_TILE + spacing.sm));
  return Math.min(MAX_COLUMNS, Math.max(2, fitted));
}

function columnWidth(listWidth: number, columns: number): number {
  const row = listWidth - spacing.md * 2;
  const gaps = spacing.sm * Math.max(0, columns - 1);
  return Math.max(0, Math.floor((row - gaps) / columns));
}

export function CatalogOverview({
  titleCount,
  bucketCount,
  titleSingular,
  titlePlural,
  bucketSingular,
  bucketPlural,
  sectionLabel,
  allLabel,
  emptyFilterMessage,
  buckets,
  onOpenBucket,
  onOpenAll,
  bottomPad,
  filtering,
  refreshing,
  onRefresh,
  footer,
}: CatalogOverviewProps) {
  const { colors } = useTheme();
  const { width: windowWidth } = useWindowDimensions();
  const [listWidth, setListWidth] = useState(0);
  const width = listWidth || windowWidth;
  const columns = columnCount(width);
  const tileWidth = columnWidth(width, columns);
  const columnStyle =
    tileWidth > 0
      ? { width: tileWidth, maxWidth: tileWidth, flexBasis: tileWidth, flexGrow: 0, flexShrink: 0 }
      : null;
  const tiles = gridTiles(buckets, columns);
  const totals = [
    tally(titleCount, titleSingular, titlePlural),
    tally(bucketCount, bucketSingular, bucketPlural),
  ].join(' · ');

  return (
    <FlatList
      key={columns}
      data={tiles}
      numColumns={columns}
      columnWrapperStyle={tiles.length > 0 ? styles.row : undefined}
      keyExtractor={(item) => item.key}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      onLayout={(event) => {
        const next = event.nativeEvent.layout.width;
        setListWidth((current) => (current === next ? current : next));
      }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
      contentContainerStyle={[styles.list, { paddingBottom: bottomPad }]}
      ListFooterComponent={footer ? <View>{footer}</View> : undefined}
      ListHeaderComponent={
        <View style={styles.header}>
          <Text accessibilityRole="summary" style={[typeScale.body, { color: colors.text }]}>
            {totals}
          </Text>
          <Pressable
            onPress={onOpenAll}
            accessibilityRole="button"
            accessibilityLabel={allLabel}
            style={[styles.allRow, { backgroundColor: colors.surface, borderColor: colors.border }]}
          >
            <Text style={[typeScale.body, { color: colors.text, fontWeight: '600' }]}>{allLabel}</Text>
            <ChevronIcon color={colors.textTertiary} />
          </Pressable>
          <Text style={[typeScale.label, { color: colors.textTertiary }]}>{sectionLabel}</Text>
        </View>
      }
      ListEmptyComponent={
        filtering ? (
          <Text style={[typeScale.body, { color: colors.textSecondary, paddingVertical: spacing.md }]}>
            {emptyFilterMessage}
          </Text>
        ) : undefined
      }
      renderItem={({ item }) => {
        if (isPad(item)) return <View style={[styles.tile, columnStyle]} />;
        const countLabel = tally(item.count, titleSingular, titlePlural);
        return (
          <Pressable
            onPress={() => onOpenBucket(item.key)}
            accessibilityRole="button"
            accessibilityLabel={`${item.label}, ${countLabel}`}
            style={({ pressed }) => [
              styles.tile,
              styles.tileFace,
              columnStyle,
              { backgroundColor: colors.surface, borderColor: colors.border },
              pressed && styles.tilePressed,
            ]}
          >
            <Text style={[typeScale.caption, styles.name, { color: colors.text }]} numberOfLines={2}>
              {item.label}
            </Text>
            <Text style={[typeScale.caption, styles.detail, { color: colors.textSecondary }]} numberOfLines={1}>
              {countLabel}
            </Text>
          </Pressable>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  list: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
  },
  header: {
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  allRow: {
    minHeight: 44,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  row: {
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  tile: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    minWidth: 0,
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: 44,
    overflow: 'hidden',
  },
  tileFace: {
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
    justifyContent: 'center',
  },
  tilePressed: {
    opacity: 0.7,
  },
  name: {
    fontWeight: '600',
    textAlign: 'center',
    width: '100%',
  },
  detail: {
    textAlign: 'center',
    width: '100%',
  },
});
