// 声呐取景/洞穴几何常量 + 纯钳制 helper + **有机洞穴 SDF/路由本体** —— 自 ui/SonarScanPanel.tsx 抽出的纯几何层
// （历史上 hash01/roomScale01 已迁 engine/sonar.ts·这是那次「渲染兼职库出 ui」的下半截）。三次同类迁移：
//   ① 2026-07-19 头部常量/钳制 helper（本文件初版）；② 2026-07-26 roomRadius（mapgen 拦假熔要用·quirk #95）；
//   ③ 2026-09-02 洞穴 SDF/路由/烤像素整块（smin/caveWarp/caveSdf/edgeRoutePts/stalkerRoutePoint/buildCaveGeometry/
//      poiOffset/voidTrack/projectIntoWater/bakeCaveRGBA + CaveTun/CaveRoom/CaveRect）——函数体逐字不动·只换家；
//      同日 mapLayout / openWaterRender 整文件迁入 engine，洞穴与开阔水域的逐像素烤图脚手架收口成 bakeSdfRGBA。
//   SonarScanPanel 从此只剩 React 面板（取景态/迷雾合成/标记层）·几何一律从这里 import。
//
// 边界：纯常量 + 纯函数，零 React/DOM（engine ↛ ui·check-boundaries 规则一）。
// 消费方：ui/SonarScanPanel（取景/迷雾合成/标记层）、ui/dev/SonarMapView（全图烤洞·原 MapDevPanel）、
//        engine/openWaterRender（OW_* 旋钮 + shadeSonarSdf + bakeSdfRGBA）、scripts/smoke-chart-ui（直测）、
//        engine/mapgen-acephalum / mapgen-walls（按 roomFootprintRadius 拦「非相邻却假熔」·2026-07-26）。

import { roomScale01, hash01, distSeg, fbm } from './sonar';
import type { MapLayout } from './mapLayout';

/**
 * 纯钳制 helper（smoke Q4 直测）：把取景窗（view 宽）中心夹进内容 [0,extent]——内容比取景窗还小（装得下）→
 * 居中（extent/2），否则夹到视窗刚好不越出内容 ± margin。声呐图 zoom/pan 经 clampViewToBox 用它把相机夹进
 * 「扫过区域的包围盒」（作者拍板的取景机制·见 SonarScanPanel 组件内 boxLo/boxHi + clampCam）。
 */
export function clampViewCenter(center: number, view: number, extent: number, margin: number): number {
  if (view >= extent + 2 * margin) return extent / 2;
  const lo = view / 2 - margin;
  const hi = extent - view / 2 + margin;
  return Math.min(hi, Math.max(lo, center));
}

/**
 * 把取景中心夹进任意世界盒 [lo, hi]（作者拍板的声呐取景机制）：盒比视窗大 → 夹到视窗不越出盒；盒比视窗小 → 居盒中。
 * 声呐图用它把相机锁在「点亮+暗区域的包围盒」里——无论怎么拖，相机都不离开扫过的那片、不会拖进无边黑雾。
 */
export function clampViewToBox(center: number, view: number, lo: number, hi: number): number {
  return lo + clampViewCenter(center - lo, view, Math.max(0, hi - lo), 0);
}

/** 声呐取景的布局比例：压短纵向（pxPerMeter 小·节点更近·§2）+ 同深横向铺开（colW·byLayer 见 mapLayout）。 */
export const SONAR_PX_PER_M = 13;
export const SONAR_COL_W = 32;

/**
 * 有机洞穴几何旋钮（世界单位·声呐渲染重做 §2「真实侧剖洞穴」作者验收 v3）。
 * 隧道＝按边路由的弯折胶囊链（宽度 CH_BASE..CH_BASE+CH_VAR）；房间＝主 blob + 散瓣（半径 ROOM_BASE..+ROOM_VAR）。
 * 域扭曲（domain warp）把直胶囊弯成蜿蜒水道 + 不规则岩壁；smin 平滑并集把相邻房间熔成一间大洞（多 POI 同室）。
 * 全部确定性纯函数（按 node/edge id 派生·同地点同洞·守洞穴一致性 quirk #100）；不入存档·不 bump SAVE_VERSION。
 * 这些是作者验收/调参旋钮（绿≠画对·quirk #91/#93·线上 ?dev 肉眼）。SDF/路由本体在本文件下半截
 * （caveSdf / buildCaveGeometry 等·2026-09-02 自 ui/SonarScanPanel 迁入）。
 */
