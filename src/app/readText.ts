export const MAX_FILE = 20 * 1024 * 1024;
/** Excel 存的 CSV 常常是 Big5，不是 UTF-8 時改用 Big5 讀 */
export function decodeText(buf: ArrayBuffer | Uint8Array): string {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return new TextDecoder('big5').decode(buf); }
}
export const readText = async (f: File): Promise<string> => decodeText(await f.arrayBuffer());
