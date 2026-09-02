// scripts/playthrough-layoutstyle-render-only.ts —— 「渲染字段不许改图」回归门（两轴分家的焊点·2026-07-26）
//
// 背景（拆一处**碰巧成立的代理**）：`ZoneDef.layoutStyle` 的类型注释一直明写它是**纯渲染**、
// 「不改拓扑/深度/存档」，还顺带发出一句字面邀请——「想让某 zone 在调试器/声呐图里长成特定形状＝
// 在这里声明一条，别改渲染码」。但它同时是**生成输入**：
//   · `mapgen-maze.ts` 拿 `resolveLayoutStyle(zone)` 选撒点域（serpentine vs vertical）**和**节点预算
//     （`nodeCountMultiplier`：竖向 ×2 / 其余 ×3）；
//   · `mapgen-cave.ts` 拿它选深度模型（`flat`：横向锁带散布 vs 模型 B 剖面 + 按深度排名连边）。
// ⇒ 接受那句邀请、给一条竖向 maze zone 加一行 `layoutStyle:'serpentine'`（只是想让编辑器里好看点），
// 节点数会 ±50%、撒点域换形状、同 seedKey 不再同图、氧气预算与可探索时长全变。**而且静默**：
// `playthrough-mapshape` 断的是形状指标的量级（别退化成一条线），换个规模照样绿。
// 之所以一直没炸，只因现役声明非竖向 `layoutStyle` 的只有 `zone.serpentine_test`（QA 夹具·真吃 serpentine 域）
// 与 `zone.warren`（走自己的 mapgen、不经 maze）——**碰巧**，不是设计。
//
// 分家（2026-07-26）：生成轴搬进 `ZoneDef.scatterDomain` / `mapgen-shared.ts::resolveScatterDomain`，
// 生成器一次都不再读 `layoutStyle`。本门就是那条「会红的检查」（CLAUDE.md 元准则：约定能变成检查就别写散文）——
// 光靠注释说「这是纯渲染」，下一个 session 照样会把它接回生成侧。
//
// 四段断言：
//   A 渲染轴无害（主断言）：对**每个现役 zone × 每个 seed**，把 `layoutStyle` 依次换成它的**全部**取值，
//     生成的图必须与不声明时**逐字节相同**（比对整张 `DiveMap` 的 JSON·只豁免 `generatedAt`＝墙钟
//     与 `layoutStyle` 本身＝被测字段）。顺带断言 `map.layoutStyle` 确实跟着变——否则「无害」可以靠
//     「这字段整个是死的」蒙混过关。
//   B 持久多口洞同理：`generatePersistentCaveMap` 是**另一条**读过 layoutStyle 的路径（`flat`），单独扫。
//   C 反空转：生成轴必须**真的还在**——同一 zone 换 `scatterDomain` 三档，图必须两两不同。
//     少了这段，把撒点域整条拆掉（所有 zone 一律竖向）也能让 A/B 全绿。
//   D 覆盖：zone 数下限 + 「至少一条现役 zone 解析出 serpentine 域」——后者钉死
//     `zone.serpentine_test` 那行 `scatterDomain:'serpentine'`（分家时补的）：删掉它，蛇形域从此无人覆盖，
//     C 段的对照也就成了纸面练习。
//
// 与既有 mapgen 门的分工（别重复造）：
//   - playthrough-mapgen-scenarios  拓扑**合法** / playthrough-mapshape 形状**好玩** / playthrough-coords2d 坐标**诚实**
//   - 本门                          两根轴**没串**（渲染字段改不动图·生成字段还活着）
//
// 跑法： npx tsx scripts/playthrough-layoutstyle-render-only.ts
// 命名 `playthrough-*.ts` ⇒ scripts/regress.mjs 自动收编·零接线。

import { generateDiveMap, generatePersistentCaveMap, resolveScatterDomain } from '../src/engine/mapgen';
import { ZONES } from '../src/engine/zones';
import type { CaveGenParams, DiveMap, LayoutStyle, ScatterDomain, ZoneDef } from '../src/types';
import { makeLcg } from '../src/engine/rng';
import { makeHarness, type PtAssert } from './lib/pt';

