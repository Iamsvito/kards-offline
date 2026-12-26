import { describe, expect, it } from 'vitest';
import { randomFx } from '../../src/components/Workshop/FxEditor';
import { randomSong, resize } from '../../src/components/Workshop/MusicEditor';
import { cleanMime, randomSynth } from '../../src/components/Workshop/SoundEditor';
import { deckFromCards } from '../../src/deck/DeckBuilder';
import { validateDeck } from '../../src/deck/DeckValidator';
import { BUILTIN_MUSIC } from '../../src/media/builtin';
import { SCALES, type Song } from '../../src/media/types';
import { AUDIO_MIME, whyBadItem } from '../../src/media/validate';
import { core, mk } from '../helpers';

const base = BUILTIN_MUSIC[1]!.music as Song, item = (type: string, v: unknown) => ({ id: 'u_a', name: 'a', updatedAt: 1, type, [type]: v });
describe('工坊', () => {
  it('隨機做出來的音效、特效、曲子永遠合法', () => {
    for (let i = 0; i < 300; i++) {
      expect(whyBadItem(item('sound', randomSynth()))).toBeNull(); expect(whyBadItem(item('fx', randomFx()))).toBeNull();
      const s = randomSong({ ...resize(base, 1 + (i % 8)), scale: SCALES[i % 4]! }); expect(whyBadItem(item('music', s))).toBeNull(); expect(s.lead.some((x) => x)).toBe(true);
    }
  });
  it('改小節數：變長會重複前面，變短再變長不會壞掉', () => {
    const one = resize(base, 1), two = resize(one, 2);
    expect(two.lead.slice(16)).toEqual(one.lead); expect(whyBadItem(item('music', two))).toBeNull();
  });
  it('錄音檔的格式去掉 codecs 之後能存', () => { for (const m of ['audio/webm;codecs=opus', 'audio/mp4; codecs="mp4a"', 'audio/ogg;codecs=opus']) expect(cleanMime(m)).toMatch(AUDIO_MIME); });
  it('用自己的卡組牌：自己的卡都放進去，整副合法', () => {
    const cards = [mk('w_a', { nation: 'japan' }), mk('w_b', { nation: 'japan', rarity: 'legendary' }), mk('w_c', { nation: 'italy' }), mk('w_d', { nation: 'japan', status: 'DATA_READY' })], db = core.with(cards);
    const d = deckFromCards(cards, db)!;
    expect(validateDeck(d, db).errors).toEqual([]); expect(d.main).toBe('japan'); expect(d.ally).toBe('italy'); expect(d.cards).toMatchObject({ w_a: 3, w_b: 1, w_c: 3 }); expect(d.cards.w_d).toBeUndefined();
    expect(deckFromCards([], core)).toBeNull();
  });
});
