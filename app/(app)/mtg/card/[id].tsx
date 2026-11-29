import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputInstance,
} from 'react-native';

import { ApiCredit } from '../../../../components/ApiCredit';
import { DetailHeader, DetailScroll, DetailSection } from '../../../../components/DetailLayout';
import { MtgCardImage } from '../../../../components/MtgCardImage';
import { PrimaryButton } from '../../../../components/PrimaryButton';
import { useAuth } from '../../../../lib/auth';
import { useHousehold } from '../../../../lib/householdContext';
import { availableCopies, FinishCounts } from '../../../../lib/deckUsage';
import { addMtgCardFromScryfall, attachCardBacks, deleteMtgCard, getMtgPrinting, MtgCard, updateMtgCardQty } from '../../../../lib/mtgCards';
import { getPrintingDeckUsage } from '../../../../lib/mtgDecks';
import { canDeleteOwned, isWriter } from '../../../../lib/roles';
import { getScryfallCard } from '../../../../lib/scryfall';
import { radius, spacing, useTheme } from '../../../../lib/theme';

const MAX_QTY = 2_147_483_647;

function parseCopyCount(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const next = Number(raw);
  if (!Number.isSafeInteger(next) || next > MAX_QTY) return null;
  return next;
}

function confirmRemove(title: string, message: string, onConfirm: () => void) {
  if (Platform.OS === 'web') {
    if (globalThis.confirm(`${title}\n\n${message}`)) onConfirm();
    return;
  }
  Alert.alert(title, message, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Remove', style: 'destructive', onPress: onConfirm },
  ]);
}

