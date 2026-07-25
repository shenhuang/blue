// 菌势 boss 装置层不变量门（The Host·SPEC docs/spec/深海回响_菌势boss_SPEC.md §6/§6.1/§6.2/§7/§12.1·车道⑤）
//
// 车道③ 的 `playthrough-acephalum-field` 钉**场态数学**、车道④ 的 `playthrough-acephalum-traverse` 钉**通行接线**；
// 本门钉的是**玩家的永久进度**——「抑菌装置＝这只 boss 唯一不蒸发的东西」这条一旦悄悄坏掉，前两门全绿而 boss 空转：
// 装置装了却跨潜次蒸发、银矿采不空（变成无限刷子）、或重量门松到能一次背十台（整套「装哪 k 个」的取舍消失）。
//
// 五组不变量（全部**从真引擎驱动**：`startDiveFromPoi` → `moveToNode` → `installInhibitor`/`mineSilverNodule`
// → `handleReturnToPort` → 再 `startDiveFromPoi`，不手搓 phase、不绕开可用性谓词）：
//
//   §1 重量闸门（SPEC §6「装置很重 ⇒ 每潜次只带得下 k 台」）——拿 `RUN_CARRY_WEIGHT` **实算**每潜次装得下几台
//      （须 ∈[2,3]），并走真实「行前装包」轨验证截断；且带 k 台之后还留得下战利品余量。
//   §2 安装门（SPEC §6）——**入口那台是预置的、不许再叠**（改设计 B）/ 没清干净不可装 / 银矿没采完不该装
//      （都给可读理由）/ 清干净可装 / 已装不重复装；装完该格**当场归 0 且永不再生**（同一潜次内推多轮再生时钟做非空对照）。
//   §3 跨潜次棘轮（SPEC §6.2）——真走一遍「回港 → 再开潜」：**装过的保持 0，没装的回满上限**。
//   §4 割点（SPEC §7·**整只 boss 的谜题内核**）——把桩装在 `articulationPoints` 给出的真瓶颈上，
//      被它切出去那一片**清空后恒 0**（走多少步都不长回来）；不封割点的同一张图做非空对照（会长回来）。
//      ⚠ 见 §4 内的长注释：「跨潜次也恒 0」与 SPEC §6.2 冲突，本门钉的是 SPEC 那一版 + 最强的真形式。
//   §5 银矿节点（SPEC §12.1·**整只 boss 的经济学**·2026-07-25 改设计 B：矿在**入口的相邻节点**，不在入口）——
//      `mine` 能力门 / 存量有限 / 采空跨潜次持久 / 采空后那一格真的会长菌（而**入口纹丝不动**）/
//      采空后可以花一台装置把它重新钉死；顺带在**另一个 ascent_point** 上钉住「弃战上浮不能跳过脚下那一场」。
//   §6 总闸门（SPEC §12.1/§14.2）——配方＝「洞内料 ＋ 银质结核 ＋ 金币」，其中**只有银是闸门**（洞内料随洞再生、
//      金币可以赚）；**1 块银 = 1 台** ⇒ 银存量 ≡ 装置总数，且港口组装真的只造得出这么多；**没解锁就一台都造不出**。
//
// 夹具**刻意不碰 `src/data/zones*` / `src/data/events/*`**（真实落点属车道⑥）：门自己注册一条 acephalum zone +
// 一个 seaEntry POI，并**预先把一张手搭的持久图塞进 `profile.diveMaps`**（`startDiveIntoPersistent` 的
// load-or-generate 会直接用它）——因为 §4 需要一个**已知**的割点与一片**已知**的被切分量，而 mapgen 每 seed 不同。
// 拓扑不变量属车道② 的 `playthrough-acephalum-mapgen`，本门不重复守。
//
// 跑法： npx tsx scripts/playthrough-acephalum-device.ts

import type { ChartPoi, DiveMap, DiveNode, GameState, PersistentDiveMap, ZoneDef } from '../src/types';
import { ZONES } from '../src/engine/zones';
import { RUN_CARRY_WEIGHT, createInitialGameState, createStarterLoadout, countInInventory } from '../src/engine/state';
import { startDiveFromPoi } from '../src/engine/dive-start';
import { moveToNode } from '../src/engine/dive-move';
import { installInhibitor, mineSilverNodule } from '../src/engine/dive-actions';
import { assembleItem, canAssembleItem, handleReturnToPort } from '../src/engine/port';
import { applyPlayerAction, getEnemyDef } from '../src/engine/combat';
import { isAscentBlocked, isCombatAscentBlocked } from '../src/engine/ascent';
import { getItemDef, weightForItem } from '../src/engine/items';
import { articulationPoints, hopField } from '../src/engine/graph';
import {
  ACEPHALUM_INHIBITOR_ITEM_ID,
  LEGION_DROP_ITEM_ID,
  SILVER_NODULE_ITEM_ID,
  SILVER_NODULE_PER_HARVEST,
  SILVER_NODULE_TOTAL,
  type InfestationMap,
  acephalumClearedFlag,
  acephalumEncounterNodeId,
  entryNodeId,
  isNodeClear,
  readAcephalumField,
  silverNodeId,
  silverNoduleRemaining,
} from '../src/engine/acephalum';
import { acephalumNodeActions, acephalumTransitPatch } from '../src/engine/acephalum-run';
import { makeHarness, type PtAssert } from './lib/pt';

const pt = makeHarness('菌势 boss 装置层（菌势boss SPEC §6/§6.2/§7/§12.1）');
const { L } = pt;
const assert: PtAssert = pt.assert;

// ============================================================
// 夹具（zone + 持久 POI + 手搭图·全部脚本内构造·不碰 src/data）
// ============================================================

const ZONE_ID = 'zone.acephalum_device_fixture';
const MAP_ID = 'sea.acephalum_device_fixture';

const ZONE: ZoneDef = {
  id: ZONE_ID,
  name: '菌势试洞（装置层）',
  mapShape: 'acephalum',
  depthRange: [100, 400],
  canFreeAscend: false,
} as unknown as ZoneDef;
ZONES.set(ZONE_ID, ZONE);

const POI: ChartPoi = {
  id: 'poi.acephalum_device_fixture',
  zoneId: ZONE_ID,
  name: '洞口',
  blurb: '',
  distance: 0,
  persistent: true,
  seaEntry: { seaId: MAP_ID },
} as unknown as ChartPoi;

/**
 * 手搭拓扑（**哑铃**·刻意让割点与被切分量都是已知常量，好让 §4 的断言有确定的对象）：
 *
 *     entry ── a ── b ── c ── d
 *                        └─ e ─┘
 *
 * `b` 是把整片 {c,d,e} 挂在主图上的唯一瓶颈（去掉它，那三格与入口断开）；{c,d,e} 自成一个环
 * （c-d / c-e / d-e）⇒ 它们内部互为再生来源，只有封住 `b` 才断得干净——正是 SPEC §7 说的那件事。
 * 深度跨度拉到 100→400m：`nodeCap` 按洞内相对深度归一化，窄窗会把上限压平、`refillBetweenDives`
 * 的「回满上限」就看不出梯度（§3 要用）。
 */
