// 菌势 boss 的 **run 侧接线**（The Host·SPEC docs/spec/深海回响_菌势boss_SPEC.md §4/§5/§9/§12.1·车道④「通行层」）
//
// 车道③（`acephalum.ts`）是**纯场态**：给它一张图 + 一份感染态，它算出下一份感染态、算出逃跑该落哪儿——
// 零 GameState、零副作用。本文件是那套决策与**真实一局游戏**之间的那条缝：
//   「什么时候调它、结果写回哪儿、以及在哪些动作上短路成 no-op」。
// 所有会读写 `GameState` / `PersistentDiveMap` 的菌势逻辑都收在这里，`dive-move` / `combat*` 侧只留一行调用
// ——这样「这只 boss 到底改了通行层哪几处」是可枚举的（四处：推进门 / 移动时钟 / 到站遭遇 / 战斗收束回写）。
//
// —— 零回归的形状（硬要求）——
// 每个导出的第一句都是 `acephalumContext(state)`，它在**非菌势 run 上恒返回 null**（一次 Map 查表·零 RNG·
// 零分配），调用方随即原样返回入参 ⇒ 普通洞穴 / 开阔水域的移动、逃跑、上浮语义**逐字节不变**。
// 别把任何一条新逻辑写在这条短路之前。
//
// —— 场态住哪儿：`PersistentDiveMap`，且**就地改写** ——
// 感染态是跨潜次的（SPEC §6.2 装置棘轮 / §12.1 入口采空），故它住 `profile.diveMaps[diveMapId]` 的兄弟字段，
// 由 `acephalum.ts::ensureAcephalumField` 兜底种入。写回**就地**（`pmap.infestation = ...`）——这是
// `PersistentDiveMap` 档头写明的「运行时突变机制在此就地改写」的第一个真用例（SPEC §14.3⑤），
// 也是为什么本文件几个 `apply*` 会「返回同一个 state 对象」：世界变了，但变的那部分不在 `RunState` 里。
// （`profile.diveMaps` 是同一个 Map 引用被各处 spread 复制携带 ⇒ 就地写自动被存档与回港写回带上·见 port.ts。）
//
// —— ⚠ 前置：菌势 zone 必须是**持久 dive-target** ——
// 没有 `run.diveMapId`（＝普通非持久 zone 下潜）就没有 `PersistentDiveMap` 可挂感染态 ⇒ 本文件全线 no-op，
// 整只 boss 退化成一个空洞。车道⑥ 落点必须把它绑成持久入口（`poi.seaEntry` / 已登记 `caveEntry`·
// 见 `dive-start.ts::getPersistentTarget`）。这条由 `playthrough-acephalum-traverse` 的 §0 夹具间接钉住
// （门自己造持久图；真实 POI 绑定属车道⑥ 的门）。

import type { CombatEncounterDef, DiveNode, GameState, PersistentDiveMap, RunState } from '@/types';
import { getZone } from './zones';
import { markBossDefeated } from './bossDefeat';
import { countInInventory } from './state';
import { evalCondition } from './events';
import {
  ACEPHALUM_BLUEPRINT_FLAG,
  ACEPHALUM_BLUEPRINT_ITEM_ID,
  ACEPHALUM_ENDING_EVENT_ID,
  ACEPHALUM_INHIBITOR_ITEM_ID,
  type AcephalumField,
  SILVER_NODULE_PER_HARVEST,
  acephalumClearedFlag,
  acephalumEncounterNodeId,
  advanceClock,
  buildAcephalumEncounter,
  ensureAcephalumField,
  fleeLandingNode,
  isFieldFullyContained,
  isNodeClear,
  mapDepthSpan,
  readAcephalumField,
  refillBetweenDives,
  regrow,
  silverNoduleRemaining,
  REGROW_EVERY_STEPS,
  stepsUntilRegrow,
} from './acephalum';

/** 本 run 的菌势句柄（`run` + 它的持久图 + 场态 + 通关标记）。非菌势 run ⇒ 拿不到。 */
export interface AcephalumContext {
  run: RunState;
  pmap: PersistentDiveMap;
  field: AcephalumField;
  /**
   * **这一张图**已经通关（`profile.flags` 有 `acephalumClearedFlag(run.diveMapId)`＝
   * `flag.acephalum_cleared.<diveMapId>`·作者 2026-07-25 改设计 B·**每图各一个**·见该函数档头）。
   * 语义只有一条、但它关掉的是整只 boss 的时间轴：**通关之后洞里不再长菌**——跨潜次不再回满
   * （`applyAcephalumBetweenDives`），同一潜内的再生时钟也不再结算（`acephalumTransitPatch`）。
   * ⇒ 洞变成一张安全的资源图。规则（推进门 / 出洞门 / 到站遭遇）**一条都不撤**——它们在全 0 的图上
   * 本来就恒不触发，撤掉反而会让「还没清干净的残局」失去约束。
   */
  cleared: boolean;
}

