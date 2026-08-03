// 菌势 boss 通行层不变量门（The Host·SPEC docs/spec/深海回响_菌势boss_SPEC.md §4/§5/§9·车道④）
//
// 车道③ 的 `playthrough-acephalum-field` 钉的是**场态数学**（纯函数：再生、上限、隔离、落点决策）。
// 本门钉的是**接线**——同一套数学有没有真的挂在一局游戏上。两者不重叠，缺谁都能悄悄坏：
// 决策函数全绿、而 `finalizeFlee` 忘了回写 `currentNodeId`，玩家照样能站在原地「逃跑」。
//
// 所以本门**从真引擎驱动**（`startDiveFromPoi` → `moveToNode` → `startCombat`/`applyPlayerAction`
// → `finalizeVictory`/`finalizeFlee` → `executeAscent`），只用引擎公开入口，不手搓 phase：
//
//   §1 推进门（SPEC §5.1）——脚下没清干净就走不动（**且不收费**：不扣氧、不 tick 回合），理由可读；
//                            清干净后**任意**相邻节点都去得（不限方向不限深浅）。
//   §2 移动时钟（SPEC §4）——恰好每 3 个**移动**回合长一次；走 2 步一动不动（非空对照：第 3 步真的长了）。
//   §3 逃跑落点（SPEC §5.2.1）——落到来时节点；来时节点长回来后落到离入口更近者；候选为空时**逃跑不可用**
//                               （灰按钮 + 理由，不是报错也不是静默失败）；随机游走模糊测试：逃跑**从不**
//                               把玩家送进未清理节点。
//   §4 出洞（SPEC §9）——洞内非入口节点上浮不了，入口可以；**「凿穿洞顶」的失保 emergency 在本 zone 关掉**
//                        （带非空对照：同一颗失保按钮在蓝洞 maze 上仍照常生效 ⇒ 关的是本 zone 不是全局）。
//   §5 战斗收束回写（SPEC §5.1/§5.2）——打赢归 0；没打完就逃＝回写**存活单位数**（不是清空、也不是原值）。
//   §7 声呐报感染（SPEC §8）——ping 之后标记层的**红点集 ≡ count>0 的节点集**（逐节点相等·真从 SSR 出来的
//       标记里读）；只报有没有、不报数量（同一批节点团数 1→cap 标记层逐字节不变）；**快照语义**（走三步让洞
//       真的长了 ⇒ 活读数变而红点不变，重新 ping 才刷新）；已钉住画方框不画红点；非菌势 zone 一个新元素都不出。
//
// 夹具**刻意不碰 `src/data/zones*`**（真实落点属车道⑥）：门自己往 `ZONES` 注册表里塞一条 acephalum zone +
// 一个 seaEntry POI，走与真实落点完全相同的持久下潜轨（`getPersistentTarget` → `startDiveIntoPersistent`）。
// ⇒ 顺带钉住一条对车道⑥ 的**硬前置**：菌势 zone 必须是持久 dive-target，否则感染态无处可挂、整只 boss 空转。
//
// 跑法： npx tsx scripts/playthrough-acephalum-traverse.ts

import type { ChartPoi, DiveMap, GameState, PersistentDiveMap, ZoneDef } from '../src/types';
import { ZONES } from '../src/engine/zones';
import { createInitialGameState, createNewRun } from '../src/engine/state';
import { startDive, startDiveFromPoi } from '../src/engine/dive-start';
import { moveToNode } from '../src/engine/dive-move';
import { applyPlayerAction, checkActionAvailability, listAvailableActions, startCombat } from '../src/engine/combat';
import { executeAscent, isAscentBlocked, resolveAscent } from '../src/engine/ascent';
import { hopField } from '../src/engine/graph';
import {
  REGROW_EVERY_STEPS,
  acephalumClearedFlag,
  buildAcephalumEncounter,
  entryNodeId,
  harvestSilverNodule,
  isNodeClear,
  mapDepthSpan,
  readAcephalumField,
  sealNode,
  silverNodeId,
  silverNoduleRemaining,
  stepsUntilRegrow,
  type InfestationMap,
} from '../src/engine/acephalum';
import { acephalumFleeBlockedReason, acephalumMoveBlockReason, acephalumNodeActions } from '../src/engine/acephalum-run';
import { pingSonar } from '../src/engine/dive-sensors';
// §7 的两个被测对象：数据源（纯函数）+ 真渲染（SSR·证明数据源确实接进了标记层，而不是只有函数对）。
import { acephalumSonarMarks, sonarInfestedSnapshot } from '../src/ui/sonarAcephalum';
import { SonarScanPanel } from '../src/ui/SonarScanPanel';
// §8 的被测对象：节点选择面（移动时钟的显示位·E5）。
import { NodeSelectView } from '../src/ui/NodeSelectView';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { makeHarness, type PtAssert } from './lib/pt';

const pt = makeHarness('菌势 boss 通行层（菌势boss SPEC §4/§5/§9）');
const { L } = pt;
const assert: PtAssert = pt.assert;

// ============================================================
// 夹具（zone + 持久 POI·全部脚本内构造·不碰 src/data）
// ============================================================

const ZONE_ID = 'zone.acephalum_traverse_fixture';
const MAP_ID = 'sea.acephalum_traverse_fixture';
/** 深度窗刻意够宽（200m）：`nodeCap` 按洞内相对深度归一化 ⇒ 宽窗才有真梯度，深处节点能长到 >1 团（§5 要用）。 */
const ZONE: ZoneDef = {
  id: ZONE_ID,
  name: '菌势试洞',
  mapShape: 'acephalum',
  depthRange: [300, 500],
  canFreeAscend: false,
  layerCount: 8,
} as unknown as ZoneDef;
ZONES.set(ZONE_ID, ZONE);

const POI: ChartPoi = {
  id: 'poi.acephalum_traverse_fixture',
  zoneId: ZONE_ID,
  name: '洞口',
  blurb: '',
  distance: 0,
  persistent: true,
  seaEntry: { seaId: MAP_ID },
} as unknown as ChartPoi;

