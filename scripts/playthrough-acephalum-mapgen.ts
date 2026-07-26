// 菌势 boss 割点洞不变量门（The Host·SPEC 深海回响_菌势boss_SPEC §7/§7.1·模板＝playthrough-warren-mapgen.ts）
//
// **为什么是门而不是散文**：这只 boss 的整套谜题（SPEC §7）建立在一条拓扑性质上——图里有**多个割点**，
// 支线整片挂在少数瓶颈后面，所以「把抑菌装置装在割点上」才比「从外往里平推」值钱。谁把 mapgen 改成
// 一张均匀的网（割点消失）或一条线（人人都是割点），谜题就静默退化成推图——散文拦不住，这个门拦得住
// （CLAUDE.md 元准则：能变成会在 `npm run regress` 里失败的检查就那样做）。
//
// 覆盖：
//   A. articulationPoints 纯函数正确性（手搭小图：链 / 环 / 单割点星形 / 多连通分量 / 孤立点 / 重复双向边）。
//   B. 200 seed ×**两档深度窗**（见 FIXTURES 注：边密度随深度跨度变，只扫一档会漏掉宽窗退化）洞型不变量：
//      规模 15–25 · 全连通 · 入口唯一且 portalKind='entrance' · 割点数 ≥ 阈值 · 最深节点到入口必经割点 ·
//      存在「切一刀砍掉整片支线」的真瓶颈 ≥2 个 · 环秩不塌成树 · 双向边对称 · 坐标/深度合法。
//   C. 与**暴力法**（逐个删点数连通分量）逐图对拍——门自己不信任被测实现（两套实现必然漂，故留对拍）。
//   D. 确定性：同 seed 两次生成逐字节同图。
//
// 阈值怎么定的：见下方各常量注（一律「200 seed 实测最差值 + 裕量」，且把实测分布打进日志，
// 将来调 mapgen 常量时一眼看得出裕量还剩多少）。
//
// 跑法： npx tsx scripts/playthrough-acephalum-mapgen.ts

import type { DiveMap } from '../src/types';
import { generateDiveMap } from '../src/engine/mapgen';
import { SILVER_NODE_ID } from '../src/engine/acephalum';
import { articulationPoints, hopField } from '../src/engine/graph';
import {
  roomFootprintRadius,
  SONAR_PX_PER_M,
  WARP_AMP,
  SMIN_K,
  WALL_HI,
} from '../src/engine/sonarGeometry';
import { makeHarness, type PtAssert } from './lib/pt';

const pt = makeHarness('菌势 boss 割点洞（菌势boss SPEC §7/§7.1）');
const { L } = pt;
const assert: PtAssert = pt.assert;

// ============================================================
// 门槛（全部有名字 + 出处·别散魔数）
// ============================================================

/** 扫多少 seed。200＝照 playthrough-warren-mapgen 的先例（确定性·无 flake·整门 <2s）。 */
const SEEDS = 200;

/** SPEC §7.1 拍的规模窗口（作者 2026-07-25：够撑起割点谜题、一潜走不完、一记 ping 看得清全貌）。 */
const NODES_MIN = 15;
const NODES_MAX = 25;

/**
 * 割点数下限。SPEC §7.1 只说「必须存在多个割点」；这里取 **3** ＝ 200 seed×2 档实测最小值 7 的不到一半，
 * 保守到不会因撒点密度微调 flake，又能在「图被改成均匀网 / 瓶颈被抹平」时立刻变红
 * （退化成一张 Gabriel 网时割点通常掉到 0–2）。实测最小值打进门日志·漂了照日志重定。
 */
const MIN_ARTICULATION_POINTS = 3;

/**
 * 「一刀砍掉整片支线」的最小规模：存在某个割点，删掉它会让 ≥ 此数个节点与入口断联。
 * 2 ＝ mapgen 侧 MIN_BRANCH_SUBTREE(=3·含瓶颈自己) 的对应值；再小就成了「为一个死路花一台装置」，
 * 不成其为 SPEC §7「这次带的 k 台装置装哪 k 个」的选择。实测最差值见门日志尾。
 */