const pt = makeHarness('渲染字段不许改图（layoutStyle ⟂ scatterDomain 两轴分家）');
const { L } = pt;
const assert: PtAssert = pt.assert;

// ============================================================
// 参数
// ============================================================

/** 每 zone × 每个 style 扫多少 seed。20＝够覆盖各生成器的随机分支（地标/rest/多事件房间），又不拖慢 regress。 */
const SEEDS = 20;
/** 持久多口洞路径的 seed 数（那条路径分支少·10 足够）。 */
const CAVE_SEEDS = 10;

/**
 * `LayoutStyle` 的**全部**取值——**手抄一份是故意的**：新增一档时本行不改就漏测，
 * 而下面 `satisfies readonly LayoutStyle[]` 只保证「写的都合法」、不保证「合法的都写了」。
 * 故 D 段另加一条计数断言把「少写一档」也变成红（见 EXPECTED_STYLE_COUNT）。
 */
const LAYOUT_STYLES = ['vertical', 'horizontal', 'serpentine', 'warren'] as const satisfies readonly LayoutStyle[];
/** 上一行手抄清单的长度门槛：`LayoutStyle` 加了一档而这里没跟 ⇒ D 段红（提示补一行）。 */
const EXPECTED_STYLE_COUNT = 4;

/** `ScatterDomain` 的全部取值（C 段对照用·同上：加档要跟着补，D 段计数守）。 */
const SCATTER_DOMAINS = ['vertical', 'horizontal', 'serpentine'] as const satisfies readonly ScatterDomain[];
const EXPECTED_DOMAIN_COUNT = 3;

/** 覆盖下限：防「zone 表被改空 / 过滤条件写错 ⇒ 一个 zone 都没扫却绿」这种假门（同 playthrough-mapshape）。 */
const MIN_ZONES_COVERED = 10;

// 与 scripts/playthrough-mapshape.ts / playthrough-coords2d.ts 等同款 LCG（确定性）。
// 与 engine/rng.ts::makeLcg 逐字节同序列（此前本文件手抄一份·2026-09-02 收口·quirk #22「全项目同一套 LCG 数」改由 import 结构保证）
const makeRng = makeLcg;

const zones = [...ZONES.values()];

/**
 * profileFlags：把每条 linearScripted zone 的「教学首潜已见过」flag 都塞进去 ⇒ 全部 zone 都走**真正的**
 * 生成器分支，而不是 `generateDiveMap` 顶上那个单节点教学早退（那条路径根本不碰布局字段·测了等于没测）。
 */
const FLAGS = new Set<string>(['flag.tutorial_complete']);
for (const z of zones) if (z.scriptedStartEventId) FLAGS.add(`event_seen:${z.scriptedStartEventId}`);

/**
 * 比对口径：整张 `DiveMap` 的 JSON，**只豁免两个键**——
 *   · `generatedAt`：`Date.now()` 墙钟，不是生成结果的一部分；
 *   · `layoutStyle`：被测字段本身（它当然要跟着变·另有专门断言盯它真的变了）。
 * 其余一律参与（nodes 的每个 id / layer / depth / x / zoneTag / kind / eventId / features / connectsTo /
 * preview / gate / portalKind + startNodeId + orientation + zoneId）⇒ 拓扑、深度、节点数、rng 流一起被焊住。
 */
function fingerprint(map: DiveMap): string {
  const { generatedAt: _t, layoutStyle: _s, ...rest } = map as DiveMap & { generatedAt: number };
  void _t;
  void _s;
  return JSON.stringify(rest);
}

/** 第一处不同的位置（断言消息用·别让人对着两坨 JSON 干瞪眼）。 */
function firstDiff(a: string, b: string): string {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    if (a[i] !== b[i]) {
      const from = Math.max(0, i - 60);
      return `首个差异在第 ${i} 字符附近：\n  基线 …${a.slice(from, i + 60)}\n  变体 …${b.slice(from, i + 60)}`;
    }
  }
  return `前 ${n} 字符相同、长度不同（基线 ${a.length} / 变体 ${b.length}）——多半是**节点数变了**（nodeCountMultiplier 又被接回渲染轴？）`;
}

