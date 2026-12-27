import { newItemId, useLibrary } from '../../app/libraryStore';
import { readPicture } from '../../app/image';
import { MAX_MUSIC_BYTES, type LibraryItem } from '../../media/types';
import { errorText } from './fields';
import { readAudio } from './SoundEditor';

export const nameOf = (f: File): string => f.name.replace(/\.\w+$/, '').trim().slice(0, 24) || '沒有名稱';
/** 瀏覽器能不能播這個檔案；存進去之前先試，免得到對戰時才發現沒聲音 */
function playable(mime: string, data: ArrayBuffer): Promise<void> {
  return new Promise((ok, fail) => {
    const url = URL.createObjectURL(new Blob([data], { type: mime })), el = new Audio();
    const end = (good: boolean): void => { clearTimeout(timer); el.onloadedmetadata = el.onerror = null; el.removeAttribute('src'); URL.revokeObjectURL(url); if (good) ok(); else fail(new Error('瀏覽器播不出這個檔案')); };
    const timer = setTimeout(() => end(false), 15000);
    el.onloadedmetadata = () => end(true); el.onerror = () => end(false); el.preload = 'metadata'; el.src = url;
  });
}
export async function readMusic(f: File): Promise<{ mime: string; data: ArrayBuffer }> { const r = await readAudio(f, MAX_MUSIC_BYTES); await playable(r.mime, r.data); return r; }

/** 一次上傳很多個檔案：好的存起來，壞的列出原因，互不影響 */
export async function uploadFiles(type: 'music' | 'image', files: readonly File[]): Promise<{ ids: string[]; errors: string[] }> {
  const ids: string[] = [], errors: string[] = [];
  // 請瀏覽器不要在空間不足時自動清掉作品；不答應也照樣能用
  void navigator.storage?.persist?.().catch(() => false);
  for (const f of files) {
    try {
      const base = { id: newItemId(), name: nameOf(f), updatedAt: Date.now() };
      const item: LibraryItem = type === 'music' ? { ...base, type, music: { kind: 'file', ...(await readMusic(f)), vol: 1 } } : { ...base, type, image: await readPicture(f) };
      await useLibrary.getState().save(item); ids.push(item.id);
    } catch (e) { errors.push(`「${f.name}」沒有上傳：${errorText(e)}`); }
  }
  return { ids, errors };
}
