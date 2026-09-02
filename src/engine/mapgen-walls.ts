// 「图上看得见的墙 ＝ 图里真的没有边」——洞穴节点间距的**诚实性**保证（2026-07-26·作者验收）
//
// 病根：声呐图不是「点 + 连线」，是照着节点位置**烤出来的岩腔**（engine/sonarGeometry::buildCaveGeometry）。
// 每个节点烤成一间房（主 blob + 散瓣 + 壁龛·外廓半径见 sonarGeometry::roomFootprintRadius），每条边烤成
// 一条隧道，最后经域扭曲 + smin 平滑并集揉成一张有机剖面。于是：
//
//   **两个节点挨得太近 ⇒ 两间房熔成一间 ⇒ 图上那儿没有墙。** 而玩家读图的规矩是「没墙＝过得去」——
//   可图里根本没有那条边。这是**撒谎**（世界诚实轴·[[perception-rework]]），不是「不好看」。
//
// 原先撒点脊柱确实有一条「非相邻不假熔」的下限（`mapgen-scatter::NONADJ_MIN_FACTOR = 1.0`），但它是
// **旧光点渲染时代**的口径（注释原文：「纵向 blip 直径当量 ~1m」）——那会儿节点画成一个小圆点，隔 1 米
// 就分得开。换成烤岩腔之后，一间房的外廓能到好几米，1 米的下限等于没有。本模块把判据换成**渲染本体的
// 真实外廓**，并做成构造性保证。
//
// —— 两条下限，性质不同、别混 ——
//   · **非相邻**（MERGE_MARGIN_PX）：必须留得下一条看得见的墙。**诚实**问题，不容妥协。
//   · **相邻**（ADJ_MARGIN_PX·小得多）：也要留得下一段明显比房间细的脖子，否则两间连着的房叠成一坨，
//     「一个节点＝一个房间」的读图直觉就没了。**可读性**问题——它不会骗人，只是难读。
//
// —— 只挪 x，绝不挪深度 ——
// x 不承载任何语义（`node.x` 只是横向摆位）；深度是**语义本身**（#92「位置即深度」——图上的纵向位置
// 逐字等于 `node.depth`）。所以分离修复一律横着挪：挪 x 谁也不骗，挪 y 就是在深度上撒谎。
//
// 消费方：**烤岩腔的洞**——mapgen-acephalum（它另带「同组近对直接连边」的变体）、mapgen-maze。
// **layered / veil 刻意不接**：那是开阔水域，压根不烤房间（openWaterRender 走海床 + 结构），
// 接了只会白白把图摊宽。判据分档见 playthrough-coords2d ③（`zoneIsOpenWater` 分流）。
// 门：playthrough-coords2d ③（全 zone 扫）、playthrough-acephalum-mapgen ⑩（逐对复算）。
//
// ⚠ **代价已知并已被作者接受（2026-07-26 拍板·选项 C）**：把判据换成真外廓之后，洞穴节点之间必须拉开
// 5–7m 才看得见墙。`zone.horizontal_test` 这类**深度锁定**的横向 zone 把 ~30 个节点塞进 15m 深度带里，
// 深度差帮不上忙 ⇒ 30 间房只能沿横轴排成长队，连接它们的通道**必然**被拉成长廊
// （`playthrough-coords2d` ④ 的超长边率因此从 0.5‰ 升到 30‰·阈值同步放宽到 50‰）。
// 作者的判断是「长廊就是这类洞该有的样子」。**别再试图用布局算法把它压回去**——试过两种都不行：
//   · 互推式（分离↔压短交替）：30‰，两条约束互相顶、不收敛；
//   · 左到右安放式（按期望 x 排序逐个安放）：224‰，反而摊得更宽（同深的点全排成一条长队）。
// 要真的短，只能减节点数或缩小房间尺寸——那是内容/美术决定，不是这里能修的。

import { roomFootprintRadius, SONAR_PX_PER_M, WARP_AMP, SMIN_K, WALL_HI } from './sonarGeometry';

/**
 * **非相邻两间房之间必须留出的墙**（px·除以 SONAR_PX_PER_M 即世界米）。
 * 判据取自渲染本体、别在别处抄数字：两间房的外廓各自还会被域扭曲推近至多 `WARP_AMP`，再经
 * `smin(·,·,SMIN_K)` 把最后这点缝熔掉，外面还要留得下两侧各一条 `WALL_HI` 的发光岩壁带，才看得出墙。
 * 末项 4 ＝ SDF 噪声(±1.75) + 像素余量。**占位·待作者统一调**（[[defer-number-tuning]]）。
 */
