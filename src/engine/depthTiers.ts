// 灯塔深度上限（潜点可达深度门）—— **纯叶子**派生层。
//
// 单一数据源：`src/data/depth_tiers.json`（形状见 `types/depthTiers.ts`）。一条 column 派生两样东西：
//   ① 一条 `LighthouseTrack`（id `lhtrack.depth.<short>`·`onlyLighthouse=宿主`·`effects:[]` 纯门控·
//      每级一条 `lighthouse.depth.<short>.lv<n>`）——`engine/lighthouses.ts` 加载时合并进 TRACKS/INDEX，
//      于是 `canBuildAt`(needsPrev 连建) / `buildAtLighthouse` / `getBuiltLevelInTrack` / 建造 UI **零改**。
//   ② 一个判定：潜点的**入口深度** → 所属档 → 与已建级比较 → lit / dim / hidden。
//
// 三条铁律（接旧「深度柱」quirk #131 的教训·翻面见 QUIRKS #281）：
//   1. 本文件是**纯叶子**：只 import 类型 + JSON。**不许** import `lighthouses.ts` / `chart.ts` / `bands`——
//      否则和 lighthouses.ts 的 TRACKS 合并成环。已建级数自己扫 `builtUpgrades`（同旧 columnBuiltLevel）。
//   2. 档位**派生、不手写**：POI 上没有「我需要几级」这种字段（旧柱的 `columnId`/`depthTier` 那套已随 #294 删，
//      别加回来）——入口深度是唯一输入，`depthTierForDepth` 是唯一判定点。加新灯塔只加一条 caps 配置。
//   3. 深度上限是**海图层的门**：潜内不按深度拦路（`dive-select`/`dive-move` 一行都不改）。深度在潜内只做
//      连续代价（氧耗 / 氮 / 上浮回合）——「能不能到」和「能待多久」两轴分离（作者 2026-07-25）。
//
// 溢出：档位只看入口深度，地图往下探多深**不设上限**（作者拍：靠氧/氮软限制）。故 `zone.depthRange[1]`
// 可以远深于本档 cap，这是设计不是漂。

import type {
  DepthTierColumn,
  DepthTiersFile,
  Lighthouse,
  LighthouseTrack,
  LighthouseUpgradeDef,
  PlayerProfile,
  PoiRevealState,
} from '@/types';
import depthTierData from '@/data/depth_tiers.json';

const FILE = depthTierData as unknown as DepthTiersFile;

/** 全部深度上限阶梯（按 JSON 顺序·一座灯塔最多一条）。 */
export const DEPTH_COLUMNS: readonly DepthTierColumn[] = FILE.lighthouses ?? [];

const BY_LIGHTHOUSE = new Map<string, DepthTierColumn>();
for (const c of DEPTH_COLUMNS) BY_LIGHTHOUSE.set(c.lighthouseId, c);

/** 派生 id 用的短名：`lighthouse.ch1_vent_outpost` → `ch1_vent_outpost`。 */
export function depthShortName(lighthouseId: string): string {
  return lighthouseId.replace(/^lighthouse\./, '');
}

/** 某灯塔的深度设施轨 id（无阶梯 / 单档灯塔也能算·是否存在看 depthTracks）。 */
export function depthTrackId(lighthouseId: string): string {
  return `lhtrack.depth.${depthShortName(lighthouseId)}`;
}

/** 某灯塔第 level 级深度设施的升级 id（level ≥ 1·对应 caps[level]）。 */
export function depthUpgradeId(lighthouseId: string, level: number): string {
  return `lighthouse.depth.${depthShortName(lighthouseId)}.lv${level}`;
}

/** 某灯塔的深度上限阶梯（未配置 → undefined＝该灯塔不参与深度门）。 */
export function depthCapsFor(lighthouseId: string): number[] | undefined {
  return BY_LIGHTHOUSE.get(lighthouseId)?.caps;
}

/** 某灯塔能开到的**最深** cap（未配置 → undefined）。 */
export function maxDepthCapFor(lighthouseId: string): number | undefined {
  const caps = depthCapsFor(lighthouseId);
  return caps && caps.length > 0 ? caps[caps.length - 1] : undefined;
}

// —— 派生升级轨 ——————————————————————————————————————————————
// 玩家可见名沿用既有设施术语「低频声呐」（#131 的 rename·探深→低频声呐）：它就是那台把更深的水
// 探出来、也把路开出来的东西。造价暂空（材料重做时补·作者 2026-07-25）。

