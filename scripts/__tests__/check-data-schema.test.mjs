// scripts/check-data-schema.mjs 单测（node:test·纯函数部分 + 对真实数据的 smoke）。
// 守三件事：① 真实 src/data 全过（零误报）② 人造缺键 / 错型 / 拼错键必红 ③ 表外文件忽略。
// 由 scripts/run-tooling-tests.mjs 自动纳入（check-tooling 任务·readdir *.test.mjs）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { DATA, ENEMIES_DIR, NPCS_DIR, readJson, listJsonNames, loadEventFiles, loadEnemyFiles } from '../lib/repo.mjs';
import { findMissingTopLevelKeys, findDuplicateIds, TOP_LEVEL_SHAPES } from '../check-data-schema.mjs';

// ── 真实数据零误报 ──

const TOP_LEVEL_DATA_FILES = [
  'items.json', 'upgrades.json', 'caves.json', 'zones.json', 'depth_tiers.json', 'lighthouse_upgrades.json',
  'lore.json', 'boss_codex.json', 'actions.json', 'cave_temperature.json', 'affixes.json', 'shop.json',
  'chart_pois.json', 'chart_regions.json',
];

test('真实 src/data 顶层文件全部合规（零误报）', () => {
  for (const name of TOP_LEVEL_DATA_FILES) {
    const rel = `src/data/${name}`;
    assert.ok(TOP_LEVEL_SHAPES.some((s) => (typeof s.match === 'string' ? s.match === rel : s.match.test(rel))), `${rel} 应在表内`);
    assert.deepEqual(findMissingTopLevelKeys(rel, readJson(rel)), [], rel);
  }
});

test('真实 enemies / npcs / events 目录全部合规（零误报）', () => {
  for (const { file, parsed } of loadEnemyFiles()) assert.deepEqual(findMissingTopLevelKeys(file, parsed), [], file);
  for (const { file, parsed } of loadEventFiles()) assert.deepEqual(findMissingTopLevelKeys(file, parsed), [], file);
  for (const name of listJsonNames(NPCS_DIR)) {
    const rel = `src/data/npcs/${name}`;
    assert.deepEqual(findMissingTopLevelKeys(rel, readJson(join(NPCS_DIR, name))), [], rel);
  }
  // 表覆盖到全部三个目录（目录非空·否则上面的循环是空转）
  assert.ok(listJsonNames(ENEMIES_DIR).length > 0 && listJsonNames(NPCS_DIR).length > 0 && listJsonNames(join(DATA, 'events')).length > 0);
});

// ── 人造坏数据必红 ──

test('缺顶层键 / 错型：单键文件', () => {
  assert.match(findMissingTopLevelKeys('src/data/items.json', { item: [] })[0], /缺键「items」/);
  assert.match(findMissingTopLevelKeys('src/data/items.json', { items: {} })[0], /「items」须 array·实为 object/);
  assert.match(findMissingTopLevelKeys('src/data/depth_tiers.json', { lighthouse: [] })[0], /缺键「lighthouses」/);
  assert.match(findMissingTopLevelKeys('src/data/zones.json', [])[0], /顶层须是 object·实为 array/);
  // affixes 顶层就是数组
  assert.deepEqual(findMissingTopLevelKeys('src/data/affixes.json', [{ id: 'x' }]), []);
  assert.match(findMissingTopLevelKeys('src/data/affixes.json', { affixes: [] })[0], /顶层须是 array·实为 object/);
});

