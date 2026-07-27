// 灯塔深度上限（潜点可达深度门）回归 —— 2026-07-25 重做深度门的行为测。
//
// 机制一句话：每座灯塔一串**单调递增的深度上限** caps[]（caps[0]＝建成即有、caps[i]＝建到第 i 级低频声呐）；
// 潜点按**入口深度**归档；已建级 ≥ 该档 → lit，差一级 → dim（诱饵），差两级以上 → hidden。
// 理念：灯塔管「能不能到」（本文件），氧氮温度管「到了能待多久」（playthrough-nitrogen / -temperature）。
//
// 覆盖：
//   1. 数据/派生自洽：五座灯塔阶梯、派生轨级数 = caps.length-1、单档灯塔不出轨、id 命名。
//   2. depthTierForDepth 归档（含边界「等于 cap 归本档」+ 超最深 cap → undefined＝fail-open）。
//   3. depthTierRevealState 三态。
//   4. depthBuiltLevel / depthCapFor 随建造推进（needsPrev 连建由 playthrough-lighthouse §2c 守）。
//   5. **端到端**：合成 POI 挂中层浮标 → 0 档 dim/hidden → 建 lv1/lv2 → 逐步 lit（走真 poiRevealState）。
//   6. fail-open：入口深度超出该灯塔最深 cap → 深度门不参与（不静默锁死内容·由 check-depth-tiers 报警告）。
//   7. 潜内无深度墙（理念的负面断言）：深度门只活在海图层。
//
// 跑法： npx tsx scripts/playthrough-depth-tiers.ts

import { createInitialGameState } from '../src/engine/state';
import {
  DEPTH_COLUMNS,
  depthBuiltLevel,
  depthCapFor,
  depthCapsFor,
  depthTierForDepth,
  depthTierRevealState,
  depthTrackId,
  depthTracks,
  depthUpgradeId,
  describeDepthTierBlock,
  maxDepthCapFor,
} from '../src/engine/depthTiers';
import { devBuildAtLighthouse, getLighthouseTracks } from '../src/engine/lighthouses';
import { poiDepthGateState, poiEntryDepth, poiRevealState, poiBlockReason } from '../src/engine/chart';
import type { ChartPoi, GameState, Lighthouse } from '../src/types';
import { makeHarness, type PtAssert } from './lib/pt';

const pt = makeHarness('灯塔深度上限（潜点可达深度门）回归');
const { L } = pt;
const assert: PtAssert = pt.assert;

const HOME = 'lighthouse.home';
const SLOPE = 'lighthouse.ch1_slope_outpost';
const MIDWATER = 'lighthouse.ch1_midwater_outpost';
const VENT = 'lighthouse.ch1_vent_outpost';
const TRENCH = 'lighthouse.ch1_trench_outpost';

// ============================================================
// 1. 数据 / 派生自洽
// ============================================================
L('========== 1. 数据 + 派生轨自洽 ==========');
assert(DEPTH_COLUMNS.length === 5, `1: 五座灯塔各一条阶梯（实 ${DEPTH_COLUMNS.length}）`);
assert(JSON.stringify(depthCapsFor(HOME)) === '[25]', '1: 家灯塔 [25]（不做升级·浅水 on-ramp）');
assert(JSON.stringify(depthCapsFor(SLOPE)) === '[50]', '1: 陆坡前哨 [50]（不做升级）');
assert(JSON.stringify(depthCapsFor(MIDWATER)) === '[50,100,300,600]', '1: 中层浮标 [50,100,300,600]（Ch1 主纵深区）');
assert(JSON.stringify(depthCapsFor(VENT)) === '[50,100,300]', '1: 热液井台 [50,100,300]（火山抬升海床 ⇒ 比中层浅）');
assert(JSON.stringify(depthCapsFor(TRENCH)) === '[600]', '1: 海沟前哨 [600]（建成即 600m·只挂一个潜点）');
assert(depthCapsFor('lighthouse.nope') === undefined, '1: 未配置灯塔 → undefined（不参与深度门）');
assert(maxDepthCapFor(MIDWATER) === 600, '1: maxDepthCapFor 取最深档');

