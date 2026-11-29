import { requireOptionalNativeModule } from 'expo-modules-core';

type ExpoTextExtractorNative = {
  isSupported: boolean;
  extractTextFromImage: (uri: string) => Promise<string[]>;
};

const native = requireOptionalNativeModule<ExpoTextExtractorNative>('ExpoTextExtractor');

/** True when the native OCR module is present (development / production build, not Expo Go). */
export const isMtgOcrSupported = !!native?.isSupported;

/** On-device OCR lines from an image URI. Empty when OCR is unavailable. */
export async function extractMtgCardText(uri: string): Promise<string[]> {
  if (!native?.isSupported) return [];
  const processedUri = uri.replace(/^file:\/\//, '');
  return native.extractTextFromImage(processedUri);
}
