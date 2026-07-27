// 垂帘 boss 场态层（the Pallid Veil / *Apolemia velaria*·SPEC docs/spec/深海回响_垂帘boss_SPEC.md
// §3/§4/§5/§6/§8.1/§12·车道①）
//
// **这里是整只 boss 的第一律**：**复活等待 ＝ `f(hops)`**。节点内被杀死的功能体会在若干个**战斗回合**
// 之后重新长出来，等待回合数**只由该节点到帘首的跳数决定**（0/1/2 → 2/3/5 回合·≥3 不复活）。
// 一句话：**越靠近中枢长得越快**；于是「逐只杀」在内环等于原地踏步，正解是**削而不杀、一个窗口内同时收割**
// （SPEC §7 那个动词）。与菌势严格镜像：菌势没有中枢、杀不死、时钟挂在**移动**上；垂帘只有一个中枢、
// 一击定生死、时钟挂在**战斗回合**上。
//
// —— 三条设计红线（＝「别再长回来」清单·写在代码里而不是散文里） ——
//
// ① **`reviveDelayForHops` 永远只收一个参数**（SPEC §3 第一律）。不看已破芽区、不看装备、不看进度、
//    不看难度、不看玩家血量。**理由不是洁癖**：这条规则对玩家**不明牌**（SPEC §10），它同时是玩家
//    唯一的测距仪——任何看不见的位移都会让他学到错的东西。SPEC §14.1① 记录了一个
//    「每破一芽区 ⇒ 全图复活基准 +1 档」的版本，**已被作者以此理由否掉**：别让它长回来。
//    机制化：`playthrough-veil-field.ts` §B 断言 `reviveDelayForHops.length === 1`，并验「多传一个参数
//    也改变不了读数」——想加第二个输入的人会当场把门弄红。
//
// ② **回合＝战斗内回合，不是移动回合**（SPEC §3·与菌势的移动时钟刻意相反，两只各占一种回合互不撞车）。
//    副产品：**战斗只存在于你所在的那个节点 ⇒「别处不复活」自动成立**——不需要任何后台时钟、不需要
//    跨节点账，本文件因此一个「时间」字段都不持有（对照 `acephalum.ts::advanceClock`：那只必须有）。
//    倒计时的递减与回合末顺序（SPEC §4.1 **先判全灭 → 再递减**）归战斗层（车道②·`combat-veil.ts`），
//    本文件只回答「这一格的等待是几回合」。
//
// ③ **≥3 跳不复活的意义＝图的外圈是普通遭遇区、内三环才是 boss**。所以地图必须保证
//    **帘首到入口 ≥3 跳**（SPEC §8.1 不变量 2·单一来源＝下方 `VEIL_MIN_HELM_HOPS_FROM_ENTRANCE`，
//    **由车道③ 的 mapgen 200-seed 门守**·本文件只提供判据、不生成图）。少于 3 跳玩家就没有安全集结区，
//    SPEC §7 的「先削后割」根本组织不起来。
//
// 本文件＝**纯函数 + 零 RNG + 零副作用**（连 acephalum 的可注入 rng 例外都没有）：不改入参、不读
// `GameState`、不 import 任何 UI / combat / run 层。跳数一律走 `graph.ts::hopField`（**不自建邻接**·
// 无向口径的单一真相），战斗队列 / 推进门 / 逃跑落点各归车道②④，别把它们搬进来。
//
// —— 数值一律占位 ——
// 复活档位 / 芽体削弱幅度全部集中在下方常量区，**待作者统一调**（[[defer-number-tuning]]·SPEC §14.2）。
// 改它们不需要碰任何逻辑；门只守**不变量**（纯函数 / 单调 / 阶梯形状 / 不可达＝Infinity）而不守具体数字。

import type { CombatEncounterDef, DiveMap, DiveNode } from '@/types';
import { hopField } from './graph';

// ============================================================
// 稳定 id（mapgen 车道③ 用它给那两格命名·**单一来源在这里**·别在别处抄字面量）
// ============================================================

/**
 * **帘首**（中枢·干管顶端的气囊体＋神经集中处·SPEC §2）那一格的稳定 id。
 * `mapgen-veil.ts` 的辐射蛛网**从图心开始建**（v1·SPEC §8.1），帘首就是那个起点、直接用这个 id 命名
 * ⇒ 战斗 / UI / 门三处不必各自「猜哪格是中枢」。
 * 手搭夹具图不必用它——`veilHelmNodeId` 有确定性兜底（同 `acephalum.ts::silverNodeId` 的房规）。
 */
export const VEIL_HELM_NODE_ID = 'v.helm';

/**
 * **入口**那一格的稳定 id（＝玩家进帘幕的那格·也是唯一挂 `ascent_point` 的外缘节点之一·SPEC §8.2）。
 * 同样是 mapgen 钉下的名字；取不到时按 `map.startNodeId` 兜底（见 `veilHelmNodeId`）。
 */
export const VEIL_ENTRANCE_NODE_ID = 'v.entrance';

