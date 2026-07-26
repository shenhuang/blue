// 敌人回合**末尾**的钩子链——`runEnemyTurn` 收尾那一档，整条从 `combat.ts` 外移。
//
// 为什么外移（先例＝`combat-flee.ts` 档头那段·菌势车道④）：`combat.ts` 顶着 `check-file-budget`
// 的 ratchet 上限（`scripts/file-budget-baseline.json` 条目＝当时的实际行数，一行余量都没有），
// 而垂帘 boss 要在**回合末**这条缝上再挂一件事（复活结算·SPEC §4.1）。与其挤，不如把这条缝
// 整条搬出来自成一处：`combat.ts` 那里只剩一行 `runTurnEndHooks(s)`，以后再往回合末加钩子
// 都改这里、不必再动那个已经装不下的文件。
//
// **纯重构·零行为改变**：链条的成员与先后与外移前逐字节一致（chain-eel enrage → 茧化倒计时），
// 垂帘那一件在 `combat.veil == null` 时恒返回入参 ⇒ 既有 53 条 `scenarios/combat/*.json` baseline
// 逐字节不变（SPEC §13.2 红线）。
//
// ⚠ 循环 import 的房规：本文件 → `combat-veil.ts` → `combat.ts` → 本文件成环，与
// `combat-flee.ts` / `combat-warren.ts` / `combat-mechanics.ts` 同款——成立条件是**模块顶层互不调用**
// （只在运行时进函数体）⇒ ESM 循环加载安全。别在本文件顶层执行任何来自 combat.ts 的东西。
//
// 注：旧「回合末」全局 DoT tick + 状态衰减两块**不在这里**——它们已随战斗状态系统 SPEC §2.3 改到
// 每个敌人**自己回合开头**结算（`settleStatusesAtTurnStart`·见 `combat.ts::runEnemyTurn` 循环内）。

import type { GameState } from '@/types';
import { maybeChainEelEnrage, maybeCocoonCountdown } from './combat-mechanics';
import { maybeVeilRevivalTurnEnd } from './combat-veil';

/**
 * 跑完一轮敌人行动后的收尾链（`runEnemyTurn` 末尾唯一调用点）。三件事，各自对不带对应字段的
 * 战斗恒 no-op：
 *  - `maybeChainEelEnrage`：链鳗（分节实体）头节 enrage——DoT 可能杀掉最后一节体节 → 头节成为最前
 *    存活节（守 `attackInOrder`·非链鳗逐字节不变）；
 *  - `maybeCocoonCountdown`：茧化居民的茧化倒计时（归零时下一个 `maybeMetamorphosis` 触发羽化成体）；
 *  - `maybeVeilRevivalTurnEnd`：垂帘 boss 复活结算（**先判全灭 → 再递减**·SPEC §4.1·顺序即设计）。
 */
export function runTurnEndHooks(state: GameState): GameState {
  let s = maybeChainEelEnrage(state);
  s = maybeCocoonCountdown(s);
  s = maybeVeilRevivalTurnEnd(s);
  return s;
}