/**
 * 每个行动前把体/氧灌满（**并抬高上限**）：本门测的是**通行语义**，不是资源账。
 * 200m 深度窗里一次深跳要 tick 几十回合、一场超大菌团要落 10 次判定——照真实氧瓶跑，门会淹死在
 * 「氧气耗尽」上，测不到任何通行不变量。氧气经济属 SPEC §9 与平衡侧（`playthrough-scenarios` / 试玩），
 * 不在这条门的射程内。
 */
function topUp(s: GameState): GameState {
  const run = s.run;
  assert(run != null, 'topUp：run 不该在本门中途消失（意外死亡 / 结算 ⇒ 上一步的断言写错了）');
  const BIG = 9999;
  return {
    ...s,
    run: {
      ...run!,
      oxygenMax: BIG,
      staminaMax: BIG,
      stats: { ...run!.stats, stamina: BIG, oxygen: BIG, nitrogen: 0 },
    },
  };
}

const pmapOf = (s: GameState): PersistentDiveMap => s.profile.diveMaps.get(MAP_ID)!;
const fieldOf = (s: GameState): InfestationMap => readAcephalumField(pmapOf(s)).infestation;
const countAt = (s: GameState, id: string): number => fieldOf(s)[id]?.count ?? 0;
const nbrs = (map: DiveMap, id: string): string[] => [...map.nodes[id].connectsTo].sort();

/** 就地改写持久感染态（门在造局面·走的是与 `sealNode`/回写同一个字段·不绕过读点口径）。 */
function setCount(s: GameState, id: string, count: number): void {
  const pmap = pmapOf(s);
  const f = readAcephalumField(pmap).infestation;
  pmap.infestation = { ...f, [id]: { cap: f[id]?.cap ?? Math.max(1, count), count } };
}
/** 全图清零：造「一张走得动的图」用，配合单点播种做非空对照。（入口那一格本来就恒 0·改设计 B。） */
function clearAll(s: GameState): void {
  const pmap = pmapOf(s);
  const f = readAcephalumField(pmap).infestation;
  const out: InfestationMap = {};
  for (const [id, cell] of Object.entries(f)) out[id] = { ...cell, count: 0 };
  pmap.infestation = out;
}
const totalCount = (s: GameState): number =>
  Object.values(fieldOf(s)).reduce((a, c) => a + c.count, 0);

/** 沿最短路一步步真走（每步都过 `moveToNode`·图必须已清干净，否则会撞进战斗——由调用方保证）。 */
function walkTo(s: GameState, map: DiveMap, dest: string): GameState {
  let cur = s;
  for (let guard = 0; guard < 64 && cur.run!.currentNodeId !== dest; guard++) {
    const from = cur.run!.currentNodeId!;
    const toDest = hopField(map, [dest]);
    const step = nbrs(map, from).reduce((best, v) =>
      (toDest[v] ?? Infinity) < (toDest[best] ?? Infinity) ? v : best,
    );
    cur = moveToNode(topUp(cur), step);
    assert(cur.run != null, `walkTo：走向 ${step} 时 run 消失了（死亡 / 结算·图应已清空且氧已补满）`);
    assert(cur.run!.currentNodeId === step, `walkTo：应走到 ${step}（实际 ${cur.run!.currentNodeId}）`);
  }
  assert(cur.run!.currentNodeId === dest, `walkTo：应抵达 ${dest}`);
  return cur;
}

/** 打到分出结果（胜/逃/败）。`maxKills` 给「只杀掉 N 只就停手」用（验存活数回写）。 */
function fightUntil(s: GameState, stop: (st: GameState) => boolean): GameState {
  let cur = s;
  for (let i = 0; i < 200 && cur.phase.kind === 'combat' && !stop(cur); i++) {
    cur = applyPlayerAction(topUp(cur), 'action.knife_slash').state;
  }
  return cur;
}
const aliveCount = (s: GameState): number =>
  s.phase.kind === 'combat' ? s.phase.combat.enemies.filter((e) => e.hp > 0).length : 0;

/** 掷到脱战成功为止（菌团不还手 ⇒ 失败只是白付一次氧·SPEC §1.2·循环安全）。 */
function fleeUntilOut(s: GameState): GameState {
  let cur = s;
  for (let i = 0; i < 60 && cur.phase.kind === 'combat'; i++) {
    cur = applyPlayerAction(topUp(cur), 'action.flee').state;
  }
  assert(cur.phase.kind !== 'combat', '脱战：60 次掷骰内应已成功（菌团不还手·循环安全）');
  return cur;
}

// ============================================================
// §0 前置：真持久轨落地
// ============================================================

const s0 = startDiveFromPoi(createInitialGameState(), POI);
assert(s0.run != null && s0.run.map != null, '0: 应成功起潜（夹具 zone/POI 有效）');
const MAP = s0.run!.map!;
const PMAP = pmapOf(s0);
assert(PMAP != null, '0: seaEntry POI 应把图冻结进 profile.diveMaps（车道⑥ 必须绑持久 target·否则感染态无处可挂）');
assert(s0.run!.diveMapId === MAP_ID, '0: run.diveMapId 应＝持久图 id');
const ENTRY = entryNodeId(PMAP);
assert(ENTRY === MAP.startNodeId && s0.run!.currentNodeId === ENTRY, '0: 起手应站在唯一入口门户上');
assert(isNodeClear(fieldOf(s0), ENTRY), '0: 入口那台预置装置 ⇒ 入口永久恒干净（改设计 B）');
const SILVER = silverNodeId(MAP, ENTRY) as string;
assert(
  !!SILVER && nbrs(MAP, ENTRY).includes(SILVER),
  '0: 银矿节点必须是**入口的相邻节点**（SPEC §12.1·改设计 B 从入口挪到第二节点）',
);
assert(isNodeClear(fieldOf(s0), SILVER), '0: 银未采空 ⇒ 银矿节点也恒干净');
assert(totalCount(s0) > 0, '0: 首次进洞其余节点应满上限（SPEC §6.2 与首潜同源）');
const HOPS = hopField(MAP, [ENTRY]);
/** 本图的深度跨度——体型分布按**洞内相对深度**分档（acephalum.ts::compositionFor 档头）⇒ 建遭遇要带上它。 */
const SPAN = mapDepthSpan(MAP);
L(`  0 持久轨：${Object.keys(MAP.nodes).length} 节点 · 入口 ${ENTRY} · 初始总菌团 ${totalCount(s0)} ✓`);