// ============================================================
// 常量（**全部占位·待作者统一调**·[[defer-number-tuning]]·SPEC §14.2）
// ============================================================

/**
 * **复活时距表**（SPEC §3）：下标＝到帘首的跳数，值＝等待的**战斗回合**数。表长即「内环半径」——
 * 下标越界（≥3 跳）就是**不复活**，这不是两条规则，是同一条（见 `reviveDelayForHops`）。
 *
 * **2/3/5 是占位**（[[defer-number-tuning]]·SPEC §14.2）；但两条形状不是数值、改数时必须守住：
 *   - **严格递增**（越靠近中枢长得越快＝玩家的测距仪·SPEC §0/§10），
 *   - **表长 3**（SPEC §14.1③ 砍掉了「3 跳＝8 回合」那一档：8 回合在实战里等于不复活，
 *     白占一个调参旋钮、还把 2/3/5 这个干净读数搅浑）。
 * 两条都由 `playthrough-veil-field.ts` §A 守。
 */
export const VEIL_REVIVE_DELAY_BY_HOPS: readonly number[] = [2, 3, 5];

/**
 * **帘首到入口的最小跳数**（SPEC §8.1 不变量 2）＝复活时距表的长度，**不是另一个可调旋钮**：
 * 「外圈是普通遭遇区」与「内三环才是 boss」是同一句话的两半，表长一变它必须跟着变。
 * 消费者＝车道③ 的 `mapgen-veil.ts` 后处理与它的 200-seed 门（本文件不生成图、只提供判据）。
 */
export const VEIL_MIN_HELM_HOPS_FROM_ENTRANCE = VEIL_REVIVE_DELAY_BY_HOPS.length;

/**
 * **同一个位置的前几次死亡向帘首收费**（SPEC §3.1/§5·v1 2026-07-26·**原名 `VEIL_MAX_REVIVALS`**）。
 *
 * v0 这个常量的语义是「最多回来几次」（芽体死后不再复活）。**v1 把封顶换成了免费的幼体尾**
 * （SPEC §5）：位置**永远长得回来**，但**只有前两次死亡收费**——
 *
 *   原体死 → 长完整功能体（**收费**）→ 完整体死 → 长芽体（**收费**）→ 芽体死 → 长幼体（免费）
 *   → 幼体死 → 再长幼体（免费·无限）
 *
 * 于是这个 2 现在同时是**两件事的边界**，改它两边一起动（这正是它只能有一个常量的理由）：
 *   ① **形态阶梯的长度**（`veilRevivedForm`：0⇒完整 / 1⇒芽体 / ≥2⇒幼体）；
 *   ② **收费次数**（`veilReviveCostsHelm`）⇒ SPEC §14.2.1 那条判据里的那个 `2`：
 *      `C ＝ VEIL_REVIVE_HELM_COST × VEIL_CHARGED_REVIVALS × 帘首那一格的位置数`。
 *
 * **为什么必须有免费的尾巴**（SPEC §5·别改回封顶）：① 它是「反复杀器官的总收益**有上界**」的唯一来源——
 * 没有它，放血可以无限；② 位置永远不会真正空掉 ⇒ 就算到了后期，「清空这一格」仍然要求**同时**把场上
 * 所有活物收掉（§4.1 step 1），§7 那个动词活到最后一秒。**占位·待作者统一调**。
 */
export const VEIL_CHARGED_REVIVALS = 2;

/**
 * **一次复活计数开始时帘首扣的固定 HP**（SPEC §3.1·v1 2026-07-26 作者定·**固定值**）。
 *
 * ⚠ **固定值，不按死者算**：作者明确否掉了「按该单位满 HP 的 80%」那一版（SPEC §14.1⑩）——
 * 按满 HP 会让**杀最厚的泳钟体明显最划算**，玩家会去挑单位杀。固定值把代价与「杀谁」解耦，
 * **只剩「杀了几只」一个轴**，正好是 §7 要玩家学的那件事。**别改回按 HP 计费。**
 *
 * ⚠ **这不违反 §3 第一律**（`reviveDelayForHops` 仍是 arity-1 纯函数）：第一律管的是**等待时距**，
 * 代价是**另一个量**，且**单向**——它从不回头影响时距。谁要在这里加「扣得多就复活慢」才是违规。
 *
 * **25 这个数不是手感，是从一条关系解出来的**（SPEC §14.2.1·调参时必须回头对）：
 * ```
 * C ＝ VEIL_REVIVE_HELM_COST × VEIL_CHARGED_REVIVALS × 帘首那一格的位置数
 * 作者拍：C ≈ 0.5 × H（H ＝ 帘首满血 ＝ 300）⇒ C ≈ 150
 * 帘首那一格只抽 3 位置编队（`VEIL_FORMATION_SET.helm`·作者 2026-07-26 拍）⇒ 25 × 2 × 3 ＝ 150 ✓
 * ```
 * `C ≥ 0.5H` ⇒ 纯靠反复杀器官就能翻进阶段二、中枢变成走过场；`C ≪ 0.5H` ⇒ 杀器官形同白干。
 * **动帘首 HP、动本常量、或改帘首那一格的编队人数，三者任一都要回头对一次这个式子**——它决定
 * 「杀器官」和「打中枢」两条通路是不是**都**成立（作者原话：「让两个方向都不是坏选择」）。
 */