export const CH_BASE = 3; // 隧道基础半宽（窄·蜿蜒）
export const CH_VAR = 3; // 隧道半宽随边浮动
export const ROOM_BASE = 12; // 房间基础半径
export const ROOM_VAR = 14; // 房间半径随节点浮动（大小不一的洞室）
export const WARP_AMP = 9; // 域扭曲幅度（越大越蜿蜒/越不规则）
export const WARP_FREQ = 0.022; // 域扭曲频率
export const SMIN_K = 3; // 平滑并集半径（越大越熔成一团·越小房间越分明）
export const CTRL_OFF = 48; // 隧道弯折的最大垂向偏移
export const WALL_LO = -2; // SDF < WALL_LO ＝水道内（蓝）·导出给 smoke 断言投影闸
export const WALL_HI = 2.6; // [WALL_LO, WALL_HI) ＝发光岩壁带（越大壁越厚）

/**
 * 散瓣 / 壁龛的外伸系数（× 主房间半径·**外廓包络的单一来源**）——2026-07-26 作者反馈
 * 「房间之间分隔太浅、有些节点不独立；没连边的两间看着也是通的」的根：房间不是一个圆，
 * 主 blob 之外还随 id 长 1–2 个散瓣和一条壁龛，旧值最远伸到 1.8×半径 ⇒ 相邻两间的外廓早就叠在一起，
 * 再经 smin 平滑并集熔成一间大洞——**图上看着通、图里没有边**，这是诚实性问题不是观感问题。
 *
 * 现在把外伸压进 `ROOM_FOOTPRINT_FACTOR`：散瓣中心 ≤ LOBE_DIST_MAX×R、瓣半径 ≤ LOBE_R_MAX×R，
 * 壁龛长 ≤ ALCOVE_LEN_MAX×R（细·半宽只有 CH_BASE×0.8）⇒ 整间房的外廓半径 ≤ ROOM_FOOTPRINT_FACTOR×R。
 * 消费方（渲染的 buildCaveGeometry、mapgen 侧的「非相邻别假熔」间距约束、CAVE_GEOM_MARGIN）**全从这里取**
 * ——三处各写一份必漂（渲染改大了、间距约束还按旧值放行 ⇒ 假熔悄悄回来）。占位待调（[[defer-number-tuning]]）。
 */
export const LOBE_DIST_MIN = 0.35;
export const LOBE_DIST_VAR = 0.35;
export const LOBE_R_MIN = 0.28;
export const LOBE_R_VAR = 0.22;
export const ALCOVE_LEN_MIN = 0.7;
export const ALCOVE_LEN_VAR = 0.6;
/** 一间房的外廓半径 / 主房间半径。＝max(散瓣外沿, 壁龛长)，跟着上面六个数自动走·别手抄。 */
export const ROOM_FOOTPRINT_FACTOR = Math.max(
  LOBE_DIST_MIN + LOBE_DIST_VAR + LOBE_R_MIN + LOBE_R_VAR,
  ALCOVE_LEN_MIN + ALCOVE_LEN_VAR,
);

// （旧「战争迷雾揭示圆」sonarRevealRadius/SONAR_REVEAL_R_BASE/_STEP 已随声呐无升级化删·2026-07-19：
//   一记 ping 揭示整张图·迷雾成全图三态开关〔黑/亮/灰·SonarScanPanel〕·无 punch 圆无半径。）

/**
 * 声呐 SDF→RGBA 三档上色（水/发光岩壁/透明岩）——单一来源。
 * 自 ui/SonarScanPanel::bakeCaveRGBA 抽出·洞穴与开阔水域共享同一段·防风格漂移。
 * 就地写入 out[i..i+3]（纯·无 DOM·无分配）。d=caveSdf/openWaterSdf 值·deepK∈[0,1] 越深越暗·tex=fbm 表面纹理。
 */
export function shadeSonarSdf(out: Uint8ClampedArray, i: number, d: number, deepK: number, tex: number): void {
  if (d < WALL_LO) {
    out[i] = 14 + 16 * tex;
    out[i + 1] = 120 - 50 * deepK + 40 * tex;
    out[i + 2] = 140 - 30 * deepK + 30 * tex;
    out[i + 3] = 235;
  } else if (d < WALL_HI) {
    out[i] = 110 + 40 * tex;
    out[i + 1] = 230;
    out[i + 2] = 215;
    out[i + 3] = 255;
  } else {
    out[i + 3] = 0;
  }
}

/** 世界取景矩形（烤像素用）：x/y＝左上角世界坐标，w/h＝世界尺寸。洞穴 CaveRect / 开阔水域 OwRect 都是它的别名。 */
export interface SonarRect { x: number; y: number; w: number; h: number; }

