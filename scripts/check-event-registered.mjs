#!/usr/bin/env node
// 事件注册门（机制化 quirk #260：新事件 JSON 若未接进 engine/zones.ts 的 EVENT_DB，
// getEventById 会静默返回 undefined → 运行时呈现「[事件未找到]」，此前没有任何静态检查能拦住）。
//
// 背景（CHANGELOG #312·2026-07-17）：猩红暴君 boss 落点车道新增 src/data/events/scarlet.json，
// 一度漏了在 engine/zones.ts 里 import + 循环注册进 EVENT_DB 这一步——事件本身写得好好的、id 也
// 没拼错，但 EVENT_DB 里压根没有它，运行时 getEventById('story.scarlet_tyrant_encounter') 只会
// 拿到 undefined。这类 bug 没有任何 TS 类型错误（JSON import 类型独立于是否被消费）、没有 JSON
// 解析错误（check-data-schema.mjs 管不到「漏注册」，只管「解析失败/id 重复」）、也不是 poiId/DC
// 标注一类内容错（check-event-poi.mjs / check-event-dc.mjs 管不到）——纯粹是「作者忘了接线」的
// 静默死链，只有 playthrough 真的跑到那条事件时才会现形。本门把「JSON 里定义的事件 id ⊆ 已注册
// 进 EVENT_DB 的 id」焊成会红的检查（CLAUDE.md「能进 regress 的门优先」）。
//
// 判定方式（2026-09-02 起·直接问引擎）：
//   1. 结构化扫 src/data/events/**/*.json（JSON.parse，不做文本匹配）拿到「JSON 里实际定义了
//      哪些事件 id」——ground truth。
//   2. 对每个 id 调 engine/zones.ts::getEventById(id)（EVENT_DB 的唯一读口·运行时同一条路）——取不到
//      即漏注册。方向只有 JSON→EVENT_DB 一路——不反查 EVENT_DB 有没有 JSON 之外混进来的东西（不是本门
//      要管的失败模式）。
//   此前本门靠正则从 zones.ts 源码抠 `import … from '@/data/events/x.json'` + `for (const e of
//   (x.events …)) EVENT_DB.set(e.id, e)` 这两种**具体拼法**，档头曾明示「只认当前拼法」的耦合：注册逻辑
//   换个形状（helper / spread / 别的别名）就对全部事件文件误报。改成 import 引擎后注册怎么写都行，门只看
//   结果——语义更强（走的就是运行时那条读路）、更不脆（不依赖源码拼法）。为何不索性 `import.meta.glob`
//   自动装载 EVENT_DB（从根上让漏注册不可能发生）：引擎同码要跑 Vite（游戏）与 tsx（playthrough/脚本）两栈，
//   `import.meta.glob` 只有 Vite 转换认得、tsx/node 不认，会炸测试栈——quirk #260 原文已排除此路。
//
// 范围之外（其它门已经管，不重复；CLAUDE.md「保持范围小」）：
//   - JSON 语法错误 / 事件 id 集合内部重复 → check-data-schema.mjs（src/data + scenarios 全量）。
//   - poiId 是否命中真实 POI → check-event-poi.mjs。
//   - check.{stat,dc} 与 label 标注是否一致 → check-event-dc.mjs。
//
// 在 scripts/regress.mjs 注册为 check-event-registered 任务（走 tsx：import 引擎·沙箱需 ESBUILD_BINARY_PATH·
// 见 blue_regress_sandbox）。
//
// 跑法： npx tsx scripts/check-event-registered.mjs

import { EVENT_DB, getEventById } from '../src/engine/zones.ts';
import { EVENTS_DIR, eventsOf, readJson, rel, report, walk } from './lib/repo.mjs';

// ── 步骤 1：ground truth —— JSON 里实际定义的事件 id ──
// 递归 src/data/events/**/*.json（现状扁平·预留子目录）；目录不存在 → 空集放行（quirk #260 原文）。
// parse 失败 → 该文件算空（语法错误自有 check-data-schema.mjs 拦，这里不重复报）。
const eventFiles = walk(EVENTS_DIR, { ext: /\.json$/ });
const definedIds = new Map(); // id → 相对路径（首次出现；重复 id 的检测归 check-data-schema.mjs 管）
for (const file of eventFiles) {
  let parsed;
  try {
    parsed = readJson(file);
  } catch {
    continue;
  }
  for (const e of eventsOf(parsed)) {
    if (typeof e?.id !== 'string') continue;
    if (!definedIds.has(e.id)) definedIds.set(e.id, rel(file));
  }
}

// ── 步骤 2：逐 id 问引擎 ──
const missing = [];
for (const [id, file] of definedIds) {
  if (!getEventById(id)) missing.push({ id, file });
}

report({
  failures: missing.map((v) => `${v.file} → "${v.id}"`),
  bullet: '  ',
  header: '✘ 事件注册门被破坏：以下事件在 src/data/events JSON 里定义，但未接进 engine/zones.ts 的 EVENT_DB',
  footer:
    `共 ${missing.length} 处。getEventById(id) 会返回 undefined，运行时静默呈现「[事件未找到]」（quirk #260）。` +
    '\n补法：在 engine/zones.ts 顶部 import 该 JSON 文件，再加一行注册（对齐现有写法）：' +
    '\n  for (const e of (<localName>.events as DiveEvent[])) EVENT_DB.set(e.id, e);\n',
  ok:
    `✓ 事件注册门：src/data/events 下 ${eventFiles.length} 个文件 · ${definedIds.size} 个事件 id，` +
    `全部能经 getEventById 从 engine/zones.ts 的 EVENT_DB（共 ${EVENT_DB.size} 条）取到。`,
});