export const VEIL_REVIVE_HELM_COST = 25;

/**
 * **帘首过了这个血线 ⇒ 全场永久停止复活**（SPEC §3.2 的闩锁·v1 2026-07-26 作者定）。
 *
 * 同一个数还是**泳钟体能不能给帘首输血**的开关（SPEC §2.3）——两条规则是在不同时刻分别拍的，
 * 拼起来正好是一句话：**过线之后，它不再造新器官，改为喝掉现有的器官**。§6.0 的二阶段因此
 * 不需要任何「boss 变身」逻辑（**不用 `phases`**·SPEC §14.3②）。
 *
 * ⚠ **闩锁是硬要求，不许写成实时判**（SPEC §14.1⑭）：泳钟体在阶段二能把帘首顶回线上，
 * 实时判会让复活重新开门、来回振荡，玩家也读不出自己在哪个阶段。落点＝`CombatState.veil.reviveHalted`
 * （只增·`combat-veil.ts::latchVeilPhaseTwo` 是唯一写者）。
 */
export const VEIL_PHASE_TWO_HP_RATIO = 0.5;

/**
 * **退化形态的 HP 乘数**（SPEC §5「逐代退化」）。**占位·待作者统一调**。
 * 取整口径收在 `veilFormHpMax` 一处（别在战斗层各自乘一遍再 `round` ⇒ 两处必漂）。
 */
export const VEIL_BUD_HP_MULT = 0.4;
/** 幼体（形态链第四档·SPEC §5「极易杀·几乎没有功能」）的 HP 乘数。**占位·待作者统一调**。 */
export const VEIL_JUVENILE_HP_MULT = 0.15;

/**
 * **退化形态保留几条攻击表条目**（「攻击表大幅缩水」·SPEC §5）。**占位·待作者统一调**。
 * 语义＝从完整功能体的攻击表**从前往后**保留这么多条（≥1：芽体与幼体仍会打你，只是打得少——
 * 它们不是无害的靶子，那会让终局变成免费的清扫时间）。
 *
 * ⚠ **幼体也保留 ≥1 条，别写成 0**：SPEC §5 明写位置永远不会真正空掉，是为了让「清空这一格」到最后
 * 一秒仍然要求**同时**收割；一格站满不还手的幼体只会把终局拖成没有谜题的清扫时间（同 SPEC §8.3
 * 「每个组合至少一只捕食体」与 §6.1③ 删芽区是同一条理由）。
 */
export const VEIL_BUD_ATTACK_KEEP = 1;
export const VEIL_JUVENILE_ATTACK_KEEP = 1;

// ============================================================
// §3 第一律：复活等待＝ f(hops)
// ============================================================

/**
 * **复活等待回合数＝跳数的纯函数**（SPEC §3 第一律·**本文件的核心**）。
 *
 *   `0 → 2` / `1 → 3` / `2 → 5` / `≥3 → null`（不复活）
 *
 * ⚠ **它永远只收一个参数**。想在这里读「已破了几个芽区 / 玩家什么装备 / 现在第几章 / 难度」的人：
 * 那个版本（「每破一芽区 ⇒ 全图基准 +1 档」）**已被作者否掉**（SPEC §14.1①）。理由见档头红线①——
 * 规则对玩家不明牌，而它同时是玩家唯一的测距仪；任何看不见的位移都会让他学到错的东西。
 * 要加新维度就另起一个函数、并且先去改 SPEC，别往这个签名上挂第二个参数。
 *
 * **越界与脏输入一律 `null`（＝不复活），绝不猜**：`Infinity`（`veilHopsToHelm` 对不可达节点的返回值·
 * 见该函数）、`NaN`、负数、小数全部落这一档。选「不复活」而不是「取最近档」是因为失败方向必须是
 * **变弱**——一个算错的跳数让 boss 少复活一次是可察觉的小事，让它在外圈突然开始复活则是玩家学错规则的大事。
 * 小数尤其刻意不 `floor`：跳数只可能是整数，出现小数就是调用方算错了（`hopField` 只吐整数），
 * 静默取整只会把 bug 埋进手感里。
 */
export function reviveDelayForHops(hops: number): number | null {
  if (!Number.isInteger(hops) || hops < 0) return null;
  return VEIL_REVIVE_DELAY_BY_HOPS[hops] ?? null;
}

/** 形态链的四档（SPEC §5·`'full'` 也是**原体**那一档，`veilRevivedForm` 只吐后三档里的形态）。 */
export type VeilForm = 'full' | 'bud' | 'juvenile';

