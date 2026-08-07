#!/usr/bin/env node
// 灯塔深度上限门（2026-07-25 深度门重做的守门机制·CLAUDE.md「约定落成机制」）。
//
// 守的是 `src/data/depth_tiers.json`（每座灯塔一串**单调递增的潜点深度上限**）+ 它与 chart POI 的接缝。
// 旧的同类门叫 `check-dive-refs`（守深度柱 tier 连续单调/账单在场/派生 id 不撞），随深度柱系统一起删掉了
// （regress.mjs 有那条注释）；本门是它在新机制下的等价物。
//
// 硬不变量（任一违反 → 退出码 1）：
//   ① caps 非空、全为正数、**严格单调递增**（否则「第 N 级比第 N-1 级还浅」＝档位判定退化）。
//   ② lighthouseId 在册（home / outposts[].result.id / ruins[].result.id 之一）。
//   ③ 一座灯塔最多一条 column（两条会静默互相覆盖 Map）。
//   ④ `_ch1MaxTier` 注解（若填）落在 0..caps.length-1（防注解本身腐烂成假话）。
//   ⑤ 派生 id（`lhtrack.depth.<short>` / `lighthouse.depth.<short>.lv<n>`）不撞 lighthouse_upgrades.json
//      的手写轨/升级 id（撞了后写覆盖先写、内容白写）。
//
// 软警告（退出码仍 0·同 check-mainline-reachable 对孤儿门 flag 的黄警口径）：
//   ⑥ 带 owner 的 chart POI，**入口深度**（modifier.depthRange[0] ?? zone.depthRange[0]）超出该 owner 灯塔
//      的最深 cap ⇒ 这个点的深度归属对不上它挂的灯塔。运行时是 **fail-open**（engine/chart.ts::poiDepthGateState
//      返回 null·不静默把内容锁死），所以只警告不红——但它是**真缺口**，要么给该 POI 换 owner、要么调 caps。
//      当前已知会命中的就是三个 boss 占位 anchor（全挂 lighthouse.home 只因为白板后没有别的灯塔可挂）。
//
// 为什么档位不做成 POI 上的显式字段（顺带记在这）：档位由入口深度**派生**是单一真相源的必要条件——
// 旧深度柱那套 `columnId`/`depthTier` 双写字段正是漂移的来源。加新灯塔只加一条 caps 配置。
//
// 跑法：node scripts/check-depth-tiers.mjs   或在 npm run regress 里作 check-depth-tiers 任务。
// 纯 node·无依赖·进程隔离友好。

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

/** 派生 id 命名（必须与 src/engine/depthTiers.ts 逐字一致）。 */
export const depthShortName = (lighthouseId) => String(lighthouseId).replace(/^lighthouse\./, '');
export const depthTrackId = (lighthouseId) => `lhtrack.depth.${depthShortName(lighthouseId)}`;
export const depthUpgradeId = (lighthouseId, level) => `lighthouse.depth.${depthShortName(lighthouseId)}.lv${level}`;

/**
 * 纯逻辑：在册灯塔 id 集合（home + 各前哨 result + 各废墟 result）。
 * @param {any} lighthouseUpgradesJson
 * @returns {Set<string>}
 */
export function knownLighthouseIds(lighthouseUpgradesJson) {
  const ids = new Set();
  const f = lighthouseUpgradesJson ?? {};
  if (f.home?.id) ids.add(f.home.id);
  for (const o of f.outposts ?? []) if (o?.result?.id) ids.add(o.result.id);
  for (const r of f.ruins ?? []) if (r?.result?.id) ids.add(r.result.id);
  return ids;
}

/**
 * 纯逻辑：硬不变量 ①–⑤。data in / errors out，无 IO，便于单测。
 * @param {any} depthTiersJson depth_tiers.json 内容
 * @param {any} lighthouseUpgradesJson lighthouse_upgrades.json 内容
 * @returns {string[]} 违规描述（空＝全过）
 */