const MIN_SEVERABLE_BRANCH = 2;

/**
 * **真瓶颈**（删掉它能切下 ≥MIN_SEVERABLE_BRANCH 个节点的割点）个数下限。2 ＝ mapgen 侧的**构造下界**
 * （`MIN_BOTTLENECKS`=2 个被指定的瓶颈，每个子树 ≥3 ⇒ 各自必切下 ≥2）——不是拍脑袋的统计线，
 * 是把生成器的保证复述成断言。实测最小值 3（窄窗）/ 5（宽窗），另有裕量。
 * 玩家至少要有两个「值得花装置」的位置可挑，否则 SPEC §7「这次带的 k 台装置装哪 k 个」塌成单选。
 */
const MIN_REAL_BOTTLENECKS = 2;

/**
 * 环秩（＝边−点+1）**硬**下限（逐图）。1 ＝ 盯住「图塌成一棵树（环秩 0）」这个具体退化：塌树时
 * **人人都是割点**、挑瓶颈的选择消失（正是 SPEC §7.1 点名的线性推图）。补弦 pass 被删就会大面积掉到 0。
 * 为什么不是 2：极宽深度窗（本门第二档 200m）下 18 个节点本来就摊成一根竖井，同组内**没有**够短的
 * 非邻对可补（补弦长度上限＝图上已有最长边·不许画更远的假通路）——实测 200 seed 里 1 张停在环秩 1。
 * 那不是缺陷、是几何：真要更网状得靠 lane ⑥ 别给这个洞配 200m 的深度窗（或抬节点预算）。
 */
const MIN_CYCLE_RANK = 1;

/**
 * 「非相邻不假熔」的余量（px·**与 mapgen-acephalum::MERGE_MARGIN_PX 同一组底层常量、但表达式在此重写一遍**：
 * 门不信任被测实现——共用底层旋钮（改渲染两边同时动），不共用那条算式（被测方把式子改松，门要能红）。
 * 同 C 段与暴力割点法对拍的思路。）
 */
const MERGE_MARGIN_PX = 2 * WARP_AMP + SMIN_K + 2 * WALL_HI + 4;

/**
 * 环秩**软**下限 + 达标率：mapgen 侧补弦目标 CYCLE_RANK_TARGET=5，这里按 4 收（留一格），要求
 * ≥ MIN_CYCLE_RATE 的 seed 达标。硬门只拦「塌成树」，这条才拦「补弦被调弱 / 组被切太碎补不进去」。
 * 实测达标率见门日志尾。
 */
const SOFT_CYCLE_RANK = 4;
/** 实测（200 seed×2 档）：窄窗 98.0% / 宽窗 92.5% ⇒ 取 0.85 留裕量。补弦被删时这个数会掉到近 0。 */
const MIN_CYCLE_RATE = 0.85;

/**
 * **银矿节点的度下限**（SPEC §12.1·2026-07-25 复审补的门）。mapgen 从入口邻居里「**优先取度 ≥2 的**」
 * （`mapgen-acephalum.ts` 第 7 步），但那句是 `?? entryNbrs[0]` 兜底的软偏好——挑到一个只挂在入口上的
 * **叶子**当矿点，采空之后那一格没有任何「非入口的非干净邻居」可以当再生来源（`regrow` 只从非干净邻居取源），
 * 于是 SPEC §12.1 的整条反馈回路（「你的开采让洞变难」）当场变成盲肠：采空毫无后果。
 * 2 是**定义值不是统计线**：度 1 ⟺ 叶子 ⟺ 回路断掉。实测最小度打进门日志，兜底路径若开始被走到会立刻见底。
 */
const MIN_SILVER_DEGREE = 2;

