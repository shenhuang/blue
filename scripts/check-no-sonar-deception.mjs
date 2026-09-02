#!/usr/bin/env node
// 声呐欺骗拆干净门（感知重做 SPEC §6·docs/spec/深海回响_感知重做_SPEC.md）。
//
// 背景：感知重做把「声呐不可信 / 深度驱动欺骗 / 低 san 声呐幻觉」整套删除——声呐＝诚实远场侦察、
// 永不撒谎；欺骗全部移交低理智轴（§2.2/§2.3/§3）。本门把「拆干净」焊成会红的检查：src/ 里任何一个被拆
// 符号残留即红，防它随 session churn 悄悄爬回来（CLAUDE.md「约定落成机制、别靠散文」）。
//
// 扫描面＝src/**/*.{ts,tsx,json}（live 引擎/UI/类型/数据）。豁免：docs/（spec 会引用旧符号解释拆除·meta 合法）、
// node_modules / dist / .worktrees / .git / *.d.ts、本文件自身（BANNED 配置必然含这些串）。
//
// 在 scripts/regress.mjs 注册为 check-no-sonar-deception（纯 node·与 check-terminology / check-boundaries 同类）。
// 跑法： node scripts/check-no-sonar-deception.mjs

import { fileURLToPath } from 'node:url';
import { SRC, readText, rel, report, walk } from './lib/repo.mjs';

const SELF = rel(fileURLToPath(import.meta.url));

// 被拆符号（SPEC §6 清单·单一来源）。任一在 src 出现即红。
const BANNED = [
  'spoofsSonar',
  'evadesSonar',
  'sonarReturn',
  'sonarDeception',
  'sonarPhantoms',
  'applySonarDeception',
  'effectiveFalseEchoSanity',
  'nodeSonarView',
];

// 扫描面 src/**/*.{ts,tsx,json}·剔 *.d.ts·跳过目录见 lib/repo SKIP_DIRS。
const files = walk(SRC, { ext: /\.(ts|tsx|json)$/ });

const violations = [];
let scanned = 0;
for (const full of files) {
  const relPath = rel(full);
  if (relPath === SELF) continue; // 自扫豁免（本文件 BANNED 配置必然含禁词）
  scanned++;
  const lines = readText(full).split('\n');
  for (let i = 0; i < lines.length; i++) {
    for (const bad of BANNED) {
      if (lines[i].includes(bad)) {
        violations.push(`${relPath}:${i + 1}\n      含已拆声呐欺骗符号「${bad}」（感知重做 SPEC §3/§6·声呐诚实·欺骗移交低理智轴）`);
      }
    }
  }
}

report({
  failures: violations,
  bullet: '  ',
  header: '✘ 声呐欺骗拆干净门：src 里出现已拆的声呐欺骗符号',
  footer:
    `共 ${violations.length} 处。这些符号已随感知重做删除（声呐＝诚实远场侦察·欺骗只剩低理智轴·` +
    `\nSPEC §2.2/§2.3/§3）。单一来源＝scripts/check-no-sonar-deception.mjs BANNED。docs/ 不在扫描面（spec meta 引用合法）。`,
  ok: `✓ 声呐欺骗拆干净门：扫 ${scanned} 个 src 文件·零残留（${BANNED.join(' / ')}）`,
});