// ============================================================
// §1 推进门（SPEC §5.1）
// ============================================================
{
  // (a) 脚下有菌 ⇒ 走不动、给理由、**且不收费**（被堵住不该扣氧/tick 回合）。
  //     造局面挑**银矿节点**而不是入口：改设计 B 之后入口那一格永远不会脏（洞口那台预置装置一直在运转），
  //     会失守的是银采空之后的这一格 ⇒ 断言要落在真会发生的那个节点上。
  clearAll(s0);
  const stuck = walkTo(topUp(s0), MAP, SILVER);
  setCount(stuck, SILVER, 2);
  const firstHop = nbrs(MAP, SILVER).find((v) => v !== ENTRY) ?? ENTRY;
  const stepsBefore = stuck.run!.acephalumSteps ?? 0;
  const reason = acephalumMoveBlockReason(stuck);
  assert(reason != null && reason.includes('2'), `1a: 应给出可读理由并报出剩余团数（实际 ${reason}）`);
  const blockedTry = moveToNode(stuck, firstHop);
  assert(blockedTry.run!.currentNodeId === SILVER, '1a: 未清干净 ⇒ moveToNode 必须原地不动');
  assert(
    blockedTry.run!.stats.oxygen === stuck.run!.stats.oxygen && blockedTry.run!.turn === stuck.run!.turn,
    '1a: 被挡的移动不该扣氧、不该 tick 回合（拒绝发生在过渡之前）',
  );
  assert(
    blockedTry.log[blockedTry.log.length - 1]?.text === reason,
    '1a: 拒绝应写进日志（不是静默失败）',
  );
  assert((blockedTry.run!.acephalumSteps ?? 0) === stepsBefore, '1a: 被挡的移动不推进再生时钟');
  setCount(stuck, SILVER, 0);
  L('    1a 未清空 ⇒ 走不动 · 理由可读含团数 · 零收费 · 零时钟（在银矿节点上验·入口永不会脏）✓');

  // (b) 清干净后 ⇒ **任意**相邻节点都去得（不限方向不限深浅）。
  clearAll(s0);
  const snapshot = pmapOf(s0).infestation;
  // 选一个上下都有邻居的节点，才谈得上「不限深浅」。
  const mid = Object.keys(MAP.nodes).find((id) => {
    const ns = nbrs(MAP, id);
    return (
      id !== ENTRY &&
      ns.some((v) => MAP.nodes[v].depth < MAP.nodes[id].depth) &&
      ns.some((v) => MAP.nodes[v].depth > MAP.nodes[id].depth)
    );
  });
  assert(mid != null, '1b: 图上应存在「既有更浅邻居又有更深邻居」的节点（双向连通·SPEC §5.1）');
  const sMid = walkTo(s0, MAP, mid!);
  for (const nb of nbrs(MAP, mid!)) {
    pmapOf(s0).infestation = snapshot; // 每次从同一张干净场态出发
    const moved = moveToNode(topUp(sMid), nb);
    assert(moved.run!.currentNodeId === nb, `1b: 清空后应能去任意相邻节点（${mid}→${nb} 失败）`);
  }
  pmapOf(s0).infestation = snapshot;
  const ds = nbrs(MAP, mid!).map((v) => MAP.nodes[v].depth - MAP.nodes[mid!].depth);
  assert(ds.some((d) => d < 0) && ds.some((d) => d > 0), '1b: 该组邻居应同时含更浅与更深（不限深浅确已被覆盖）');
  L(`    1b 清空后 ${mid} 的全部 ${ds.length} 个邻居均可达（含更浅 ${ds.filter((d) => d < 0).length} / 更深 ${ds.filter((d) => d > 0).length}）✓`);

  // (c) 目标有菌 ⇒ 自动进战斗，且遭遇是**按该节点当前菌团数**动态生成的。
  const target = nbrs(MAP, mid!)[0];
  setCount(s0, target, 3);
  const fought = moveToNode(topUp(sMid), target);
  assert(fought.phase.kind === 'combat', '1c: 目标节点有菌 ⇒ 自动进入战斗');
  assert(fought.run!.currentNodeId === target, '1c: 战斗发生在**目标节点上**（人已经进去了）');
  assert(
    fought.phase.kind === 'combat' && fought.phase.combat.enemies.length === 3,
    '1c: 遭遇规模应＝该节点菌团数（一团＝一个可战斗单位·SPEC §2）',
  );
  clearAll(s0);
  L('    1c 目标有菌 ⇒ 自动开战 · 单位数＝菌团数 ✓');
}

