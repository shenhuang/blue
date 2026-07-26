// 垂帘 boss 帘幕图不变量门（the Pallid Veil·SPEC 深海回响_垂帘boss_SPEC §8.1/§8.2·模板＝playthrough-acephalum-mapgen.ts）
//
// **为什么是门而不是散文**：这只 boss 的整套玩法（SPEC §3/§7）挂在一条拓扑性质上——**帘首到入口 ≥3 跳**。
// 复活等待是「到帘首跳数」的纯函数（0→2 / 1→3 / 2→5 / **≥3→不复活**），所以只有当入口落在内三环之外，
// 玩家才有一个可以退回去喘气、数人头、规划「一次收割」的安全集结区。谁把 mapgen 调小、调密、或把帘首的
// 挑法从「最里面那格」改成别的，这条性质就会静默塌掉——图照出、游戏照跑，只是 SPEC §7 那个动词没了。
// 散文拦不住，这个门拦得住（CLAUDE.md 元准则：能变成会在 `npm run regress` 里失败的检查就那样做）。
//
// 覆盖（逐 seed·硬不变量一个 seed 都不许破）：
//   A. 帘首：稳定 id `v.helm` **恰好一个** · 到入口跳数 ≥ VEIL_MIN_HELM_HOPS_FROM_ENTRANCE
//      （**从 veil.ts 派生·门里不抄字面量 3**——改设计时表一变、门跟着变，否则改了设计门不会红）。
//   B. 双向连通图（每条边两端互相登记·全图从入口可达·无自环无重复·非层状 DAG）。
//   C. 上浮封口（SPEC §8.2）：入口唯一（`portalKind:'entrance'` ＝ startNodeId ＝ `v.entrance`）·
//      **中间节点一个 ascent_point 都没有**。
//   D. 内容分工（本车道只出拓扑）：非入口节点一律中性 kind · 全图无 eventId / features / combatEncounterId。
//   E. 水平帘幕（SPEC §8.1 不变量 4）：深度落在 depthRange 内 · 深度极差 ≤ zone span ·
//      **横向铺展 ≥ 0.9× 深度跨度**（硬·下界由撒点域构造推出·见 MIN_WIDTH_TO_DEPTH_RATIO 注）。
//   F. 统计量（**软**门·见各常量注）：规模窗口 · 环秩 · 跳数裕量（重摇率的前兆）· 「不是单调下行窗口」。
//      房规＝能写成硬不变量的别写成统计门；反过来，**没有构造保证的性质别写成硬断言**（写成硬的就是
//      把运气当保证，第一次调撒点常量就 flake）——每条软门的注里都写明它属于后者的理由与实测值。
//   G. 确定性：同 seedKey 两次生成逐字节同图（守 #98）。
//
// 阈值怎么定的：见下方各常量注（一律「200 seed 实测最差值 + 裕量」，且把实测分布打进日志，
// 将来调 mapgen 常量时一眼看得出裕量还剩多少）。
//
// 跑法： npx tsx scripts/playthrough-veil-mapgen.ts

import type { DiveMap } from '../src/types';
import { generateDiveMap } from '../src/engine/mapgen';
import { hopField } from '../src/engine/graph';
import {
  VEIL_ENTRANCE_NODE_ID,
  VEIL_HELM_NODE_ID,
  VEIL_MIN_HELM_HOPS_FROM_ENTRANCE,
  veilHelmNodeId,
} from '../src/engine/veil';
import { makeHarness, type PtAssert } from './lib/pt';

const pt = makeHarness('垂帘 boss 帘幕图（垂帘boss SPEC §8.1/§8.2）');
const { L } = pt;
const assert: PtAssert = pt.assert;

// ============================================================
// 门槛（全部有名字 + 出处·别散魔数）
// ============================================================

/** 扫多少 seed。200＝照 playthrough-acephalum-mapgen / playthrough-warren-mapgen 的先例（确定性·无 flake）。 */
const SEEDS = 200;

