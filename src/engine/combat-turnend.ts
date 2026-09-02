// 敌人回合**末尾**的钩子链——`runEnemyTurn` 收尾那一档，整条从 `combat.ts` 外移。
//
// 为什么外移（先例＝`combat-flee.ts` 档头那段·菌势车道④）：`combat.ts` 顶着 `check-file-budget`
// 的 ratchet 上限（`scripts/file-budget-baseline.json` 条目＝当时的实际行数，一行余量都没有），
// 而垂帘 boss 要在**回合末**这条缝上再挂一件事（复活结算·SPEC §4.1）。与其挤，不如把这条缝
// 整条搬出来自成一处：`combat.ts` 那里只剩一行 `runTurnEndHooks(s)`，以后再往回合末加钩子
// 都改这里、不必再动那个已经装不下的文件。
//
// **纯重构·零行为改变**：链条的成员与先后与外移前逐字节一致（首位那条链鳗 enrage 已于 2026-08-07
// 随该族整族删除·余下两条顺序未动），
// 垂帘那一件在 `combat.veil == null` 时恒返回入参 ⇒ 既有 53 条 `scenarios/combat/*.json` baseline
// 逐字节不变（SPEC §13.2 红线）。
//
// 分层（2026-09-02 拆环·check-boundaries 规则十二）：本文件是钩子层，只 import 同层的
// `combat-mechanics.ts` / `combat-veil.ts`（它们只依赖 `combat-core.ts` 原语）；`combat.ts` 编排层 import 本文件，
// 本文件**不回引** combat.ts。旧档头写的「本文件 → combat-veil → combat → 本文件成环·顶层互不调用 ⇒ 循环加载安全」
// 已不成立——那条环连同其余 11 处回边一起拆掉了。
//
// 注：旧「回合末」全局 DoT tick + 状态衰减两块**不在这里**——它们已随战斗状态系统 SPEC §2.3 改到
// 每个敌人**自己回合开头**结算（`settleStatusesAtTurnStart`·见 `combat.ts::runEnemyTurn` 循环内）。

import type { GameState } from '@/types';
import { maybeCocoonCountdown } from './combat-mechanics';
import { maybeVeilRevivalTurnEnd } from './combat-veil';

/**
 * 跑完一轮敌人行动后的收尾链（`runEnemyTurn` 末尾唯一调用点）。两件事，各自对不带对应字段的
 * 战斗恒 no-op：
 *  - `maybeCocoonCountdown`：茧化居民的茧化倒计时（归零时下一个 `maybeMetamorphosis` 触发羽化成体）；
 *  - `maybeVeilRevivalTurnEnd`：垂帘 boss 复活结算（**先判全灭 → 再递减**·SPEC §4.1·顺序即设计）。
 *
 * ⚠ 原本链条首位是 `maybeChainEelEnrage`（链鳗头节 enrage），随链鳗整族删除（2026-08-07）。
 */
export function runTurnEndHooks(state: GameState): GameState {
  let s = maybeCocoonCountdown(state);
  s = maybeVeilRevivalTurnEnd(s);
  return s;
}