const tracks = depthTracks();
assert(tracks.length === 2, `1: 只有 ≥2 档的灯塔出轨（中层/热液两条·实 ${tracks.length}）`);
const midTrack = tracks.find((t) => t.onlyLighthouse === MIDWATER);
assert(midTrack !== undefined, '1: 中层浮标有自己的深度轨');
assert(midTrack!.id === depthTrackId(MIDWATER), '1: 轨 id 走 depthTrackId 命名');
assert(midTrack!.upgrades.length === 3, '1: 中层 4 档 ⇒ 3 级升级');
assert(midTrack!.upgrades[1].id === depthUpgradeId(MIDWATER, 2), '1: 升级 id 走 depthUpgradeId 命名');
assert(midTrack!.upgrades.every((u) => u.effects.length === 0), '1: 深度轨是纯门控（effects 恒空·上限由 caps 派生·单一源）');
assert(midTrack!.upgrades.every((u) => u.cost.materials.length === 0 && u.cost.gold === 0), '1: 造价暂空（材料重做时补）');
assert(!tracks.some((t) => t.onlyLighthouse === HOME || t.onlyLighthouse === TRENCH), '1: 单档灯塔（家/陆坡/海沟）不出轨');
// 派生轨确实并进了灯塔轨总表（lighthouses.ts 合并点）——否则建造 UI / canBuildAt 都摸不到它。
assert(getLighthouseTracks().some((t) => t.id === depthTrackId(MIDWATER)), '1: 派生轨已并入 getLighthouseTracks');
L(`  5 座阶梯 · 派生 ${tracks.length} 条轨 / ${tracks.reduce((a, t) => a + t.upgrades.length, 0)} 级 · 已并入总表 ✓`);

// ============================================================
// 2. 归档：入口深度 → 档位
// ============================================================
L('\n========== 2. depthTierForDepth 归档 ==========');
assert(depthTierForDepth(MIDWATER, 10) === 0, '2: 10m → 0 档（出厂档就够）');
assert(depthTierForDepth(MIDWATER, 50) === 0, '2: 50m 正好等于 caps[0] → 仍是 0 档（等于 cap 归本档）');
assert(depthTierForDepth(MIDWATER, 52) === 1, '2: 52m → 1 档（作者原话：入口 52m 的点必须解锁 1 档才看得见）');
assert(depthTierForDepth(MIDWATER, 100) === 1, '2: 100m 等于 caps[1] → 1 档');
assert(depthTierForDepth(MIDWATER, 101) === 2, '2: 101m → 2 档');
assert(depthTierForDepth(MIDWATER, 600) === 3, '2: 600m → 3 档（最深）');
assert(depthTierForDepth(MIDWATER, 601) === undefined, '2: 超最深 cap → undefined（fail-open·门报警告）');
assert(depthTierForDepth(TRENCH, 580) === 0, '2: 海沟 580m → 0 档（建成即 600m）');
assert(depthTierForDepth(HOME, 30) === undefined, '2: 家灯塔 30m 超 25m 上限 → undefined');
L('  边界（=cap 归本档 / +1 进下一档 / 超最深 fail-open）✓');

// ============================================================
// 3. 三态
// ============================================================
L('\n========== 3. depthTierRevealState 三态 ==========');
assert(depthTierRevealState(0, 0) === 'lit', '3: 够深 → lit');
assert(depthTierRevealState(2, 1) === 'lit', '3: 建得比要求更深 → lit');
assert(depthTierRevealState(0, 1) === 'dim', '3: 差一级 → dim（诱饵：看得到去不了）');
assert(depthTierRevealState(0, 2) === 'hidden', '3: 差两级 → hidden（连点都不出现）');
assert(depthTierRevealState(1, 3) === 'hidden', '3: 差两级（1→3）→ hidden');
L('  lit / dim 诱饵 / hidden ✓');

// ============================================================
// 4. 建造推进 → 上限变化
// ============================================================
L('\n========== 4. depthBuiltLevel / depthCapFor 随建造推进 ==========');
/** 把一座灯塔硬塞进 profile（本文件只测深度门·前哨建造链由 playthrough-outpost 覆盖）。 */
function withLighthouse(s: GameState, id: string): GameState {
  const lh: Lighthouse = { id, name: id, mapX: 0.5, mapY: 0.5, level: 1, builtUpgrades: new Set() };
  return { ...s, profile: { ...s.profile, lighthouses: [...s.profile.lighthouses, lh] } };
}
let s = withLighthouse(createInitialGameState(), MIDWATER);
assert(depthCapFor(s.profile, MIDWATER) === 50, '4: 刚点亮 → 出厂档 50m');
assert(depthBuiltLevel(s.profile.lighthouses.find((l) => l.id === MIDWATER), MIDWATER) === 0, '4: 已建级 0');
s = devBuildAtLighthouse(s, MIDWATER, depthUpgradeId(MIDWATER, 1));
assert(depthCapFor(s.profile, MIDWATER) === 100, '4: 建 lv1 → 100m');
s = devBuildAtLighthouse(s, MIDWATER, depthUpgradeId(MIDWATER, 2));
assert(depthCapFor(s.profile, MIDWATER) === 300, '4: 建 lv2 → 300m（Ch1 上限）');
assert(depthBuiltLevel(s.profile.lighthouses.find((l) => l.id === MIDWATER), MIDWATER) === 2, '4: 已建级 2');
// 家灯塔无升级 ⇒ 恒 25m（不因别座灯塔升级而变——每灯塔各自一条阶梯，不是全局单值）
assert(depthCapFor(s.profile, HOME) === 25, '4: 家灯塔恒 25m（per-灯塔·非全局上限）');
assert(depthCapFor(s.profile, 'lighthouse.nope') === undefined, '4: 未配置灯塔 → undefined');
L('  50 → 100 → 300m 逐级推进 · 家灯塔不受影响（per-灯塔）✓');