/**
 * 规模窗口（**软**：SPEC §14.2 明写「节点数与图半径 defer，只硬保证帘首 ≥3 跳」）。这里只兜两端的
 * 荒谬值——太小则帘幕撑不出三环、太大则一记 ping 看不清全貌（SPEC §10 声呐诚实全图揭示）。
 * 实测分布打进门日志；作者调规模时按日志重定，别把它当设计约束。**占位·待作者统一调**。
 */
const NODES_MIN = 12;
const NODES_MAX = 48;

/**
 * **水平帘幕**判据（SPEC §8.1 不变量 4「深度近似恒定」/ §8「水柱中间，没有底也没有壁」）：
 * 全图 x 极差 ÷ 深度极差 的**硬**下限。
 *
 * 0.9 是从**构造**推的、不是拍的：撒点脊柱把两个「最深点」种子钉在 `0.15w / 0.85w`（mapgen-scatter.ts::
 * buildDomain）⇒ x 极差恒 ≥ 0.7w；而深度极差恒 = span（entrance 钉 d0、深点钉 d1）⇒ 比值下界 =
 * 0.7 × (w/span)。横向域的 `DOMAIN_ASPECT_FLOOR.horizontal` = 1.4 ⇒ **下界 0.98**（200 seed 实测最小值
 * 正是 0.98，一分不差）；同一公式在竖向域是 0.7 × 0.5 = **0.35**。0.9 卡在这两个构造下界之间。
 *
 * 这条盯住的具体退化：谁把 `mapgen-veil.ts` 的 orientation 视图去掉 ⇒ 图退回竖向下潜，危险轴从
 * 「进来太远」变回「太深了」，而其余不变量（连通/双向/跳数/上浮口）**全都还绿着**。
 * ⚠ 只有**深度窗够宽**的夹具能逮住它（窄带下域宽被容量地板 capW 顶起、两个域一样宽）——这正是
 * FIXTURES 第一档（span 20m·小图）不可删的理由。
 */
const MIN_WIDTH_TO_DEPTH_RATIO = 0.9;

/**
 * 环秩（＝边−点+1）**硬**下限（逐图）。1 ＝ 盯住「图塌成一棵树」这个具体退化：塌树时每个内部节点都是
 * 割点、退路唯一，SPEC §4.3「逃跑只能退进已清理的相邻节点」的选择塌成单行道。实测最小值见门日志尾。
 */
const MIN_CYCLE_RANK = 1;

/**
 * 环秩**软**下限 + 达标率：横向域比竖向宽（DOMAIN_ASPECT_FLOOR 1.4 vs 0.5）⇒ Gabriel 连得出更多同深横边，
 * 环本该很多。这条拦「域被压窄 / 边预算被调小 ⇒ 图变成一条走廊」。阈值＝实测达标率打八折。
 */
const SOFT_CYCLE_RANK = 4;
const MIN_CYCLE_RATE = 0.85;

/**
 * **裕量软门**：重摇（`mapgen-veil.ts::MAX_REROLLS`）发生在生成器内部、门看不见，所以这里改盯它的**前兆**
 * ——帘首跳数比硬阈值多出至少 1 的图占比。硬门只在「已经摔下去」时红；这条在**裕量开始流失**时先红，
 * 那才是「规模/深度窗把帘幕压扁 ⇒ 重摇率抬头 ⇒ 某天摇不出来」这条滑坡的可观测早期信号。
 * 阈值＝实测占比打八折（实测见门日志尾）。
 */
const MIN_HOP_MARGIN_RATE = 0.85;

