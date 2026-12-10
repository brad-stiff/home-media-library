import { CameraView, useCameraPermissions } from 'expo-camera';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MediaGate } from '../../../components/MediaGate';
import { PrimaryButton } from '../../../components/PrimaryButton';
import { WriterOnly } from '../../../components/WriterOnly';
import { extractMtgCardText, isMtgOcrSupported } from '../../../lib/mtgOcr';
import { resolveMtgScanFromOcr } from '../../../lib/mtgScanResolve';
import {
  clearMtgScanSession,
  enqueueCertain,
  enqueueNeedsReview,
  getMtgScanSession,
  sessionQueueCount,
  subscribeMtgScanSession,
} from '../../../lib/mtgScanSession';
import { deleteTempFile } from '../../../lib/tempFile';
import { radius, spacing, typeScale, useTheme } from '../../../lib/theme';

const CAPTURE_INTERVAL_MS = 1200;
const SAME_CARD_DEBOUNCE_MS = 2500;

function ScanUnsupported() {
  const router = useRouter();
  const { colors } = useTheme();

  return (
    <View style={[styles.centered, { backgroundColor: colors.background, padding: spacing.lg }]}>
      <Text style={[typeScale.title, { color: colors.text, textAlign: 'center' }]}>
        Native build required
      </Text>
      <Text style={[typeScale.body, styles.unsupportedBody, { color: colors.textSecondary }]}>
        Card scan uses on-device OCR, which is not in Expo Go. Run a development build of Alcove
        (`npx expo run:ios` or `npx expo run:android`), or use Search instead.
      </Text>
      <PrimaryButton label="Search instead" onPress={() => router.replace('/mtg/search')} />
      <Pressable onPress={() => router.back()} style={styles.secondary}>
        <Text style={{ color: colors.textSecondary, fontWeight: '600' }}>Cancel</Text>
      </Pressable>
    </View>
  );
}

function MtgScanScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);
  const busyRef = useRef(false);
  const lastFingerprintRef = useRef<{ value: string; at: number } | null>(null);
  const [status, setStatus] = useState<'idle' | 'reading'>('idle');

  const session = useSyncExternalStore(subscribeMtgScanSession, getMtgScanSession, getMtgScanSession);
  const queued = sessionQueueCount(session);

  const processFrame = useCallback(async () => {
    if (busyRef.current || !cameraRef.current) return;
    busyRef.current = true;
    setStatus('reading');
    let photoUri: string | undefined;
    try {
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.55,
        shutterSound: false,
      });
      photoUri = photo?.uri;
      if (!photoUri) return;

      const lines = await extractMtgCardText(photoUri);
      if (lines.length === 0) return;

      const result = await resolveMtgScanFromOcr(lines);
      if (result.kind === 'empty' || !result.parse.fingerprint) return;

      const now = Date.now();
      const last = lastFingerprintRef.current;
      if (
        last &&
        last.value === result.parse.fingerprint &&
        now - last.at < SAME_CARD_DEBOUNCE_MS
      ) {
        return;
      }
      lastFingerprintRef.current = { value: result.parse.fingerprint, at: now };

      if (result.kind === 'certain') {
        enqueueCertain(result.card, result.parse.fingerprint);
      } else {
        enqueueNeedsReview({
          fingerprint: result.parse.fingerprint,
          ocrName: result.parse.name,
          ocrSet: result.parse.setCode,
          ocrCollector: result.parse.collectorNumber,
          candidates: result.candidates,
        });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not read this frame.';
      // Keep scanning; only surface persistent failures if needed.
      if (__DEV__) {
        console.warn('MTG scan frame failed', message);
      }
    } finally {
      if (photoUri) deleteTempFile(photoUri);
      busyRef.current = false;
      setStatus('idle');
    }
  }, []);

  useEffect(() => {
    if (!permission?.granted || !isMtgOcrSupported) return;
    const timer = setInterval(() => {
      void processFrame();
    }, CAPTURE_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [permission?.granted, processFrame]);

  const leave = () => {
    if (queued === 0) {
      clearMtgScanSession();
      router.back();
      return;
    }
    Alert.alert('Leave scan?', 'Queued cards will be discarded.', [
      { text: 'Keep scanning', style: 'cancel' },
      {
        text: 'Discard',
        style: 'destructive',
        onPress: () => {
          clearMtgScanSession();
          router.back();
        },
      },
    ]);
  };

  const finish = () => {
    if (queued === 0) {
      Alert.alert('Nothing queued', 'Hold a card in frame until it appears below, then tap Done.');
      return;
    }
    router.push('/mtg/scan-confirm');
  };

  if (!isMtgOcrSupported) {
    return <ScanUnsupported />;
  }

  if (!permission) {
    return (
      <View style={[styles.centered, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <View style={[styles.centered, { backgroundColor: colors.background, padding: spacing.lg }]}>
        <Text style={[typeScale.title, { color: colors.text }]}>Camera access needed</Text>
        <Text style={[typeScale.body, styles.unsupportedBody, { color: colors.textSecondary }]}>
          Allow camera access to scan Magic card text.
        </Text>
        <PrimaryButton label="Allow camera" onPress={() => void requestPermission()} />
        <Pressable onPress={() => router.back()} style={styles.secondary}>
          <Text style={{ color: colors.textSecondary, fontWeight: '600' }}>Cancel</Text>
        </Pressable>
      </View>
    );
  }

  const recent = session.certain.slice(0, 4);

  return (
    <View style={styles.container}>
      <CameraView ref={cameraRef} style={StyleSheet.absoluteFill} facing="back" />

      <View style={[styles.topBar, { paddingTop: insets.top + spacing.sm }]}>
        <Pressable onPress={leave} accessibilityRole="button" accessibilityLabel="Close scan">
          <Text style={styles.topAction}>Close</Text>
        </Pressable>
        <Text style={styles.topTitle}>Scan cards</Text>
        <Pressable onPress={finish} accessibilityRole="button" accessibilityLabel="Done scanning">
          <Text style={[styles.topAction, { color: colors.accent }]}>Done</Text>
        </Pressable>
      </View>

      <View style={styles.frameWrap} pointerEvents="none">
        <View style={styles.frame} />
        <Text style={styles.hint}>
          {status === 'reading' ? 'Reading…' : 'Hold a card in the frame'}
        </Text>
      </View>

      <View
        style={[
          styles.tray,
          {
            paddingBottom: insets.bottom + spacing.md,
            backgroundColor: colors.background,
            borderTopColor: colors.border,
          },
        ]}
      >
        <View style={styles.trayHeader}>
          <Text style={[typeScale.label, { color: colors.textSecondary }]}>
            Queued {queued}
            {session.needsReview.length > 0
              ? ` · ${session.needsReview.reduce((n, row) => n + row.qty, 0)} need review`
              : ''}
          </Text>
        </View>
        {recent.length === 0 ? (
          <Text style={{ color: colors.textTertiary }}>Matched cards appear here.</Text>
        ) : (
          recent.map((row) => (
            <View key={row.id} style={styles.trayRow}>
              <Text style={[styles.trayName, { color: colors.text }]} numberOfLines={1}>
                {row.qty > 1 ? `${row.qty}× ` : ''}
                {row.card.name}
              </Text>
              <Text style={{ color: colors.textSecondary }} numberOfLines={1}>
                {[row.card.set?.toUpperCase(), row.card.collector_number].filter(Boolean).join(' · ')}
              </Text>
            </View>
          ))
        )}
        <PrimaryButton label="Done" onPress={finish} disabled={queued === 0} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
  },
  unsupportedBody: {
    textAlign: 'center',
    marginBottom: spacing.sm,
  },
  secondary: {
    paddingVertical: spacing.sm,
  },
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 2,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  topTitle: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 16,
  },
  topAction: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 16,
    minWidth: 56,
  },
  frameWrap: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: 180,
  },
  frame: {
    width: '78%',
    aspectRatio: 63 / 88,
    borderRadius: radius.md,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.85)',
  },
  hint: {
    marginTop: spacing.md,
    color: '#fff',
    fontWeight: '600',
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  tray: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    gap: spacing.sm,
    maxHeight: '42%',
  },
  trayHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  trayRow: {
    gap: 2,
  },
  trayName: {
    fontWeight: '600',
    fontSize: 15,
  },
});

export default function MtgScanRoute() {
  return (
    <WriterOnly>
      <MediaGate type="mtg">
        <MtgScanScreen />
      </MediaGate>
    </WriterOnly>
  );
}