// ============================================================
// §2 移动时钟：恰好每 3 个移动回合长一次（SPEC §4）
// ============================================================
{
  clearAll(s0);
  // 播一个远离入口的种子（hop ≥ 3）：它的邻居会长，而入口那一带（hop ≤ 2）不会 ⇒ 来回踱步不会撞进战斗。
  const seed = Object.keys(MAP.nodes)
    .filter((id) => (HOPS[id] ?? 0) >= 3)
    .sort((a, b) => (HOPS[b] ?? 0) - (HOPS[a] ?? 0))[0];
  assert(seed != null, '2: 图应有 hop≥3 的节点（15–25 节点的洞·SPEC §7.1）');
  setCount(s0, seed, fieldOf(s0)[seed].cap);
  const before = totalCount(s0);

  const near = nbrs(MAP, ENTRY)[0];
  let s = topUp(s0);
  s = moveToNode(s, near); // 步 1
  assert((s.run!.acephalumSteps ?? 0) === 1 && s.run!.prevNodeId === ENTRY, '2: 步1 应记步 + 写来时节点');
  assert(totalCount(s) === before, '2: 走 1 步不该长');
  s = moveToNode(topUp(s), ENTRY); // 步 2
  assert((s.run!.acephalumSteps ?? 0) === 2 && s.run!.prevNodeId === near, '2: 步2 应记步 + 来时节点跟着换');
  assert(totalCount(s) === before, `2: 走 2 步不该长（REGROW_EVERY_STEPS=${REGROW_EVERY_STEPS}）`);
  s = moveToNode(topUp(s), near); // 步 3 → 触发
  assert((s.run!.acephalumSteps ?? 0) === 3, '2: 步3 应记步');
  const after = totalCount(s);
  assert(after > before, '2: 走满 3 步应长一次（非空对照：确认它真的会长·不是恒 0）');
  const grown = nbrs(MAP, seed).filter((v) => countAt(s, v) > 0);
  assert(grown.length > 0, '2: 长出来的应该是**种子的邻居**（再生按邻居菌团数算·SPEC §4）');
  // 再走 2 步仍停在这次的结果上（时钟不是「每步都长一点」）。
  const at3 = totalCount(s);
  s = moveToNode(topUp(s), ENTRY);
  s = moveToNode(topUp(s), near);
  assert((s.run!.acephalumSteps ?? 0) === 5 && totalCount(s) === at3, '2: 第 4/5 步不该再长（周期恰好 3）');
  L(`    2 时钟：2 步不动（${before}）· 第 3 步长到 ${after}（种子邻居 ${grown.length} 处）· 4/5 步仍 ${at3} ✓`);
}

