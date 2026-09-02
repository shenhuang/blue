// 垂帘 / the Veil boss —— **一局接缝 + 真实落点 + 完整通关**门
// （SPEC docs/spec/深海回响_垂帘boss_SPEC.md §4/§6/§8/§8.2/§12.4/§13.2·车道④⑤ 的收口门）
//
// 同族已有三条门，各自钉一层，**本门刻意不重复它们**：
//   `playthrough-veil-field`   —— 场态**纯函数**（f(hops) 第一律 / 阶梯 / 落点决策 / 清空集）；
//   `playthrough-veil-mapgen`  —— 200-seed **拓扑**（帘首唯一 · ≥3 跳 · 双向 · 上浮封口 · 水平帘幕）；
//   `playthrough-veil-combat`  —— **战斗内**复活队列（§4.1 顺序 / §5 阶梯 / §7「平推不收敛」）。
// 那三条全绿也**不保证这只 boss 在一局真游戏里存在**：zones.json 少一个字段、chart_pois.json 把
// `seaEntry` 写成 `caveEntry`、`dive-move` 忘了挂到站钩子——三条门一个都不会红，而玩家进去只会得到
// 一片空水。**本门是唯一一条跑真实数据 + 真引擎入口的**：`zone.veil_curtain` + `poi.anchor.veil` +
// `src/data/enemies/veil.json`，一趟程序化通关，从海图门一直打到帘首倒下。
//
// 覆盖（SPEC §13.2 点名的那条完整路径 + 五处接缝 + 零回归）：
//   §A 零回归短路 —— **最贵的一条**：`veil-run.ts` 的**每个导出**在非垂帘 run 上恒 null / 恒原样返回
//      （含**战斗中**那三个：`applyVeilVictory` / `applyVeilFlee` / `veilFleeBlockedReason` 只在
//      `phase==='combat'` 才走到真逻辑，拿一个 rest 态去测等于什么都没测）。用一局**真** run 验。
//   §B 落点与可达性（作者 2026-07-26 拍「正常游玩可达」）—— 两处 depthRange 一致 · 入口深度落 tier 1
//      （走 `depthTiers.ts` 派生判定：只建浮标＝dim / 推到 Lv.1＝lit）· **没有 requiresFlags** ·
//      owner ＝中层浮标且 POI 落在中层区圈内 · **绑 seaEntry 不是 caveEntry**（quirk #279 的静默失败守卫）。
//   §C 一局接缝五处 —— 推进门（被挡不收费）· 到站开战 + `CombatState.veil` 已补 · §3.1 复活的代价与
//      抑制 · §6 终局崩解 · 上浮门（含「挡下上浮 ≠ 免费脱战」那条纵深防御）。
//   §D 清空棘轮 + §4.4「回满」—— 胜＝进 cleared 且只增；**逃＝不进 cleared、再进来满编、代数从 0 起**
//      （这条钉的是核心动词：不许把「一个窗口内同时杀死」拆成分期付款＝蚕食刷）；逃跑落点恒在身后 /
//      退无可退时是灰按钮而不是报错。
//   §E 完整通关（§13.2）—— `mapShape:'veil'` 的**真图**，从入口沿最短路清到帘首那一格，放血过 50% 闩锁、
//      杀掉帘首、拿到胜利；沿途断言外圈（≥3 跳）**一次都没有复活**。§C 的代价/闩锁/崩解三条在这一段里用
//      **真结算**跑出来（不是查字段）——要走到那一格才有帘首。
//
// —— 房规 ——
// 别抄字面量：跳数阈值取 `VEIL_MIN_HELM_HOPS_FROM_ENTRANCE`、复活档取 `reviveDelayForHops`、
// 收费次数取 `VEIL_CHARGED_REVIVALS`、单位 id 取 `VEIL_UNIT_IDS`/`VEIL_FUNCTIONAL_IDS`、深度从 zones.json /
// chart_pois.json / depth_tiers.json 读——否则改设计门不会红。
//
// 确定性（quirk #129）：全程锁一条 LCG（图本身另由 seedKey='sea.veil' 派生 ⇒ 与 Math.random 无关）。
// 调试：`PT_SEED=<n> npx tsx scripts/playthrough-veil-run.ts`。
//
// 跑法： npx tsx scripts/playthrough-veil-run.ts

import type { ChartPoi, CombatState, DiveMap, GameState, Lighthouse, PlayerProfile } from '../src/types';
import { makeLcg } from '../src/engine/rng';
import { createInitialGameState, createNewRun } from '../src/engine/state';
import { getZone, zoneAllowsBacktrack, zoneIsOpenWater } from '../src/engine/zones';
import { seabedNodeIds, isFlooredOpenWaterTag } from '../src/engine/seabed';
import { startDive, startDiveFromPoi, getPersistentTarget } from '../src/engine/dive-start';
import { moveToNode } from '../src/engine/dive-move';
import {
  applyPlayerAction,
  checkActionAvailability,
  getEnemyDef,
  listActions,
  listAllEnemyDefs,
  listAvailableActions,
  startCombat,
} from '../src/engine/combat';
import { executeAscent, isAscentBlocked, isCombatAscentBlocked } from '../src/engine/ascent';
import { weaponDamageForSlot } from '../src/engine/equipment';
import { hopField } from '../src/engine/graph';
import {
  generateChart,
  isPoiDepartable,
  listChartAnchors,
  poiDepthGateState,
  poiEntryDepth,
  poiRevealState,
} from '../src/engine/chart';
import { ownerAnchorPos } from '../src/engine/lighthouses';
import { regionRadius } from '../src/engine/regions';
import { depthCapsFor, depthTierForDepth, depthUpgradeId } from '../src/engine/depthTiers';
import { veilFormOf } from '../src/engine/combat-veil';
import { hasSlainEnemy } from '../src/engine/enemyLibrary';
import {
  VEIL_ENCOUNTER_PREFIX,
  VEIL_ENTRANCE_NODE_ID,
  VEIL_FUNCTIONAL_IDS,
  VEIL_HELM_NODE_ID,
  VEIL_CHARGED_REVIVALS,
  VEIL_REVIVE_HELM_COST,
  VEIL_PHASE_TWO_HP_RATIO,
  VEIL_FORMATION_SET,
  VEIL_FORMATIONS,
  VEIL_MIN_HELM_HOPS_FROM_ENTRANCE,
  VEIL_UNIT_IDS,
  buildVeilEncounter,
  reviveDelayForHops,
  veilHelmNodeId,
  veilHopsToHelm,
} from '../src/engine/veil';
import {
  applyVeilFlee,
  applyVeilVictory,
  veilArrivalEncounter,
  veilContext,
  veilFleeBlockedReason,
  veilMoveBlockReason,
} from '../src/engine/veil-run';
import { veilArrivalCombat } from '../src/engine/veil-arrival'; // 2026-09-02 从 veil-run 抬出（拆 import 环）
import { makeHarness, type PtAssert } from './lib/pt';

const pt = makeHarness('垂帘 boss 一局接缝 + 落点 + 完整通关（垂帘boss SPEC §4/§6/§8/§13.2）');
const { L } = pt;
const assert: PtAssert = pt.assert;

// 焊死 flake（quirk #129）：伤害 `randRange` 与脱战骰都走未播种 Math.random ⇒ 全程锁一条 LCG。
// 地图与本 seed 无关（`seedKey='sea.veil'` 自带确定性派生）——换 seed 只换「这一刀砍掉几点」。
const RUN_SEED = Number(process.env.PT_SEED) || 20260726;
Math.random = makeLcg(RUN_SEED);

// ============================================================
// 夹具（**全部读真实数据**·本门刻意不自建 zone/POI——它守的正是「真实落点存在且接得上」）
// ============================================================

const ZONE_ID = 'zone.veil_curtain';
const POI_ID = 'poi.anchor.veil';
const OWNER_LH_ID = 'lighthouse.ch1_midwater_outpost';
const REGION_ID = 'midwater';
const KNIFE = 'action.knife_slash';
/** 空转一个战斗回合用（不造成伤害 ⇒ 用来把复活倒计时「等」过去·SPEC §3 的时钟挂在战斗回合上）。 */
const BREATHE = 'action.breathe';

const ZONE = getZone(ZONE_ID);
assert(ZONE != null, `0: zones.json 里应有 ${ZONE_ID}（落点车道⑤ 的产出）`);
const POI = listChartAnchors().find((p) => p.id === POI_ID) as ChartPoi | undefined;
assert(POI != null, `0: chart_pois.json 里应有 anchor ${POI_ID}`);
const ANCHOR = POI as ChartPoi;

/**
 * 建成中层浮标（`level` ＝已建的低频声呐级数·0＝只建了浮标出厂档 / 1＝推到 Lv.1）。
 * 坐标从 `ownerAnchorPos` 取而不是抄——POI 的 mapX/mapY 是**相对 owner 的偏移**，抄一份基准坐标进来
 * 就等于给「POI 落在哪」开了第二个真相源（§B 的圈内断言正是要验那个和）。
 * 前哨的**建造链**由 `playthrough-outpost` 覆盖，这里只关心「建成之后」。
 */
function withMidwaterOutpost<T extends { profile: PlayerProfile }>(s: T, level: number): T {
  const pos = ownerAnchorPos(OWNER_LH_ID);
  assert(pos != null, '0: 中层浮标应在灯塔声明表里（ownerAnchorPos 取得到坐标）');
  const built = new Set<string>();
  for (let lv = 1; lv <= level; lv++) built.add(depthUpgradeId(OWNER_LH_ID, lv));
  const lh: Lighthouse = {
    id: OWNER_LH_ID,
    name: '中层浮标',
    mapX: pos!.mapX,
    mapY: pos!.mapY,
    level: 1,
    builtUpgrades: built,
  };
  return { ...s, profile: { ...s.profile, lighthouses: [...s.profile.lighthouses, lh] } };
}