/**
 * 把任意「水/岩 SDF」烤成 RGBA 像素的**逐像素脚手架**（2026-09-02 自 bakeCaveRGBA / bakeOpenWaterRGBA 两份
 * 逐字相同的循环抽出·单一来源）：像素中心采样 wx/wy → sdf(wx, wy) → 表面纹理 fbm → deepK 按 rect 纵向
 * （上浅下深·与 y∝depth 一致）→ shadeSonarSdf 三档上色。两个调用方只差 `d = …` 那一行（洞穴 caveSdf /
 * 开阔水域 openWaterSdf + floorless 墙分支），各自以闭包传入。**运算顺序与循环次序与旧两份一字不差**
 * （像素逐字节等价·别在这里「顺手」改采样点或 deepK 口径——两张图会一起漂）。
 * 纯函数·不碰 DOM·返回可直接喂 `ImageData.data.set(...)` 的数组。
 */
export function bakeSdfRGBA(
  rect: SonarRect,
  outW: number,
  outH: number,
  sdf: (wx: number, wy: number) => number,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(outW * outH * 4);
  for (let gy = 0; gy < outH; gy++) {
    for (let gx = 0; gx < outW; gx++) {
      const wx = rect.x + ((gx + 0.5) / outW) * rect.w;
      const wy = rect.y + ((gy + 0.5) / outH) * rect.h;
      const d = sdf(wx, wy);
      const i = (gy * outW + gx) * 4;
      const tex = fbm(wx * 0.12, wy * 0.12); // 表面纹理（洞穴与开阔水域同频）
      const deepK = Math.min(1, Math.max(0, (wy - rect.y) / rect.h));
      shadeSonarSdf(out, i, d, deepK, tex);
    }
  }
  return out;
}

/**
 * 有机洞穴几何在「节点中心包围盒」之外可能鼓出的最大世界距离（四向同·房间散瓣/壁龛 ≤1.8×最大房间半径
 * + 域扭曲位移 + 发光岩壁带 + SDF 噪声/像素余量）。**单一来源**：任何把整张洞烤进「刚好等于节点包围盒」
 * 画布的全图渲染（MapDevPanel 全图概览）都要四周留这圈 margin，否则边缘洞壁被画布裁掉（游戏内是移动取景窗·不暴露）。
 * 跟随上面的几何旋钮自动调整·别手抄数字。
 */
export const CAVE_GEOM_MARGIN = Math.ceil(
  ROOM_FOOTPRINT_FACTOR * (ROOM_BASE + ROOM_VAR) + // 房间主 blob + 最远散瓣/壁龛（外廓包络单一来源）
    0.5 * WARP_AMP + // 域扭曲位移（±0.5×幅度）
    WALL_HI + // 发光岩壁带
    6, // SDF 噪声(±1.75) + 像素余量
);

/**
 * 房间半径（按 node id 派生·大小不一·**世界单位**）——渲染（buildCaveGeometry / poiOffset）与
 * mapgen 的「非相邻别假熔」间距约束**共用同一函数**。2026-07-26 自 ui/SonarScanPanel 迁来：
 * 它是纯几何、engine 侧的 mapgen 也要用（`engine ↛ ui`·quirk #95 ⇒ 只能住在 engine）。
 * 标度来自 sonar.ts::roomScale01（猎手 §5：游戏性「容得下多大」与画出来的房间大小**同一来源**——
 * 你看到的最小那挡房间＝大型猎手钻不进的窄缝）；ROOM_BASE/ROOM_VAR 只做像素标度、不碰那条语义。
 */
export function roomRadius(id: string): number {
  // 三卵室（蜂群 boss·SPEC §8）＝统一的大房间：三间同为主战场，别随 id hash 大小不一（否则中间那间可能偏小）。
  // 纯渲染放大·不碰 roomScale01。
  if (id.startsWith('w.chamber.')) return (ROOM_BASE + ROOM_VAR) * 1.7;
  return ROOM_BASE + ROOM_VAR * roomScale01(id);
}

/** 一间房**含散瓣/壁龛**的外廓半径（世界单位）。两间房的外廓一叠上，烤出来就是一间——mapgen 据此拦。 */
export function roomFootprintRadius(id: string): number {
  return roomRadius(id) * ROOM_FOOTPRINT_FACTOR;
}

// ============================================================
// 有机洞穴场（确定性纯函数·canvas 用·也便于单测）——2026-09-02 自 ui/SonarScanPanel 整块迁入·函数体逐字不动。
// 背景层·**不吃揭示**（三层解耦）：整张洞穴恒完整，「看不看得到」全归 SonarScanPanel 的迷雾合成层。
// ============================================================

