// 开阔水域「侧壁 / 峡谷」防埋点几何回归（开阔水域 SPEC §6·#330·src/engine/openWaterRender.ts 单一真相）。
//
// 背景：`buildOpenWaterGeometry` 从 zone 的 `openWaterWall` 配置 + **全部节点的 layout 位置**
// （`Object.values(layout.pos)`）确定性派生 `OwWall`（`computeWallEnvelope`）；`wallInnerX(wy, wall, side)`
// 给出某深度墙内面的世界 x（水/岩水平分界）。防埋点是**构造保证**（内面 clamp 到「节点 x 外包络 ± margin」
// 之外·§6.5），但那份保证活在 openWaterRender.ts 里——本文件把它钉成一道会在 regress 里跑真 mapgen 图
// 验证的回归，不是读源码相信它，是每次撒点都重新验一遍（同 playthrough-seabed.ts 的 #7「真 mapgen 形状门」
// 精神：不在门里重写几何，只喂真图、验真产出）。
//
// 覆盖：
//   1. 4 个侧壁 look-dev 夹具（canyon=双壁有底 / cliff=左壁+右敞 midwater / shelf=右壁+左收 taper /
//      slot=双壁无底 floorless）× 40 seed 真 generateDiveMap ⇒ geom.wall 恒非 null（zone 都声明了墙）。
//   2. 防埋点：wall.side 覆盖的每一侧，全部节点的 layout 位置都必须严格落在墙内面的水侧
//      （'left'/'both' ⇒ x > wallInnerX(y,'left')；'right'/'both' ⇒ x < wallInnerX(y,'right')）。
//   3. 双壁不夹死：side==='both' 时每个节点深度上 wallInnerX(y,'right') > wallInnerX(y,'left')
//      （正水道宽度——墙不能互相穿过把地图整个封死）。
//   4. 覆盖下限（#327「过滤写反 ⇒ 扫描范围塌成空集但仍全绿」的教训镜像）：断言实际检查过的节点数
//      远超一个荒谬的低地板，且确实扫过全部 4 个 zone——防止某处 zoneId/side 分支写错、
//      悄悄把 sweep 缩成空集却仍然"全绿"。
//   5. 负控（证明谓词有牙）：手搓 OwWall + 故意放在内面之后（岩体里）的节点，断言判定谓词真的会抓到它；
//      顺手核对水侧正常节点不被误判——两头都测，防谓词退化成永真式或永假式而让 2/3 的断言形同虚设。
//   6.（#330 对抗复审加固·NIT）形状锁——taper live：双壁夹具 zone.openwater_canyon_test 若干 seed 下，
//      浅处（小 wy）水道宽度必须明显大于深处（大 wy·deepestY）水道宽度（wide-top V/U）。锁住刚修的
//      「taper 失效退化成竖直平板」回归——那样浅深处宽度会近似相等，容差 K（远高于 2×波纹幅）直接抓现行。
//   7.（#330 对抗复审加固·NIT3）floorless bake——双壁无底裂隙夹具 zone.openwater_slot_test：
//      geom.floored===false 且 geom.wall!==null（floorless 短路不该连墙一起吞掉）；真烤一张图，
//      断言确有非水像素（墙渲染出来了）且水道正中心仍是纯水（没有被过度填充吞掉）。
//   8.（#333）临渊侧陆架坡折——cliff 夹具（side='left'·右敞 midwater）：openSideDrop 陆架上=0、过坡折严格
//      单调递增（下沉）；真 SDF 海床顶面翻转 x 随深度外移＝下沉斜坡非竖直「截断」岩面。
//   9.（#335）收口缓坡——shelf 夹具（side='right'·左收 taper）：openSideDrop 陆架上=0、过坡折严格单调递减
//      （上收·midwater 的镜像·同一 openSideMag 形状差符号）；真 SDF 海床顶面翻转 x 随深度移＝上收升坡非竖直封边墙。
//
// 跑法： npx tsx scripts/playthrough-openwater-wall.ts

import { generateDiveMap } from '../src/engine/mapgen';
import { getZone } from '../src/engine/zones';
import { deriveMapLayout } from '../src/engine/mapLayout';
import {
  buildOpenWaterGeometry,
  wallInnerX,
  bakeOpenWaterRGBA,
  openSideDrop,
  owFloorY,
  openWaterSdf,
  type OwWall,
  type OwRect,
  type OwStructures,
} from '../src/engine/openWaterRender';
import { OW_WALL_MARGIN, OW_OPENSIDE_SLOPE } from '../src/engine/sonarGeometry';
import { makeLcg } from '../src/engine/rng';
import { makeHarness, type PtAssert } from './lib/pt';