/** 一趟新的真实下潜（同一张图：持久 seaEntry 的 seedKey ＝ sea id ⇒ 每次重开都逐字节同图·#98）。 */
function freshDive(): GameState {
  return startDiveFromPoi(withMidwaterOutpost(createInitialGameState(), 1), ANCHOR);
}

/**
 * 每个行动前把体/氧/血灌满（**并抬高上限**）。本门测的是**接线与流程**，不是资源账：帘首带
 * `environmentalPressure` 逐回合抽氧、捕食体是真会打你的（SPEC §11「垂帘会真打」·与菌势的分工），
 * 照真实氧瓶跑，门会淹死在「窒息 / 重伤不治」上，一条通行不变量都测不到。
 * 数值平衡属 SPEC §14.2 与试玩侧（[[defer-number-tuning]]），不在这条门的射程内。
 */
function topUp(s: GameState): GameState {
  const run = s.run;
  assert(run != null, 'topUp：run 不该在本门中途消失（死亡 / 结算 ⇒ 上一步的断言写错了）');
  const BIG = 99999;
  return {
    ...s,
    run: {
      ...run!,
      hpMax: BIG,
      oxygenMax: BIG,
      staminaMax: BIG,
      power: 99,
      stats: { ...run!.stats, hp: BIG, stamina: BIG, oxygen: BIG, nitrogen: 0 },
    },
  };
}

function combatOf(s: GameState): CombatState {
  assert(s.phase.kind === 'combat', 'combatOf：期望处在战斗中');
  return s.phase.combat;
}
const aliveOf = (s: GameState) => combatOf(s).enemies.filter((e) => e.hp > 0);
const clearedOf = (s: GameState): readonly string[] => s.run?.veilCleared ?? [];

/**
 * 「这一刀最多砍掉几点」＝(刀的伤害上界 + 该槽武器加成) − 目标防御。**从引擎派生、不抄 actions.json**。
 * 用途＝SPEC §7 的「削而不杀」：只要目标 HP 还高于这个数，这一刀**绝不可能**误杀 ⇒ 可以放心削。
 */
function maxHitOn(s: GameState, defId: string): number {
  const act = listActions().find((a) => a.id === KNIFE);
  assert(act != null && act.effect.kind === 'attack', `maxHitOn：${KNIFE} 应是一个攻击行动`);
  const raw = act!.effect.kind === 'attack' ? act!.effect.damage[1] : 0;
  const bonus = weaponDamageForSlot(s.run!.equipment, 'tool');
  const def = getEnemyDef(defId);
  assert(def != null, `maxHitOn：敌人 def ${defId} 不在册（veil.json 没加载？）`);
  return Math.max(1, raw + bonus - def!.defense);
}

/** 砍一刀（可指定目标）。 */
function hit(s: GameState, targetId?: string): GameState {
  return applyPlayerAction(topUp(s), KNIFE, targetId).state;
}
/** 空转一个回合（不造成伤害·用来把复活倒计时等过去）。 */
function idle(s: GameState): GameState {
  return applyPlayerAction(topUp(s), BREATHE).state;
}

/** 掷到脱战成功为止（`action.flee` 是概率骰·失败只是白付一次氧 ⇒ 循环安全）。 */
function fleeUntilOut(s: GameState): GameState {
  let cur = s;
  for (let i = 0; i < 80 && cur.phase.kind === 'combat'; i++) {
    cur = applyPlayerAction(topUp(cur), 'action.flee').state;
  }
  assert(cur.phase.kind !== 'combat', '脱战：80 次掷骰内应已成功');
  return cur;
}

/**
 * 打完当前这一格（SPEC §7 的**正解打法**：先把每一只削进「一刀砍得死」的区间、忍着不杀，
 * 再一回合一杀地收割）。返回顺带统计的「复活落地次数」——外圈那一档要靠它做非空对照。
 *
 * ⚠ 它**不是**一个平衡断言：收割不一定每次都恰好落在窗口里（伤害是随机的，削到区间内的那一刀
 * 偶尔会顺手砍死），漏掉的那次会被复活罚一轮。这不影响门的意义——SPEC §5 的形态链
 * 保证这一格**必然**收敛（打到后半场场上全是芽体与幼体），门只断言「它确实收敛了」+「外圈一次都没复活」。
 */
function clearNode(s0: GameState, tag: string): { state: GameState; actions: number; revived: number } {
  let cur = s0;
  let actions = 0;
  let revived = 0;
  const hops = combatOf(cur).veil?.hops ?? Infinity;
  const outer = reviveDelayForHops(hops) == null; // ≥3 跳＝普通遭遇区（SPEC §3「安全集结区」）
  /**
   * **v1：复活次数不再有上界**（幼体尾无限·SPEC §5 删掉了「两次复活封顶」）——原来那条
   * `revived <= 位次数 × VEIL_MAX_REVIVALS` 的硬断言随之作废。收敛现在来自别处（SPEC §5/§6.2）：
   * 形态逐代退化 ⇒ 后半场场上全是芽体与幼体 ⇒ 收割窗口自己变宽。门因此改守**两条仍可证伪的**：
   *   ① 这一格必须在 900 次行动内清空（下方的收敛断言·不变）；
   *   ② **收费**仍有上界（`C ＝ 位次数 × VEIL_CHARGED_REVIVALS × VEIL_REVIVE_HELM_COST`·SPEC §14.2.1）。
   *      ⚠ 这条**在这里测不了**——本函数一路也在打帘首，两笔血混在一起分不开。它由
   *      `playthrough-veil-combat.ts §E5`（隔离环境·玩家一下都不碰中枢）钉死。
   */
  for (let guard = 0; guard < 900 && cur.phase.kind === 'combat'; guard++) {
    const before = combatOf(cur).enemies.length;
    const alive = aliveOf(cur);
    if (alive.length === 0) {
      cur = hit(cur); // 场上已空 ⇒ 这一击直接收战（applyPlayerAction 前置全灭结算）
      actions++;
      continue;
    }
    // 削而不杀：还高于「一刀上限」的先削（这一刀绝不会误杀）；都进区间了就一回合一杀地收割。
    const heavy = alive.find((e) => e.hp > maxHitOn(cur, e.defId));
    const target = heavy ?? alive.reduce((a, b) => (a.hp <= b.hp ? a : b));
    cur = hit(cur, target.instanceId);
    actions++;
    if (cur.phase.kind !== 'combat') break;
    const grew = combatOf(cur).enemies.length - before;
    revived += Math.max(0, grew);
    // §G 行为侧：垂帘的任何单位都不许**自己走掉**（详见文件末 §G 的档头）。这一格在这趟里被打到
    // 见底、每个功能体都长时间挂在 ≤30% HP 上——撤退分支一旦对它们打开（50%/回合），这里当场非空。
    assert(
      (combatOf(cur).fledInstanceIds ?? []).length === 0,
      `${tag}：G ★ 垂帘不许有单位自行离场（fledInstanceIds 非空）——逃走＝hp 0 且算「不在场」，` +
        '这一格会被「走光」而不是被收割 ⇒ 静默判 cleared。谁给垂帘的 def 标了 `retreatsAtLowHp`？',
    );
    if (outer) {
      assert(
        grew === 0 && combatOf(cur).veil!.revivals.length === 0,
        `${tag}：外圈（${hops} 跳 ≥ ${VEIL_MIN_HELM_HOPS_FROM_ENTRANCE}）不该有任何复活 / 入队——` +
          'SPEC §3「≥3 不复活」是玩家唯一的安全集结区，没有它 §7 的「先削后一次收割」组织不起来',
      );
    }
  }
  assert(
    cur.phase.kind !== 'combat',
    `${tag}：这一格应在 900 次行动内清空——SPEC §5 的形态链保证战斗自己收敛（打到后半场场上全是芽体与幼体，` +
      '收割窗口自己变宽）；打不完 ⇒ 退化阶梯或 §4.1 的顺序坏了',
  );
  return { state: cur, actions, revived };
}