/**
 * 某位置**已经复活过 `timesRevived` 次**之后，下一次长出来的是什么（SPEC §5 的阶梯·**v1 加了第四档**）：
 *
 *   `0 → 'full'`（第 1 次复活＝完整功能体·满 HP·同 def）
 *   `1 → 'bud'`（第 2 次＝芽体·半透明没长全·攻击表缩水）
 *   `≥ VEIL_CHARGED_REVIVALS → 'juvenile'`（幼体·极易杀·**可无限**）
 *
 * ⚠ **v1 之后它不再为「封顶」返回 `null`**（原 v0：芽体死后不再复活）。位置**永远长得回来**，
 * 变的是**收不收费**（`veilReviveCostsHelm`）。这是 SPEC §5 的核心改动，两条理由：
 * ① 幼体尾是「反复杀器官的总收益**有上界**」的唯一来源（收费只有前两次·`C` 的那个 `2`）；
 * ② 位置永远不空 ⇒ 「清空这一格」到最后一秒仍然要求**同时**收割（§4.1 step 1）⇒ §7 的动词活到终局。
 * **`null` 现在只剩「脏输入」一个含义**（负数 / 小数 / 非有限），理由同 `reviveDelayForHops`：
 * 失败方向必须是变弱。「这个跳数根本不复活」那件事仍然、且只由 `reviveDelayForHops` 回答（§3 的 ≥3 档）。
 *
 * ⚠ **复活出来的是新 instance**（SPEC §5）：新 `instanceId`、满 HP（退化形态按 `veilFormHpMax`）、
 * **不继承词条 / 状态 / 伤口**——词条夺取是猩红暴君那套，别在这里混。这条由战斗层兑现，
 * 本函数只回答「长出来的是哪一代」。
 */
export function veilRevivedForm(timesRevived: number): VeilForm | null {
  if (!Number.isInteger(timesRevived) || timesRevived < 0) return null;
  if (timesRevived >= VEIL_CHARGED_REVIVALS) return 'juvenile';
  return timesRevived === 0 ? 'full' : 'bud';
}

/**
 * **这一次复活要不要向帘首收费**（SPEC §3.1 的「免费的尾巴」·参数＝该位置**此前**已复活次数）。
 *
 * 只有前 `VEIL_CHARGED_REVIVALS` 次收费：原体死 → 长完整体（收）、完整体死 → 长芽体（收）、
 * 此后全免费。**这条就是「总代价有上界」的实现点**——没有它，反复杀器官可以无限放血
 * （`C ＝ 固定值 × 2 × 位置数`·SPEC §14.2.1 里那个 `2` 就是本函数）。脏输入 → 不收费（失败方向＝变弱）。
 */
export function veilReviveCostsHelm(timesRevived: number): boolean {
  if (!Number.isInteger(timesRevived) || timesRevived < 0) return false;
  return timesRevived < VEIL_CHARGED_REVIVALS;
}

/**
 * 某形态的最大 HP（SPEC §5「逐代退化」）＝完整功能体上限 × 该形态的乘数，**下限 1**
 * （0 HP 的敌人在战斗层是未定义行为，而「易杀」不等于「不存在」）。
 * 取整口径收在这一处：战斗层直接调它，别各自乘一遍再 `round`（两处必漂）。纯函数·零 RNG。
 */
export function veilFormHpMax(fullHpMax: number, form: VeilForm): number {
  if (!Number.isFinite(fullHpMax) || fullHpMax <= 0) return 1;
  const mult = form === 'full' ? 1 : form === 'bud' ? VEIL_BUD_HP_MULT : VEIL_JUVENILE_HP_MULT;
  return Math.max(1, Math.round(fullHpMax * mult));
}

/** 某形态保留几条攻击表条目（`'full'` ＝ 不截表·返回 `null` 表示「别写 `phaseAttacksOverride`」）。 */
export function veilFormAttackKeep(form: VeilForm): number | null {
  if (form === 'full') return null;
  return form === 'bud' ? VEIL_BUD_ATTACK_KEEP : VEIL_JUVENILE_ATTACK_KEEP;
}

// ============================================================
// 图上取数（**不自建邻接**：复用 graph.ts::hopField 的无向口径）
// ============================================================

/** 某节点的**偏心率**＝它到图上任一可达节点的最大跳数（不可达节点不计）。孤立点＝0。 */
function eccentricity(map: DiveMap, nodeId: string): number {
  const field = hopField(map, [nodeId]);
  let ecc = 0;
  for (const d of Object.values(field)) if (d > ecc) ecc = d;
  return ecc;
}