export function findDepthTierErrors(depthTiersJson, lighthouseUpgradesJson) {
  const errors = [];
  const cols = depthTiersJson?.lighthouses ?? [];
  const known = knownLighthouseIds(lighthouseUpgradesJson);

  // 既有手写轨 / 升级 id（⑤ 撞名检查的对照面）
  const trackIds = new Set();
  const upgradeIds = new Set();
  for (const t of lighthouseUpgradesJson?.tracks ?? []) {
    if (t?.id) trackIds.add(t.id);
    for (const u of t?.upgrades ?? []) if (u?.id) upgradeIds.add(u.id);
  }

  const seen = new Set();
  for (const col of cols) {
    const id = col?.lighthouseId;
    const where = `depth_tiers[${id ?? '?'}]`;
    if (typeof id !== 'string' || id.length === 0) {
      errors.push(`${where}: lighthouseId 缺失或不是字符串`);
      continue;
    }
    // ③ 一座灯塔最多一条
    if (seen.has(id)) errors.push(`${where}: 同一座灯塔有两条 column（后写会静默覆盖先写）`);
    seen.add(id);
    // ② 在册
    if (!known.has(id)) {
      errors.push(`${where}: lighthouseId 不在册（lighthouse_upgrades.json 的 home / outposts[].result / ruins[].result 里没有它）`);
    }
    // ① caps 非空 / 正数 / 严格单调递增
    const caps = col.caps;
    if (!Array.isArray(caps) || caps.length === 0) {
      errors.push(`${where}: caps 必须是非空数组`);
      continue;
    }
    for (let i = 0; i < caps.length; i++) {
      if (typeof caps[i] !== 'number' || !Number.isFinite(caps[i]) || caps[i] <= 0) {
        errors.push(`${where}: caps[${i}]=${caps[i]} 不是正数`);
      } else if (i > 0 && caps[i] <= caps[i - 1]) {
        errors.push(`${where}: caps 非严格单调递增（caps[${i}]=${caps[i]} ≤ caps[${i - 1}]=${caps[i - 1]}）——档位判定会退化`);
      }
    }
    // ④ _ch1MaxTier 注解合法
    if (col._ch1MaxTier !== undefined) {
      const t = col._ch1MaxTier;
      if (!Number.isInteger(t) || t < 0 || t > caps.length - 1) {
        errors.push(`${where}: _ch1MaxTier=${t} 不在 0..${caps.length - 1}（注解已腐烂·caps 改了它没跟上）`);
      }
    }
    // ⑤ 派生 id 不撞既有
    if (caps.length > 1) {
      const tid = depthTrackId(id);
      if (trackIds.has(tid)) errors.push(`${where}: 派生轨 id ${tid} 与 lighthouse_upgrades.json 的手写轨撞名`);
      for (let level = 1; level < caps.length; level++) {
        const uid = depthUpgradeId(id, level);
        if (upgradeIds.has(uid)) errors.push(`${where}: 派生升级 id ${uid} 与手写升级撞名`);
      }
    }
  }
  return errors;
}

/**
 * **已知待办白名单**（作者 2026-07-25 拍：「这些我晚点都会做，实在不行你可以暂时关闭对应的警告」）。
 * 列在这里的 POI 仍会被打印，但归到「已知待办」段、不算新缺口——**不是关闭检查**：
 * 名单外冒出的任何新违规照常报警告，删/改 owner 后名单项自动消失（下面会提示清理）。
 * 为什么不直接静音：静音＝下个 session 看不见，作者定完 owner 也没人知道该回来改。
 *
 * **现在是空的**（2026-07-25 同日续）：三个 boss 占位 anchor 的归属已由作者定案并落地——
 * 猩红暴君→珊瑚(home·入口 20m·t0) / 蜡黄蔓生→陆坡(slope·45m·t0) / 玄青巢冢→热液(vent·90m·t1)。
 * 落点表单一真相＝`docs/spec/深海回响_Ch1四boss名册.md` §5。**保留这个空 Set 是有意的**：
 * 下一条真出现的归属缺口应该走「先报警告 → 作者拍 → 修 owner」，而不是往这里加一条长住。
 */
export const ACKNOWLEDGED_OWNER_GAPS = new Set([]);

/**
 * 纯逻辑：软警告 ⑥——POI 入口深度超出 owner 灯塔最深 cap。
 * @param {any} depthTiersJson
 * @param {any} chartPoisJson chart_pois.json（按 mapId 分段）
 * @param {any} zonesJson zones.json
 * @returns {Array<{poiId: string, owner: string, entryDepth: number, maxCap: number}>}
 */