// ============================================================
// §A 零回归短路：非垂帘 run 上，veil-run.ts 的每个导出恒 null / 恒原样返回
// ============================================================
//
// 为什么有这一节：`veil-run.ts` 的五处挂点全都焊在**通行层的主干**上（`moveToNode` / `dive-start` /
// `ascent.ts` / `finalizeVictory` / `combat-flee.ts`）。短路一旦松掉，坏的不是垂帘，是**整个游戏**的
// 移动 / 脱战 / 上浮语义。所以这条得用一局**真** run 验，而且必须把三个「只在战斗里才走到真逻辑」的
// 导出放进**真战斗**里测——拿一个 rest 态去调它们，三条 early-return 全在 `phase!=='combat'` 那一行
// 命中，等于什么都没测。
{
  let ctl: GameState = createInitialGameState();
  ctl = { ...ctl, run: createNewRun({ zoneId: 'zone.vertical_test' }) };
  ctl = startDive(ctl, 'zone.vertical_test');
  assert(ctl.run?.map != null, 'A: 前置——对照 run 应成功起潜');
  const ctlMap = ctl.run!.map!;
  const here = ctl.run!.currentNodeId!;
  const nextId = ctlMap.nodes[here].connectsTo[0];

  assert(veilContext(ctl) === null, 'A1: 非垂帘 run 的 veilContext 恒 null（唯一短路判据）');
  assert(veilMoveBlockReason(ctl) === null, 'A1: 非垂帘 run 的推进门恒 null');
  assert(
    veilArrivalEncounter(ctl, ctlMap.nodes[nextId]) === null,
    'A1: 非垂帘 run 的到站遭遇恒 null（否则别的水域会凭空长出帘幕）',
  );
  assert(veilArrivalCombat(ctl, ctlMap.nodes[nextId]) === null, 'A1: 非垂帘 run 的到站开战恒 null');
  assert(applyVeilVictory(ctl) === ctl, 'A1: 非战斗态调 applyVeilVictory 应返回**同一个引用**');
  assert(applyVeilFlee(ctl) === ctl, 'A1: 非战斗态调 applyVeilFlee 应返回**同一个引用**');
  assert(veilFleeBlockedReason(ctl) === null, 'A1: 非战斗态的逃跑门恒 null');

  const moved = moveToNode(topUp(ctl), nextId);
  assert(moved.run!.currentNodeId === nextId, 'A2: 非垂帘 zone 的移动照常（推进门没漏出去）');
  assert(
    moved.run!.veilCleared === undefined,
    'A2: 非垂帘 run 不该被种上 run.veilCleared（真条件字段·RunState 形状逐字节不变·quirk #106）',
  );

  // 战斗态下的三个导出——这才是真覆盖（上面那三条只命中了 phase 早退）。
  let fight = startCombat(topUp(moved), {
    id: 'combat.veil_zero_regression_probe',
    party: { members: [{ defId: 'enemy.cave_octopus' }] },
  });
  assert(fight.phase.kind === 'combat', 'A3: 前置——对照 zone 里应能开一场普通战斗');
  assert(applyVeilVictory(fight) === fight, 'A3: 普通战斗里 applyVeilVictory 必须返回同一个引用');
  assert(applyVeilFlee(fight) === fight, 'A3: 普通战斗里 applyVeilFlee 必须返回同一个引用（绝不位移玩家）');
  assert(veilFleeBlockedReason(fight) === null, 'A3: 普通战斗里逃跑门恒 null（别的水域的脱战不该被挡）');
  // 更刁的一条：连**遭遇 id 带垂帘前缀**都不该让它们动手——判据是 zone.mapShape，不是 encounterId。
  fight = startCombat(topUp(moved), {
    id: `${VEIL_ENCOUNTER_PREFIX}spoof`,
    party: { members: [{ defId: 'enemy.cave_octopus' }] },
  });
  assert(
    applyVeilVictory(fight) === fight && applyVeilFlee(fight) === fight,
    'A3: 遭遇 id 伪装成垂帘也不该生效——短路判据是 zone.mapShape（`veilContext`），不是遭遇 id',
  );
  L('§A 零回归：八个导出在非垂帘 run 上恒 null / 恒同一引用（含真战斗态 + 伪装遭遇 id）· 不种 veilCleared ✓');
}

// ============================================================
// §B 落点与可达性（作者 2026-07-26 拍「正常游玩可达」）
// ============================================================
//
// 为什么有这一节：这只 boss 是四只里**唯一**要在正常游玩里走到的（前三条 anchor 各挂一个无人置位的
// 发现 flag ＝纯占位）。「可达」不是散文，它由三样东西的**和**决定：owner 灯塔在不在、入口深度落哪一档、
// POI 落不落在 owner 的揭示圈里。任何一样漂了，这只 boss 就静默消失在海图上——没有别的门会红。
{
  const zoneD0 = ZONE!.depthRange[0];
  const poiD0 = ANCHOR.modifier?.depthRange?.[0];
  assert(
    poiD0 !== undefined && poiD0 === zoneD0,
    `B1: poi.anchor.veil 的 modifier.depthRange[0]（${poiD0}）必须等于 zone.veil_curtain 的 depthRange[0]（${zoneD0}）` +
      '——判定读 `modifier.depthRange[0] ?? zone.depthRange[0]`，改一处漏一处就是两套档（SPEC §8 的 ⚠）',
  );
  const entry = poiEntryDepth(ANCHOR);
  assert(entry === zoneD0, `B1: poiEntryDepth 应派生出同一个入口深度（${entry} vs ${zoneD0}）`);

  // 深度档：走 depthTiers.ts 的派生判定（**别自己重算档位**·CLAUDE.md「档位派生不手写」）。
  const caps = depthCapsFor(OWNER_LH_ID);
  assert(caps != null && caps.length > 1, `B2: ${OWNER_LH_ID} 应在 depth_tiers.json 里配了多档 caps`);
  const tier = depthTierForDepth(OWNER_LH_ID, entry!);
  assert(tier !== undefined, `B2: 入口深度 ${entry}m 应落进中层浮标的档位阶梯（超出最深 cap ＝数据缺口）`);
  const tierNum: number = tier as number;
  assert(
    tierNum > 0,
    `B2: 入口深度 ${entry}m 落在出厂档（tier 0·cap ${caps![0]}m）——「建了浮标就能去」⇒ 这只 boss 没有升级门了` +
      '（作者 2026-07-25：中层出厂档就是 50m，入口必须深于它）',
  );
  assert(
    tierNum === 1,
    `B2: 入口深度应落 **tier 1**（作者拍「Lv.1 就要能去」·SPEC §8），实际 tier ${tierNum}`,
  );

  // 派生判定的**行为**面：只建浮标＝dim（看得到去不了）· 推到 Lv.1＝lit。
  const lv0 = withMidwaterOutpost(createInitialGameState(), 0).profile;
  const lv1 = withMidwaterOutpost(createInitialGameState(), 1).profile;
  assert(poiDepthGateState(lv0, ANCHOR) === 'dim', 'B2: 只建中层浮标（未升级低频声呐）⇒ 深度门 dim（诱饵）');
  assert(poiDepthGateState(lv1, ANCHOR) === 'lit', 'B2: 低频声呐 Lv.1 ⇒ 深度门 lit');
  assert(poiRevealState(lv0, ANCHOR) === 'dim', 'B2: 整条揭示链在 Lv.0 上落 dim');
  assert(poiRevealState(lv1, ANCHOR) === 'lit', 'B2: 整条揭示链在 Lv.1 上落 lit');
  assert(isPoiDepartable(lv1, ANCHOR), 'B2: Lv.1 之后应可出海（正常游玩可达）');
  assert(!isPoiDepartable(lv0, ANCHOR), 'B2: Lv.0 时不可出海（那一级低频声呐就是这只 boss 的门）');

  // 没有灯塔 ⇒ 连点都不出现（owner 门）；建了 + Lv.1 ⇒ 出现在海图上。
  assert(
    !generateChart({ profile: createInitialGameState().profile }).pois.some((p) => p.id === POI_ID),
    'B3: 没建中层浮标时 anchor 不该出现在海图上（owner 门·chart.ts::isLit）',
  );
  assert(
    generateChart({ profile: lv1 }).pois.some((p) => p.id === POI_ID),
    'B3: 建成中层浮标 + 低频声呐 Lv.1 ⇒ anchor 应出现在海图上（**这只 boss 正常游玩就能走到**）',
  );

  // **没有 requiresFlags**——这是与另外三条 boss anchor 的关键差别。断言它，是为了防止将来有人
  // 「照着前三条抄」顺手补一道发现 flag 回去：那会把它变成又一个正常游玩不可达的占位点。
  // 门就是 owner 灯塔 + 深度档这两道真实的门（名册 §5「四条别再长回来」第 1 条的同款读法）。
  assert(
    ANCHOR.requiresFlags === undefined,
    'B4: poi.anchor.veil **不该**有 requiresFlags——作者 2026-07-26 拍「正常游玩可达」，' +
      '拦它的只有 owner 灯塔 + 深度档；补一道发现 flag 回去 ⇒ 这只 boss 又变成没人到得了的占位点',
  );
  assert(ANCHOR.story === undefined, 'B4: anchor 不该带 story 块（quirk #258·#300 空主线框架下必红）');

  // owner + 圈内（POI 的 mapX/mapY 是**相对 owner 的偏移**·须落在 owner 区圈内才被揭示）。
  assert(ANCHOR.owner === OWNER_LH_ID, `B5: owner 应是 ${OWNER_LH_ID}（落点表单一真相＝名册 §5）`);
  const base = ownerAnchorPos(OWNER_LH_ID)!;
  const absX = base.mapX + (ANCHOR.mapX ?? 0);
  const absY = base.mapY + (ANCHOR.mapY ?? 0);
  const dist = Math.hypot(absX - base.mapX, absY - base.mapY);
  const radius = regionRadius(OWNER_LH_ID);
  assert(
    dist < radius,
    `B5: POI 绝对坐标 (${absX.toFixed(3)},${absY.toFixed(3)}) 距中层浮标 ${dist.toFixed(3)} ≥ 区圈 radius ${radius}` +
      `（${REGION_ID} 区·chart_regions.json）——圈外的点不会被揭示`,
  );

  // **必须绑 seaEntry、不能是 caveEntry**（quirk #279）——本门最值钱的一条静默失败守卫：
  // caveEntry 走 `generatePersistentCaveMap`，那条**从头到尾不读 `mapShape`** ⇒ `'veil'` 生成器
  // 一次都不会被调用，**而且不报错、地图照出、regress 照绿**（菌势正因此被迫用 sea.acephalum）。
  assert(ANCHOR.caveEntry === undefined, 'B6: anchor 不该用 caveEntry（quirk #279：那条路不读 mapShape）');
  assert(ANCHOR.seaEntry != null, 'B6: anchor 必须绑 seaEntry（唯一会走到 mapShape 分流的持久轨）');
  const target = getPersistentTarget(ANCHOR);
  assert(
    target != null && target.kind === 'openwater',
    `B6: getPersistentTarget 应解析成 openwater 持久轨（实际 ${target?.kind}）`,
  );
  L(
    `§B 落点：入口 ${entry}m ≡ zone.depthRange[0] · tier ${tierNum}（Lv.0 dim / Lv.1 lit·派生自 depth_tiers.json）· ` +
      `无 requiresFlags · owner=${OWNER_LH_ID} 圈内 ${dist.toFixed(3)}<${radius} · seaEntry(openwater) ✓`,
  );
}