const pt = makeHarness('开阔水域侧壁防埋点回归（buildOpenWaterGeometry.wall / wallInnerX·SPEC §6·#330）');
const { L } = pt;
const assert: PtAssert = pt.assert;

// 与 engine/rng.ts::makeLcg 逐字节同序列（此前本文件手抄一份·2026-09-02 收口·quirk #22「全项目同一套 LCG 数」改由 import 结构保证）
const makeRng = makeLcg;

const WALL_ZONES = [
  'zone.openwater_canyon_test', // side both·有底（rock）
  'zone.openwater_cliff_test', // side left·otherSide midwater·右敞无底
  'zone.openwater_shelf_test', // side right·otherSide taper·左收缓坡
  'zone.openwater_slot_test', // side both·midwater floorless（关键 bake 路径）
];
const SEEDS = 40;
const EPS = 1e-6; // 严格不等式的容差余量（浮点噪声·不是放宽判据）
const COVERAGE_FLOOR = 200; // 荒谬地低的下限——真实覆盖应比这高一个数量级以上

/**
 * 防埋点谓词：给定一个节点的 layout 位置与墙配置，判它有没有被墙埋住。
 * 有问题 ⇒ 返回描述字符串；没问题 ⇒ null。只检查 wall.side 覆盖到的那一侧/两侧
 * （单侧墙不检查缺席那侧——缺席侧 wallInnerX 已是 ±∞ 哨兵，检查了也恒过，白测）。
 * 抽成独立函数是为了同一份逻辑既喂真 sweep、也喂下面的负控——负控测的是**这个函数本身**有没有牙。
 */
function buriedProblem(pos: { x: number; y: number }, wall: OwWall): string | null {
  if (wall.side === 'left' || wall.side === 'both') {
    const inner = wallInnerX(pos.y, wall, 'left');
    if (!(pos.x > inner + EPS)) {
      return `x=${pos.x.toFixed(2)} 未严格大于左墙内面=${inner.toFixed(2)}（y=${pos.y.toFixed(2)}·被埋进左墙）`;
    }
  }
  if (wall.side === 'right' || wall.side === 'both') {
    const inner = wallInnerX(pos.y, wall, 'right');
    if (!(pos.x < inner - EPS)) {
      return `x=${pos.x.toFixed(2)} 未严格小于右墙内面=${inner.toFixed(2)}（y=${pos.y.toFixed(2)}·被埋进右墙）`;
    }
  }
  return null;
}

const brief = (a: string[]): string => a.slice(0, 5).join(' | ') + (a.length > 5 ? ` …（共 ${a.length} 处）` : '');