/**
 * **唯一的短路点**：本 run 是不是在菌势洞里？是则连场态一起给。
 *
 * 判据＝`zone.mapShape === 'acephalum'`（车道② 的拓扑档位·`ZoneDef` 单一来源），**不是**「图上有没有菌」——
 * 后者在全清之后会把整套规则悄悄关掉（清完最后一间就又能自由上浮了），而 SPEC §9 的「必须走回入口」
 * 是这个地点的**恒定**属性。第二条件是持久图存在（见档头 ⚠）。
 * `ensureAcephalumField` 幂等：首次触碰时把初始分布种进持久图，之后直读。
 */
export function acephalumContext(state: GameState): AcephalumContext | null {
  const run = state.run;
  if (!run || !run.map || !run.diveMapId) return null;
  if (getZone(run.zoneId)?.mapShape !== 'acephalum') return null;
  const pmap = state.profile.diveMaps.get(run.diveMapId);
  if (!pmap) return null;
  return {
    run,
    pmap,
    field: ensureAcephalumField(pmap),
    cleared: state.profile.flags.has(acephalumClearedFlag(run.diveMapId)),
  };
}

// ============================================================
// ⓪ 跨潜次结转（SPEC §6.2·车道⑤ 补上车道④ 标出的缺口）
// ============================================================

/**
 * **一次下潜开始时**的场态结转（SPEC §6.2）：**已装装置的节点保持干净（棘轮）；其余全部回满上限**
 * （作者原话「都隔了一天，早超过 3 回合了」）。⇒ 「反复短潜、每次白嫖三步就上来」磨掉整个洞的退化路径
 * 被堵死——**装置数是唯一不蒸发的东西**（SPEC §6「boss 的真血条＝已隔离的节点数」）。
 *
 * 挂点＝`dive-start.ts::startDiveIntoPersistent`（load-or-generate 之后、克隆工作副本之前）。为什么是那里：
 * 它是**所有**持久 dive-target 下潜的单一汇流点（洞穴 / 开阔海域两条轨在此合一），也是本 run 第一次拿到
 * `PersistentDiveMap` 的地方；而 `acephalumContext` 那条短路要 `state.run` 已成型，那时还没有。
 * 故本函数**不收 `GameState`、只收图 + zoneId**，短路判据仍是同一条（`zone.mapShape === 'acephalum'`）。
 *
 * 首次进洞也会走到这里：`ensureAcephalumField` 先种 `initialInfestation`（＝除有效干净集外全满），
 * 再 refill 一次 ⇒ **恒等**（两者是同一条语义的两个入口·见 `initialInfestation` 档头）。幂等·就地改写。
 * 非菌势 zone ⇒ 一次 `getZone` 查表后原样返回，**逐字节不变**。
 *
 * ⚠ **`cleared` ＝通关之后不再回满**（作者 2026-07-25 改设计 B）：`flag.acephalum_cleared.<diveMapId>` 之后洞里不再
 * 长菌，这个洞变成一张安全的资源图。**仍然调 `ensureAcephalumField`**（场态字段该在的还在，只是不再补），
 * 而不是整条 return —— 那会让通关后第一次进洞的图连 `infestation` 都没有，读点每次现算，白白多一份漂移面。
 * 调用方（`dive-start`）读 `profile.flags` 传进来：本函数在 `state.run` 成型之前跑，拿不到 `acephalumContext`。
 */
export function applyAcephalumBetweenDives(pmap: PersistentDiveMap, zoneId: string, cleared: boolean): void {
  if (getZone(zoneId)?.mapShape !== 'acephalum') return;
  const field = ensureAcephalumField(pmap);
  if (cleared) return;
  pmap.infestation = refillBetweenDives(pmap.map, field.infestation, field.clean);
}

// ============================================================
// ① 推进门（SPEC §5.1）
// ============================================================

