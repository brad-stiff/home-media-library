import { File } from 'expo-file-system';

/** Best-effort delete for camera / picker cache files. Never throws. */
export function deleteTempFile(uri: string): void {
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // Ignore — missing or already-cleared files are fine.
  }
}
