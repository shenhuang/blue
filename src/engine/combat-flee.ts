// 战斗**脱离**（flee）一族——「怎么活着离开一场战斗」这条缝上的全部逻辑。
//
// 从 `combat.ts` 外移（菌势 boss 车道④·守 `check-file-budget`：combat.ts 顶着 ratchet 上限，
// 而本车道要在脱离这条缝上加**落点**语义 ⇒ 与其挤，不如把这条缝整条搬出来自成一处。
// 先例＝ `combat-warren.ts::finalizeSwarmRelocate`（#274 同款理由外移·同款 `import type { CombatTurnResult }`——
// 2026-09-02 起从 `combat-core.ts` 取，**不回指 combat.ts**：本文件是钩子层，编排层 import 它、它不 import 编排层
// ·check-boundaries 规则十二守「engine 内无 import 环」，`import type` 也算边）。
//
// 这里住三件事，它们回答的是同一个问题的三个面：
//   - **代价**：`fleeEngagedSurcharge`（逃离已咬住你的东西要拼体力）；
//   - **能不能**：`fleeBlockedReason`（菌势洞里「退无可退」是一个真实答案·SPEC §5.2）；
//   - **落到哪**：`finalizeFlee`（多数水域＝原地站着喘气；菌势洞＝退进一个已清理的邻居·SPEC §5.2.1）。
//
// **零回归**：非菌势 run 上 `applyAcephalumFlee` / `acephalumFleeBlockedReason` 恒短路返回入参/null
// ⇒ `finalizeFlee` 与外移前逐字节等价（「脱战 = 原地不动 + 回 rest/corpse 子阶段」的旧语义原样保留）。
// 见 `combat-exit-semantics`：出口是 flee（需氧≥3）/ beginAscent；封闭水域低氧无出路＝作者有意的 attrition。

import type { EnemyInstance, GameState } from '@/types';
import type { CombatTurnResult } from './combat-core';
import { appendLog } from './state';
import { acephalumFleeBlockedReason, applyAcephalumFlee } from './acephalum-run';
// 垂帘走同一条缝（SPEC §4.3「逃跑只能退进已清理的相邻节点」·非垂帘 run 上两者恒短路 ⇒ 逐字节不变）。
// 两只 boss 的落点优先级刻意逐字相同（来时节点 → 离入口更近 → 随机），差别只在「什么算已清理」：
// 菌势的退路**会长回来**，垂帘的清空集是**只增棘轮** ⇒ 同一句规则在两只身上给出相反的体感。
import { veilFleeBlockedReason, applyVeilFlee } from './veil-run';

/**
 * 屏息潜逃的「纠缠代价」体力加成（机制·playtest 报告①「对警戒鲨 0 体力直接脱逃·无风险脱战」）：
 * 每个**已警戒 / 进攻**的活敌 +FLEE_STAMINA_PER_ENGAGED 体力——逃离已咬住你的猎手要拼真体力、不再零成本白嫖；
 * unaware 敌不计（偷偷溜走本就便宜·守住 flee「对警戒度低的敌人代价低」轴）。系数占位·defer-number-tuning。
 */
const FLEE_STAMINA_PER_ENGAGED = 3; // 占位·defer-number-tuning（作者最终统一调手感）
export function fleeEngagedSurcharge(enemies: readonly EnemyInstance[] | undefined): number {
  if (!enemies) return 0;
  const engaged = enemies.filter((e) => e.hp > 0 && (e.stance === 'alerted' || e.stance === 'attacking')).length;
  return engaged * FLEE_STAMINA_PER_ENGAGED;
}

/**
 * 「逃跑」这个行动此刻**不可用**的理由（null ＝ 没有额外阻碍·由 `checkActionAvailability` 的体/氧/装备
 * 三道通用门继续判）。当前唯一的来源是菌势洞的「退无可退」（SPEC §5.2）——退路必须是**已清理的**相邻
 * 节点，一个都没有就把按钮灰掉并写明原因，而不是让玩家掷完骰子发现自己哪儿也没去。
 * 其它水域恒 null ⇒ 逐字节不变。
 */
export function fleeBlockedReason(state: GameState): string | null {
  return acephalumFleeBlockedReason(state) ?? veilFleeBlockedReason(state);
}

/**
 * 脱战收束：日志 + 回到 dive 子阶段。**落点**在这里落定——
 *  - 普通水域：原地（旧语义·`applyAcephalumFlee` 恒返回入参）；
 *  - 菌势洞（SPEC §5.2.1）：退进 `fleeLandingNode` 选出的已清理邻居，并把该节点的**存活菌团数**回写进
 *    持久感染态（没打完就退 ≠ 清空）。**不推进再生时钟**（逃跑是位移、不是一步——完整理由见
 *    `acephalum-run.ts::applyAcephalumFlee` 档头）。
 * 水鬼玩家尸体战斗：脱战后仍可回 corpse subPhase 打捞；普通脱战 → rest。
 */
export function finalizeFlee(state: GameState): CombatTurnResult {
  if (state.phase.kind !== 'combat') return { state, outcome: 'flee' };
  const sourceCorpseId = state.phase.combat.sourceCorpseId;
  let s = appendLog(applyVeilFlee(applyAcephalumFlee(state)), { tone: 'realistic', text: `你脱离了战斗。` });
  if (sourceCorpseId) {
    s = { ...s, phase: { kind: 'dive', subPhase: { kind: 'corpse', deathRecordId: sourceCorpseId } } };
  } else {
    s = { ...s, phase: { kind: 'dive', subPhase: { kind: 'rest' } } };
  }
  return { state: s, outcome: 'flee' };
}