/**
 * **「不是单调下行窗口」软门**（SPEC §8.1 不变量 4 的另一半）：图上存在「离入口更远、深度反而更浅」的
 * **边**——即往里走一步可以同时往上走，深度不是探索距离的单调函数。
 *
 * 为什么是软的（房规「能写成硬不变量的别写成统计门」的一个**例外**，理由得写清楚）：这条性质是撒点
 * 几何的副产品、**没有任何一步构造保证它**，200 seed 实测占比 66.5% / 97.0% / 100%（三档夹具·小图最低）
 * ——写成硬断言就是把一条运气性质当成保证，第一次调撒点常量就会 flake。0.5 ＝最低那档实测的七五折。
 * 它真正拦得住的是**整类退化**：谁把帘幕换成层状下行图，这个占比会一步掉到 0。
 * （「深度锁在窄带里」那条硬保证由上面的 `MIN_WIDTH_TO_DEPTH_RATIO` + 「深度极差 ≤ zone span」两条守。）
 */
const MIN_UPHILL_EDGE_RATE = 0.5;

/**
 * 夹具三档（SPEC §14.2：节点数与图半径 defer ⇒ 门必须跨规模扫，否则落点车道换个 layerCount 就漏检）。
 * 深度窗照 SPEC §8 拍的 `depthRange:[95,115]`（入口 95m 稳落 tier 1·span 20m ＝「深度近似恒定」），
 * 另加一档更窄的带（span 8m）盯住「带一窄 → 撒点域被容量地板顶宽 / 点被 minDist 拒收」这一侧。
 */
const FIXTURES: Array<{ label: string; d0: number; d1: number; layerCount: number }> = [
  { label: 'SPEC §8 建议档 95–115m · layerCount 4', d0: 95, d1: 115, layerCount: 4 },
  { label: '大图 95–115m · layerCount 8', d0: 95, d1: 115, layerCount: 8 },
  { label: '窄带 98–106m · layerCount 6', d0: 98, d1: 106, layerCount: 6 },
];

/**
 * 门自备的 ZoneDef 字面量（**刻意不碰 src/data/zones\*** ——真实落点属 SPEC §13 lane ⑤，
 * 本门只测生成器本身）。字段照 playthrough-acephalum-mapgen 的同款做法窄化。
 * ⚠ **刻意不填 `orientation`**：SPEC §8.1 的横向口径由 `mapgen-veil.ts` 在内部钉死，落点车道漏填也不该
 * 退化成竖向下潜图——这条夹具就是那件事的门（不填而 E 段仍绿 ⇒ 内部钉死生效）。
 */
const zoneFor = (d0: number, d1: number, layerCount: number) =>
  ({
    id: 'zone.veil_gate_fixture',
    mapShape: 'veil',
    depthRange: [d0, d1],
    canFreeAscend: false,
    layerCount,
  }) as unknown as Parameters<typeof generateDiveMap>[0]['zone'];

const genMap = (fx: (typeof FIXTURES)[number], seedKey: string): DiveMap =>
  generateDiveMap({ zone: zoneFor(fx.d0, fx.d1, fx.layerCount), profileFlags: new Set<string>(), seedKey });

/** 节点指纹（确定性比对·generatedAt 不入指纹）。 */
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