/**
 * 「现在还走不动」的**可读理由**（null ＝ 走得动）。SPEC §5.1：**当前节点菌团数必须为 0 才能移动**；
 * 为 0 后可去任意相邻节点（不限方向不限深浅——双向由车道② 的 `connectsTo` 对称 + `zoneAllowsBacktrack` 保证）。
 *
 * 这是**单一谓词**：`moveToNode` 用它拒绝移动（且不扣氧不 tick——被挡不该收费），`NodeSelectView`
 * 用同一个它把出口一并置灰并给出理由。别在 UI 侧另写一份判断。
 *
 * 刻意**不**校验「目标是不是相邻」：`moveToNode` 本来就不校验（dev 传送/脚本跳点依赖这点），
 * 本 boss 没有理由在这儿新加一道全局约束。故不收 targetNodeId 形参——它只关心你**脚下**这一格。
 */
export function acephalumMoveBlockReason(state: GameState): string | null {
  const ctx = acephalumContext(state);
  if (!ctx) return null;
  const cur = ctx.run.currentNodeId;
  if (!cur || isNodeClear(ctx.field.infestation, cur)) return null;
  const count = ctx.field.infestation[cur]?.count ?? 0;
  return `这片水域还没清干净——还有 ${count} 团贴着壁、堵着每一个口。先清完，才走得动。`;
}

// ============================================================
// ② 移动时钟 + 来时节点（SPEC §4/§5.2.1）
// ============================================================

/**
 * 一次移动在 `RunState` 上要落的菌势字段（`acephalumSteps` / `prevNodeId`），**顺带**把到期的再生
 * 结算写回持久图。由 `dive-move.ts::applyTransit` 在更新 `currentNodeId` 的**同一点**展开 ⇒ 时钟与位置
 * 永不脱节，也不存在第二个写 `prevNodeId` 的地方。
 *
 * 两条口径：
 *  - **时钟单位＝移动回合**（SPEC §4）。只有这里调 `advanceClock` ⇒「战斗回合不推进再生时钟」自动成立，
 *    不需要第二条规则（SPEC §4 明写）。逃跑落点是位移但**不走这里**——理由见 `applyAcephalumFlee`。
 *  - 非菌势 run ⇒ 返回 `{}` ⇒ 展开进 `RunState` 后**逐字节不变**（`prevNodeId` 不会漏到别的 zone 上，
 *    虽然它字段名通用、将来别的机制可以照抄这条写法）。
 */
export function acephalumTransitPatch(state: GameState, _target: DiveNode): Partial<RunState> {
  const ctx = acephalumContext(state);
  if (!ctx) return {};
  const { run, pmap, field, cleared } = ctx;
  const { steps, fires } = advanceClock(run.acephalumSteps ?? 0);
  // 再生结算跑在**冻结原图**上（pmap.map）：本潜工作副本 run.map 只是叠了尸体/采尽的 overlay，
  // 拓扑与 id 完全一致，而场态是跨潜次的东西 ⇒ 与 initialInfestation / refillBetweenDives 同源。
  // **通关之后不再结算**（改设计 B）：否则你刚清完的图会在走回入口的路上又长起来，「安全的资源图」不成立。
  // 时钟本身照走（`acephalumSteps` 仍是「这一潜走了几步」的真读数·别为省一次自增让它变成两种含义）。
  if (fires && !cleared) pmap.infestation = regrow(pmap.map, field.infestation, field.clean);
  const patch: Partial<RunState> = { acephalumSteps: steps };
  if (run.currentNodeId) patch.prevNodeId = run.currentNodeId;
  return patch;
}

// ============================================================
// ③ 到站遭遇（SPEC §5.1「目标节点有菌 → 自动进入战斗」）
// ============================================================

/**
 * 进入 `target` 时该打的那场（null ＝ 该节点已清空 ⇒ 调用方 fall through 到原有到站路由）。
 * 组合由 `buildAcephalumEncounter` 按**该节点此刻的菌团数 + 深度**现构（越深越可能出大的·SPEC §14.2）。
 *
 * **两个调用点，同一条语义「脚下这一格有菌就得打」**：
 *  ① `moveToNode` 的到站分发（猎手/伏击**之前**——这洞里唯一的敌人就是菌团·SPEC §8，不该再叠一层追猎）；
 *  ② `startDive` 的起手落点（`enterNodeSelection` 之前）。
 *
 * ⚠ ② 不是补丁，是**纵深防御**：「到站」只在移动时发生，而下潜起手没有「到站」这件事——**起手落点脚下
 * 有菌就得当场开战**，否则那一团永远开不了战，而推进门（`acephalumMoveBlockReason`）要求脚下为 0
 * ⇒ 走不动、装不了装置、采不了矿，每一潜都变成「进去、什么都做不了、出来」＝洞变砖。
 *
 * **改设计 B（2026-07-25）之后入口本身不会再脏**（洞口那台科技派留下的装置恒在 `sealed` 里 ⇒ 起手那一格
 * 永远是 0）。这一条**照留**：① 它对**别的**起手落点仍然正确（将来多入口 / dev 传送起手 / 任何把玩家放在
 * 非入口节点开局的路子）；② 它是「洞变砖」这一类 bug 的唯一看门人，撤掉等于把纵深防御拆了换一句注释。
 * 门里对应的断言已改成在**银矿节点**上验（`playthrough-acephalum-device` §5·那才是现在会失守的那一格）。
 */