/**
 * **图上的帘首是哪一格**。
 *
 * ⚠ **v1 之后这个函数在真实一局里几乎只走第 ① 段**：辐射蛛网是**从帘首开始建**的（SPEC §8.1），
 * 那一格出厂就叫 `v.helm`。第 ② 段的「最偏心那格」是**手搭夹具图 / 换生成器**时的确定性兜底，
 * **不是设计口径**（原 v0「取偏心率最大的节点放帘首」那句已随迷宫拓扑一起作废·SPEC §8.1 v1 重写）。
 *
 * 两段取法，与 `acephalum.ts::silverNodeId` 同一房规：
 *   ① **认 mapgen 钉下的稳定 id**（`VEIL_HELM_NODE_ID`·当且仅当它真在这张图上）；
 *   ② 取不到就**确定性兜底**——「最偏心 / 最里面那格」：按
 *      **（到入口跳数越大越优先 → 偏心率越大越优先 → id 字典序越小越优先）** 排名。
 *      入口＝`VEIL_ENTRANCE_NODE_ID`（不在图上则退回 `map.startNodeId`·同 `entryNodeId` 的房规）。
 *      **不可达节点绝不当帘首**（帘首必须打得到）；整张图都够不着入口（图碎了 / 夹具没连边）时
 *      退化成「偏心率最大者」，仍然确定性。
 *
 * 兜底为什么要三级排序：手搭夹具图与将来换生成器都取得到一个**稳定**答案，而门可以对它下断言
 * （同图多次调用恒等·SPEC §8.1 帘首唯一）。空图 → 返回 `VEIL_HELM_NODE_ID` 本身（签名保证返回 string；
 * 后续 `veilHopsToHelm` 会对它返回 `Infinity` ⇒ 处处不复活，失败方向仍是变弱）。
 *
 * 纯读·零 RNG·不改入参。O(V·(V+E))——本图被 SPEC §8.1/§14.2 卡在十几到二十几个节点，
 * 而口径漂移的代价不可忽略（同 `acephalum.ts::neighborTable` 的取舍）。
 */
export function veilHelmNodeId(map: DiveMap): string {
  if (map.nodes[VEIL_HELM_NODE_ID]) return VEIL_HELM_NODE_ID;
  const ids = Object.keys(map.nodes).sort();
  if (ids.length === 0) return VEIL_HELM_NODE_ID;

  const entrance = map.nodes[VEIL_ENTRANCE_NODE_ID] ? VEIL_ENTRANCE_NODE_ID : map.startNodeId;
  const fromEntrance = map.nodes[entrance] ? hopField(map, [entrance]) : null;

  let best: string | null = null;
  let bestDist = -1;
  let bestEcc = -1;
  for (const id of ids) {
    const dist = fromEntrance === null ? 0 : fromEntrance[id];
    if (dist === undefined) continue; // 到不了的节点不当帘首
    const ecc = eccentricity(map, id);
    if (dist > bestDist || (dist === bestDist && ecc > bestEcc)) {
      best = id;
      bestDist = dist;
      bestEcc = ecc;
    }
  }
  return best ?? ids[0]; // 全不可达（图碎了）⇒ id 最小者·仍确定性
}

/**
 * **某节点到帘首的跳数**——`reviveDelayForHops` 的唯一合法输入来源。
 *
 * ⚠ **不可达一律 `Infinity`**（SPEC §8.1 点名的坑）：`hopField` **不给不可达节点发键**（发的是
 * `undefined`，不是 `Infinity`），直接拿去比 `>= 3` 或喂进时距表就会静默出错。这个 `?? Infinity`
 * 是全仓消费该字段的唯一入口，别在别处再抄一遍（`Infinity` 落进 `reviveDelayForHops` ⇒ `null` ⇒
 * 不复活，正是「够不着中枢的地方是普通遭遇区」想要的语义）。
 *
 * `helmNodeId` 缺省＝`veilHelmNodeId(map)`；显式传入用于夹具 / 已知中枢时省一次搜索。
 * 帘首自身＝0。节点或帘首不在图上 ⇒ `Infinity`。纯读·零 RNG·不改入参。
 */
export function veilHopsToHelm(map: DiveMap, nodeId: string, helmNodeId?: string): number {
  const helm = helmNodeId ?? veilHelmNodeId(map);
  if (!map.nodes[helm] || !map.nodes[nodeId]) return Infinity;
  return hopField(map, [helm])[nodeId] ?? Infinity;
}

/**
 * 便利组合（**两步之间不该有第三种写法**）：这一格死掉的功能体几回合后长回来？`null`＝不复活。
 * ＝ `reviveDelayForHops(veilHopsToHelm(map, nodeId, helmNodeId))`。UI 的倒计时圈（SPEC §12.3）、
 * 战斗层入队（车道②）、mapgen 门（车道③）共用这一处，免得各自拼一遍还漏掉 `?? Infinity`。
 */
export function veilReviveDelayAtNode(map: DiveMap, nodeId: string, helmNodeId?: string): number | null {
  return reviveDelayForHops(veilHopsToHelm(map, nodeId, helmNodeId));
}

// ============================================================
// 清空集（SPEC §4「清空即永久」·纯读 + 加法写·回写归车道④）
// ============================================================

/**
 * 某节点是否**已清空**（SPEC §4.1「节点内存活功能体 == 0 ⇒ 标记 cleared·所有待复活条目作废」）。
 * 推进门（§4.2「推进要求当前节点清空」）与逃跑候选门（§4.3「只能退进已清理的相邻节点」）共用这个谓词——
 * 两处各写一份 `includes` 必漂（同 `acephalum.ts::isNodeClear` 的理由）。
 */
export function veilNodeCleared(cleared: readonly string[], nodeId: string): boolean {
  return cleared.includes(nodeId);
}