// ============================================================
// 负控（先做·证明 buriedProblem 有牙）：手搓合法形状的 OwWall（不经 computeWallEnvelope，直接摸字段），
// 用 wallInnerX 的**真实**返回值反推一个「刚好在内面之后」的坏位置——不需要知道 OW_WALL_MARGIN/TAPER/
// RIPPLE 的具体旋钮数值就能保证坏例真的坏（自洽：inner 本身就是从真实函数现算的）。
// 同时核对水侧「明显安全」的位置不被误判——两个方向都测，防谓词退化成永真式（水侧也报警）或
// 永假式（埋点也放行），那样上面①②的断言就会变成形同虚设的空跑。
// ============================================================
{
  const wLeft: OwWall = { side: 'left', otherSide: 'taper', minNodeX: 100, maxNodeX: 100, deepestY: 50, phase: 0 };
  const innerL = wallInnerX(30, wLeft, 'left');
  assert(
    buriedProblem({ x: innerL - 5, y: 30 }, wLeft) !== null,
    `负控①：左墙内面=${innerL.toFixed(2)} 之后 5 单位的节点必须被 buriedProblem 判定为「被埋」，实际未被判定——谓词失去防埋点意义`,
  );
  assert(
    buriedProblem({ x: innerL + 5, y: 30 }, wLeft) === null,
    '负控①b：左墙水侧（内面之外）的正常节点不该被误判为「被埋」',
  );

  const wRight: OwWall = { side: 'right', otherSide: 'taper', minNodeX: 100, maxNodeX: 100, deepestY: 50, phase: 0 };
  const innerR = wallInnerX(30, wRight, 'right');
  assert(
    buriedProblem({ x: innerR + 5, y: 30 }, wRight) !== null,
    `负控②：右墙内面=${innerR.toFixed(2)} 之后 5 单位的节点必须被 buriedProblem 判定为「被埋」`,
  );
  assert(
    buriedProblem({ x: innerR - 5, y: 30 }, wRight) === null,
    '负控②b：右墙水侧的正常节点不该被误判为「被埋」',
  );

  const wBoth: OwWall = { side: 'both', otherSide: 'taper', minNodeX: 100, maxNodeX: 200, deepestY: 50, phase: 0 };
  const bInnerL = wallInnerX(30, wBoth, 'left');
  const bInnerR = wallInnerX(30, wBoth, 'right');
  assert(buriedProblem({ x: bInnerL - 5, y: 30 }, wBoth) !== null, '负控③：双壁图左墙埋点必须被判定为「被埋」');
  assert(buriedProblem({ x: bInnerR + 5, y: 30 }, wBoth) !== null, '负控③b：双壁图右墙埋点必须被判定为「被埋」');
  assert(
    buriedProblem({ x: (bInnerL + bInnerR) / 2, y: 30 }, wBoth) === null,
    '负控③c：双壁图正中间的水侧节点不该被误判为「被埋」',
  );
  L('  负控：手搓的左/右/双壁埋点均被 buriedProblem 正确判定为「被埋」·水侧正常点均不误判——谓词有牙 ✓');
}

// ============================================================
// 真 sweep：4 个侧壁夹具 × 40 seed 真 generateDiveMap ⇒ geom.wall 非空 + 防埋点 + 双壁不夹死。
// ============================================================
const FLAGS = new Set(['flag.tutorial_complete']);
const buriedFails: string[] = [];
const pinchFails: string[] = [];
const visitedZones = new Set<string>();
let mapsSwept = 0;
let totalNodesChecked = 0;

for (const zoneId of WALL_ZONES) {
  const zone = getZone(zoneId);
  assert(zone, `zone ${zoneId} 应存在（侧壁 look-dev 夹具·见 src/data/zones.json）`);
  visitedZones.add(zoneId);

  for (let seed = 1; seed <= SEEDS; seed++) {
    const map = generateDiveMap({ zone, profileFlags: FLAGS, deaths: [], rng: makeRng(seed) });
    const layout = deriveMapLayout(map);
    const geom = buildOpenWaterGeometry(layout, zone, map);
    mapsSwept++;
    const tag = `${zoneId} seed=${seed}`;

    const wall = geom.wall;
    assert(wall !== null, `${tag}: geom.wall 不应为 null（该 zone 声明了 openWaterWall）——否则下面全部断言空跑`);

    for (const pos of Object.values(layout.pos)) {
      totalNodesChecked++;

      const problem = buriedProblem(pos, wall);
      if (problem) buriedFails.push(`${tag}: ${problem}`);

      if (wall.side === 'both') {
        const l = wallInnerX(pos.y, wall, 'left');
        const r = wallInnerX(pos.y, wall, 'right');
        if (!(r > l + EPS)) {
          pinchFails.push(`${tag}: 通道被夹死 y=${pos.y.toFixed(2)} 左内面=${l.toFixed(2)} 右内面=${r.toFixed(2)}`);
        }
      }
    }
  }
}

assert(
  buriedFails.length === 0,
  `②: ${buriedFails.length} 个节点被侧壁埋住（应 0）——墙内面必须恒在水侧之外：${brief(buriedFails)}`,
);
assert(
  pinchFails.length === 0,
  `③: ${pinchFails.length} 处双壁通道被夹死（应 0·side='both' 时右内面必须恒大于左内面）：${brief(pinchFails)}`,
);

// 覆盖下限（#327 镜像）：真扫过东西，不是筛子写反导致的空跑「全绿」。
assert(
  totalNodesChecked > COVERAGE_FLOOR,
  `④: 实际检查节点数 ${totalNodesChecked} 应 > ${COVERAGE_FLOOR}（过低说明 sweep 范围可能被写错的过滤条件塌成了空集）`,
);
assert(
  WALL_ZONES.every((z) => visitedZones.has(z)),
  `④b: 应扫过全部 ${WALL_ZONES.length} 个侧壁夹具 zone，实际扫过 ${visitedZones.size} 个`,
);