export default function MtgCardDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { colors } = useTheme();
  const { user } = useAuth();
  const { household } = useHousehold();
  const [printing, setPrinting] = useState<{ nonfoil: MtgCard | null; foil: MtgCard | null } | null>(null);
  const [deckUsage, setDeckUsage] = useState<FinishCounts>({ nonfoil: 0, foil: 0 });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [qtyDraft, setQtyDraft] = useState<{ card: MtgCard; value: string } | null>(null);
  const writer = household ? isWriter(household.role) : false;

  const load = useCallback(async () => {
    if (!id || !household) return;
    const loaded = await getMtgPrinting(id);
    if (!loaded) {
      setPrinting(null);
      setDeckUsage({ nonfoil: 0, foil: 0 });
      return;
    }
    const rows = [loaded.nonfoil, loaded.foil].filter((row): row is MtgCard => row != null);
    const scryfallId = rows[0]?.scryfallId;
    const [filled, usage] = await Promise.all([
      attachCardBacks(rows),
      scryfallId ? getPrintingDeckUsage(scryfallId) : Promise.resolve({ nonfoil: 0, foil: 0 }),
    ]);
    const byId = new Map(filled.map((row) => [row.id, row]));
    setPrinting({
      nonfoil: loaded.nonfoil ? byId.get(loaded.nonfoil.id) ?? loaded.nonfoil : null,
      foil: loaded.foil ? byId.get(loaded.foil.id) ?? loaded.foil : null,
    });
    setDeckUsage(usage);
  }, [household, id]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setLoading(true);
      void load()
        .catch((error) => {
          if (!active) return;
          const message = error instanceof Error ? error.message : 'Could not load this card.';
          Alert.alert('Error', message);
          setPrinting(null);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
      return () => {
        active = false;
      };
    }, [load]),
  );

  const canEditRow = (card: MtgCard) =>
    household != null && canDeleteOwned(household.role, card.addedBy, user?.id ?? null);

  const commitQty = (card: MtgCard, next: number) => {
    if (!printing || next === card.qty) return;
    const other = card.foil ? printing.nonfoil : printing.foil;
    const apply = async () => {
      setBusy(true);
      try {
        if (next < 1) {
          await deleteMtgCard(card.id);
          if (!other) {
            router.back();
            return;
          }
          setPrinting((current) => (current ? { ...current, [card.foil ? 'foil' : 'nonfoil']: null } : current));
          return;
        }
        await updateMtgCardQty(card.id, next);
        setPrinting((current) =>
          current ? { ...current, [card.foil ? 'foil' : 'nonfoil']: { ...card, qty: next } } : current,
        );
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Could not update quantity.';
        Alert.alert('Error', message);
      } finally {
        setBusy(false);
      }
    };

    if (next < 1) {
      const which = card.foil ? 'foil' : 'non-foil';
      const message = other
        ? `Remove the ${which} copies of "${card.name}"?`
        : `Remove "${card.name}" from the collection?`;
      confirmRemove('Remove card?', message, () => void apply());
      return;
    }
    void apply();
  };

  const changeQty = (card: MtgCard, delta: number) => {
    commitQty(card, card.qty + delta);
  };

  const openQty = (card: MtgCard) => {
    if (busy) return;
    setQtyDraft({ card, value: String(card.qty) });
  };

  const saveQtyDraft = () => {
    if (!qtyDraft) return;
    const next = parseCopyCount(qtyDraft.value);
    if (next == null) return;
    const card = qtyDraft.card;
    setQtyDraft(null);
    if (next < 1 && Platform.OS !== 'web') {
      setTimeout(() => commitQty(card, next), 350);
      return;
    }
    commitQty(card, next);
  };

  const addFinish = async (foil: boolean) => {
    const scryfallId = printing?.nonfoil?.scryfallId ?? printing?.foil?.scryfallId;
    if (!scryfallId || busy) return;
    setBusy(true);
    try {
      const scry = await getScryfallCard(scryfallId);
      const saved = await addMtgCardFromScryfall(scry, { foil });
      setPrinting((current) => (current ? { ...current, [foil ? 'foil' : 'nonfoil']: saved } : current));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not add this card.';
      Alert.alert('Could not add card', message);
    } finally {
      setBusy(false);
    }
  };

  const removePrinting = async () => {
    if (!printing) return;
    const rows = [printing.nonfoil, printing.foil].filter((row): row is MtgCard => row != null);
    setBusy(true);
    try {
      for (const row of rows) await deleteMtgCard(row.id);
      router.back();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not remove this card.';
      Alert.alert('Error', message);
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  const card = printing?.nonfoil ?? printing?.foil ?? null;
  if (!printing || !card) {
    return (
      <View style={styles.centered}>
        <Text style={{ color: colors.textSecondary }}>Card not found.</Text>
      </View>
    );
  }

  const subtitle = [card.setName ?? card.setCode?.toUpperCase(), card.collectorNumber].filter(Boolean).join(' · ');
  const rows = [printing.nonfoil, printing.foil].filter((row): row is MtgCard => row != null);
  const canRemove = rows.length > 0 && rows.every((row) => canEditRow(row));
  const foilOnly = printing.nonfoil == null && printing.foil != null;
  const owned = { nonfoil: printing.nonfoil?.qty ?? 0, foil: printing.foil?.qty ?? 0 };
  const available = availableCopies(owned, deckUsage);

  return (
    <>
      <Stack.Screen options={{ title: '' }} />
      <DetailScroll>
        <DetailHeader
          art={
            <MtgCardImage
              uri={card.imageUri}
              backUri={card.backImageUri}
              title={card.name}
              foil={foilOnly}
              style={styles.art}
              placeholderColor={colors.surfaceElevated}
              placeholderTextColor={colors.textTertiary}
            />
          }
          title={card.name}
          subtitle={subtitle || null}
        />

        {card.typeLine || card.manaCost ? (
          <DetailSection title="Card">
            {card.manaCost ? <Text style={[styles.body, { color: colors.textSecondary }]}>{card.manaCost}</Text> : null}
            {card.typeLine ? <Text style={[styles.body, { color: colors.textSecondary }]}>{card.typeLine}</Text> : null}
            {card.rarity ? <Text style={[styles.body, { color: colors.textSecondary }]}>{card.rarity}</Text> : null}
          </DetailSection>
        ) : null}

        <DetailSection title="In your collection">
          <View style={styles.countRow}>
            <FinishQty
              label="Non-foil"
              card={printing.nonfoil}
              name={card.name}
              canEdit={printing.nonfoil != null && canEditRow(printing.nonfoil)}
              canAdd={writer && printing.nonfoil == null}
              busy={busy}
              onDelta={(delta) => printing.nonfoil && changeQty(printing.nonfoil, delta)}
              onSet={() => printing.nonfoil && openQty(printing.nonfoil)}
              onAdd={() => void addFinish(false)}
            />
            <FinishQty
              label="Foil"
              card={printing.foil}
              name={card.name}
              canEdit={printing.foil != null && canEditRow(printing.foil)}
              canAdd={writer && printing.foil == null}
              busy={busy}
              onDelta={(delta) => printing.foil && changeQty(printing.foil, delta)}
              onSet={() => printing.foil && openQty(printing.foil)}
              onAdd={() => void addFinish(true)}
            />
            <CountCell label="Total" value={(printing.nonfoil?.qty ?? 0) + (printing.foil?.qty ?? 0)} headed />
          </View>
          <Text style={[styles.deckCaption, { color: colors.textSecondary }]}>In decks</Text>
          <View style={styles.countRow}>
            <CountCell label="Non-foil in decks" value={deckUsage.nonfoil} />
            <CountCell label="Foil in decks" value={deckUsage.foil} />
            <CountCell label="Total in decks" value={deckUsage.nonfoil + deckUsage.foil} />
          </View>
          <Text style={[styles.deckCaption, { color: colors.textSecondary }]}>Available</Text>
          <View style={styles.countRow}>
            <CountCell label="Non-foil available" value={available.nonfoil} />
            <CountCell label="Foil available" value={available.foil} />
            <CountCell label="Total available" value={available.nonfoil + available.foil} />
          </View>
          {printing.nonfoil ? <AddedLine card={printing.nonfoil} finish="Non-foil" /> : null}
          {printing.foil ? <AddedLine card={printing.foil} finish="Foil" /> : null}
        </DetailSection>

        {canRemove ? (
          <PrimaryButton
            label="Remove from library"
            onPress={() => {
              const both = printing.nonfoil != null && printing.foil != null;
              confirmRemove(
                'Remove card?',
                both
                  ? `Remove "${card.name}" from the collection? This removes the non-foil and foil copies.`
                  : `Remove "${card.name}" from the collection?`,
                () => void removePrinting(),
              );
            }}
            loading={busy}
            variant="danger"
          />
        ) : null}
        <ApiCredit providers={['scryfall']} />
      </DetailScroll>
      {qtyDraft ? (
        <QtyPrompt
          finish={qtyDraft.card.foil ? 'foil' : 'non-foil'}
          value={qtyDraft.value}
          onChange={(value) => setQtyDraft((current) => (current ? { ...current, value } : current))}
          onCancel={() => setQtyDraft(null)}
          onSave={saveQtyDraft}
        />
      ) : null}
    </>
  );
}

function QtyPrompt({
  finish,
  value,
  onChange,
  onCancel,
  onSave,
}: {
  finish: string;
  value: string;
  onChange: (value: string) => void;
  onCancel: () => void;
  onSave: () => void;
}) {
  const { colors } = useTheme();
  const inputRef = useRef<TextInputInstance>(null);
  const canSave = parseCopyCount(value) != null;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onCancel} onShow={() => inputRef.current?.focus()}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.promptRoot}
      >
        <Pressable
          onPress={onCancel}
          accessibilityRole="button"
          accessibilityLabel="Cancel"
          style={[styles.promptBackdrop, { backgroundColor: colors.overlay }]}
        />
        <View style={[styles.prompt, { backgroundColor: colors.surface }]}>
          <Text style={[styles.promptTitle, { color: colors.text }]}>Set {finish} quantity</Text>
          <Text style={[styles.promptHint, { color: colors.textSecondary }]}>
            Type the number of copies. 0 removes this finish.
          </Text>
          <TextInput
            ref={inputRef}
            value={value}
            onChangeText={(text) => onChange(text.replace(/\D/g, ''))}
            onSubmitEditing={() => {
              if (canSave) onSave();
            }}
            keyboardType="number-pad"
            inputMode="numeric"
            selectTextOnFocus
            accessibilityLabel={`${finish} quantity`}
            placeholderTextColor={colors.placeholder}
            style={[
              styles.promptInput,
              { color: colors.text, backgroundColor: colors.background, borderColor: colors.border },
            ]}
          />
          <View style={styles.promptActions}>
            <Pressable
              onPress={onCancel}
              accessibilityRole="button"
              accessibilityLabel="Cancel"
              style={styles.promptCancel}
            >
              <Text style={[styles.promptCancelLabel, { color: colors.textSecondary }]}>Cancel</Text>
            </Pressable>
            <Pressable
              onPress={onSave}
              disabled={!canSave}
              accessibilityRole="button"
              accessibilityLabel="Save quantity"
              accessibilityState={{ disabled: !canSave }}
              style={[styles.promptSave, { backgroundColor: colors.accent, opacity: canSave ? 1 : 0.5 }]}
            >
              <Text style={[styles.promptSaveLabel, { color: colors.accentText }]}>Save</Text>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function FinishQty({
  label,
  card,
  name,
  canEdit,
  canAdd,
  busy,
  onDelta,
  onSet,
  onAdd,
}: {
  label: string;
  card: MtgCard | null;
  name: string;
  canEdit: boolean;
  canAdd: boolean;
  busy: boolean;
  onDelta: (delta: number) => void;
  onSet: () => void;
  onAdd: () => void;
}) {
  const { colors } = useTheme();
  const qty = card?.qty ?? 0;
  const finish = label.toLowerCase();
  const showMinus = canEdit;
  const showPlus = canEdit || canAdd;

  return (
    <View style={styles.countCol}>
      <Text style={[styles.finishLabel, { color: colors.text }]}>{label}</Text>
      <View style={styles.valueLine}>
        {showMinus ? (
          <Pressable
            onPress={() => onDelta(-1)}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel={`Decrease ${finish} ${name}`}
            style={styles.qtyButton}
          >
            <Text style={{ color: colors.accent, fontWeight: '700', fontSize: 22 }}>−</Text>
          </Pressable>
        ) : showPlus ? (
          <View style={styles.qtyButton} />
        ) : null}
        {canEdit ? (
          <Pressable
            onPress={onSet}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel={`Set ${finish} quantity, ${qty}`}
            hitSlop={8}
          >
            <Text
              style={[
                styles.qty,
                styles.qtySettable,
                { color: qty > 0 ? colors.text : colors.textTertiary, textDecorationColor: colors.textSecondary },
              ]}
            >
              {qty}
            </Text>
          </Pressable>
        ) : (
          <Text style={[styles.qty, { color: qty > 0 ? colors.text : colors.textTertiary }]}>{qty}</Text>
        )}
        {showPlus ? (
          <Pressable
            onPress={() => (canEdit ? onDelta(1) : onAdd())}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel={canEdit ? `Increase ${finish} ${name}` : `Add ${finish} ${name}`}
            style={styles.qtyButton}
          >
            <Text style={{ color: colors.accent, fontWeight: '700', fontSize: 22 }}>+</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

function CountCell({ label, value, headed = false }: { label: string; value: number; headed?: boolean }) {
  const { colors } = useTheme();

  return (
    <View style={styles.countCol} accessible accessibilityLabel={`${label} ${value}`}>
      {headed ? <Text style={[styles.finishLabel, { color: colors.text }]}>{label}</Text> : null}
      <View style={headed ? styles.valueLine : styles.deckValue}>
        <Text style={[styles.qty, { color: value > 0 ? colors.text : colors.textTertiary }]}>{value}</Text>
      </View>
    </View>
  );
}

function AddedLine({ card, finish }: { card: MtgCard; finish: string }) {
  const { colors } = useTheme();

  return (
    <Text style={[styles.added, { color: colors.textSecondary }]}>
      {finish} added {new Date(card.addedAt).toLocaleDateString()}
      {card.addedByName ? ` · ${card.addedByName}` : ''}
    </Text>
  );
}

const styles = StyleSheet.create({
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  art: {
    width: 120,
    height: 168,
    borderRadius: 8,
  },
  body: {
    fontSize: 16,
    lineHeight: 24,
  },
  countRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  countCol: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  valueLine: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  qty: {
    fontSize: 22,
    fontWeight: '700',
    minWidth: 24,
    textAlign: 'center',
  },
  qtySettable: {
    textDecorationLine: 'underline',
  },
  promptRoot: {
    flex: 1,
    justifyContent: 'flex-start',
    paddingTop: 120,
    paddingHorizontal: spacing.md,
  },
  promptBackdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  prompt: {
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  promptTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  promptHint: {
    fontSize: 14,
    lineHeight: 20,
  },
  promptInput: {
    minHeight: 48,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    fontSize: 22,
    fontWeight: '700',
    textAlign: 'center',
  },
  promptActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  promptCancel: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  promptCancelLabel: {
    fontSize: 16,
    fontWeight: '600',
  },
  promptSave: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
  },
  promptSaveLabel: {
    fontSize: 16,
    fontWeight: '700',
  },
  qtyButton: {
    width: 36,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  finishLabel: {
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'center',
  },
  deckCaption: {
    fontSize: 14,
    fontWeight: '600',
    marginTop: spacing.xs,
  },
  deckValue: {
    minHeight: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  added: {
    fontSize: 14,
    lineHeight: 20,
  },
});