const FAR_SIDE = ['c', 'd', 'e'] as const;
/** 入口门户（夹具图的 `startNodeId`·`entryNodeId` 会解析成它）。 */
const ENTRY = 'entry';
/** 银矿节点＝入口的相邻节点（`silverNodeId` 的确定性口径·本夹具即 `a`）。 */
const SILVER = 'a';
/**
 * 深处那个**第二上浮口**（`kind:'ascent_point'`）。改设计 B 之后入口那一格永远不会脏，于是「走到上浮口 →
 * 自动开战 → 立刻弃战上浮」这条零成本绕行在**入口**上再也复现不了 —— 但它在**任何别的 ascent_point**
 * 上仍然会裂开（将来多出口 / 深处再开一个口）。§5e3 因此改在这一格上验：门是纵深防御，不是遗留。
 */
const DEEP_EXIT = 'd';
function makeFixtureMap(): DiveMap {
  const spec: [string, number, string[]][] = [
    ['entry', 100, ['a']],
    ['a', 180, ['entry', 'b']],
    ['b', 250, ['a', 'c']],
    ['c', 320, ['b', 'd', 'e']],
    ['d', 400, ['c', 'e']],
    ['e', 360, ['c', 'd']],
  ];
  const nodes: Record<string, DiveNode> = {};
  spec.forEach(([id, depth, to], i) => {
    nodes[id] = {
      id,
      layer: i,
      depth,
      zoneTag: 'cave',
      kind: id === 'entry' || id === DEEP_EXIT ? 'ascent_point' : 'event',
      connectsTo: [...to],
      preview: '水道往里去。',
    } as unknown as DiveNode;
  });
  return { zoneId: ZONE_ID, generatedAt: 0, nodes, startNodeId: 'entry' };
}

/**
 * 起手 profile：装岩凿（`mine` 能力·SPEC §12.1 的采集门）+ 仓库里备若干台装置与料。
 * `ore`＝**银质结核**（存量有限的那件·唯一闸门）；`slime`＝**洞内料**（菌团掉的那件·随洞再生·不是闸门）。
 *
 * ⚠ 两条**改设计 A 的解锁链**在这里被当作前置满上（本门测的是装置层，不是解锁链——那条由
 * `playthrough-acephalum-endgame` 从头真跑一遍）：
 *   `flag.otto.acephalum_device`＝找 Otto 谈过（`assembleCost.unlockFlag`·不给就恒 `locked`）；
 *   `gold`＝账单里的金币那一项（改设计 A 起组装要钱·`assembleCost.gold`）。
 */
function freshState(opts?: {
  drill?: boolean;
  inhibitors?: number;
  ore?: number;
  slime?: number;
  gold?: number;
  unlocked?: boolean;
}): GameState {
  const base = createInitialGameState();
  const loadout = createStarterLoadout();
  if (opts?.drill !== false) loadout.tool = { itemId: 'item.rock_drill', slot: 'tool', level: 1 };
  const inventory = [
    ...(opts?.inhibitors ? [{ itemId: ACEPHALUM_INHIBITOR_ITEM_ID, qty: opts.inhibitors }] : []),
    ...(opts?.ore ? [{ itemId: SILVER_NODULE_ITEM_ID, qty: opts.ore }] : []),
    ...(opts?.slime ? [{ itemId: LEGION_DROP_ITEM_ID, qty: opts.slime }] : []),
  ];
  const s: GameState = {
    ...base,
    profile: {
      ...base.profile,
      equipment: loadout,
      inventory,
      bankedGold: opts?.gold ?? 0,
      flags: new Set(
        opts?.unlocked === false
          ? ['flag.tutorial_complete']
          : ['flag.tutorial_complete', 'flag.otto.acephalum_device'],
      ),
      diveMaps: new Map(base.profile.diveMaps),
    },
  };
  // 预置持久图（load-or-generate 会直接用它 ⇒ §4 拿到已知割点）。
  const pmap: PersistentDiveMap = {
    id: MAP_ID,
    map: makeFixtureMap(),
    explored: new Set<string>(),
    portals: [{ nodeId: 'entry', kind: 'entrance', depth: 100, region: 'rim' }],
  };
  s.profile.diveMaps.set(MAP_ID, pmap);
  return s;
}

/** 开一潜（走真实「行前装包」轨：仓库里的桩按重量截断进背包）。 */
function dive(s: GameState, carry?: { itemId: string; qty: number }[]): GameState {
  const next = startDiveFromPoi(s, POI, carry ? { carryItems: carry } : undefined);
  assert(next.run != null && next.run.map != null, '开潜失败（夹具 zone/POI 应有效）');
  return next;
}

/** 收潜（真实港口轨：run 背包并回仓库、explored 写回、run→null）。 */
function toPort(s: GameState): GameState {
  const r = handleReturnToPort(s);
  assert(r.state.run === null, '回港后 run 应为 null');
  return r.state;
}

const pmapOf = (s: GameState): PersistentDiveMap => s.profile.diveMaps.get(MAP_ID)!;
const fieldOf = (s: GameState): InfestationMap => readAcephalumField(pmapOf(s)).infestation;
const countAt = (s: GameState, id: string): number => fieldOf(s)[id]?.count ?? 0;
const capAt = (s: GameState, id: string): number => fieldOf(s)[id]?.cap ?? 0;
const sealedOf = (s: GameState): string[] => readAcephalumField(pmapOf(s)).sealed;

/** 体/氧灌满（本门测的是装置与持久化语义，不是资源账——氧气经济属 SPEC §9 与平衡侧）。 */
function topUp(s: GameState): GameState {
  const run = s.run;
  assert(run != null, 'topUp：run 不该中途消失（意外死亡 ⇒ 上一步断言写错了）');
  const BIG = 9999;
  return {
    ...s,
    run: { ...run!, oxygenMax: BIG, staminaMax: BIG, stats: { ...run!.stats, stamina: BIG, oxygen: BIG, nitrogen: 0 } },
  };
}

/** 就地把某格写成 count（造局面用·走的是与回写同一个字段·不绕开读点口径）。 */
function setCount(s: GameState, id: string, count: number): void {
  const pmap = pmapOf(s);
  const f = readAcephalumField(pmap).infestation;
  pmap.infestation = { ...f, [id]: { cap: f[id]?.cap ?? Math.max(1, count), count } };
}
/**
 * 造「一张走得动的图」：除 `KEEP_DIRTY` 外全部清零。
 *
 * ⚠ **刻意留最深那一格脏**：全 0 ＝「sealed ∪ 已清空覆盖全图」⇒ 下一次安装/胜利会触发结局并置下
 * `acephalumClearedFlag(MAP_ID)`，而**通关之后洞不再回满**（2026-07-25 改设计 B）——那会让 §3/§4 的跨潜次
 * 断言在测另一件事（而且是静默地测）。结局与「通关后不再长菌」由 `playthrough-acephalum-endgame` 专门跑。
 */