export function acephalumArrivalEncounter(state: GameState, target: DiveNode): CombatEncounterDef | null {
  const ctx = acephalumContext(state);
  if (!ctx) return null;
  const count = ctx.field.infestation[target.id]?.count ?? 0;
  // 深度跨度取**冻结原图**（`pmap.map`）而不是本潜工作副本：与 `regrow`/`initialInfestation` 同源
  // （拓扑与 id 完全一致，工作副本只叠了尸体/采尽的 overlay）⇒ 「这一格该出几只大的」跨潜次恒定。
  return buildAcephalumEncounter(target.id, count, target.depth, mapDepthSpan(ctx.pmap.map));
}

// ============================================================
// ③b 出洞门（SPEC §9「离洞必须走回入口门户·回程是一段真实的路」）
// ============================================================

/**
 * 「现在还上不去」的**可读理由**（null ＝ 上得去 / 非菌势 run）。判据只有一条：**脚下这一格没清干净**。
 *
 * 为什么单挂这一条、而不是「本 zone 一律禁上浮」：SPEC §9 的「洞里不能自由上浮」那半由
 * `ascent.ts::isZoneAscentBlocked`（`canFreeAscend:false` + 不在 `ascent_point` 上）已经守住了，
 * 而它在 `kind:'ascent_point'` 的节点上恒 false —— 于是只要上浮口那一格还脏，「走过去 → 自动开战 →
 * 立刻弃战上浮」就是一条零成本的绕行：那一场**永远不用打**。补上这一条之后，两条门合起来才等于
 * SPEC §9 那句「离洞必须走回入口门户」的完整意思。
 *
 * ⚠ **改设计 B（2026-07-25）之后，入口那一格不会再脏**（洞口那台科技派留下的装置恒在 `sealed` 里）
 * ⇒ 在**现行地图**上本函数在入口恒返回 null，看起来像空转。**照留**：① 它对**任何** `ascent_point`
 * 都正确（将来多出口 / 深处再开一个上浮口都是同一条语义）；② 弃战上浮这条缝一旦重新裂开就是静默的
 * ——留着它是纵深防御，不是遗留。门里对应的断言已从「入口」改成在**别的脏节点**上验。
 *
 * —— **这不是锁死**（SPEC §5.4·作者点名要保住的那条）——
 *   ① 挡的是「上浮」这个动词，不是出口本身：把脚下清干净，同一格立刻就能上浮。
 *   ② 「清干净」永远做得到：菌团**一次也不攻击**（SPEC §1.2），打完当前这场只是花氧、不会失败；
 *      战斗侧也没有「打不动」的状态——任何落地的攻击固定削 1 格、必中（SPEC §3）。
 *   ③ 它挡不出新的死法：唯一的失败仍是「深入之后付不起回程的氧」（SPEC §9），而那本来就是作者要的
 *      attrition（`combat-exit-semantics`）。⇒ 新增的是**代价**，不是**绝路**。
 *
 * 纯读·零 RNG（会被 UI 每帧调用·见 `ascent.ts::isCombatAscentBlocked`）。非菌势 run ⇒ 一次查表后 null。
 */
export function acephalumAscentBlockReason(state: GameState): string | null {
  const ctx = acephalumContext(state);
  if (!ctx) return null;
  const cur = ctx.run.currentNodeId;
  if (!cur || isNodeClear(ctx.field.infestation, cur)) return null;
  return '它堵着头顶那个口——先把这里清干净，才浮得上去。';
}

// ============================================================
// ③c 结局（SPEC §10·作者 2026-07-25 已拍「要做」）
// ============================================================