export const MERGE_MARGIN_PX = 2 * WARP_AMP + SMIN_K + 2 * WALL_HI + 4;

/**
 * **相邻两间房之间也要留得下一段脖子**（px）。比 MERGE_MARGIN_PX 小得多——只要够让 smin 之外
 * 还剩一截明显比房间细的通道即可（否则两间房叠成一坨·实测「三个同深节点糊成一团」即此）。
 * **占位·待作者统一调**。
 */
export const ADJ_MARGIN_PX = SMIN_K + 6;

/**
 * 分离修复的最大轮数。挪开一对可能把另一对挤近 ⇒ 必须迭代；每轮只把横向摊得更开，故实践上单调收敛。
 * 24 ＝ 实测（数百 seed×多档深度窗）全部在个位数轮内收敛之后的裕量。**轮数吃紧时门会红**
 * （门逐对复算间距·不吃本函数的返回值），不会静默放行。
 */
export const SEPARATE_MAX_PASSES = 400;

export interface RoomSeparationOpts {
  /** 撒点坐标（**就地修改 x**·y 一个字节都不碰）。 */
  pts: Array<{ x: number; y: number }>;
  /** 无向邻接（`resolveByConnecting` 可能就地加边；否则只读）。 */
  adj: Array<Set<number>>;
  /** 索引 → 最终 node id：房间外廓半径按 id 派生 ⇒ **必须在定名之后调用本函数**。 */
  idOf: (i: number) => string;
  /** 深度窗（判据用**落图那一刻的整数深度**·与渲染吃的 `node.depth` 逐字一致）。 */
  d0: number;
  d1: number;
  /**
   * 可选：遇到「非相邻却挨太近」的一对时先问调用方——返回 true 表示它自己处理掉了（例如**直接连边**：
   * 看着通那就让它真的通），本函数便不再挪点。菌势洞用它把同一瓶颈组内的近对连成网；
   * maze / layered 不传（那两种图的边有方向 / 结构语义，擅自加边会破它们自己的不变量）。
   */
  resolveByConnecting?: (a: number, b: number) => boolean;
  maxPasses?: number;
}

/**
 * 把「非相邻留墙 / 相邻留脖子」两条下限**构造性**地做实（只横挪 x）。返回是否在轮数内收敛
 * （调用方一般不用管——收没收敛由门逐对复算判定，本返回值只给诊断用）。
 * 纯几何、不耗 rng、迭代顺序显式 ⇒ 同 seed 同图（守 #98）。
 */
export function enforceRoomSeparation(o: RoomSeparationOpts): boolean {
  const { pts, adj, idOf, d0, d1, resolveByConnecting } = o;
  const n = pts.length;
  const footM = (i: number) => roomFootprintRadius(idOf(i)) / SONAR_PX_PER_M;
  const nonAdjM = MERGE_MARGIN_PX / SONAR_PX_PER_M;
  const adjM = ADJ_MARGIN_PX / SONAR_PX_PER_M;
  const depthOf = (i: number) => Math.round(Math.min(d1, Math.max(d0, pts[i].y)));
  const passes = o.maxPasses ?? SEPARATE_MAX_PASSES;

  for (let pass = 0; pass < passes; pass++) {
    let fixed = 0;
    for (let a = 0; a < n; a++) {
      for (let b = a + 1; b < n; b++) {
        const linked = adj[a].has(b);
        const need = footM(a) + footM(b) + (linked ? adjM : nonAdjM);
        const dy = depthOf(a) - depthOf(b);
        const dx = pts[a].x - pts[b].x;
        if (Math.hypot(dx, dy) >= need) continue;
        fixed++;
        if (!linked && resolveByConnecting?.(a, b)) continue;
        // 只走 x：要满足 √(Δx²+Δy²) ≥ need，所需的 |Δx| 就是 √(need²−Δy²)（Δy 已够大时上面已 continue）。
        const needX = Math.sqrt(Math.max(0, need * need - dy * dy));
        const add = needX - Math.abs(dx) + 0.05; // +0.05m 防浮点/取整擦线（门按 ≥ 判·擦线即红）
        const sign = dx >= 0 ? 1 : -1; // 显式 tie-break ⇒ 确定性
        pts[a].x += (sign * add) / 2;
        pts[b].x -= (sign * add) / 2;
      }
    }
    if (fixed === 0) return true;
  }
  return false;
}