const KEEP_DIRTY = 'e';
function clearAll(s: GameState): void {
  const pmap = pmapOf(s);
  const f = readAcephalumField(pmap).infestation;
  const out: InfestationMap = {};
  for (const [id, cell] of Object.entries(f)) out[id] = { ...cell, count: id === KEEP_DIRTY ? cell.cap : 0 };
  pmap.infestation = out;
  assert(!s.profile.flags.has(acephalumClearedFlag(MAP_ID)), 'clearAll：本门的局面不该触发结局（留一格脏正是为此）');
}

/**
 * 把当前这场打到收束（菌团**一次也不还手**·SPEC §1.2 ⇒ 只是花回合、不会输）。赤手即可：任何落地的
 * 攻击固定削 1 格（SPEC §3）。这也是 §5 那条「不会锁死」断言的可执行形式——它真的打得完。
 */
function fightThrough(s0: GameState): GameState {
  let cur = s0;
  for (let i = 0; i < 200 && cur.phase.kind === 'combat'; i++) {
    cur = applyPlayerAction(topUp(cur), 'action.fist').state;
  }
  assert(cur.phase.kind !== 'combat', 'fightThrough：战斗应在 200 次判定内收束（菌团不还手·纯次数血条）');
  return cur;
}

/** 沿图一步步真走（图须已清干净，否则会撞进战斗——调用方保证）。 */
function walkTo(s: GameState, dest: string): GameState {
  let cur = s;
  const map = pmapOf(s).map;
  for (let guard = 0; guard < 32 && cur.run!.currentNodeId !== dest; guard++) {
    const toDest = hopField(map, [dest]);
    const from = cur.run!.currentNodeId!;
    const step = [...map.nodes[from].connectsTo].sort().reduce((best, v) =>
      (toDest[v] ?? Infinity) < (toDest[best] ?? Infinity) ? v : best,
    );
    cur = moveToNode(topUp(cur), step);
    assert(cur.run?.currentNodeId === step, `walkTo：应走到 ${step}（实际 ${cur.run?.currentNodeId}）`);
  }
  assert(cur.run!.currentNodeId === dest, `walkTo：应抵达 ${dest}`);
  return cur;
}

/**
 * 沿图一步步真走，**撞见的每一场都打完**（SPEC §5.1「路上每一格都是你在经过的那一刻亲手清出来的」）。
 * 与 `walkTo` 的分工：那个用在已清干净的图上（快），这个用在真实的脏图上（§5 的连续真轨）。
 */
function walkFighting(s: GameState, dest: string): GameState {
  let cur = s;
  const map = pmapOf(s).map;
  for (let guard = 0; guard < 32 && cur.run!.currentNodeId !== dest; guard++) {
    const toDest = hopField(map, [dest]);
    const from = cur.run!.currentNodeId!;
    const step = [...map.nodes[from].connectsTo].sort().reduce((best, v) =>
      (toDest[v] ?? Infinity) < (toDest[best] ?? Infinity) ? v : best,
    );
    cur = fightThrough(moveToNode(topUp(cur), step));
    assert(cur.run?.currentNodeId === step, `walkFighting：应走到 ${step}（实际 ${cur.run?.currentNodeId}）`);
  }
  assert(cur.run!.currentNodeId === dest, `walkFighting：应抵达 ${dest}`);
  return cur;
}

/** 推进 n 记**移动时钟**（不真位移·只把再生结算跑起来：验「封住了就不长」的非空对照）。 */
function tickClock(s: GameState, n: number): GameState {
  let cur = s;
  const map = pmapOf(s).map;
  for (let i = 0; i < n; i++) {
    const patch = acephalumTransitPatch(cur, map.nodes[cur.run!.currentNodeId!]);
    cur = { ...cur, run: { ...cur.run!, ...patch } };
  }
  return cur;
}

// ============================================================
// §1 重量闸门：每潜次只背得下 2–3 根（SPEC §6 / §15 表第 4 行）
// ============================================================

const INHIBITOR = getItemDef(ACEPHALUM_INHIBITOR_ITEM_ID);
assert(INHIBITOR != null, '1: item.acephalum_inhibitor 应在 items.json 在册');
const UNIT_WEIGHT = INHIBITOR!.weight ?? 0;
assert(UNIT_WEIGHT > 0, '1: 抑菌装置必须有重量——重量**就是**这只 boss 的物流门槛（SPEC §6）');

// **拿 RUN_CARRY_WEIGHT 实算**（不硬编码 3）：改任一端（背包上限 / 桩重）而落出 2–3 台之外时本门变红。
const MAX_FIT = Math.floor(RUN_CARRY_WEIGHT / UNIT_WEIGHT);
assert(
  MAX_FIT >= 2 && MAX_FIT <= 3,
  `1: 每潜次应只背得下 2–3 台（RUN_CARRY_WEIGHT=${RUN_CARRY_WEIGHT}kg ÷ ${UNIT_WEIGHT}kg = ${MAX_FIT}）`,
);
// 战利品余量：背满 MAX_FIT 台之后仍要装得下「几件像样的战利品」（否则一趟下去只能空手回来）。
const HEADROOM = RUN_CARRY_WEIGHT - MAX_FIT * UNIT_WEIGHT;
const ORE_UNIT = weightForItem(SILVER_NODULE_ITEM_ID, 1);
assert(
  HEADROOM >= ORE_UNIT * 2,
  `1: 背满 ${MAX_FIT} 台后应还留得下战利品余量（剩 ${HEADROOM}kg·一块银 ${ORE_UNIT}kg）`,
);
assert(
  INHIBITOR!.category === 'consumable',
  '1: 抑菌装置必须是 consumable —— 只有 consumable 才进「行前装包」（applyCarryItems 按 category 过滤），背不下水的装置等于没有',
);
{
  // 真实轨验证：仓库里放 10 台，出发只装得下 MAX_FIT 台（其余留仓库·先选先得截断）。
  const s = dive(freshState({ inhibitors: 10 }), [{ itemId: ACEPHALUM_INHIBITOR_ITEM_ID, qty: 10 }]);
  const carried = countInInventory(s.run!.inventory, ACEPHALUM_INHIBITOR_ITEM_ID);
  assert(carried === MAX_FIT, `1: 行前装包应按重量截断到 ${MAX_FIT} 台（实际 ${carried}）`);
  assert(
    countInInventory(s.profile.inventory, ACEPHALUM_INHIBITOR_ITEM_ID) === 10 - MAX_FIT,
    '1: 装不下的应留在仓库（不是凭空消失）',
  );
  assert(s.run!.carryWeightLimit === RUN_CARRY_WEIGHT, '1: 承载上限来源应是 RUN_CARRY_WEIGHT 单点');
}
L(`  1 重量闸门：${UNIT_WEIGHT}kg/台 · ${RUN_CARRY_WEIGHT}kg 背包 ⇒ 每潜次 ${MAX_FIT} 台（余 ${HEADROOM}kg 战利品位）✓`);