// hash01/hash2/vnoise/fbm/distSeg 住 engine/sonar.ts（渲染同源单一来源·洞穴 + 开阔水域 openWaterRender 共用·顶部 import）——输出逐字相同。
/** 平滑最小值（多项式 smin）：把相邻形状熔成连续有机表面（相邻房间并成一间大洞·非硬交线）。 */
function smin(a: number, b: number, k: number): number {
  const h = Math.max(0, Math.min(1, 0.5 + (0.5 * (b - a)) / k));
  return a * h + b * (1 - h) - k * h * (1 - h);
}
/** 域扭曲向量（domain warp）：把直胶囊/圆房间弯成蜿蜒水道 + 不规则岩壁。确定性。 */
export function caveWarp(x: number, y: number): [number, number] {
  const wx = fbm(x * WARP_FREQ + 3.1, y * WARP_FREQ + 1.7) - 0.5;
  const wy = fbm(x * WARP_FREQ + 9.2, y * WARP_FREQ + 5.3) - 0.5;
  return [wx * WARP_AMP, wy * WARP_AMP];
}

/** 带半宽的隧道子段（弯折路由后的一节）。 */
export interface CaveTun { ax: number; ay: number; bx: number; by: number; r: number; }
/** 带半径的房间 blob（主 blob + 散瓣）。 */
export interface CaveRoom { x: number; y: number; r: number; }

/**
 * 有机洞穴剖面的「水/岩 SDF」：域扭曲后对隧道/房间取 smin 平滑并集 + 值噪声扰动。
 * < WALL_LO ＝水道内（蓝）；[WALL_LO,WALL_HI) ＝岩壁（发光交界）；≥ ＝岩石（暗）。确定性·纯函数（便于单测）。
 */
export function caveSdf(wx: number, wy: number, tuns: CaveTun[], rooms: CaveRoom[]): number {
  const [ox, oy] = caveWarp(wx, wy);
  const px = wx + ox;
  const py = wy + oy;
  let d = Infinity;
  let first = true;
  for (const t of tuns) {
    const dd = distSeg(px, py, t.ax, t.ay, t.bx, t.by) - t.r;
    d = first ? dd : smin(d, dd, SMIN_K);
    first = false;
  }
  for (const rm of rooms) {
    const dd = Math.hypot(px - rm.x, py - rm.y) - rm.r;
    d = first ? dd : smin(d, dd, SMIN_K);
    first = false;
  }
  return d + (fbm(px * 0.08, py * 0.08) - 0.5) * 3.5;
}

/**
 * 一条边的确定性弯折路由 + 半宽（**单一来源**·作者 06-11「红点出墙」修复的根）：
 * buildCaveGeometry 画隧道与猎手 blip 落点（stalkerRoutePoint）共用同一条折线——
 * 红点永远落在画出来的那条水道里，别再各写各的房心直线插值。
 * pts 顺序 = layout.edges 条目的 (a→b)：控制点偏移依赖建造方向，换向是另一条曲线，
 * 所以方向无关的读者必须经 edgeRoutePts 取向，不要自己重算。
 */
function routeForEdgeEntry(
  layout: MapLayout,
  e: { a: string; b: string },
): { pts: Array<{ x: number; y: number }>; r: number } | null {
  const pa = layout.pos[e.a];
  const pb = layout.pos[e.b];
  if (!pa || !pb) return null;
  const key = e.a < e.b ? `${e.a}|${e.b}` : `${e.b}|${e.a}`;
  const L = Math.hypot(pb.x - pa.x, pb.y - pa.y) || 1;
  const nx = -(pb.y - pa.y) / L;
  const ny = (pb.x - pa.x) / L;
  const nc = L < 50 ? 1 : 2;
  const pts: Array<{ x: number; y: number }> = [{ x: pa.x, y: pa.y }];
  for (let i = 1; i <= nc; i++) {
    const f = i / (nc + 1);
    const offv = (hash01(`${key}:${i}`) - 0.5) * Math.min(L * 0.5, CTRL_OFF);
    pts.push({ x: pa.x + (pb.x - pa.x) * f + nx * offv, y: pa.y + (pb.y - pa.y) * f + ny * offv });
  }
  pts.push({ x: pb.x, y: pb.y });
  return { pts, r: CH_BASE + CH_VAR * hash01('w' + key) };
}

/** 按 (from→to) 方向取该边路由（找 layout.edges 真实条目·必要时反转输出）。没这条边 → null。 */
export function edgeRoutePts(
  layout: MapLayout,
  from: string,
  to: string,
): Array<{ x: number; y: number }> | null {
  const e = layout.edges.find((x) => (x.a === from && x.b === to) || (x.a === to && x.b === from));
  if (!e) return null;
  const route = routeForEdgeEntry(layout, e);
  if (!route) return null;
  return e.a === from ? route.pts : [...route.pts].reverse();
}