// ── A–F. 逐 seed 不变量 ─────────────────────────────────────────────────
L(`\n========== 帘幕图不变量（${SEEDS} seed × ${FIXTURES.length} 档夹具） ==========`);
L(`  帘首最小跳数阈值 = VEIL_MIN_HELM_HOPS_FROM_ENTRANCE = ${VEIL_MIN_HELM_HOPS_FROM_ENTRANCE}（派生自 veil.ts 的复活时距表·门里不抄字面量）`);
for (const fx of FIXTURES) {
  let minNodes = Infinity;
  let maxNodes = -Infinity;
  let minHelmHops = Infinity;
  let maxHelmHops = -Infinity;
  let minRatio = Infinity;
  let minCycleRank = Infinity;
  let softCycleOk = 0;
  let hopMarginOk = 0;
  let minUphillEdges = Infinity;
  let uphillOk = 0;

  for (let i = 0; i < SEEDS; i++) {
    const seedKey = `s${i}`;
    const tag = `${fx.label}·seed ${seedKey}`;
    const map = genMap(fx, seedKey);
    const ids = Object.keys(map.nodes);

    // —— 规模（软窗口·见 NODES_MIN/MAX 注）——
    assert(
      ids.length >= NODES_MIN && ids.length <= NODES_MAX,
      `${tag}：节点数 ${ids.length} 越出软窗口 ${NODES_MIN}–${NODES_MAX}（规模本身 defer·越界说明脊柱预算被改动·按门日志重定）`,
    );
    minNodes = Math.min(minNodes, ids.length);
    maxNodes = Math.max(maxNodes, ids.length);

    // ── C. 入口 / 上浮封口（SPEC §8.2）────────────────────────────────
    const entrances = ids.filter((id) => map.nodes[id].portalKind === 'entrance');
    assert(entrances.length === 1, `${tag}：entrance 门户应恰好 1 个（当前 ${entrances.length}）`);
    assert(entrances[0] === map.startNodeId, `${tag}：startNodeId 应就是那个 entrance 门户`);
    assert(
      map.startNodeId === VEIL_ENTRANCE_NODE_ID,
      `${tag}：入口应钉稳定 id ${VEIL_ENTRANCE_NODE_ID}（当前 ${map.startNodeId}·场态/战斗层按这个 id 认外缘）`,
    );
    const ascents = ids.filter((id) => map.nodes[id].kind === 'ascent_point');
    assert(
      ascents.length === 1 && ascents[0] === VEIL_ENTRANCE_NODE_ID,
      `${tag}：帘幕内不能直接上浮（SPEC §8.2）——只有入口该是 ascent_point，当前 ${ascents.length} 个：${ascents.join(',')}`,
    );

    // ── A. 帘首唯一 + 到入口 ≥ 表长 ───────────────────────────────────
    const helms = ids.filter((id) => id === VEIL_HELM_NODE_ID);
    assert(helms.length === 1, `${tag}：帘首 ${VEIL_HELM_NODE_ID} 应恰好一个（当前 ${helms.length}·SPEC §8.1 不变量 3）`);
    assert(
      veilHelmNodeId(map) === VEIL_HELM_NODE_ID,
      `${tag}：veil.ts::veilHelmNodeId 认不出 mapgen 钉的帘首（两处口径漂了 ⇒ 战斗层算的复活时距跟地图对不上）`,
    );
    const fromEntrance = hopField(map, [map.startNodeId]);
    const helmHops = fromEntrance[VEIL_HELM_NODE_ID] ?? Infinity; // ⚠ hopField 不给不可达节点发键（SPEC §8.1 点名的坑）
    assert(
      helmHops >= VEIL_MIN_HELM_HOPS_FROM_ENTRANCE,
      `${tag}：帘首到入口只有 ${helmHops} 跳（< ${VEIL_MIN_HELM_HOPS_FROM_ENTRANCE}）——内三环盖住了入口，` +
        'SPEC §3「≥3 跳不复活」的安全集结区不存在，§7 的「先削后一次收割」当场没有地方成立',
    );
    minHelmHops = Math.min(minHelmHops, helmHops);
    maxHelmHops = Math.max(maxHelmHops, helmHops);
    if (helmHops >= VEIL_MIN_HELM_HOPS_FROM_ENTRANCE + 1) hopMarginOk++; // 裕量软门·见 MIN_HOP_MARGIN_RATE 注

    // ── B. 双向连通图（SPEC §8.1 不变量 1）──────────────────────────
    for (const id of ids) assert(fromEntrance[id] !== undefined, `${tag}：${id} 与入口不连通`);
    let edgeCount = 0;
    for (const id of ids) {
      const n = map.nodes[id];
      edgeCount += n.connectsTo.length;
      for (const v of n.connectsTo) {
        assert(map.nodes[v] !== undefined, `${tag}：${id} 指向不存在的节点 ${v}`);
        assert(
          map.nodes[v].connectsTo.includes(id),
          `${tag}：${id}→${v} 是单向边（帘幕必须双向·SPEC §8.1 不变量 1「能退回来」）`,
        );
      }
      assert(new Set(n.connectsTo).size === n.connectsTo.length, `${tag}：${id}.connectsTo 有重复项`);
      assert(!n.connectsTo.includes(id), `${tag}：${id} 自环`);
    }
    edgeCount /= 2;
    const cycleRank = edgeCount - ids.length + 1; // 连通图：环秩 = 边 − 点 + 1
    assert(cycleRank >= MIN_CYCLE_RANK, `${tag}：环秩 ${cycleRank} < ${MIN_CYCLE_RANK}——图塌成一棵树，退路唯一`);
    if (cycleRank >= SOFT_CYCLE_RANK) softCycleOk++;
    minCycleRank = Math.min(minCycleRank, cycleRank);

    // ── D. 内容分工（本车道只出拓扑·内容归 SPEC §13 lane ②④⑤）────────
    for (const id of ids) {
      const n = map.nodes[id] as unknown as Record<string, unknown>;
      assert(n.eventId === undefined, `${tag}：${id} 带了 eventId（帘幕节点内容不属 mapgen 车道）`);
      assert(n.features === undefined, `${tag}：${id} 带了 features（同上）`);
      assert(n.combatEncounterId === undefined, `${tag}：${id} 带了 combatEncounterId（遭遇落点属 lane ⑤）`);
      assert(
        id === VEIL_ENTRANCE_NODE_ID || map.nodes[id].kind === 'rest',
        `${tag}：${id} 的 kind 应是中性 'rest'（当前 ${map.nodes[id].kind}）`,
      );
    }

    // ── E. 水平帘幕（SPEC §8.1 不变量 4 / §8「水柱中间·没有底也没有壁」）──
    let xMin = Infinity;
    let xMax = -Infinity;
    let dMin = Infinity;
    let dMax = -Infinity;
    for (const id of ids) {
      const nd = map.nodes[id];
      assert(typeof nd.x === 'number' && Number.isFinite(nd.x), `${tag}：${id} 缺 x 坐标（真 2D 撒点 #326）`);
      assert(nd.depth >= fx.d0 && nd.depth <= fx.d1, `${tag}：${id} 深度 ${nd.depth} 越出 [${fx.d0},${fx.d1}]`);
      xMin = Math.min(xMin, nd.x as number);
      xMax = Math.max(xMax, nd.x as number);
      dMin = Math.min(dMin, nd.depth);
      dMax = Math.max(dMax, nd.depth);
    }
    assert(
      dMax - dMin <= fx.d1 - fx.d0,
      `${tag}：深度极差 ${dMax - dMin} 超出 zone 声明的 span ${fx.d1 - fx.d0}（帘幕不该比自己的带更厚）`,
    );
    const ratio = (xMax - xMin) / Math.max(1, dMax - dMin);
    assert(
      ratio >= MIN_WIDTH_TO_DEPTH_RATIO,
      `${tag}：横向铺展 / 深度跨度 = ${ratio.toFixed(2)} < ${MIN_WIDTH_TO_DEPTH_RATIO}——这不是水柱里的水平帘幕，` +
        '是一口竖井（mapgen-veil 的 orientation 视图被去掉了？危险轴会从「进来太远」退回「太深了」）',
    );
    minRatio = Math.min(minRatio, ratio);

    // 「不是单调下行窗口」（**软**·见 MIN_UPHILL_EDGE_RATE 注）：存在一条边，沿它**离入口更远却更浅**。
    // 层状 DAG 上这种边一条都不会有 ⇒ 占比会一步掉到 0。
    let uphill = 0;
    for (const id of ids) {
      for (const v of map.nodes[id].connectsTo) {
        const hu = fromEntrance[id] ?? Infinity;
        const hv = fromEntrance[v] ?? Infinity;
        if (hv > hu && map.nodes[v].depth < map.nodes[id].depth) uphill++;
      }
    }
    if (uphill >= 1) uphillOk++;
    minUphillEdges = Math.min(minUphillEdges, uphill);
  }

  const softRate = softCycleOk / SEEDS;
  const marginRate = hopMarginOk / SEEDS;
  L(`  【${fx.label}】`);
  L(`    ✓ 规模 ${minNodes}–${maxNodes}（软窗口 ${NODES_MIN}–${NODES_MAX}）`);
  L(
    `    ✓ 帘首→入口跳数 ${minHelmHops}–${maxHelmHops} / 硬阈值 ${VEIL_MIN_HELM_HOPS_FROM_ENTRANCE}；` +
      `裕量（≥${VEIL_MIN_HELM_HOPS_FROM_ENTRANCE + 1}）占比 ${(marginRate * 100).toFixed(1)}% / 阈值 ${MIN_HOP_MARGIN_RATE * 100}%`,
  );
  L(`    ✓ 横向铺展/深度跨度最小 ${minRatio.toFixed(2)} / 硬阈值 ${MIN_WIDTH_TO_DEPTH_RATIO}`);
  L(
    `    ✓ 「更远却更浅」的边：最少 ${minUphillEdges} 条；有该边的图占比 ${((uphillOk / SEEDS) * 100).toFixed(1)}% / 阈值 ${MIN_UPHILL_EDGE_RATE * 100}%`,
  );
  L(`    ✓ 环秩最小 ${minCycleRank} / 硬阈值 ${MIN_CYCLE_RANK}；≥${SOFT_CYCLE_RANK} 的占比 ${(softRate * 100).toFixed(1)}%`);
  assert(
    softRate >= MIN_CYCLE_RATE,
    `${fx.label}：只有 ${(softRate * 100).toFixed(1)}% 的图环秩 ≥${SOFT_CYCLE_RANK}（要求 ≥${MIN_CYCLE_RATE * 100}%）——域被压窄 / 边预算被调小，帘幕退化成走廊`,
  );
  assert(
    uphillOk / SEEDS >= MIN_UPHILL_EDGE_RATE,
    `${fx.label}：只有 ${((uphillOk / SEEDS) * 100).toFixed(1)}% 的图存在「离入口更远反而更浅」的边` +
      `（要求 ≥${MIN_UPHILL_EDGE_RATE * 100}%）——深度正在变回探索距离的单调函数，危险轴退回「太深了」（SPEC §8.1 不变量 4）`,
  );
  assert(
    marginRate >= MIN_HOP_MARGIN_RATE,
    `${fx.label}：只有 ${(marginRate * 100).toFixed(1)}% 的图帘首跳数带 ≥1 裕量（要求 ≥${MIN_HOP_MARGIN_RATE * 100}%）` +
      '——硬门还没红，但重摇率已经在抬头：规模/深度窗把帘幕压扁了（见 MIN_HOP_MARGIN_RATE 注）',
  );
  L('    ✓ 全连通 · 双向对称 · 无自环/重复边 · 入口唯一(v.entrance·唯一 ascent_point) · 帘首唯一(v.helm) · 节点内容为空');
}

// ── G. 确定性（同 seed 同图·守 #98） ─────────────────────────────────────
L('\n========== G. 确定性（同 seedKey ⇒ 逐字节同图） ==========');
{
  const fx = FIXTURES[0];
  for (const key of ['alpha', 'bravo', 'charlie']) {
    assert(fingerprint(genMap(fx, key)) === fingerprint(genMap(fx, key)), `seedKey ${key}：两次生成应逐字节同图`);
  }
  assert(fingerprint(genMap(fx, 'alpha')) !== fingerprint(genMap(fx, 'bravo')), '不同 seedKey 应给出不同的图');
  L('  ✓ 同 seedKey 逐字节同图 · 不同 seedKey 不同图');
}

pt.done();