/**
 * **结局的单一触发点**（SPEC §10）：`sealed ∪ 已清空` 覆盖全图的**那一刻**，把玩家送进结局事件。
 *
 * 判据是纯场态（`isFieldFullyContained`·车道③），本函数只管三件接线：
 *
 *  ① **一次性**——由 `profile.flags` 的 `acephalumClearedFlag(diveMapId)` 守（**每图各一个**·普通 flag·
 *     **不是 `story.*`**·两条理由都见其档头）。
 *     置位与路由在同一步发生 ⇒ 「触发一次且只触发一次」，重进洞不会再放（洞本身也仍是通的：跨潜次结转只
 *     放过已 sealed 的节点，没钉住的照样回满——**通关不等于洞死了**，但那一幕只演一次）。
 *  ② **两条到达路径，一个出口**：`via:'combat'` ＝打空最后一间（走 `finalizeVictory` 既有的 `victoryEventId`
 *     分支·**别在那里自己改 phase**，会被同一函数后面的战利品结算/路由覆盖）；`via:'node'` ＝在最后一间钉下
 *     最后一根桩（`installInhibitor` 此时不在战斗里，直接换 dive 子相位）。
 *  ③ **零机制后果**：不加战斗、不加伤害、不发物品、不给主线 flag（SPEC §10「不需要它突然长出攻击力」）。
 *
 * 场态从 `pmap` **重读**而不是用 `ctx.field`：调用点在 `writeCount` / `sealNode` **之后**，而那两个是就地
 * 改写 `pmap` 的——拿 context 建立时的快照会把「刚清掉的这一格」算成还有菌，结局永远差最后一格才触发。
 * 非菌势 run ⇒ 一次查表后原样返回（逐字节不变）。
 */
export function acephalumEndingTrigger(state: GameState, via: 'combat' | 'node'): GameState {
  const ctx = acephalumContext(state);
  if (!ctx) return state;
  const clearedFlag = acephalumClearedFlag(ctx.pmap.id);
  if (state.profile.flags.has(clearedFlag)) return state;
  const field = readAcephalumField(ctx.pmap);
  if (!isFieldFullyContained(ctx.pmap.map, field.infestation, field.clean)) return state;

  // 两条 flag **并存不替换**（CHANGELOG #340）：
  //  · `clearedFlag`＝`flag.acephalum_cleared.<diveMapId>`——**这张图**打通了（按图分·dive-start.ts
  //    据它决定重进这张图时的开局态·它有自己的活，别拿 boss_defeated 顶掉）。
  //  · `boss_defeated:acephalum`——**这只 boss** 打过了（跨图·跨 run·图鉴/月相窗/章节推进的问法）。
  // 明黄这一支正是 bossDefeat.ts 存在的理由：它没有可杀的东西 ⇒ 证据只能是"装置钉满全图那一刻"，
  // 也就是此处；`BOSS_CAPSTONE_DEF_ID.acephalum` 因此恒为 null，不走战斗识别那条。
  const profile = markBossDefeated(
    { ...state.profile, flags: new Set([...state.profile.flags, clearedFlag]) },
    'acephalum',
  );
  if (via === 'combat') {
    if (state.phase.kind !== 'combat') return state;
    return {
      ...state,
      profile,
      phase: { ...state.phase, combat: { ...state.phase.combat, victoryEventId: ACEPHALUM_ENDING_EVENT_ID } },
    };
  }
  return { ...state, profile, phase: { kind: 'dive', subPhase: { kind: 'event', eventId: ACEPHALUM_ENDING_EVENT_ID } } };
}

// ============================================================
// ④ 战斗收束回写（SPEC §5.2/§5.4·胜＝清空 / 逃＝存活数 + 落点）
// ============================================================

/** 就地把某节点的菌团数写成 `count`（夹到该节点上限内）。本文件唯一的感染态写点。 */
function writeCount(ctx: AcephalumContext, nodeId: string, count: number): void {
  const cell = ctx.field.infestation[nodeId];
  if (!cell) return;
  ctx.pmap.infestation = {
    ...ctx.field.infestation,
    [nodeId]: { ...cell, count: Math.max(0, Math.min(cell.cap, count)) },
  };
}

/**
 * 胜利回写：**该节点归 0**（SPEC §5.1「玩家路径上的每一个节点，都是他在经过的那一刻亲手清出来的」）。
 * 节点来自 `encounterId`（见 `ACEPHALUM_ENCOUNTER_PREFIX` 档头：不靠 `currentNodeId` 反推）。
 *
 * 返回**同一个** `state`——世界确实变了，但变的那部分住在持久图里（档头「就地改写」）。签名仍收发
 * `GameState` 是为了调用点与 `applyWarrenVictory` / `applyScarletVictory` 同形：将来真要加 run 侧回写
 * （比如「清空最后一间 → 置 story flag」·SPEC §10）不必改 `finalizeVictory` 一行。
 */
