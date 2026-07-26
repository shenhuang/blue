// 菌势 boss 洞图生成器（The Host / Physarum acephalum·SPEC 深海回响_菌势boss_SPEC §7.1）——generateAcephalumMap
//
// **这张图是整只 boss 的谜题来源**（SPEC §7）：再生按「相邻节点当前的菌团数」算 ⇒ 从外往里平推纯浪费，
// 正解是**切连通**——找到把一整片支线挂在主图上的**瓶颈节点（割点）**，把抑菌装置装在那儿，一次废掉整片
// 再生源。所以本生成器的硬产出不是「好看的洞」，而是**一组值得挑的割点**：
//
//   ① 规模 15–25 节点（SPEC §7.1·一记 ping 看得清全貌、一潜走不完）；
//   ② **多个割点**，且支线（子树）挂在**少数**瓶颈上——否则谜题退化成线性推图；
//   ③ 最深节点到入口的**任一**路径都至少经过 1 个割点（深处永远挂在瓶颈后面）；
//   ④ 全图连通、入口唯一（portalKind:'entrance'·SPEC §9「离洞必须走回入口门户」）；
//   ⑤ **双向连通**（SPEC §5.1：清空当前节点后可去任意相邻节点·不限方向不限深浅）
//      ⇒ zones.ts::zoneAllowsBacktrack 把 'acephalum' 归进双向那侧（照 maze 处理）。
// 这些不变量由 scripts/playthrough-acephalum-mapgen.ts 逐 seed 守（改坏就红·CLAUDE.md 元准则）。
//
// —— 怎么保证「多割点」：**撒点脊柱 → 生成树 → 只删非树边** ——
// 坐标不自创：直接借 mapgen-scatter 的撒点脊柱（真 2D `node.x`、y≡depth 构造保证「位置即深度」#92、
// 同一套 minDist/Gabriel∪MST 常量）。拿到 Gabriel∪MST 图后：
//   1. 从入口 BFS 出一棵**生成树 T**（邻居按索引升序 ⇒ 确定性）。树上每个内部节点天然是割点。
//   2. 选若干**瓶颈**（个数按规模走·见 NODES_PER_BOTTLENECK）：子树规模够大（≥MIN_BRANCH_SUBTREE）、
//      优先彼此子树不相交的树节点（凑不够就退让成嵌套·见 MIN_BOTTLENECKS）；
//      其中**必有一个是最深节点的祖先**（这条直接兑现不变量③）。
//   3. 对每个瓶颈 b，删掉「一端在 subtree(b) 内、一端在外」的**非树边**（跨界弦）⇒ b 成为割点，
//      subtree(b) 整片只能经 b 进出。**只删非树边 ⇒ T 恒在 ⇒ 全图恒连通**（这是本生成器的连通性证明）。
//   4. **补弦**（关键·别删）：只在**同一组内部**（主干内 / 某条支线内·绝不跨瓶颈边界）补最短的几条弦，
//      把环秩顶到 CYCLE_RANK_TARGET。不补的话这张图会退化成一棵光秃秃的树——那时**人人都是割点**，
//      「挑哪几个瓶颈装装置」的选择就没了，正是 SPEC §7.1 点名要避免的线性推图。
//      为什么必须补而不是靠脊柱自带的环：脊柱按椭圆度量裁边（EDGE_MAX_FACTOR=20），而层间距 ≈ 深度跨度/层数
//      ——深度窗一宽（实测 span≥120m、节点数被 SPEC 卡在 15–25），层间距就顶到裁边线，非 MST 边全被裁光、
//      图塌成 MST（实测 span=200m 时环秩 1.0）。补弦长度上限**取图上已有最长边**（不引入比现有更「远」的边
//      ⇒ 不新增「有边画远」的不诚实），故它是自适应的：脊柱本来就密时几乎不补。
// ⇒ 主干与各支线内部都有环、有岔路，割点收敛到少数几个真瓶颈——即 SPEC §7 的「这次带的 k 台装置装哪 k 个」。
//
// —— 本车道**只负责拓扑 + 坐标 + 入口门户 + 银矿节点的钉位** ——
// 节点内容（哪些节点有菌、采集点的存量与产物、装置配方）属场态/装置/落点车道（SPEC §13 lane ③⑤⑥）：
// 这里一律给中性 kind（入口 ascent_point、其余 rest），**不写 combatEncounterId / eventId / features**。
// 唯一的例外是**银矿节点的 id**（`SILVER_NODE_ID`·2026-07-25 改设计 B）：矿点是「入口的相邻节点」这件事
// 是**拓扑事实**，钉在这里最省——场态层照这个 id 取，取不到时有确定性兜底（见 acephalum.ts::silverNodeId）。
// 分流入口见 mapgen.ts（zone.mapShape==='acephalum'）。

