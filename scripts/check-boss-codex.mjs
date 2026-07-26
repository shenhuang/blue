#!/usr/bin/env node
// 图鉴「整体条目」门（纯 node·2026-07-26·CHANGELOG #340）。
//
// 守四条（照 scripts/check-enemy-refs.mjs 门 b「建被引用集 Set + 逐条 .has()」的硬门写法·
// 四只 boss 成员数固定、无历史包袱 ⇒ 不上 check-lore-refs 那种棘轮）：
//   ① `entries[].id` ⊆ BOSS_IDS（engine/bossDefeat.ts 的四选一）且不重复
//   ② `memberIds` 里每个 id 都是**真实存在**的 enemy defId（src/data/enemies/*.json 全集）
//   ③ `overview` / `defeatedNote` **不许空**——挡「结构先落地、文案留 TODO」那种半成品上线
//      （作者现场拍文案是 B3 的约定·门把它焊成会红的检查）
//   ④ `BOSS_CAPSTONE_DEF_ID` 里非 null 的 capstone 也必须是真实存在的 enemy defId
//      （bossDefeat.ts 是纯叶子、运行期不回查注册表 ⇒ 这条只能静态守）
//
// ⚠ 不守「四只都要有条目」——将来加第五只 boss 时先落机制、后补图鉴是允许的顺序；
//    但**已登记的条目必须完整**（③）。

import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const errors = [];

// ── 敌人 id 全集（被引用侧）────────────────────────────────────
const ENEMIES_DIR = join(ROOT, 'src', 'data', 'enemies');
const enemyIds = new Set();
for (const f of readdirSync(ENEMIES_DIR).filter((f) => f.endsWith('.json'))) {
  const data = JSON.parse(readFileSync(join(ENEMIES_DIR, f), 'utf8'));
  for (const e of data.enemies ?? []) enemyIds.add(e.id);
}

// ── BOSS_IDS / BOSS_CAPSTONE_DEF_ID（源文件正则抽取·避免为一个门起 tsx）──
const defeatSrc = readFileSync(join(ROOT, 'src', 'engine', 'bossDefeat.ts'), 'utf8');
const idsMatch = defeatSrc.match(/export const BOSS_IDS = \[([^\]]*)\] as const;/);
if (!idsMatch) {
  errors.push('[shape] engine/bossDefeat.ts 里找不到 `export const BOSS_IDS = [...] as const;`——门失去锚点，改了那行请同批改本脚本');
}
const bossIds = new Set(
  (idsMatch?.[1] ?? '').split(',').map((s) => s.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean),
);

const capstoneBlock = defeatSrc.match(/BOSS_CAPSTONE_DEF_ID: Record<BossId, string \| null> = \{([\s\S]*?)\n\};/);
if (!capstoneBlock) {
  errors.push('[shape] engine/bossDefeat.ts 里找不到 BOSS_CAPSTONE_DEF_ID 表——同上');
}
for (const line of (capstoneBlock?.[1] ?? '').split('\n')) {
  const m = line.match(/^\s*(\w+):\s*(?:'([^']*)'|null)/);
  if (!m) continue;
  const [, bossId, defId] = m;
  if (!bossIds.has(bossId)) {
    errors.push(`[capstone] BOSS_CAPSTONE_DEF_ID 里的 ${bossId} 不在 BOSS_IDS 里`);
  }
  if (defId && !enemyIds.has(defId)) {
    errors.push(`[capstone] ${bossId} 的 capstone defId=${defId} 不存在于 src/data/enemies/*.json`);
  }
}

// ── 条目表 ────────────────────────────────────────────────────
const codex = JSON.parse(readFileSync(join(ROOT, 'src', 'data', 'boss_codex.json'), 'utf8'));
const seenIds = new Set();
for (const e of codex.entries ?? []) {
  const where = `boss_codex.json entry ${e.id ?? '(无 id)'}`;
  // ①
  if (!bossIds.has(e.id)) {
    errors.push(`[id] ${where} 的 id 不在 BOSS_IDS（${[...bossIds].join(' / ')}）里`);
  }
  if (seenIds.has(e.id)) errors.push(`[id] ${where} 重复登记`);
  seenIds.add(e.id);
  // ②
  if (!Array.isArray(e.memberIds) || e.memberIds.length === 0) {
    errors.push(`[member] ${where} 的 memberIds 为空——整体条目至少要收一个成员`);
  }
  for (const m of e.memberIds ?? []) {
    if (!enemyIds.has(m)) {
      errors.push(`[member] ${where} 引用了不存在的 enemy defId=${m}`);
    }
  }
  // ③
  for (const field of ['name', 'nameEn', 'overview', 'defeatedNote']) {
    if (typeof e[field] !== 'string' || e[field].trim() === '') {
      errors.push(
        `[text] ${where} 的 ${field} 为空——图鉴文案由作者现场拍（不许留 TODO 占位上线）`,
      );
    }
  }
}

if (errors.length > 0) {
  console.error('✗ check-boss-codex 失败：');
  for (const e of errors) console.error('  ' + e);
  process.exit(1);
}
console.log(
  `✓ check-boss-codex：${codex.entries.length} 条整体条目 · id ⊆ BOSS_IDS · 成员 id 全部在册 · 文案无空栏`,
);