// ============================================================
// §2 安装门：清空可装 / 未清空不可装 / 已装不重复装（SPEC §6）
// ============================================================

const AP_LIST = articulationPoints(makeFixtureMap());
assert(AP_LIST.includes('b'), `2: 前置——夹具图的 b 应是割点（实际割点 ${AP_LIST.join(',')}）`);

{
  let s = dive(freshState({ inhibitors: MAX_FIT }), [{ itemId: ACEPHALUM_INHIBITOR_ITEM_ID, qty: MAX_FIT }]);
  assert(entryNodeId(pmapOf(s)) === ENTRY && s.run!.currentNodeId === ENTRY, '2: 起手应站在入口门户上');

  // (a) **入口＝科技派留下的那台预置装置**（改设计 B）：它恒在 `sealed` 里 ⇒ 界面显「已钉住」，
  //     强行安装零副作用（那台是白送的，不许玩家再往上叠一台、更不许被扣掉一台）。
  const atEntry = acephalumNodeActions(s)!;
  assert(atEntry.sealedHere === true, '2a: 入口恒为「已钉住」（洞口那台科技派留下的装置·改设计 B）');
  assert(sealedOf(s).includes(ENTRY), '2a: 入口应恒在 sealed 里（预置·强制并入·不是可被存档覆盖的默认值）');
  assert(
    atEntry.installBlockedReason != null && atEntry.installBlockedReason.length > 0,
    '2a: 入口上安装应不可用且给出可读理由',
  );
  const wasted = installInhibitor(s);
  assert(sealedOf(wasted).length === sealedOf(s).length, '2a: 强行调用不该在此再叠一台（可用性门在 action 内复用）');
  assert(
    countInInventory(wasted.run!.inventory, ACEPHALUM_INHIBITOR_ITEM_ID) === MAX_FIT,
    '2a: 被拒的安装不该扣道具',
  );
  assert(isNodeClear(fieldOf(s), ENTRY), '2a: 入口永久恒干净（预置装置 ⇒ 出口不需要任何条件）');

  // (a2) **银矿节点没采完 ⇒ 不该在这儿浪费一台**（那一格此刻本来就不长东西·SPEC §12.1）。
  clearAll(s);
  s = walkTo(s, SILVER);
  const atSilver = acephalumNodeActions(s)!;
  assert(atSilver.sealedHere === false, '2a2: 银矿节点没有预置装置（它只是暂时干净）');
  assert(atSilver.installBlockedReason != null, '2a2: 银没采完时在这一格安装应不可用');
  assert(atSilver.installBlockedReason !== atEntry.installBlockedReason, '2a2: 理由应区分「入口那台」与「矿还没采完」');
  assert(sealedOf(installInhibitor(s)).length === sealedOf(s).length, '2a2: 强行调用也不该在此浪费一台');

  // (b) 没清干净 ⇒ 装不了（理由可读且不同于 2a/2a2——玩家读得出到底缺哪一步）。
  s = walkTo(s, 'b');
  setCount(s, 'b', 2);
  const dirty = acephalumNodeActions(s)!;
  assert(dirty.installBlockedReason != null, '2b: 没清干净时安装应不可用');
  assert(
    dirty.installBlockedReason !== atEntry.installBlockedReason &&
      dirty.installBlockedReason !== atSilver.installBlockedReason,
    '2b: 三条门的理由必须彼此可辨（入口那台 / 矿没采完 / 没清干净）',
  );
  const refused = installInhibitor(s);
  assert(
    sealedOf(refused).length === sealedOf(s).length && refused.run!.turn === s.run!.turn,
    '2b: 被拒的安装零副作用（不扣道具·不 tick）',
  );

  // (c) 清干净 ⇒ 装得上：该格当场归 0、进 sealed、扣一台、付了氧。
  setCount(s, 'b', 0);
  const ok = acephalumNodeActions(s)!;
  assert(ok.installBlockedReason === null, '2c: 清干净后安装应可用');
  const before = s.run!.stats.oxygen;
  s = installInhibitor(s);
  assert(sealedOf(s).includes('b'), '2c: 安装后该节点应进 sealed（唯一写门 sealNode）');
  assert(sealedOf(s).includes(ENTRY), '2c: 入口那台预置装置一直在表里（玩家的每一台都是加进来的·不是替换）');
  assert(countAt(s, 'b') === 0, '2c: 安装同时把该格清零');
  assert(
    countInInventory(s.run!.inventory, ACEPHALUM_INHIBITOR_ITEM_ID) === MAX_FIT - 1,
    '2c: 安装应消耗背包里的一台',
  );
  assert(s.run!.stats.oxygen < before, '2c: 装装置要付氧（用力动作）');
  assert(s.phase.kind === 'dive', '2c: 装完应回到选点屏（不卡在别的子阶段）');

  // (d) 已装的格子不再显示安装选项，且重复调用零副作用（幂等）。
  const after = acephalumNodeActions(s)!;
  assert(after.sealedHere === true, '2d: 已装的格子应报 sealedHere');
  assert(after.installBlockedReason != null, '2d: 已装 ⇒ 安装不可用');
  const twice = installInhibitor(s);
  assert(
    sealedOf(twice).filter((id) => id === 'b').length === 1 &&
      countInInventory(twice.run!.inventory, ACEPHALUM_INHIBITOR_ITEM_ID) === MAX_FIT - 1,
    '2d: 重复安装必须幂等（不堆两台·不白扣道具）',
  );

  // (e) 已装的格子**永不再生**：同一潜次内推 30 记移动时钟（≥10 轮再生），它仍是 0；
  //     非空对照＝同为已清空、但没装桩的邻居 a（它挨着满的 entry 侧/远侧，会长回来）。
  setCount(s, 'a', 0);
  setCount(s, 'c', capAt(s, 'c'));
  const ticked = tickClock(s, 30);
  assert(countAt(ticked, 'b') === 0, '2e: 已装桩的节点永不再生（30 记时钟后仍为 0）');
  assert(countAt(ticked, 'c') > 0, '2e: 前置——邻居 c 仍有菌（否则这条对照是空的）');
  L(`    2 安装门：入口预置不可叠 / 矿没采完不浪费 / 没清干净不给装 / 清干净可装（扣 1 台·付氧）/ 幂等 / 装完 30 记时钟仍 0 ✓`);
}

