#!/usr/bin/env node
// 术语单一来源 lint（CLAUDE.md「约定落成机制」·收口 #224 科考队 SPEC 术语统一 + #271 尸衣者→水鬼 rename）。
//
// 背景：#224 把剧情侧旧词「穿尸者」统一到与代码/敌人库一致的单一术语。#271 把该敌人整体改名——
// 稳定 code id corpse_wearer→horror_sapien、默认中文显示名「尸衣者」→「水鬼」（英文显示 the Living Drowned）。
// 「穿尸（者/体）」与「尸衣者」均已退役，唯一现行中文术语是「水鬼」（code id: horror_sapien）。
// 但改名只改了代码/数据/散文 → 会随 session churn 再长回旧词（「散文随 churn 丢」的活样本）。
// 本门把**禁词**焊成会红的检查：任何 live 内容出现「穿尸」或「尸衣者」即红，逼回单一术语「水鬼」。
//
// #246 加第二条（现第三条）禁词：silas→Sela 连内部 id 全改名后的残留检查（藏宝贸易 SPEC §12.8 的
// 「rename 后全仓 `grep -i silas` 无残留（除 CHANGELOG 历史）」验收门机制化·§12.9 门 3）。
// 扫描面＝src + scripts（一次性 grep 会随 churn 失效——调试脚本 `_debug_silas*.ts` 这类残留
// 正是复发路径）；大小写不敏感（Silas/silas/SILAS 全罩住）。
//
// 扫描面＝live 游戏代码 + 内容 + 工具脚本（按条目 roots 各自声明）：
//   src/**/*.{ts,tsx,json}（含 data 事件/lore/npcs、engine、ui、types）
//   scenarios/**/*.json（含 _comment 开发注释·#224 残留 2 处即在此）
//   scripts/**/*.{ts,mjs}（工具/调试脚本·silas + 尸衣者 条目专用）
// 豁免：docs/（archive=历史快照不改写；spec §218 等会引用旧词解释改名·meta 引用合法）、
//       node_modules / dist / .worktrees / .git / *.d.ts、本文件自身（BANNED/ALLOW 配置必然含禁词）。
//
// 例外放行：ALLOW 白名单（'<relpath>::<禁词>'·破例逐条登记·别改 BANNED）。
//
// 在 scripts/regress.mjs 注册为 check-terminology（纯 node·与 check-protagonist-voice 同类）。
// 跑法： node scripts/check-terminology.mjs

import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve, join, relative } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const SELF = relative(ROOT, fileURLToPath(import.meta.url));

// 禁词 → 正词（单一来源）。每条自带扫描面 roots；ci=true 大小写不敏感。
// 「穿尸」是子串·一并罩住「穿尸者 / 穿尸体」等所有变体。
const BANNED = [
  { bad: '穿尸', good: '水鬼', roots: ['src', 'scenarios'], note: '与代码/敌人库 horror_sapien 对齐的单一术语（#224·目标词随 #271 改名同步更新）' },
  { bad: '尸衣者', good: '水鬼（默认显示名·code id: horror_sapien）', roots: ['src', 'scenarios', 'scripts'], note: '#271 尸衣者→水鬼 rename·稳定 code id horror_sapien' },
  { bad: 'silas', good: 'Sela（id: sela）', roots: ['src', 'scripts'], ci: true, note: '#246 改名连 id 全改·藏宝贸易 SPEC §12.8 验收门「无残留 silas」' },
  { bad: '抑菌桩', good: '抑菌装置（量词「台」不是「根」）', roots: ['src', 'scripts', 'scenarios'], note: '2026-07-25 菌势改设计 A/B 改名：洞口那台科技派留下的同类物件是叙事支点，玩家手里那件必须是同一个东西的可搬运版 ⇒ 全库统一「抑菌装置」。id 不改（item.acephalum_inhibitor）' },
  // ↓ 2026-08-07 Ch1 四 boss 俗名换轴（名册 §1/§6 批次四）：作者否掉「一色 + 一种权力形态」那套的**中国宫廷出处**
  //   （「名字和当前风格不太搭配……不需要中国宫廷风格的，那太奇怪了」），三只重取成博物学绰号。
  //   **这五条与设计简称是两回事**：`菌势 / 蜂群 / 垂帘` 仍是合法用词（设计简称层活着·名册 §3 第 3 条）⇒ **别把它们加进来**；
  //   下面这五个是**退役俗名**，换轴后在任何一层都不再合法 ⇒ 零误报，正好满足元准则「能变成会在 regress 里失败的检查就那样做」。
  //   复发路径是真的：旧名活在 CHANGELOG 与 git 历史里，下个 session 一抄就回来了（名册 §3 第 4 条推翻了 2026-07-26 那句「不加禁词」）。
  { bad: '玄青深宫', good: '玄青巢窟（the Sable Barrow）', roots: ['src', 'scripts', 'scenarios'], note: '2026-08-07 俗名换轴·退役（名册 §6 批次四）' },
  { bad: '玄青巢冢', good: '玄青巢窟（与 POI「巢窟」同字）', roots: ['src', 'scripts', 'scenarios'], note: '2026-09-02 作者拍：boss 俗名与 POI 名统一「巢窟」·「巢冢」退役（名册 §1.1）；英文 the Sable Barrow 未动' },
  { bad: '明黄胥吏', good: '蜡黄蔓生（the Sallow Creep）', roots: ['src', 'scripts', 'scenarios'], note: '2026-08-07 俗名换轴·退役（名册 §6 批次四）' },
  { bad: '苍白垂帘', good: '苍白垂幕（the Pallid Veil·英文不变·中文只换一个字摘掉「垂帘听政」）', roots: ['src', 'scripts', 'scenarios'], note: '2026-08-07 俗名换轴·退役。⚠ 设计简称「垂帘」单独出现是合法的（zone/SPEC/注释都在用），本条只禁四字全称' },
  { bad: 'Sable Court', good: 'the Sable Barrow', roots: ['src', 'scripts', 'scenarios'], ci: true, note: '2026-08-07 俗名换轴·退役（barrow ＝兽穴 × 坟丘·原对中文「巢冢」两义·2026-09-02 中文改「巢窟」后英文暂未动）' },
  { bad: 'Saffron Clerk', good: 'the Sallow Creep', roots: ['src', 'scripts', 'scenarios'], ci: true, note: '2026-08-07 俗名换轴·退役（子串·一并罩住 Clerks）' },
];