/**
 * 把一个节点记进清空集（返回**新数组**·排序 ⇒ 确定性·幂等）。**入参不被修改**。
 *
 * ⚠ **刻意没有反向的「取消清空」**：SPEC §4.1「清空即永久——该节点直到本次上浮前不再复活」，
 * 这个集合是**只增的棘轮**。SPEC §4.4「中途逃离 ⇒ 该节点回满」说的是**没打完就跑**的节点
 * （它压根没进过这个集合），不是把已清空的节点吐回来——那条是在保核心动词（不许把「一个窗口内同时杀死」
 * 拆成几次分期付款＝蚕食刷），落点在车道④ 的一局接缝，不是在这里加一个 `unclear()`。
 *
 * 生命周期＝**run 级**（SPEC §12.4：清空进度只到本次上浮为止 ⇒ 不做跨潜次持久化·比菌势简单，
 * 不需要 `PersistentDiveMap` 就地改写、不需要 `refillBetweenDives`）。
 */
export function withVeilNodeCleared(cleared: readonly string[], nodeId: string): string[] {
  return cleared.includes(nodeId) ? [...cleared] : [...cleared, nodeId].sort();
}

/**
 * 脱战落点（SPEC §4.3·**决策纯函数在这里、回写归车道④**·形状照抄
 * `acephalum.ts::fleeLandingNode`——两只 boss 刻意复用同一套通行语法，只换里面的时钟）。
 *
 * 候选集＝当前节点的**已清理**相邻节点（未清理的一律不在候选里）⇒ **能退的方向永远在身后，
 * 往里逃不是合法选项**（SPEC §4.3）。候选集内按序取：
 *   1. **来时的那个节点**（`prevNodeId`）；
 *   2. **离入口更近**（到入口跳数最小者·复用 `hopField`）；
 *   3. **随机**（前两条并列时的 tiebreak·rng 可注入 ⇒ scenario 钉得死·同 `advanceQueenRelocation` 房规）。
 * 一个候选都没有 → `null` ＝ SPEC §4.3「被堵住」（不能逃）。
 *
 * **这不是锁死**：帘幕里的失败方向是「付不起回程的氧」（SPEC §11），而已清理的节点是**只增棘轮**
 * （`withVeilNodeCleared`）⇒ 你走进来的那条路恒在候选里，除非你从入口第一格就没清过任何东西。
 */
export function veilFleeLandingNode(
  map: DiveMap,
  nodeId: string,
  prevNodeId: string | undefined,
  cleared: readonly string[],
  entranceNodeId?: string,
  rng: () => number = Math.random,
): string | null {
  const here = map.nodes[nodeId];
  if (!here) return null;
  const neighbors = Object.keys(hopField(map, [nodeId], 1))
    .filter((v) => v !== nodeId && veilNodeCleared(cleared, v))
    .sort();
  if (neighbors.length === 0) return null;
  if (prevNodeId && neighbors.includes(prevNodeId)) return prevNodeId;
  const entrance = entranceNodeId ?? (map.nodes[VEIL_ENTRANCE_NODE_ID] ? VEIL_ENTRANCE_NODE_ID : map.startNodeId);
  const toEntrance = map.nodes[entrance] ? hopField(map, [entrance]) : {};
  let best = Infinity;
  for (const v of neighbors) best = Math.min(best, toEntrance[v] ?? Infinity);
  const tied = neighbors.filter((v) => (toEntrance[v] ?? Infinity) === best);
  // ⚠ **无并列时不掷骰**（2026-07-26 复核补）：档头承诺「只在『离入口同样近』并列时才被消费 ⇒ 绝大多数
  // 局面零 RNG 消耗」，而原来这一行对单元素也掷一次——白花一格 RNG，且让那句注释成了假话。
  // 口径与 `combat-veil-organs.ts::pickTied` 对齐（同一条房规只该有一种写法）。
  if (tied.length <= 1) return tied[0];
  return tied[Math.min(tied.length - 1, Math.floor(rng() * tied.length))];
}

// ============================================================
// 单位 id + 遭遇构造（SPEC §2.1/§6·纯函数·数据在 `src/data/enemies/veil.json`）
// ============================================================

/**
 * 四个单位的稳定 code id（SPEC §2 三层命名的第三层·**俗名与设计简称一律不进 code**·
 * 名册单一真相＝`docs/spec/深海回响_Ch1四boss名册.md`·quirk #283 的三层口径）。
 * 放这里是给遭遇构造 / 一局接缝 / 门当**单一来源**，别在各处再抄一遍字面量。
 *
 * ⚠ **第五个单位「生殖体 / gonozooid」随 v1 整条删除**（SPEC §6.1·作者 2026-07-26：「芽区没必要，
 * 就核心就可以了」）。**别把它长回来**（SPEC §14.1⑥ 已收进「别再长回来」清单）：它稀释了「中心主义
 * ＝单点可杀」这个论点（四点可杀）、它当初要挡的悬崖其实是 §5 的形态链在挡、而它兑现出来是四个沙袋。
 * 「终局缺进度反馈」不是把它长回来的理由——那个位置现在由**帘首自己在掉的血**（§3.1 每次器官死亡都扣它）
 * ＋ 形态链 ＋ 50% 闩锁三样一起做（SPEC §6.2）。
 */