// ============================================================
// §3 跨潜次棘轮：装过的保持 0，没装的回满上限（SPEC §6.2）
// ============================================================
{
  let s = dive(freshState({ inhibitors: MAX_FIT }), [{ itemId: ACEPHALUM_INHIBITOR_ITEM_ID, qty: MAX_FIT }]);
  clearAll(s);
  s = walkTo(s, 'b');
  s = installInhibitor(s);
  assert(sealedOf(s).includes('b'), '3: 前置——b 已装桩');
  // 走到更深处再清一格（它没装桩 ⇒ 应该回满）。
  s = walkTo(s, 'c');
  setCount(s, 'c', 0);
  assert(countAt(s, 'c') === 0, '3: 前置——c 已清空但未装桩');

  // 真实轨：回港 → 再开潜。
  const port = toPort(s);
  const s2 = dive(port);
  assert(sealedOf(s2).includes('b'), '3: 装置跨潜次不蒸发（sealed 仍在）');
  assert(countAt(s2, 'b') === 0, '3: 已装装置的节点跨潜次**保持干净**（棘轮·玩家的投资不蒸发）');
  assert(
    countAt(s2, 'c') === capAt(s2, 'c') && capAt(s2, 'c') > 0,
    `3: 未装装置的节点跨潜次**回满上限**（c 应 ${capAt(s2, 'c')}·实际 ${countAt(s2, 'c')}）——不补这条就能靠反复短潜白嫖磨掉整个洞`,
  );
  assert(countAt(s2, 'entry') === 0, '3: 入口那台预置装置 ⇒ 入口跨潜次恒干净（改设计 B）');
  assert(countAt(s2, SILVER) === 0, '3: 银未采空 ⇒ 银矿节点跨潜次也保持干净（SPEC §12.1）');
  const others = ['d', 'e'].filter((id) => countAt(s2, id) !== capAt(s2, id));
  assert(others.length === 0, `3: 其余未装桩节点也应回满（漏了 ${others.join(',')}）`);
  L('    3 跨潜次：b（已装）恒 0 · c/d/e（未装）回满上限 · 入口恒干净 · 银矿节点未采空也干净 ✓');
}

// ============================================================
// §4 割点：封住瓶颈 ⇒ 被切出去那片清空后恒 0（SPEC §7·谜题内核）
// ============================================================
//
// ⚠ **与「跨潜次也恒 0」的差别（本门刻意钉 SPEC 那一版）**：SPEC §6.2 明写「未装装置的节点在潜次之间
// 回满上限」——所以被切出去的那片**跨潜次是会回满的**（§3 已钉），否则「装置数是唯一不蒸发的东西」
// 这条就不成立。封割点真正买到的是：**同一潜次内**清掉那片之后它**永远**不再长回来（因为它唯一的
// 再生来源被断了），以及这份收益**跨潜次不失效**（再进来重清一次，照样恒 0——桩还在）。
// 本门把这两条都钉住，并配非空对照（不封割点时同一张图会长回来）。
{
  let s = dive(freshState({ inhibitors: MAX_FIT }), [{ itemId: ACEPHALUM_INHIBITOR_ITEM_ID, qty: MAX_FIT }]);
  const map = pmapOf(s).map;
  const aps = articulationPoints(map);
  assert(aps.includes('b'), '4: 前置——b 是割点');

  // 「b 切出去那一片」：从入口出发、绕开 b 走不到的节点集（＝ FAR_SIDE·断言口径与拓扑同源）。
  const reachableWithoutB = new Set<string>(['entry']);
  const queue = ['entry'];
  while (queue.length) {
    const cur = queue.shift()!;
    for (const v of map.nodes[cur].connectsTo) {
      if (v === 'b' || reachableWithoutB.has(v)) continue;
      reachableWithoutB.add(v);
      queue.push(v);
    }
  }
  const cutOff = Object.keys(map.nodes).filter((id) => id !== 'b' && !reachableWithoutB.has(id));
  assert(
    cutOff.length === FAR_SIDE.length && FAR_SIDE.every((id) => cutOff.includes(id)),
    `4: 前置——b 切出去的应恰是 {${FAR_SIDE.join(',')}}（实际 ${cutOff.join(',')}）`,
  );

  // (a) **封住割点** + 清空被切出去那片 ⇒ 推 60 记时钟仍全 0。
  clearAll(s);
  s = walkTo(s, 'b');
  s = installInhibitor(s);
  s = walkTo(s, 'c');
  for (const id of cutOff) setCount(s, id, 0);
  const sealedRun = tickClock(s, 60);
  const regrown = cutOff.filter((id) => countAt(sealedRun, id) !== 0);
  assert(
    regrown.length === 0,
    `4a: 封住割点后，被切出去那片应恒 0（长回来的：${regrown.map((id) => `${id}=${countAt(sealedRun, id)}`).join(',')}）`,
  );

  // (b) 非空对照：同一张图、同样清空那一片，但**不封**割点（b 满着）⇒ 它长回来。
  let t = dive(freshState({ inhibitors: MAX_FIT }), [{ itemId: ACEPHALUM_INHIBITOR_ITEM_ID, qty: MAX_FIT }]);
  clearAll(t);
  setCount(t, 'b', capAt(t, 'b'));
  for (const id of cutOff) setCount(t, id, 0);
  const openRun = tickClock(t, 60);
  assert(
    cutOff.some((id) => countAt(openRun, id) > 0),
    '4b: 非空对照——不封割点时，被清空那片应重新长起来（否则 4a 是空断言）',
  );

  // (c) 收益跨潜次不失效：回港再进 ⇒ 那片回满（§6.2），但**再清一次照样恒 0**（桩还在）。
  const s3 = dive(toPort(sealedRun));
  assert(sealedOf(s3).includes('b'), '4c: 桩跨潜次仍在');
  assert(
    cutOff.every((id) => countAt(s3, id) === capAt(s3, id)),
    '4c: 被切那片跨潜次回满（SPEC §6.2·装置数才是唯一不蒸发的东西）',
  );
  for (const id of cutOff) setCount(s3, id, 0);
  const s3b = tickClock(s3, 60);
  assert(
    cutOff.every((id) => countAt(s3b, id) === 0),
    '4c: 桩还在 ⇒ 再清一次照样恒 0（这份收益跨潜次不失效）',
  );
  L(`    4 割点：封 b ⇒ {${cutOff.join(',')}} 清空后 60 记时钟恒 0 · 不封则长回 · 跨潜次再清照样恒 0 ✓`);
}