/**
 * 猎手 blip 的路由落点（作者 06-11「红点出墙」修复）：沿渲染同源路由按弧长取 prog——红点永远落在画出来的
 * 那条水道里（隧道是弯折折线·房心直线插值会画进岩里）。三层解耦后背景几何恒完整、标记压在迷雾之上，
 * 旧「按 scanMemory 截进残段口」已删（位置本就诚实·黑区标记合法）。没这条边 → null（调用方回退直线·罕见）。
 */
export function stalkerRoutePoint(
  layout: MapLayout,
  from: string,
  to: string,
  prog: number,
): { x: number; y: number } | null {
  const pts = edgeRoutePts(layout, from, to);
  if (!pts || pts.length < 2) return null;
  const segL: number[] = [];
  let total = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const l = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
    segL.push(l);
    total += l;
  }
  if (total <= 0) return pts[0];
  let target = Math.max(0, Math.min(1, prog)) * total;
  for (let i = 0; i < segL.length; i++) {
    if (target <= segL[i] || i === segL.length - 1) {
      const t = segL[i] > 0 ? Math.min(1, target / segL[i]) : 0;
      return {
        x: pts[i].x + (pts[i + 1].x - pts[i].x) * t,
        y: pts[i].y + (pts[i + 1].y - pts[i].y) * t,
      };
    }
    target -= segL[i];
  }
  return pts[pts.length - 1];
}

/**
 * 由布局派生有机洞穴几何（确定性·按 node/edge id 派生·同地点同洞·守 #100）——**背景层·不吃揭示**（三层解耦）：
 *  - 每条边 → 弯折路由的隧道（1-2 控制点垂向偏移）+ 随边浮动半宽；
 *  - 每个节点 → 主房间 blob + 1-2 散瓣（不规则形状）+ 偶发死路壁龛（alcove）。
 * 整张洞穴恒完整——「看不看得到」全归迷雾层的全图三态（黑/亮/灰）；旧「按揭示画残段/敞口通道」已删。
 */
export function buildCaveGeometry(layout: MapLayout): { tuns: CaveTun[]; rooms: CaveRoom[] } {
  const tuns: CaveTun[] = [];
  const rooms: CaveRoom[] = [];
  for (const e of layout.edges) {
    const route = routeForEdgeEntry(layout, e);
    if (!route) continue;
    const { pts, r } = route;
    for (let i = 0; i + 1 < pts.length; i++) {
      tuns.push({ ax: pts[i].x, ay: pts[i].y, bx: pts[i + 1].x, by: pts[i + 1].y, r });
    }
  }
  for (const id of Object.keys(layout.pos)) {
    const p = layout.pos[id];
    if (!p) continue;
    const R = roomRadius(id);
    rooms.push({ x: p.x, y: p.y, r: R });
    // 散瓣/壁龛的外伸系数全取自上面的 LOBE_*/ALCOVE_*（ROOM_FOOTPRINT_FACTOR 的分量·单一来源·
    // mapgen 按同一组数算外廓拦假熔；这里写死就会两边漂、假熔悄悄回来）。
    const nLobes = (hash01('lobes' + id) < 0.65 ? 1 : 0) + (hash01('lb2' + id) < 0.35 ? 1 : 0);
    for (let i = 0; i < nLobes; i++) {
      const a = hash01(`la${i}` + id) * Math.PI * 2;
      const dist = (LOBE_DIST_MIN + LOBE_DIST_VAR * hash01(`ld${i}` + id)) * R;
      rooms.push({
        x: p.x + Math.cos(a) * dist,
        y: p.y + Math.sin(a) * dist,
        r: (LOBE_R_MIN + LOBE_R_VAR * hash01(`lr${i}` + id)) * R,
      });
    }
    if (hash01('alcove' + id) < 0.4) {
      const a = hash01('aa' + id) * Math.PI * 2;
      const len = (ALCOVE_LEN_MIN + ALCOVE_LEN_VAR * hash01('al' + id)) * R;
      tuns.push({ ax: p.x, ay: p.y, bx: p.x + Math.cos(a) * len, by: p.y + Math.sin(a) * len, r: CH_BASE * 0.8 });
    }
  }
  return { tuns, rooms };
}