L(
  `  真 mapgen ${mapsSwept} 图（${WALL_ZONES.length} zone × ${SEEDS} seed）：0 埋点 · 0 处夹死通道 · ` +
    `共检查 ${totalNodesChecked} 个节点位置（> ${COVERAGE_FLOOR} 覆盖下限）✓`,
);

// ============================================================
// ⑤（#330 对抗复审加固）形状锁：taper live（wide-top V/U）——钉住刚修的埋根 bug。
// 墙必须上宽下窄；如果 taper 退化成两片竖直平板，浅处/深处量出来的通道宽度会近似相等，
// 容差 K（远高于波纹噪声）会直接抓到这种回归。只测双壁夹具（single-wall 没有「两侧都收」的对称宽度概念）。
// ============================================================
const TAPER_ZONE = 'zone.openwater_canyon_test'; // 双壁有底夹具（WALL_ZONES[0]·taper 形状门专用）
const TAPER_SEED_COUNT = 8; // 只需几个种子验证不变量——几何是确定性纯函数，不必复用全部 40 个
const TAPER_K = 20; // 远高于 2×OW_WALL_RIPPLE_AMP(4)=8 的安全边际：taper 没死的话，差值应以数十计
const taperZone = getZone(TAPER_ZONE);
assert(taperZone, `zone ${TAPER_ZONE} 应存在（taper 形状门用·双壁有底夹具）`);

const channelWidthAt = (wy: number, wall: OwWall): number =>
  wallInnerX(wy, wall, 'right') - wallInnerX(wy, wall, 'left');

const taperFails: string[] = [];
let taperMinGap = Infinity;
for (let seed = 1; seed <= TAPER_SEED_COUNT; seed++) {
  const map = generateDiveMap({ zone: taperZone, profileFlags: FLAGS, deaths: [], rng: makeRng(seed) });
  const layout = deriveMapLayout(map);
  const geom = buildOpenWaterGeometry(layout, taperZone, map);
  const wall = geom.wall;
  assert(wall !== null, `${TAPER_ZONE} seed=${seed}: geom.wall 不应为 null——否则形状门空跑`);

  const ys = Object.values(layout.pos).map((p) => p.y);
  const deepY = wall.deepestY; // 全图最深节点深度（构造上＝ Math.max(...ys)）
  const shallowY = Math.min(...ys); // 全图最浅节点深度——比 deepY 浅足够多，放大 taper 的效果

  const wDeep = channelWidthAt(deepY, wall);
  const wShallow = channelWidthAt(shallowY, wall);
  const gap = wShallow - wDeep;
  if (gap < taperMinGap) taperMinGap = gap;
  if (!(wShallow > wDeep + TAPER_K)) {
    taperFails.push(
      `seed=${seed}: 浅处(y=${shallowY.toFixed(1)})通道宽=${wShallow.toFixed(2)} 未严格大于` +
        `深处(y=${deepY.toFixed(1)})通道宽=${wDeep.toFixed(2)}+${TAPER_K}（差=${gap.toFixed(2)}——疑似 taper 失效/退化成竖直平板）`,
    );
  }
}
assert(
  taperFails.length === 0,
  `⑤: taper 形状锁失败（${taperFails.length}/${TAPER_SEED_COUNT} seed）——wide-top V/U 必须恒成立：${brief(taperFails)}`,
);
L(
  `  taper live (wide-top V/U) — #330 review：${TAPER_ZONE} × ${TAPER_SEED_COUNT} seed 均验证 ` +
    `浅处通道宽 > 深处通道宽 + ${TAPER_K}（本轮最小差值 ${taperMinGap.toFixed(2)}）✓`,
);

// ============================================================
// ⑥（#330 对抗复审加固·NIT3）floorless bake：无底裂隙仍要渲染出墙、且两墙之间的水道要真的是水
// ——不能被 floorless 短路连墙一起吞掉（回归成全水），也不能被过度填充吞掉水道中心（回归成全岩）。
// ============================================================
const SLOT_ZONE = 'zone.openwater_slot_test'; // 双壁无底裂隙夹具（关键 bake 路径）
const slotZone = getZone(SLOT_ZONE);
assert(slotZone, `zone ${SLOT_ZONE} 应存在（floorless bake 门用·双壁无底裂隙夹具）`);