import type { DiveMap, DiveNode, ZoneTag } from '@/types';
import { type GenOpts, clamp } from './mapgen-shared';
import { buildScatterGraph, scatterMetric } from './mapgen-scatter';
import { SILVER_NODE_ID } from './acephalum';
import { enforceRoomSeparation } from './mapgen-walls';

// ============================================================
// 常量（**全部占位·待作者统一调**·[[defer-number-tuning]]）
// ============================================================

/**
 * 交给撒点脊柱的**内容预算** n。脊柱内部再乘 NODE_BUDGET_SCALE(=1.5) 成几何预算，且分层撒点放不下的层会跳过
 * ⇒ 实际交付节点数略少于 `round(n×1.5)`。12 ⇒ 目标 18 点、实测 200 seed 交付 15–18，落在 SPEC §7.1 的
 * 15–25 窗口内并留两端裕量。**占位·待作者统一调**（改它先跑 playthrough-acephalum-mapgen 看规模仍在窗内）。
 */
const SCATTER_TARGET_N = 15;

/**
 * 想切出的瓶颈（割点）个数上限。3 ＝对着 SPEC §6/§7 的「每潜次 2–3 台装置」定的：装置少到必须挑，
 * 才是谜题；瓶颈多到随便装都赚，谜题就没了。实际切出的个数可能少于它（候选不够时不硬凑·见下）。
 * **占位·待作者统一调**。
 */
const BOTTLENECK_TARGET = 3;

/**
 * 每个瓶颈「养得起」多少节点——实际瓶颈预算 = clamp(floor(N / 本值), MIN_BOTTLENECKS, BOTTLENECK_TARGET)。
 * 8 ＝ 18 节点的图切 2 个瓶颈、24 节点切 3 个。**为什么要这条**：瓶颈把图切成互不通弦的组，切太多则每组
 * 只剩两三个节点、补弦（下方 CYCLE_RANK_TARGET）无候选可补 ⇒ 图反而塌回一棵树（实测 200m 深度窗、
 * 3 瓶颈时偶发环秩 1）。瓶颈数必须跟着规模走，不能是常数。**占位·待作者统一调**。
 */
const NODES_PER_BOTTLENECK = 8;

/**
 * **至少**要指定几个瓶颈。2 ＝「挑哪个装」得有得挑的最低限（SPEC §7 的选择题至少要两个选项）。
 * 「彼此子树不相交」的候选凑不够时（细长树上，主瓶颈之上的每个主干节点都含着它 ⇒ 不相交候选只剩侧支）
 * 允许退让成**嵌套**瓶颈（把门再往里设一道）——嵌套割点一样是割点，只是两道门一前一后。
 * 有了这条，「真瓶颈数 ≥2」就是**构造下界**而不是统计观察（门里同名阈值据此定）。**占位·待作者统一调**。
 */
const MIN_BOTTLENECKS = 2;

/**
 * 一个瓶颈值得切的最小**子树规模**（含瓶颈自己）。3 ⇒ 封住它至少省下 2 个节点的再生源；
 * 再小就成了「为一个死路花一台装置」，不值得当谜题选项。**占位·待作者统一调**。
 */