/**
 * POI 在房间内的「偏心」落点（相对节点中心的世界偏移·作者：点不必正中·可贴边·且与节点语义相关）：
 *  - ascent_point / air_pocket → 偏房间顶部（出口/气往上）；
 *  - camp / rest → 偏房间底部（在底歇脚）；
 *  - 其余（event 等）→ 贴一面（hash 派生）洞壁。
 * 确定性·纯函数。
 */
export function poiOffset(id: string, kind: string | undefined): { dx: number; dy: number } {
  let ang: number;
  if (kind === 'ascent_point' || kind === 'air_pocket') ang = -Math.PI / 2 + (hash01('aj' + id) - 0.5) * 0.9;
  else if (kind === 'camp' || kind === 'rest') ang = Math.PI / 2 + (hash01('aj' + id) - 0.5) * 0.9;
  else ang = hash01('ang' + id) * Math.PI * 2;
  const mag = (0.42 + 0.4 * hash01('mag' + id)) * roomRadius(id);
  return { dx: Math.cos(ang) * mag, dy: Math.sin(ang) * mag };
}

/**
 * 把一个世界点搬到「域扭曲后的水道一侧」＝ p − warp(p)（一阶近似）：
 * 渲染的水道在屏幕点 P 处可见 ⟺ caveSdf(P)=baseSdf(P+warp(P))<0，故骨架点 S 对应的水道点 ≈ S − warp(S)。
 * 让 POI / 猎手标记跟随扭曲后的洞、不浮在岩里。
 */
export function voidTrack(wx: number, wy: number): { x: number; y: number } {
  const [ox, oy] = caveWarp(wx, wy);
  return { x: wx - ox, y: wy - oy };
}

/**
 * 标记点投影回最近的「水」里（06-11 三修·红点/接触出墙的**最后一道闸**）：
 * 不管上游怎么错位（路由近似 / voidTrack 一阶误差 / 极坐标接触不看墙），渲染前用**画面同一块 SDF**
 * 裁决——图就是 caveSdf 烤的，caveSdf 说在岩里就螺旋采样找最近水点（确定性·≤42px·找不到原样返回）。
 * 目标取 WALL_LO 再进 1.2＝点落在明显的水里、不贴发光壁。
 */
export function projectIntoWater(
  p: { x: number; y: number },
  cave: { tuns: CaveTun[]; rooms: CaveRoom[] },
): { x: number; y: number } {
  const TARGET = WALL_LO - 1.2;
  if (caveSdf(p.x, p.y, cave.tuns, cave.rooms) <= TARGET) return p;
  // 搜索半径放到 120（作者 06-13「远点出现在墙外」）：远处的琥珀威胁接触本就摆得离你较远（极坐标·far 更远），
  // 42px 够不到洞穴水体 → 留在岩里；放大搜索把它吸到洞穴边缘最近的水里（仍在威胁的大致方向上）。
  for (let r = 3; r <= 120; r += 3) {
    for (let k = 0; k < 14; k++) {
      const ang = (k / 14) * Math.PI * 2 + r * 0.37; // 每圈相位旋开，别全卡同一方向
      const qx = p.x + Math.cos(ang) * r;
      const qy = p.y + Math.sin(ang) * r;
      if (caveSdf(qx, qy, cave.tuns, cave.rooms) <= TARGET) return { x: qx, y: qy };
    }
  }
  return p; // 周围全是岩（不该发生·锚点房已渲染侧并入）——原样返回总比不画好
}

/** 世界取景矩形（烤洞穴像素用）——就是 SonarRect（名字留给既有调用方·与 openWaterRender::OwRect 同源）。 */
export type CaveRect = SonarRect;

/**
 * 把洞穴几何烤成 RGBA 像素（水道蓝绿·岩壁发光青·岩石透明，越深越暗）。
 * **单一来源**：声呐取景窗（SonarScanPanel，rect＝220×300 窗）与 dev 全图概览（SonarMapView·原 MapDevPanel，rect＝整图）
 * 共用同一像素外观，避免两处洞穴长得不一样（守洞穴一致性 #100·别 churn 成两套着色）。
 * 逐像素脚手架（采样点/纹理/deepK/上色）在 bakeSdfRGBA（与开阔水域共用）；本函数只提供 `d = caveSdf(...)`。
 * 整张「全亮的洞」（水/壁/岩）——迷雾全图三态（黑/亮/灰）由合成层整幅做（见 SonarScanPanel rAF 循环·FOG_DIM 注）。
 * 纯函数·不碰 DOM·返回可直接喂 `ImageData.data.set(...)` 的数组。
 */
export function bakeCaveRGBA(
  cave: { tuns: CaveTun[]; rooms: CaveRoom[] },
  rect: CaveRect,
  outW: number,
  outH: number,
): Uint8ClampedArray {
  return bakeSdfRGBA(rect, outW, outH, (wx, wy) => caveSdf(wx, wy, cave.tuns, cave.rooms));
}