test('嵌套键：lighthouse_upgrades.home 五字段 + shop.mira 五表·祖先缺时不重复报子键', () => {
  const okLh = { tracks: [], ruins: [], outposts: [], home: { id: 'h', name: 'n', mapX: 0.1, mapY: 0.2, level: 1 } };
  assert.deepEqual(findMissingTopLevelKeys('src/data/lighthouse_upgrades.json', okLh), []);
  // ruins/outposts 引擎 `?? []` 静默——门要求显式写 []
  const noRuins = { ...okLh }; delete noRuins.ruins;
  assert.match(findMissingTopLevelKeys('src/data/lighthouse_upgrades.json', noRuins)[0], /缺键「ruins」/);
  // home.mapX 错型
  const badHome = { ...okLh, home: { ...okLh.home, mapX: '0.1' } };
  assert.match(findMissingTopLevelKeys('src/data/lighthouse_upgrades.json', badHome)[0], /「home.mapX」须 number·实为 string/);
  // home 整个缺 → 只报 home 一条，不再报 home.id 等五条
  const noHome = { ...okLh }; delete noHome.home;
  const errs = findMissingTopLevelKeys('src/data/lighthouse_upgrades.json', noHome);
  assert.equal(errs.length, 1);
  assert.match(errs[0], /缺键「home」/);

  const okShop = { mira: { stockByTier: {}, consumables: {}, equipment: {}, mods: {}, charts: {} } };
  assert.deepEqual(findMissingTopLevelKeys('src/data/shop.json', okShop), []);
  const typo = { mira: { stockByTier: {}, consumable: {}, equipment: {}, mods: {}, charts: {} } };
  assert.match(findMissingTopLevelKeys('src/data/shop.json', typo)[0], /缺键「mira.consumables」/);
  assert.equal(findMissingTopLevelKeys('src/data/shop.json', { mira: 3 }).length, 1);
});

test('分段文件：chart_pois / chart_regions 的非 _ 键要么 string 要么合规段', () => {
  const okPois = { _doc: 'x', ch1: { anchors: [], roamingTemplates: [] }, ch2: 'todo' };
  assert.deepEqual(findMissingTopLevelKeys('src/data/chart_pois.json', okPois), []);
  const e1 = findMissingTopLevelKeys('src/data/chart_pois.json', { ch1: { anchor: [], roamingTemplates: [] } });
  assert.equal(e1.length, 1);
  assert.match(e1[0], /段「ch1」缺「anchors」/);
  assert.match(findMissingTopLevelKeys('src/data/chart_pois.json', { ch1: { anchors: {}, roamingTemplates: [] } })[0], /「anchors」须 array·实为 object/);
  assert.match(findMissingTopLevelKeys('src/data/chart_pois.json', { ch1: [] })[0], /段「ch1」须是 object/);

  assert.deepEqual(findMissingTopLevelKeys('src/data/chart_regions.json', { _doc: 'x', ch1: { regions: [] } }), []);
  assert.match(findMissingTopLevelKeys('src/data/chart_regions.json', { ch1: { region: [] } })[0], /段「ch1」缺「regions」/);
  assert.match(findMissingTopLevelKeys('src/data/chart_regions.json', { ch1: { regions: 'no' } })[0], /「regions」须 array/);
});

test('enemies/*.json：两键可缺其一、不能全缺、拼错键（closed）必红', () => {
  const rel = 'src/data/enemies/foo.json';
  assert.deepEqual(findMissingTopLevelKeys(rel, { _comment: 'c', enemies: [], combatEncounters: [] }), []);
  assert.deepEqual(findMissingTopLevelKeys(rel, { combatEncounters: [] }), []); // slope_patrol 形（只放 encounter）
  assert.deepEqual(findMissingTopLevelKeys(rel, { enemies: [] }), []);
  const none = findMissingTopLevelKeys(rel, { _comment: 'c' });
  assert.equal(none.length, 1);
  assert.match(none[0], /至少要有一个/);
  // 拼错 enemys → 未知键 + （只有它时）anyOf 也红
  const typo = findMissingTopLevelKeys(rel, { enemys: [{ id: 'x' }], combatEncounters: [] });
  assert.equal(typo.length, 1);
  assert.match(typo[0], /未知顶层键「enemys」/);
  assert.match(findMissingTopLevelKeys(rel, { enemies: {} })[0], /「enemies」若在须 array·实为 object/);
});

