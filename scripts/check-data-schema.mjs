#!/usr/bin/env node
// 数据结构门（保守·零误报·2026-06-26）。
//
// 背景：`src/data/**` 与 `scenarios/**` 下全是 hand-authored JSON。两类静默失败此前只在
// 下游 playthrough 里炸成「难定位的怪错」、或干脆不报：
//   ① 某个 *.json 写出语法错误（多逗号 / 漏引号）——import 它的任务一栈红，错误信息指不到行。
//   ② id 集合里两条目同 id——后写覆盖先写（Map/对象建表时），内容白写、无任何报错。
// 这道门把两件事焊成 regress 门（CLAUDE.md 顶部原则：能变成 `npm run regress` 里会失败的检查就那样做），
// 与 check-event-poi / check-boundaries 同类：纯 node·无依赖·进程隔离友好。
//
// 范围（刻意保守——宁可少查、不可误报）：
//   1) parse-all：扫到的每个 *.json 必须 JSON.parse 通过（快速结构预检）。
//   2) 重复 id：递归找「全部子项都带同一个 identity key 的数组」，查同数组内该 key 是否撞值。
//      identity key 白名单 = ID_KEYS（见下）——只收**确定是唯一身份键**的，名字各文件不一：
//        · id         —— events / enemies / items / pois.anchors / upgrades / zones / lore … （422 个数组·当前 0 撞）
//        · templateId —— chart_pois.roamingTemplates 的 roaming 模板身份（1 个数组·当前 0 撞）
//        · caveId     —— caves.json 的洞身份（1 个数组·当前 0 撞）
//      **刻意排除**的 key（它们是外键/分组引用·不是身份·同值合法→查了会误报）：
//        · zoneId  —— 多个 POI 共享一个 zone（chart_pois.ch1.anchors 里 whalefall 三条目同 zone·合法）。
//        · itemId  —— loot / 配方成本清单里同一物品可合法出现多次（90 个数组·全是外键引用）。
//        · 其余未列入 ID_KEYS 的 key 一律不查（保守默认）。
//   3) 顶层键（2026-09-02 追加·堵「拼错顶层键静默变空」）：src/engine 读 JSON 全是 `as unknown as` 裸 cast，
//      顶层键写错时多数**静默**——`depthTiers.ts:34 FILE.lighthouses ?? []`、`lighthouses.ts:65/70 ruins/outposts ?? []`、
//      `combat.ts:83 (file.enemies …) ?? []`（整文件敌人消失不报错）、`chart.ts:85 seg.anchors ?? []`（段结构改名静默）……
//      按每个读取点的**真实读法**建一张必需键表 TOP_LEVEL_SHAPES（不猜·不确定的键宁可不列），表外文件忽略。
//      纯函数 findMissingTopLevelKeys 便于单测（scripts/__tests__/check-data-schema.test.mjs）。
//   不做通用 JSON-Schema——无法保证当前数据零误报的检查一律不加。
//
// 跑法： node scripts/check-data-schema.mjs    或在 npm run regress 里作为 check-data-schema 任务。
// 退出码：全过=0，任一语法错误 / 重复 id / 顶层键缺失 =1。

import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve, join, relative } from 'node:path';

// ── 配置 ──
// 扫描根（相对仓库根）。两处全 hand-authored JSON。
const SCAN_ROOTS = ['src/data', 'scenarios'];
// identity key 白名单（只收确定唯一身份键·见脚本头注的排除理由）。顺序无关。
export const ID_KEYS = ['id', 'templateId', 'caveId'];