L(`覆盖 ${zones.length} 个现役 zone × ${SEEDS} seed × ${LAYOUT_STYLES.length} 种 layoutStyle`);
L('');

// ============================================================
// D-1. 覆盖/清单守门（先跑：清单漏档时后面几段的绿都不算数）
// ============================================================

assert(
  zones.length >= MIN_ZONES_COVERED,
  `覆盖 zone 数 ${zones.length} < ${MIN_ZONES_COVERED}——本门可能因 zone 表变动而空扫（假绿）。`,
);
assert(
  LAYOUT_STYLES.length === EXPECTED_STYLE_COUNT,
  'LAYOUT_STYLES 清单 ' +
    LAYOUT_STYLES.length +
    ' 档 ≠ ' +
    EXPECTED_STYLE_COUNT +
    '——types/dive.ts::LayoutStyle 加/删了一档？把清单与 EXPECTED_STYLE_COUNT 一起改，别只改一处（漏改＝那一档没人测）。',
);
assert(
  SCATTER_DOMAINS.length === EXPECTED_DOMAIN_COUNT,
  'SCATTER_DOMAINS 清单 ' +
    SCATTER_DOMAINS.length +
    ' 档 ≠ ' +
    EXPECTED_DOMAIN_COUNT +
    '——types/dive.ts::ScatterDomain 变了就把清单与 EXPECTED_DOMAIN_COUNT 一起改。',
);

// ============================================================
// A. 渲染轴无害：换 layoutStyle ⇒ 图逐字节不变（generateDiveMap 全路径）
// ============================================================

let comparedA = 0;
for (const zone of zones) {
  for (let seed = 1; seed <= SEEDS; seed++) {
    const base = generateDiveMap({ zone, profileFlags: FLAGS, deaths: [], rng: makeRng(seed) });
    const baseFp = fingerprint(base);
    for (const style of LAYOUT_STYLES) {
      const view: ZoneDef = { ...zone, layoutStyle: style };
      const variant = generateDiveMap({ zone: view, profileFlags: FLAGS, deaths: [], rng: makeRng(seed) });
      assert(
        fingerprint(variant) === baseFp,
        `A: ${zone.id} seed=${seed}：声明 layoutStyle='${style}' 改变了**图本身**——` +
          `layoutStyle 是纯渲染轴，绝不该进生成（生成轴＝ZoneDef.scatterDomain / resolveScatterDomain）。\n` +
          `多半是某个生成器又调了 resolveLayoutStyle：查 mapgen-maze.ts（域 + nodeCountMultiplier）与 ` +
          `mapgen-cave.ts（flat）。\n${firstDiff(baseFp, fingerprint(variant))}`,
      );
      // 反向：字段不是死的——渲染自描述必须跟着变（否则「无害」可以靠「整条链断了」蒙过去）。
      assert(
        variant.layoutStyle === style,
        `A: ${zone.id} seed=${seed}：声明 layoutStyle='${style}' 后 map.layoutStyle=${String(variant.layoutStyle)}——` +
          `渲染自描述没跟着盖章（mapgen.ts 的 resolveLayoutStyle 盖章链断了？）。本门的「无害」只有在字段真的活着时才有意义。`,
      );
      comparedA++;
    }
  }
}
L(`A 渲染轴无害（generateDiveMap）：${comparedA} 组比对全部逐字节相同 ✓`);

// ============================================================
// B. 持久多口洞路径同理（generatePersistentCaveMap 曾用 layoutStyle 选深度模型 flat）
// ============================================================

const caveZones = zones.filter((z) => (z.mapShape ?? 'layered') === 'maze');
assert(caveZones.length > 0, 'B: 没有 mapShape=maze 的 zone 可喂持久洞路径——本段空扫（假绿）。');