test('npcs/*.json：npc.id / npc.dialogRoot.id 必在·dialogs 可缺·拼成 dialog 必红', () => {
  const rel = 'src/data/npcs/foo.json';
  const ok = { npc: { id: 'npc.foo', dialogRoot: { id: 'foo.root' } }, dialogs: { 'foo.a': {} } };
  assert.deepEqual(findMissingTopLevelKeys(rel, ok), []);
  assert.deepEqual(findMissingTopLevelKeys(rel, { npc: ok.npc }), []);
  const typo = findMissingTopLevelKeys(rel, { npc: ok.npc, dialog: {} });
  assert.equal(typo.length, 1);
  assert.match(typo[0], /未知顶层键「dialog」/);
  assert.match(findMissingTopLevelKeys(rel, { npc: { id: 'npc.foo' } })[0], /缺键「npc.dialogRoot」/);
  assert.match(findMissingTopLevelKeys(rel, { npc: { id: 'npc.foo', dialogRoot: {} } })[0], /缺键「npc.dialogRoot.id」/);
  assert.match(findMissingTopLevelKeys(rel, { npc: ok.npc, dialogs: [] })[0], /「dialogs」若在须 object·实为 array/);
  // npc 整个缺 → 只报一条
  assert.equal(findMissingTopLevelKeys(rel, { dialogs: {} }).length, 1);
});

test('events/*.json：数组 或 { events: array } 两形皆可·其余红', () => {
  const rel = 'src/data/events/foo.json';
  assert.deepEqual(findMissingTopLevelKeys(rel, [{ id: 'e' }]), []);
  assert.deepEqual(findMissingTopLevelKeys(rel, { _doc: 'x', events: [{ id: 'e' }] }), []);
  assert.match(findMissingTopLevelKeys(rel, { event: [] })[0], /缺键「events」/);
  assert.match(findMissingTopLevelKeys(rel, { events: {} })[0], /「events」须 array·实为 object/);
  assert.match(findMissingTopLevelKeys(rel, 'nope')[0], /实为 string/);
});

// ── 表外文件忽略 + 路径归一 ──

test('表外文件（scenarios/**、registry.generated、未登记的 data 文件）一律忽略', () => {
  assert.deepEqual(findMissingTopLevelKeys('scenarios/combat/foo.json', { whatever: 1 }), []);
  assert.deepEqual(findMissingTopLevelKeys('src/data/enemies/registry.generated.ts', {}), []);
  assert.deepEqual(findMissingTopLevelKeys('src/data/not_registered.json', null), []);
  assert.deepEqual(findMissingTopLevelKeys('src/data/nested/items.json', {}), []); // 精确匹配·不是 basename 匹配
});

test('路径分隔归一：win 反斜杠也命中表', () => {
  assert.match(findMissingTopLevelKeys('src\\data\\items.json', {})[0], /缺键「items」/);
  assert.match(findMissingTopLevelKeys('src\\data\\enemies\\x.json', {})[0], /至少要有一个/);
});

test('形状表可注入（单测隔离·不依赖真实表）', () => {
  const shapes = [{ match: 'a.json', reader: 'test', require: { k: 'string' } }];
  assert.deepEqual(findMissingTopLevelKeys('a.json', { k: 'v' }, shapes), []);
  assert.match(findMissingTopLevelKeys('a.json', { k: 1 }, shapes)[0], /「k」须 string·实为 number（读点 test）/);
  assert.deepEqual(findMissingTopLevelKeys('b.json', {}, shapes), []);
});

// ── 既有重复 id 检查不受影响（回归） ──

test('findDuplicateIds 仍然工作（既有功能回归）', () => {
  assert.deepEqual(findDuplicateIds({ items: [{ id: 'a' }, { id: 'b' }] }, 'x.json'), []);
  const d = findDuplicateIds({ items: [{ id: 'a' }, { id: 'a' }] }, 'x.json');
  assert.equal(d.length, 1);
  assert.equal(d[0].value, 'a');
  assert.equal(d[0].count, 2);
});