// ============================================================
// 5. 端到端：真 poiRevealState
// ============================================================
L('\n========== 5. 端到端 poiRevealState / poiBlockReason ==========');
/** 合成一个挂中层浮标的潜点（入口深度用 modifier.depthRange[0] 显式覆盖·绕 zone 依赖）。 */
function poiAt(entryDepth: number, id = 'poi.test.depth'): ChartPoi {
  return {
    id,
    zoneId: 'zone.openwater_sand_test',
    name: '测试潜点',
    blurb: '',
    distance: 1,
    owner: MIDWATER,
    mapX: 0,
    mapY: 0,
    modifier: { depthRange: [entryDepth, entryDepth + 20] },
    persistent: true,
  } as ChartPoi;
}
assert(poiEntryDepth(poiAt(52)) === 52, '5: 入口深度取 modifier.depthRange[0]');

let e2e = withLighthouse(createInitialGameState(), MIDWATER);
const shallow = poiAt(40); // 0 档
const oneUp = poiAt(52); // 1 档（作者举的那个例子）
const twoUp = poiAt(250); // 2 档
assert(poiDepthGateState(e2e.profile, shallow) === 'lit', '5: 0 档点在出厂档下 → lit');
assert(poiDepthGateState(e2e.profile, oneUp) === 'dim', '5: 1 档点 → dim（差一级）');
assert(poiDepthGateState(e2e.profile, twoUp) === 'hidden', '5: 2 档点 → hidden（差两级）');
// 真 poiRevealState（含发现门/月相/天气全链路）——owner 灯塔在档 ⇒ isLit 过，深度门是唯一变量。
assert(poiRevealState(e2e.profile, shallow) === 'lit', '5: poiRevealState 0 档 → lit');
assert(poiRevealState(e2e.profile, oneUp) === 'dim', '5: poiRevealState 1 档 → dim');
assert(poiRevealState(e2e.profile, twoUp) === 'hidden', '5: poiRevealState 2 档 → hidden');
// dim 点必须告诉玩家「怎样才能去」（作者 2026-06-14 的约定，对新门同样适用）。
const why = poiBlockReason(e2e.profile, oneUp);
assert(why !== null && why.includes('100'), `5: dim 点给出可执行原因（含目标深度 100m）·实「${why}」`);
assert(describeDepthTierBlock(MIDWATER, 1).includes('Lv.1'), '5: 原因文案点名要推到哪一级');

// 建 lv1 → 1 档转 lit、2 档从 hidden 升成 dim（诱饵前移一格）
e2e = devBuildAtLighthouse(e2e, MIDWATER, depthUpgradeId(MIDWATER, 1));
assert(poiRevealState(e2e.profile, oneUp) === 'lit', '5: 建 lv1 → 1 档点 lit');
assert(poiRevealState(e2e.profile, twoUp) === 'dim', '5: 建 lv1 → 2 档点由 hidden 升为 dim');
e2e = devBuildAtLighthouse(e2e, MIDWATER, depthUpgradeId(MIDWATER, 2));
assert(poiRevealState(e2e.profile, twoUp) === 'lit', '5: 建 lv2 → 2 档点 lit');
L('  0/1/2 档点随建造逐步 lit · dim 诱饵前移 · dim 原因可执行 ✓');

// ============================================================
// 6. fail-open：超最深 cap / 无 owner / 无阶梯
// ============================================================
L('\n========== 6. fail-open（不静默锁死内容）==========');
const tooDeep = poiAt(900); // 超中层最深 600
assert(poiDepthGateState(e2e.profile, tooDeep) === null, '6: 入口深度超最深 cap → 深度门不参与（null）');
assert(poiRevealState(e2e.profile, tooDeep) === 'lit', '6: fail-open ⇒ 该点不被深度门藏起来（缺口由 check-depth-tiers 报警告）');
const ownerless = { ...poiAt(250, 'poi.test.ownerless'), owner: undefined } as ChartPoi;
assert(poiDepthGateState(e2e.profile, ownerless) === null, '6: 无 owner（绝对坐标 lane）→ 不参与');
const noCaps = { ...poiAt(250, 'poi.test.nocaps'), owner: 'lighthouse.outpost_north' } as ChartPoi;
assert(poiDepthGateState(e2e.profile, noCaps) === null, '6: owner 没配阶梯 → 不参与');
// 溢出是设计：地图最深处（depthRange[1]）远深于本档 cap 也不该被门管——只看入口。
const overflow = poiAt(40);
overflow.modifier = { depthRange: [40, 800] };
assert(poiDepthGateState(e2e.profile, overflow) === 'lit', '6: 往下溢出不设限（只看入口深度·作者拍：靠氧氮软限制）');
L('  超 cap / 无 owner / 无阶梯 → 一律放行 · 向下溢出不管 ✓');

