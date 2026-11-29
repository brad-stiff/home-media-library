import { useRouter } from 'expo-router';
import { useState, useSyncExternalStore } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';

import { ApiCredit } from '../../../components/ApiCredit';
import { MediaGate } from '../../../components/MediaGate';
import { MtgCardImage } from '../../../components/MtgCardImage';
import { PrimaryButton } from '../../../components/PrimaryButton';
import { WriterOnly } from '../../../components/WriterOnly';
import { addMtgCardFromScryfall } from '../../../lib/mtgCards';
import {
  clearMtgScanSession,
  getMtgScanSession,
  removeCertain,
  removeNeedsReview,
  resolveNeedsReview,
  setCertainFoil,
  subscribeMtgScanSession,
  type ScanNeedsReviewItem,
} from '../../../lib/mtgScanSession';
import { scryfallImageUri, type ScryfallCard } from '../../../lib/scryfall';
import { radius, spacing, typeScale, useTheme } from '../../../lib/theme';

function CandidatePicker({
  item,
  onPick,
  onSkip,
}: {
  item: ScanNeedsReviewItem;
  onPick: (card: ScryfallCard) => void;
  onSkip: () => void;
}) {
  const { colors } = useTheme();

  return (
    <View style={[styles.reviewBlock, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Text style={[styles.reviewTitle, { color: colors.text }]}>
        {item.qty > 1 ? `${item.qty}× ` : ''}
        {item.ocrName ?? 'Unknown card'}
      </Text>
      <Text style={{ color: colors.textSecondary }}>
        {[item.ocrSet?.toUpperCase(), item.ocrCollector].filter(Boolean).join(' · ') ||
          'Pick the printing'}
      </Text>
      {item.candidates.length === 0 ? (
        <Text style={{ color: colors.textTertiary, marginTop: spacing.sm }}>
          No Scryfall matches. Skip or search later.
        </Text>
      ) : (
        item.candidates.map((card) => (
          <Pressable
            key={card.id}
            onPress={() => onPick(card)}
            style={[styles.candidate, { borderColor: colors.border }]}
          >
            <MtgCardImage
              uri={scryfallImageUri(card, 'small')}
              style={styles.thumb}
              placeholderColor={colors.surfaceElevated}
            />
            <View style={styles.meta}>
              <Text style={{ color: colors.text, fontWeight: '600' }} numberOfLines={2}>
                {card.name}
              </Text>
              <Text style={{ color: colors.textSecondary }} numberOfLines={1}>
                {[card.set?.toUpperCase(), card.collector_number, card.set_name]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </View>
            <Text style={{ color: colors.accent, fontWeight: '700' }}>Use</Text>
          </Pressable>
        ))
      )}
      <Pressable onPress={onSkip} accessibilityRole="button" style={styles.skip}>
        <Text style={{ color: colors.danger, fontWeight: '600' }}>Skip</Text>
      </Pressable>
    </View>
  );
}

function ScanConfirmScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const session = useSyncExternalStore(subscribeMtgScanSession, getMtgScanSession, getMtgScanSession);
  const [saving, setSaving] = useState(false);
  const [pickingId, setPickingId] = useState<string | null>(
    session.needsReview[0]?.id ?? null,
  );

  const openReview = session.needsReview.find((row) => row.id === pickingId) ?? session.needsReview[0] ?? null;

  const confirmAll = async () => {
    if (session.needsReview.length > 0) {
      Alert.alert(
        'Review remaining cards',
        'Pick a printing or skip each card that needs review before confirming.',
      );
      setPickingId(session.needsReview[0]?.id ?? null);
      return;
    }
    if (session.certain.length === 0) {
      clearMtgScanSession();
      router.dismissAll();
      return;
    }

    setSaving(true);
    try {
      for (const row of session.certain) {
        await addMtgCardFromScryfall(row.card, { qty: row.qty, foil: row.foil });
      }
      clearMtgScanSession();
      router.dismissAll();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not add cards.';
      Alert.alert('Error', message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.container}>
      <FlatList
        data={session.certain}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View style={styles.headerBlock}>
            {session.needsReview.length > 0 ? (
              <>
                <Text style={[typeScale.title, { color: colors.text }]}>Needs review</Text>
                <Text style={{ color: colors.textSecondary, marginBottom: spacing.sm }}>
                  {session.needsReview.length} left — pick a printing or skip.
                </Text>
                {openReview ? (
                  <CandidatePicker
                    item={openReview}
                    onPick={(card) => {
                      resolveNeedsReview(openReview.id, card);
                      const next = getMtgScanSession().needsReview[0];
                      setPickingId(next?.id ?? null);
                    }}
                    onSkip={() => {
                      removeNeedsReview(openReview.id);
                      const next = getMtgScanSession().needsReview[0];
                      setPickingId(next?.id ?? null);
                    }}
                  />
                ) : null}
                {session.needsReview.length > 1 ? (
                  <View style={styles.reviewTabs}>
                    {session.needsReview.map((row, index) => (
                      <Pressable
                        key={row.id}
                        onPress={() => setPickingId(row.id)}
                        style={[
                          styles.reviewTab,
                          {
                            backgroundColor:
                              row.id === openReview?.id ? colors.accentMuted : colors.surfaceElevated,
                          },
                        ]}
                      >
                        <Text
                          style={{
                            color: row.id === openReview?.id ? colors.accent : colors.textSecondary,
                            fontWeight: '600',
                            fontSize: 12,
                          }}
                        >
                          {index + 1}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                ) : null}
              </>
            ) : null}
            <Text style={[typeScale.title, { color: colors.text, marginTop: spacing.md }]}>
              Ready to add
            </Text>
            <Text style={{ color: colors.textSecondary, marginBottom: spacing.sm }}>
              Set foil per row, then confirm all.
            </Text>
            {session.certain.length === 0 ? (
              <Text style={{ color: colors.textTertiary }}>No cards ready yet.</Text>
            ) : null}
          </View>
        }
        ListFooterComponent={
          <View style={styles.footer}>
            <PrimaryButton
              label={
                session.needsReview.length > 0
                  ? 'Resolve review first'
                  : `Confirm ${session.certain.reduce((n, row) => n + row.qty, 0)}`
              }
              onPress={() => void confirmAll()}
              loading={saving}
              disabled={saving || (session.certain.length === 0 && session.needsReview.length === 0)}
            />
            <ApiCredit providers={['scryfall']} />
          </View>
        }
        renderItem={({ item }) => (
          <View style={[styles.row, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <MtgCardImage
              uri={scryfallImageUri(item.card, 'small')}
              foil={item.foil}
              style={styles.thumb}
              placeholderColor={colors.surfaceElevated}
            />
            <View style={styles.meta}>
              <Text style={[styles.name, { color: colors.text }]} numberOfLines={2}>
                {item.qty > 1 ? `${item.qty}× ` : ''}
                {item.card.name}
              </Text>
              <Text style={{ color: colors.textSecondary }} numberOfLines={1}>
                {[item.card.set?.toUpperCase(), item.card.collector_number].filter(Boolean).join(' · ')}
              </Text>
              <View style={styles.foilRow}>
                <Text style={{ color: colors.textSecondary, fontWeight: '600' }}>Foil</Text>
                <Switch value={item.foil} onValueChange={(foil) => setCertainFoil(item.id, foil)} />
              </View>
            </View>
            <Pressable
              onPress={() => removeCertain(item.id)}
              accessibilityRole="button"
              accessibilityLabel={`Remove ${item.card.name}`}
              hitSlop={8}
            >
              <Text style={{ color: colors.danger, fontWeight: '600' }}>Remove</Text>
            </Pressable>
          </View>
        )}
      />
      {saving ? (
        <View style={[styles.savingOverlay, { backgroundColor: colors.overlay }]}>
          <ActivityIndicator color={colors.accent} size="large" />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  list: {
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.xl,
  },
  headerBlock: {
    paddingTop: spacing.sm,
    gap: spacing.xs,
  },
  reviewBlock: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  reviewTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  candidate: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  skip: {
    alignSelf: 'flex-start',
    paddingVertical: spacing.xs,
  },
  reviewTabs: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginBottom: spacing.sm,
  },
  reviewTab: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: spacing.sm,
  },
  thumb: {
    width: 44,
    height: 62,
    borderRadius: 6,
  },
  meta: {
    flex: 1,
    gap: 4,
  },
  name: {
    fontSize: 16,
    fontWeight: '600',
  },
  foilRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  footer: {
    marginTop: spacing.md,
    gap: spacing.md,
  },
  savingOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default function ScanConfirmRoute() {
  return (
    <WriterOnly>
      <MediaGate type="mtg">
        <ScanConfirmScreen />
      </MediaGate>
    </WriterOnly>
  );
}