export function applyAcephalumVictory(state: GameState): GameState {
  if (state.phase.kind !== 'combat') return state;
  const nodeId = acephalumEncounterNodeId(state.phase.combat.encounterId);
  if (!nodeId) return state;
  const ctx = acephalumContext(state);
  if (!ctx) return state;
  writeCount(ctx, nodeId, 0);
  // 结局（SPEC §10）：刚刚清掉的这一格若正好是最后一格 ⇒ 把这场战斗的胜利出口改指结局事件。
  // **借既有 `victoryEventId` 路由**（`finalizeVictory` 本就有这条分支）而不是自己改 phase——
  // 那样会被同一函数后面的战利品结算/路由再覆盖一次。见 `acephalumEndingTrigger`。
  return acephalumEndingTrigger(state, 'combat');
}

/**
 * 脱战回写 + **落点位移**（SPEC §5.2/§5.2.1·本车道最硬的一条）。两件事：
 *
 *  ① **回写存活单位数**，不是清空——你没打完就退了，剩下几团还在那儿堵着（`hitsToKill` 意义下「活着」
 *     ＝ `hp > 0`；一个菌团＝一个可战斗单位·SPEC §2 ⇒ 存活单位数 ≡ 剩余菌团数，不需要换算）。
 *  ② **把玩家挪进 `fleeLandingNode` 选的已清理邻居**（来时节点 → 离入口更近 → 随机·SPEC §5.2.1）。
 *     候选集只含**已清理**的邻居 ⇒ 逃跑**永远不能**把玩家带进未清理的节点（SPEC §5.2 点名的硬约束：
 *     防「一路逃到最深处拿完回报再逃回来」）。候选为空在这里已不可能——`acephalumFleeBlockedReason`
 *     早在行动可用性上就把「逃跑」置灰了；真撞上（脚本直呼 applyFlee）则原地不动，绝不越界落点。
 *
 * —— **这不推进再生时钟**（作者复核项）——
 * 三条理由，任一独立成立：(a) SPEC §4 把时钟单位定成**移动回合**，而移动回合是「主动推进」那个动词
 * ——它要过推进门（§5.1）、付过渡回合的氧、可能触发到站战斗；逃跑一样都不是。(b) SPEC §4 同段明写
 * 「战斗回合不推进再生时钟」，而逃跑是**战斗内的一个行动**（`applyFlee` 走 `applyPlayerAction`）——
 * 让它推进时钟等于给「战斗回合不推进」开一个后门。(c) SPEC §5.2 把逃跑定性为**纯撤退动词、不是位移
 * 手段**：若它推进时钟，玩家每次退一步都在替霉长一分，撤退会同时失败与受罚，§5.4「不会锁死」的保证
 * 也随之变脆。⇒ 逃跑是位移，但**不是一步**。
 *
 * `rng` 可注入（同 `advanceQueenRelocation(run, rng = Math.random)` 房规）：只在「离入口同样近」并列时
 * 才被消费 ⇒ 绝大多数局面零 RNG 消耗。
 */
export function applyAcephalumFlee(state: GameState, rng: () => number = Math.random): GameState {
  if (state.phase.kind !== 'combat') return state;
  const nodeId = acephalumEncounterNodeId(state.phase.combat.encounterId);
  if (!nodeId) return state;
  const ctx = acephalumContext(state);
  if (!ctx) return state;
  const { run, pmap, field } = ctx;

  // ① 存活单位数回写（先写、后选落点：落点候选要看的是**回写后**的世界）。
  writeCount(ctx, nodeId, state.phase.combat.enemies.filter((e) => e.hp > 0).length);

  // ② 落点（`prevNodeId` ＝ 你进这一格时的来处·可能已经长回来了 ⇒ 自动落到「离入口更近」那条）。
  const landing = fleeLandingNode(pmap.map, pmap.infestation ?? field.infestation, nodeId, run.prevNodeId, field.clean, field.opts, rng);
  const node = landing ? run.map?.nodes[landing] : undefined;
  if (!landing || !node) return state; // 被堵住：原地不动（可用性门本该已拦下·绝不落进未清理节点）

  return {
    ...state,
    run: {
      ...run,
      currentNodeId: landing,
      // 你是从刚才那一格退过来的 —— 「来时节点」照字面维护（它未清理 ⇒ 下次逃跑自然落不到它头上）。
      prevNodeId: nodeId,
      currentDepth: node.depth,
      visitedNodeIds: [...run.visitedNodeIds, landing],
    },
  };
}