// ── 顶层键表 ──
// 每条：match（相对 ROOT 的 posix 路径·字符串精确匹配或正则）· reader（真实读点·报错时指路）·
//   root（'object' 缺省 / 'array' / 'arrayOrObject'）· require（path→型·须存在且型对·path 可点分嵌套）·
//   optional（path→型·可缺·在则型对）· anyOf（顶层键组·至少一个在）· closed（非 `_` 前缀顶层键须 ∈ require∪optional
//   ——只给「键全可选、拼错就静默」的文件开）· custom(rel, parsed, where)→string[]（分段型文件的形状）。
// **每一行都对应 src/engine 里一处真实读法**（行内注明）；引擎没读的键不列。`_` 前缀键＝文内说明·永远不管。
export const SHAPE_TYPES = ['array', 'object', 'string', 'number'];

const isPlainObject = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const TYPE_OK = {
  array: Array.isArray,
  object: isPlainObject,
  string: (v) => typeof v === 'string',
  number: (v) => typeof v === 'number',
};
const typeName = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);

/** chart_pois.json：每个非 `_` 键要么字符串（说明）要么一段 { anchors, roamingTemplates }。 */
function chartPoisSegments(rel, parsed, where) {
  // chart.ts:82-87 / poiEvents.ts:55-61 / lighthouses.ts:49-55 都是 `seg.anchors ?? []`（缺键静默当空）；
  // ui/MapEditor.tsx:83 `poiSeg.anchors.map` 则缺键直接崩 ⇒ 两键都必须在（空段写 []）。
  const out = [];
  for (const [k, seg] of Object.entries(parsed)) {
    if (k.startsWith('_') || typeof seg === 'string') continue;
    if (!isPlainObject(seg)) {
      out.push(`${rel}: 段「${k}」须是 object（或 string 说明）·实为 ${typeName(seg)}${where}`);
      continue;
    }
    for (const key of ['anchors', 'roamingTemplates']) {
      if (seg[key] === undefined) out.push(`${rel}: 段「${k}」缺「${key}」（须 array·引擎 \`?? []\` 静默当空·空段请写 []）${where}`);
      else if (!Array.isArray(seg[key])) out.push(`${rel}: 段「${k}」的「${key}」须 array·实为 ${typeName(seg[key])}${where}`);
    }
  }
  return out;
}

/** chart_regions.json：每个非 `_` 键要么字符串要么 { regions: array }（regions.ts:17-20 `entry.regions` for-of）。 */
function chartRegionSegments(rel, parsed, where) {
  const out = [];
  for (const [k, seg] of Object.entries(parsed)) {
    if (k.startsWith('_') || typeof seg === 'string') continue;
    if (!isPlainObject(seg)) {
      out.push(`${rel}: 段「${k}」须是 object（或 string 说明）·实为 ${typeName(seg)}${where}`);
      continue;
    }
    if (seg.regions === undefined) out.push(`${rel}: 段「${k}」缺「regions」（须 array）${where}`);
    else if (!Array.isArray(seg.regions)) out.push(`${rel}: 段「${k}」的「regions」须 array·实为 ${typeName(seg.regions)}${where}`);
  }
  return out;
}

/** 事件文件：数组 或 { events: array }（zones.ts:31 读 `.events`·scripts/lib/repo.mjs::eventsOf 两形皆收）。 */
function eventsFileShape(rel, parsed, where) {
  if (Array.isArray(parsed)) return [];
  if (!isPlainObject(parsed)) return [`${rel}: 事件文件须是数组或 { events: array }·实为 ${typeName(parsed)}${where}`];
  if (parsed.events === undefined) return [`${rel}: 缺键「events」（须 array·事件文件须是数组或 { events: array }）${where}`];
  if (!Array.isArray(parsed.events)) return [`${rel}: 键「events」须 array·实为 ${typeName(parsed.events)}${where}`];
  return [];
}