// ============================================================
// §5 银矿节点：能力门 / 有限存量 / 采空持久 / 采空后被占据 / 可重新钉死（SPEC §12.1·改设计 B）
// ============================================================
//
// 改设计 B（作者 2026-07-25）把「补给点」和「出口」拆开了，本节钉的就是这条拆分：
//   **矿在入口的相邻节点**（不在入口）⇒ 采空的代价落在**那一格**，反馈回路仍在（你的开采让洞变难）；
//   **入口那台科技派留下的装置一直在运转** ⇒ 门口永远开着，「收工也要打门口那一场」整条作废。
{
  // (a) 没有 `mine` 能力 ⇒ 采不了（可读理由·数据驱动·不硬编码任何道具 id）。
  let noDrill = dive(freshState({ drill: false }));
  assert(acephalumNodeActions(noDrill)!.nodule === null, '5a: 站在**入口**上不该看得见矿点（矿在隔壁那一格）');
  noDrill = walkTo(noDrill, SILVER);
  const na = acephalumNodeActions(noDrill)!;
  assert(na.nodule != null, '5a: 站在银矿节点上应看得见矿点');
  assert(na.nodule!.blockedReason != null, '5a: 没有开岩工具时采集应不可用且给理由');
  const tried = mineSilverNodule(noDrill);
  assert(silverNoduleRemaining(pmapOf(tried)) === SILVER_NODULE_TOTAL, '5a: 被拒的采集不该动存量');
  assert(countInInventory(tried.run!.inventory, SILVER_NODULE_ITEM_ID) === 0, '5a: 被拒的采集不该发物');

  // (b) 有岩凿 ⇒ 采得动；一次拿走定量、存量真的减少。
  // 仓库里预放一台装置：(f) 要用**真实「行前装包」轨**把它背下水（不是往 run.inventory 里塞）。
  let s = walkTo(dive(freshState({ inhibitors: 1 })), SILVER);
  assert(silverNodeId(pmapOf(s).map, ENTRY) === SILVER, '5b: 前置——银矿节点＝入口的相邻节点（确定性口径）');
  assert(acephalumNodeActions(s)!.nodule!.blockedReason === null, '5b: 带岩凿应可采');
  const remain0 = silverNoduleRemaining(pmapOf(s));
  assert(remain0 === SILVER_NODULE_TOTAL, '5b: 首次进洞存量应是满的');
  s = mineSilverNodule(s);
  assert(
    countInInventory(s.run!.inventory, SILVER_NODULE_ITEM_ID) === SILVER_NODULE_PER_HARVEST,
    '5b: 一次采集应拿到定量',
  );
  assert(
    silverNoduleRemaining(pmapOf(s)) === remain0 - SILVER_NODULE_PER_HARVEST,
    '5b: 存量应相应减少（有限矿·不是刷子）',
  );
  assert(readAcephalumField(pmapOf(s)).silverDepleted === false, '5b: 一次没采空');

  // (c) 采空跨潜次持久：回港再进，存量续上次（不是每潜刷新）。
  const mid = silverNoduleRemaining(pmapOf(s));
  const s2 = walkTo(dive(toPort(s)), SILVER);
  assert(silverNoduleRemaining(pmapOf(s2)) === mid, '5c: 采过的量跨潜次持久（回港再进不刷新）');

  // (d) 采到定量 ⇒ 派生出「已采空」，且**跨潜次持久**。
  let s3 = s2;
  let picks = 1;
  for (let i = 0; i < 64 && silverNoduleRemaining(pmapOf(s3)) > 0; i++) {
    // 背包会被矿塞满 —— 每次采完清一下背包（本门测的是存量与持久化，不是背包账）。
    s3 = { ...s3, run: { ...s3.run!, inventory: [] } };
    s3 = mineSilverNodule(s3);
    picks++;
  }
  assert(silverNoduleRemaining(pmapOf(s3)) === 0, '5d: 反复采应能采空');
  assert(readAcephalumField(pmapOf(s3)).silverDepleted === true, '5d: 采空 ⇒ 派生态翻成 true（单写门 harvestSilverNodule）');
  const EXPECT_PICKS = Math.ceil(SILVER_NODULE_TOTAL / SILVER_NODULE_PER_HARVEST);
  assert(picks === EXPECT_PICKS, `5d: 采空应恰好 ${EXPECT_PICKS} 次（实际 ${picks}）`);

  // —— (d–f) 从这里起是**一条连续的真轨**：采空 → 出洞 → 再潜 → 走到那一格就开战 → 打赢 → 钉死它 → 再潜不再开战。
  //     手搓局面会跳过「到站遭遇 / 推进门」这条缝（2026-07-25 那个「采空后整个洞变砖」的 bug 就是这么漏过去的）。
  const s4 = dive(toPort(s3), [{ itemId: ACEPHALUM_INHIBITOR_ITEM_ID, qty: 1 }]);
  assert(readAcephalumField(pmapOf(s4)).silverDepleted === true, '5d: 采空跨潜次持久（不会自己长回来）');
  assert(
    countInInventory(s4.run!.inventory, ACEPHALUM_INHIBITOR_ITEM_ID) === 1,
    '5d: 那一台应走「行前装包」真轨背下水（不是被脚本塞进 run 背包的）',
  );

  // (e) 采空后**那一格会被占据**（它退回普通节点、也成了邻居的再生来源 ⇒ 整个洞因你的开采而变难），
  //     而**入口纹丝不动**——这正是改设计 B 与旧设计的分水岭。
  assert(
    countAt(s4, SILVER) === capAt(s4, SILVER) && capAt(s4, SILVER) > 0,
    '5e: 采空后银矿节点跨潜次回满（它不再享有「暂时干净」的资格·SPEC §12.1）',
  );
  assert(!isNodeClear(fieldOf(s4), SILVER), '5e: 采空后银矿节点真的会长菌');
  assert(isNodeClear(fieldOf(s4), ENTRY), '5e: **入口仍恒干净**（洞口那台装置一直在运转·改设计 B）');
  assert(s4.phase.kind !== 'combat', '5e: 起手不该开战——入口永远不会脏，「收工也要打门口那一场」整条作废');
  assert(!isAscentBlocked(s4.run!) && !isCombatAscentBlocked(s4), '5e: 站在干净的入口上随时能上浮（出口无条件）');
  assert(acephalumNodeActions(s4)!.nodule === null, '5e: 采空后矿点不再出现（那点银真的没了）');

  // (e2) **走进那一格就得打**（SPEC §5.1 到站遭遇）——采空的代价是一场真实的战斗，不是一句提示。
  let s5 = moveToNode(topUp(s4), SILVER);
  assert(s5.phase.kind === 'combat', '5e2: 走进被占据的银矿节点应自动开战（SPEC §5.1）');
  assert(
    acephalumEncounterNodeId((s5.phase as { combat: { encounterId: string } }).combat.encounterId) === SILVER,
    '5e2: 那一场应挂在**银矿节点**上（回写靠 encounterId 里编的 nodeId·别让它指错格）',
  );

  // (e3) **弃战上浮不给**（SPEC §9「离洞必须走回入口门户·回程要花代价」）。
  //      改设计 B 之后入口再也不会脏，这条缝在**入口**上复现不了 —— 但它在**任何别的 ascent_point** 上仍会裂开，
  //      故改在夹具的第二上浮口 `d` 上验：区域封口判据在 ascent_point 上恒 false，那正是它挡不住的那个洞。
  {
    let t = fightThrough(s5); // 先把银矿这一格清了，才走得动（推进门）
    t = walkFighting(t, 'c'); // 沿途每一格都是打出来的（这张图是真脏的·不是造出来的局面）
    setCount(t, DEEP_EXIT, 2);
    t = moveToNode(topUp(t), DEEP_EXIT);
    assert(t.phase.kind === 'combat', '5e3: 前置——走进有菌的第二上浮口应开战');
    assert(!isAscentBlocked(t.run!), '5e3: 第二上浮口是 ascent_point ⇒ 区域封口判据在这儿恒 false（这就是那个洞）');
    assert(isCombatAscentBlocked(t), '5e3: 脚下这一场打完之前，战斗里不该给「弃战上浮」（SPEC §9）');
    const cleared = fightThrough(t);
    assert(isNodeClear(fieldOf(cleared), DEEP_EXIT), '5e3: 打赢后该格归 0（战斗回写·车道④）');
    assert(!isCombatAscentBlocked(cleared), '5e3: 打穿之后同一格立刻能上浮 —— 这就是「不会锁死」的可执行形式');
  }

  // (f) 采空后可以**花一台装置把那一格重新钉死**（采空是代价、不是绝路·SPEC §12.1 最后一行）。
  s5 = fightThrough(s5);
  assert(isNodeClear(fieldOf(s5), SILVER), '5f: 打赢后银矿节点归 0');
  const acts = acephalumNodeActions(s5)!;
  assert(acts.installBlockedReason === null, '5f: 采空 + 清干净后，银矿节点应可以装装置（SPEC §12.1 最后一行）');
  s5 = installInhibitor(s5);
  assert(sealedOf(s5).includes(SILVER), '5f: 银矿节点应能被真正 seal');
  const s6 = dive(toPort(s5));
  assert(countAt(s6, SILVER) === 0, '5f: 钉死后的银矿节点跨潜次恒 0（那一格重新变安全·代价是一台装置）');
  L(
    `    5 银矿节点（${SILVER}·入口的相邻节点）：能力门 ✓ · ${SILVER_NODULE_TOTAL} 块 / 每次 ${SILVER_NODULE_PER_HARVEST} 块 ⇒ ${EXPECT_PICKS} 次采空 ✓ · ` +
      '采空持久 ✓ · 采空后被占据而入口纹丝不动 ✓ · 走进去真开战 ✓ · 弃战上浮在第二上浮口上被挡 ✓ · 可花一台重新钉死 ✓',
  );
}