// ============================================================
// §0 真实下潜落地（图是不是真从 'veil' 生成器出来的）
// ============================================================
//
// 这一小段是 §B6 的**运行时**对证：门可以断言 `seaEntry` 在册，但只有真跑一趟才知道 mapgen 分流
// 有没有走到 `generateVeilMap`——两个稳定 id 与「帘首 ≥3 跳」是那条分流唯一可观测的指纹。
const S0 = freshDive();
assert(S0.run?.map != null, '0: 从真实 anchor 出海应成功起潜');
const MAP: DiveMap = S0.run!.map!;
const HELM = veilHelmNodeId(MAP);
const ENTRANCE = MAP.startNodeId;
assert(
  ENTRANCE === VEIL_ENTRANCE_NODE_ID && MAP.nodes[VEIL_HELM_NODE_ID] != null,
  `0: 图上应有 mapgen-veil 钉下的两个稳定 id（入口 ${VEIL_ENTRANCE_NODE_ID} / 帘首 ${VEIL_HELM_NODE_ID}）——` +
    '拿不到就说明这张图根本不是 generateVeilMap 出的（quirk #279 的静默失败：图照出、门照绿、boss 不在）',
);
const FROM_ENTRANCE = hopField(MAP, [ENTRANCE]);
const HELM_HOPS = FROM_ENTRANCE[HELM] ?? Infinity;
assert(
  HELM_HOPS >= VEIL_MIN_HELM_HOPS_FROM_ENTRANCE,
  `0: 帘首到入口只有 ${HELM_HOPS} 跳（< ${VEIL_MIN_HELM_HOPS_FROM_ENTRANCE}）——安全集结区不存在（SPEC §8.1 不变量 2）`,
);
const ctx0 = veilContext(S0);
assert(ctx0 != null && ctx0.helmNodeId === HELM, '0: veilContext 应认出这一局是垂帘 run 且指向同一格帘首');
assert(
  S0.phase.kind === 'combat',
  '0: 起手落点脚下挂着活的 ⇒ 应当场开战（dive-start 的纵深防御：起手没有「到站」这件事，' +
    '而推进门要求脚下已清空 ⇒ 少了这一条整片帘幕变砖）',
);
assert(clearedOf(S0).length === 0, '0: 起手一格都没清');
L(
  `§0 真实落地：${Object.keys(MAP.nodes).length} 节点 · 入口 ${ENTRANCE} · 帘首 ${HELM}（${HELM_HOPS} 跳 ≥ ${VEIL_MIN_HELM_HOPS_FROM_ENTRANCE}）· 起手即开战 ✓`,
);

// 最短路（入口 → 帘首）：沿「到帘首跳数」下降的方向逐格走。
const TO_HELM = hopField(MAP, [HELM]);
const PATH: string[] = (() => {
  const out: string[] = [];
  let cur = ENTRANCE;
  for (let guard = 0; guard < 64 && cur !== HELM; guard++) {
    const next = MAP.nodes[cur].connectsTo.reduce((best, v) =>
      (TO_HELM[v] ?? Infinity) < (TO_HELM[best] ?? Infinity) ? v : best,
    );
    assert(next !== cur, '0: 最短路应能一直往帘首推进（图连通·SPEC §8.1 不变量 1）');
    out.push(next);
    cur = next;
  }
  assert(cur === HELM, '0: 应能沿最短路走到帘首');
  return out;
})();

// ============================================================
// §C 一局接缝（`veil-run.ts` 的五处挂点·§C3/§C4 在 §E 的帘首那一格用真结算跑）
// ============================================================

// —— §C2 到站开战 + `CombatState.veil` 已补（SPEC §4.2/§6/§12.2）——
//
// 为什么有这一节：开战与「补场态」是**两件事**，而少了后者的战斗会**静默地一次都不复活**
// （不报错、门也照绿）。所以它们在 `veilArrivalCombat` 里收成一步，本节就是那一步的门：
// 战斗一开，`CombatState.veil` 必须已经在场，跳数对得上，且可复活位次表里**只有三类功能体**。
{
  const c = combatOf(S0);
  assert(
    c.encounterId === `${VEIL_ENCOUNTER_PREFIX}${ENTRANCE}`,
    `C2: 遭遇 id 应把节点 id 编进去（实际 ${c.encounterId}）——胜利/脱战回写据此认「刚才打的是哪一格」，不靠 currentNodeId 反推`,
  );
  assert(c.veil != null, 'C2: 到站开战必须**同时**把 CombatState.veil 补上（否则这一场静默地一次都不复活）');
  assert(
    c.veil!.hops === veilHopsToHelm(MAP, ENTRANCE, HELM),
    `C2: 场态里的跳数应＝该节点到帘首的跳数（实际 ${c.veil!.hops} vs ${veilHopsToHelm(MAP, ENTRANCE, HELM)}）`,
  );
  for (const e of c.enemies) {
    const slotted = c.veil!.slots[e.instanceId] !== undefined;
    const functional = VEIL_FUNCTIONAL_IDS.includes(e.defId);
    assert(
      slotted === functional,
      `C2: 可复活位次表只该收三类功能体（${e.defId} slotted=${slotted}·SPEC §6：帘首死＝终局，它是唯一能被永久杀死的东西）`,
    );
  }
  // 到站遭遇 ≡ 场态层**现构**的那一场（`buildVeilEncounter`）——一局接缝不许自己拼一份组合出来，
  // 否则「编队从 §8.3 组合表按图盖章 / 外圈无泳钟体 / 帘首只在图心那一格」这三条形状就有了第二个真相源。
  assert(
    JSON.stringify(veilArrivalEncounter(S0, MAP.nodes[ENTRANCE])) ===
      JSON.stringify(buildVeilEncounter(MAP.nodes[ENTRANCE], veilHopsToHelm(MAP, ENTRANCE, HELM))),
    'C2: 到站遭遇必须逐字段等于 `veil.ts::buildVeilEncounter` 现构的那一场（组合的单一真相在场态层）',
  );
  L(`  C2 到站开战：encounterId 编了节点 id · veil 场态已补（hops=${c.veil!.hops}）· 位次表只含功能体 · 遭遇 ≡ buildVeilEncounter ✓`);
}

// —— §C5 外缘那一格永远上得去（SPEC §8.2 是**位置**语义·§11「不锁死」）——
//
// 为什么有这一节（2026-07-26 作者拍板后重写）：这一格是玩家进图后**立刻**站的地方，而且此刻
// 「逃跑」是不可用的（§D3：一个已清理邻居都没有 ⇒ 被堵住）。**若上浮也被挡，第一场遭遇就是零出口**
// ——氧不够也必须打完，SPEC §11「任何时候都能沿已清理节点退回外缘上浮」在第一场之前就不成立。
//
// 这条门钉的是那次修正：**别再往 `isCombatAscentBlocked` 上加「脚下没清干净 ⇒ 上不去」**。
// 那是**洞穴**语义（菌势 §9「离洞必须走回入口门户」），而垂帘落在**开阔水**里：
// 外缘那一格头顶就是水面，上不上得去与那一格打没打干净无关。§8.2 说的是「帘幕**内**不能直接上浮」
// ——那一半由 `canFreeAscend:false` + 只有外缘标 `ascent_point` 守（见下方 §C5b），
// 而防「终局零成本 `beginAscent`」的是**帘首住在最里面**（≥3 跳·§8.1）、那些节点一个上浮口都没有。
{
  assert(
    !clearedOf(S0).includes(ENTRANCE),
    'C5 前置：此刻入口那一格还没清干净（否则这一节验的不是「没清也能走」）',
  );
  assert(
    isCombatAscentBlocked(S0) === false,
    'C5 ★ 第一场遭遇必须有出口：外缘那一格头顶是开阔水 —— 别再加一条「脚下没清干净 ⇒ 上不去」的洞穴门（SPEC §8.2/§11）',
  );
  assert(
    isAscentBlocked(S0.run!) === false,
    'C5: 入口是 ascent_point ⇒ 区域封口判据在这里放行（垂帘不该在它之上再叠一层）',
  );
  // 与 `playthrough-acephalum-endgame §7` 互为两面：那条钉「菌势的门不许漏到别的 zone」，
  // 这条钉「垂帘自己也别长出一条同款的门」。任何一方被改松，另一方会先红。
  assert(
    isCombatAscentBlocked(S0) === isAscentBlocked(S0.run!),
    'C5: 垂帘 run 上「弃战上浮」判据必须与区域判据逐字节等价（垂帘没有、也不该有第二条上浮门）',
  );
  L('  C5 ★ 外缘那一格：没清干净也上得去（第一场遭遇有出口·§11 不锁死）· 无第二条上浮门 ✓');
}