const slotSeed = 1; // 单一确定性 seed 足够——bake 分支正确性取决于 geom.floored/geom.wall 的分支选择，非随机性
const slotMap = generateDiveMap({ zone: slotZone, profileFlags: FLAGS, deaths: [], rng: makeRng(slotSeed) });
const slotLayout = deriveMapLayout(slotMap);
const slotGeom = buildOpenWaterGeometry(slotLayout, slotZone, slotMap);
assert(
  slotGeom.floored === false,
  `${SLOT_ZONE} seed=${slotSeed}: geom.floored 应为 false（整图 midwater·无贴底节点＝无底裂隙）——否则下面 bake 走错分支、门空跑`,
);
assert(
  slotGeom.wall !== null,
  `${SLOT_ZONE} seed=${slotSeed}: geom.wall 不应为 null（该 zone 声明了 openWaterWall.side='both'）——floorless 短路也必须保留墙`,
);

// 取景矩形：横向按节点 x 外包络 ± 3×OW_WALL_MARGIN 框住（留够余量同时看见墙内外两侧）；
// 纵向按节点深度范围再加一点边。分辨率取适中 64×64——够数出「有没有非水像素」，不必细到画质级。
const slotXs = Object.values(slotLayout.pos).map((p) => p.x);
const slotYs = Object.values(slotLayout.pos).map((p) => p.y);
const slotX0 = Math.min(...slotXs) - 3 * OW_WALL_MARGIN;
const slotX1 = Math.max(...slotXs) + 3 * OW_WALL_MARGIN;
const slotYPad = 40;
const slotY0 = Math.min(...slotYs) - slotYPad;
const slotY1 = Math.max(...slotYs) + slotYPad;
const slotRect: OwRect = { x: slotX0, y: slotY0, w: slotX1 - slotX0, h: slotY1 - slotY0 };
const SLOT_W = 64;
const SLOT_H = 64;
const slotRgba = bakeOpenWaterRGBA(slotGeom, slotRect, SLOT_W, SLOT_H);

let slotNonWaterPixels = 0;
for (let px = 0; px < SLOT_W * SLOT_H; px++) {
  if (slotRgba[px * 4 + 3] !== 235) slotNonWaterPixels++;
}
assert(
  slotNonWaterPixels > 0,
  `⑥a: floorless slot 烤图应有非水像素（墙/发光边渲染出来）——实际 0/${SLOT_W * SLOT_H}` +
    '（geom.wall 可能在 bake 的 floorless 分支里被漏判·墙凭空消失、整窗塌成纯水）',
);

const slotCx = Math.floor(SLOT_W / 2);
const slotCy = Math.floor(SLOT_H / 2);
const slotCenterAlpha = slotRgba[(slotCy * SLOT_W + slotCx) * 4 + 3];
assert(
  slotCenterAlpha === 235,
  `⑥b: floorless slot 中心像素应是纯水（alpha=235）——实际 alpha=${slotCenterAlpha}` +
    '（两壁之间的裂隙被过度填充成岩/发光边·中心不再开阔）',
);

L(
  `  floorless slot renders walls, open center — #330 review NIT3：${SLOT_W}×${SLOT_H} 烤图共 ` +
    `${slotNonWaterPixels}/${SLOT_W * SLOT_H} 个非水像素（墙已渲染）· 中心像素 alpha=${slotCenterAlpha}（纯水）✓`,
);

// ============================================================
// ⑦（#333）临渊侧陆架坡折：otherSide='midwater' 敞侧海床必须**下降**（取代旧 beyondOpenSide→OW_WATER 的
// 垂直「截断」岩面·作者反馈「被截断·不是边缘下降」）。两层锁：
//   ⑦a 函数级（openSideDrop）——陆架上(past≤0)恒 0；过坡折起点后严格单调递增；越肩部达到 SLOPE 预测的可观深度。
//   ⑦b 渲染级（真 openWaterSdf·空结构隔离出纯 floor+wall）——同一敞侧、越深处「岩→水」翻转 x 越靠外
//      ＝海床顶面是**斜坡**（对角线）非竖直岩面。竖切会让翻转 x 与深度无关（各深度同一 x）⇒ 直接抓现行。
// 用 cliff 夹具（side='left'·右敞 midwater·唯一 midwater 单侧墙夹具）。
// ============================================================
const CLIFF_ZONE = 'zone.openwater_cliff_test';
const cliffZone = getZone(CLIFF_ZONE);
assert(cliffZone, `zone ${CLIFF_ZONE} 应存在（临渊坡折门用·左壁右敞 midwater 夹具）`);

