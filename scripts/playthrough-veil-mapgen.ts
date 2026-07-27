// 垂帘 boss 帘幕图不变量门（the Pallid Veil·SPEC 深海回响_垂帘boss_SPEC §8.1/§8.2·模板＝playthrough-acephalum-mapgen.ts）
//
// **为什么是门而不是散文**：这只 boss 的整套玩法（SPEC §3/§7）挂在两条拓扑性质上——
//   ① **帘首到入口 ≥ 复活时距表长度**（复活等待是「到帘首跳数」的纯函数·0→2 / 1→3 / 2→5 / **≥3→不复活**，
//      所以只有当入口落在内三环之外，玩家才有一个可以退回去喘气、数人头、规划「一次收割」的安全集结区）；
//   ② **中枢位置不能被拓扑白送**（声呐一记 ping 诚实揭示全图·quirk #219 ⇒ 一张「度数最高的点就是帘首」的图
//      会让 SPEC §10「规则不明牌、倒计时是唯一测距仪」当场失效）。
// 谁把 mapgen 调小、调对称、或让帘首长得比别处粗，这两条会**静默**塌掉——图照出、游戏照跑，只是 SPEC §7
// 那个动词没了。散文拦不住，这个门拦得住（CLAUDE.md 元准则）。
//
// —— ⚠ **环与深度**（读断言前先分清·SPEC §8.1）——
//   **环 ＝ 到帘首的跳数**（复活时距的唯一输入·节点 id 里编的就是它）／**深度 ＝ y 坐标的派生量**
//   （`mapgen-veil.ts` 第 4/7 步「几何优先」：先在极坐标里把树长出来、再把 y 仿射成深度）。
//   本门两个跳数场各算各的：`hopField(map,[v.helm])` 与 `hopField(map,[v.entrance])`，别混着用。
//   ⚠ 老坑：`hopField` **不给不可达节点发键**（不是发 `Infinity`）⇒ 查表一律 `?? Infinity`。
//
// —— ⚠ **形状换过四轮，删掉的断言一条都别加回来** ——
//   · **v1** 的 §E 守「深度＝到入口跳数的严格单调增」+「同一跳数必须同深」⇒ 图是**倒漏斗**，作者否。
//     ⇒ v1.1 起深度是几何的派生量，于是：**近水平那两格深度相同是正确的**（别断言「相邻环差 ≥1m」）、
//     **同一 `layer` 上的两格深度不同也是正确的**（别断言同深）。
//   · **v1.1** 的 §E 守 5a（入口＝全图唯一最浅）⇒ 截图是「一根 10m 的竖杆下面挂一个 6m 的团」，作者否。
//     ⇒ **5a 已删**（作者 2026-07-26 拍板）。
//   · **v1.2** 的 §E / §J 守的是**六条刚性辐条**那版的性质：「枝条数 6」「相位 90°+k·60°」「正上正下恒取
//     最长枝长」「入口偏心率 ∈ [2·armMin, 2·armMax]」「最外环节点数 < 最内环节点数（枝不等长）」——
//     门全绿，**作者仍然否**：形状的种类不对（图心汇聚的辐条＝中枢一眼可见、按枝序挑伙伴的横窜边＝横跨半图
//     的长弦、入口那条枝的特判＝一根笔直的长天线）。**那五条断言随 v2 全部删除**，一条都别捡回来——
//     v2 的图外环节点**多于**内环（配额 ∝ 环号），「最外环 < 最内环」当场就是假的。
//   · **v2（现行·2026-07-27 第四轮）**：形状照作者手画的参考图＝**分叉生长的树 + 就近织网**。
//     §J 换成三条**照着那张图的特征**写的判据（无长弦 / 有分叉 / 叶子散布），见下方各常量注。
//   ⚠ **这个门守不住「它看起来像不像那张图」**：四轮里有三轮是门全绿被作者一眼否掉的。
//     形状类改动的验收标准是 `npm run shoot:sandbox -- --scenes veil_map`，不是本文件。
//
// 覆盖（逐 seed·硬不变量一个 seed 都不许破·编号对齐 SPEC §8.1 那七条）：
//   A. 帘首唯一（`v.helm`）· 是跳数场的唯一源（全图对它可达）· `veil.ts::veilHelmNodeId` 认得出同一格。
//   B. 入口到帘首 ≥ `VEIL_MIN_HELM_HOPS_FROM_ENTRANCE`（**从 veil.ts 派生·门里不抄字面量 3**）。
//   C. 双向连通（每条边两端互相登记·全图从入口可达·无自环无重复）+ 环秩（图不许塌成一棵树）。
//   D. 度数规则（**SPEC 不变量 4 与 7 打架，本门守两条理由的交集**·见 §D 段注）。
//   E. 深度四条（**5b** 帘首落深度带中段 · **5c** 上下两侧各 ≥30% 节点 + 各 ≥60% 半带跨度 · **5d** 全落带内 ·
//      **5e** 入口是一片叶子·**无 5a**）。
//   F. 任何边只连同环或相邻环 · **节点 id 里编的环号 ≡ 真实 BFS 环**（把生成器「树层≡真实环」那条构造保证
//      机制化：织网边一旦连出跨环捷径，id 就在撒谎、复活时距会跟地图对不上 ⇒ 这里当场红）。
//   G. **不对称**（硬：存在非帘首节点度数 ≥ 帘首度数 ⇒「度数最高的点」不再唯一指向中枢）+ 软统计。
//   H. 上浮封口（SPEC §8.2）：入口唯一（`portalKind:'entrance'` ＝ startNodeId ＝ `v.entrance`）·
//      **中间节点一个 ascent_point 都没有**。
//   I. 内容分工（本车道只出拓扑）：非入口节点一律中性 kind · 全图无 eventId / features / combatEncounterId。
//   J. **形状三条（v2·照作者参考图）**：无长弦 · 有分叉 · 叶子散布（+ 规模窗口）。
//   K. 确定性：同 seedKey 两次生成逐字节同图（守 #98）。
//
// 阈值怎么定的：见下方各常量注（一律「把生成器的构造保证复述成断言」或「200 seed × 3 档实测最差值 + 裕量」，
// 且把实测分布打进日志，将来调 mapgen 常量时一眼看得出裕量还剩多少）。
// 房规：能写成硬不变量的别写成统计门；反过来，**没有构造保证的性质别写成硬断言**（写成硬的就是把运气
// 当保证，第一次调常量就 flake）——每条软门的注里都写明它属于后者的理由与实测值。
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
 * 规模窗口（**软**：SPEC §14.2 明写「节点数与图半径、枝的条数与长度分布 defer」）。这里只兜两端的荒谬值——
 * 太小则树撑不出「内三环 + 外圈叶子」，太大则一记 ping 看不清全貌（SPEC §10 声呐诚实全图揭示）。
 * **实测（2026-07-27·v2·三档夹具各 200 seed）：26–32 / 33–34 / 26–32**（作者参考图 ~28 个圈）。
 * 两端各留裕量。作者调规模时按门日志重定。**占位·待作者统一调**。
 */
