// scripts/lib/repo.mjs 单测（node:test·纯函数部分 + 对真实仓库的最小 smoke）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, SRC, DATA, EVENTS_DIR, ENEMIES_DIR, rel, walk, eventsOf, readJson, listJsonNames, loadEventFiles, loadEnemyFiles, report } from '../lib/repo.mjs';

test('ROOT 指向仓库根（有 package.json + src/）', () => {
  assert.ok(existsSync(join(ROOT, 'package.json')));
  assert.equal(SRC, join(ROOT, 'src'));
  assert.equal(DATA, join(ROOT, 'src', 'data'));
  assert.equal(EVENTS_DIR, join(DATA, 'events'));
  assert.equal(ENEMIES_DIR, join(DATA, 'enemies'));
});

test('rel 返回相对 ROOT 的 posix 路径', () => {
  assert.equal(rel(join(ROOT, 'src', 'data', 'items.json')), 'src/data/items.json');
});

test('eventsOf 归一两种事件文件形状', () => {
  assert.deepEqual(eventsOf([{ id: 'a' }]), [{ id: 'a' }]);
  assert.deepEqual(eventsOf({ events: [{ id: 'b' }] }), [{ id: 'b' }]);
  assert.deepEqual(eventsOf({}), []);
  assert.deepEqual(eventsOf(null), []);
});

test('walk：排序稳定、默认剔 .d.ts、不存在目录返回空', () => {
  const files = walk(join(SRC, 'engine'), { ext: /\.ts$/ });
  assert.ok(files.length > 10);
  const sorted = [...files].sort((a, b) => a.localeCompare(b));
  assert.deepEqual(files, sorted);
  assert.ok(files.every((f) => !f.endsWith('.d.ts')));
  assert.deepEqual(walk(join(ROOT, 'no-such-dir')), []);
});

test('readJson / listJsonNames / loadEventFiles / loadEnemyFiles 对真实数据可用', () => {
  const items = readJson('src/data/items.json');
  assert.ok(Array.isArray(items.items));
  assert.throws(() => readJson('src/data/no-such.json'), /readJson\(src\/data\/no-such\.json\)/);
  assert.ok(listJsonNames(ENEMIES_DIR).every((n) => n.endsWith('.json')));
  const evs = loadEventFiles();
  assert.ok(evs.length > 0);
  assert.ok(evs.every((e) => e.file.startsWith('src/data/events/') && Array.isArray(e.events)));
  const ens = loadEnemyFiles();
  assert.ok(ens.length > 0);
  assert.ok(ens.every((e) => Array.isArray(e.enemies) && Array.isArray(e.combatEncounters)));
});

test('report：exit:false 时只返回退出码', () => {
  const origErr = console.error;
  const origLog = console.log;
  const errLines = [];
  const logLines = [];
  console.error = (s) => errLines.push(String(s));
  console.log = (s) => logLines.push(String(s));
  try {
    assert.equal(report({ failures: [], ok: '✓ ok', exit: false }), 0);
    assert.deepEqual(logLines, ['✓ ok']);
    assert.equal(report({ failures: ['x', 'y'], header: 'H', footer: 'F', bullet: '  · ', exit: false }), 1);
    assert.deepEqual(errLines, ['H\n', '  · x', '  · y', '\nF']);
    // gap:false：header / footer 原样打印（「✗ check-xxx 失败：」紧接子弹那一派·footer 自带前导 \n）。
    errLines.length = 0;
    assert.equal(report({ failures: ['z'], header: 'H2', footer: '\nF2', gap: false, exit: false }), 1);
    assert.deepEqual(errLines, ['H2', '  - z', '\nF2']);
  } finally {
    console.error = origErr;
    console.log = origLog;
  }
});