const cliffMap = generateDiveMap({ zone: cliffZone, profileFlags: FLAGS, deaths: [], rng: makeRng(1) });
const cliffLayout = deriveMapLayout(cliffMap);
const cliffGeom = buildOpenWaterGeometry(cliffLayout, cliffZone, cliffMap);
const cliffWall = cliffGeom.wall;
assert(cliffWall !== null, `${CLIFF_ZONE}: geom.wall 不应为 null（声明了 openWaterWall.side='left'）——否则坡折门空跑`);
assert(
  cliffGeom.floored === true,
  `${CLIFF_ZONE}: geom.floored 应为 true（左壁有底陆架·右侧才是临渊）——否则不是「一侧贴底一侧临渊」的坡折场景`,
);
assert(
  cliffWall!.side === 'left' && cliffWall!.otherSide === 'midwater',
  `${CLIFF_ZONE}: 夹具应 side='left'/otherSide='midwater'（右敞临渊）·实际 side='${cliffWall!.side}'/otherSide='${cliffWall!.otherSide}'`,
);

const breakX = cliffWall!.maxNodeX + OW_WALL_MARGIN; // 右敞坡折起点（= openSidePast 起点）

// ⑦a 函数级：openSideDrop 形状（陆架上 0 · 过坡折严格递增 · 达到 SLOPE 预测的可观深度）。
assert(
  openSideDrop(breakX - 10, cliffWall!) === 0,
  `⑦a: 陆架上（坡折起点之内）openSideDrop 必须恒 0·实际=${openSideDrop(breakX - 10, cliffWall!)}（不该提前下沉）`,
);
const DROP_SPAN = 120;
const DROP_STEPS = 24;
const dropSamples: number[] = [];
for (let i = 0; i <= DROP_STEPS; i++) dropSamples.push(openSideDrop(breakX + (DROP_SPAN * i) / DROP_STEPS, cliffWall!));
let dropMonoOk = true;
for (let i = 1; i < dropSamples.length; i++) if (!(dropSamples[i] > dropSamples[i - 1] + EPS)) dropMonoOk = false;
assert(
  dropMonoOk,
  `⑦a: 过坡折起点后 openSideDrop 必须严格单调递增（下降·非平台非竖切）·样本=${dropSamples.map((v) => v.toFixed(1)).join(',')}`,
);
const dropFar = openSideDrop(breakX + DROP_SPAN, cliffWall!);
const dropFloor = 0.4 * OW_OPENSIDE_SLOPE * DROP_SPAN; // 稳健下界（随 SLOPE 旋钮缩放·缓入最多吃掉 EASE/2 那点·证明真斜坡非 ε）
assert(
  dropFar >= dropFloor,
  `⑦a: 坡折 ${DROP_SPAN} 世界单位后下沉量=${dropFar.toFixed(1)} 应 ≥ ${dropFloor.toFixed(1)}（=0.4·SLOPE·span）`,
);

// ⑦b 渲染级：真 openWaterSdf（空结构隔离纯 floor+wall）岩→水翻转 x 随深度外移＝斜坡非竖切。
const NO_STRUCTS: OwStructures = { disks: [], caps: [] };
const shelfY = owFloorY(breakX, cliffGeom.floor); // 坡折起点处陆架顶面（drop=0）
const SCAN_STEP = 0.5;
const SCAN_X0 = breakX - 5; // 起点落在陆架上（两个深度都应是岩）
const SCAN_X1 = breakX + 300;
const rockRightBoundaryX = (wy: number): number => {
  let prev = openWaterSdf(SCAN_X0, wy, cliffGeom.floor, NO_STRUCTS, cliffWall);
  for (let x = SCAN_X0 + SCAN_STEP; x <= SCAN_X1; x += SCAN_STEP) {
    const d = openWaterSdf(x, wy, cliffGeom.floor, NO_STRUCTS, cliffWall);
    if (prev >= 0 && d < 0) return x; // 岩(顶面之下)→水(顶面之上) 翻转＝海床顶面在此深度的 x
    prev = d;
  }
  return NaN;
};
const wyShallow = shelfY + 6;
const wyDeep = shelfY + 46;
const bShallow = rockRightBoundaryX(wyShallow);
const bDeep = rockRightBoundaryX(wyDeep);
assert(
  Number.isFinite(bShallow) && Number.isFinite(bDeep),
  `⑦b: 两个深度都应扫到岩→水翻转（海床顶面）·实际 浅=${bShallow} 深=${bDeep}（NaN＝没找到·范围/深度选取有误）`,
);
assert(
  bDeep > bShallow + 3,
  `⑦b: 深处海床顶面 x=${bDeep.toFixed(1)} 应比浅处 x=${bShallow.toFixed(1)} 更靠外（+3）＝下沉斜坡（对角线）·` +
    `近似相等＝竖直「截断」岩面回归（#333 修的正是它）`,
);

