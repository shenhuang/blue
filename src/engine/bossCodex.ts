// 图鉴「整体条目」注册表（2026-07-26·CHANGELOG #340·BestiaryView 的显示来源）——**纯叶子**。
//
// 图鉴此前只有一层：平铺的 EnemyDef 卡片（一卡＝一个可打的单位）。四只 boss 的俗名却全是
// 「**整只东西**」的名（整窝 / 那一只 / 整群 / 整只动物·名册 §2），是单位之上的一层。本模块
// 给那一层配显示定义（`src/data/boss_codex.json`），解锁门读 `bossDefeat.ts::hasDefeatedBoss`。
//
// 分工（别混）：
//   · `bossDefeat.ts` ＝「打过没有」这个**事实**的单一真相（机制层·图鉴只是第一个消费者）。
//   · 本模块       ＝ 那个事实的**显示层**（俗名 / 成员 / 文案）。
//   · 名册 SPEC §1 ＝ 俗名的**文档单一真相**（本模块的 name/nameEn 是它的唯一玩家可见落点）。
//
// 边界：engine↛ui（check-boundaries 规则一）；只 import 数据 + `bossDefeat` 的类型与判定，
// 零 ui 依赖、零重量级 engine 依赖（不 import combat.ts——成员 defId 的真实性由
// `scripts/check-boss-codex.mjs` 静态守，运行期不必回查注册表）。

import codexData from '@/data/boss_codex.json';
import { BOSS_IDS, hasDefeatedBoss, type BossId } from './bossDefeat';

export interface BossCodexEntry {
  /** ＝ BossId（bossDefeat.ts::BOSS_IDS 四选一·门守）。 */
  id: BossId;
  /** 俗名·中（玩家可见·单一真相＝名册 §1）。 */
  name: string;
  /** 俗名·英（同上）。 */
  nameEn: string;
  /**
   * 成员 EnemyDef id（**门守：必须真实存在**）。顺序＝UI 里的显示顺序，
   * 约定把 capstone / 最"首领"的那只排第一。
   */
  memberIds: string[];
  /** 总述：它是什么（客观·击败解锁）。 */
  overview: string;
  /** 手记：赢完之后回头才懂的那一句（同刻解锁·差别是语气不是门·见 json 档头）。 */
  defeatedNote: string;
}

const BOSS_CODEX = new Map<BossId, BossCodexEntry>();
for (const e of (codexData as { entries: BossCodexEntry[] }).entries) {
  BOSS_CODEX.set(e.id, e);
}

/** 取一条整体条目的显示定义（未登记→undefined·UI 跳过不崩）。 */
export function getBossCodexEntry(id: BossId): BossCodexEntry | undefined {
  return BOSS_CODEX.get(id);
}

/** 全部已登记的整体条目（注册表顺序＝json 顺序）。 */
export function allBossCodexEntries(): BossCodexEntry[] {
  return [...BOSS_CODEX.values()];
}

/**
 * 玩家**已解锁**的整体条目（＝已击败·`boss_defeated:<id>`）。
 * ⚠ 未解锁的一条都不返回——两级揭示口径沿用 `codex.slainNote`：**连这一栏存在都不提示**。
 */
export function unlockedBossCodexEntries(flags: ReadonlySet<string>): BossCodexEntry[] {
  return BOSS_IDS.map((id) => BOSS_CODEX.get(id)).filter(
    (e): e is BossCodexEntry => !!e && hasDefeatedBoss(flags, e.id),
  );
}

/**
 * 已解锁条目所**收编**的成员 defId 集合——UI 据此把这些成员从平铺列表里摘掉（改挂到整体条目底下）。
 * 未解锁的 boss 不在内 ⇒ 它的成员照常平铺（玩家早就见过巢役了，不该因为没打赢就消失）。
 */
export function absorbedMemberIds(flags: ReadonlySet<string>): Set<string> {
  const out = new Set<string>();
  for (const e of unlockedBossCodexEntries(flags)) for (const m of e.memberIds) out.add(m);
  return out;
}
