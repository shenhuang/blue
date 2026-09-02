// 垂帘 boss 的 **到站开战**（the Pallid Veil·SPEC docs/spec/深海回响_垂帘boss_SPEC.md §4.2「有活物则自动开战」·§6）
//
// 为什么单独一个文件（2026-09-02·拆 combat 12 文件 import 环）：
// `veil-run.ts` 装的是这只 boss 的 run 侧接线——推进门 / 到站遭遇 / 战斗收束回写——其中**收束回写**
// （`applyVeilVictory` / `applyVeilFlee` / `veilFleeBlockedReason`）是被 `combat.ts` / `combat-flee.ts`
// **调用**的钩子（住在编排层之下），而「到站开战」要**调用** `startCombat`（住在编排层之上）。
// 两件事同住一个文件 ⇒ `veil-run → combat → veil-run` 一条环。把上层那一个函数抬出来自成一处，
// `veil-run.ts` 就与 `acephalum-run.ts` 一样干净地落在编排层之下（它是 veil-run 档头明写要镜像的先例）。
// 本文件是唯一「既认识 veil-run 又认识 combat」的地方；`dive-move` / `dive-start` 从这里取到站开战。
//
// —— 零回归的形状（同 `veil-run.ts` 档头）——
// `veilArrivalEncounter` 在非垂帘 run 上恒 null ⇒ 本函数原样返回 null，调用方 fall through 到原有到站路由。

import type { DiveNode, GameState } from '@/types';
import { startCombat } from './combat';
import { veilHopsToHelm } from './veil';
import { attachVeilCombatState, veilArrivalEncounter, veilContext } from './veil-run';

/**
 * 到站开战的**单一入口**（`dive-move` 的到站分发 + `dive-start` 的起手落点各调一次·null ＝没这回事）。
 *
 * 为什么不是「返回一个 encounter、让调用方自己 `startCombat`」（＝菌势那一手）：垂帘的战斗**开局就需要
 * 一份场态**——`CombatState.veil`（跳数 + 复活位次表），而那要在 `startCombat`
 * 造出 `EnemyInstance` **之后**才填得了。把「开战 + 补场态」收成一步 ⇒ 不存在「开了战但忘了补场态」
 * 的第二条路径（那种战斗会静默地一次都不复活，而且不报错、门也照绿）。
 *
 * 起手落点那个调用点**不是补丁，是纵深防御**（同 `acephalum-run.ts::acephalumArrivalEncounter` ②）：
 * 「到站」只在移动时发生，而下潜起手没有「到站」这件事——起手脚下有活的就得当场开战，否则那一格
 * 永远开不了战，而推进门要求脚下已清空 ⇒ 走不动 ⇒ 帘幕变砖。
 *
 * 跳数口径收在 `veil.ts::veilHopsToHelm`（`?? Infinity`·与 `veil-run.ts` 内部的 `hopsAt` 同一句·别再算一遍）。
 */
export function veilArrivalCombat(state: GameState, target: DiveNode): GameState | null {
  const enc = veilArrivalEncounter(state, target);
  if (!enc) return null;
  const ctx = veilContext(state);
  if (!ctx) return null;
  return attachVeilCombatState(startCombat(state, enc), veilHopsToHelm(ctx.run.map!, target.id, ctx.helmNodeId));
}
