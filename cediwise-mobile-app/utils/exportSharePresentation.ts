/**
 * Time allowed for the native confirm sheet to finish dismissing before the
 * iOS share sheet is presented. UIKit drops a present() issued while another
 * presentation is still tearing down, and expo-sharing never resolves in that
 * case, so the share sheet silently never appears.
 */
export const SHEET_SETTLE_MS = 800;

const defaultWait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function presentAfterSheetSettles<T>(
  present: () => Promise<T>,
  wait: (ms: number) => Promise<void> = defaultWait,
): Promise<T> {
  await wait(SHEET_SETTLE_MS);
  return present();
}