/**
 * **两档深度窗**都要扫。理由：本 mapgen 的边密度取决于撒点层间距 ≈ 深度跨度 / 层数，而节点数被 SPEC §7.1
 * 卡在 15–25 ⇒ **深度窗一宽，脊柱自带的环就会被裁光**（实测 200m 窗时脊柱环秩塌到 1.0）。只扫一档的话，
 * 将来 lane ⑥ 给这个洞配一个宽深度窗时，退化会静默发生而门还是绿的。落点深度柱归属未定（SPEC §12.2），
 * 所以门先把两端都钉住。
 */
const FIXTURES: Array<{ label: string; d0: number; d1: number }> = [
  // 第一档＝**zones.json 里真配的那个窗**（2026-07-26 作者按实装洞穴图定 45–85m·收窄前是 45–145m）：
  // 门先钉住线上那一档，另两档钉住窗口两端、防将来改落点时静默退化。
  { label: '实配深度窗 40m', d0: 45, d1: 85 },
  { label: '窄深度窗 60m', d0: 180, d1: 240 },
  { label: '宽深度窗 200m', d0: 300, d1: 500 },
];

/**
 * 门自备的 ZoneDef 字面量（**刻意不碰 src/data/zones\*** ——真实落点属 SPEC §13 lane ⑥，
 * 本门只测生成器本身）。字段照 playthrough-warren-mapgen 的同款做法窄化。
 */
const zoneFor = (d0: number, d1: number) =>
  ({
    id: 'zone.acephalum_gate_fixture',
    mapShape: 'acephalum',
    depthRange: [d0, d1],
    canFreeAscend: false,
    layerCount: 8,
  }) as unknown as Parameters<typeof generateDiveMap>[0]['zone'];

const genMap = (d0: number, d1: number, seedKey: string): DiveMap =>
  generateDiveMap({ zone: zoneFor(d0, d1), profileFlags: new Set<string>(), seedKey });

// ============================================================
// 对照实现（门不信任被测实现·两套必然漂 ⇒ 留对拍）
// ============================================================

/** 无向邻接（connectsTo 视作无向边·与 graph.ts::undirectedAdj 同口径）。 */
function undirected(map: DiveMap): Record<string, Set<string>> {
  const adj: Record<string, Set<string>> = {};
  for (const id of Object.keys(map.nodes)) adj[id] = new Set();
  for (const [id, n] of Object.entries(map.nodes)) {
    for (const v of n.connectsTo) {
      if (!map.nodes[v]) continue;
      adj[id].add(v);
      adj[v].add(id);
    }
  }
  return adj;
}

/** 连通分量数（可选删掉一个节点）。 */
function componentCount(adj: Record<string, Set<string>>, removed?: string): number {
  const ids = Object.keys(adj).filter((id) => id !== removed);
  const seen = new Set<string>();
  let comps = 0;
  for (const s of ids) {
    if (seen.has(s)) continue;
    comps++;
    const q = [s];
    seen.add(s);
    for (let h = 0; h < q.length; h++) {
      for (const v of adj[q[h]]) {
        if (v === removed || seen.has(v)) continue;
        seen.add(v);
        q.push(v);
      }
    }
  }
  return comps;
}

/**
 * 暴力割点：逐个删点看连通分量是否**变多**（割点的定义本身·O(V·(V+E))·只在门里用）。
 * 度为 0 / 1 的点删掉后分量数只会不变或减少 ⇒ 自动落选，不需要特判。
 */
function naiveArticulationPoints(map: DiveMap): string[] {
  const adj = undirected(map);
  const base = componentCount(adj);
  return Object.keys(adj).filter((id) => componentCount(adj, id) > base);
}