// —— §D3 退无可退（SPEC §4.3「被堵住」）——起手这一刻正是天然的那个局面：一格都还没清。
{
  const blocked = veilFleeBlockedReason(S0);
  assert(blocked === '被堵住 · 无法逃跑', `D3: 一个已清理邻居都没有 ⇒ 应给「被堵住 · 无法逃跑」（实际 ${blocked}）`);
  const fleeAction = listAvailableActions(S0).find((a) => a.action.effect.kind === 'flee' && !a.action.requiresItemId);
  assert(fleeAction != null, 'D3: 逃跑仍应**在清单上**（灰着给理由·不是消失）');
  assert(
    fleeAction!.availability.available === false && fleeAction!.availability.reason === blocked,
    'D3: 逃跑应不可用且理由同源（checkActionAvailability 单点·守 engine↛ui quirk #95）',
  );
  assert(
    checkActionAvailability(S0, fleeAction!.action).available === false,
    'D3: checkActionAvailability 与清单口径一致',
  );
  const tried = applyPlayerAction(topUp(S0), 'action.flee').state;
  assert(
    tried.run!.currentNodeId === ENTRANCE && tried.phase.kind === 'combat',
    'D3: 强行调用也不该位移（可用性门在 applyPlayerAction 内复用）',
  );
  L('  D3 退无可退（起手一格都没清）⇒ 灰按钮 + 「被堵住 · 无法逃跑」· 强调用零位移 ✓');
}

// —— 清掉入口那一格（后面几节都要站在一个「身后有退路」的局面上）——
const AFTER_ENTRANCE = clearNode(S0, 'C0 入口').state;
assert(clearedOf(AFTER_ENTRANCE).includes(ENTRANCE), 'C0: 打赢 ⇒ 入口进 run 级清空集（SPEC §4.1）');
assert(AFTER_ENTRANCE.run!.currentNodeId === ENTRANCE, 'C0: 打赢后人留在这一格');
assert(
  veilArrivalEncounter(AFTER_ENTRANCE, MAP.nodes[ENTRANCE]) === null,
  'C0: 已清空的节点不再摆遭遇（SPEC §4.1「清空即永久」——退路不会长回来·与菌势相反）',
);
assert(veilMoveBlockReason(AFTER_ENTRANCE) === null, 'C0: 清空后推进门放行');
assert(isAscentBlocked(AFTER_ENTRANCE.run!) === false, 'C0: 入口是唯一 ascent_point ⇒ 随时上得去（SPEC §11「不锁死」）');

// —— §C5b 帘幕**内**那一格：清干净了也上不去（SPEC §8.2 的位置语义·这是它唯一的一半）——
// 放在这里验是因为要先有一格清空的内部节点。**「已清空」在这里刻意是无关变量**：挡住你的不是
// 那一格干不干净，是**头顶那截干管和泳钟群**——所以用一个已经打空的内部节点来验最狠
// （若哪天有人把上浮门改回「清干净就放行」的洞穴语义，这一条当场红）。
{
  const step1 = PATH[0];
  const at = clearNode(moveToNode(topUp(AFTER_ENTRANCE), step1), 'C5b 第一格').state;
  assert(at.run!.currentNodeId === step1, 'C5b: 前置——应站在一个已清空的内部节点上');
  assert(
    isAscentBlocked(at.run!) === true,
    'C5b: 但帘幕内非入口节点仍上浮不了（`canFreeAscend:false`·你得先横着退出帘幕）',
  );
  const forced = executeAscent(topUp(at), 'normal');
  assert(
    forced.state.run != null && forced.bendsType === 0 && forced.state.phase.kind === 'dive',
    'C5b: 直呼上浮应被放回水里（不是死按钮、也不是上岸）——「失保凿顶」那条零成本后门在本 zone 关着',
  );
  L('  C5b 帘幕内：已清空的内部节点仍上不去（区域封口那一半）· 凿顶失保关着 ✓');
}

// —— §C1 推进门（SPEC §4.2）+ §D1/§D2 棘轮与「回满」——
{
  const B = PATH[0];
  // (a) 脚下没清空 ⇒ 走不动、给理由、**且不收费**（被挡不该扣氧 / 不该 tick 回合）。
  //     造局面＝把已清空集回滚掉这一格（与 acephalum-traverse §1a 的 setCount 同款手法：
  //     用真字段造一个真会发生的局面，不绕过任何读点）。
  const cleared = clearNode(moveToNode(topUp(AFTER_ENTRANCE), B), 'C1 造局面').state;
  const stuck: GameState = {
    ...topUp(cleared),
    run: { ...cleared.run!, veilCleared: clearedOf(cleared).filter((id) => id !== B) },
  };
  const reason = veilMoveBlockReason(stuck);
  assert(reason != null && reason.length > 0, 'C1a: 脚下没清空 ⇒ 推进门给一条可读理由');
  const onward = MAP.nodes[B].connectsTo.find((v) => v !== ENTRANCE) ?? ENTRANCE;
  const blockedTry = moveToNode(stuck, onward);
  assert(blockedTry.run!.currentNodeId === B, 'C1a: 未清空 ⇒ moveToNode 必须原地不动（玩家不能带着活的冲到帘首）');
  assert(
    blockedTry.run!.stats.oxygen === stuck.run!.stats.oxygen && blockedTry.run!.turn === stuck.run!.turn,
    'C1a: 被挡的移动不该扣氧、不该 tick 回合（拒绝发生在过渡之前）',
  );
  assert(
    blockedTry.log[blockedTry.log.length - 1]?.text === reason,
    'C1a: 拒绝应写进日志（不是静默失败）',
  );
  // (b) 清空后 ⇒ **任意**相邻节点都去得（不限方向）。
  assert(veilMoveBlockReason(cleared) === null, 'C1b: 清空后推进门放行');
  for (const nb of MAP.nodes[B].connectsTo) {
    const step = moveToNode(topUp(cleared), nb);
    assert(step.run!.currentNodeId === nb, `C1b: 清空后应能去任意相邻节点（${B}→${nb} 失败）`);
  }
  L(`  C1 推进门：未清空零位移 / 零收费 / 有理由 · 清空后 ${MAP.nodes[B].connectsTo.length} 个邻居全可达 ✓`);

  // —— §D1 清空棘轮：只增，不吐回来 ——
  const clearedIds = clearedOf(cleared);
  assert(clearedIds.includes(ENTRANCE) && clearedIds.includes(B), 'D1: 两格都该在清空集里');
  const deeper = PATH[1];
  const two = clearNode(moveToNode(topUp(cleared), deeper), 'D1 第三格').state;
  for (const id of clearedIds) {
    assert(
      clearedOf(two).includes(id),
      `D1: 清空集是**只增棘轮**——打别处不该把 ${id} 吐回来（SPEC §4.1「清空即永久」·与菌势相反：那只的退路会长回来）`,
    );
  }
  assert(clearedOf(two).length === clearedIds.length + 1, 'D1: 每打赢一格恰好多一格（不重复不遗漏）');
  L(`  D1 棘轮：清空集 ${clearedIds.length} → ${clearedOf(two).length}（只增·打别处不吐回来）✓`);

  // —— §D2 中途逃跑 ⇒ 该节点**不进** cleared、再进来是**满编**、复活代数从 0 起（SPEC §4.4「回满」）——
  //
  // 这条钉的是**核心动词**：若允许「杀两只 → 逃 → 回来接着杀」，玩家就能把「必须在一个窗口内同时
  // 杀死」拆成几次分期付款（＝蚕食刷），SPEC §3 的倒计时当场失去意义。它在实现上是**免费**的
  // （遭遇每次到站现构 + 战斗态随战斗一起消失），所以更要有门守着——免费的东西最容易被人"顺手优化"掉。
  const target = PATH[2] ?? PATH[1];
  let inner = moveToNode(topUp(two), target);
  assert(inner.phase.kind === 'combat', 'D2: 走进未清空节点应自动开战');
  const fullRoster = combatOf(inner).enemies.length;
  const victim = aliveOf(inner)[0];
  // 先真杀掉一只（有战果才谈得上"分期付款"）——一路砍到它倒下为止。
  for (let i = 0; i < 40 && inner.phase.kind === 'combat'; i++) {
    const still = combatOf(inner).enemies.find((e) => e.instanceId === victim.instanceId);
    if (!still || still.hp <= 0) break;
    inner = hit(inner, victim.instanceId);
  }
  assert(inner.phase.kind === 'combat', 'D2: 前置——杀一只不该结束这一场');
  const deadOne = combatOf(inner).enemies.find((e) => e.instanceId === victim.instanceId);
  assert(deadOne != null && deadOne.hp <= 0, 'D2: 前置——应恰好放倒一只');
  const fled = fleeUntilOut(inner);
  assert(
    !clearedOf(fled).includes(target),
    'D2: **没打完就跑 ⇒ 这一格不进清空集**（否则蚕食刷成立：杀两只→逃→回来接着杀）',
  );
  assert(
    fled.run!.currentNodeId !== target && clearedOf(fled).includes(fled.run!.currentNodeId!),
    `D2: 脱战落点必须是一个**已清理**的邻居（实际 ${fled.run!.currentNodeId}·SPEC §4.3「能退的方向永远在身后」）`,
  );
  assert(
    fled.run!.currentDepth === MAP.nodes[fled.run!.currentNodeId!].depth,
    'D2: 落点深度必须跟着换（否则氮 / 上浮全算错）',
  );
  const again = moveToNode(topUp(fled), target);
  assert(again.phase.kind === 'combat', 'D2: 再进来应重新开战');
  const c2 = combatOf(again);
  assert(
    c2.enemies.length === fullRoster,
    `D2: 再进来必须是**满编**（${c2.enemies.length} vs 首次 ${fullRoster}）——SPEC §4.4「回满」`,
  );
  assert(
    c2.enemies.every((e) => e.hp === getEnemyDef(e.defId)!.hp),
    'D2: 满编＝每一只都是满 HP（遭遇现构·不继承上一场的伤口）',
  );
  assert(
    c2.veil!.revivals.length === 0 && Object.keys(c2.veil!.revived).length === 0,
    'D2: **复活代数从 0 起**（战斗态随战斗一起消失 ⇒ 没有第二份代数真相可以跨场累积）',
  );
  L(
    `  D2 回满：逃跑不进 cleared · 落点在身后（${fled.run!.currentNodeId}）· 再进来 ${c2.enemies.length} 只满编、代数归零 ✓`,
  );

  // —— §D4 落点恒在身后（构造「往里全没清、身后清过」）——
  //
  // 上一条里 `prevNodeId` 恰好就是那个已清理的邻居（第一优先级），所以还不算真验到「往里不是合法
  // 选项」。这里把 `prevNodeId` 故意指向一个**没清过的、更靠里**的邻居：落点仍必须落在身后。
  const deepNb = MAP.nodes[target].connectsTo.find((v) => !clearedOf(again).includes(v));
  if (deepNb) {
    const spoof: GameState = {
      ...again,
      run: { ...again.run!, prevNodeId: deepNb },
    };
    const landed = applyVeilFlee(spoof, () => 0);
    const at = landed.run!.currentNodeId!;
    assert(
      at !== deepNb && clearedOf(again).includes(at) && MAP.nodes[target].connectsTo.includes(at),
      `D4: 「来时节点」若是**没清过**的更里面那格，落点必须改落已清理的邻居（实际 ${at}）——` +
        '候选集只含已清理邻居 ⇒ 逃跑**永远不能**把玩家带得更深（SPEC §4.3）',
    );
    assert(
      (FROM_ENTRANCE[at] ?? Infinity) <= (FROM_ENTRANCE[target] ?? Infinity),
      `D4: 落点应不比战场离入口更远（${at} hop ${FROM_ENTRANCE[at]} vs ${target} hop ${FROM_ENTRANCE[target]}）`,
    );
    L(`  D4 落点：来时节点没清过 ⇒ 改落身后的 ${at}（往里逃不是合法选项）✓`);
  } else {
    // 该格的邻居全清过 ⇒ 造不出这个局面。用纯函数层的候选集口径顶上（决策本身由 -field 门守）。
    L('  D4 落点：该战场的邻居已全部清空 ⇒ 本 seed 造不出「往里没清」的局面（决策由 playthrough-veil-field 守）');
  }
}

