// 垂帘 boss 帘幕图生成器（苍白垂幕 / the Pallid Veil · *Apolemia velaria*·SPEC 深海回响_垂帘boss_SPEC §8.1）
// ——generateVeilMap（**v2 2026-07-27 第四轮整文件重写**：照作者手画的参考图长「分叉生长的树 + 就近织网」）
//
// —— 这张图是什么形状：**从图心分叉生长出来的一丛树，中段织成网，外圈挂一圈短叶** ——
// 帘首在图心，先长 **3–4** 个子节点；此后**每一环的每个节点各自分叉出 1–2（内环偶尔 3）个子节点**，
// 子节点的方向**继承父节点的方向再岔开**（楔形分配·见第 3 步）⇒ 图上看是「一条枝走两三格分成两条、
// 子枝再分」，而**不是从圆心射出 N 条直线辐条**。内几环的节点数 **∝ 环号**（周长 ∝ r）⇒ 图是**铺满的一团**；
// **最外那一环是稀疏的须边**（只有一部分点再往外挂一节）。枝与枝之间**只连身边的邻居**（欧氏距离阈值·
// 第 5 步）⇒ 中段织出若干个环、**全图没有一条横跨整张图的长弦**；须边基本不织 ⇒ 那些点是**挂一节的短叶**，
// 散在上 / 左 / 下 / 右各处。**入口＝须边上 rng 挑的一片叶子**（＝ SPEC §8.2 那句「帘子的外缘那一格」）。
//
// —— ⚠ **四轮返工史：哪一版都别翻回来**（前三轮全是作者看图后当场否掉的）——
//   · **v0**「水平帘幕（深度近似恒定）＋ 借 maze 生成器 ＋ 取偏心率最大的节点当帘首」——作者废（SPEC §14.1⑧）。
//   · **v1**「深度 ＝ 到入口跳数的单调增函数」——先把深度钉成跳数的函数、再让坐标去迁就它 ⇒ 图是**倒漏斗**。
//     作者原话：「一点也不星形发散啊，更像是一个倒着的漏斗」。⇒ 翻成**几何优先**：先撒点、再让 `depth` 从 y 算出来。
//   · **v1.1**「几何优先，但入口钉正上方 + `ENTRANCE_LIFT` 额外伸一截」——门全绿、ASCII 像星，**但没截图**；
//     真截出来是「一根 10m 的竖杆下面挂一个 6m 的团」。作者：「你管这叫放射？」
//   · **v1.2**「六条枝钉死在 `90°+k·60°`、正上正下恒取最长」——门全绿、上下对称、占满深度带，**作者仍然否**。
//     否的不是「不够星」，是**形状的种类不对**：六条直线辐条在图心汇聚 ⇒ 中枢一眼可见；`bestCrossPartner`
//     只按枝序挑伙伴、不看几何距离 ⇒ 出了横跨半张图的长弦；入口那条枝被特判成「不挂横窜边」⇒ 多出一根
//     3–4 格笔直的长天线。
//   ⇒ **v2（本版）＝作者手画参考图的六条特征**（2026-07-27·这一轮形状目标不再靠猜）：
//       ① **分叉生长的树**（从中间往外长、走两三格分叉、子枝再分）——不是圆心射出的刚性辐条；
//       ② **边全都短且局部**（全图没有一条长弦）；
//       ③ **叶子是短尾巴、散在外圈一圈**，每个**只挂一节**（没有三四格连成一条直线的长尾）；
//       ④ **看不出中枢**（中间那些点的度数 3–4，没有一个点连着五六条边）；
//       ⑤ **中段有闭环**（相邻枝之间就近连边织出网状连通）；
//       ⑥ **有机、不规则**（角度不整齐、间距不均匀，不是正多边形也不是等角辐条）。
//     作者原话：「这是我想象中的**星形树状扩散 + 网状连通**」——⚠ 他说的「星形」是**发散生长**的意思，
//     **不是「N 条刚性辐条」**（v1.2 那版正是刚性辐条，被否了）。
//   ⚠ **验收标准是截图，不是门全绿**——四轮里有三轮是拿「门全绿 + ASCII 像星」当验收翻的车：
//     `npm run shoot:sandbox -- --scenes veil_map --url '?editor=playtest' --click 'text=中层区,text=悬粒水柱'`
//     （场景注册在 `ui/dev/scenes/registry.ts::veilMap`·渲染路径＝ `SonarMapView` → `engine/mapLayout.ts` 存量坐标）。
//
// —— ⚠ **几何优先，深度是派生量**（v1.1 翻的那一条·**仍然别翻回去**）——
// 次序＝**先在极坐标里把树长出来（第 3/4 步），再让 `depth` 从 y 坐标算出来（第 7 步）**。
//   ⇒ quirk #92「位置即深度」由**构造**保证：位置与深度是同一个数的两种写法，不可能对不上。
//   ⇒ 帘首 105 / 带顶 95 / 带底 115 仍然**刻意不硬编码**（SPEC §8.1 不变量 5）：全是 `[d0,d1]` 的派生。
//   ⇒ **别再往「深度」上加任何跳数不变量**——「严格单调」「同环同深」「相邻环深度差 ≥1m」全是漏斗的遗物。
//
// —— ⚠ **环与深度，分工不同，永远别混**（本文件最容易写错的一处）——
//   ① **环 ＝ 到帘首的跳数**（`hops-to-helm`）。它是**复活时距的唯一输入**（`veil.ts::reviveDelayForHops`·
//      0/1/2 → 2/3/5 回合·≥3 不复活）。节点 id 里的 `v.r<环号>` 编的就是它。
//      **本文件里「环」＝树的层数**，而织网边受限于**环差 ≤1** ⇒ 树层 ≡ 真实 BFS 环（构造保证·见第 5 步）。
//   ② **深度 ＝ y 坐标的派生量**（`round(dMid + yUnits·stepY)`）。它跟「到帘首的环」和「到入口的跳数」
//      **都没有函数关系**：同一环的两格，一格在横向、一格在斜下方，深度能差半条带。
//   把它们搞混的后果是静默的——图照出、门也未必红，只是复活时距会跟玩家看到的深度对不上。
//   **副产品（顺手守了 SPEC §10「不明牌」）**：同一个环号散布在整条深度带上 ⇒ 环读不出深度、深度也读不出环。
//
// —— 硬保证（全部**构造性**成立·由 scripts/playthrough-veil-mapgen.ts 200-seed 逐张守）——
//   1. 帘首唯一（`v.helm`＝索引 0），且是跳数场的唯一源。
//   2. **入口到帘首 ≥ `VEIL_MIN_HELM_HOPS_FROM_ENTRANCE`**（＝复活时距表长度·**不是另一个旋钮**）。
//      构造来源＝**入口只从最外那一环（须边）的叶子里挑**，而最外环 ＝ `表长 + 1` 且「环 ≡ 到帘首跳数」
//      是构造保证 ⇒ 入口到帘首**恒 ＝ 表长+1**，不变量 2 自动成立且有一环裕量。
//      **v1.2 那条「入口那条枝不挂横窜边 + 额外伸一截」的特判已删**（它就是那根笔直长天线的来源）。
//   3. 双向连通（每条边两端互相登记·全图从入口可达）。
//   4/7. **死头（degree 1）只许长在外圈**——见下方「不变量 4 与 7 打架，取交集」那段。
//      构造来源＝**环 < 表长的每个节点都被强制分叉出 ≥1 个子节点**（第 2 步的 `forcedChildren`）⇒ 度数 ≥2。
//   5. **深度的五条**（全部由第 3–7 步的几何构造保证·门 §E 逐 seed 守）：
//      · **5b 帘首落在深度带中段**：帘首在图心（极半径 0）⇒ `depth = round((d0+d1)/2)`，误差 ≤0.5m。
//      · **5c 树在帘首上下两侧都要够开**（**「不是竖杆 + 团」的看门人**）：上/下两侧的**节点数各 ≥30%**、
//        **深度跨度各 ≥60% 半带**。构造来源＝第 5a 步的**取向归一**（把整丛树旋到上下最平衡的那个角度·
//        形状一个字节都不改，只改它挂在深度带上的姿势）。
//      · **5d 所有深度落在 `[d0,d1]` 内**（clamp 的对照）。
//      · **5e 入口是一片叶子**（degree 1·须边上的一格）且到帘首 ≥ `VEIL_MIN_HELM_HOPS_FROM_ENTRANCE`。
//      · **5f 入口落在深度带最上一档窗口内**（2026-07-27 作者拍·`ENTRANCE_DEPTH_WINDOW_FRAC`）：海图/灯塔
//        按 `zone.depthRange[0]`＝**声明值**判深度档，入口若能落到带底就成了两套档。构造来源＝取向选择
//        的**字典序**（先要「候选池里有点落进窗口」，再取 5c 的 minimax 最大）⇒ 形状零代价。
//      ⚠ **5a（入口＝全图唯一最浅）已于 v1.2 删除**（作者拍板放弃）。**别加回来**：它是那根竖杆的来源。
//        5f **不是** 5a 的复辟：5a 要「唯一最浅」并为此给入口那条枝加几何特权，5f 只要「落在窗口里」、
//        窗内照样随机挑叶子。
//   6. 任何边只连同环或相邻环（构造保证：织网边只在环差 ≤1 的两点之间连 ⇒ 树层＝真实 BFS 环）。
//   8. **不对称是硬要求**（SPEC §8.1 ⚠ / §14.1⑨）：完美对称的图里「度数最高的点＝帘首」，而声呐一记 ping
//      诚实揭示全图拓扑（quirk #219）⇒ 对称等于把中枢位置白送。**v2 起这条基本是白给的**：帘首度数只有 3–4，
//      跟中段那些点同一个量级（作者参考图特征 ④）⇒「按度数猜中枢」的候选集很厚（门日志里那行均值是读数）。
//      仍保留第 6 步那个**构造性**修复 pass 当安全阀。
//   9. **上浮封口的这一半**（SPEC §8.2）：只有入口标 `ascent_point` + `portalKind:'entrance'`。
//      另一半（`ZoneDef.canFreeAscend:false`）在 zone 数据里，两边缺一不可。
//
// —— ⚠ **不变量 4 与 7 在 SPEC 原文里互相打架，本实现取两条各自理由的交集** ——
// SPEC §8.1 不变量 4 写「每个 ≥1 跳节点至少两条出边」，不变量 7 写「死头只许出现在 ≥3 跳外圈」——
// 前者其实把后者整个吃掉了。两条都在 SPEC §15.2 那张「我自己加的、实装中可推翻」表里（第 1、2 项）。
// **取交集后的实装口径**：
//   · `hops-to-helm ∈ {1,2}`（**会复活的内环**）⇒ degree ≥ 2。理由＝不许长出「进去只有一条退路」的死枝。
//   · `hops-to-helm ≥ 3`（**外圈·不复活**）⇒ 允许 degree 1。理由＝那里本来就不复活，卡住也走得掉；
//     而且**入口本身就是一片合法的叶子**——第 7 条要保的正是这个。
//   · 帘首（hops 0）⇒ degree ≥ 2（它是图心，3–4 个子节点起步）。
//
// —— 分工：本车道**只负责拓扑 + 坐标 + 入口门户 + 帘首那一格的钉位** ——
// 节点内容（各功能体遭遇、编队组合表 SPEC §8.3、帘首的 boss 遭遇）属敌人数据 / 落点 / 一局接缝车道：
// 这里一律给中性 kind，**不写 combatEncounterId / eventId / features**（照 `mapgen-acephalum.ts` 的分工）。
// 分流入口见 mapgen.ts（`zone.mapShape === 'veil'`·渲染盖章也在那儿钉）。