export const VEIL_UNIT_IDS = {
  /** 捕食体（dactylozooid）＝主要伤害源·**你不敢留**（高伤、脆、快·整场的时钟） */
  predator: 'enemy.veil_dactylozooid',
  /** 护卫体（bract）＝**吃你的判定次数**（高 defense ＋ 舍身拦截·SPEC §2.2）·自身几乎不输出 */
  guard: 'enemy.veil_bract',
  /** 泳钟体（nectophore）＝**占收割带宽**（高 HP、低伤 ＋ 输血·SPEC §2.3）·这群东西的储备罐 */
  swimmer: 'enemy.veil_nectophore',
  /** 帘首＝唯一 `role:'boss'`·不动不攻击·独占 `environmentalPressure`（SPEC §2.1 的 ⚠） */
  helm: 'enemy.veil_helm',
} as const;

/**
 * **可复活的三类功能体**（SPEC §2.1 三条轴各一）。帘首**不在此列**——它是唯一能被永久杀死的东西
 * （SPEC §6：帘首死＝终局），故永不入复活队列。
 */
export const VEIL_FUNCTIONAL_IDS: readonly string[] = [
  VEIL_UNIT_IDS.predator,
  VEIL_UNIT_IDS.guard,
  VEIL_UNIT_IDS.swimmer,
];

/**
 * 遭遇 id 前缀：`encounter.veil.<nodeId>`。**节点 id 编进遭遇 id**（同
 * `acephalum.ts::ACEPHALUM_ENCOUNTER_PREFIX` 的房规）——胜利/脱战回写据此知道「刚才打的是哪一格」，
 * 而**不靠 `currentNodeId` 反推**（脱战会改 `currentNodeId`，反推必错）。
 */
export const VEIL_ENCOUNTER_PREFIX = 'encounter.veil.';

/** 从遭遇 id 取回节点 id（不是垂帘遭遇 ⇒ null）。 */
export function veilEncounterNodeId(encounterId: string): string | null {
  return encounterId.startsWith(VEIL_ENCOUNTER_PREFIX)
    ? encounterId.slice(VEIL_ENCOUNTER_PREFIX.length)
    : null;
}

// ============================================================
// §8.3 编队组合表（v1 2026-07-26 作者定：「给几种组合，从组合里随机选」）
// ============================================================

/**
 * **八条编队候选**（SPEC §8.3·下标即表里的编号 −1）。每格从**该格所在环允许的那一组**里取一条，
 * **按图确定性盖章**（`veilFormationIndexFor`），**不在开战时掷**——守「同地同图」（quirk #98/#100）：
 * 同一张图重进，编队不变。
 *
 * ⚠ **每个组合至少一只捕食体**（SPEC §8.3 末的硬约束·由 `playthrough-veil-field` 守）：护卫体只保护
 * 捕食体与泳钟体、泳钟体只喂伤得最重的——**没有捕食体的一格就是一堆互相照顾的沙袋，没人打你**。
 * 这与 SPEC §6.1③ 删芽区是同一条理由。
 *
 * ⚠ **外圈（≥3 跳）不放泳钟体**（作者拍·SPEC §14.1⑬）：那一圈**本来就不复活**，放一个回血单位
 * 只会把「安全集结区」拖成一场**没有谜题的长仗**。
 *
 * 各组合的出现权重全部 defer（SPEC §14.2）——今天是等概率。
 */
export const VEIL_FORMATIONS: readonly (readonly string[])[] = [
  /* 0 (§8.3 #1) 基准三件套 */ [VEIL_UNIT_IDS.predator, VEIL_UNIT_IDS.guard, VEIL_UNIT_IDS.swimmer],
  /* 1 (#2) 厚墙——两只各 50%，捕食体极难够到 */ [VEIL_UNIT_IDS.predator, VEIL_UNIT_IDS.guard, VEIL_UNIT_IDS.guard],
  /* 2 (#3) 无护卫 ⇒ 能直接削捕食体，代价是挨打翻倍 */ [VEIL_UNIT_IDS.predator, VEIL_UNIT_IDS.predator, VEIL_UNIT_IDS.swimmer],
  /* 3 (#4) 双泵·久战型 */ [VEIL_UNIT_IDS.predator, VEIL_UNIT_IDS.guard, VEIL_UNIT_IDS.swimmer, VEIL_UNIT_IDS.swimmer],
  /* 4 (#5) 满编 */ [VEIL_UNIT_IDS.predator, VEIL_UNIT_IDS.predator, VEIL_UNIT_IDS.guard, VEIL_UNIT_IDS.swimmer],
  /* 5 (#6) 外圈 */ [VEIL_UNIT_IDS.predator, VEIL_UNIT_IDS.guard],
  /* 6 (#7) 外圈 */ [VEIL_UNIT_IDS.predator, VEIL_UNIT_IDS.predator],
  /* 7 (#8) 外圈 */ [VEIL_UNIT_IDS.predator, VEIL_UNIT_IDS.predator, VEIL_UNIT_IDS.guard],
];