export const TOP_LEVEL_SHAPES = [
  // items.ts:12 `(itemsData as ItemsFile).items` → ITEMS.map（缺键即 TypeError·但列上＝形状有单一真相）
  { match: 'src/data/items.json', reader: 'engine/items.ts:12', require: { items: 'array' } },
  // upgrades.ts:21 `file.lines`（for-of）
  { match: 'src/data/upgrades.json', reader: 'engine/upgrades.ts:21', require: { lines: 'array' } },
  // caves.ts:10 `.caves` → CAVES.map
  { match: 'src/data/caves.json', reader: 'engine/caves.ts:10', require: { caves: 'array' } },
  // zones.ts:26 `.zones`（for-of）
  { match: 'src/data/zones.json', reader: 'engine/zones.ts:26', require: { zones: 'array' } },
  // depthTiers.ts:34 `FILE.lighthouses ?? []`——缺键**静默**⇒ 全部灯塔无深度门
  { match: 'src/data/depth_tiers.json', reader: 'engine/depthTiers.ts:34', require: { lighthouses: 'array' } },
  // lighthouses.ts:40 `[...file.tracks]`·:65 `file.ruins ?? []`·:70 `file.outposts ?? []`（后两者缺键**静默**）；
  // state.ts:73 `.home` 读 id/name/mapX/mapY/level 五字段（HOME_LIGHTHOUSE_POS / createHomeLighthouse）
  {
    match: 'src/data/lighthouse_upgrades.json',
    reader: 'engine/lighthouses.ts:40/65/70 + engine/state.ts:73',
    require: {
      tracks: 'array', ruins: 'array', outposts: 'array',
      home: 'object', 'home.id': 'string', 'home.name': 'string', 'home.mapX': 'number', 'home.mapY': 'number', 'home.level': 'number',
    },
  },
  // lore.ts:25 `.entries`（for-of）
  { match: 'src/data/lore.json', reader: 'engine/lore.ts:25', require: { entries: 'array' } },
  // bossCodex.ts:38 `.entries`（for-of）
  { match: 'src/data/boss_codex.json', reader: 'engine/bossCodex.ts:38', require: { entries: 'array' } },
  // combat.ts:72 `.actions`（for-of）
  { match: 'src/data/actions.json', reader: 'engine/combat.ts:72', require: { actions: 'array' } },
  // temperature.ts:48 `TABLE.entries.find`（version 只人读·不列）
  { match: 'src/data/cave_temperature.json', reader: 'engine/temperature.ts:48', require: { entries: 'array' } },
  // affixes.ts:28 `for (const a of affixesData as AffixMeta[])`——顶层就是数组
  { match: 'src/data/affixes.json', reader: 'engine/affixes.ts:28', root: 'array' },
  // port.ts:269-297 `SHOP_DATA.mira.{stockByTier,consumables,equipment,mods,charts}`（各表缺键 ⇒ 首次查价 TypeError）
  {
    match: 'src/data/shop.json',
    reader: 'engine/port.ts:263-297',
    require: {
      mira: 'object',
      'mira.stockByTier': 'object', 'mira.consumables': 'object', 'mira.equipment': 'object', 'mira.mods': 'object', 'mira.charts': 'object',
    },
  },
  // chart.ts:82-87 flattenChartPois / poiEvents.ts:55-61 flattenRaw / lighthouses.ts:49-55（分段·见 chartPoisSegments）
  { match: 'src/data/chart_pois.json', reader: 'engine/chart.ts:82-87 / poiEvents.ts:55-61', custom: chartPoisSegments },
  // regions.ts:17-20（分段·见 chartRegionSegments）
  { match: 'src/data/chart_regions.json', reader: 'engine/regions.ts:17-20', custom: chartRegionSegments },
  // npcRegistry.ts:12-15 NpcFile { npc, dialogs? }；dialog.ts:14-19 读 npc.id / npc.dialogRoot.id / dialogs（Object.entries）；
  // trust.ts:35 `f.npc?.id`。`dialogs` 可缺——拼成 `dialog` 会静默丢掉全部对话节点 ⇒ closed。
  {
    match: /^src\/data\/npcs\/[^/]+\.json$/,
    reader: 'engine/npcRegistry.ts:12-15 + engine/dialog.ts:14-19',
    require: { npc: 'object', 'npc.id': 'string', 'npc.dialogRoot': 'object', 'npc.dialogRoot.id': 'string' },
    optional: { dialogs: 'object' },
    closed: true,
  },
  // combat.ts:83-84 `(file.enemies …) ?? []` / `(file.combatEncounters …) ?? []`·enemyLibrary.ts:18 同——两键都可缺
  // （slope_patrol.json 只放 combatEncounters·敌人本体在别处·合法），但拼错任一键＝整文件那半静默消失 ⇒ closed + anyOf。
  {
    match: /^src\/data\/enemies\/[^/]+\.json$/,
    reader: 'engine/combat.ts:83-84 / enemyLibrary.ts:18',
    optional: { enemies: 'array', combatEncounters: 'array' },
    anyOf: ['enemies', 'combatEncounters'],
    closed: true,
  },
  // zones.ts:31/34/37 读 `.events`；scripts/lib/repo.mjs::eventsOf 兼收裸数组（见 eventsFileShape）
  { match: /^src\/data\/events\/[^/]+\.json$/, reader: 'engine/zones.ts:31 / scripts/lib/repo.mjs::eventsOf', root: 'arrayOrObject', custom: eventsFileShape },
];