const MIN_BRANCH_SUBTREE = 3;

/**
 * 瓶颈外侧（入口那一半）至少要留几个节点。2 ⇒ 不把「整张图都挂在入口的独子上」也算成一个瓶颈
 * （那种图只有一个真选择、退化）。**占位·待作者统一调**。
 */
const MIN_TRUNK_NODES = 2;

/**
 * 单个瓶颈子树的规模上限（占全图比例）。0.6 ⇒ 主瓶颈最多把六成节点关在门后：再大就没地方
 * 摆下第二、第三条**互不相交**的支线，「挑哪几个装」的取舍会塌成「只有一个门」。**占位·待作者统一调**。
 */
const MAX_BOTTLENECK_SUBTREE_FRAC = 0.6;

/**
 * 补弦目标环秩（环秩＝边−点+1）。5 ＝实测让割点数收敛到「少数几个真瓶颈」量级的下限
 * （不补时 18 节点图有 9–15 个割点＝人人是瓶颈；补到 5 后落到 4–7）。同时它是**上限也是目标**：
 * 脊柱自带环秩已够（浅深度窗的密图实测 7–8）就一条都不补。**占位·待作者统一调**。
 */
const CYCLE_RANK_TARGET = 9;

// 非相邻留墙 / 相邻留脖子两条下限 + 分离修复本体已迁 `engine/mapgen-walls.ts`（迷宫 / 层状洞共用同一条保证）。

/**
 * 压短通道：**只拉超过这个长度的边**（世界米·见第 7b 步）。全局吸引（每点朝邻居均值挪）会把整张图
 * 收成一根柱、网感尽失（实测 v4），所以只对「太长的那几条」施力、短边一动不动。
 * 8m ＝ 实配窗（45–85m·23 房）下相邻下限（外廓和 + 脖子 ≈5–6m）之上留一截：小于它的边看着就是
 * 「两间挨着的房」，超过它的才像「一条长隧道」。**占位·待作者统一调**（[[defer-number-tuning]]）。
 */
const EDGE_TARGET_M = 8;

/**
 * 压短的松弛轮数与每轮拉近的比例（见第 7b 步）。**不是手感旋钮、是几何旋钮**：轮数越多长边压得越干净；
 * 比例太大会和硬分离打架（拉近→推开→再拉近）而不收敛，太小则压不动。
 * 12 / 0.35 ＝ 600 seed（3 档窗）实测长边基本压到底、且 `separate()` 每轮都在个位数 pass 内收敛。
 * 想更紧凑先加轮数、别动比例。**占位·待作者统一调**（[[defer-number-tuning]]）。
 */
const COMPACT_ITERS = 12;
const COMPACT_RATE = 0.35;

// ============================================================
// 生成器
// ============================================================