// ─────────────────────────────────────────────────────────────────────────────
// 开阔水域几何旋钮（开阔水域 SPEC §2.4/§5·独立几何旋钮·作者 2026-07-13 定·quirk #252）。
//
// ⚠ 铁律：**绝不复用**上面洞穴那套 WARP_AMP/WARP_FREQ/SMIN_K/caveWarp——那些是 caveSdf 专用。
// 开阔水域自成一套 floor/结构旋钮 ⇒ 调开阔水域形状绝不牵动洞穴（唯一共享的是配色 shadeSonarSdf·§2.3）。
//
// 架构（openWaterSdf 在 engine/openWaterRender·镜像上面 caveSdf 的摆位）：
//   d = max( wy − floorY(wx),  结构 field union )   ——边缘型 floor（单值·不碎/不悬空）∪ 坐在海床上的离散结构。
//   喂进与洞穴同一段 shadeSonarSdf ⇒ 继承声呐观感（水/发光边/透明岩三档不变）。
// 数值＝SPEC §5 起步值（照 edge4 形态脚注）；**手感一律 defer 到进引擎对着真渲染器一次性调**（[[defer-number-tuning]]·§9）。

// floor contour（2026-07-13 改·edge5 反馈·2026-07-14 五轮定稿「扁平·波长不规则」）：低频形状＝节点锚点
// 插值（每节点贴海床面·终点节点不再飘空·见 openWaterRender::owFloorY／buildOpenWaterGeometry 的 anchors）；
// 高频细节＝单一正弦，但相位走「保证不折叠」的调制（rate=k(1+m·sin(t·s))恒正⇒相位积分严格单调）让局部
// 波长在 WAVELEN/(1±OW_RIPPLE_WARP_DEPTH) 间伸缩——量过 flips 不变（纯正弦基线）、波峰间距真的疏密不均。
// 踩过的坑见 SPEC §5.2/§5.3：折叠幂出尖峰／双正弦干涉出尖角／fbm 相位扭曲在这个定义域内太接近线性、
// 扭不出可见疏密。总幅上界 = OW_FLOOR_AMP 必须明显小于 OW_FLOOR_GAP，否则沙纹会在节点锚点处顶穿海床。
export const OW_FLOOR_AMP = 3; // 波幅（世界·2026-07-14 六轮再压——上一版 6 作者反馈仍然「太高」）
export const OW_FLOOR_WAVELEN = 95; // 基准波长（局部随 WARP_DEPTH/WARP_FREQ 在这个值附近伸缩）
export const OW_RIPPLE_WARP_DEPTH = 0.55; // 局部波长伸缩深度（<1·越大疏密差越大·恒正保证相位不折叠）
export const OW_RIPPLE_WARP_FREQ = 0.045; // 疏密调制的空间频率（多远切换一次疏/密）
export const OW_FLOOR_GAP = 30; // 海床基线在节点之下的世界偏移（落进节点揭示圆内·仍可见）
export const OW_FLOOR_NOISE = 0; // floor SDF 层噪声（SPEC §2.4「少加或不加」·默认 0 避免平边零星青点·留旋钮）
export const OW_CULL_MARGIN = 40; // bake 时按取景窗 x 窗口现算/剔除结构的余量（世界·结构按需现算·不再靠预建列表）

// 珊瑚（SPEC §5「低矮致密连片礁·软珊瑚扇＝短基+±55°宽扇细枝·枝端小绒球·宽≥高·别做树」·edge4 脚注）
export const OW_CORAL_SPACING = 21; // 珊瑚簇沿海床的列间距（密排略叠）
export const OW_CORAL_BASE_LEN = 4.5; // 扇短基长（3.5–5）
export const OW_CORAL_BASE_R = 2.1; // 扇短基半宽
export const OW_CORAL_FAN_LEN = 11; // 扇枝长
export const OW_CORAL_FAN_SPREAD = 0.96; // 扇张角半宽（rad·≈±55°）
export const OW_CORAL_BRANCH_R = 1.6; // 枝半宽（< WALL_HI=2.2 ⇒ 整根落发光带＝实心青线·SPEC §2.3「亮丛」）
export const OW_CORAL_TWIG_R = 1.3; // 分叉子枝半宽
export const OW_CORAL_TIP_R = 1.9; // 枝端绒球半径
export const OW_CORAL_BUMP_R = 3.6; // 圆钝小瘤半径（> WALL_HI ⇒ 暗芯+青边＝「暗块」）
export const OW_CORAL_DOME_R = 6.2; // 小圆顶半径（半沉入海床）