/**
 * 「逃跑」这个行动现在**不可用**的理由（null ＝ 可用）。SPEC §5.2：一个已清理的相邻节点都没有 →
 * 显示**被堵住·无法逃跑**（不是报错、不是静默失败——按钮在，灰着，写着原因）。
 *
 * 这**不是锁死**（SPEC §5.4）：菌团不攻击，打完当前这场永远可行，打完就能移动。
 *
 * ⚠ 传 `() => 0` 而不是默认 rng：这个函数被 `checkActionAvailability` 调用，而后者在 UI 每次重绘时
 * 都会跑一遍（`listAvailableActions`）。这里只问「有没有候选」，不问「是哪一个」，所以必须**零 RNG 消耗**
 * ——否则渲染会污染战斗随机序列，scenario baseline 当场变得不可复现。
 */
export function acephalumFleeBlockedReason(state: GameState): string | null {
  if (state.phase.kind !== 'combat') return null;
  const nodeId = acephalumEncounterNodeId(state.phase.combat.encounterId);
  if (!nodeId) return null;
  const ctx = acephalumContext(state);
  if (!ctx) return null;
  const landing = fleeLandingNode(
    ctx.pmap.map,
    ctx.field.infestation,
    nodeId,
    ctx.run.prevNodeId,
    ctx.field.clean,
    ctx.field.opts,
    () => 0,
  );
  return landing ? null : '被堵住 · 无法逃跑';
}

// ============================================================
// ⑤ 节点上的三个动词：钉住 / 采矿 / 调查入口那台装置（SPEC §6/§7/§12.1·车道⑤·改设计 B）
// ============================================================

/**
 * 脚下这一格现在能做什么（**引擎单点谓词**·`NodeSelectView` 只读它、`dive-actions` 的两个 action
 * 用同一个它兜底 ⇒ 界面上灰着的按钮与引擎真正拒绝的条件**永远是同一条**·守 engine↛ui quirk #95）。
 * 非菌势 run ⇒ `null`（调用方什么都不渲染）⇒ 旧界面逐字节不变。
 */
export interface AcephalumNodeActions {
  /**
   * 脚下这一格已装抑菌装置（＝永久干净·棘轮）。装了就不再显示「安装」，只显示钉住的标记。
   * **入口恒为 true**（洞口那台科技派留下的装置·改设计 B）。
   */
  sealedHere: boolean;
  /** 全图已装装置的节点 id（节点选择面给相邻的那些一个稳定标记：一台装置＝一扇永远开着的门·SPEC §7）。 */
  sealedNodeIds: string[];
  /** 背包里还剩几台装置（0 ⇒ 「安装」不可用·理由见 `installBlockedReason`）。 */
  inhibitorsCarried: number;
  /** 安装不可用的**可读理由**（null ＝ 装得了）。已 sealed 时也给理由，但 UI 该走 `sealedHere` 分支。 */
  installBlockedReason: string | null;
  /**
   * 银矿点（SPEC §12.1·改设计 B 从入口挪到**入口的相邻节点**）——**仅当脚下就是银矿节点且还没采空**时
   * 非 null；采空后这一栏永远消失（那点银真的没了·此后它只是一个普通节点，会长菌、也能被钉死）。
   */
  nodule: {
    /** 剩余存量（矿块·1 块＝ 1 台装置的份）。 */
    remaining: number;
    /** 这一凿能拿走几块（最后一凿可能不足额·按剩余给）。 */
    nextYield: number;
    /** 采集不可用的可读理由（null ＝ 凿得动）。 */
    blockedReason: string | null;
  } | null;
  /**
   * **入口那台还在运转的抑菌装置**（改设计 B·解锁链第一段）：仅当**脚下就是入口**且**还没拿过图纸**时为 true。
   * 调查一次 → 拿到 `item.acephalum_blueprint` → 回港找 Otto 谈 → 组装台上才出现「抑菌装置」。
   * ⇒ **第一潜必然是纯侦察**（那时一台装置都造不出来），这是作者要的。
   * 「拿过了」的判据是**双源**：`profile.flags`（回港并包时由 `acquireIntoProfile` 置）**或**本潜背包里
   * 已经有那张图——否则同一潜里能反复调查、反复发图（flag 要等回港才置）。
   */
  deviceInspectable: boolean;
  /**
   * **移动时钟的读数**（SPEC §4·2026-08-03 加）——`null` ＝这一潜里洞不会再长（`cleared`：这张图已通关，
   * 跨潜次不回满、潜内也不结算 ⇒ 显示一个永不到期的倒计时是骗人）。
   *
   * 为什么挂在这个 bundle 上而不是让 UI 自己算：`run.acephalumSteps` 此前在 `src/ui/` 里**零匹配**——
   * 时钟是玩家算账的另一半（另一半是「读数即剩余成本」的菌团数），却只有 playthrough 脚本读得到，
   * 玩家只能自己数步。挂在这里 ⇒ ① 周期算术留在 engine（`stepsUntilRegrow`·`REGROW_EVERY_STEPS`
   * 单一来源·UI 不抄字面量 3·守 quirk #95）；② 非菌势 run 上整个 bundle 恒 `null` ⇒ 旧界面逐字节不变，
   * 不需要在 UI 侧另加一条 zone 判断。
   */
  regrowClock: {
    /** 再走几步触发下一记再生（`1..everySteps`·恒 ≥1）。 */
    stepsUntilRegrow: number;
    /** 周期长度（＝`REGROW_EVERY_STEPS`·给 UI 写「每 N 步」用·别在 UI 抄字面量）。 */
    everySteps: number;
  } | null;
}