// ============================================================
// §E 完整通关（SPEC §13.2 点名的那条：进图 → 逐节点清空 → 终局放血过闩锁 → 击杀帘首）
// ============================================================
//
// 为什么有这一节：上面每一条都只钉一处接缝。**只有真走一趟**才知道它们串起来还成不成立——
// 推进门放行了但到站没开战、清空集写对了但最短路上有一格永远打不完、终局崩解算对了但收不成胜利……
// 任何一处断裂都不会让别的门变红，而玩家会卡在水里。这一趟同时是这只 boss 的**可执行说明书**。
{
  let s = freshDive();
  assert(s.phase.kind === 'combat', 'E: 起手落点应当场开战');
  const legs: string[] = [];
  let totalActions = 0;
  let totalRevived = 0;

  // ① 入口那一格（外圈·不复活）。
  {
    const r = clearNode(s, `E 入口(${HELM_HOPS} 跳)`);
    s = r.state;
    totalActions += r.actions;
    totalRevived += r.revived;
    legs.push(`${ENTRANCE}[${TO_HELM[ENTRANCE]}跳/${r.actions}击/${r.revived}复活]`);
  }

  // ② 沿最短路逐格推进（每一格都得先清空才走得动 ⇒ 这条路是被真正"清出来"的）。
  for (const nodeId of PATH) {
    assert(veilMoveBlockReason(s) === null, `E: 走向 ${nodeId} 前脚下应已清空`);
    s = moveToNode(topUp(s), nodeId);
    assert(s.run!.currentNodeId === nodeId, `E: 应走到 ${nodeId}`);
    assert(s.phase.kind === 'combat', `E: 走进未清空的 ${nodeId} 应自动开战`);
    if (nodeId === HELM) break; // 帘首那一格另走终局流程（见下）
    const hops = combatOf(s).veil!.hops;
    assert(hops === TO_HELM[nodeId], `E: ${nodeId} 的场态跳数应＝图上的跳数`);
    const r = clearNode(s, `E ${nodeId}(${hops} 跳)`);
    s = r.state;
    totalActions += r.actions;
    totalRevived += r.revived;
    legs.push(`${nodeId}[${hops}跳/${r.actions}击/${r.revived}复活]`);
  }

  // ③ 终局那一格（SPEC §6·**v1：中枢＝单点**·芽区群整节删除）：帘首 + 内环 3 位置编队。
  assert(s.run!.currentNodeId === HELM && s.phase.kind === 'combat', 'E: 应站在帘首那一格并已开战');
  const c0 = combatOf(s);
  assert(c0.veil!.hops === 0, 'E: 帘首那一格的跳数应是 0（复活最快的那一档）');
  const helmInst = c0.enemies.find((e) => e.defId === VEIL_UNIT_IDS.helm);
  assert(helmInst != null, 'E: 终局那一格应有帘首（全场唯一 role:boss）');
  assert(
    c0.enemies.filter((e) => e.defId === VEIL_UNIT_IDS.helm).length === 1,
    'E: 帘首必须全场唯一（SPEC §8.1 不变量 1）',
  );
  // §8.3：帘首那一格只抽 3 位置的组合——**这不是美术偏好**，是 SPEC §14.2.1 那条判据
  // （`C ＝ 固定代价 × 收费次数 × 位置数 ≈ 0.5H`）能不能守住的前提。位置数一浮动，
  // 「杀器官」与「打中枢」两条通路是否都成立就变成掷骰的结果。
  const helmSlotCount = c0.enemies.length - 1;
  const helmSizes = new Set(VEIL_FORMATION_SET.helm.map((i) => VEIL_FORMATIONS[i].length));
  assert(
    helmSizes.size === 1 && helmSizes.has(helmSlotCount),
    `E ★ 帘首那一格应恒为 ${[...helmSizes].join('/')} 位置编队（实测 ${helmSlotCount}）——SPEC §8.3/§14.2.1`,
  );
  // §C2-helm：帘首**不在**可复活位次表里（它是唯一能被永久杀死的东西）。
  assert(
    c0.veil!.slots[helmInst!.instanceId] === undefined,
    'C2: 帘首不该进复活位次表（SPEC §6：帘首死＝终局）',
  );
  assert(
    c0.enemies.filter((e) => e.instanceId !== helmInst!.instanceId).every((e) => c0.veil!.slots[e.instanceId] !== undefined),
    'C2: 除帘首外，这一格的每一只都该有位次（否则它死了不会复活·§5）',
  );
  L(`  E 终局那一格：帘首 ×1 · 功能体 ×${helmSlotCount}（编队从 §8.3 组合表按图盖章抽出）✓`);

  // —— §C3 复活的代价（SPEC §3.1）：**用真结算跑出来**（不是查字段）——
  //   ㈠ 杀掉护卫体（**全场唯一无保护的器官** ⇒ 这一刀不会被拦截接走）→ 入队，且帘首**当场扣一份固定代价**；
  //   ㈡ 等满 f(hops=0) → 它长回来（新 instance·满 HP·完整体）。
  const d0 = reviveDelayForHops(0);
  assert(d0 != null, 'C3: 帘首那一格必须有有限的复活档（§3）');
  const delay0: number = d0 as number;
  const victim0 = aliveOf(s).find((e) => e.defId === VEIL_UNIT_IDS.guard) ?? aliveOf(s).find((e) => e.defId !== VEIL_UNIT_IDS.helm);
  assert(victim0 != null, 'C3: 终局那一格应有可杀的器官');
  const victimSlot = combatOf(s).veil!.slots[victim0!.instanceId];
  const helmHpBefore = combatOf(s).enemies.find((e) => e.instanceId === helmInst!.instanceId)!.hp;
  for (let i = 0; i < 60 && combatOf(s).enemies.find((e) => e.instanceId === victim0!.instanceId)!.hp > 0; i++) {
    s = hit(s, victim0!.instanceId);
    totalActions += 1;
  }
  const queued = combatOf(s).veil!.revivals.find((r) => r.slotKey === victimSlot);
  assert(
    queued != null && queued.turnsLeft === delay0,
    `C3㈠: 帘首那一格杀掉器官应入队、turnsLeft＝f(hops=0)＝${delay0}（实际 ${queued?.turnsLeft}）`,
  );
  const helmHpAfter = combatOf(s).enemies.find((e) => e.instanceId === helmInst!.instanceId)!.hp;
  assert(
    helmHpBefore - helmHpAfter === VEIL_REVIVE_HELM_COST,
    `C3㈠ ★ 复活计数一开始，帘首就该扣一份固定代价 ${VEIL_REVIVE_HELM_COST}（实测 ${helmHpBefore - helmHpAfter}）——` +
      'SPEC §3.1「它每长回一件，都在花自己」；这也是 §6.2① 那份中途反馈（打器官时看得见中枢在掉血）',
  );
  const knownBefore = new Set(combatOf(s).enemies.map((e) => e.instanceId));
  for (let t = 0; t < delay0 + 1 && combatOf(s).veil!.revivals.some((r) => r.slotKey === victimSlot); t++) {
    s = idle(s);
    totalActions += 1;
  }
  const revivedInst = combatOf(s).enemies.find((e) => !knownBefore.has(e.instanceId));
  assert(revivedInst != null, `C3㈡: 等满 ${delay0} 个战斗回合后，器官应长回来（复活确实在这一格生效）`);
  assert(revivedInst!.defId === victim0!.defId, 'C3㈡: 长回来的应是同一类');
  assert(veilFormOf(combatOf(s), revivedInst!.instanceId) === 'full', 'C3㈡: 第一代复活体是**完整功能体**（芽体是第二代·§5）');
  totalRevived += 1;
  L(`  C3 复活的代价（真结算）：杀一只 → 帘首 −${VEIL_REVIVE_HELM_COST} 且入队 → ${delay0} 回合后完整体长回来 ✓`);

  // —— §C3b 50% 闩锁（SPEC §3.2）：把帘首打过线 ⇒ 复活**永久**停止 ——
  //
  // 这是玩家**唯一读得到的阶段分界**：从那一刻起场上不再有东西站起来（§6.2③）。
  // 门要拿到的是那一刻的三件事：置位 / 清空队列 / 之后再死也不复活。
  const helmMax = combatOf(s).enemies.find((e) => e.instanceId === helmInst!.instanceId)!.hp;
  assert(combatOf(s).veil!.reviveHalted !== true, 'C3b: 前置——此刻还在阶段一（帘首远在 50% 之上）');
  for (let i = 0; i < 400 && combatOf(s).veil!.reviveHalted !== true; i++) {
    const helmNow = combatOf(s).enemies.find((e) => e.instanceId === helmInst!.instanceId)!;
    if (helmNow.hp <= 0) break;
    s = hit(s, helmInst!.instanceId);
    totalActions += 1;
  }
  const cLatch = combatOf(s);
  const helmAtLatch = cLatch.enemies.find((e) => e.instanceId === helmInst!.instanceId)!;
  assert(helmAtLatch.hp > 0, 'C3b: 前置——闩锁应在帘首死之前就触发（否则测的是崩解不是阶段）');
  assert(
    cLatch.veil!.reviveHalted === true,
    `C3b ★ 帘首 ${helmAtLatch.hp} 已低于满血的 ${VEIL_PHASE_TWO_HP_RATIO * 100}% ⇒ 闩锁必须置位（SPEC §3.2）`,
  );
  assert(cLatch.veil!.revivals.length === 0, 'C3b ★ 闩锁当场清空待复活队列——「从那一刻起场上不再有东西站起来」');
  {
    const knownAtLatch = new Set(cLatch.enemies.map((e) => e.instanceId));
    // ⚠ **必须挑护卫体**（2026-07-26 修一条真脆点·别改回 `find(非帘首)`）：护卫体是这一格
    // **唯一不受保护的器官**（SPEC §2.2 的受保护集只有 {捕食体, 泳钟体}）⇒ 这一刀落在它自己身上、
    // **恰好死一只**。挑到捕食体/泳钟体则每一刀都被护卫体舍身接走（车道 4 的 `combat-veil-organs.ts`）
    // ⇒ 护卫体先被打光、连带把这一格清空 ⇒ 下面 §C4 的「崩解前场上还有活器官」这个**非空对照**
    // 当场没了，帘首那一刀触发全灭结算、门报「帘首倒下的那一刀之后这一场应还在」。
    // 而这一格的编队是按图盖章抽的（§8.3·`veilFormationIndexFor` 吃 `id:depth:x`）⇒ 换一次几何
    // 就换一次编队、换一次是否踩雷 ⇒ **它是随机脆点，不是形状问题**（同款失败在 pre-v1 的迷宫图上
    // 也能用 `PT_SEED=7` 复现）。挑护卫体把「必经第一刀是护卫体」这条 SPEC §2.2 的定位写进门。
    const organ =
      aliveOf(s).find((e) => e.defId === VEIL_UNIT_IDS.guard) ??
      aliveOf(s).find((e) => e.instanceId !== helmInst!.instanceId);
    if (organ) {
      for (let i = 0; i < 60 && combatOf(s).enemies.find((e) => e.instanceId === organ.instanceId)!.hp > 0; i++) {
        s = hit(s, organ.instanceId);
        totalActions += 1;
      }
      for (let t = 0; t < delay0 + 2; t++) {
        s = idle(s);
        totalActions += 1;
      }
      assert(
        combatOf(s).veil!.revivals.length === 0 && !combatOf(s).enemies.some((e) => !knownAtLatch.has(e.instanceId)),
        `C3b ★ 闩锁之后再杀器官，${delay0 + 2} 个回合内不许入队、不许长出任何新 instance（复活**永久**停止）`,
      );
    }
  }
  L(`  C3b 闩锁（真结算）：帘首 ${helmMax} → ${helmAtLatch.hp}（<${VEIL_PHASE_TWO_HP_RATIO * 100}%）⇒ 二阶段·复活永久停止 ✓`);

  // —— §C4 终局崩解（SPEC §6·**v1 收缩成「帘首死即崩解」**）——
  //
  // 演出上是「整片帘子在同一秒失去张力」，机制上兑现的是这只 boss 的北极星：**你杀掉的不是个体，
  // 是一只动物的器官**——中枢一断，还挂在干管上的那些不需要你再一个个补刀。
  // ⚠ v1 之前这里还要求「全部芽区也已清空」（芽区群随 SPEC §6.1 删除）——**别把那半个条件长回来**。
  // 门要拿到的是那一刻：**崩解之前场上还有活的器官**（非空对照），崩解之后同回合全部归零。
  assert(
    combatOf(s).enemies.find((e) => e.instanceId === helmInst!.instanceId)!.hp > 0,
    'C4: 前置——帘首还站着',
  );
  // 前置（**显式**·别指望上面那段留下活口）：闩锁之后复活永久停止 ⇒ 这一格的器官只会越打越少，
  // 一旦被清空就**再也长不回来**，本节的非空对照也就永久拿不到了。把这条写成断言而不是让它在
  // 「崩解那一刀之后这一场应还在」上间接爆——那条报错离病根有三层，上一轮就是这么被误读成形状问题的。
  assert(
    aliveOf(s).some((e) => e.instanceId !== helmInst!.instanceId),
    'C4: 前置——场上必须还有活的器官（闩锁后复活已永久停止 ⇒ 上一节别把这一格清空·见 §C3b 那段 ⚠）',
  );
  // 砍到帘首倒下为止。**每一刀之前**记一次「场上还有几只非帘首的活物」——落在最后一刀之前的那次
  // 读数就是崩解的非空对照（伤害是随机的，不能靠「削到一刀砍得死再补一刀」去猜哪一刀是最后一刀）。
  let aliveBeforeCollapse = 0;
  for (let i = 0; i < 120; i++) {
    const helmNow = combatOf(s).enemies.find((e) => e.instanceId === helmInst!.instanceId)!;
    if (helmNow.hp <= 0) break;
    aliveBeforeCollapse = aliveOf(s).filter((e) => e.instanceId !== helmInst!.instanceId).length;
    s = hit(s, helmInst!.instanceId);
    totalActions += 1;
    assert(s.phase.kind === 'combat', 'C4: 帘首倒下的那一刀之后这一场应还在（崩解发生在回合末，不是当场收战）');
  }
  assert(
    combatOf(s).enemies.find((e) => e.instanceId === helmInst!.instanceId)!.hp <= 0,
    'C4: 前置——帘首应在 120 击内被放倒',
  );
  assert(
    aliveBeforeCollapse > 0,
    'C4: 前置（非空对照）——崩解之前场上必须还有**活的**器官，否则这一条测了个寂寞',
  );
  assert(
    aliveOf(s).length === 0,
    `C4 ★ 帘首死 ⇒ 场上其余 ${aliveBeforeCollapse} 只**同回合**一起归零（SPEC §6 的终局崩解·中心主义的恶德＝单点可杀）`,
  );
  assert(
    combatOf(s).veil!.revivals.length === 0,
    'C4: 崩解应同时清空复活队列（那些「本该 1 回合后回来」的再也不回来了）',
  );
  // §G 行为侧·**终局那一格**（最贵的一处·护卫体在这里被反复削进 ≤30% HP 又反复复活）：
  // 整场打完一个自行离场的都不该有。若哪天有人给护卫体开了自撤退，这里的 fledInstanceIds 必然非空。
  assert(
    (combatOf(s).fledInstanceIds ?? []).length === 0,
    'G ★ 终局那一格：整场不该有任何单位自行离场（fledInstanceIds 应为空）——' +
      '逃走的算死 ⇒ 帘首那一格会被「走光」静默判 cleared，而不是被 §7 的那个窗口收割',
  );

  // 收束成胜利（下一次行动即结算·`applyPlayerAction` 的前置全灭结算）。
  s = hit(s);
  totalActions += 1;
  assert(s.phase.kind !== 'combat', 'C4: 崩解之后这一场应收束成胜利');
  assert(
    clearedOf(s).includes(HELM),
    'E: 帘首那一格应进清空集（SPEC §4.1·回写靠 encounterId 里编的 nodeId·不靠 currentNodeId 反推）',
  );
  assert(s.run!.currentNodeId === HELM, 'E: 打赢后人留在帘首那一格');
  assert(veilMoveBlockReason(s) === null, 'E: 清空后推进门放行');
  assert(
    hasSlainEnemy(s.profile.flags, VEIL_UNIT_IDS.helm),
    'E: 击杀帘首应置位首杀 flag（SPEC §10「规则不明牌·首杀后进图鉴」的唯一解锁源）',
  );
  legs.push(`${HELM}[0跳/终局]`);

  // 全图路径上每一格都是被真正清出来的。
  for (const id of [ENTRANCE, ...PATH]) {
    assert(clearedOf(s).includes(id), `E: 最短路上的 ${id} 应在清空集里（这条路是一格一格打出来的）`);
  }
  // 回程：沿已清理节点退回入口 ⇒ 随时上得去（SPEC §11「不锁死」）。
  let back = s;
  for (const id of [...PATH].reverse().slice(1).concat([ENTRANCE])) {
    back = moveToNode(topUp(back), id);
    assert(back.run!.currentNodeId === id, `E: 回程应能沿已清理节点退回（卡在 ${id}）`);
    assert(back.phase.kind !== 'combat', 'E: 已清理的节点不该再开战（清空即永久·退路不会长回来）');
  }
  assert(isAscentBlocked(back.run!) === false, 'E: 退回入口后随时上得去（SPEC §11「不锁死」）');

  L(
    `§E 完整通关：${PATH.length + 1} 格（帘首 ${HELM_HOPS} 跳）· ${totalActions} 次行动 · ${totalRevived} 次复活落地 · ` +
      '终局放血 → 过 50% 闩锁 → 击杀帘首 → 全场崩解 → 胜利 → 沿已清理节点退回入口上浮 ✓',
  );
  L(`  路径：${legs.join(' → ')}`);
  L(
    `  收费次数＝VEIL_CHARGED_REVIVALS=${VEIL_CHARGED_REVIVALS}（此后幼体尾免费）· 固定代价=${VEIL_REVIVE_HELM_COST} · ` +
      `时距档＝f(hops)：0→${reviveDelayForHops(0)} / 1→${reviveDelayForHops(1)} / 2→${reviveDelayForHops(2)} / ${VEIL_MIN_HELM_HOPS_FROM_ENTRANCE}→不复活`,
  );
}