// 例外放行（破例逐条登记·别动 BANNED）。
const ALLOW = new Set([
  // check-weekend-base.mjs 档头/报错文案拿「#246 silas→Sela」当 rename 类改动的事件例子——
  // 引用改名事件本身的 meta 引用（同 docs/spec 解释改名的豁免逻辑），非残留。
  'scripts/check-weekend-base.mjs::silas',
]);
// ⚠ **别再往 ALLOW 里加「文件::词」豁免来放行 meta 说明**（2026-07-25 复审）：判定粒度是**整个文件**
//（下方 `ALLOW.has(`${rel}::${bad}`)`）——一条豁免会连该文件里将来真写进 `name` / `description` 的旧称
// 一起放过，而守玩家可见文案正是这门的全部价值。解释改名本身的散文写进 `docs/spec/`（不在扫描面）。
// 上面 check-weekend-base 那条留着是因为它是**门自己的报错文案**在举 rename 的例子，没有玩家可见字段。

const EXT = /\.(ts|tsx|json|mjs)$/;
const SKIP_DIR = new Set(['node_modules', 'dist', '.worktrees', '.git']);

const files = [];
function walk(dir, root) {
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    if (SKIP_DIR.has(name)) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, root);
    else if (EXT.test(name) && !name.endsWith('.d.ts')) files.push({ full, root });
  }
}
const SCAN_ROOTS = [...new Set(BANNED.flatMap((b) => b.roots))];
for (const r of SCAN_ROOTS) walk(resolve(ROOT, r), r);
files.sort((a, b) => a.full.localeCompare(b.full));

const violations = [];
let scanned = 0;
for (const { full, root } of files) {
  const rel = relative(ROOT, full);
  if (rel === SELF) continue; // 自扫豁免：本文件的 BANNED/ALLOW 配置必然含禁词
  scanned++;
  const text = readFileSync(full, 'utf-8');
  for (const { bad, good, note, roots, ci } of BANNED) {
    if (!roots.includes(root)) continue;
    const hay = ci ? text.toLowerCase() : text;
    const needle = ci ? bad.toLowerCase() : bad;
    if (hay.includes(needle) && !ALLOW.has(`${rel}::${bad}`)) {
      const lineNo = hay.split('\n').findIndex((l) => l.includes(needle)) + 1;
      violations.push(`${rel}:${lineNo}\n      含禁词「${bad}」${ci ? '（大小写不敏感）' : ''}→ 应作「${good}」（${note}）`);
    }
  }
}

if (violations.length) {
  console.error('✘ 术语单一来源：live 内容（src/scenarios/scripts）出现禁词\n');
  for (const v of violations) console.error(`  ${v}`);
  console.error(
    `\n共 ${violations.length} 处。单一来源＝scripts/check-terminology.mjs BANNED + 剧情/科考队/藏宝贸易 SPEC；` +
      `\n破例登记 ALLOW（别改 BANNED）。docs/ 不在扫描面（archive 历史 / spec meta 引用合法）。`,
  );
  process.exit(1);
}

console.log(
  `✓ 术语单一来源：扫 ${scanned} 个 src/scenarios/scripts 文件·${BANNED.length} 条禁词零命中` +
    `（穿尸→水鬼 #224·尸衣者→水鬼 #271·silas→Sela #246·抑菌桩→抑菌装置·Ch1 四 boss 退役俗名 ×5 2026-08-07·巢冢→巢窟 2026-09-02）`,
);
process.exit(0);