// ============================================================
// §3 逃跑落点（SPEC §5.2.1）
// ============================================================
{
  clearAll(s0);
  // 找一个「有 ≥2 个邻居、且其中一个严格离入口更近」的战场 C（否则第 2 优先级没得比）。
  const C = Object.keys(MAP.nodes).find((id) => {
    const ns = nbrs(MAP, id);
    return id !== ENTRY && ns.length >= 2 && new Set(ns.map((v) => HOPS[v] ?? 0)).size >= 2;
  });
  assert(C != null, '3: 图上应有「邻居到入口跳数不全相等」的节点');
  const ns = nbrs(MAP, C!);
  const nearer = ns.reduce((a, b) => ((HOPS[a] ?? 0) <= (HOPS[b] ?? 0) ? a : b));
  const farther = ns.reduce((a, b) => ((HOPS[a] ?? 0) >= (HOPS[b] ?? 0) ? a : b));

  // ① 落到**来时节点**：从 farther 进 C（farther 比 nearer 离入口远 ⇒ 若只按第 2 条会落 nearer，落 farther 才证明第 1 条生效）。
  let s = walkTo(topUp(s0), MAP, farther);
  setCount(s, C!, 3);
  const beforeFight = countAt(s, C!);
  s = moveToNode(topUp(s), C!);
  assert(s.phase.kind === 'combat' && s.run!.prevNodeId === farther, '3①: 应在 C 开战且来时节点＝farther');
  assert(acephalumFleeBlockedReason(s) === null, '3①: 有已清理邻居 ⇒ 逃跑可用');
  // 先杀掉恰好一只，再逃 —— 验「回写存活单位数」而不是清空 / 原值不动（§5 的一半在这儿一并钉了）。
  const alive0 = aliveCount(s);
  s = fightUntil(s, (st) => aliveCount(st) === alive0 - 1);
  assert(s.phase.kind === 'combat' && aliveCount(s) === alive0 - 1, '3①: 应恰好打死一只后停手');
  s = fleeUntilOut(s);
  assert(s.run!.currentNodeId === farther, `3①: 逃跑应落到来时节点 ${farther}（实际 ${s.run!.currentNodeId}）`);
  assert(s.run!.currentDepth === MAP.nodes[farther].depth, '3①: 落点深度必须跟着换（否则氮/上浮全算错）');
  assert(s.run!.prevNodeId === C, '3①: 落点的「来时节点」＝你刚退出来的那一格');
  assert(
    countAt(s, C!) === alive0 - 1 && countAt(s, C!) === beforeFight - 1,
    `3①: 未清空就逃 ⇒ 回写**存活单位数**（应 ${alive0 - 1}·实际 ${countAt(s, C!)}）`,
  );
  L(`    3① 落到来时节点 ${farther} · 深度跟随 · 存活数 ${countAt(s, C!)} 回写 ✓`);

  // ② 来时节点**长回来了** ⇒ 自动落到离入口更近者（这正是「退路会长回来」在逃跑侧的样子）。
  setCount(s, farther, 2); // 来时那格长回来了
  setCount(s, C!, 3);
  setCount(s, nearer, 0);
  let s2: GameState = {
    ...s,
    run: { ...s.run!, currentNodeId: C!, currentDepth: MAP.nodes[C!].depth, prevNodeId: farther },
  };
  s2 = startCombat(s2, buildAcephalumEncounter(C!, 3, MAP.nodes[C!].depth, SPAN)!);
  assert(s2.phase.kind === 'combat', '3②: 应重新开战');
  s2 = fleeUntilOut(s2);
  assert(
    s2.run!.currentNodeId === nearer,
    `3②: 来时节点已长回 ⇒ 应落到离入口更近的 ${nearer}（实际 ${s2.run!.currentNodeId}）`,
  );
  assert((HOPS[nearer] ?? 0) < (HOPS[farther] ?? 0), '3②: 前置——nearer 确实离入口更近');
  L(`    3② 来时节点长回 ⇒ 落到离入口更近的 ${nearer}（hop ${HOPS[nearer]} < ${HOPS[farther]}）✓`);

  // ③ 候选为空 ⇒ 逃跑**不可用**（灰按钮 + 理由），不是报错、不是静默失败。
  //    造局面要挑一个**邻居里没有入口**的战场：改设计 B 之后入口恒干净（洞口那台预置装置）⇒ 它永远是一个
  //    合法落点，挨着入口的格子根本堵不死。银矿节点同理（未采空时恒干净），故先把银真采空——那也正是
  //    SPEC §12.1 的反馈回路：你把那点银挖走之后，连它都会变成堵路的一格。
  const pmap = pmapOf(s0);
  for (let i = 0; i < 64 && silverNoduleRemaining(pmap) > 0; i++) harvestSilverNodule(pmap);
  assert(silverNoduleRemaining(pmap) === 0, '3③: 前置——银应已采空（那一格才堵得上）');
  const C3 = Object.keys(MAP.nodes).find(
    (id) => id !== ENTRY && !nbrs(MAP, id).includes(ENTRY) && nbrs(MAP, id).length >= 1,
  );
  assert(C3 != null, '3③: 图上应有「不挨着入口」的节点（否则这条断言造不出局面）');
  const ns3 = nbrs(MAP, C3!);
  for (const v of ns3) setCount(s, v, 2);
  setCount(s, C3!, 3);
  let s3: GameState = {
    ...s,
    run: { ...s.run!, currentNodeId: C3!, currentDepth: MAP.nodes[C3!].depth, prevNodeId: ns3[0] },
  };
  s3 = startCombat(s3, buildAcephalumEncounter(C3!, 3, MAP.nodes[C3!].depth, SPAN)!);
  const blockedReason = acephalumFleeBlockedReason(s3);
  assert(blockedReason === '被堵住 · 无法逃跑', `3③: 应给出「被堵住·无法逃跑」（实际 ${blockedReason}）`);
  const fleeAction = listAvailableActions(s3).find((a) => a.action.effect.kind === 'flee');
  assert(fleeAction != null, '3③: 逃跑仍应**在清单上**（灰着给理由·不是消失）');
  assert(
    fleeAction!.availability.available === false && fleeAction!.availability.reason === blockedReason,
    '3③: 逃跑应不可用且理由同源（checkActionAvailability 单点）',
  );
  const tried = applyPlayerAction(topUp(s3), 'action.flee').state;
  assert(
    tried.run!.currentNodeId === C3 && tried.phase.kind === 'combat',
    '3③: 强行调用也不该位移（可用性门在 applyPlayerAction 内复用）',
  );
  assert(
    checkActionAvailability(s3, fleeAction!.action).available === false,
    '3③: checkActionAvailability 与清单口径一致',
  );
  L('    3③ 退无可退（银已采空 + 战场不挨着入口）⇒ 逃跑灰按钮 + 「被堵住 · 无法逃跑」· 强调用零位移 ✓');

  // ④ 模糊测试：随机游走 + 随机逃跑，逃跑**从不**把玩家送进未清理的节点。
  //    判据用「落地后能不能立刻走」——那正是「这一格已清干净」的可观测形式（同 §5.1 推进门谓词）。
  clearAll(s0);
  pmapOf(s0).infestation = readAcephalumField(pmapOf(s0)).infestation; // 定型
  let rngState = 20260725;
  const rand = (): number => {
    rngState = (rngState * 1103515245 + 12345) & 0x7fffffff;
    return rngState / 0x7fffffff;
  };
  let f: GameState = topUp(s0);
  // 随机撒一层菌（约一半节点），让「撞进战斗 → 逃」真的经常发生。
  for (const id of Object.keys(MAP.nodes)) if (id !== ENTRY && rand() < 0.5) setCount(f, id, 1 + Math.floor(rand() * 3));
  let flees = 0;
  let fights = 0;
  for (let i = 0; i < 300; i++) {
    if (f.phase.kind === 'combat') {
      fights++;
      if (acephalumFleeBlockedReason(f) !== null) {
        f = fightUntil(f, () => false); // 退无可退 ⇒ 打完（SPEC §5.4「不会锁死」）
        continue;
      }
      const before = f.run!.currentNodeId!;
      f = fleeUntilOut(f);
      flees++;
      const landed = f.run!.currentNodeId!;
      assert(landed !== before, '3④: 逃跑必须真的换一格');
      assert(nbrs(MAP, before).includes(landed), '3④: 落点必须是**相邻**节点');
      assert(isNodeClear(fieldOf(f), landed), `3④: 逃跑绝不能落进未清理节点（落到 ${landed}·还有 ${countAt(f, landed)} 团）`);
      assert(acephalumMoveBlockReason(f) === null, '3④: 落点必须是「立刻走得动」的格子');
      continue;
    }
    const here = f.run!.currentNodeId!;
    if (acephalumMoveBlockReason(f) !== null) {
      f = moveToNode(topUp(f), nbrs(MAP, here)[0]);
      assert(f.run!.currentNodeId === here, '3④: 没清干净时移动必须被拒（模糊测试里也不例外）');
      f = startCombat(f, buildAcephalumEncounter(here, countAt(f, here), MAP.nodes[here].depth, SPAN)!);
      continue;
    }
    const opts = nbrs(MAP, here);
    f = moveToNode(topUp(f), opts[Math.floor(rand() * opts.length)]);
  }
  assert(flees >= 5 && fights >= 5, `3④: 模糊测试应真的跑过若干次战斗/逃跑（fight ${fights} · flee ${flees}）`);
  L(`    3④ 模糊测试 300 步：${fights} 场战斗 · ${flees} 次逃跑 · 零次落进未清理节点 ✓`);
}