function depthUpgradeDefs(col: DepthTierColumn): LighthouseUpgradeDef[] {
  const defs: LighthouseUpgradeDef[] = [];
  for (let level = 1; level < col.caps.length; level++) {
    defs.push({
      id: depthUpgradeId(col.lighthouseId, level),
      level,
      name: `低频声呐 Lv.${level}`,
      // 造价占位空（作者 2026-07-25：材料系统重做时统一补）——check-build-material-theming /
      // check-economy-reachability 对深度轨开了白名单，别拿占位金币糊。
      cost: { materials: [], gold: 0 },
      effects: [], // 纯门控：效果＝把本灯塔的潜点深度上限推到 caps[level]，由 depthCapFor 派生、不走 LighthouseEffect
      description: `再往下压一段——这座灯塔的低频声呐能引到 ${col.caps[level]} 米。`,
    });
  }
  return defs;
}

/** 派生的深度设施轨（只给有 ≥2 档的灯塔·单档灯塔不出轨）。 */
export function depthTracks(): LighthouseTrack[] {
  const tracks: LighthouseTrack[] = [];
  for (const col of DEPTH_COLUMNS) {
    const upgrades = depthUpgradeDefs(col);
    if (upgrades.length === 0) continue;
    tracks.push({
      id: depthTrackId(col.lighthouseId),
      name: '低频声呐',
      description: '往更深的水里放一记长音——探得到的地方，才去得了。',
      onlyLighthouse: col.lighthouseId,
      upgrades,
    });
  }
  return tracks;
}

// —— 判定 ————————————————————————————————————————————————

/**
 * 某灯塔已建到的深度级（0 ＝ 只有出厂那档）。自己扫 `builtUpgrades`（铁律 1：不 import lighthouses.ts）；
 * `canBuildAt` 的 needsPrev 保证同轨连续 ⇒ 取最高级即当前级。
 */
export function depthBuiltLevel(lighthouse: Lighthouse | undefined, lighthouseId?: string): number {
  const id = lighthouseId ?? lighthouse?.id;
  if (!lighthouse || id === undefined) return 0;
  const caps = depthCapsFor(id);
  if (!caps) return 0;
  let lv = 0;
  for (let level = 1; level < caps.length; level++) {
    if (lighthouse.builtUpgrades.has(depthUpgradeId(id, level))) lv = level;
  }
  return lv;
}

/**
 * 某灯塔**当前**开放的潜点深度上限（米）。该灯塔未配置阶梯 → undefined（＝不参与深度门·fail-open）；
 * 灯塔还没建成（不在 profile.lighthouses）→ caps[0]（出厂档·潜点点亮另有 owner 门管，见 chart.ts::isLit）。
 */
export function depthCapFor(profile: PlayerProfile, lighthouseId: string): number | undefined {
  const caps = depthCapsFor(lighthouseId);
  if (!caps || caps.length === 0) return undefined;
  const lh = profile.lighthouses.find((l) => l.id === lighthouseId);
  return caps[depthBuiltLevel(lh, lighthouseId)];
}

/**
 * 一个入口深度归哪一档（0-based·0 ＝ 出厂档就够）。
 * 深于该灯塔最深 cap → **undefined**＝这个潜点的深度超出这座灯塔的阶梯（数据缺口·由 check-depth-tiers
 * 报警告、运行时 **fail-open** 不静默锁死内容——见 chart.ts 的消费点）。未配置阶梯 → undefined 同理。
 */
export function depthTierForDepth(lighthouseId: string, entryDepth: number): number | undefined {
  const caps = depthCapsFor(lighthouseId);
  if (!caps) return undefined;
  for (let i = 0; i < caps.length; i++) {
    if (entryDepth <= caps[i]) return i;
  }
  return undefined;
}

/**
 * 档位可见性（核心规则·沿用旧深度柱那三行语义）：
 *   tier <= built      → 'lit'（够深了·其余门另判）
 *   tier === built + 1 → 'dim'（诱饵：看得到、去不了·「再推一级低频声呐」）
 *   否则                → 'hidden'（还差两级以上·连点都不该出现）
 */
export function depthTierRevealState(builtLevel: number, tier: number): PoiRevealState {
  if (tier <= builtLevel) return 'lit';
  if (tier === builtLevel + 1) return 'dim';
  return 'hidden';
}

/** dim 档的「怎样才能去」一句话（UI·poiBlockReason 消费）。 */
export function describeDepthTierBlock(lighthouseId: string, tier: number): string {
  const caps = depthCapsFor(lighthouseId);
  const cap = caps?.[tier];
  return cap === undefined
    ? '再往下探一级低频声呐。'
    : `太深了——先把这座灯塔的低频声呐推到 Lv.${tier}（能引到 ${cap} 米）。`;
}