// ============================================================
// §F 渲染轴：帘幕是**开阔水**，不是洞（2026-07-26 作者在 ?editor 里看出来的）
// ============================================================
//
// 为什么有这一节：声呐图长期用 `isOpenWater = !zoneAllowsBacktrack(zoneId)` 决定「烤成洞还是烤成蓝水」。
// 那当时**碰巧**成立——现役 zone 只有「层状开阔水（单向下潜）」和「洞（双向）」两种。
// 垂帘是全仓**第一条「双向连通 ＋ 开阔水」**（§8.1 不变量 1 要双向〔逃跑只能退进已清理的相邻节点〕，
// §8 又明写它住在中层水柱·无底无壁）⇒ 两根轴第一次分开，旧代理把帘幕烤成了一个洞。
// 这一节钉的就是那次分家：**拓扑轴与环境轴在这条 zone 上必须给出不同的答案**——
// 只要有人把 `zoneIsOpenWater` 改回 `!zoneAllowsBacktrack`，F1 当场红。
{
  const zid = ZONE_ID;
  assert(zoneAllowsBacktrack(zid) === true, 'F1 前置：帘幕拓扑是双向的（§8.1 不变量 1·逃跑要退回身后）');
  assert(
    zoneIsOpenWater(zid) === true,
    'F1 ★ 帘幕必须烤成**开阔水**（中层水柱·无底无壁·§8）——别再拿 `!zoneAllowsBacktrack` 当环境轴的代理',
  );
  assert(
    zoneIsOpenWater(zid) !== !zoneAllowsBacktrack(zid),
    'F1 ★ 两根轴在这条 zone 上必须给出不同答案（这正是它们 2026-07-26 分家的原因·`zones.ts::zoneIsOpenWater` 档头）',
  );
  // 对照：洞那侧不许被顺手翻成开阔水（否则 F1 可以靠「把所有 zone 都判成开阔水」蒙混过关）。
  assert(zoneIsOpenWater('zone.acephalum') === false, 'F1 非空对照：穿岩洞系仍是岩里（烤成洞）');

  // 无底：中层没有海床档 tag ⇒ 一个贴底节点都没有 ⇒ 渲染层 `floored=false` ⇒ 整窗全水、不铺 floor。
  // （`seabedNodeIds` 是 engine 侧单一真相，与 `openWaterRender` 的 floor 锚点、事件的 `atSeabed` 同源。）
  assert(
    Object.values(MAP.nodes).every((n) => !isFlooredOpenWaterTag(n.zoneTag)),
    'F2: 帘幕全部节点的 zoneTag 都不该是「有海床」那几档（midwater＝开阔无底蓝水·§8）',
  );
  assert(
    seabedNodeIds(MAP).size === 0,
    'F2 ★ 帘幕一个贴底节点都不该有 ⇒ 渲染层 floored=false ⇒ 无底蓝水（有底就成了「贴岩」·那是猩红暴君的差异化·§8）',
  );
  L('  F 渲染轴：帘幕＝开阔水（双向 ＋ 开阔水·两轴已分家）· 零贴底节点 ⇒ 无底蓝水 ✓');
}