// ============================================================
// §4 出洞：必须走回入口门户（SPEC §9）
// ============================================================
{
  clearAll(s0);
  const sEntry = topUp(s0);
  assert(sEntry.run!.currentNodeId === ENTRY, '4: 前置——站在入口上');
  assert(isAscentBlocked(sEntry.run!) === false, '4: 入口（唯一 ascent_point）可以上浮');
  assert(resolveAscent(sEntry.run!).kind === 'ready', '4: 入口上浮应 ready');

  const inner = nbrs(MAP, ENTRY)[0]; // 入口隔壁就够（唯一 ascent_point ＝ 入口 ⇒ 任何别的节点都被封口）
  const sInner = walkTo(sEntry, MAP, inner);
  assert(isAscentBlocked(sInner.run!) === true, '4: 洞内非入口节点不可自由上浮（SPEC §9）');
  const res = resolveAscent(sInner.run!);
  assert(res.kind === 'blocked' && res.reason.length > 0, '4: 洞内上浮应 blocked 且有可读理由');

  // 失保「凿穿洞顶」emergency：本 zone 关掉（否则付一次减压病就能从洞底任意一格上岸·整条绕开 §9）。
  const emerg = executeAscent(sInner, 'emergency');
  assert(emerg.state.phase.kind === 'dive', '4: 本 zone 的凿顶 emergency 应把人放回水里（不是死按钮、也不是上岸）');
  assert(emerg.state.run != null && emerg.state.run.currentDepth === sInner.run!.currentDepth, '4: 未上浮 ⇒ 深度不变');
  assert(
    emerg.state.profile.runsCompleted === sInner.profile.runsCompleted && emerg.bendsType === 0,
    '4: 未上浮 ⇒ 不结算这一潜、不判减压病（也就不新增致死路径·SPEC §9）',
  );

  // 非空对照：同一颗失保按钮在蓝洞 maze（canFreeAscend=false·非 acephalum）上**仍照常生效** ⇒ 关的是本 zone。
  let ctl: GameState = createInitialGameState();
  ctl = { ...ctl, run: createNewRun({ zoneId: 'zone.vertical_test' }) };
  ctl = startDive(ctl, 'zone.vertical_test');
  const ctlMap = ctl.run!.map!;
  const ctlInner = Object.keys(ctlMap.nodes).find(
    (id) => id !== ctlMap.startNodeId && ctlMap.nodes[id].kind !== 'ascent_point',
  )!;
  ctl = {
    ...ctl,
    run: { ...ctl.run!, currentNodeId: ctlInner, currentDepth: ctlMap.nodes[ctlInner].depth },
  };
  assert(isAscentBlocked(ctl.run!) === true, '4 对照: 蓝洞 maze 洞内同样 blocked');
  const ctlRes = executeAscent(ctl, 'emergency');
  assert(
    ctlRes.state.phase.kind === 'resolution' || ctlRes.state.phase.kind === 'gameOver',
    '4 对照: 蓝洞的凿顶 emergency 必须仍然生效（本次改动只关本 zone·零回归）',
  );
  L('    4 洞内不可上浮 · 入口可以 · 凿顶失保仅在本 zone 关闭（蓝洞对照仍生效）✓');
}

// ============================================================
// §5 胜利回写：该节点归 0（SPEC §5.1）
// ============================================================
{
  clearAll(s0);
  const victim = nbrs(MAP, ENTRY)[0];
  setCount(s0, victim, 2);
  let s = moveToNode(topUp(s0), victim);
  assert(s.phase.kind === 'combat', '5: 应开战');
  s = fightUntil(s, () => false);
  assert(s.phase.kind !== 'combat', '5: 应打完');
  assert(countAt(s, victim) === 0, `5: 打赢 ⇒ 该节点归 0（实际 ${countAt(s, victim)}）`);
  assert(s.run!.currentNodeId === victim, '5: 打赢后人留在该节点上');
  assert(acephalumMoveBlockReason(s) === null, '5: 清空后即可继续推进');
  L('    5 打赢 ⇒ 节点归 0 · 人留在原地 · 推进门放行 ✓');
}

// ============================================================
// §6 零回归：非菌势 zone 的通行/逃跑/上浮一个字都没动
// ============================================================
{
  let ctl: GameState = createInitialGameState();
  ctl = { ...ctl, run: createNewRun({ zoneId: 'zone.vertical_test' }) };
  ctl = startDive(ctl, 'zone.vertical_test');
  assert(acephalumMoveBlockReason(ctl) === null, '6: 非菌势 run 的推进门恒 null');
  assert(acephalumFleeBlockedReason(ctl) === null, '6: 非菌势 run 的逃跑门恒 null');
  const before = ctl.run!.currentNodeId;
  const to = ctl.run!.map!.nodes[before!].connectsTo[0];
  const moved = moveToNode(ctl, to);
  assert(moved.run!.currentNodeId === to, '6: 非菌势 zone 的移动照常');
  assert(moved.run!.acephalumSteps === undefined, '6: 非菌势 run 不该被种上 acephalumSteps（真条件字段·quirk #106）');
  assert(moved.run!.prevNodeId === undefined, '6: 非菌势 run 不该被种上 prevNodeId（RunState 形状逐字节不变）');
  L('    6 非菌势 zone：移动照常 · 两个真条件字段一个都不种 ✓');
}