const NODES_MIN = 18;
const NODES_MAX = 40;

/**
 * **无长弦**（作者参考图特征 ②「边全都短且局部，全图没有一条横跨整张图的长弦」·**逐图硬**）——
 * 判据＝**最长边 ≤ K × 中位边**（用节点的 `(x, depth)` 算欧氏长度·两者同一个米制）。
 *
 * 这一条是 v1.2 翻车点之一的照妖镜：那版的横窜边按「枝序差 / 环差」挑伙伴、**完全不看几何距离**
 * ⇒ 图上能出现横跨半张图的弦（那种边的长度是中位边的 4–5 倍，这条会当场红）。
 * v2 起是构造保证：树边的角度偏移由弦长上限反解（`mapgen-veil.ts::EDGE_MAX_UNITS`）、织网边只连
 * 「欧氏距离 ≤ `WEAVE_MAX_DIST`」的邻居。
 *
 * **实测（本门自己的 200×3 样本）：1.26–1.95 / 1.42–2.28 / 窄带 1.45–2.56** ⇒ 阈值 3.0。
 * ⚠ **窄带那一档为什么高**：`depth` 取整到整米，而窄带（8m）的 `stepY` 只有 ~0.9 m/环
 * ⇒ 取整噪声占到边长的一大截，把比值抬起来。这不是形状问题，是量化噪声——**别为它去改生成器**。
 * ⚠ 阈值看着松，但它要拦的东西离得很远：v1.2 那种横跨半张图的弦是中位边的 **4–5 倍**。
 */
const MAX_EDGE_RATIO = 3.0;

/**
 * **有分叉**（作者参考图特征 ①「一条枝走两三格会分叉成两条子枝，子枝再分叉」·**逐图硬**）——
 * 判据＝环 `1..maxRing−1` 里，**向外（环 +1）有 ≥2 个邻居**的节点占比。
 *
 * 它盯的退化正是 v1.2 那版：N 条**直链**辐条时每个节点向外恰好 1 个邻居 ⇒ 占比 0，这条当场红。
 * ⚠ 判据数的是**邻居**不是「树的子节点」：门看不见生成器的父子表（房规：两套算式对拍、不 import），
 * 而且**画出来是不是一个岔口**本来就只取决于「从这个点往外有几条边」——织网织出来的那一条同样算数。
 *
 * **实测：0.30–0.55 / 0.31–0.55 / 0.30–0.55（逐图）** ⇒ 阈值 0.2（最差值再打七折）。
 * ⚠ 别看着「才 0.4」就以为树不够分叉：分母里含**最外那一环之内的每一环**，而最外一环是稀疏须边
 * （`mapgen-veil.ts::RIM_FRINGE_RATIO`）⇒ 倒数第二环那一批点里本来就有大半只挂 0–1 个须。
 * 真正的退化（N 条直链辐条）会把这个数打到 **0**，离阈值远得很。
 */
const MIN_FORK_SHARE = 0.2;

/**
 * **叶子散布**（作者参考图特征 ③「很多度数 1 的圆圈挂在外围，上/左/下/右各有几个，每个只挂一节」）——
 * 两条：① 叶子数量下限（**逐图硬**·生成器侧有构造保证 `LEAF_FLOOR`）；
 *       ② 叶子不许挤在一个方向上：以帘首为原点分四象限，**至少 2 个象限里有叶子**（逐图硬）
 *          ＋ **≥3 个象限**的达标率（软·见下）。
 *
 * ⚠ **为什么「≥3 象限」只能是软的**：叶子的**角度**是均匀的（楔形按子树叶子数分配 ⇒ 构造性），但
 * 「有几片叶子落进哪个象限」是掷点的结果，**没有任何一步构造保证它 ≥3**——写成硬断言就是把运气当保证。
 * **实测达标率 100% / 99.5% / 99.5%**（600 张里 2 张只占 2 个象限）· 叶子数逐图 6–14 ⇒ 阈值 0.95 / 下限 5。
 */
const MIN_LEAVES = 5;
const MIN_LEAF_QUADRANTS = 2;
const MIN_LEAF_QUADRANT3_RATE = 0.95;

/**
 * 环秩（＝边−点+1·连通图）**硬**下限 + 软线。它盯的退化：图塌成一棵树（织网被掷没 / 环秩修复 pass 被删）
 * ——那时每个内部节点都是割点、退路唯一，SPEC §4.3「逃跑只能退进已清理的相邻节点」的选择塌成单行道。
 * 生成器侧有一条补边的安全阀（`WEAVE_MIN_CYCLES = 3`），但它在「候选被找光」时补不满
 * ⇒ **硬线只敢写 2**（房规：没有构造保证的别写成硬断言），真正的读数是下面那条达标率。
 * **实测：3–15 / 3–16 / 3–15；≥4 的占比 98.5% / 99.5% / 98.5%** ⇒ 软线 4、达标率阈值 0.85。
 */
const MIN_CYCLE_RANK = 2;
const SOFT_CYCLE_RANK = 4;
const MIN_CYCLE_RATE = 0.85;

