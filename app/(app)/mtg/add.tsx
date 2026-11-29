import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { MediaGate } from '../../../components/MediaGate';
import { WriterOnly } from '../../../components/WriterOnly';
import { isMtgOcrSupported } from '../../../lib/mtgOcr';
import { clearMtgScanSession } from '../../../lib/mtgScanSession';
import { radius, spacing, typeScale, useTheme } from '../../../lib/theme';

function AddMtgChooserScreen() {
  const router = useRouter();
  const { colors } = useTheme();

  return (
    <View style={styles.container}>
      <Text style={[typeScale.body, styles.lead, { color: colors.textSecondary }]}>
        Add a card from a photo scan or by searching Scryfall.
      </Text>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Scan cards"
        onPress={() => {
          clearMtgScanSession();
          router.push('/mtg/scan');
        }}
        style={({ pressed }) => [
          styles.option,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
            opacity: pressed ? 0.85 : 1,
          },
        ]}
      >
        <Text style={[styles.optionTitle, { color: colors.text }]}>Scan</Text>
        <Text style={{ color: colors.textSecondary }}>
          {isMtgOcrSupported
            ? 'Point the camera at cards. Confirm foil and uncertain printings when you are done.'
            : 'Needs a native Alcove build with on-device OCR. Search still works in Expo Go.'}
        </Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Search Scryfall"
        onPress={() => router.push('/mtg/search')}
        style={({ pressed }) => [
          styles.option,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
            opacity: pressed ? 0.85 : 1,
          },
        ]}
      >
        <Text style={[styles.optionTitle, { color: colors.text }]}>Search</Text>
        <Text style={{ color: colors.textSecondary }}>Find a printing by name on Scryfall.</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: spacing.lg,
    gap: spacing.md,
  },
  lead: {
    marginBottom: spacing.sm,
  },
  option: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  optionTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
});

export default function AddMtgCardRoute() {
  return (
    <WriterOnly>
      <MediaGate type="mtg">
        <AddMtgChooserScreen />
      </MediaGate>
    </WriterOnly>
  );
}