// ============================================================
// §G 行为轴：垂帘的任何单位都不许**自己走掉**（`retreatsAtLowHp` 拆分家·2026-07-26）
// ============================================================
//
// 这一节是**写给未来那个「给护卫体加一条 'scare' 取胜路径」的人**的。
//
// 2026-07-26 之前，敌人低血自撤退的判据是
// `hostility∈{territorial,passive} && victoryConditions.includes('flee')`——后半条是**结算轴**
// （玩家能用哪些路径赢下这只）冒充**行为轴**（这只会不会自己转身游走）。护卫体 `enemy.veil_bract`
// 恰好是 `territorial` + 有攻击表，它**不脱逃唯一的原因就是没写 'flee'**。
//
// 而「它挡在前面几乎不输出，应该可以被吓退」是个非常自然的内容决定——给它加 `'scare'`/`'flee'` 的人
// 不会想到那同时打开了自撤退。后果：SPEC §7 的正解**就是**把全部功能体按在 ≤30% HP 上等一个窗口一起
// 收割，那正好是撤退分支的触发条件；护卫体每回合 50% 自己 `hp=0` 离场，而
// `combat-veil.ts::maybeVeilRevivalTurnEnd` 第 1 步判的是「存活敌人 == 0」（**逃走的算死**）
// ⇒ 这一格被**静默判 cleared**、`applyVeilVictory` 落进 `run.veilCleared`。不报错、不崩、门也不红。
//
// 现在判据只剩显式的 `EnemyDef.retreatsAtLowHp`，本节把「垂帘不许自撤退」钉成两层：
//   G1 静态 —— 五个单位的 def 一律不带这个字段（**加字段的那一刻**就红，不必等它在战斗里跑出来）；
//   G2 实跑 —— 上面 `clearNode` 每一击后、以及终局那一格打完，`fledInstanceIds` 恒空（真结算侧的兜底：
//        就算将来撤退的判据又换了一根别的轴，只要垂帘真有单位自己走了，那两条断言照样红）。
// G3 是非空对照：全库必须**确实有**敌人在用这个字段，否则 G1 可以靠「把字段整个删了」蒙混过关。
{
  for (const [slot, id] of Object.entries(VEIL_UNIT_IDS)) {
    const def = getEnemyDef(id);
    assert(def != null, `G1 前置：${id}（${slot}）应已注册`);
    const retreats = def!.retreatsAtLowHp;
    assert(
      retreats !== true,
      `G1 ★ ${id}（${slot}）不许标 retreatsAtLowHp——垂帘的动词是「同一个窗口里一起收割」（SPEC §7），` +
        '而自撤退让它每回合 50% 自己 hp=0 离场；逃走的算死 ⇒ 这一格会被静默判 cleared。' +
        '想给它一条「可以被吓退」的取胜路径请改 victoryConditions（结算轴·与本字段正交）',
    );
  }
  // 护卫体单独再点一次名：它是全库**唯一**靠「没写 'flee'」躲过旧代理的 territorial + 有攻击表单位，
  // 也就是这条门真正防的那一只（`types/enemies.ts::EnemyDef.retreatsAtLowHp` 档头写了完整原委）。
  const bract = getEnemyDef(VEIL_UNIT_IDS.guard)!;
  assert(bract.hostility === 'territorial', 'G1 前置：护卫体仍是 territorial（旧代理的另一半条件）');
  assert(bract.attacks.length > 0, 'G1 前置：护卫体有攻击表 ⇒ 它真的走得到撤退分支那一行');
  assert(
    bract.retreatsAtLowHp !== true,
    'G1 ★ 护卫体（bract）尤其不许自撤退——它就是那只「碰巧靠 victoryConditions 挡着」的单位',
  );
  // G3 非空对照。
  const veilIds = new Set<string>(Object.values(VEIL_UNIT_IDS));
  const retreaters = listAllEnemyDefs().filter((d) => d.retreatsAtLowHp === true);
  assert(
    retreaters.length > 0,
    'G3 非空对照：全库应有敌人在用 retreatsAtLowHp（否则 G1 只是在断言一个已经不存在的字段）',
  );
  assert(
    retreaters.every((d) => !veilIds.has(d.id)),
    'G3: 标了自撤退的那批里不该混进垂帘单位',
  );
  L(
    `  G 行为轴：垂帘 ${Object.keys(VEIL_UNIT_IDS).length} 个单位全不自撤退（静态 + 实跑 fledInstanceIds 恒空）· ` +
      `非空对照＝全库 ${retreaters.length} 只野生动物在用 retreatsAtLowHp ✓`,
  );
}

pt.done();
