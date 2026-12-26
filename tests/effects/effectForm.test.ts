import { describe, expect, it } from 'vitest';
import { CARD_TYPES, isUnitType, type CardDef } from '../../src/cards/Card';
import { validateCard } from '../../src/cards/CardValidator';
import { effectText } from '../../src/cards/describe';
import { ACTION_NAMES, actionsFor, applyRecipe, blankCard, fitEffect, makeAction, makeTarget, RECIPES, suggestCost, targetKinds, tidyCard, triggersFor } from '../../src/cards/effectForm';
import { core } from '../helpers';

const base = (type: CardDef['type']): CardDef => tidyCard({ ...blankCard(), name: '試', type });
const withFx = (c: CardDef, e: NonNullable<CardDef['effects']>[number]): CardDef => tidyCard({ ...c, effects: [e] });

describe('製卡表單', () => {
  it('每種卡、每個時機、每個動作、每種目標，選出來都合法', () => {
    let n = 0;
    for (const type of CARD_TYPES) for (const on of type === 'countermeasure' ? (['ATTACK', 'ORDER', 'DEPLOY', 'MOVE'] as const) : [null]) {
      const c = { ...base(type), ...(on ? { counter: { on } } : {}) };
      for (const trigger of triggersFor(type)) for (const action of actionsFor({ card: c, trigger })) {
        const spot = { card: c, trigger }, a = makeAction(action, spot), extra = trigger === 'DELAYED' ? { delay: 1 } : {};
        for (const target of [undefined, ...targetKinds(action, spot).map((k) => makeTarget(k, action))]) {
          if (trigger === 'PASSIVE' && target) continue;
          if (action === 'REDUCE_COST' && target) continue;
          const card = withFx(c, { trigger, actions: [target ? { ...a, target } : a], ...extra });
          expect(validateCard(card, core), `${type} ${trigger} ${action} ${target?.kind ?? ''}`).toEqual([]); n++;
          expect(effectText(card, core)).not.toContain('undefined');
        }
      }
    }
    expect(n).toBeGreaterThan(500);
  });
  it('換卡種後，原本的效果自動換成合用的', () => {
    for (const from of core.all()) for (const type of CARD_TYPES) {
      const card = tidyCard({ ...from, id: 'w_x', type });
      expect(validateCard(card, core), `${from.id} 改成 ${type}`).toEqual(!isUnitType(type) && !from.effects?.length ? ['指令和反制一定要有效果'] : []);
      if (!isUnitType(type)) expect(card.attack).toBeUndefined();
    }
  });
  it('內建卡整理過後不會被改壞', () => {
    for (const c of core.all()) { const t = tidyCard(c); expect(t.effects ?? []).toEqual(c.effects ?? []); expect(t.target).toEqual(c.target); }
  });
  it('換時機時保留還能用的設定', () => {
    const e = fitEffect({ trigger: 'ON_TURN_END', scope: 'any', actions: [{ action: 'DAMAGE', target: { kind: 'all', side: 'enemy' }, amount: 7 }] }, { type: 'order' });
    expect(e).toEqual({ trigger: 'ON_PLAY', actions: [{ action: 'DAMAGE', target: { kind: 'all', side: 'enemy' }, amount: 7 }] });
  });
  it('現成效果都合法，疊加時不會蓋掉前一個的目標', () => {
    for (const r of RECIPES) {
      const c = applyRecipe(base(r.for === 'unit' ? 'tank' : r.for), r);
      expect(validateCard(c, core), r.name).toEqual([]);
    }
    const two = applyRecipe(applyRecipe(base('tank'), RECIPES[0]!), RECIPES[2]!);
    expect(two.target).toEqual({ side: 'enemy' }); expect(two.effects).toHaveLength(2);
  });
  it('參考費用和內建卡接近', () => {
    const units = core.collectible().filter((c) => isUnitType(c.type));
    const off = units.map((c) => Math.abs((suggestCost(c) ?? 0) - c.cost));
    expect(off.reduce((a, b) => a + b, 0) / off.length).toBeLessThan(0.3);
    expect(suggestCost(base('order'))).toBeNull();
  });
  it('每個動作都有中文名稱', () => { for (const a of Object.values(ACTION_NAMES)) expect(a).toMatch(/[\u4e00-\u9fff]/); });
});