import type { DiveMap, DiveNode, ZoneTag } from '@/types';
import { type GenOpts, clamp, randInt } from './mapgen-shared';
import { VEIL_ENTRANCE_NODE_ID, VEIL_HELM_NODE_ID, VEIL_MIN_HELM_HOPS_FROM_ENTRANCE } from './veil';

// ============================================================
// 常量（**全部占位·待作者统一调**·[[defer-number-tuning]]·SPEC §14.2「节点数与图半径、枝的条数与长度分布」）
// ============================================================

/**
 * 帘幕内部节点统一的 `ZoneTag`（SPEC §8：落点＝远洋中层·开阔无底蓝水）。写死而不从 `tagsForDepth(zone, depth)`
 * 抽：本图的节点内容不来自事件池（见文件头「分工」），tag 在这里只剩「这是哪种水」一个语义。**占位**。
 */
const VEIL_ZONE_TAG: ZoneTag = 'midwater';

/**
 * 帘首到入口的最小跳数——**不在这里定义**，从 `veil.ts` 取（`VEIL_MIN_HELM_HOPS_FROM_ENTRANCE`
 * ＝复活时距表长度）。此处只留一句指路：改设计时改那张表，mapgen 与门都会跟着动；在这里抄一个 `3`
 * 就等于给同一条规则开了第二个真相源。**别加常量**。
 */

/**
 * **帘首直接长出几个子节点**（＝帘首度数）。3–4 是作者参考图特征 ④「中间那些点的度数是 3–4、没有一个点
 * 连着五六条边」的直接兑现：**帘首不比别处粗** ⇒「按度数认中枢」这条读法自然失效（不变量 8 几乎白给）。
 * ⚠ **别把它当规模旋钮往上抬**——v1.2 那版把它抬到 6 就是「六条辐条在图心汇聚」的来源（作者否）。
 * 规模走 `ringCap`（长几环）与 `RING_DENSITY_*`（每环几个），见下。**占位·待作者统一调**。
 */
const ROOT_CHILDREN_MIN = 3;
const ROOT_CHILDREN_MAX = 4;

/**
 * 树长到第几环收口（＝最大环号）＝ **复活时距表长 + 1**（不是一个独立旋钮·同 `VEIL_MIN_HELM_HOPS_FROM_ENTRANCE`
 * 那条「别开第二个真相源」的房规）。两条理由，缺一条都会塌：
 *   · **密**的那几环（`1..表长`）＝会复活的内环 + 第一圈外圈，节点数 ∝ 环号（周长 ∝ r）
 *     ⇒ 径向间距与切向间距同尺（作者参考图特征 ②「边全都短」的几何前提）；`1+4+8+12` 铺满，切向 ≈1.5 环距。
 *   · **最外那一环是稀疏的须边**（`RIM_FRINGE_*`），不是又一整环：整环会把节点数顶到 41（超出 SPEC §10
 *     「一记 ping 看得清全貌」），而须边恰好给出作者参考图那种「叶子深浅不一地挂在外面」的边缘。
 * ⇒ **外圈（≥ 表长跳＝不复活的那一带）有两环厚**，SPEC §3 的「安全集结区」才真的是一片区域而不是一格；
 *   入口挂在最外那一环上（第 5b 步）⇒ **入口到帘首恒 ＝ ringCap ＝ 表长+1**（SPEC §8.2「帘子的**外缘**」）。
 * **占位·待作者统一调**（`layerCount` 每多 4 再加一环·规模的另一个旋钮是 `RING_FANOUT`）。
 */