L(
  `  临渊侧陆架坡折 — #333：${CLIFF_ZONE} 敞侧 openSideDrop 陆架上=0 / 过坡折严格递增（${DROP_SPAN}单位后下沉 ${dropFar.toFixed(1)}）· ` +
    `真 SDF 海床顶面 浅处x=${bShallow.toFixed(1)} < 深处x=${bDeep.toFixed(1)}（斜坡非竖切）✓`,
);

// ============================================================
// ⑧（#335）收口缓坡：otherSide='taper' 敞侧海床必须**上收**（floor 升出取景顶＝缓坡封边·SPEC §6.0.2）——
// 与 ⑦ 的 midwater 下沉镜像（同一条 openSideMag 形状·符号相反）。两层锁：
//   ⑧a 函数级（openSideDrop）——陆架上(past≤0)恒 0；过坡折起点后严格单调**递减**（负·上升）；越肩部达 SLOPE 预测的可观升量。
//   ⑧b 渲染级（真 openWaterSdf·空结构隔离纯 floor+wall）——同一敞侧、越深处「水→岩」翻转 x 越靠近坡折起点
//      ＝海床顶面是**升坡**（对角线）非竖直封边墙。竖直封边会让翻转 x 与深度无关（各深度同一 x）⇒ 直接抓现行。
// 用 shelf 夹具（side='right'·左敞 taper·唯一 taper 单侧墙夹具）。
// ============================================================
const SHELF_ZONE = 'zone.openwater_shelf_test';
const shelfZone = getZone(SHELF_ZONE);
assert(shelfZone, `zone ${SHELF_ZONE} 应存在（收口缓坡门用·右壁左收 taper 夹具）`);

const shelfMap = generateDiveMap({ zone: shelfZone, profileFlags: FLAGS, deaths: [], rng: makeRng(1) });
const shelfLayout = deriveMapLayout(shelfMap);
const shelfGeom = buildOpenWaterGeometry(shelfLayout, shelfZone, shelfMap);
const shelfWall = shelfGeom.wall;
assert(shelfWall !== null, `${SHELF_ZONE}: geom.wall 不应为 null（声明了 openWaterWall.side='right'）——否则收口门空跑`);
assert(
  shelfGeom.floored === true,
  `${SHELF_ZONE}: geom.floored 应为 true（右壁有底·左侧才是收口缓坡·属底面 contour）——否则不是「一侧贴底一侧收口」场景`,
);
assert(
  shelfWall!.side === 'right' && shelfWall!.otherSide === 'taper',
  `${SHELF_ZONE}: 夹具应 side='right'/otherSide='taper'（左收缓坡）·实际 side='${shelfWall!.side}'/otherSide='${shelfWall!.otherSide}'`,
);

const shelfBreakX = shelfWall!.minNodeX - OW_WALL_MARGIN; // 左敞坡折起点（= openSidePast 起点）