// 岩矿（SPEC §5「中等圆滑大礁石·几枚大圆盘并成圆钝丘·块间留缝·非嶙峋非尖刺」·edge4 脚注·
// 2026-07-13 去掉「一块带圆顶拱洞」变体——双腿+抛物顶的悬空倒 U 视觉上像漂浮的拱门·作者反馈去掉·
// 2026-07-14 七轮再压间距——作者反馈「平坦部分少点、多点岩石」，块间裸沙缝隙太宽了）
export const OW_ROCK_SPACING = 34; // 礁石沿海床的列间距（原 50·压密后块间仍留缝但明显更挤）
export const OW_ROCK_MOUND_R = 16; // 主圆盘半径
export const OW_ROCK_MOUND_H = 0.78; // 主盘中心高度系数（edge4·中心露出海床 ≈ R×此值）
export const OW_ROCK_SIDE_R = 10; // 侧盘半径（并成圆钝丘）
// 结构最大下探（供 owFloorBottom 算画布下沿·跟随上面旋钮自动调整·别手抄数字·同 CAVE_GEOM_MARGIN 手法）
export const OW_STRUCT_MAX_DROP = Math.ceil(
  Math.max(
    OW_ROCK_MOUND_R * (2 - OW_ROCK_MOUND_H), // 主盘沉入 (1−H)R 后·盘身仍下探到中心+R
    OW_ROCK_SIDE_R * (2 - OW_ROCK_MOUND_H),
    OW_CORAL_DOME_R * 1.4,
  ) + 6,
);

// ─── 侧壁 / 峡谷（#330·开阔水域 SPEC §6·独立旋钮·绝不借 floor/cave 的 WARP_*/SMIN_K）──────────────
// 墙内面＝深度的单值函数 wallInnerX(wy)（每深度一个内壁 x·墙后恒岩）·union 进 openWaterSdf 的 max。
// 起步值·手感一律 defer 作者对真渲染器一次性调（§9·[[defer-number-tuning]]）——别每 session 当 todo 催。
export const OW_WALL_MARGIN = 24; // 墙内面离该侧最外节点 x 的世界余量（防埋点·§6.5 构造保证的 margin）
export const OW_WALL_TAPER = 0.35; // V/U 张开系数：每上浮 1 世界单位·墙内面离图心退多少（0=竖直壁·>0=上宽下窄峡谷·底最窄贴防埋点 clamp·见 wallInnerX 头注 #330）
export const OW_WALL_RIPPLE_AMP = 4; // 墙内面微起伏幅（世界·圆钝非尖脊·被防埋点裁到不越过节点侧）
export const OW_WALL_RIPPLE_WAVELEN = 60; // 墙起伏基准波长（世界）
export const OW_WALL_RIPPLE_WARP_DEPTH = 0.5; // 墙起伏疏密调制深度（<1·瞬时速率恒正保证不折叠·同 §5.3 教训）
export const OW_WALL_RIPPLE_WARP_FREQ = 0.05; // 墙起伏疏密调制空间频率

// ─── 临渊侧陆架坡折（#333·开阔水域 SPEC §6.4「otherSide:'midwater' 敞口侧无底·陆架断崖式」）────────────
// 单侧墙 + otherSide='midwater' 的敞侧：旧实装是一刀布尔硬切（beyondOpenSide→OW_WATER·海床右缘竖切成
// 一堵垂直岩面·作者反馈「被截断·不是边缘下降」）。改成**陆架坡折**：过坡折起点（最外节点 x ± OW_WALL_MARGIN）
// 后海床线性下沉（缓入·无尖角）·越远越深 ⇒ 落出取景＝临渊无底（openWaterRender::openSideDrop）。
// 与 floor/wall/cave 各自独立旋钮（调坡折绝不动底/墙·延续 §2.4）。起步值·手感一律 defer §9（[[defer-number-tuning]]）。
export const OW_OPENSIDE_SLOPE = 1.2; // 坡折下沉率（世界 y 每世界 x·越大越陡·>0 才是下降·0 会退回竖切观感）
export const OW_OPENSIDE_EASE = 18; // 坡折肩部缓入距离（世界·斜率在此距离内 0→满·避免坡折起点长出尖角·同 §5.3「圆钝非尖脊」）
export const OW_OPENSIDE_REVEAL = 90; // 临渊坡折可见余量（世界）：dev 概览 owFloorBottom 下沿 + 潜水取景盒敞侧外扩（横向 REVEAL/SLOPE·纵向 REVEAL）共用·让「断崖往下掉」在游戏内也看得见