const DEFAULT_LAYER_COUNT = 4;
const LAYERS_PER_RING = 4;

/**
 * 每环的节点配额 ＝ `round(RING_FANOUT × 环号 × U(RING_DENSITY_MIN, RING_DENSITY_MAX))`。
 * **∝ 环号**是均匀密度的必要条件（见 `RING_CAP_BASE`）：`4.5 / 9 / 13` 三环 ⇒ 每环的切向间距恒 ≈ 1.5 环距，
 * 跟径向的 1 同一个量级 ⇒ 图在屏幕上是**铺满的一团**而不是几条辐条（作者参考图「大致方形铺满」）。
 * ⚠ **刻意不跟帘首子节点数挂钩**：那两个是不同的东西（一个是规模、一个是形状），挂上就会「帘首少长一个
 * ⇒ 整张图小一圈」（实测总数在 19 与 25 之间跳）。那个 ±10~15% 的随机因子是作者参考图特征 ⑥「间距不均匀」
 * 的来源之一（另一半来自角度与半径抖动）。实测总数 **24–30**（作者参考图 ~28 个圈）。**占位·待作者统一调**。
 */
const RING_FANOUT = 4;
const RING_DENSITY_MIN = 0.9;
const RING_DENSITY_MAX = 1.15;

/**
 * **最外那一环＝稀疏的须边**（见 `LAYERS_PER_RING` 那段）：节点数 ＝ `上一环 × RIM_FRINGE_RATIO`，至少
 * `RIM_FRINGE_MIN` 个。它有两个作用：
 *   ① 观感——只有一部分外圈节点再往外挂一节 ⇒ 叶子**深浅不一**地散在边上（作者参考图特征 ③），
 *      而不是整整齐齐一圈；
 *   ② 机制——**入口就挂在这一环上**（第 5b 步），`RIM_FRINGE_MIN ≥ 1` 保证它非空。
 */
const RIM_FRINGE_RATIO = 0.32;
const RIM_FRINGE_MIN = 3;

/**
 * 一个**非帘首**父节点最多分叉出几个子节点。两档，分界在环 1，理由是**楔形宽度**：
 *   · 环 1 的节点各分到 90–120° 的角度，塞得下三个岔口而不挤 ⇒ `CHILD_MAX_INNER = 3`；
 *   · 再往外楔形只剩 ~45°，第三个子节点会跟兄弟撞在一起 ⇒ `CHILD_MAX = 2`（＝作者参考图那种**二分叉**）。
 * 顺带一条：二分叉让中段的节点树边只占 3 条（1 父 + 2 子）⇒ **`WEAVE_DEGREE_CAP` 下还剩一格给织网边**，
 * 特征 ⑤ 的环才织得出来（`CHILD_MAX = 3` 那版实测环秩中位数只有 3、图偏树状）。
 * ⚠ **帘首不受这两档管**（它恒长满 `ROOT_CHILDREN_*` 个）——早先漏了这条例外，`CHILD_MAX` 把帘首度数
 * 钉死在 3、`ROOT_CHILDREN_MAX = 4` 那一档一次都没掷出来过。**占位**。
 */
const CHILD_MAX = 2;
const CHILD_MAX_INNER = 3;

/**
 * **单条树边的长度上限**（单位＝环距）——作者参考图特征 ②「边全都短且局部、全图没有一条横跨整张图的长弦」
 * 的构造保证。做法＝子节点相对父节点的**角度偏移**按弦长反解出上限（`spreadCap`）：
 * 环越靠外、同样的角度差张得越开 ⇒ 上限自动收窄（1→2 环 ±49°、2→3 环 ±28°、3→4 环 ±20°）。
 * ⚠ 没有这一条时，一个「楔形很宽」的父节点会把两个子节点甩出 ±60° ⇒ 最长边能到中位边的 2.8–3.2 倍
 * （实测·v2 调参期）。**占位·待作者统一调**。
 */
const EDGE_MAX_UNITS = 1.55;

/**
 * 节点总数上限（安全阀·**不是设计旋钮**）：一记 ping 诚实揭示全图（SPEC §10），太大就看不清全貌。
 * 正常路径（`ringCap = 3`）总数 ~19–28，碰不到它；它兜的是「落点车道把 `layerCount` 调很大」那一天。
 */
const NODE_CAP = 34;

/**
 * **织网**（作者参考图特征 ⑤「相邻枝之间就近连边织出若干个环」）：候选对＝**环差 ≤1、尚未相连、
 * 且欧氏距离 ≤ `WEAVE_MAX_DIST`（单位＝环距）**，按距离升序逐个掷。
 *
 * ⚠ **只出短边**是这一条的全部要点：v1.2 那版按「枝序差 / 环差」挑伙伴、**完全不看几何距离**
 * ⇒ 一条边能横跨半张图（作者参考图特征 ②的反例）。**别再把距离判据换回拓扑判据**。
 * 2.0 ＝ 切向间距的量级（同环相邻两点约 1.5 个环距）+ 够到「叔侄」那一档（环 1 ↔ 隔壁枝的环 2 ≈ 1.86）
 * 的余量——正是那一档把中段织成网而不是几个孤立的小环。再往上调最长边就开始扎眼（实测：2.35 时最长边
 * 已到中位边的 2.2 倍、叶子也被缝掉一半）。
 *
 * ⚠ **环差 ≤1 这条不能放宽**：它是「树层 ≡ 真实 BFS 环」的构造保证（放宽了节点 id 里编的环号会撒谎、
 * 复活时距跟地图对不上）。
 */
const WEAVE_MAX_DIST = 2.0;

/**
 * 织网掷点：**中段一档、梢头一档**。中段（两端都还有子节点＝树的内部）掷得密 ⇒ 环（特征 ⑤）；
 * **任一端是树的梢头**（没有子节点）时掷得稀 ⇒ 大多数梢头保持 degree 1 ＝ **挂一节的短叶**（特征 ③）。
 * ⚠ **判据是「有没有子节点」，不是「在不在最外环」**：树的梢头深浅不一（有的停在倒数第二环），
 * 按环号判会把那些内圈的梢头当中段缝掉——`layerCount 8` 那一档实测叶子数因此掉到 2、叶子只剩一个象限。
 * ⚠ 梢头这一档调高 ⇒ 外圈被缝成一圈闭合的箍、叶子消失、入口候选也跟着没了（会走第 5b 步那条兜底）。
 * **占位·待作者统一调**。
 */
const WEAVE_CHANCE_CORE = 0.9;
const WEAVE_CHANCE_RIM = 0.15;

