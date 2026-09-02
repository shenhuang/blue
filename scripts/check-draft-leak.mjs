#!/usr/bin/env node
// 事件文案草稿标记泄漏门（CLAUDE.md「约定落成机制」）。
//
// 背景：[待过稿]＝作者「文案待过稿」草稿标记·本应只留在未上线内容。却漏进了 ch1 可达的事件选项 label
// （wreck_graveyard 三处·playtest 报告⑤：「找栅条边上松动的铆钉，硬掰一条缝（体力检定）[待过稿]」对玩家可见）。
// 本门把「事件 JSON 的玩家可见字段不得带草稿标记」焊成会红的检查。
//
// 扫描面：src/data/events/**/*.json 的玩家可见字段（label/text/body/title/blurb/description/name/prompt）。
// 豁免：_doc / _comment 开发注释字段（合法草稿登记处）；敌人库 src/data/enemies/ **不在**扫描面——
//       那批 [待过稿] 是未上线 boss/复杂敌人的有意草稿（boss_enemy_design）·上线时再清。
// 跑法：node scripts/check-draft-leak.mjs
import { EVENTS_DIR, readText, rel, report, walk } from './lib/repo.mjs';

const MARKERS = ['[待过稿]']; // 仅罩明确草稿标记·别误伤正文/_doc 里的「占位」等普通词
const PLAYER_FIELDS = new Set(['label', 'text', 'body', 'title', 'blurb', 'description', 'name', 'prompt']);

// src/data/events/**/*.json（递归·现状扁平·预留子目录）。逐行扫原文（不 JSON.parse）：要的是行号 + 该行的 key。
const files = walk(EVENTS_DIR, { ext: /\.json$/ });

const violations = [];
let scanned = 0;
for (const full of files) {
  scanned++;
  const relPath = rel(full);
  const lines = readText(full).split('\n');
  lines.forEach((line, i) => {
    if (!MARKERS.some((m) => line.includes(m))) return;
    const keyMatch = line.match(/^\s*"([^"]+)"\s*:/);
    const key = keyMatch ? keyMatch[1] : '';
    if (PLAYER_FIELDS.has(key)) {
      violations.push(
        `${relPath}:${i + 1}\n      玩家可见字段「${key}」含草稿标记 [待过稿] → 上线前去掉（或把内容移出可达范围）`,
      );
    }
  });
}

report({
  failures: violations,
  bullet: '  ',
  header: '✘ 文案草稿泄漏门：事件 JSON 的玩家可见字段出现 [待过稿]',
  footer: '修：去掉 [待过稿]（文案定稿）。开发草稿登记请用 _doc 字段；敌人库未上线草稿不在本门扫描面。',
  ok: `✓ 文案草稿泄漏门：扫 ${scanned} 个 src/data/events JSON·玩家可见字段零 [待过稿]`,
});