/**
 * 每一环允许抽哪几条（SPEC §8.3）。
 *
 * ⚠ **`helm` 这一档是 2026-07-26 作者拍的**（不是我收窄的）：帘首那一格**只抽 3 位置的组合**，
 * 理由是 SPEC §14.2.1 那条**判据**——`C ＝ VEIL_REVIVE_HELM_COST × VEIL_CHARGED_REVIVALS × 位置数`
 * 必须恒等于 `0.5 × 帘首满血`。位置数若在 3–4 之间随机跳，`C` 就跟着在 150–200 浮动，
 * 「杀器官」与「打中枢」两条通路是否都成立**变成掷骰的结果**，判据当场守不住。
 * ⇒ **想给帘首那格开 4 位置编队的人：先回去把 `VEIL_REVIVE_HELM_COST` 与帘首 HP 一起重解那条式子。**
 */
export const VEIL_FORMATION_SET = {
  /** 帘首那一格（hops 0）：只抽 3 位置的 #1/#2/#3（见上方 ⚠）。 */
  helm: [0, 1, 2],
  /** 内环 hops 1–2（会复活）：内环全表。 */
  inner: [0, 1, 2, 3, 4],
  /** 外圈 ≥3 跳（不复活·无泳钟体）。 */
  outer: [5, 6, 7],
} as const;

/**
 * **按图确定性地给一格盖一个编队章**（SPEC §8.3「在 mapgen 阶段按种子盖章，不在开战时掷」）。
 *
 * 输入刻意取 **`nodeId` ＋ 该节点的坐标（`depth` / `x`）**，而不是 mapgen 的 rng 或 `map.generatedAt`：
 *   - `generatedAt` 是 `Date.now()`，**每次生成都变** ⇒ 拿它当种子会让同一张图每次进去编队都不同（破 quirk #98/#100）；
 *   - 只用 `nodeId` 又太少：新生成器的 id 是 `v.r<环>.<序>`，不同 seed 会复用同一批 id ⇒ 全世界的
 *     `v.r1.0` 编队都一样，跨局零变化；
 *   - **坐标是「同 seedKey 恒定、换 seed 就变」的那个量**（mapgen 确定性 ⇒ 同图同坐标）⇒ 两者一拼，
 *     「同地同图」与「换个种子换套编队」同时成立，且**不需要在 `DiveNode` 上加字段、不需要 mapgen 参与**
 *     （车道边界因此干净：拓扑归 mapgen，内容归这里）。
 *
 * 哈希＝FNV-1a 32 位（确定性·零 RNG·与平台无关）。
 */
export function veilFormationIndexFor(node: Pick<DiveNode, 'id' | 'depth' | 'x'>, hops: number): number {
  const set: readonly number[] =
    hops === 0 ? VEIL_FORMATION_SET.helm : reviveDelayForHops(hops) != null ? VEIL_FORMATION_SET.inner : VEIL_FORMATION_SET.outer;
  const key = `${node.id}:${node.depth}:${node.x ?? 0}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return set[h % set.length];
}

/**
 * 一格该打的那场（SPEC §6/§7/§8.3）。**三条形状**（不是数值，别 defer 掉）：
 *
 *  ① **帘首只出现在跳数 0 那一格**，且**全场唯一**（SPEC §8.1 不变量 1）；
 *  ② 编队从 §8.3 的组合表里**按图盖章**取一条——不再是固定三件套（v1 作者定）；
 *  ③ **外圈（`reviveDelayForHops` 为 null ＝ ≥3 跳）就是普通遭遇区**（SPEC §3）——那里本来就不复活，
 *     玩家的安全集结区由此成立。
 *
 * 「削而不杀、一个窗口内一次收割」这个动词需要**同时存在多个目标**才成立 ⇒ 每条组合都 ≥2 位置、
 * 且都含至少一只捕食体（`VEIL_FORMATIONS` 的 ⚠）。
 *
 * ⚠ **帘首排在成员表最前**：终局那一格＝帘首 ＋ 内环 3 位置编队 ＝ 4 个目标。
 */
export function buildVeilEncounter(node: Pick<DiveNode, 'id' | 'depth' | 'x'>, hops: number): CombatEncounterDef | null {
  const members: Array<{ defId: string }> = [];
  if (hops === 0) members.push({ defId: VEIL_UNIT_IDS.helm });
  for (const defId of VEIL_FORMATIONS[veilFormationIndexFor(node, hops)]) members.push({ defId });
  if (members.length === 0) return null;
  return {
    id: `${VEIL_ENCOUNTER_PREFIX}${node.id}`,
    party: { members },
    introText:
      hops === 0
        ? '帘子在这里收拢成一束。头顶那截干管一直通到看不见的地方，上面挂满了正在动的东西。'
        : '一片苍白的帘幕横在水里，被你搅起的水推得慢慢起伏。它上面的东西转过来对着你。',
  };
}