/** 删掉 removed 后，从 from 出发能到的节点集（要求 removed !== from）。 */
function reachableWithout(map: DiveMap, from: string, removed: string): Set<string> {
  const adj = undirected(map);
  const seen = new Set<string>([from]);
  const q = [from];
  for (let h = 0; h < q.length; h++) {
    for (const v of adj[q[h]]) {
      if (v === removed || seen.has(v)) continue;
      seen.add(v);
      q.push(v);
    }
  }
  return seen;
}

/** 节点指纹（确定性比对）。 */
function fingerprint(map: DiveMap): string {
  return JSON.stringify(
    Object.keys(map.nodes)
      .sort()
      .map((id) => {
        const n = map.nodes[id];
        return [id, n.x ?? null, n.depth, n.layer, n.kind, n.portalKind ?? null, [...n.connectsTo].sort()];
      }),
  );
}

/** 手搭小图 → DiveMap（只填本门用得到的字段）。edges 只写一次，方向不重要（按无向算）。 */
function tinyMap(ids: string[], edges: Array<[string, string]>): DiveMap {
  const out: Record<string, string[]> = {};
  for (const id of ids) out[id] = [];
  for (const [a, b] of edges) out[a].push(b);
  return {
    zoneId: 'zone.tiny',
    generatedAt: 0,
    startNodeId: ids[0],
    nodes: Object.fromEntries(
      ids.map((id) => [
        id,
        { id, layer: 0, depth: 0, zoneTag: 'cave', kind: 'rest', connectsTo: out[id], preview: '' },
      ]),
    ),
  } as unknown as DiveMap;
}

// ── A. articulationPoints 纯函数正确性（手搭小图） ────────────────────────
L('\n========== A. articulationPoints 纯函数（链 / 环 / 星形 / 多分量 / 边界） ==========');
{
  const sorted = (xs: string[]) => [...xs].sort();

  // ① 链 a-b-c-d-e：两端不是割点，中间三个都是
  const chain = tinyMap(['a', 'b', 'c', 'd', 'e'], [['a', 'b'], ['b', 'c'], ['c', 'd'], ['d', 'e']]);
  assert(
    JSON.stringify(sorted(articulationPoints(chain))) === JSON.stringify(['b', 'c', 'd']),
    `A①链：割点应为 b/c/d（实得 ${sorted(articulationPoints(chain)).join(',')}）`,
  );

  // ② 环 a-b-c-d-a：一个割点都没有（删谁都还连着）
  const cycle = tinyMap(['a', 'b', 'c', 'd'], [['a', 'b'], ['b', 'c'], ['c', 'd'], ['d', 'a']]);
  assert(articulationPoints(cycle).length === 0, 'A②环：环上无割点');

  // ③ 单割点星形：hub 挂三条腿 —— 只有 hub 是割点（腿尖不是）
  const star = tinyMap(
    ['hub', 'l1', 'l2', 'l3'],
    [['hub', 'l1'], ['hub', 'l2'], ['hub', 'l3']],
  );
  assert(
    JSON.stringify(sorted(articulationPoints(star))) === JSON.stringify(['hub']),
    'A③星形：只有 hub 是割点',
  );

  // ③b 环 + 一条支线：割点只有支线挂点（本 boss 图的最小样本）
  const cycleWithBranch = tinyMap(
    ['a', 'b', 'c', 'd', 'x', 'y'],
    [['a', 'b'], ['b', 'c'], ['c', 'd'], ['d', 'a'], ['c', 'x'], ['x', 'y']],
  );
  assert(
    JSON.stringify(sorted(articulationPoints(cycleWithBranch))) === JSON.stringify(['c', 'x']),
    `A③b 环+支线：割点应为 c/x（实得 ${sorted(articulationPoints(cycleWithBranch)).join(',')}）`,
  );

  // ④ 多连通分量：两条互不相连的链，各自的中点都是割点（根按各自分量判）
  const twoComps = tinyMap(
    ['a', 'b', 'c', 'p', 'q', 'r'],
    [['a', 'b'], ['b', 'c'], ['p', 'q'], ['q', 'r']],
  );
  assert(
    JSON.stringify(sorted(articulationPoints(twoComps))) === JSON.stringify(['b', 'q']),
    `A④多分量：每条链的中点各是割点（实得 ${sorted(articulationPoints(twoComps)).join(',')}）`,
  );

  // ⑤ 边界：单节点 / 孤立点 / 一条边 —— 都没有割点
  assert(articulationPoints(tinyMap(['solo'], [])).length === 0, 'A⑤单节点：无割点');
  assert(articulationPoints(tinyMap(['a', 'b', 'iso'], [['a', 'b']])).length === 0, 'A⑤孤立点：无割点');

  // ⑥ 双向 connectsTo（同一条无向边在邻接表里出现两次）不得被误判成回边 ⇒ 结果与单向写法相同
  const bidi = tinyMap(['a', 'b', 'c'], [['a', 'b'], ['b', 'a'], ['b', 'c'], ['c', 'b']]);
  assert(
    JSON.stringify(sorted(articulationPoints(bidi))) === JSON.stringify(['b']),
    'A⑥双向重复边：仍只有 b 是割点（重复项＝同一条边、不是回边）',
  );

  // ⑦ 返回序＝ map.nodes 键序（确定性·调用方可直接比对）
  const ordered = tinyMap(['z', 'm', 'a', 'q'], [['z', 'm'], ['m', 'a'], ['a', 'q']]);
  assert(
    JSON.stringify(articulationPoints(ordered)) === JSON.stringify(['m', 'a']),
    `A⑦返回序应为键序 m,a（实得 ${articulationPoints(ordered).join(',')}）`,
  );

  L('  ✓ 链/环/星形/环+支线/多分量/单节点/孤立点/双向重复边/返回序 全对');
}