/**
 * **叶子数下限**（构造保证·作者参考图特征 ③「很多度数 1 的圆圈挂在外围，上/左/下/右各有几个」）：
 * 织网时若把某个梢头缝上会让叶子数掉到这条线以下，就跳过那一条。
 * 没有它的话，梢头掷点连着掷中几次就能把叶子数打到 2–3 个、还全挤在一个象限里（实测）——而叶子的**角度**
 * 是均匀的（楔形按子树叶子数分配·第 3 步）⇒ 叶子数够多，「散在四面」就是它的推论，不必再单独构造。
 * ⚠ 它同时兜住入口：入口只能从叶子里挑（第 5b 步），叶子被缝光就得走那条拆边兜底。**占位·待作者统一调**。
 */
const LEAF_FLOOR = 6;

/**
 * 织网的**环秩下限**（安全阀·构造保证）：掷点掷空时（小图上确实会发生·实测环秩最低到 0）图会塌成一棵树，
 * 每个内部节点都是割点、退路唯一，SPEC §4.3「逃跑只能退进已清理的相邻节点」的选择跟着塌成单行道。
 * ⇒ 掷完之后若环秩不够，就按**距离升序**把剩下的短候选补上，直到够（补的仍是短边 ⇒ 不破特征 ②）。
 */
const WEAVE_MIN_CYCLES = 3;

/**
 * 织网的度数上限（作者参考图特征 ④「没有一个点连着五六条边」）：任一端度数已达此值就不再织。
 * 树本身给的度数是 `1 父 + 1..3 子` ⇒ 加上织网边，全图度数落在 2–4（帘首 3–4）⇒ **没有哪个点扎眼**。
 */
const WEAVE_DEGREE_CAP = 4;

/**
 * 不对称修复最多补几条边（安全阀·**不是设计旋钮**）。v2 起帘首度数只有 3–4、跟中段同档
 * ⇒ 正常路径几乎不会触发；它只保证「候选被找光时循环一定停」。
 */
const ASYMMETRY_MAX_EDGES = 8;

/**
 * **角度抖动**（× 该节点分到的楔形宽度）：0.5 ⇒ 每个点在自己的楔形里 ±25% 宽度地晃。
 * 这是作者参考图特征 ⑥「角度不整齐」的主来源；抖动**恒在自己的楔形内** ⇒ 兄弟枝永不交叉、点不会重叠。
 */
const ANGLE_JITTER = 0.5;

/** **半径抖动**（× 环距）：破「同环的点整整齐齐排在一个圆上」的规整感（特征 ⑥「间距不均匀」）。 */
const RADIUS_JITTER = 0.26;

/**
 * 横向米制与纵向米制的比（1.0 ＝ 各向同性）。渲染是**等比**的（`engine/mapLayout.ts` 存量坐标路径：
 * `px = x·pxPerMeter`、`py = (depth−dMin)·pxPerMeter`），而 `depth` 由 y 派生（第 7 步的 `stepY` ＝ 米/环）
 * ⇒ 想让图在屏幕上不被拉扁，x 的米/环就得跟 `stepY` 同尺。要一张「宽而扁的网」就把这个数调大，
 * **别回去写死「每环横挪多少米」**（那跟带宽脱钩·v1 踩过）。**占位·待作者统一调**。
 */
const FAN_X_ASPECT = 1.0;

/**
 * **取向归一**（第 6 步）扫多少个候选角度。深度带只有 20m 而图是各向同性的 ⇒ 同一丛树挂在不同角度上，
 * 占满深度带的程度差很多。这里**只旋转、不改形状**（拓扑与相对几何一个字节不动），把「上下两侧都够开」
 * （不变量 5c）从运气变成构造保证。72 ＝ 每 5°。
 */
const ORIENT_SCAN_STEPS = 72;

/** 取向归一的两条目标（与门 §E 的 5c 判据同口径·门那边独立复算，两套对拍）。 */
const ORIENT_TARGET_SPAN = 0.6; // 上/下两侧深度跨度各 ≥ 半带的这个比例
const ORIENT_TARGET_SHARE = 0.3; // 上/下两侧节点数各 ≥ 非帘首节点的这个比例

/**
 * **入口深度窗**（× 深度带宽·从带顶 `d0` 往下量）。作者 2026-07-27 拍：入口必须落在 95–100m 内。
 *
 * 守的是什么：海图 / 灯塔那侧判「这个潜点属于哪一档深度」读的是 **`zone.depthRange[0]`＝声明值**
 * （`depthTiers.ts::depthTierForDepth`·它不读节点），而 v2 起入口是外圈随便一片叶子 ⇒ 实测能落到 115m。
 * 于是「95m 稳落 tier 1」只描述了声明值，潜内真正的起点可能已经跨到下一档去了。⇒ 这里把两者钉回一起。
 *
 * 为什么是**比例**而不是硬写 `100`：`[d0,d1]` 是 zone 数据、随时可能改；写死 100 就多了一份会漂的真相。
 * 0.25 × 20m 带宽 ＝ 5m ⇒ 现行 `[95,115]` 上恰好兑现作者说的 95–100（SPEC §8）。
 * 两条门各守一端：
 *   · 几何端 `playthrough-veil-mapgen §E` 的**不变量 5f**（三档夹具 × 200 seed·门自己复算窗口线、不 import
 *     本常量 ⇒ 改了数不改门就会红）；
 *   · 语义端 `playthrough-depth-tiers §8`——拿**真实** `zone.veil_curtain` + owner 灯塔跑 40 seed，断言
 *     「真实入口深度与 `depthRange[0]` 落**同一个 tier**」。带宽或 `depth_tiers.json` 的档位边界哪天变了、
 *     这个比例跟不上，会红在那条上。
 */
const ENTRANCE_DEPTH_WINDOW_FRAC = 0.25;

// ============================================================
// 生成器
// ============================================================

/** 无向 BFS 跳数（局部实现·索引制）。`graph.ts::hopField` 吃的是 `DiveMap`，此时图还没落成节点 ⇒ 这里自带一份；
 *  门那边用 `hopField` 复算一遍，两套实现对拍（同 acephalum 门与暴力割点法对拍的房规）。不可达＝ -1。 */
function bfsHops(adj: Set<number>[], src: number): number[] {
  const dist = new Array<number>(adj.length).fill(-1);
  dist[src] = 0;
  const queue = [src];
  for (let head = 0; head < queue.length; head++) {
    const u = queue[head];
    for (const v of [...adj[u]].sort((a, b) => a - b)) {
      if (dist[v] >= 0) continue;
      dist[v] = dist[u] + 1;
      queue.push(v);
    }
  }
  return dist;
}