// ============================================================
// 7. 潜内没有深度墙（理念的负面断言）
// ============================================================
L('\n========== 7. 深度门只活在海图层 ==========');
// 「能不能到」在海图层判完；潜内深度只做连续代价（氧耗/氮/上浮回合）。若哪天有人往 dive-select/dive-move
// 里加「深度 > X 的节点锁住」，这条断言不会自动红——所以它写成**注释级约定 + 无 run 依赖**：
// depthTiers.ts 是纯叶子（只 import 类型 + JSON），没有任何 run/dive 侧入口可用。
assert(
  !Object.keys(await import('../src/engine/depthTiers')).some((k) => /run|node|dive/i.test(k)),
  '7: depthTiers 不导出任何 run/node/dive 侧 API（深度门不下潜内）',
);
L('  depthTiers 无潜内入口（纯海图层门）✓');

// ============================================================
// 8. 声明入口深度 ≡ 潜内真实起点的深度档（2026-07-27·垂帘 SPEC §8 作者拍）
// ============================================================
//
// 本门第 2 条判档读的是 **`poiEntryDepth` ＝ `modifier.depthRange[0] ?? zone.depthRange[0]`**，
// 也就是**声明值**——它不读地图节点。绝大多数 zone 无所谓：`generateDiveMap` 的通用路径让起点恰好落在
// `depthRange[0]`。但**帘幕图（`mapShape:'veil'`）的入口是生成时从外圈叶子里挑出来的**，v2 刚落地时
// 实测能落到带底（`[95,115]` 上出现过 115m）⇒ 海图上写着「tier 1·建成中层浮标 + 声呐 Lv.1」，玩家
// 真正下去的那一格却已经跨到下一档。⇒ mapgen 侧加了入口深度窗（`ENTRANCE_DEPTH_WINDOW_FRAC`），
// 这里从**语义那一端**对拍：真实生成图的入口，必须与声明值落**同一个 tier**。
//
// 这条比 mapgen 门里那条几何断言（`playthrough-veil-mapgen §E` 的 5f）更本质：它读的是真实档位边界，
// 带宽或 `depth_tiers.json` 哪天改了、几何窗口跟不上，会红在这里。
L('\n========== 8. 声明深度档 ≡ 真实入口深度档（生成时挑入口的那些图）==========');
{
  const { generateDiveMap } = await import('../src/engine/mapgen');
  const { getZone } = await import('../src/engine/zones');
  const { listChartAnchors } = await import('../src/engine/chart');

  const generated = listChartAnchors().filter((p) => getZone(p.zoneId)?.mapShape === 'veil');
  assert(generated.length > 0, '8: 没找到任何「生成时挑入口」的 anchor（mapShape=veil）——本节失去意义，别静默跳过');

  for (const poi of generated) {
    const zone = getZone(poi.zoneId)!;
    const declared = poiEntryDepth(poi);
    assert(declared !== undefined, `8: ${poi.id} 取不到声明入口深度`);
    const owner = poi.owner;
    assert(owner !== undefined, `8: ${poi.id} 无 owner ⇒ 判不了档（absolute POI 请另行豁免并说明）`);
    const declaredTier = depthTierForDepth(owner!, declared!);
    let minD = Infinity;
    let maxD = -Infinity;
    for (let i = 0; i < 40; i++) {
      const map = generateDiveMap({ zone, profileFlags: new Set<string>(), seedKey: `${poi.id}#dt${i}` });
      const entryDepth = map.nodes[map.startNodeId].depth;
      minD = Math.min(minD, entryDepth);
      maxD = Math.max(maxD, entryDepth);
      assert(
        depthTierForDepth(owner!, entryDepth) === declaredTier,
        `8: ${poi.id} seed dt${i}：真实入口 ${entryDepth}m 落 tier ${depthTierForDepth(owner!, entryDepth)}，` +
          `而海图按声明值 ${declared}m 归 tier ${declaredTier}——两套档（垂帘 SPEC §8）`,
      );
    }
    L(`  ${poi.id}（${owner}）：声明 ${declared}m → tier ${declaredTier}；40 seed 实测入口 ${minD}–${maxD}m 全落同档 ✓`);
  }
}

pt.done();