/**
 * **不对称的裕量读数**（硬断言在 §G·这条是它的「还剩多少余量」）＝**候选集大小**：
 * 度数 ≥ 帘首度数的节点数（含帘首自己）——即一个用「找度数最高的点」这个启发式去猜中枢的玩家，
 * 必须在几个点之间猜。硬门只要求 ≥2（帘首不是唯一最高）；这条要求**平均**候选集不许贴着 2 那条线。
 *
 * ⚠ **为什么判据是「≥（并列）」而不是「>（严格超过）」**：让生成器去追求「严格超过帘首」听起来更狠，
 * 其实更糟——那会造出一条**确定性的反向读数**（「度数最高的那个一定不是中枢 ⇒ 看第二名」）。
 * 并列才是中性的：帘首落在最高分的那一撮里，谁也认不出。这条别改成 `>`。
 *
 * **v2 起这条基本是白给的**：帘首度数只有 3–4（作者参考图特征 ④「没有一个点连着五六条边」），跟中段
 * 那些点同一个量级 ⇒ 候选集从 v1.2 的 2.71–3.35 涨到 **12.28 / 12.51 / 12.28（逐图 4–22）**。
 * 阈值 6.0（远低于实测·留给「作者把帘首子节点数调到 4、把织网掷点调稀」那种组合）。
 * ⚠ 历史教训值得记着：把枝条数当规模旋钮那一版（帘首度数 7）候选集**恒等于 2.00**＝一记 ping 把中枢
 * 缩到二选一。硬门当时是绿的，红的是这条软门。**别让帘首比别处粗**。
 */
const MIN_MEAN_HELM_DEGREE_TIES = 6.0;

/**
 * **不变量 5b**（帘首落深度带中段）的容差，× 深度带宽。构造上帘首在图心（极半径 0）⇒ 深度恒 `round((d0+d1)/2)`
 * ⇒ 误差 ≤0.5m，15% 是给「将来真想让帘首偏一点」留的余地，不是实测线。
 * 它盯住的退化：**帘首贴到带底 ⇒ 形状退回 v1 那个倒漏斗**（那版帘首落在 106m/带 95–115、看着也在中段，
 * 所以这一条单独不够——「不是漏斗 / 不是竖杆 + 团」的看门人是下面 5c 那两条**跨度**判据）。
 */
const HELM_MID_BAND_TOL = 0.15;

/**
 * **不变量 5c 的两条判据**（**硬**·这是「不是竖杆 + 团」的看门人）——
 *
 * ⚠ **v1.1 那条判据（「两侧各 ≥1 个节点」+「占比均值 ≥25%」）放行了作者当场否掉的那张图**：截图是
 * 「一根 10m 的竖杆下面挂一个 6m 的团」，上方**确实**有节点、占比也**确实**过线——因为那两条只数**个数**。
 * ⇒ 现行判据是「逐图 + 跨度」：
 *   · `MIN_SIDE_SHARE`：上/下两侧的节点数各 ≥ 非帘首节点的 30%（实测逐图最小 0.41 / 0.42 / 0.38）。
 *   · `MIN_SIDE_SPAN_RATIO`：上/下两侧的**深度跨度**各 ≥ 半带的 60%（实测逐图最小 0.80 / 0.80 / 0.75）。
 * **v2 的构造来源换了**：不再靠「把枝的相位钉死在 90°+k·60°」（那就是刚性辐条·作者否），而是
 * `mapgen-veil.ts` 第 7 步的**取向归一**——整丛树绕帘首旋到「上下最平衡」的那个角度，**形状一个字节不改**。
 */
const MIN_SIDE_SHARE = 0.3;
const MIN_SIDE_SPAN_RATIO = 0.6;

/**
 * 入口深度窗（× 带宽·从带顶量起）——**门这边独立写一份、不 import 生成器的常量**（两套对拍的房规：
 * 生成器改了数、门不跟着改就会红，逼人来看一眼这是不是有意的）。语义见 `mapgen-veil.ts` 那个常量档头。
 */
const ENTRANCE_DEPTH_WINDOW_FRAC = 0.25;

/**
 * 夹具三档（SPEC §14.2：节点数与图半径 defer ⇒ 门必须跨规模扫，否则落点车道换个 layerCount 就漏检）。
 * 深度窗照 SPEC §8 拍的 `depthRange:[95,115]`（落点入口 95m 稳落 tier 1）；另加一档更窄的带（span 8m）
 * ——它盯的是**取整裕量**那一支：深度由 y 派生 ⇒ 带越窄，「上下两侧各占 60% 半带跨度」的米制裕量越薄
 * （也是 `MAX_EDGE_RATIO` 那条噪声最大的一档·见该常量注）。
 */
const FIXTURES: Array<{ label: string; d0: number; d1: number; layerCount: number }> = [
  { label: 'SPEC §8 建议档 95–115m · layerCount 4', d0: 95, d1: 115, layerCount: 4 },
  { label: '大图 95–115m · layerCount 8', d0: 95, d1: 115, layerCount: 8 },
  { label: '窄带 98–106m · layerCount 6', d0: 98, d1: 106, layerCount: 6 },
];

/**
 * 门自备的 ZoneDef 字面量（**刻意不碰 src/data/zones\*** ——真实落点属 SPEC §13 lane ⑤，本门只测生成器本身）。
 * 字段照 playthrough-acephalum-mapgen 的同款做法窄化。
 * ⚠ **刻意不填 `orientation` / `layoutStyle` / `scatterDomain`**：帘幕图的形状由 `mapgen-veil.ts` 自己长出来
 * （它一次都不读撒点域），落点车道填什么都不该改拓扑——这条夹具就是那件事的门。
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

/** 从节点 id 里取回「计划环号」（`v.r<环>.<序>`）。帘首/入口不编环号 ⇒ null（它们各有专门断言）。 */
function ringFromId(id: string): number | null {
  const m = /^v\.r(\d+)\.\d+$/.exec(id);
  return m ? Number(m[1]) : null;
}

/** 中位数（逐图边长用·长度不多，直接排序）。 */
function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
}