/** 点分路径取值（`home.mapX`）；途中非对象 → undefined。 */
function getPath(obj, path) {
  let cur = obj;
  for (const seg of path.split('.')) {
    if (!isPlainObject(cur)) return undefined;
    cur = cur[seg];
  }
  return cur;
}

/**
 * 纯逻辑：按 TOP_LEVEL_SHAPES 核一份已 parse 的数据文件的顶层形状。无 IO·便于单测。
 *
 * @param {string}  relPath  相对仓库根的路径（posix 或 win 分隔皆可·如 `src/data/items.json`）
 * @param {unknown} parsed   已 JSON.parse 的根节点
 * @param {object[]} [shapes] 形状表（默认 TOP_LEVEL_SHAPES·单测可注入）
 * @returns {string[]} 违规串（空＝合规或表外文件）。嵌套键的祖先已报缺时不再重复报子键。
 */
export function findMissingTopLevelKeys(relPath, parsed, shapes = TOP_LEVEL_SHAPES) {
  const rel = String(relPath).split('\\').join('/');
  const shape = shapes.find((s) => (typeof s.match === 'string' ? s.match === rel : s.match.test(rel)));
  if (!shape) return [];
  const out = [];
  const where = `（读点 ${shape.reader}）`;
  const root = shape.root ?? 'object';

  if (root === 'array') {
    if (!Array.isArray(parsed)) out.push(`${rel}: 顶层须是 array·实为 ${typeName(parsed)}${where}`);
    return out;
  }
  if (root === 'arrayOrObject') {
    // 两形皆可的文件交给 custom 定夺（顶层型错也由它报）
    if (shape.custom) out.push(...shape.custom(rel, parsed, where));
    return out;
  }
  if (!isPlainObject(parsed)) {
    out.push(`${rel}: 顶层须是 object·实为 ${typeName(parsed)}${where}`);
    return out;
  }

  const missing = new Set(); // 已报缺的 path·其子键不再重复报
  const ancestorMissing = (path) => {
    const segs = path.split('.');
    for (let i = 1; i < segs.length; i++) if (missing.has(segs.slice(0, i).join('.'))) return true;
    return false;
  };
  for (const [path, type] of Object.entries(shape.require ?? {})) {
    if (ancestorMissing(path)) continue;
    const v = getPath(parsed, path);
    if (v === undefined) {
      missing.add(path);
      out.push(`${rel}: 缺键「${path}」（须 ${type}）${where}`);
    } else if (!TYPE_OK[type](v)) {
      missing.add(path);
      out.push(`${rel}: 键「${path}」须 ${type}·实为 ${typeName(v)}${where}`);
    }
  }
  for (const [path, type] of Object.entries(shape.optional ?? {})) {
    if (ancestorMissing(path)) continue;
    const v = getPath(parsed, path);
    if (v !== undefined && !TYPE_OK[type](v)) out.push(`${rel}: 键「${path}」若在须 ${type}·实为 ${typeName(v)}${where}`);
  }
  if (shape.anyOf && !shape.anyOf.some((k) => parsed[k] !== undefined)) {
    out.push(`${rel}: 「${shape.anyOf.join('」「')}」至少要有一个（一个都没有＝整文件静默为空）${where}`);
  }
  if (shape.closed) {
    const known = new Set(
      [...Object.keys(shape.require ?? {}), ...Object.keys(shape.optional ?? {})].map((p) => p.split('.')[0]),
    );
    for (const k of Object.keys(parsed)) {
      if (k.startsWith('_') || known.has(k)) continue;
      out.push(`${rel}: 未知顶层键「${k}」（读点只认 ${[...known].join(' / ')}·\`_\` 前缀说明键除外·拼错的键会静默失效）${where}`);
    }
  }
  if (shape.custom) out.push(...shape.custom(rel, parsed, where));
  return out;
}