/**
 * SPEC §6/§12.1 的三个动词的**可用性判定**（纯读·零副作用·零 RNG——它会被 UI 每帧调用）。
 *
 * 安装的四条门（顺序即报错优先级，全部给可读理由而不是静默禁用）：
 *   ① 已经装过了 —— 幂等，不许在同一格堆两台（`sealNode` 本身也幂等，这里先把话说清楚）。
 *      **入口恒走这一条**：洞口那台是白送的，不许玩家再往上叠一台；
 *   ② **这一格还没清干净** —— SPEC §6「清空一个节点后，可在该节点安装」：装置要凿进岩壁，得先没有东西挡着；
 *   ③ **这一格的银还没采完** —— 银矿节点在采空之前**恒干净**（`readAcephalumField` 的派生干净·SPEC §12.1），
 *      在这儿花掉一台是纯浪费。采空之后这条门自动消失，那一格就能被真正钉死（§12.1 的反馈回路得付得起）；
 *   ④ 包里没有装置。
 */
export function acephalumNodeActions(state: GameState): AcephalumNodeActions | null {
  const ctx = acephalumContext(state);
  if (!ctx) return null;
  const { run, pmap, field, cleared } = ctx;
  const nodeId = run.currentNodeId;
  if (!nodeId) return null;

  const sealedHere = field.sealed.includes(nodeId);
  const carried = countInInventory(run.inventory, ACEPHALUM_INHIBITOR_ITEM_ID);
  const isEntry = nodeId === field.entryNodeId;
  const isSilver = field.silverNodeId != null && nodeId === field.silverNodeId;
  const remaining = silverNoduleRemaining(pmap);

  let installBlockedReason: string | null = null;
  if (sealedHere) {
    installBlockedReason = isEntry ? '洞口这台还在运转——这一格不必你再来一次。' : '这一格已经钉住了。';
  } else if (!isNodeClear(field.infestation, nodeId)) {
    installBlockedReason = '这一格还没清干净——装置凿不进去。';
  } else if (isSilver && remaining > 0) {
    installBlockedReason = '这一格的矿还没采完，它本来就不长东西——装置装在这儿是白费一台。';
  } else if (carried <= 0) {
    installBlockedReason = '包里没有抑菌装置了。';
  }

  // 采矿：`mine` 能力门走既有 `hasCapability` 双源扫描（装备槽 + 背包·events.ts::evalCondition 单点）
  // ⇒ 「拿什么工具算能开岩」是数据说了算（岩凿 grantsCapability:['mine']），这里不硬编码任何道具 id。
  const canMine = evalCondition(state, { kind: 'hasCapability', capability: 'mine' });
  const nodule =
    isSilver && remaining > 0
      ? {
          remaining,
          nextYield: Math.min(SILVER_NODULE_PER_HARVEST, remaining),
          blockedReason: canMine ? null : '凿不动——徒手撬不下这种东西，得带能开岩的家伙。',
        }
      : null;

  // 入口那台装置：拿过图纸就不再显示（双源判据·见 `deviceInspectable` 档头）。
  const hasBlueprint =
    state.profile.flags.has(ACEPHALUM_BLUEPRINT_FLAG) ||
    countInInventory(run.inventory, ACEPHALUM_BLUEPRINT_ITEM_ID) > 0;

  return {
    sealedHere,
    sealedNodeIds: field.sealed,
    inhibitorsCarried: carried,
    installBlockedReason,
    nodule,
    deviceInspectable: isEntry && !hasBlueprint,
    // 通关之后洞里不再长菌（`acephalumTransitPatch` 的 `!cleared`）⇒ 时钟不再有后果，不显示。
    regrowClock: cleared
      ? null
      : { stepsUntilRegrow: stepsUntilRegrow(run.acephalumSteps ?? 0), everySteps: REGROW_EVERY_STEPS },
  };
}