// ============================================================
// §7 声呐：报感染，不报规模（SPEC §8）
// ============================================================
//
// 为什么这条门必须存在：SPEC §8 是 §7 割点谜题的**前提**——「一记 ping 揭示全图 ⇒ 玩家拿到解割点题需要的
// 完整连通图 + 感染分布」。没有它，「这次带的 k 台装置装哪 k 个」在玩家侧退化成盲猜。
// 断言口径刻意分两层：**纯函数**（`sonarInfestedSnapshot`＝红点集的单一来源）+ **SSR 真渲染**
// （从标记层的 `data-infested-node` 属性把 id 集读回来）——只测前者会漏掉「函数对但没接进 JSX」。
{
  /** 面板真渲染 → 标记层里的红点 id 集（从 SSR 标记读回·不是从函数读·这才叫「画出来的」）。 */
  const renderSonar = (st: GameState): string =>
    renderToStaticMarkup(createElement(SonarScanPanel, { state: st, choices: [], onStateChange: () => {} }));
  const idsIn = (html: string, attr: string): string[] =>
    [...html.matchAll(new RegExp(`${attr}="([^"]+)"`, 'g'))].map((m) => m[1]).sort();
  const painted = (st: GameState): string[] => idsIn(renderSonar(st), 'data-infested-node');
  /** 此刻**真有菌**的节点（活读数·未经快照）——门的「真值」一侧。 */
  const live = (st: GameState): string[] =>
    Object.entries(fieldOf(st))
      .filter(([, c]) => c.count > 0)
      .map(([id]) => id)
      .sort();
  const same = (a: string[], b: string[]): boolean => a.length === b.length && a.every((x, i) => x === b[i]);
  /** 声呐夹具：解锁 + 满电。本门测的是「红点报什么」，电量经济属别处（同 topUp 的取舍）。 */
  const withSonar = (st: GameState): GameState => ({
    ...st,
    run: { ...st.run!, power: 99, sensors: { ...st.run!.sensors, sonarUnlocked: true } },
  });

  clearAll(s0);
  // 同 §2 的播种：一个 hop≥3 的节点满上限 ⇒ 它的邻居会长，而入口那一带（hop≤1）不会 ⇒ 踱步不撞战斗。
  const seed = Object.keys(MAP.nodes)
    .filter((id) => (HOPS[id] ?? 0) >= 3)
    .sort((a, b) => (HOPS[b] ?? 0) - (HOPS[a] ?? 0))[0];
  const seedCap = fieldOf(s0)[seed].cap;
  assert(seedCap >= 2, '7: 前置——播种点上限应 ≥2（下面要验「1 团与满团画出来一样」）');
  setCount(s0, seed, 1);

  // (a) 还没 ping 过 ⇒ 一颗红点都不报（图还全黑·同女王 quirk #263「没扫过＝不画」）。
  let s = withSonar(topUp(s0));
  assert(s.run!.lastScanTurn === undefined, '7a: 前置——落地不自动扫（声呐无升级化·ping 才扫）');
  assert(sonarInfestedSnapshot(s).length === 0, '7a: 没 ping 过 ⇒ 红点集为空');
  assert(painted(s).length === 0, '7a: SSR 标记层也一个红点都不画（信息要先花一记 ping 去换）');
  L('    7a 没 ping 过 ⇒ 零红点（数据源与真渲染一致）✓');

  // (b) ping 之后 ⇒ 红点集 **≡** count>0 的节点集（逐节点相等·不是数量相等）。
  s = pingSonar(s);
  assert(s.run!.lastScanTurn === s.run!.turn, '7b: 前置——pingSonar 记下了这一班扫描');
  const live1 = live(s);
  assert(live1.length > 0 && same(live1, [seed]), '7b: 前置——此刻全图只有播种点有菌（非空且可辨认）');
  assert(same(sonarInfestedSnapshot(s), live1), '7b: ping 后红点集 ≡ 有菌节点集（数据源）');
  assert(same(painted(s), live1), '7b: 画出来的红点集也 ≡ 有菌节点集（数据源确实接进了标记层）');
  L(`    7b ping ⇒ 红点集 ≡ 有菌节点集（${live1.length} 处·数据源与 SSR 双口径）✓`);

  // (c) **只报有没有，不报数量/体型**（SPEC §8）：同一批感染节点、团数 1 → 满上限，标记层逐字节不变。
  const paintedAtOne = renderSonar(s);
  setCount(s, seed, seedCap);
  assert(same(live(s), live1), '7c: 前置——只改团数不改「哪些节点有菌」');
  assert(
    renderSonar(s) === paintedAtOne,
    `7c: 同一批节点团数 1→${seedCap} ⇒ 标记层逐字节不变（数量/体型一个都不外泄·SPEC §8）`,
  );
  L(`    7c 团数 1→${seedCap} ⇒ 渲染逐字节不变（只报有没有）✓`);

  // (d) **快照语义**（SPEC §8「红点＝扫描快照」）：走三步让洞真的长了 ⇒ 活读数变、红点不变；重新 ping 才刷新。
  const snapAtPing = sonarInfestedSnapshot(s);
  const near = nbrs(MAP, ENTRY)[0];
  s = moveToNode(topUp(s), near);
  s = moveToNode(topUp(s), ENTRY);
  s = moveToNode(topUp(s), near); // 第 3 步 → 再生触发（REGROW_EVERY_STEPS）
  const live2 = live(s);
  assert(live2.length > live1.length, '7d 非空对照：走满 3 步后洞真的长了（活读数确实变多·否则下面测了个寂寞）');
  assert(same(sonarInfestedSnapshot(s), snapAtPing), '7d: 红点集仍是 ping 那一刻的快照（会陈旧·不是实时）');
  assert(same(painted(s), snapAtPing), '7d: 画出来的也还是旧快照（陈旧的是图，不只是函数）');
  s = pingSonar(withSonar(s));
  assert(same(sonarInfestedSnapshot(s), live2), '7d: 重新 ping ⇒ 快照刷新到最新（所以重新 ping 是真决策）');
  assert(same(painted(s), live2), '7d: 重新 ping 后画出来的也刷新了');
  L(`    7d 快照：ping 时 ${snapAtPing.length} 处 → 走 3 步洞长到 ${live2.length} 处而图不动 → 重扫才刷新 ✓`);

  // (e) 已钉住（SPEC §6/§7）：画方框、不画红点（sealed 恒清 ⇒ 本就不在红点集里），且不随扫描过期。
  const sealTarget = near;
  assert(sealNode(pmapOf(s), sealTarget), '7e: 前置——应能在这一格钉下一台装置');
  const html = renderSonar(s);
  assert(idsIn(html, 'data-sealed-node').includes(sealTarget), '7e: 已钉住的节点画出方框标记');
  assert(!painted(s).includes(sealTarget), '7e: 已钉住 ⇒ 恒清 ⇒ 不画红点（两层不打架）');
  L(`    7e 已钉住 ${sealTarget} ⇒ 方框在、红点无 ✓`);

  // (f) 零回归：非菌势 zone 的声呐渲染一个新元素都不出（标记层逐字节不变）。
  let ctl: GameState = createInitialGameState();
  ctl = { ...ctl, run: createNewRun({ zoneId: 'zone.vertical_test' }) };
  ctl = startDive(ctl, 'zone.vertical_test');
  ctl = { ...ctl, run: { ...ctl.run!, lastScanTurn: 0 } }; // 扫过：把「有信息」这条最容易漏的路径也覆盖到
  assert(acephalumSonarMarks(ctl) === null, '7f: 非菌势 run 取数恒 null');
  assert(sonarInfestedSnapshot(ctl).length === 0, '7f: 非菌势 run 红点集恒空');
  const ctlHtml = renderSonar(ctl);
  for (const token of ['sonar-infested', 'sonar-sealed', 'data-infested-node', 'data-sealed-node']) {
    assert(!ctlHtml.includes(token), `7f: 非菌势 zone 的声呐标记层不该出现 ${token}（零回归）`);
  }
  L('    7f 非菌势 zone（已扫）：四个新符号一个都不出现 ✓');
}