// ── A–J. 逐 seed 不变量 ─────────────────────────────────────────────────
L(`\n========== 帘幕图不变量（${SEEDS} seed × ${FIXTURES.length} 档夹具） ==========`);
L(
  `  帘首最小跳数阈值 = VEIL_MIN_HELM_HOPS_FROM_ENTRANCE = ${VEIL_MIN_HELM_HOPS_FROM_ENTRANCE}` +
    `（派生自 veil.ts 的复活时距表·门里不抄字面量）`,
);
for (const fx of FIXTURES) {
  let minNodes = Infinity;
  let maxNodes = -Infinity;
  let minHelmHops = Infinity;
  let maxHelmHops = -Infinity;
  let minEcc = Infinity;
  let maxEcc = -Infinity;
  let minCycleRank = Infinity;
  let maxCycleRank = -Infinity;
  let softCycleOk = 0;
  let tieSum = 0;
  let minTies = Infinity;
  let maxTies = -Infinity;
  let minHelmDepth = Infinity;
  let maxHelmDepth = -Infinity;
  let minEntranceDepth = Infinity;
  let maxEntranceDepth = -Infinity;
  let minLeaves = Infinity;
  let maxLeaves = -Infinity;
  let quad3Ok = 0;
  let minEdgeRatio = Infinity;
  let maxEdgeRatio = -Infinity;
  let minForkShare = Infinity;
  let maxForkShare = -Infinity;
  let minHelmDegree = Infinity;
  let maxAnyDegree = -Infinity;
  let minNodeDepth = Infinity;
  let maxNodeDepth = -Infinity;
  let minOffCorridorAbove = Infinity; // 「浅于帘首、不在入口走廊上」的节点数（＝「不是倒漏斗」的看门读数·v1 恒 0）
  let sideShareSum = 0;
  let minSideShare = Infinity;
  let sideSpanSum = 0;
  let minSideSpan = Infinity;

  for (let i = 0; i < SEEDS; i++) {
    const seedKey = `s${i}`;
    const tag = `${fx.label}·seed ${seedKey}`;
    const map = genMap(fx, seedKey);
    const ids = Object.keys(map.nodes);

    // —— 规模（软窗口·见 NODES_MIN/MAX 注）——
    assert(
      ids.length >= NODES_MIN && ids.length <= NODES_MAX,
      `${tag}：节点数 ${ids.length} 越出软窗口 ${NODES_MIN}–${NODES_MAX}（规模本身 defer·越界说明环数/每环配额被改动·按门日志重定）`,
    );
    minNodes = Math.min(minNodes, ids.length);
    maxNodes = Math.max(maxNodes, ids.length);

    // ── H. 入口 / 上浮封口（SPEC §8.2）────────────────────────────────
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

    // ── A. 帘首唯一 + 是跳数场的唯一源 ────────────────────────────────
    assert(
      map.nodes[VEIL_HELM_NODE_ID] !== undefined,
      `${tag}：图上应有帘首 ${VEIL_HELM_NODE_ID}（SPEC §8.1 不变量 1·战斗层按这个 id 算复活时距）`,
    );
    assert(
      veilHelmNodeId(map) === VEIL_HELM_NODE_ID,
      `${tag}：veil.ts::veilHelmNodeId 认不出 mapgen 钉的帘首（两处口径漂了 ⇒ 战斗层算的复活时距跟地图对不上）`,
    );
    const fromHelm = hopField(map, [VEIL_HELM_NODE_ID]); // ⚠ 不可达节点无键（见档头老坑）
    for (const id of ids) {
      assert(
        fromHelm[id] !== undefined,
        `${tag}：${id} 到帘首不可达——帘首不再是跳数场的唯一源（SPEC §8.1 不变量 1），那一格会静默变成「永不复活」`,
      );
    }

    // ── B. 入口到帘首 ≥ 表长（**构造保证**：入口是**最外那一环**（须边）上的一片叶子，
    //       而最外环 ＝ `表长 + 1`（+ layerCount 的加成）⇒ 实测恒 ＝ 4 / 5 / 4，不是贴着 3 那条线）────
    const fromEntrance = hopField(map, [map.startNodeId]);
    const helmHops = fromEntrance[VEIL_HELM_NODE_ID] ?? Infinity;
    assert(
      helmHops >= VEIL_MIN_HELM_HOPS_FROM_ENTRANCE,
      `${tag}：帘首到入口只有 ${helmHops} 跳（< ${VEIL_MIN_HELM_HOPS_FROM_ENTRANCE}）——内三环盖住了入口，` +
        'SPEC §3「≥3 跳不复活」的安全集结区不存在，§7 的「先削后一次收割」当场没有地方成立',
    );
    minHelmHops = Math.min(minHelmHops, helmHops);
    maxHelmHops = Math.max(maxHelmHops, helmHops);

    // ── C. 双向连通 + 环秩（SPEC §8.1 不变量 3）────────────────────────
    let edgeCount = 0;
    for (const id of ids) {
      const n = map.nodes[id];
      assert(fromEntrance[id] !== undefined, `${tag}：${id} 与入口不连通`);
      edgeCount += n.connectsTo.length;
      for (const v of n.connectsTo) {
        assert(map.nodes[v] !== undefined, `${tag}：${id} 指向不存在的节点 ${v}`);
        assert(
          map.nodes[v].connectsTo.includes(id),
          `${tag}：${id}→${v} 是单向边（帘幕必须双向·SPEC §8.1 不变量 3「能退回来」）`,
        );
      }
      assert(new Set(n.connectsTo).size === n.connectsTo.length, `${tag}：${id}.connectsTo 有重复项`);
      assert(!n.connectsTo.includes(id), `${tag}：${id} 自环`);
    }
    edgeCount /= 2;
    const cycleRank = edgeCount - ids.length + 1; // 连通图：环秩 = 边 − 点 + 1
    assert(
      cycleRank >= MIN_CYCLE_RANK,
      `${tag}：环秩 ${cycleRank} < ${MIN_CYCLE_RANK}——织网边没了，图塌成一棵树，退路唯一（见 MIN_CYCLE_RANK 注）`,
    );
    if (cycleRank >= SOFT_CYCLE_RANK) softCycleOk++;
    minCycleRank = Math.min(minCycleRank, cycleRank);
    maxCycleRank = Math.max(maxCycleRank, cycleRank);

    // ── D. 度数规则（**SPEC 不变量 4 与 7 的交集**）────────────────────
    // SPEC §8.1 原文两条互相打架：不变量 4「每个 ≥1 跳节点至少两条出边」把不变量 7「死头只许出现在 ≥3 跳
    // 外圈」整个吃掉了。两条都在 §15.2「我加的·可推翻」表里（第 1、2 项）。本门守**两条各自理由的交集**：
    //   · 内环（到帘首 1..表长−1 跳＝**会复活**那几环）⇒ degree ≥ 2：不许长出「进去只有一条退路」的死枝
    //     ——SPEC §4.3 逃跑只能退进**已清理**的相邻节点，死枝会把「被堵住」从战术困境变成地图坑人。
    //     构造来源＝生成器强制「环 < 表长的每个节点至少分叉出一个子节点」。
    //   · 外圈（≥ 表长跳＝**不复活**）⇒ 允许 degree 1：那里卡住也走得掉，而且**入口本身就是一片合法的
    //     叶子**——不变量 7 要保的正是这个。
    //   · 帘首（0 跳）⇒ degree ≥ 2（它是图心）。
    let outerDeadEnds = 0;
    for (const id of ids) {
      const deg = map.nodes[id].connectsTo.length;
      const ring = fromHelm[id] ?? Infinity;
      if (ring === 0) {
        assert(deg >= 2, `${tag}：帘首度数 ${deg} < 2——图心只挂着一条枝，这不是一丛树（SPEC §8.1 形状）`);
      } else if (ring < VEIL_MIN_HELM_HOPS_FROM_ENTRANCE) {
        assert(
          deg >= 2,
          `${tag}：${id}（到帘首 ${ring} 跳＝会复活的内环）degree ${deg} < 2——长出了「进去只有一条退路」的死枝，` +
            'SPEC §4.3 的「被堵住」会从战术困境变成地图坑人（这是 SPEC 不变量 4 与 7 取交集后的口径·见本段注）',
        );
      } else if (deg === 1) {
        outerDeadEnds++;
      }
      assert(deg >= 1, `${tag}：${id} 是孤点`);
    }
    // 入口是**叶子**（SPEC §8.1 形状）⇒ 外圈至少有它这一个死头。
    assert(
      outerDeadEnds >= 1,
      `${tag}：外圈一个死头都没有——入口不再是一片叶子，图被织成了一张闭合的网（SPEC §8.1 不变量 7 要保的就是这个）`,
    );

    // ── E. 深度 ＝ y 坐标的派生量（SPEC §8.1 不变量 **5b/5c/5d/5e**·**没有 5a**）──
    // ⚠ 别把 v1 那两条加回来（「同一跳数必须同深」「逐跳严格加深」）——它们正是倒漏斗的根因。
    // ⚠ 也别把 v1.1 的 5a（「入口＝全图唯一最浅、恰为 d0」）加回来——它正是那根竖杆的来源，作者已拍板删。
    const helmDepth = map.nodes[VEIL_HELM_NODE_ID].depth;
    const helmX = map.nodes[VEIL_HELM_NODE_ID].x ?? 0;
    const dMid = (fx.d0 + fx.d1) / 2;
    const bandSpan = fx.d1 - fx.d0;
    const halfSpan = bandSpan / 2;
    let ecc = 0;
    let above = 0; // 浅于帘首
    let below = 0; // 深于帘首
    let aboveOffCorridor = 0; // 浅于帘首、**且不在入口走廊上** ⇒ 真发散的直接证据（v1 恒 0）
    let shallowest = Infinity;
    let deepest = -Infinity;
    for (const id of ids) {
      const nd = map.nodes[id];
      const e = fromEntrance[id] ?? Infinity;
      assert(typeof nd.x === 'number' && Number.isFinite(nd.x), `${tag}：${id} 缺 x 坐标（真 2D 撒点 #326）`);
      // 5d：全落带内（生成器的 clamp 的对照·构造上 |y·stepY| ≤ 半带宽 ⇒ 本来就在带内）
      assert(nd.depth >= fx.d0 && nd.depth <= fx.d1, `${tag}：${id} 深度 ${nd.depth} 越出 [${fx.d0},${fx.d1}]（不变量 5d）`);
      assert(nd.layer === e, `${tag}：${id}.layer=${nd.layer} 应等于到入口的跳数 ${e}（全仓 layer 口径）`);
      ecc = Math.max(ecc, e);
      minNodeDepth = Math.min(minNodeDepth, nd.depth);
      maxNodeDepth = Math.max(maxNodeDepth, nd.depth);
      shallowest = Math.min(shallowest, nd.depth);
      deepest = Math.max(deepest, nd.depth);
      if (id === VEIL_HELM_NODE_ID) continue;
      // **入口走廊** ＝ 落在「入口→帘首」某条最短路上的节点。判据＝`到入口 + 到帘首 === 入口到帘首`。
      // 门自己算，不 import 生成器的树结构（两套算式对拍的房规）。
      const onCorridor = e + (fromHelm[id] ?? Infinity) === helmHops;
      if (nd.depth < helmDepth) {
        above++;
        if (!onCorridor) aboveOffCorridor++;
      } else if (nd.depth > helmDepth) below++;
    }
    // 5e：**入口是一片叶子**——degree 1 且到帘首 ≥ 复活时距表长。
    // 构造＝入口只从「最外那一环上 degree 1」的叶子里挑（`mapgen-veil.ts` 第 5b 步·SPEC §8.2「帘子的外缘」）。
    // ⚠ 这条守的是**机制**（SPEC §3「≥3 不复活的外圈」＝安全集结区），不是观感；§B 从跳数场那一侧
    // 复算同一件事，这里补的是「它必须是**叶子**」那一半。
    assert(
      map.nodes[map.startNodeId].connectsTo.length === 1,
      `${tag}：入口 degree ${map.nodes[map.startNodeId].connectsTo.length} ≠ 1——入口不再是一片叶子` +
        '（SPEC §8.1 不变量 5e/7·入口被织网缝上了 ⇒ 入口到帘首多出第二条路、跳数场变形）',
    );
    // **5f：入口落在深度带最上一档窗口内**（作者 2026-07-27 拍·`ENTRANCE_DEPTH_WINDOW_FRAC`）。
    // 守的是「海图声明的深度档 ≡ 潜内真实起点的深度档」：`depthTiers.ts` 判档读的是 `zone.depthRange[0]`
    // ＝**声明值**、不读节点，而 v2 起入口是外圈随便一片叶子 ⇒ 曾能落到带底（`[95,115]` 上实测 115m）。
    // ⚠ 这**不是** v1.1 那条被作者否掉的 5a（「入口＝全图唯一最浅」＋为它加几何特权 ⇒ 那根竖杆）：
    // 窗口内通常有好几片叶子、照样随机挑，入口没有任何几何特权。门这边**独立复算**窗口线（不 import
    // 生成器的常量），两套对拍。
    const entranceDepth = map.nodes[map.startNodeId].depth;
    const entranceCap = fx.d0 + bandSpan * ENTRANCE_DEPTH_WINDOW_FRAC;
    assert(
      entranceDepth <= entranceCap,
      `${tag}：入口深度 ${entranceDepth}m 越出窗口 [${fx.d0}, ${entranceCap}]m` +
        '——海图/灯塔按 zone.depthRange[0] 归档，潜内起点却落到别的深度档去了（SPEC §8·不变量 5f）',
    );
    minEntranceDepth = Math.min(minEntranceDepth, entranceDepth);
    maxEntranceDepth = Math.max(maxEntranceDepth, entranceDepth);
    // 5b：帘首落深度带中段（构造＝帘首在图心、极半径 0 ⇒ 深度恒 round(dMid)）
    assert(
      Math.abs(helmDepth - dMid) <= bandSpan * HELM_MID_BAND_TOL,
      `${tag}：帘首深度 ${helmDepth}m 偏离带中段 ${dMid}m 超过 ${(HELM_MID_BAND_TOL * 100).toFixed(0)}%×${bandSpan}m` +
        '——「图有个中心」的深度侧兑现失守（帘首贴到带底就退回 v1 那个倒漏斗了·SPEC §8.1 不变量 5b）',
    );
    // 5c（**硬**）：树在帘首上下两侧都要**够开**——两条判据，缺一条就放行「竖杆 + 团」。
    const nonHelm = Math.max(1, ids.length - 1);
    const aboveShare = above / nonHelm;
    const belowShare = below / nonHelm;
    assert(
      aboveShare >= MIN_SIDE_SHARE && belowShare >= MIN_SIDE_SHARE,
      `${tag}：帘首上下两侧的节点占比 ${(aboveShare * 100).toFixed(1)}% / ${(belowShare * 100).toFixed(1)}%` +
        `（各需 ≥${(MIN_SIDE_SHARE * 100).toFixed(0)}%）——图在往单侧塌（SPEC §8.1 不变量 5c·生成器第 7 步的取向归一失效了？）`,
    );
    const aboveSpanRatio = (helmDepth - shallowest) / halfSpan;
    const belowSpanRatio = (deepest - helmDepth) / halfSpan;
    assert(
      aboveSpanRatio >= MIN_SIDE_SPAN_RATIO && belowSpanRatio >= MIN_SIDE_SPAN_RATIO,
      `${tag}：帘首上下两侧的深度跨度只占半带的 ${(aboveSpanRatio * 100).toFixed(1)}% / ${(belowSpanRatio * 100).toFixed(1)}%` +
        `（各需 ≥${(MIN_SIDE_SPAN_RATIO * 100).toFixed(0)}%·半带 ${halfSpan}m）——图撑不满深度带：` +
        '有一侧缩成一小撮（v1.1 那张「一根 10m 的竖杆下面挂一个 6m 的团」就是在这条上翻的·SPEC §8.1 不变量 5c）',
    );
    assert(
      aboveOffCorridor >= 1,
      `${tag}：帘首之上只剩入口那条走廊——其余的枝被挤到帘首以下了（形状退回 v1 的「倒漏斗」）`,
    );
    minOffCorridorAbove = Math.min(minOffCorridorAbove, aboveOffCorridor);
    const sideShare = Math.min(aboveShare, belowShare);
    sideShareSum += sideShare;
    minSideShare = Math.min(minSideShare, sideShare);
    const sideSpan = Math.min(aboveSpanRatio, belowSpanRatio);
    sideSpanSum += sideSpan;
    minSideSpan = Math.min(minSideSpan, sideSpan);
    minEcc = Math.min(minEcc, ecc);
    maxEcc = Math.max(maxEcc, ecc);
    minHelmDepth = Math.min(minHelmDepth, helmDepth);
    maxHelmDepth = Math.max(maxHelmDepth, helmDepth);

    // ── F. 边只连同环或相邻环 + id 编的环号 ≡ 真实环（SPEC §8.1 不变量 6）──
    let maxRing = 0;
    for (const id of ids) {
      const ring = fromHelm[id] ?? Infinity;
      if (Number.isFinite(ring)) maxRing = Math.max(maxRing, ring);
      const coded = ringFromId(id);
      assert(
        coded === null || coded === ring,
        `${tag}：${id} 的 id 里编着第 ${coded} 环，实际到帘首 ${ring} 跳——织网边连出了跨环捷径，` +
          'id 在撒谎（生成器的「树层 ≡ 真实环」构造保证破了 ⇒ 复活时距会跟玩家读到的地图对不上）',
      );
      for (const v of map.nodes[id].connectsTo) {
        const rv = fromHelm[v] ?? Infinity;
        assert(
          Math.abs(ring - rv) <= 1,
          `${tag}：${id}(环 ${ring}) — ${v}(环 ${rv}) 跨了不止一环（SPEC §8.1 不变量 6）`,
        );
      }
    }

    // ── G. 不对称（**硬**·SPEC §8.1 ⚠ / §14.1⑨）────────────────────────
    // 判据＝「度数最高的点」不再唯一指向中枢：至少有一个非帘首节点度数 ≥ 帘首度数。
    // v2 起帘首只长 3–4 个子节点、且没有任何 pass 会往它身上加边（作者参考图特征 ④「中间那些点的度数
    // 是 3–4、没有一个点连着五六条边」）⇒ 这条几乎是白给的；生成器侧另有一个构造性修复 pass 兜底。
    const helmDeg = map.nodes[VEIL_HELM_NODE_ID].connectsTo.length;
    let maxOtherDeg = 0;
    let candidates = 0; // 度数 ≥ 帘首度数的点数（含帘首）＝「按度数猜中枢」要猜几个
    for (const id of ids) {
      const deg = map.nodes[id].connectsTo.length;
      if (deg >= helmDeg) candidates++;
      if (id !== VEIL_HELM_NODE_ID) maxOtherDeg = Math.max(maxOtherDeg, deg);
      maxAnyDegree = Math.max(maxAnyDegree, deg);
    }
    assert(
      maxOtherDeg >= helmDeg,
      `${tag}：帘首度数 ${helmDeg} 严格高于全图任何其它点（最高 ${maxOtherDeg}）——声呐一记 ping 诚实揭示拓扑` +
        '（quirk #219），这等于把中枢位置白送，SPEC §10「规则不明牌、倒计时是唯一测距仪」当场失效（§8.1 ⚠ 硬要求）',
    );
    tieSum += candidates;
    minTies = Math.min(minTies, candidates);
    maxTies = Math.max(maxTies, candidates);
    minHelmDegree = Math.min(minHelmDegree, helmDeg);

    // ── J①. **无长弦**（作者参考图特征 ②·见 MAX_EDGE_RATIO 注）──────────
    const lens: number[] = [];
    for (const id of ids) {
      const a = map.nodes[id];
      for (const v of a.connectsTo) {
        if (id >= v) continue; // 每条边只量一次
        const b = map.nodes[v];
        lens.push(Math.hypot((a.x ?? 0) - (b.x ?? 0), a.depth - b.depth));
      }
    }
    const medLen = Math.max(1e-9, median(lens));
    const edgeRatio = Math.max(...lens) / medLen;
    assert(
      edgeRatio <= MAX_EDGE_RATIO,
      `${tag}：最长边是中位边的 ${edgeRatio.toFixed(2)} 倍（上限 ${MAX_EDGE_RATIO}）——图上出现了横跨整张图的长弦。` +
        '作者参考图特征 ②「边全都短且局部」失守（v1.2 那版按枝序挑横窜伙伴、不看几何距离，正是这么翻的）',
    );
    minEdgeRatio = Math.min(minEdgeRatio, edgeRatio);
    maxEdgeRatio = Math.max(maxEdgeRatio, edgeRatio);

    // ── J②. **有分叉**（作者参考图特征 ①·见 MIN_FORK_SHARE 注）──────────
    let forkCand = 0;
    let forked = 0;
    for (const id of ids) {
      const ring = fromHelm[id] ?? Infinity;
      if (!(ring >= 1 && ring <= maxRing - 1)) continue;
      forkCand++;
      let outward = 0;
      for (const v of map.nodes[id].connectsTo) if ((fromHelm[v] ?? Infinity) === ring + 1) outward++;
      if (outward >= 2) forked++;
    }
    const forkShare = forkCand > 0 ? forked / forkCand : 0;
    assert(
      forkShare >= MIN_FORK_SHARE,
      `${tag}：环 1..${maxRing - 1} 里只有 ${(forkShare * 100).toFixed(1)}% 的节点向外分叉出 ≥2 条边` +
        `（要求 ≥${(MIN_FORK_SHARE * 100).toFixed(0)}%）——树不再分叉，退回「N 条直链辐条」那种形状（v1.2·作者否）`,
    );
    minForkShare = Math.min(minForkShare, forkShare);
    maxForkShare = Math.max(maxForkShare, forkShare);

    // ── J③. **叶子散布**（作者参考图特征 ③·见 MIN_LEAVES 注）────────────
    const quadrants = new Set<number>();
    let leaves = 0;
    for (const id of ids) {
      if (map.nodes[id].connectsTo.length !== 1) continue;
      leaves++;
      const nd = map.nodes[id];
      quadrants.add(((nd.x ?? 0) >= helmX ? 2 : 0) + (nd.depth >= helmDepth ? 1 : 0));
    }
    assert(
      leaves >= MIN_LEAVES,
      `${tag}：全图只有 ${leaves} 片叶子（degree 1·要求 ≥${MIN_LEAVES}）——外圈那一圈「挂一节的短尾巴」被织网缝光了` +
        '（作者参考图特征 ③）。生成器侧的 LEAF_FLOOR 失效了？',
    );
    assert(
      quadrants.size >= MIN_LEAF_QUADRANTS,
      `${tag}：${leaves} 片叶子全挤在 ${quadrants.size} 个象限里（以帘首为原点·要求 ≥${MIN_LEAF_QUADRANTS}）——` +
        '叶子该散在上/左/下/右各处（作者参考图特征 ③），不是长在一个方向上',
    );
    if (quadrants.size >= 3) quad3Ok++;
    minLeaves = Math.min(minLeaves, leaves);
    maxLeaves = Math.max(maxLeaves, leaves);

    // ── I. 内容分工（本车道只出拓扑·内容归 SPEC §13 lane ①④⑤）────────
    for (const id of ids) {
      const n = map.nodes[id] as unknown as Record<string, unknown>;
      assert(n.eventId === undefined, `${tag}：${id} 带了 eventId（帘幕节点内容不属 mapgen 车道）`);
      assert(n.features === undefined, `${tag}：${id} 带了 features（同上）`);
      assert(n.combatEncounterId === undefined, `${tag}：${id} 带了 combatEncounterId（遭遇落点属别的车道）`);
      assert(
        id === VEIL_ENTRANCE_NODE_ID || map.nodes[id].kind === 'rest',
        `${tag}：${id} 的 kind 应是中性 'rest'（当前 ${map.nodes[id].kind}）`,
      );
    }
  }

  const softRate = softCycleOk / SEEDS;
  const meanTies = tieSum / SEEDS;
  const quad3Rate = quad3Ok / SEEDS;
  const meanSideShare = sideShareSum / SEEDS;
  const meanSideSpan = sideSpanSum / SEEDS;
  L(`  【${fx.label}】`);
  L(`    ✓ 规模 ${minNodes}–${maxNodes}（软窗口 ${NODES_MIN}–${NODES_MAX}）`);
  L(
    `    ✓ 帘首→入口跳数 ${minHelmHops}–${maxHelmHops} / 硬阈值 ≥${VEIL_MIN_HELM_HOPS_FROM_ENTRANCE}（构造保证·无重摇）；` +
      `入口偏心率 ${minEcc}–${maxEcc}（读数·不设门）；入口 degree 恒 1（叶子·5e）`,
  );
  L(
    `    ✓ 帘首深度 ${minHelmDepth}–${maxHelmDepth}m（带中段 ${(fx.d0 + fx.d1) / 2}m·容差 ${(HELM_MID_BAND_TOL * 100).toFixed(0)}%）；` +
      `全图深度 ${minNodeDepth}–${maxNodeDepth}m ⊂ [${fx.d0},${fx.d1}]（帘首/带顶/带底 全是 [d0,d1] 的派生·非硬编码）`,
  );
  L(
    `    ✓ **入口深度 ${minEntranceDepth}–${maxEntranceDepth}m ⊆ 窗口 [${fx.d0},${fx.d0 + (fx.d1 - fx.d0) * ENTRANCE_DEPTH_WINDOW_FRAC}]m**` +
      `（不变量 5f·海图按 depthRange[0] 归档 ⇒ 潜内起点不许跨档；窗内仍随机挑叶子·非 v1.1 那条「唯一最浅」）`,
  );
  L(
    `    ✓ 上下都够开（5c 两条硬判据）：两侧节点占比 min 逐图 ${minSideShare.toFixed(2)}·均值 ${meanSideShare.toFixed(2)}` +
      ` / 阈值 ${MIN_SIDE_SHARE}；两侧深度跨度 min 逐图 ${minSideSpan.toFixed(2)}·均值 ${meanSideSpan.toFixed(2)}` +
      ` / 阈值 ${MIN_SIDE_SPAN_RATIO}（× 半带）；「浅于帘首且不在入口走廊」的节点逐图最少 ${minOffCorridorAbove} 个（v1 那版恒 0）`,
  );
  L(
    `    ✓ **形状三条**（照作者参考图·v2）：最长/中位边 ${minEdgeRatio.toFixed(2)}–${maxEdgeRatio.toFixed(2)} / 上限 ${MAX_EDGE_RATIO}；` +
      `分叉率 ${minForkShare.toFixed(2)}–${maxForkShare.toFixed(2)} / 下限 ${MIN_FORK_SHARE}；` +
      `叶子 ${minLeaves}–${maxLeaves} 片 / 下限 ${MIN_LEAVES}·占 ≥3 象限的图 ${(quad3Rate * 100).toFixed(1)}%（阈值 ${MIN_LEAF_QUADRANT3_RATE * 100}%）`,
  );
  L(
    `    ✓ 度数：帘首 ${minHelmDegree}–（全图最高 ${maxAnyDegree}）；「按度数猜中枢」的候选集 ${minTies}–${maxTies} 个` +
      `·均值 ${meanTies.toFixed(2)} / 阈值 ${MIN_MEAN_HELM_DEGREE_TIES}（非帘首最高度数 ≥ 帘首度数＝硬·${SEEDS}/${SEEDS}）`,
  );
  L(`    ✓ 环秩 ${minCycleRank}–${maxCycleRank} / 硬阈值 ${MIN_CYCLE_RANK}；≥${SOFT_CYCLE_RANK} 的占比 ${(softRate * 100).toFixed(1)}%`);
  assert(
    softRate >= MIN_CYCLE_RATE,
    `${fx.label}：只有 ${(softRate * 100).toFixed(1)}% 的图环秩 ≥${SOFT_CYCLE_RANK}（要求 ≥${MIN_CYCLE_RATE * 100}%）——织网掷点被调弱，图退化成一棵树`,
  );
  assert(
    quad3Rate >= MIN_LEAF_QUADRANT3_RATE,
    `${fx.label}：只有 ${(quad3Rate * 100).toFixed(1)}% 的图的叶子铺到 ≥3 个象限（要求 ≥${MIN_LEAF_QUADRANT3_RATE * 100}%）` +
      '——叶子在往一个方向上集中（作者参考图特征 ③·见 MIN_LEAF_QUADRANTS 注）',
  );
  assert(
    meanTies >= MIN_MEAN_HELM_DEGREE_TIES,
    `${fx.label}：「按度数猜中枢」的候选集平均只有 ${meanTies.toFixed(2)} 个（要求 ≥${MIN_MEAN_HELM_DEGREE_TIES}）` +
      '——硬门还没红，但度数快要重新指向中枢：帘首被养得比中段那些点粗了（见 MIN_MEAN_HELM_DEGREE_TIES 注）',
  );
  L('    ✓ 全连通 · 双向对称 · 无自环/重复边 · 入口唯一(v.entrance·唯一 ascent_point) · 帘首唯一(v.helm)');
  L('    ✓ 深度四条 5b/5c/5d/5e（几何优先·派生量·**5a 已删**） · 边只连同环/相邻环 · id 编的环号 ≡ 真实环 · 节点内容为空');
}

// ── K. 确定性（同 seed 同图·守 #98） ─────────────────────────────────────
L('\n========== K. 确定性（同 seedKey ⇒ 逐字节同图） ==========');
{
  const fx = FIXTURES[0];
  for (const key of ['alpha', 'bravo', 'charlie']) {
    assert(fingerprint(genMap(fx, key)) === fingerprint(genMap(fx, key)), `seedKey ${key}：两次生成应逐字节同图`);
  }
  assert(fingerprint(genMap(fx, 'alpha')) !== fingerprint(genMap(fx, 'bravo')), '不同 seedKey 应给出不同的图');
  L('  ✓ 同 seedKey 逐字节同图 · 不同 seedKey 不同图');
}

pt.done();