export function generateVeilMap(opts: GenOpts, baseD0: number, baseD1: number): DiveMap {
  // `rng` 缺省回退 `Math.random` 是全仓生成器的房规（同 mapgen-acephalum / mapgen-warren）：真实路径上
  // `mapgen.ts` 恒先把 `seedKey` 解析成 `makeSeededRng` 再传进来（同地同图·quirk #98/#100），这条缺省只兜
  // 「既不给 rng 也不给 seedKey」的直调夹具。**本文件内绝不出现裸 `Math.random()` 调用**。
  const { zone, rng = Math.random } = opts;
  const d0 = baseD0;
  const d1 = baseD1;

  // —— 1. 规模：长几环 · 每环几个 ——
  //    规模旋钮是**环数与每环密度**，不是「枝的条数」——帘首的子节点数是形状（特征 ④），不是规模。
  const layerCount = opts.layerCount ?? zone.layerCount ?? DEFAULT_LAYER_COUNT;
  const ringCap =
    VEIL_MIN_HELM_HOPS_FROM_ENTRANCE + // 外圈（≥ 表长·不复活那一带）要有两环厚，入口挂在最外那一环
    1 +
    Math.floor((layerCount - DEFAULT_LAYER_COUNT) / LAYERS_PER_RING);
  const rootChildren = randInt(ROOT_CHILDREN_MIN, ROOT_CHILDREN_MAX, rng);
  /** 每环想要几个节点（内几环 ∝ 环号 ⇒ 均匀密度；最外一环是稀疏须边·见 RING_FANOUT / RIM_FRINGE_* 注）。 */
  const ringQuota: number[] = [1, rootChildren];
  for (let r = 2; r < ringCap; r++) {
    const density = RING_DENSITY_MIN + rng() * (RING_DENSITY_MAX - RING_DENSITY_MIN);
    ringQuota.push(Math.max(1, Math.round(RING_FANOUT * r * density)));
  }
  ringQuota.push(Math.max(RIM_FRINGE_MIN, Math.round(ringQuota[ringCap - 1] * RIM_FRINGE_RATIO)));
  // 总数封顶：超了就**按比例压掉每一个外环**，而不是把最外环一刀切掉——一刀切会让最外环只剩半圈、
  // 叶子全挤在一个方向上（`layerCount 8` 那一档实测叶子象限数掉到 1）。
  const rawTotal = ringQuota.reduce((s, x) => s + x, 0);
  if (rawTotal > NODE_CAP) {
    const outerRaw = rawTotal - 1 - ringQuota[1];
    const outerRoom = Math.max(ringCap - 1, NODE_CAP - 1 - ringQuota[1]);
    for (let r = 2; r <= ringCap; r++) {
      ringQuota[r] = Math.max(1, Math.round((ringQuota[r] * outerRoom) / Math.max(1, outerRaw)));
    }
    ringQuota[ringCap] = Math.max(RIM_FRINGE_MIN, ringQuota[ringCap]); // 须边不许被压没（入口挂在那儿）
  }

  // —— 2. 生长：分叉的树（**只出拓扑**·坐标留到第 3/4 步）——
  //    每一环把 `ringQuota[r]` 个子节点分给上一环的节点：
  //      · **环 < 复活时距表长的父节点强制先各拿一个**（`forcedChildren`）⇒ 它们的度数恒 ≥2
  //        ＝不变量 4「内环不许有死枝」的**构造保证**（不再需要任何死头修复 pass）；
  //      · 余下的名额随机撒（每个父最多 `CHILD_MAX` 个）⇒ 有的岔口茂、有的只续一节（特征 ①/⑥）；
  //      · 最外环的父节点**不强制** ⇒ 有些点在倒数第二环就停了，外圈的叶子因此深浅不一（特征 ③）。
  const HELM = 0;
  const ringOf: number[] = [0];
  const parentOf: number[] = [-1];
  const childrenOf: number[][] = [[]];
  const adj: Set<number>[] = [new Set<number>()];
  const link = (a: number, b: number): void => {
    adj[a].add(b);
    adj[b].add(a);
  };
  const addChild = (parent: number): number => {
    const i = ringOf.length;
    ringOf.push(ringOf[parent] + 1);
    parentOf.push(parent);
    childrenOf.push([]);
    adj.push(new Set<number>());
    childrenOf[parent].push(i);
    link(parent, i);
    return i;
  };

  let frontier: number[] = [HELM];
  for (let r = 1; r <= ringCap && frontier.length > 0; r++) {
    let quota = Math.min(ringQuota[r], NODE_CAP - ringOf.length);
    if (quota <= 0) break;
    const next: number[] = [];
    // ① 强制一轮：环 < 表长的父节点各先拿一个（内环 degree ≥2 的构造保证）
    const forcedChildren = r - 1 < VEIL_MIN_HELM_HOPS_FROM_ENTRANCE;
    if (forcedChildren) {
      for (const p of frontier) {
        if (quota <= 0) break;
        next.push(addChild(p));
        quota--;
      }
    }
    // ② 余下名额随机撒（每个父 ≤ CHILD_MAX·**帘首除外**：它恒长满 `rootChildren` 个，见 CHILD_MAX 注）。
    //    候选池随每次分配收缩 ⇒ 恒定次数内结束、无重摇循环。
    const capOf = (p: number): number =>
      p === HELM ? ringQuota[1] : ringOf[p] <= 1 ? CHILD_MAX_INNER : CHILD_MAX;
    const pool = frontier.filter((p) => childrenOf[p].length < capOf(p));
    while (quota > 0 && pool.length > 0) {
      const k = randInt(0, pool.length - 1, rng);
      const p = pool[k];
      next.push(addChild(p));
      quota--;
      if (childrenOf[p].length >= capOf(p)) pool.splice(k, 1);
    }
    next.sort((a, b) => a - b); // 索引升序 ⇒ 后续遍历确定性
    frontier = next;
  }
  const n = ringOf.length;
  const maxRing = ringOf[n - 1]; // 逐环压入 ⇒ 最后一个节点恒在最外环（帘首自己时是 0）

  // —— 3. 楔形分配：**子枝继承父枝的方向再岔开** ——
  //    每个节点占一段角度区间（楔形），子节点把父节点的楔形**按各自的叶子数按比例切开**、各占一段。
  //    ⇒ ① 子枝的方向天然是「父枝方向 ± 一点」（分叉，不是从圆心重新发射）；
  //      ② 楔宽 ∝ 子树的叶子数 ⇒ 外圈的叶子在角度上**均匀铺开**（不会有一处挤成一坨、一处空掉）；
  //      ③ 兄弟枝的楔形互不重叠 ⇒ **点永远不会撞在一起**（这是极坐标树布局的老办法，不是我发明的）。
  //    全局起始相位随机 ⇒ 图不会每张都朝同一个方向开叉。
  const leafWeight = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    leafWeight[i] = childrenOf[i].length === 0 ? 1 : childrenOf[i].reduce((s, c) => s + leafWeight[c], 0);
  }
  /**
   * 子节点相对**父节点自己的朝向**的最大角度偏移（弧度）——由弦长上限 `EDGE_MAX_UNITS` 用余弦定理反解。
   * 环越靠外，同样的角度差张开得越远 ⇒ 上限自动收窄，边长因此**处处**有界（特征 ②）。
   * 帘首在原点：它到子节点的边长恒＝子节点的极半径，与角度无关 ⇒ 不设限（子节点均分整圆）。
   */
  const spreadCap = (parentRing: number): number => {
    if (parentRing <= 0) return Math.PI;
    const r2 = parentRing + 1;
    const cosCap = (parentRing * parentRing + r2 * r2 - EDGE_MAX_UNITS * EDGE_MAX_UNITS) / (2 * parentRing * r2);
    return Math.acos(clamp(cosCap, -1, 1));
  };
  const angleOf = new Array<number>(n).fill(0);
  const wedgeLo = new Array<number>(n).fill(0);
  const wedgeHi = new Array<number>(n).fill(0);
  wedgeLo[HELM] = rng() * Math.PI * 2;
  wedgeHi[HELM] = wedgeLo[HELM] + Math.PI * 2;
  for (let i = 0; i < n; i++) {
    const kids = childrenOf[i];
    if (kids.length === 0) continue;
    // 子节点们分的不是父节点的整个楔形，而是**以父节点自己的朝向为中心、被 spreadCap 夹住**的那一段
    // ⇒ ① 子枝的方向 ＝ 父枝方向 ±一点（分叉，而不是从圆心重新发射）；② 边长有界。
    const half = Math.min((wedgeHi[i] - wedgeLo[i]) / 2, spreadCap(ringOf[i]));
    const allocLo = i === HELM ? wedgeLo[HELM] : Math.max(wedgeLo[i], angleOf[i] - half);
    const allocHi = i === HELM ? wedgeHi[HELM] : Math.min(wedgeHi[i], angleOf[i] + half);
    const total = kids.reduce((s, c) => s + leafWeight[c], 0) || 1;
    const span = allocHi - allocLo;
    let cursor = allocLo;
    for (const c of kids) {
      const w = (span * leafWeight[c]) / total;
      wedgeLo[c] = cursor;
      wedgeHi[c] = cursor + w;
      cursor += w;
      // 角度＝自己那段楔形的中心 ± 25% 楔宽（抖动恒不出楔形 ⇒ 不撞点·特征 ⑥「角度不整齐」）
      angleOf[c] = (wedgeLo[c] + wedgeHi[c]) / 2 + (rng() - 0.5) * w * ANGLE_JITTER;
    }
  }

  // —— 4. 极坐标 → 单位坐标（半径随环递增 + 逐点抖动）——
  //    帘首在原点（半径 0·不抖动）：它是整丛树的中心，也是不变量 5b「帘首落带中段」的构造来源。
  const radOf = new Array<number>(n).fill(0);
  const ux = new Array<number>(n).fill(0);
  const uy = new Array<number>(n).fill(0); // 「上」为负（与屏幕 y 同向·第 7 步把它仿射成深度）
  for (let i = 1; i < n; i++) {
    radOf[i] = Math.max(0.35, ringOf[i] + (rng() - 0.5) * RADIUS_JITTER);
    ux[i] = Math.cos(angleOf[i]) * radOf[i];
    uy[i] = -Math.sin(angleOf[i]) * radOf[i];
  }
  const dist2 = (a: number, b: number): number => (ux[a] - ux[b]) ** 2 + (uy[a] - uy[b]) ** 2;

  // —— 5. 就近织网（特征 ⑤ 中段有闭环 / 特征 ② 只出短边）——
  //    候选 ＝ **所有**「环差 ≤1、尚未相连、欧氏距离 ≤ WEAVE_MAX_DIST」的点对，**按距离升序**逐个掷。
  //    ⇒ 连出来的恒是「身边那个邻居」，全图**不可能**出现横跨整张图的长弦（v1.2 的病根）。
  //    ⚠ 判据是**几何距离**，不是「枝序差」——这一条是本轮的核心修法，别换回拓扑判据。
  const pairs: Array<{ a: number; b: number; d2: number }> = [];
  const maxD2 = WEAVE_MAX_DIST * WEAVE_MAX_DIST;
  for (let a = 1; a < n; a++) {
    for (let b = a + 1; b < n; b++) {
      if (Math.abs(ringOf[a] - ringOf[b]) > 1 || adj[a].has(b)) continue;
      // **同一个父节点的两个子节点不织**（作者原话是「**相邻枝之间**就近连边」）：亲兄弟恰恰是全图最近的
      // 那一对 ⇒ 不排掉的话它们会抢在排序最前面，织出一堆挂在岔口上的小三角，而真正该连的「隔壁那条枝」
      // 反倒被度数上限挤掉。排掉之后环全是**跨枝**的，才是特征 ⑤ 那个「网状连通」。
      if (parentOf[a] === parentOf[b]) continue;
      const d2 = dist2(a, b);
      if (d2 <= maxD2) pairs.push({ a, b, d2 });
    }
  }
  // 显式三级 tie-break（距离 → a → b）＝ 确定性（house style）
  pairs.sort((p, q) => p.d2 - q.d2 || p.a - q.a || p.b - q.b);
  //    叶子数只减不增（织一条边最多把两片叶子变成非叶子）⇒ 现算一次、边织边扣，`LEAF_FLOOR` 就是硬底。
  let leafLeft = 0;
  for (let i = 1; i < n; i++) if (adj[i].size === 1) leafLeft++;
  /** 织这一条会吃掉几片叶子（度数 1 的那端织完就不是叶子了）。 */
  const leafCost = (a: number, b: number): number => (adj[a].size === 1 ? 1 : 0) + (adj[b].size === 1 ? 1 : 0);
  let woven = 0;
  for (const p of pairs) {
    if (adj[p.a].size >= WEAVE_DEGREE_CAP || adj[p.b].size >= WEAVE_DEGREE_CAP) continue;
    if (leafLeft - leafCost(p.a, p.b) < LEAF_FLOOR) continue; // 叶子数下限（特征 ③·见 LEAF_FLOOR 注）
    const tip = childrenOf[p.a].length === 0 || childrenOf[p.b].length === 0;
    if (rng() < (tip ? WEAVE_CHANCE_RIM : WEAVE_CHANCE_CORE)) {
      leafLeft -= leafCost(p.a, p.b);
      link(p.a, p.b);
      woven++;
    }
  }
  // 环秩下限（见 WEAVE_MIN_CYCLES 注）：树边恰好 n−1 条 ⇒ **织出来的每一条都是非树边** ⇒ 环秩 ≡ woven。
  // 掷空时按距离升序补最短的那几条：**先补中段**（梢头留着当叶子·特征 ③），中段的候选也用光了才动梢头。
  for (const tipsAllowed of [false, true]) {
    for (const p of pairs) {
      if (woven >= WEAVE_MIN_CYCLES) break;
      if (adj[p.a].has(p.b)) continue;
      if (adj[p.a].size >= WEAVE_DEGREE_CAP || adj[p.b].size >= WEAVE_DEGREE_CAP) continue;
      if (!tipsAllowed && (childrenOf[p.a].length === 0 || childrenOf[p.b].length === 0)) continue;
      if (tipsAllowed && leafLeft - leafCost(p.a, p.b) < 1) continue; // 至少给入口留一片叶子
      leafLeft -= leafCost(p.a, p.b);
      link(p.a, p.b);
      woven++;
    }
  }

  // —— 5a. 取向归一 + 深度 ＝ **y 坐标的仿射映射**（派生量·不是任何跳数的函数）——
  //    ⚠ **这一块原本编号第 7 步、排在最后**；2026-07-27 提前到这里，因为第 5b 步挑入口现在要读**深度**
  //    （入口必须落进深度带最上面那一档窗口·见 5b）。前移是**纯搬运**：取向只依赖第 3/4 步的撒点结果
  //    （`angleOf`/`radOf`），与入口、与第 6 步补出来的边都无关，**不消耗 rng、不改任何几何**。
  //    ① **取向**：整丛树绕帘首旋一个角度。**形状一个字节都不改**——只改它挂在深度带上的姿势。
  //       目标＝上下两侧都够开（不变量 5c）：把「深度跨度比」与「节点数占比」两条判据各自归一化成
  //       「达标倍数」，取**最小者最大**（minimax）。⇒ 5c 从「靠运气」变成构造保证，而**不必**像 v1.2 那样
  //       把枝的相位钉死（钉相位＝刚性辐条＝作者否掉的那一版）。
  //    ② **深度**：`stepY` ＝ 半带宽 / 全图最大 |y| ⇒ 整丛树恰好缩进 `[d0,d1]`，帘首（y=0）落带中段。
  //    ⚠ 帘首 105 / 带顶 95 / 带底 115 那三个数**刻意不硬编码**：全是 `[d0,d1]` 的派生。
  //    ⚠ `clamp` 只是数值兜底（浮点）：构造上 |y·stepY| ≤ 半带宽 ⇒ 本来就落在带内（不变量 5d）。
  //    ③ **入口深度窗（2026-07-27 加）**：取向同时决定「最外环那些叶子分别落多深」。旋对了，须边上就有
  //       叶子落进带顶那一档窗口 ⇒ 第 5b 步挑得出合法入口。⇒ 取向选择改成**字典序**：先要「窗内有叶」，
  //       在满足这一条的旋转里再取 5c 的 minimax 最大者。**这不是给入口加几何特权**（v1.1 的
  //       `ENTRANCE_LIFT` 是把入口那条枝拉长 ⇒ 竖杆）——旋转对全图一视同仁，形状一个字节不改。
  const dMid = (d0 + d1) / 2;
  const halfSpan = (d1 - d0) / 2;
  const entranceDepthCap = d0 + (d1 - d0) * ENTRANCE_DEPTH_WINDOW_FRAC;
  // 入口候选池（织网已完成 ⇒ 此刻确定；第 6 步只给**非入口**节点补边）：
  //   · 首选＝最外环上的**真叶子**（degree 1）；
  //   · 须边整条被织光时（小概率）退到「最外环里没有子节点的点」——第 5b 步会拆掉它的织网边把它变回叶子。
  // 两者用**同一个池子**参与取向评分，否则会出现「取向按叶子优化、实际入口从另一个集合里挑」的错位
  // （2026-07-27 实测过：大图 seed s19 就是这么落到 105m 的）。
  const rimLeaves: number[] = [];
  const rimNoChild: number[] = [];
  for (let i = 1; i < n; i++) {
    if (ringOf[i] !== maxRing) continue;
    if (adj[i].size === 1) rimLeaves.push(i);
    if (childrenOf[i].length === 0) rimNoChild.push(i);
  }
  const entrancePool = rimLeaves.length > 0 ? rimLeaves : rimNoChild;
  /** @returns `[5c 的 minimax 得分, 入口候选池里是否有点落进入口深度窗]` */
  const scoreOrientation = (rot: number): [number, boolean] => {
    let up = 0;
    let down = 0;
    for (let i = 1; i < n; i++) {
      const y = -Math.sin(angleOf[i] + rot) * radOf[i];
      if (-y > up) up = -y;
      if (y > down) down = y;
    }
    const extent = Math.max(up, down, 1e-9);
    const step = halfSpan / extent;
    const depthAt = (i: number): number =>
      Math.round(clamp(dMid + -Math.sin(angleOf[i] + rot) * radOf[i] * step, d0, d1));
    let above = 0;
    let below = 0;
    for (let i = 1; i < n; i++) {
      const depth = depthAt(i);
      if (depth < Math.round(dMid)) above++;
      else if (depth > Math.round(dMid)) below++;
    }
    const nonHelm = Math.max(1, n - 1);
    const spanScore = Math.min(up, down) / extent / ORIENT_TARGET_SPAN;
    const shareScore = Math.min(above, below) / nonHelm / ORIENT_TARGET_SHARE;
    return [Math.min(spanScore, shareScore), entrancePool.some((i) => depthAt(i) <= entranceDepthCap)];
  };
  let rotation = 0;
  let bestScore = -Infinity;
  let bestWindowed = false;
  for (let k = 0; k < ORIENT_SCAN_STEPS; k++) {
    const rot = (k / ORIENT_SCAN_STEPS) * Math.PI * 2;
    const [s, windowed] = scoreOrientation(rot);
    // 字典序：① 窗内有叶的旋转一律优于没有的；② 同类里取 5c 的 minimax 更大者。
    // 严格大于 ⇒ 并列取 k 最小者（显式确定性）。
    const better = windowed !== bestWindowed ? windowed : s > bestScore;
    if (better) {
      bestScore = s;
      bestWindowed = windowed;
      rotation = rot;
    }
  }
  const xUnits = new Array<number>(n).fill(0);
  const yUnits = new Array<number>(n).fill(0);
  let extentY = 1e-9;
  for (let i = 1; i < n; i++) {
    xUnits[i] = Math.cos(angleOf[i] + rotation) * radOf[i];
    yUnits[i] = -Math.sin(angleOf[i] + rotation) * radOf[i];
    if (Math.abs(yUnits[i]) > extentY) extentY = Math.abs(yUnits[i]);
  }
  const stepY = halfSpan / extentY;
  const depthOf = (i: number): number => Math.round(clamp(dMid + yUnits[i] * stepY, d0, d1));

  // —— 5b. 入口 ＝ **最外那一环（须边）上、且落在深度带最上一档窗口里的**一片叶子（rng 挑）——
  //    ⚠ v2 删掉了 v1.2「入口那条枝不挂横窜边 + 额外伸一截」的整套特判（那是那根笔直长天线的来源）：
  //    入口只是须边上的普通一格，没有任何几何特权。
  //    **为什么钉在最外环而不是「环 ≥ 表长的任意叶子」**：① SPEC §8.2 的原话就是「帘子的**外缘**那一格」；
  //    ② `入口到帘首 ≡ ringCap ＝ 表长+1` 因此是**构造常数**而不是掷点结果 ⇒ 不变量 2 有裕量（不是贴着 3
  //    那条线），外圈那两环是一片真正的安全集结区（SPEC §3）。
  //    「环 ≡ 到帘首跳数」是构造保证（织网边环差 ≤1）⇒ 不变量 2/5e 自动成立、不需要重摇。
  //    **深度窗（2026-07-27 · 作者拍）**：候选还要落在 `[d0, d0 + 带宽×ENTRANCE_DEPTH_WINDOW_FRAC]` 内
  //    （现行 `[95,115]` ⇒ 95–100m）。理由见那个常量的档头：海图侧按 `depthRange[0]` 归档，潜内起点
  //    不能跑到别的深度档去。⚠ **这不是把 v1.1 的「入口＝全图唯一最浅」偷偷加回来**——那条要求入口是
  //    *唯一*最浅点、并为此给它加几何特权（`ENTRANCE_LIFT` ＝ 那根竖杆）；这里只要求它**落在带顶那一档窗
  //    口里**，窗口内通常有好几片叶子、照样 rng 随机挑，形状不因此获得任何特权。
  //    候选池（`entrancePool`）在第 5a 步就算好了——取向那一轮要用**同一个池子**判「这个旋转下窗内有没有点」。
  const poolInWindow = entrancePool.filter((i) => depthOf(i) <= entranceDepthCap);
  let entranceIdx: number;
  if (poolInWindow.length > 0) {
    entranceIdx = poolInWindow[randInt(0, poolInWindow.length - 1, rng)];
  } else if (entrancePool.length > 0) {
    // 窗内无候选——**别重摇整张图、也别放宽到别的环**：退到「池子里最浅的那个」。
    // 走到这里意味着 72 个取向里**一个都没能**把候选转进窗口（第 5a 步③ 的字典序已经优先找过了），
    // 属于形状极端的图。门 §E 的 5f 会红——那是**有意**的：真出现了就该有人来看一眼，而不是静默降级。
    entranceIdx = entrancePool.reduce((a, b) => (depthOf(b) < depthOf(a) ? b : a));
  } else {
    entranceIdx = n - 1; // 池子空（理论上到不了：树至少有一片梢）——留个确定性的落点，别抛。
  }
  if (rimLeaves.length === 0) {
    // 须边整条都被织进去了 ⇒ 入口是从 `rimNoChild` 里挑的、还不是叶子：把它的**织网边**拆掉变回叶子
    // （拆的是织网边不是树边 ⇒ 连通性与环号都不动；被拆的点在最外环（> 表长）⇒ 允许 degree 1）。
    for (const v of [...adj[entranceIdx]]) {
      if (ringOf[v] === ringOf[entranceIdx] - 1 && childrenOf[v].includes(entranceIdx)) continue; // 留树边
      adj[entranceIdx].delete(v);
      adj[v].delete(entranceIdx);
    }
  }

  // —— 6. 不对称修复（不变量 8·安全阀）：保证存在非帘首节点的度数 ≥ 帘首度数 ——
  //    v2 起帘首度数只有 3–4、跟中段那些点同一个量级 ⇒ 自然掷点几乎恒成立（门日志里的候选集均值是读数）；
  //    这个 pass 只在运气极差时补最后一条边。候选伙伴＝环差 ≤1、未相连、且**距离最近**的那个
  //    （补出来的仍是短边 ⇒ 不破特征 ②）。
  //    ⚠ 它**故意不受 `LEAF_FLOOR` 管**：不变量 8 是硬的（门 §G 一个 seed 都不许破），叶子数下限是观感门
  //    （门 §J③ 留了裕量：实测逐图 6–14 片、下限 5）。两者真撞上时先保硬的那条。
  const helmDegree = adj[HELM].size;
  const maxOtherDegree = (): number => {
    let m = 0;
    for (let i = 1; i < n; i++) if (i !== entranceIdx && adj[i].size > m) m = adj[i].size;
    return m;
  };
  for (let guard = 0; guard < ASYMMETRY_MAX_EDGES && maxOtherDegree() < helmDegree; guard++) {
    let best = { a: -1, b: -1, d2: Infinity };
    for (const p of pairs) {
      if (adj[p.a].has(p.b)) continue;
      if (p.a === entranceIdx || p.b === entranceIdx) continue; // 入口必须留成叶子（不变量 5e）
      // 只往「已经最粗的那个点」身上补 ⇒ 一路补到位、不会把度数摊平（摊平反而更容易读出中枢）
      const deg = Math.max(adj[p.a].size, adj[p.b].size);
      if (deg + 1 <= helmDegree - 1) continue;
      if (p.d2 < best.d2) best = { a: p.a, b: p.b, d2: p.d2 };
    }
    if (best.a < 0) break;
    link(best.a, best.b);
  }

  // —— 7. 取向归一 + 深度 —— **①② 已提前到第 5a 步执行**（见那里的档头：入口挑选要读深度）。
  //    留在这里的只有 x 的米制换算。
  //    x 与 depth **同一个米制**（`FAN_X_ASPECT = 1` ⇒ 各向同性）：渲染等比，横纵不同尺会把图拉成扁饼。
  const mPerUnitX = stepY * FAN_X_ASPECT;
  const xOf = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) xOf[i] = xUnits[i] * mPerUnitX;
  let xMin = Infinity;
  for (let i = 0; i < n; i++) if (xOf[i] < xMin) xMin = xOf[i];
  for (let i = 0; i < n; i++) xOf[i] -= xMin; // 平移到 x ≥ 0（同撒点域 [0, width] 的口径·渲染只吃相对位置）

  // `node.layer` 仍＝**到入口的 BFS 树距**（全仓口径·`engine/mapLayout.ts::deriveMapLayout` 的 byLayer 分组）。本图给了真 `x` ⇒ 那条按 layer
  // 分组的兜底路径用不到，但口径别破（别顺手把它改成环号——渲染与门都按「到入口」读）。
  const fromEntrance = bfsHops(adj, entranceIdx);

  // —— 8. 定名：稳定 id + **环号编进 id** ——
  //    `v.helm` / `v.entrance` 是场态 / 战斗 / UI / 门四处共用的稳定 id（单一来源在 `veil.ts`）；
  //    其余节点 `v.r<到帘首的跳数>.<环内序号>`。环号编进 id 不是装饰：debug / 存档 / 门日志里一眼看得出
  //    「这一格属第几环 ⇒ 复活几回合」，而门会拿它和 `hopField(map,[v.helm])` 对拍——**编错就红**。
  const seqInRing = new Map<number, number>();
  const idOf = (i: number): string => {
    if (i === HELM) return VEIL_HELM_NODE_ID;
    if (i === entranceIdx) return VEIL_ENTRANCE_NODE_ID;
    const seq = seqInRing.get(ringOf[i]) ?? 0;
    seqInRing.set(ringOf[i], seq + 1);
    return `v.r${ringOf[i]}.${seq}`;
  };
  const ids = new Array<string>(n);
  for (let i = 0; i < n; i++) ids[i] = idOf(i); // 索引升序 ⇒ 序号确定性

  // —— 9. 落节点（中性 kind·内容属别的车道）——
  const nodes: Record<string, DiveNode> = {};
  for (let i = 0; i < n; i++) {
    const isEntrance = i === entranceIdx;
    nodes[ids[i]] = {
      id: ids[i],
      layer: Math.max(0, fromEntrance[i]), // layer ＝ 到入口的树距（全仓口径·渲染按它分组并列）
      depth: depthOf(i),
      x: xOf[i],
      zoneTag: VEIL_ZONE_TAG,
      // **上浮封口**（SPEC §8.2）：只有入口是 `ascent_point`——你越往里，四面盖着的枝越多，
      // 得先退到帘子的**外缘**（那片挂在外面的叶子）才上得去。中层是开阔水，多留一个上浮口就等于给终局
      // 开了一扇零成本的后门（combat-exit-semantics）。
      // ⚠ 入口不一定在上方 ⇒ 这是**位置**语义（哪一格），不是「往上就能走」。
      kind: isEntrance ? 'ascent_point' : 'rest',
      connectsTo: [...adj[i]].sort((a, b) => a - b).map((v) => ids[v]),
      // 预览文案：**内部节点一律同一句（含帘首）**。SPEC §10 规则不明牌、§10 声呐「红点之间没有分辨率」——
      // 若给帘首单写一句，相邻格的预览就成了一台白送的中枢探测器。这不是偷懒，是守那条锁。
      preview: isEntrance
        ? '帘子的外缘。一条丝从这里往里垂进去，外面就是开阔的蓝水——回头退到这儿才上得去。'
        : '半透明的丝一条接一条垂在水里，缓慢地起伏。没有底，也没有壁。',
      ...(isEntrance ? { portalKind: 'entrance' as const } : {}),
    };
  }

  return { zoneId: zone.id, generatedAt: Date.now(), nodes, startNodeId: VEIL_ENTRANCE_NODE_ID };
}