export function findDepthOwnerGaps(depthTiersJson, chartPoisJson, zonesJson) {
  const maxCap = new Map();
  for (const col of depthTiersJson?.lighthouses ?? []) {
    const caps = col?.caps;
    if (col?.lighthouseId && Array.isArray(caps) && caps.length > 0) {
      maxCap.set(col.lighthouseId, caps[caps.length - 1]);
    }
  }
  const zoneDepth = new Map();
  for (const z of zonesJson?.zones ?? []) {
    if (z?.id && Array.isArray(z.depthRange)) zoneDepth.set(z.id, z.depthRange[0]);
  }

  const gaps = [];
  for (const [key, seg] of Object.entries(chartPoisJson ?? {})) {
    if (key.startsWith('_') || typeof seg !== 'object' || seg === null) continue;
    for (const poi of seg.anchors ?? []) {
      collect(poi);
    }
    for (const t of seg.roamingTemplates ?? []) {
      collect(t);
    }
  }
  return gaps;

  function collect(poi) {
    if (!poi?.owner) return; // owner-less 绝对坐标 lane：深度归属无从判定（不参与深度门）
    const cap = maxCap.get(poi.owner);
    if (cap === undefined) return; // owner 没配阶梯＝不参与深度门（合法状态）
    const entry = poi.modifier?.depthRange?.[0] ?? zoneDepth.get(poi.zoneId);
    if (typeof entry !== 'number') return; // zone 查不到（QA 夹具等）→ 不判
    if (entry > cap) {
      gaps.push({ poiId: poi.id ?? poi.templateId ?? '?', owner: poi.owner, entryDepth: entry, maxCap: cap });
    }
  }
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const readJson = (p) => JSON.parse(readFileSync(resolve(ROOT, p), 'utf-8'));
  const depthTiers = readJson('src/data/depth_tiers.json');
  const lighthouses = readJson('src/data/lighthouse_upgrades.json');
  const chartPois = readJson('src/data/chart_pois.json');
  const zones = readJson('src/data/zones.json');

  const errors = findDepthTierErrors(depthTiers, lighthouses);
  if (errors.length) {
    console.error(`✘ 灯塔深度上限门：${errors.length} 处坏数据：\n`);
    for (const e of errors) console.error(`  ${e}`);
    console.error('\n单一数据源＝src/data/depth_tiers.json；派生逻辑＝src/engine/depthTiers.ts（改派生 id 命名要两边同步）。');
    process.exit(1);
  }

  const cols = depthTiers.lighthouses ?? [];
  const gaps = findDepthOwnerGaps(depthTiers, chartPois, zones);
  const known = gaps.filter((g) => ACKNOWLEDGED_OWNER_GAPS.has(g.poiId));
  const fresh = gaps.filter((g) => !ACKNOWLEDGED_OWNER_GAPS.has(g.poiId));
  if (fresh.length) {
    console.warn(`⚠ ${fresh.length} 个 POI 的入口深度超出其 owner 灯塔的最深 cap（运行时 fail-open·不锁死内容，但归属对不上）：`);
    for (const g of fresh) {
      console.warn(`  ${g.poiId}  owner=${g.owner}  入口 ${g.entryDepth}m > 最深 cap ${g.maxCap}m`);
    }
    console.warn('  改法：给该 POI 换一个 cap 够深的 owner 灯塔，或调 depth_tiers.json 的 caps。');
  }
  if (known.length) {
    console.log(`· 已知待办（作者稍后处理·白名单 ACKNOWLEDGED_OWNER_GAPS）：${known.map((g) => `${g.poiId}(${g.entryDepth}m)`).join(' / ')}`);
  }
  // 白名单里已经不再违规的条目 → 提示清理（防白名单变成永久遮羞布）。
  const stale = [...ACKNOWLEDGED_OWNER_GAPS].filter((id) => !gaps.some((g) => g.poiId === id));
  if (stale.length) {
    console.log(`· 白名单可清理（这些 POI 的归属已修好）：${stale.join(' / ')} —— 从 ACKNOWLEDGED_OWNER_GAPS 删掉即可。`);
  }

  const tiers = cols.reduce((a, c) => a + Math.max(0, (c.caps?.length ?? 0) - 1), 0);
  console.log(
    `✓ 灯塔深度上限门：${cols.length} 座灯塔阶梯合法（派生 ${tiers} 级深度升级）` +
      `${fresh.length ? ` · ${fresh.length} 条新 owner 归属警告` : ''}${known.length ? ` · ${known.length} 条已知待办` : ''}。`,
  );
  process.exit(0);
}