// ⑧a 函数级：openSideDrop 形状（陆架上 0 · 过坡折严格递减〔负·上升〕 · 达 SLOPE 预测的可观升量）。
assert(
  openSideDrop(shelfBreakX + 10, shelfWall!) === 0,
  `⑧a: 陆架上（坡折起点之内〔右侧〕）openSideDrop 必须恒 0·实际=${openSideDrop(shelfBreakX + 10, shelfWall!)}（不该提前上收）`,
);
const RISE_SPAN = 120;
const RISE_STEPS = 24;
const riseSamples: number[] = [];
for (let i = 0; i <= RISE_STEPS; i++) riseSamples.push(openSideDrop(shelfBreakX - (RISE_SPAN * i) / RISE_STEPS, shelfWall!));
let riseMonoOk = true;
for (let i = 1; i < riseSamples.length; i++) if (!(riseSamples[i] < riseSamples[i - 1] - EPS)) riseMonoOk = false;
assert(
  riseMonoOk,
  `⑧a: 过坡折起点后 openSideDrop 必须严格单调递减（上升·非平台非竖切）·样本=${riseSamples.map((v) => v.toFixed(1)).join(',')}`,
);
const riseFar = openSideDrop(shelfBreakX - RISE_SPAN, shelfWall!);
const riseCeil = -0.4 * OW_OPENSIDE_SLOPE * RISE_SPAN; // 稳健上界（负·随 SLOPE 缩放·缓入最多吃掉 EASE/2·证明真升坡非 ε）
assert(
  riseFar <= riseCeil,
  `⑧a: 收口 ${RISE_SPAN} 世界单位后上收量=${riseFar.toFixed(1)} 应 ≤ ${riseCeil.toFixed(1)}（=−0.4·SLOPE·span·负＝上升）`,
);

// ⑧b 渲染级：真 openWaterSdf（空结构隔离纯 floor+wall）水→岩翻转 x 随深度移＝升坡非竖直封边。
// 取 wy 在坡折起点陆架顶面**之上**（水中）：越深（wy 越大·越贴海床）floor 只需升一点就够到它 ⇒ 翻转更靠坡折起点；
// 越浅（wy 越小）floor 要升更多 ⇒ 翻转更远入敞侧。竖直封边则翻转 x 与深度无关。
const shelfTopY = owFloorY(shelfBreakX, shelfGeom.floor); // 坡折起点处陆架顶面（offset=0）
const RISE_SCAN_STEP = 0.5;
const RISE_SCAN_X0 = shelfBreakX + 5; // 起点落在陆架上（右侧·顶面之上＝水）
const RISE_SCAN_X1 = shelfBreakX - 300; // 扫向左（敞侧）
// 从陆架侧（大 x）向敞侧（小 x）扫，找「水（顶面之上）→岩（升起的顶面）」翻转＝该深度海床顶面 x。
const rockLeftBoundaryX = (wy: number): number => {
  let prev = openWaterSdf(RISE_SCAN_X0, wy, shelfGeom.floor, NO_STRUCTS, shelfWall);
  for (let x = RISE_SCAN_X0 - RISE_SCAN_STEP; x >= RISE_SCAN_X1; x -= RISE_SCAN_STEP) {
    const d = openWaterSdf(x, wy, shelfGeom.floor, NO_STRUCTS, shelfWall);
    if (prev < 0 && d >= 0) return x; // 水(顶面之上)→岩(升起的顶面) 翻转＝海床顶面在此深度的 x
    prev = d;
  }
  return NaN;
};
const wyRiseDeep = shelfTopY - 6; // 陆架顶面之上一点（贴顶面·水中）——floor 升 6 就够到 ⇒ 翻转近坡折起点
const wyRiseShallow = shelfTopY - 46; // 陆架顶面之上较高（水中）——floor 要升 46 才够到 ⇒ 翻转远入敞侧
const bRiseDeep = rockLeftBoundaryX(wyRiseDeep);
const bRiseShallow = rockLeftBoundaryX(wyRiseShallow);
assert(
  Number.isFinite(bRiseDeep) && Number.isFinite(bRiseShallow),
  `⑧b: 两个深度都应扫到水→岩翻转（升起的海床顶面）·实际 深=${bRiseDeep} 浅=${bRiseShallow}（NaN＝没找到·范围/深度选取有误）`,
);
assert(
  bRiseDeep > bRiseShallow + 3,
  `⑧b: 较深处海床顶面 x=${bRiseDeep.toFixed(1)} 应比较浅处 x=${bRiseShallow.toFixed(1)} 更靠近坡折起点（+3）＝上收升坡（对角线）·` +
    `近似相等＝竖直封边墙回归（收口缓坡失效·退回 no-op 或写成竖切）`,
);

L(
  `  收口缓坡 — #335：${SHELF_ZONE} 敞侧 openSideDrop 陆架上=0 / 过坡折严格递减（${RISE_SPAN}单位后上收 ${riseFar.toFixed(1)}）· ` +
    `真 SDF 海床顶面 深处x=${bRiseDeep.toFixed(1)} > 浅处x=${bRiseShallow.toFixed(1)}（升坡非竖直封边）✓`,
);

pt.done();