/**
 * 纯逻辑：在一棵已 parse 的 JSON 树里找「数组内 identity key 撞值」。无 IO·便于单测。
 *
 * 判定一个数组算「identity 集合」的条件（保守）：
 *   - 该数组**所有** object 子项都带同一个 ID_KEYS 里的 key，且其值是字符串/数字；
 *   - 且 object 子项 ≥ 2（单元素无所谓重复）。
 * 满足则在该数组内按该 key 聚合计数，出现 ≥2 即记为一处违规。
 * 「所有子项都带」这条要求避免把「混合数组里碰巧两条带 id」误判（保守优先）。
 *
 * @param {unknown} root      已 JSON.parse 的根节点
 * @param {string}  file      展示用文件名（相对路径）
 * @param {string[]} idKeys   identity key 白名单（默认 ID_KEYS）
 * @returns {{file:string, path:string, key:string, value:string, count:number}[]}
 *          每处重复一条；path 是该数组在树里的定位串（如 `.ch1.anchors`）。
 */
export function findDuplicateIds(root, file, idKeys = ID_KEYS) {
  const out = [];
  const isPlainObject = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
  const isIdVal = (v) => typeof v === 'string' || typeof v === 'number';

  const walk = (node, path) => {
    if (Array.isArray(node)) {
      const objs = node.filter(isPlainObject);
      if (objs.length >= 2) {
        for (const key of idKeys) {
          // 仅当**所有** object 子项都带这个 key（且值是 id 标量）才视为 identity 集合。
          if (objs.every((o) => isIdVal(o[key]))) {
            const seen = new Map(); // value → count
            for (const o of objs) {
              const v = o[key];
              seen.set(v, (seen.get(v) ?? 0) + 1);
            }
            for (const [value, count] of seen) {
              if (count > 1) out.push({ file, path: path || '(root)', key, value: String(value), count });
            }
          }
        }
      }
      node.forEach((child, i) => walk(child, `${path}[${i}]`));
    } else if (isPlainObject(node)) {
      for (const [k, v] of Object.entries(node)) walk(v, `${path}.${k}`);
    }
  };

  walk(root, '');
  return out;
}

// ── IO ──（被 import 时不执行）
/** 递归收集 dir 下全部 *.json 绝对路径。 */
function findJsonFiles(dir) {
  let out = [];
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out; // 根不存在 → 跳过（不破坏非常规环境）
  }
  for (const e of entries) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out = out.concat(findJsonFiles(p));
    else if (e.isFile() && e.name.endsWith('.json')) out.push(p);
  }
  return out.sort();
}

