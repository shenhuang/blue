// check-boundaries 规则十二「engine 内无 import 环」的纯逻辑单测（node:test·由 run-tooling-tests.mjs 自动发现）。
//
// 为什么补这份（regress 里已有 check-boundaries 任务跑真实 src/engine，为什么还不够）：集成任务只能证明
// 「当前 engine 没有环」——如果 Tarjan 写错（比如漏回填 low、或把 size 1 的分量误当环），只要眼下真图碰巧无环，
// 门就静默失去牙齿。这里用合成小图把每一种形状钉死：无环放行 / 2 环 / 12 节点 1 环（＝拆环前 combat 那块的形状）
// / 自环也算（写清了的语义）/ 图外目标忽略 / 输出确定 / 深链不爆栈；再加 stripComments 的两个实测坑
// （行注释里的 glob 不是块注释开头；字符串里的 `//` 不是注释）。
//
// 纯函数住 scripts/lib/import-cycles.mjs（门本身是「import 即跑 + process.exit」的顶层脚本，单测不 import 它）。

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findImportCycles, stripComments } from '../lib/import-cycles.mjs';

const graph = (obj) => new Map(Object.entries(obj));

test('无环（DAG）→ 空数组', () => {
  const g = graph({ core: [], hookA: ['core'], hookB: ['core', 'hookA'], orchestrator: ['hookA', 'hookB', 'core'] });
  assert.deepEqual(findImportCycles(g), []);
});

test('两文件互引 → 一个 2 成员环 + 具体环路 a → b → a', () => {
  const g = graph({ a: ['b'], b: ['a'], leaf: [] });
  const cycles = findImportCycles(g);
  assert.equal(cycles.length, 1);
  assert.deepEqual(cycles[0].members, ['a', 'b']);
  assert.deepEqual(cycles[0].path, ['a', 'b', 'a']);
});

test('12 节点一块强连通分量（拆环前 combat 的形状：编排层 import 全部钩子·钩子各自回引编排层）→ 恰好一个 12 成员环', () => {
  const hooks = ['affixes', 'flee', 'mechanics', 'scarlet', 'turnend', 'veil-organs', 'veil', 'warren', 'scarlet-hunt', 'stalker', 'veil-run'];
  const g = new Map();
  g.set('combat', [...hooks, 'state']);
  for (const h of hooks) g.set(h, ['combat']);
  g.set('state', []);
  const cycles = findImportCycles(g);
  assert.equal(cycles.length, 1);
  assert.equal(cycles[0].members.length, 12);
  assert.deepEqual(cycles[0].members, [...hooks, 'combat'].sort());
  // 环路首尾同一节点、每一步都是真实的边
  const p = cycles[0].path;
  assert.equal(p[0], p[p.length - 1]);
  for (let i = 0; i + 1 < p.length; i++) assert.ok(g.get(p[i]).includes(p[i + 1]), `${p[i]} → ${p[i + 1]} 须是图上的边`);
  // 分层修完（钩子改依赖 core、编排层不被回引）→ 绿
  const fixed = new Map();
  fixed.set('core', ['state']);
  fixed.set('state', []);
  for (const h of hooks) fixed.set(h, ['core']);
  fixed.set('combat', [...hooks, 'core', 'state']);
  assert.deepEqual(findImportCycles(fixed), []);
});

test('自环也算环（size 1 但有自边）·无自边的单节点不算', () => {
  const g = graph({ self: ['self', 'leaf'], leaf: [] });
  const cycles = findImportCycles(g);
  assert.equal(cycles.length, 1);
  assert.deepEqual(cycles[0].members, ['self']);
  assert.deepEqual(cycles[0].path, ['self', 'self']);
});

test('指向图外节点的边忽略·重复边无妨', () => {
  const g = graph({ a: ['@/types', 'react', 'b', 'b'], b: ['../ui/x', 'a'] });
  const cycles = findImportCycles(g);
  assert.equal(cycles.length, 1);
  assert.deepEqual(cycles[0].members, ['a', 'b']);
});

test('多个独立环各报一条·顺序按首成员字典序·members 排序', () => {
  const g = graph({ z: ['y'], y: ['z'], b: ['a'], a: ['b'], m: ['a', 'z'] });
  const cycles = findImportCycles(g);
  assert.deepEqual(cycles.map((c) => c.members), [['a', 'b'], ['y', 'z']]);
});

test('大环里的 path 是最短环路，不是整圈', () => {
  // a→b→c→d→a 一整圈，另加一条 b→a 捷径：分量 4 成员，从 a 出发最短环路是 a→b→a
  const g = graph({ a: ['b'], b: ['c', 'a'], c: ['d'], d: ['a'] });
  const cycles = findImportCycles(g);
  assert.deepEqual(cycles[0].members, ['a', 'b', 'c', 'd']);
  assert.deepEqual(cycles[0].path, ['a', 'b', 'a']);
});

test('深链（1e4 节点）不爆栈——Tarjan 是迭代式', () => {
  const g = new Map();
  const N = 10000;
  for (let i = 0; i < N; i++) g.set(`n${i}`, i + 1 < N ? [`n${i + 1}`] : []);
  assert.deepEqual(findImportCycles(g), []);
  g.get(`n${N - 1}`).push('n0'); // 首尾相接 → 一个 N 成员环
  const cycles = findImportCycles(g);
  assert.equal(cycles.length, 1);
  assert.equal(cycles[0].members.length, N);
});

// ── stripComments（喂 import 扫描前的剥注释·两个实测坑）──
test('stripComments：行注释里的 glob `x/*.json` 不是块注释开头（拆环前实测把 3 个文件的 import 整段吃掉）', () => {
  const src = [
    "// 既有 `scenarios/combat/*.json` 那 53 条 baseline",
    "import { a } from './a';",
    '/** 块注释 */',
    "import type { B } from './b'; // 别再 `from './combat'`",
  ].join('\n');
  const out = stripComments(src);
  assert.ok(out.includes("from './a'"));
  assert.ok(out.includes("from './b'"));
  assert.ok(!out.includes("from './combat'"), '行注释里的反例不得残留');
  assert.ok(!out.includes('块注释'));
  assert.equal(out.split('\n').length, src.split('\n').length, '换行保留·行号不变');
});

test('stripComments：字符串里的 `//` `/*` 不是注释；`/* see http://x */` 块正常闭合', () => {
  const src = "const u = 'http://x/*y'; /* see http://z */ import { c } from './c';";
  const out = stripComments(src);
  assert.ok(out.includes("'http://x/*y'"));
  assert.ok(!out.includes('see http'));
  assert.ok(out.includes("from './c'"));
});
