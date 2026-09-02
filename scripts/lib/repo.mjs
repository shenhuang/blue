// scripts/lib/repo.mjs — check-* 门共用的仓库访问原语（单点真相·纯 node·零 TS 依赖）。
//
// 背景（2026-09-02 结构审计）：46 条 check-*.mjs 里 43 条各自手抄 `__dirname/ROOT`、11 份递归 walker
// （其中 3 份逐字节相同）、11 份 `readJson`、9 份「读 src/data/events 目录 + 归一 events 数组」、
// 26 份结尾报错块（子弹符号还各不相同）。新门是本项目的主机制，每条便宜一点很值——照
// lib/{args,env,glob} 的先例收成单点：改仓库布局（数据目录搬家 / 跳过目录）只动这一处。
//
// 约定：
//   - 路径原语全部返回**绝对路径**；`rel(abs)` 转回相对 ROOT 的 posix 相对路径（报错用）。
//   - 纯函数 + 常量，import 时零副作用（不读文件、不 exit），便于 node:test 单测（见 __tests__/repo.test.mjs）。
//   - 报错尾 `report()` 只负责「打印 + 退出码」，措辞由各门自带（门是给人读的，文案别被 lib 抹平）。

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative, resolve } from 'node:path';

/** 仓库根（scripts/lib/ 的上两级）。 */
export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const SRC = join(ROOT, 'src');
export const DATA = join(SRC, 'data');
export const EVENTS_DIR = join(DATA, 'events');
export const ENEMIES_DIR = join(DATA, 'enemies');
export const NPCS_DIR = join(DATA, 'npcs');
export const SCENARIOS_DIR = join(ROOT, 'scenarios');
export const DOCS_DIR = join(ROOT, 'docs');

/** 递归 walk 默认跳过的目录名（与各门此前手抄的 SKIP_DIR 一致）。 */
export const SKIP_DIRS = new Set(['node_modules', 'dist', '.worktrees', '.git', 'screenshots', '_to_delete']);

/** 相对 ROOT 的 posix 路径（报错行用；Windows 也不会出反斜杠）。 */
export function rel(abs) {
  return relative(ROOT, abs).split('\\').join('/');
}

/**
 * 递归收集文件（绝对路径·按 localeCompare 稳定排序·目录不存在返回 []）。
 * @param {string} dir 起点（绝对路径）
 * @param {{ ext?: RegExp, skip?: Set<string>, keepDts?: boolean }} [opts]
 *   ext：文件名过滤（默认 .ts/.tsx/.mjs/.json）；skip：跳过的目录名集合（默认 SKIP_DIRS）；
 *   keepDts：默认剔除 *.d.ts。
 */
export function walk(dir, opts = {}) {
  const ext = opts.ext ?? /\.(ts|tsx|mjs|json)$/;
  const skip = opts.skip ?? SKIP_DIRS;
  const out = [];
  (function rec(d) {
    if (!existsSync(d)) return;
    for (const name of readdirSync(d)) {
      if (skip.has(name)) continue;
      const full = join(d, name);
      if (statSync(full).isDirectory()) rec(full);
      else if (ext.test(name) && (opts.keepDts || !name.endsWith('.d.ts'))) out.push(full);
    }
  })(dir);
  return out.sort((a, b) => a.localeCompare(b));
}

/** 读文本（rel 相对 ROOT 或绝对路径皆可）。 */
export function readText(p) {
  return readFileSync(resolve(ROOT, p), 'utf-8');
}

/** 读 JSON（rel 相对 ROOT 或绝对路径皆可）。解析失败时把路径带进错误信息。 */
export function readJson(p) {
  const abs = resolve(ROOT, p);
  try {
    return JSON.parse(readFileSync(abs, 'utf-8'));
  } catch (e) {
    throw new Error(`readJson(${rel(abs)}): ${e.message}`);
  }
}

/** 目录下直接子级 *.json 文件名（排序·目录不存在返回 []）。 */
export function listJsonNames(dirAbs) {
  if (!existsSync(dirAbs)) return [];
  return readdirSync(dirAbs)
    .filter((n) => n.endsWith('.json'))
    .sort();
}

/**
 * 事件文件形状归一：`[...]` 或 `{ events: [...] }` 都返回事件数组（此前 6 门各抄一份的那句）。
 * @returns {any[]}
 */
export function eventsOf(parsed) {
  if (Array.isArray(parsed)) return parsed;
  return parsed?.events ?? [];
}

/**
 * 读 src/data/events 下全部事件文件。
 * @returns {{ file: string, name: string, parsed: any, events: any[] }[]}  file＝相对 ROOT 的 posix 路径
 */
export function loadEventFiles() {
  return listJsonNames(EVENTS_DIR).map((name) => {
    const parsed = readJson(join(EVENTS_DIR, name));
    return { file: `src/data/events/${name}`, name, parsed, events: eventsOf(parsed) };
  });
}

/**
 * 读 src/data/enemies 下全部敌人文件（跳过 registry.generated.ts）。
 * @returns {{ file: string, name: string, parsed: any, enemies: any[], combatEncounters: any[] }[]}
 */
export function loadEnemyFiles() {
  return listJsonNames(ENEMIES_DIR).map((name) => {
    const parsed = readJson(join(ENEMIES_DIR, name));
    return {
      file: `src/data/enemies/${name}`,
      name,
      parsed,
      enemies: parsed?.enemies ?? [],
      combatEncounters: parsed?.combatEncounters ?? [],
    };
  });
}

/**
 * 统一报错尾：有 failures → stderr 打印 header + 每条 `  - item` + footer，退出 1；否则 stdout 打印 ok，退出 0。
 * 只管打印与退出码，措辞由门自带。`exit:false` 时返回退出码而不真退出（单测用）。
 * `gap`（默认 true）＝header 后、footer 前各空一行（「✘ 门名\n\n  · 条目\n\n共 N 处」那一派的排版）；
 * `gap:false`＝header / footer 原样打印、不补空行（「✗ check-xxx 失败：」紧接子弹那一派——footer 自带前导 \n 即可）。
 * 两派都是各门既有的输出形状，迁进来时逐字不变（有人肉眼读这些输出）。
 * @param {{ failures: string[], header?: string, footer?: string, ok?: string, bullet?: string, exit?: boolean, gap?: boolean }} r
 * @returns {number} 退出码（exit:false 时）
 */
export function report(r) {
  const failures = r.failures ?? [];
  const bullet = r.bullet ?? '  - ';
  const doExit = r.exit !== false;
  const gap = r.gap !== false;
  if (failures.length) {
    if (r.header) console.error(gap ? r.header + '\n' : r.header);
    for (const f of failures) console.error(bullet + f);
    if (r.footer) console.error(gap ? '\n' + r.footer : r.footer);
    if (doExit) process.exit(1);
    return 1;
  }
  if (r.ok) console.log(r.ok);
  if (doExit) process.exit(0);
  return 0;
}