// ============================================================
// §6 总闸门：银存量 ＝ 玩家总共造得出几台（SPEC §14.2 / §6.1·改设计 A「1 块银 = 1 台」）
// ============================================================
{
  const cost = INHIBITOR!.assembleCost;
  assert(cost != null, '6: 抑菌装置必须登记港口组装账单（SPEC §6.1「洞内材料 + 港口组装」）');
  // ⚠ 旧版这里断言「组装不该要钱」——那是**已被作者推翻的设计前提**（2026-07-25 改设计 A：账单加了金币）。
  //   现在钉的是**翻过来的那一条**：钱可以有，但它**不许成为闸门**——金币赚得到，银采一次少一块。
  assert((cost!.gold ?? 0) >= 0, '6: 账单里的金币项应是合法数值');
  assert(
    cost!.unlockFlag != null && cost!.unlockFlag.length > 0,
    '6: 组装必须有解锁门（改设计 A：拿图纸 → 找 Otto 谈 → 才造得出·没有它「第一潜纯侦察」就不成立）',
  );
  // —— 配方形状：**两件不同的料**（SPEC §6.1「洞内材料 + **另需银结核**」）——
  // 这是整条 §12.1 经济学成立的前提，故先钉形状再钉算式。洞内料（菌团掉的）随洞再生、要多少有多少；
  // 银只在洞里那处矿点产、存量有限、采空后那一格会被占据 ⇒ **只有它是「总共造得出几台」的闸门**。
  assert(
    (SILVER_NODULE_ITEM_ID as string) !== (LEGION_DROP_ITEM_ID as string),
    '6: 银与菌团掉落料**必须是两件不同的料**——同 id ⇒ 磨菌团就能无限攒料，「银存量＝装置总数的唯一闸门」塌掉（SPEC §12.1）',
  );
  const need = cost!.materials.find((m) => m.itemId === SILVER_NODULE_ITEM_ID);
  const slimeNeed = cost!.materials.find((m) => m.itemId === LEGION_DROP_ITEM_ID);
  assert(
    need != null && slimeNeed != null && cost!.materials.length === 2,
    `6: 配方应恰为「洞内料 ${LEGION_DROP_ITEM_ID} ＋ 银 ${SILVER_NODULE_ITEM_ID}」两件`,
  );
  assert(need!.qty === 1, '6: **1 块银 = 1 台**（改设计 A 作者拍）⇒ 可造台数 ≡ 银存量，配方侧不许有第二个隐性除数');
  // 三体型菌团**都不该**掉银（否则闸门从另一头漏）。读的是真数据（enemies/acephalum.json）。
  for (const id of ['enemy.acephalum_legion_s', 'enemy.acephalum_legion_m', 'enemy.acephalum_legion_l']) {
    const drops = (getEnemyDef(id)?.loot?.guaranteed ?? []).map((g) => g.itemId);
    assert(drops.includes(LEGION_DROP_ITEM_ID), `6: ${id} 应掉洞内料 ${LEGION_DROP_ITEM_ID}（SPEC §6.1「菌团身上取料」）`);
    assert(
      !drops.includes(SILVER_NODULE_ITEM_ID),
      `6: ${id} **不该**掉银——菌团无限再生，掉银等于把闸门拆了（SPEC §12.1）`,
    );
  }

  // **闸门算式**：银总存量 ÷ 每台需求（＝1）＝这个洞总共供得起几台装置。
  const GATE = Math.floor(SILVER_NODULE_TOTAL / need!.qty);
  assert(
    GATE >= 2 && GATE <= 12,
    `6: 银存量应换算出一个**有限且合理**的台数（${SILVER_NODULE_TOTAL} ÷ ${need!.qty} = ${GATE}）——太少解不开割点题、太多则「装哪 k 个」的取舍消失`,
  );
  assert(
    GATE > Math.floor(RUN_CARRY_WEIGHT / UNIT_WEIGHT),
    `6: 总闸门（${GATE} 台）应大于单潜次背得下的量（${MAX_FIT} 台）——否则「多潜几次攒装置」这条路不成立`,
  );

  // 真跑一遍港口组装：**洞内料与金币都管够**（前者随洞再生、后者赚得到），银只给这个洞的全部存量
  // ⇒ 看它究竟造得出几台（不是纸上算术）。造出来恰好是 GATE ＝「银是唯一闸门」的实测证明。
  const PLENTY = GATE * slimeNeed!.qty * 10;
  const RICH = (cost!.gold ?? 0) * GATE * 10 + 1000;
  let s: GameState = freshState({ ore: SILVER_NODULE_TOTAL, slime: PLENTY, gold: RICH });
  s = assembleItem(s, ACEPHALUM_INHIBITOR_ITEM_ID, 99);
  const made = countInInventory(s.profile.inventory, ACEPHALUM_INHIBITOR_ITEM_ID);
  assert(made === GATE, `6: 洞内料与钱管够时，一洞的银存量应恰好组装出 ${GATE} 台（实际 ${made}）——闸门只有银那一件`);
  assert(
    countInInventory(s.profile.inventory, SILVER_NODULE_ITEM_ID) === SILVER_NODULE_TOTAL - GATE * need!.qty,
    '6: 组装应按账单扣银（余料留仓库）',
  );
  assert(
    countInInventory(s.profile.inventory, LEGION_DROP_ITEM_ID) === PLENTY - GATE * slimeNeed!.qty,
    '6: 组装应按账单扣洞内料',
  );
  assert(s.profile.bankedGold === RICH - GATE * (cost!.gold ?? 0), '6: 组装应按账单扣金币（改设计 A 起账单要钱）');
  // 反向非空对照①：洞内料与钱给到天上、银一块都没有 ⇒ **一台都造不出来**（闸门确实卡在银上）。
  const noOre = assembleItem(freshState({ slime: PLENTY, gold: RICH }), ACEPHALUM_INHIBITOR_ITEM_ID, 99);
  assert(
    countInInventory(noOre.profile.inventory, ACEPHALUM_INHIBITOR_ITEM_ID) === 0,
    '6: 只有洞内料（磨菌团磨到天亮）**一台也造不出来**——SPEC §12.1「你必须花掉那点银才有进度」',
  );
  // 反向非空对照②：**料齐钱够但没找 Otto 谈过 ⇒ 一台都造不出来**（改设计 A 的解锁链·第一潜必然纯侦察）。
  const locked = freshState({ ore: SILVER_NODULE_TOTAL, slime: PLENTY, gold: RICH, unlocked: false });
  const lockedDry = canAssembleItem(locked.profile.inventory, locked.profile.bankedGold, ACEPHALUM_INHIBITOR_ITEM_ID, locked.profile.flags);
  assert(lockedDry.ok === false && lockedDry.reason === 'locked', '6: 没谈过 Otto ⇒ 组装应报「未解锁」而不是缺料');
  assert(
    countInInventory(assembleItem(locked, ACEPHALUM_INHIBITOR_ITEM_ID, 99).profile.inventory, ACEPHALUM_INHIBITOR_ITEM_ID) === 0,
    '6: 没解锁时强行调用也造不出来（解锁门在 assembleItem 内复用·不是只藏了 UI 入口）',
  );
  const dry = canAssembleItem(s.profile.inventory, s.profile.bankedGold, ACEPHALUM_INHIBITOR_ITEM_ID, s.profile.flags);
  assert(dry.ok === false && dry.reason === 'notEnoughMaterials', '6: 料用尽后组装应报「缺料」而不是静默造出来');
  const noop = assembleItem(s, ACEPHALUM_INHIBITOR_ITEM_ID, 1);
  assert(noop === s, '6: 造不出来时应原样 no-op（同 craftEquipment 容错口径）');

  // 零回归：没登记账单的道具走这条路径必须原样返回（新路径不该漏到别的道具头上）。
  assert(getItemDef('item.med_kit')?.assembleCost === undefined, '6: 前置——急救包没有组装账单');
  const base = freshState();
  assert(assembleItem(base, 'item.med_kit', 1) === base, '6: 无组装账单的道具 ⇒ assembleItem 原样 no-op');
  L(
    `    6 总闸门：银 ${SILVER_NODULE_TOTAL} 块 ÷ ${need!.qty} 块/台 = **${GATE} 台**（> 单潜次 ${MAX_FIT} 台 ⇒ 攒装置要多潜几次）· ` +
      `港口组装实测同值 ✓ · 没解锁 flag ⇒ 一台都造不出 ✓ · 金币 ${cost!.gold ?? 0}/台 但买不穿闸门 ✓`,
  );
}