// ============================================================
// §8 移动时钟对玩家可见（SPEC §4·2026-08-03 E5）
// ============================================================
//
// 为什么这条门必须存在：SPEC §0 把这只 boss 定成「算术，不是掷骰子」，而算术的两个输入是
// **这一格还剩几团**（战斗屏明牌）与**再走几步它会长回来**。后者此前只活在引擎里——`run.acephalumSteps`
// 在 `src/ui/` 里**零匹配**，只有 playthrough 脚本读得到 ⇒ 玩家只能自己数步，账算不出来。
// 断言口径同 §7 分两层：**引擎谓词**（`acephalumNodeActions().regrowClock` ← `stepsUntilRegrow`·
// 周期字面量的单一来源）+ **SSR 真渲染**（证明数字确实进了 JSX，而不是只有函数对）。
{
  const renderNodeSelect = (st: GameState): string =>
    renderToStaticMarkup(createElement(NodeSelectView, { state: st, choices: [], onStateChange: () => {} }));

  clearAll(s0);
  let s = topUp(s0);

  // (a) 引擎谓词与 UI 同源：倒计时恒在 [1, 周期]，且渲染里出得来这个数。
  const clock0 = acephalumNodeActions(s)?.regrowClock;
  assert(clock0 != null, '8a: 菌势 run 上应给出移动时钟读数（regrowClock）');
  assert(
    clock0!.everySteps === REGROW_EVERY_STEPS && clock0!.stepsUntilRegrow === stepsUntilRegrow(s.run!.acephalumSteps ?? 0),
    '8a: 读数必须来自引擎单点（stepsUntilRegrow / REGROW_EVERY_STEPS·UI 不许自己算周期）',
  );
  const html0 = renderNodeSelect(s);
  assert(
    html0.includes(`再走 ${REGROW_EVERY_STEPS} 步`),
    `8a: 一步没走时界面应写「再走 ${REGROW_EVERY_STEPS} 步」（实际渲染里没有这句）`,
  );
  L(`    8a 引擎谓词 regrowClock ＝ ${clock0!.stepsUntilRegrow}/${clock0!.everySteps} · 渲染里出得来 ✓`);

  // (b) 走一步 ⇒ 倒计时减一；走满一个周期 ⇒ 回到整周期（与 §2 实测的触发点严格对齐）。
  const near = nbrs(MAP, ENTRY)[0];
  const seen: number[] = [];
  for (let i = 0; i < REGROW_EVERY_STEPS; i++) {
    s = moveToNode(topUp(s), i % 2 === 0 ? near : ENTRY);
    const c = acephalumNodeActions(s)!.regrowClock!;
    seen.push(c.stepsUntilRegrow);
    assert(
      renderNodeSelect(s).includes(`再走 ${c.stepsUntilRegrow} 步`),
      `8b: 走了 ${s.run!.acephalumSteps} 步后界面应写「再走 ${c.stepsUntilRegrow} 步」`,
    );
  }
  const expected = [...Array(REGROW_EVERY_STEPS).keys()].map((i) =>
    i === REGROW_EVERY_STEPS - 1 ? REGROW_EVERY_STEPS : REGROW_EVERY_STEPS - 1 - i,
  );
  assert(
    JSON.stringify(seen) === JSON.stringify(expected),
    `8b: 一个周期内的倒计时应为 ${expected.join('→')}（实测 ${seen.join('→')}）——` +
      '最后一步触发再生、随即重新显示整整一个周期',
  );
  L(`    8b 一个周期内倒计时 ${seen.join(' → ')}（走满即触发·随即重置）✓`);

  // (c) 通关之后不再长 ⇒ 这一行必须消失（`acephalumTransitPatch` 的 `!cleared` 短路的显示侧对应物·
  //     否则界面上挂着一个永不到期的倒计时，那是骗人）。
  const clearedState: GameState = {
    ...s,
    profile: { ...s.profile, flags: new Set([...s.profile.flags, acephalumClearedFlag(MAP_ID)]) },
  };
  assert(acephalumNodeActions(clearedState)?.regrowClock === null, '8c: 通关后 regrowClock 应为 null');
  assert(!renderNodeSelect(clearedState).includes('再走'), '8c: 通关后界面不该再挂倒计时（洞已是安全的资源图）');
  L('    8c 通关后（flag.acephalum_cleared.<图>）倒计时整行消失 ✓');

  // (d) 零回归：非菌势 zone 一个字都不出（整个 acephalum-actions 段本就不渲染）。
  let ctl: GameState = createInitialGameState();
  ctl = { ...ctl, run: createNewRun({ zoneId: 'zone.vertical_test' }) };
  ctl = startDive(ctl, 'zone.vertical_test');
  assert(acephalumNodeActions(ctl) === null, '8d: 非菌势 run 的节点动词 bundle 恒 null');
  const ctlHtml = renderNodeSelect(ctl);
  for (const token of ['再走', 'acephalum-regrow-clock', 'acephalum-actions']) {
    assert(!ctlHtml.includes(token), `8d: 非菌势 zone 的节点选择面不该出现 ${token}（旧界面逐字节不变）`);
  }
  L('    8d 非菌势 zone：倒计时与整段菌势动词一个字都不出 ✓');
}

pt.done();