/** 持久洞参数（只为把生成器跑起来·各字段取现役 caves.json 的量级·不是内容真相）。 */
function caveParams(zone: ZoneDef): CaveGenParams {
  return {
    caveId: `cave.${zone.id}`,
    zoneId: zone.id,
    depthRange: zone.depthRange,
    sizeScale: 6,
    entrancePortals: 2,
    exitPortals: 1,
    depthCurveRange: zone.depthCurveRange,
  };
}

let comparedB = 0;
for (const zone of caveZones) {
  for (let seed = 1; seed <= CAVE_SEEDS; seed++) {
    const base = generatePersistentCaveMap({ zone, profileFlags: FLAGS, deaths: [], rng: makeRng(seed) }, caveParams(zone));
    const baseFp = fingerprint(base);
    for (const style of LAYOUT_STYLES) {
      const view: ZoneDef = { ...zone, layoutStyle: style };
      const variant = generatePersistentCaveMap(
        { zone: view, profileFlags: FLAGS, deaths: [], rng: makeRng(seed) },
        caveParams(zone),
      );
      assert(
        fingerprint(variant) === baseFp,
        `B: ${zone.id} seed=${seed}：持久多口洞在 layoutStyle='${style}' 下生成了不同的图——` +
          `查 mapgen-cave.ts 的 flat（该读 resolveScatterDomain）。\n${firstDiff(baseFp, fingerprint(variant))}`,
      );
      comparedB++;
    }
  }
}
L(`B 渲染轴无害（generatePersistentCaveMap·${caveZones.length} 个 maze zone）：${comparedB} 组比对全部逐字节相同 ✓`);

// ============================================================
// C. 反空转：生成轴还活着——换 scatterDomain 三档，图必须两两不同
// ============================================================

const probe = caveZones[0];
const byDomain = new Map<ScatterDomain, string>();
for (const domain of SCATTER_DOMAINS) {
  const view: ZoneDef = { ...probe, scatterDomain: domain };
  byDomain.set(domain, fingerprint(generateDiveMap({ zone: view, profileFlags: FLAGS, deaths: [], rng: makeRng(1) })));
}
for (let i = 0; i < SCATTER_DOMAINS.length; i++) {
  for (let j = i + 1; j < SCATTER_DOMAINS.length; j++) {
    const a = SCATTER_DOMAINS[i];
    const b = SCATTER_DOMAINS[j];
    assert(
      byDomain.get(a) !== byDomain.get(b),
      `C: ${probe.id}：scatterDomain '${a}' 与 '${b}' 生成了同一张图——生成轴断了（撒点域/节点预算没接上 zone），` +
        `此时 A/B 两段的「无害」是**空转**的绿。查 mapgen-maze.ts::resolveScatterDomain → buildScatterGraph({domain}) 这条链。`,
    );
  }
}
L(`C 反空转：${probe.id} 的三档 scatterDomain 两两产出不同的图 ✓`);

// ============================================================
// D-2. serpentine 域必须有现役 zone 覆盖（钉住 zone.serpentine_test 的 scatterDomain 那一行）
// ============================================================

const domainsInUse = new Set(zones.map((z) => resolveScatterDomain(z)));
assert(
  domainsInUse.has('serpentine'),
  `D: 没有任何现役 zone 解析出 serpentine 撒点域——多半是 zone.serpentine_test 的 "scatterDomain": "serpentine" 那行被删了。` +
    `分家前它是靠 layoutStyle 顺带带出来的（2026-07-26 起不再），删了就等于蛇形域从此无人覆盖、C 段只剩纸面对照。`,
);
assert(
  domainsInUse.has('horizontal'),
  'D: 没有任何现役 zone 解析出 horizontal 撒点域（zone.horizontal_test 的 orientation 被删了？）——横向锁带口径从此无人覆盖。',
);
L(`D 覆盖：现役 zone 用到的撒点域 = {${[...domainsInUse].sort().join(', ')}} ✓`);

pt.done();