// ── B+C. 200 seed × 两档深度窗 洞型不变量 + 与暴力法对拍 ─────────────────
L(`\n========== B. 割点洞不变量（${SEEDS} seed × ${FIXTURES.length} 档深度窗） ==========`);
for (const fx of FIXTURES) {
  const { d0: D0, d1: D1 } = fx;
  let minNodes = Infinity;
  let maxNodes = -Infinity;
  let minAps = Infinity;
  let minSeverable = Infinity;
  let minSeparators = Infinity; // 「最深→入口必经」的割点个数（每图至少要 1）
  let minRealBottlenecks = Infinity;
  let minCycleRank = Infinity;
  let softCycleOk = 0;
  let minSilverDegree = Infinity;
  let minGapSlack = Infinity; // 非相邻对「离假熔还有多远」的最小裕量（米·打进日志＝将来调渲染旋钮时一眼看得出还剩多少）

  for (let i = 0; i < SEEDS; i++) {
    const seedKey = `s${i}`;
    const tag = `${fx.label}·seed ${seedKey}`;
    const map = genMap(D0, D1, seedKey);
    const ids = Object.keys(map.nodes);

    // ① 规模（SPEC §7.1）
    assert(
      ids.length >= NODES_MIN && ids.length <= NODES_MAX,
      `${tag}：节点数 ${ids.length} 越出 SPEC §7.1 的 ${NODES_MIN}–${NODES_MAX} 窗口`,
    );
    minNodes = Math.min(minNodes, ids.length);
    maxNodes = Math.max(maxNodes, ids.length);

    // ② 入口唯一 + portalKind（SPEC §9：离洞必须走回入口门户 ⇒ 只能有一个门）
    const entrances = ids.filter((id) => map.nodes[id].portalKind === 'entrance');
    assert(entrances.length === 1, `${tag}：entrance 门户应恰好 1 个（当前 ${entrances.length}）`);
    assert(entrances[0] === map.startNodeId, `${tag}：startNodeId 应就是那个 entrance 门户`);
    const ascents = ids.filter((id) => map.nodes[id].kind === 'ascent_point');
    assert(
      ascents.length === 1 && ascents[0] === map.startNodeId,
      `${tag}：本洞不该有第二个上浮口（SPEC §9 洞内不可自由上浮·当前 ${ascents.length} 个）`,
    );

    // ③ 全连通 + 双向边对称（SPEC §5.1 清干净就能去任意相邻节点·不限方向）
    const hops = hopField(map, [map.startNodeId]);
    for (const id of ids) assert(hops[id] !== undefined, `${tag}：${id} 与入口不连通`);
    for (const id of ids) {
      for (const v of map.nodes[id].connectsTo) {
        assert(map.nodes[v] !== undefined, `${tag}：${id} 指向不存在的节点 ${v}`);
        assert(
          map.nodes[v].connectsTo.includes(id),
          `${tag}：${id}→${v} 是单向边（本洞必须双向·SPEC §5.1）`,
        );
      }
      assert(
        new Set(map.nodes[id].connectsTo).size === map.nodes[id].connectsTo.length,
        `${tag}：${id}.connectsTo 有重复项`,
      );
      assert(!map.nodes[id].connectsTo.includes(id), `${tag}：${id} 自环`);
    }

    // ④ 坐标 / 深度（真 2D 撒点 #326 · Y≡真实深度 quirk #92 · 不为好看造假）
    for (const id of ids) {
      const nd = map.nodes[id];
      assert(typeof nd.x === 'number' && Number.isFinite(nd.x), `${tag}：${id} 缺 x 坐标（真 2D 撒点 #326）`);
      assert(nd.depth >= D0 && nd.depth <= D1, `${tag}：${id} 深度 ${nd.depth} 越出 [${D0},${D1}]`);
    }
    assert(
      ids.every((id) => id === map.startNodeId || map.nodes[id].depth > map.nodes[map.startNodeId].depth),
      `${tag}：入口应是全局唯一最浅（撒点脊柱构造保证·破了说明域顶带被挤掉）`,
    );

    // ⑤ 割点数 ≥ 阈值（SPEC §7.1「必须存在多个割点」）
    const aps = articulationPoints(map);
    assert(
      aps.length >= MIN_ARTICULATION_POINTS,
      `${tag}：割点只有 ${aps.length} 个（< ${MIN_ARTICULATION_POINTS}）——支线被连成网、SPEC §7 的「切连通」谜题退化成平推`,
    );
    minAps = Math.min(minAps, aps.length);

    // ⑥ 与暴力法（逐个删点数连通分量）对拍
    const naive = naiveArticulationPoints(map).sort();
    assert(
      JSON.stringify([...aps].sort()) === JSON.stringify(naive),
      `${tag}：articulationPoints 与暴力法不一致（${aps.join(',')} vs ${naive.join(',')}）`,
    );

    // ⑦ 存在「一刀砍掉整片支线」的瓶颈（装置装那儿才值钱·SPEC §7）
    let severable = 0;
    let separators = 0;
    let realBottlenecks = 0;
    let deepest = ids[0];
    for (const id of ids) if (map.nodes[id].depth > map.nodes[deepest].depth) deepest = id;
    for (const ap of aps) {
      if (ap === map.startNodeId) continue; // 入口自己被切掉不算「砍支线」（也没法从它出发做可达性）
      const reach = reachableWithout(map, map.startNodeId, ap);
      // 切下来的规模＝除 ap 外、从入口够不着的节点数
      const cut = ids.length - 1 - reach.size;
      severable = Math.max(severable, cut);
      if (cut >= MIN_SEVERABLE_BRANCH) realBottlenecks++;
      // ⑧ 最深节点到入口必经割点：删掉某个（既非入口也非最深点的）割点后最深点失联
      if (ap !== deepest && !reach.has(deepest)) separators++;
    }
    assert(
      severable >= MIN_SEVERABLE_BRANCH,
      `${tag}：最大的一刀只能切下 ${severable} 个节点（< ${MIN_SEVERABLE_BRANCH}）——没有值得花装置的瓶颈`,
    );
    assert(
      realBottlenecks >= MIN_REAL_BOTTLENECKS,
      `${tag}：能切下 ≥${MIN_SEVERABLE_BRANCH} 个节点的**真瓶颈**只有 ${realBottlenecks} 个（< ${MIN_REAL_BOTTLENECKS}）——「k 台装置装哪 k 个」塌成单选`,
    );
    assert(
      separators >= 1,
      `${tag}：最深节点 ${deepest} 到入口存在不经任何割点的路（SPEC §7「深处永远挂在瓶颈后面」被破）`,
    );

    // ⑨b 银矿节点（SPEC §12.1·改设计 B）：稳定 id 落到位 · 是**入口的相邻节点** · **度 ≥2**。
    //     前两条是「矿在哪」的口径（场态层 `silverNodeId` 认这个 id、endgame 门按它走路）；
    //     第三条才是那条**会静默塌掉**的性质 —— 见 MIN_SILVER_DEGREE 注（度 1 ⇒ 采空零后果）。
    const silverNode = map.nodes[SILVER_NODE_ID];
    assert(silverNode != null, `${tag}：应有稳定 id 的银矿节点 ${SILVER_NODE_ID}（场态层按这个 id 认矿点）`);
    assert(
      map.nodes[map.startNodeId].connectsTo.includes(SILVER_NODE_ID),
      `${tag}：银矿节点必须是**入口的相邻节点**（SPEC §12.1·改设计 B 从入口挪到第二个节点）`,
    );
    const silverDegree = silverNode.connectsTo.length;
    assert(
      silverDegree >= MIN_SILVER_DEGREE,
      `${tag}：银矿节点 ${SILVER_NODE_ID} 的度只有 ${silverDegree}（< ${MIN_SILVER_DEGREE}）——它只挂在入口上` +
        '＝采空后没有任何非干净邻居可以当再生来源，SPEC §12.1 的反馈回路变成盲肠（mapgen 第 7 步的「优先取度 ≥2」被兜底路径吃掉了）',
    );
    minSilverDegree = Math.min(minSilverDegree, silverDegree);

    // ⑨ 环秩 ≥ 阈值 —— 盯住「塌成一棵树 ⇒ 人人是割点 ⇒ 线性推图」这个具体退化（见 MIN_CYCLE_RANK 注）
    let edgeCount = 0;
    for (const id of ids) edgeCount += map.nodes[id].connectsTo.length;
    edgeCount /= 2;
    const cycleRank = edgeCount - ids.length + 1; // 连通图
    assert(
      cycleRank >= MIN_CYCLE_RANK,
      `${tag}：环秩 ${cycleRank} < ${MIN_CYCLE_RANK}——图塌成树（补弦 pass 被删/失效？）`,
    );
    if (cycleRank >= SOFT_CYCLE_RANK) softCycleOk++;

    // ⑩ **非相邻不假熔**（2026-07-26 作者验收「没连边的两间看着也是通的」）——诚实性、不是观感。
    //    判据与 mapgen 第 7 步的分离修复**同一组常量**（全取自 engine/sonarGeometry）：两间房的外廓
    //    （roomFootprintRadius＝主 blob+散瓣+壁龛）+ 域扭曲把它们各推近至多 WARP_AMP + smin 熔掉的最后一点缝
    //    + 两侧各留得下一条发光岩壁带，才看得出「这儿是墙」。渲染那边把房间画大了而这条没跟着，本门变红。
    for (let ii = 0; ii < ids.length; ii++) {
      for (let jj = ii + 1; jj < ids.length; jj++) {
        const A = map.nodes[ids[ii]];
        const B = map.nodes[ids[jj]];
        if (A.connectsTo.includes(B.id)) continue;
        const need =
          (roomFootprintRadius(A.id) + roomFootprintRadius(B.id) + MERGE_MARGIN_PX) / SONAR_PX_PER_M;
        const gap = Math.hypot((A.x ?? 0) - (B.x ?? 0), A.depth - B.depth);
        assert(
          gap >= need,
          `${tag}：${A.id} 与 ${B.id} **没有边**却只隔 ${gap.toFixed(2)}m（需 ≥${need.toFixed(2)}m）——` +
            '烤出来两间会熔成一间＝图上没墙，而玩家读图的规矩是「没墙＝过得去」。这是撒谎，' +
            '不是不好看（mapgen 第 7 步的分离修复被删/被绕过？）',
        );
        minGapSlack = Math.min(minGapSlack, gap - need);
      }
    }

    minSeverable = Math.min(minSeverable, severable);
    minSeparators = Math.min(minSeparators, separators);
    minRealBottlenecks = Math.min(minRealBottlenecks, realBottlenecks);
    minCycleRank = Math.min(minCycleRank, cycleRank);
  }

  L(`  【${fx.label}（${D0}–${D1}m）· ${SEEDS} seed】`);
  L(`    ✓ 规模 ${minNodes}–${maxNodes}（窗口 ${NODES_MIN}–${NODES_MAX}）`);
  L(`    ✓ 割点数最小 ${minAps} / 阈值 ${MIN_ARTICULATION_POINTS}`);
  L(`    ✓ 真瓶颈（切≥${MIN_SEVERABLE_BRANCH}）数最小 ${minRealBottlenecks} / 阈值 ${MIN_REAL_BOTTLENECKS}`);
  L(`    ✓ 单刀最大切除节点数最小 ${minSeverable} / 阈值 ${MIN_SEVERABLE_BRANCH}`);
  L(`    ✓ 「最深→入口」分隔割点数最小 ${minSeparators} / 阈值 1`);
  L(`    ✓ 银矿节点（${SILVER_NODE_ID}·入口相邻）度最小 ${minSilverDegree} / 阈值 ${MIN_SILVER_DEGREE}`);
  L(`    ✓ 非相邻不假熔：最小裕量 ${minGapSlack.toFixed(2)}m（≥0 即图上看得见墙）`);
  const softRate = softCycleOk / SEEDS;
  assert(
    softRate >= MIN_CYCLE_RATE,
    `${fx.label}：只有 ${(softRate * 100).toFixed(1)}% 的图环秩 ≥${SOFT_CYCLE_RANK}（要求 ≥${MIN_CYCLE_RATE * 100}%）——补弦被调弱 / 瓶颈把图切得太碎`,
  );
  L(`    ✓ 环秩最小 ${minCycleRank} / 硬阈值 ${MIN_CYCLE_RANK}；≥${SOFT_CYCLE_RANK} 的占比 ${(softRate * 100).toFixed(1)}% / 阈值 ${MIN_CYCLE_RATE * 100}%`);
  L('    ✓ 全连通 · 双向对称 · 入口唯一(portalKind=entrance·唯一 ascent_point) · x 有限 · 入口唯一最浅');
  L('    ✓ 与暴力割点法逐图对拍一致');
}

// ── D. 确定性（同 seed 同图·守 #98） ─────────────────────────────────────
L('\n========== D. 确定性（同 seedKey ⇒ 逐字节同图） ==========');
{
  const { d0, d1 } = FIXTURES[0];
  for (const key of ['alpha', 'bravo', 'charlie']) {
    assert(
      fingerprint(genMap(d0, d1, key)) === fingerprint(genMap(d0, d1, key)),
      `seedKey ${key}：两次生成应逐字节同图`,
    );
  }
  assert(
    fingerprint(genMap(d0, d1, 'alpha')) !== fingerprint(genMap(d0, d1, 'bravo')),
    '不同 seedKey 应给出不同的图',
  );
  L('  ✓ 同 seedKey 逐字节同图 · 不同 seedKey 不同图');
}

pt.done();