// ── CLI ──
const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

  const parseErrors = []; // {file, msg}
  const duplicates = []; // findDuplicateIds 的并集
  const shapeErrors = []; // findMissingTopLevelKeys 的并集（违规串）
  let filesScanned = 0;
  let collectionsChecked = 0; // 命中 identity 集合的数组数（仅供 ✓ 摘要）
  let shapesChecked = 0; // 命中顶层键表的文件数（仅供 ✓ 摘要）

  // 为「命中 identity 集合的数组数」单独数一遍（与 findDuplicateIds 同判定·只为摘要透明度）。
  const countIdCollections = (node) => {
    let n = 0;
    const isPlainObject = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
    const isIdVal = (v) => typeof v === 'string' || typeof v === 'number';
    const walk = (x) => {
      if (Array.isArray(x)) {
        const objs = x.filter(isPlainObject);
        if (objs.length >= 2) {
          for (const key of ID_KEYS) {
            if (objs.every((o) => isIdVal(o[key]))) {
              n++;
              break; // 一个数组最多记一次（即便多个 key 都满足·罕见）
            }
          }
        }
        for (const c of x) walk(c);
      } else if (isPlainObject(x)) {
        for (const v of Object.values(x)) walk(v);
      }
    };
    walk(node);
    return n;
  };

  for (const root of SCAN_ROOTS) {
    for (const abs of findJsonFiles(resolve(ROOT, root))) {
      const rel = relative(ROOT, abs);
      filesScanned++;
      let parsed;
      try {
        parsed = JSON.parse(readFileSync(abs, 'utf-8'));
      } catch (e) {
        parseErrors.push({ file: rel, msg: e instanceof Error ? e.message : String(e) });
        continue; // 语法坏的文件无法做 id 检查·记错跳过
      }
      collectionsChecked += countIdCollections(parsed);
      duplicates.push(...findDuplicateIds(parsed, rel));
      const relPosix = rel.split('\\').join('/');
      if (TOP_LEVEL_SHAPES.some((s) => (typeof s.match === 'string' ? s.match === relPosix : s.match.test(relPosix)))) {
        shapesChecked++;
        shapeErrors.push(...findMissingTopLevelKeys(relPosix, parsed));
      }
    }
  }

  let failed = false;

  if (parseErrors.length) {
    failed = true;
    console.error(`✘ JSON 解析失败 ${parseErrors.length} 处：\n`);
    for (const { file, msg } of parseErrors) console.error(`  ${file}\n      ${msg}`);
    console.error('');
  }

  if (duplicates.length) {
    failed = true;
    console.error(`✘ 重复 id ${duplicates.length} 处（同数组内身份键撞值＝后写覆盖先写·内容白写）：\n`);
    for (const d of duplicates) {
      console.error(`  ${d.file}  ${d.path}\n      ${d.key}「${d.value}」出现 ${d.count} 次`);
    }
    console.error(
      '\n  同一 identity 集合里两条目同 id ⇒ 建表/建 Map 时后者静默覆盖前者。' +
        '\n  怎么办：改掉其中一条的 id（或合并两条目）。',
    );
  }

  if (shapeErrors.length) {
    failed = true;
    console.error(`✘ 顶层键 ${shapeErrors.length} 处（引擎读点 \`as unknown as\` 裸 cast·拼错的键多数静默变空）：\n`);
    for (const s of shapeErrors) console.error(`  ${s}`);
    console.error(
      '\n  怎么办：对照报错里的读点改回引擎认的键名 / 形状；真要加新顶层键＝先在引擎接读法、再把它登进' +
        '\n  scripts/check-data-schema.mjs::TOP_LEVEL_SHAPES（表按真实读法维护·别猜）。',
    );
  }

  if (failed) process.exit(1);

  console.log(
    `✓ 数据结构门：${filesScanned} 个 *.json 全部解析通过` +
      `（${SCAN_ROOTS.join(' + ')}）；` +
      `检查了 ${collectionsChecked} 个 id 集合（键 ${ID_KEYS.join('/')}），无重复 id；` +
      `${shapesChecked} 个文件顶层键与引擎读法一致（TOP_LEVEL_SHAPES ${TOP_LEVEL_SHAPES.length} 条）。`,
  );
  process.exit(0);
}