// ============================================================
// §7 起手落点也是一次「到站」（SPEC §5.1·`dive-start.ts::startDive` 那条分支的**唯一正向覆盖**）
// ============================================================
//
// 到站开战有**两个**调用点：① `dive-move.ts::moveToNode` 的到站分发（§5e2 / endgame §5e 跑的是这条）；
// ② `dive-start.ts::startDive` 的起手落点。②**在真实地图上恒不触发**——改设计 B 之后洞口那台预置装置让
// 入口永久干净，而真实图的起手落点恒是入口 ⇒ 那条分支现在删掉都不会有任何门变红（2026-07-25 复审揪出）。
// 它却是「洞变砖」（起手那一格有菌 ⇒ 开不了战 ⇒ 推进门又不让走 ⇒ 一潜什么都做不了）这一类静默 bug 的
// 唯一看门人。本节因此**手搭一个起手落点在非入口上的夹具**，把那条分支正着测一次。
//
// 手法：`portals` 里的 entrance 仍是 `entry`（⇒ `entryNodeId` / 入口预置装置 / 银矿解析全部不受影响），
// 只把**图的 `startNodeId`** 挪到 `b`（openwater 轨的起手节点＝`persistent.map.startNodeId`·见
// `dive-start.ts::startDiveIntoPersistent` 第 2 步）。这是真轨：`startDiveFromPoi` → 一路到 `startDive`。
{
  // (a) 起手落在**有菌**的非入口节点 ⇒ 下潜当场开战。
  const s0 = freshState();
  const pm = pmapOf(s0);
  pm.map = { ...pm.map, startNodeId: 'b' };
  const s = dive(s0);
  assert(s.run!.currentNodeId === 'b', '7a: 前置——起手落点应是手搭的 b（非入口门户）');
  assert(entryNodeId(pmapOf(s)) === ENTRY, '7a: 前置——入口门户仍由 portals 定（挪的只是起手落点）');
  assert(countAt(s, 'b') > 0, '7a: 前置——首次进洞 b 应满上限（否则下一条是空断言）');
  assert(
    s.phase.kind === 'combat',
    '7a: **起手落点脚下有菌 ⇒ 下潜当场开战**（否则那一团永远开不了战、推进门又不让走＝整个洞变砖）',
  );
  assert(
    acephalumEncounterNodeId((s.phase as { combat: { encounterId: string } }).combat.encounterId) === 'b',
    '7a: 那一场应挂在**起手落点**上（回写靠 encounterId 里编的 nodeId）',
  );

  // (b) 非空对照：同一条路径、起手落点换成**干净**的银矿节点（银未采空 ⇒ 派生干净）⇒ 起手不开战。
  //     没有这一条，7a 可能只是「起手恒开战」的假绿。
  const c0 = freshState();
  const cpm = pmapOf(c0);
  cpm.map = { ...cpm.map, startNodeId: SILVER };
  const c = dive(c0);
  assert(c.run!.currentNodeId === SILVER, '7b: 前置——起手落点应是银矿节点');
  assert(isNodeClear(fieldOf(c), SILVER), '7b: 前置——银未采空 ⇒ 那一格恒干净');
  assert(c.phase.kind !== 'combat', '7b: 非空对照——起手落点干净就不该开战（起手遭遇不是无条件的）');
  L('    7 起手落点：落在有菌的非入口格 ⇒ 下潜当场开战（挂对节点）· 落在干净格则不开战（非空对照）✓');
}

pt.done();