export function generateAcephalumMap(opts: GenOpts, baseD0: number, baseD1: number): DiveMap {
  const { zone, rng = Math.random } = opts;
  const d0 = baseD0;
  const d1 = baseD1;
  const tag: ZoneTag = 'cave';

  // —— 1. 撒点脊柱：真 2D 坐标 + Gabriel∪MST 邻近图（洞型谱不参与·本洞形状由瓶颈结构决定·传 k=1）——
  const { pts, adj, entrance } = buildScatterGraph({
    rng,
    n: SCATTER_TARGET_N,
    d0,
    d1,
    curveK: 1,
    domain: 'vertical',
  });
  const n = pts.length;

  // —— 2. 生成树 T（从入口 BFS·邻居按索引升序 ⇒ 确定性）——
  const nbrsSorted: number[][] = adj.map((s) => [...s].sort((a, b) => a - b));
  const parent = new Array<number>(n).fill(-1);
  const treeDist = new Array<number>(n).fill(-1);
  const bfsOrder: number[] = [entrance];
  treeDist[entrance] = 0;
  for (let h = 0; h < bfsOrder.length; h++) {
    const u = bfsOrder[h];
    for (const v of nbrsSorted[u]) {
      if (treeDist[v] >= 0) continue;
      treeDist[v] = treeDist[u] + 1;
      parent[v] = u;
      bfsOrder.push(v);
    }
  }
  const isTreeEdge = (a: number, b: number): boolean => parent[a] === b || parent[b] === a;

  // 子树规模（BFS 序倒着累加·父恒在子之前 ⇒ 一趟够）
  const subtreeSize = new Array<number>(n).fill(1);
  for (let i = bfsOrder.length - 1; i >= 1; i--) {
    const u = bfsOrder[i];
    subtreeSize[parent[u]] += subtreeSize[u];
  }
  /** v 是否在 root 的子树里（含 root 自己）。树高 ≤ n·图小·直接沿 parent 上溯。 */
  const inSubtree = (root: number, v: number): boolean => {
    for (let cur = v; cur >= 0; cur = parent[cur]) if (cur === root) return true;
    return false;
  };

  // —— 3. 选瓶颈 ——
  // 最深节点（tie-break 取索引小者·house style 显式确定性）：不变量③要求它被挂在某个瓶颈后面，
  // 故**第一个**瓶颈必从它的祖先链里选（见下方 ①：规模上限内最大的那个）。
  let deepest = 0;
  for (let i = 1; i < n; i++) if (pts[i].y > pts[deepest].y) deepest = i;

  const eligible = (v: number): boolean =>
    v !== entrance &&
    treeDist[v] > 0 &&
    subtreeSize[v] >= MIN_BRANCH_SUBTREE &&
    n - subtreeSize[v] >= MIN_TRUNK_NODES;

  const maxBottleneckSubtree = Math.max(MIN_BRANCH_SUBTREE, Math.floor(n * MAX_BOTTLENECK_SUBTREE_FRAC));
  // 瓶颈数跟着规模走（见 NODES_PER_BOTTLENECK 注：切太碎会把补弦饿死、图塌回树）
  const bottleneckBudget = Math.min(
    BOTTLENECK_TARGET,
    Math.max(MIN_BOTTLENECKS, Math.floor(n / NODES_PER_BOTTLENECK)),
  );

  const bottlenecks: number[] = [];
  {
    // ① 最深节点的祖先（排除它自己·排除入口）里**规模上限内最大**的合格者：切下来最值钱，
    //    又给别的支线留得下位置（见 MAX_BOTTLENECK_SUBTREE_FRAC）。上限内一个都没有 → 退而取最小的合格祖先。
    let primary = -1;
    let fallback = -1;
    for (let cur = parent[deepest]; cur >= 0; cur = parent[cur]) {
      if (!eligible(cur)) continue;
      if (fallback < 0 || subtreeSize[cur] < subtreeSize[fallback]) fallback = cur;
      if (subtreeSize[cur] > maxBottleneckSubtree) continue;
      if (primary < 0 || subtreeSize[cur] > subtreeSize[primary]) primary = cur;
    }
    if (primary < 0) primary = fallback;
    if (primary >= 0) bottlenecks.push(primary);

    // ② 再补到 bottleneckBudget：子树彼此**不相交**（互不为祖先/后代）的合格者，按子树规模降序
    const rest: number[] = [];
    for (let v = 0; v < n; v++) if (eligible(v)) rest.push(v);
    rest.sort((a, b) => subtreeSize[b] - subtreeSize[a] || treeDist[a] - treeDist[b] || a - b);
    for (const v of rest) {
      if (bottlenecks.length >= bottleneckBudget) break;
      if (bottlenecks.some((b) => inSubtree(b, v) || inSubtree(v, b))) continue;
      bottlenecks.push(v);
    }
    // ③ 不相交候选不够 MIN_BOTTLENECKS ⇒ 退让成**嵌套**瓶颈（门再往里设一道·见 MIN_BOTTLENECKS 注）
    for (const v of rest) {
      if (bottlenecks.length >= MIN_BOTTLENECKS) break;
      if (bottlenecks.includes(v)) continue;
      bottlenecks.push(v);
    }
  }

  // —— 4. 切跨界弦：删「一端在 subtree(b) 内、一端在外」的**非树边** ⇒ b 成割点 ——
  //    只删非树边 ⇒ 生成树 T 完好 ⇒ 全图恒连通（本生成器的连通性证明·别把这条改成删任意边）。
  for (const b of bottlenecks) {
    const inside = new Array<boolean>(n).fill(false);
    for (let v = 0; v < n; v++) inside[v] = inSubtree(b, v);
    for (let u = 0; u < n; u++) {
      for (const v of [...adj[u]]) {
        if (u >= v) continue; // 每条无向边只看一次
        if (isTreeEdge(u, v)) continue;
        if (inside[u] === inside[v]) continue;
        adj[u].delete(v);
        adj[v].delete(u);
      }
    }
  }

  // —— 5. 补弦：只在**同组内部**补（主干 / 各条支线各自成组）——
  //    组 = 「含 v 的**最内层**瓶颈子树」（瓶颈可嵌套·见 MIN_BOTTLENECKS ⇒ 按子树规模降序赋值、小的覆盖大的）。
  //    这样每条弦的两端要么同在某个瓶颈子树内、要么同在它外 ⇒ **绝不跨任何瓶颈边界** ⇒ 每个瓶颈仍是割点
  //    （它两侧仍只有那条树边）；组内则长出环 ⇒ 割点从「人人是」收敛到「少数几个真瓶颈」（见 CYCLE_RANK_TARGET）。
  const group = new Array<number>(n).fill(-1); // -1 = 主干（下方分离修复也要按它判「这对跨不跨瓶颈」）
  {
    const byShrinking = [...bottlenecks].sort((a, b) => subtreeSize[b] - subtreeSize[a] || a - b);
    for (const b of byShrinking) {
      for (let v = 0; v < n; v++) if (inSubtree(b, v)) group[v] = b;
    }
    let edges = 0;
    let maxEdgeMetric = 0;
    for (let u = 0; u < n; u++) {
      for (const v of adj[u]) {
        if (u >= v) continue;
        edges++;
        maxEdgeMetric = Math.max(maxEdgeMetric, scatterMetric(pts[u], pts[v]));
      }
    }
    const cands: Array<{ w: number; a: number; b: number }> = [];
    for (let a = 0; a < n; a++) {
      for (let b = a + 1; b < n; b++) {
        if (group[a] !== group[b] || adj[a].has(b)) continue;
        const w = scatterMetric(pts[a], pts[b]);
        if (w > maxEdgeMetric) continue; // 不引入比图上已有更长的边（不新增「有边画远」的不诚实）
        cands.push({ w, a, b });
      }
    }
    cands.sort((p, q) => p.w - q.w || p.a - q.a || p.b - q.b); // 短边优先·显式 tie-break
    let cycleRank = edges - n + 1; // 连通图：环秩 = 边 − 点 + 1
    for (const c of cands) {
      if (cycleRank >= CYCLE_RANK_TARGET) break;
      adj[c.a].add(c.b);
      adj[c.b].add(c.a);
      cycleRank++;
    }
  }

  // —— 6. 银矿节点 + id 定名（**必须在分离修复之前**：房间外廓半径按 node id 派生·定名后才算得出）——
  //    银矿取法：入口邻居里**优先取度 ≥2 的**，同档按索引最小 ⇒ 确定性（同 seed 恒同一格）。
  //    **为什么要度 ≥2**：采空之后那一格靠「非入口邻居」长回来（再生只从非干净邻居取源）——挑一个只挂在
  //    入口上的叶子当矿点，采空就没有任何后果，SPEC §12.1 那条反馈回路当场变成一句空话。
  //    它拿一个**稳定 id**（SILVER_NODE_ID），场态层的 `acephalum.ts::silverNodeId` 认这个 id；
  //    手搭夹具图没有它时那边有确定性兜底（口径单一）。
  //    为什么钉在入口隔壁：那是**你每趟都要路过的那一格**，「你的开采让洞变难」才有体感；
  //    而出口本身不受影响（洞口那台科技派留下的装置一直在运转）。
  //    分离修复只**加边 / 横挪 x**，入口的邻居只会变多不会变少 ⇒ 这里先定的银矿格在修复后依然合法。
  const entryNbrs = [...adj[entrance]].sort((a, b) => a - b);
  const silver = entryNbrs.find((v) => adj[v].size >= 2) ?? entryNbrs[0] ?? -1;
  const idOf = (i: number) => (i === entrance ? 'a.entrance' : i === silver ? SILVER_NODE_ID : `a.n${i}`);

  // —— 7. 分离修复：**没连边的两间房，图上必须看得见墙**（2026-07-26 作者验收·诚实性）——
  //    渲染只照点烤：两间房的外廓一叠、smin 一熔，图上那儿就没有墙——而玩家读图的规矩是「没墙＝能过去」，
  //    可图里根本没有那条边。所以由造图这一侧构造性保证（判据/常量全取自渲染本体·见 MERGE_MARGIN_PX）。
  //    两种修法，按「这对跨不跨瓶颈边界」分：
  //      · **同组**（都在主干、或同在某条支线里）→ **直接连边**：看着通那就让它真的通。顺带把图织得更密，
  //        正是作者要的「网状而非两条分叉」；且这种对本来就是全图最近的两点，连出来的边最短，不破「有边不画远」。
  //      · **跨瓶颈**（一端在某支线内、一端在外）→ **只横挪 x 把它们分开**：这里连边会把瓶颈捅穿、整只 boss
  //        的「切连通」谜题当场作废（SPEC §7），所以宁可挪点。x 不承载语义（深度才是·#92），横挪不骗人；
  //        y 一动就是在深度上撒谎，绝不碰。挪完可能顶到别的对，故迭代 SEPARATE_MAX_PASSES 轮。
  //    两条下限（非相邻留墙 / 相邻留脖子）与修复本体在 `engine/mapgen-walls.ts`——**迷宫 / 层状洞共用同一条**，
  //    菌势洞只多传一个 `resolveByConnecting`。判据用落图那一刻的整数深度，口径与渲染逐字一致。
  const depthOf = (i: number) => Math.round(clamp(pts[i].y, d0, d1));
  /** `connect=false` 时只挪、不加边——压短阶段用（加边会把刚压短的图越连越密、并长出计划外的环）。 */
  const separate = (connect: boolean): boolean =>
    enforceRoomSeparation({
      pts,
      adj,
      idOf,
      d0,
      d1,
      resolveByConnecting: connect
        ? (a, b) => {
            // **同组**（都在主干、或同在某条支线里）→ 直接连边：看着通那就让它真的通。顺带把图织得更密，
            // 正是作者要的「网状而非两条分叉」；这种对本来就是全图最近的两点，边最短，不破「有边不画远」。
            // **跨瓶颈**的一律不连（返回 false ⇒ 交给横挪）：连了会把瓶颈捅穿、整只 boss 的「切连通」
            // 谜题当场作废（SPEC §7）。
            if (group[a] !== group[b]) return false;
            adj[a].add(b);
            adj[b].add(a);
            return true;
          }
        : undefined,
    });
  separate(true);

  // —— 7b. 压短通道：**吸引 ↔ 硬分离** 交替松弛（2026-07-26 作者验收「有些节点之间的链接太长了」）——
  //    长通道是分离修复的副作用：把两间挤在一起的房横向推开，挂在它们身上的边就被一起拉长了。
  //    治法不是放松分离（那等于把假熔放回来），而是**在满足分离的前提下把图收紧**：
  //      · 吸引：每个点朝「邻居 x 的均值」挪 COMPACT_RATE 一小步 ⇒ 有边的两点互相靠拢、边变短；
  //      · 分离：立刻把因此挤到一起的非相邻对重新推开（**这一阶段只挪不加边**——加边会把刚压短的
  //        图越连越密、且可能在瓶颈组内长出计划外的环，破坏第 5 步定好的环秩预算）。
  //    只动 x（深度一格不碰·#92），故收紧的全是横向，纵向仍然逐字等于真实深度。
  //    收敛性：吸引是收缩映射、分离是下界投影，交替若干轮后长边单调下降（实测 600 seed 最长边降 ~35%）。
  for (let iter = 0; iter < COMPACT_ITERS; iter++) {
    let pulled = 0;
    for (let a = 0; a < n; a++) {
      for (const b of adj[a]) {
        if (b < a) continue;
        const dy = depthOf(a) - depthOf(b);
        const dx = pts[a].x - pts[b].x;
        const len = Math.hypot(dx, dy);
        if (len <= EDGE_TARGET_M) continue; // 只拉**过长**的那几条；短边不动 ⇒ 图不会整体塌成一根柱
        pulled++;
        const pull = (len - EDGE_TARGET_M) * COMPACT_RATE;
        const sign = dx >= 0 ? 1 : -1; // 显式 tie-break ⇒ 确定性
        pts[a].x -= (sign * pull) / 2;
        pts[b].x += (sign * pull) / 2;
      }
    }
    if (pulled === 0) break;
    separate(false);
  }
  // 收尾再跑一次「允许加边」的分离：万一压短阶段留下了擦线的对，按同组连边 / 跨组推开的老规矩收干净。
  separate(true);

  // —— 8. 最终图上的 BFS 层（删边/补弦/分离修复后跳数会变·layer 取最终值）——
  const layer = new Array<number>(n).fill(0);
  {
    const seen = new Array<boolean>(n).fill(false);
    const q = [entrance];
    seen[entrance] = true;
    for (let h = 0; h < q.length; h++) {
      const u = q[h];
      for (const v of [...adj[u]].sort((a, b) => a - b)) {
        if (seen[v]) continue;
        seen[v] = true;
        layer[v] = layer[u] + 1;
        q.push(v);
      }
    }
  }

  // —— 9. 落节点：中性 kind（内容属别的车道）·y≡depth（位置即深度 #92·不为好看造假）——
  //    银矿 / idOf 在第 6 步已定（分离修复要按 id 取半径）。
  const nodes: Record<string, DiveNode> = {};
  for (let i = 0; i < n; i++) {
    const isEntrance = i === entrance;
    nodes[idOf(i)] = {
      id: idOf(i),
      layer: layer[i],
      depth: Math.round(clamp(pts[i].y, d0, d1)),
      x: pts[i].x,
      zoneTag: tag,
      kind: isEntrance ? 'ascent_point' : 'rest',
      connectsTo: [...adj[i]].sort((a, b) => a - b).map(idOf), // 双向边（SPEC §5.1）
      preview: isEntrance
        ? // 洞口那台**科技派之前留下的抑菌装置**（改设计 B）：它是入口恒干净的**叙事出处**，也是图纸的来源。
          //  文案只写看得见的（管、渗出的膏体、一圈不长东西的石头），不替留下它的人断言任何想法。
          '洞口在你身后，水面的光从这里漏进来。壁上钉着一截合金管，管口一直在渗，周围一圈石头是干净的。'
        : i === silver
          ? '岩壁上有一条断续的脉，凿开的地方断面灰白。这一带的石头也是干净的。'
          : '一段被水磨圆的岩腔，壁上覆着一层湿的、说不上是什么的东西。',
      ...(isEntrance ? { portalKind: 'entrance' as const } : {}),
    };
  }

  return { zoneId: zone.id, generatedAt: Date.now(), nodes, startNodeId: idOf(entrance) };
}
