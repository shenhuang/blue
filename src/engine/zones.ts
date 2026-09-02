// Zone 注册表 + 事件池加载
// 所有事件 JSON 在此被合并成一个全局 EVENT_DB；mapgen 从中按 tag/depth 抽取

import type { DiveEvent, Outcome, ZoneDef, ZoneTag } from '@/types';
import qaFixtureEvents from '@/data/events/qa_fixture.json';
import scarletEvents from '@/data/events/scarlet.json';
import acephalumEvents from '@/data/events/acephalum.json';
import zonesData from '@/data/zones.json';

// 白板（2026-07-12·开放水域 + tutorial/ch1 主线整删，续·洞穴内容整删）：tutorial/ch1 主线事件 + reef/
// midwater/vent/rocky_slope 开阔海域事件 + 27 条真实洞穴 zone（含最后存活的 blue_caves 2 条
// poiId 内容）+ zone.the_deep_gate 全部删除；zones.json 仅剩 zone.warren + 3 条 maze 朝向 QA 夹具
// （horizontal_test/vertical_test/serpentine_test）。开放水域与主线内容由作者未来重写（见 docs/QUIRKS +
// docs/HANDOFF）。引擎（mapgen/事件池/EVENT_DB 装载）不变——机制留、只是暂无叙事数据可抽；
// 洞穴/持久洞入口机制留、内容空。EVENT_DB 现只装 events/qa_fixture.json 一条非叙事 QA 夹具事件
// （见该文件头注）——纯为不让 EventView/事件统计/揭示归因等既有 regress 覆盖随内容一起归零。
//
// 追补（2026-07-17·猩红暴君 boss 落点接线车道）：上段「zones.json 仅剩 zone.warren + 3 条 maze QA 夹具」
// 已随后续 session 增长而过期——2026-07-13/14 又加了 4 条开阔水域声呐 look-dev QA 夹具
// （zone.openwater_{sand,coral,rock,reef}_test·非正式内容）；本次再加 zone.scarlet_tyrant_grounds
// （猩红暴君 boss 落点·真实内容·非 QA 夹具·猩红暴君boss SPEC §1.2/§1.3）。历史段落原样保留，
// 现状请以 zones.json 各条目自身 _doc/_qa_fixture_doc/_placeholder_doc 为准——本文件头注只是
// 粗略沿革说明，不是当前 zone 清单的单一真相（数据本身才是）。

export const ZONES: Map<string, ZoneDef> = new Map();
for (const z of (zonesData as { zones: ZoneDef[] }).zones) {
  ZONES.set(z.id, z);
}

export const EVENT_DB: Map<string, DiveEvent> = new Map();
for (const e of (qaFixtureEvents.events as DiveEvent[])) EVENT_DB.set(e.id, e);
// 猩红暴君 boss 开场事件（story.scarlet_tyrant_encounter·weight=0 不进随机池·仅供 getEventById 直接解析——
// dive-move.ts 到海床节点触发·见 events/scarlet.json + engine/scarlet-hunt.ts::SCARLET_INTRO_EVENT_ID）。
for (const e of (scarletEvents.events as DiveEvent[])) EVENT_DB.set(e.id, e);
// 菌势 boss 结局事件（acephalum.only_one_left·weight=0 不进随机池·仅供 getEventById 直接解析——
// 全图隔离/清空完成时由 engine/acephalum-run.ts::acephalumEndingTrigger 路由·见 events/acephalum.json + SPEC §10）。
for (const e of (acephalumEvents.events as DiveEvent[])) EVENT_DB.set(e.id, e);

export function getZone(id: string): ZoneDef | undefined {
  return ZONES.get(id);
}

/**
 * 这个 zone 的下潜图能否「回头」（节点级 backtrack）。
 * 迷路图（mapShape='maze'，如蓝洞群 + 借它的 trench 柱 band）双向连通＝能原路返回；
 * 层状图（开阔水域 reef/slope，缺省）connectsTo 只向下＝一旦往深处走，走过的节点不再是选项（单向下潜·设计如此）。
 * UI 据此在层状 zone 给「只能往下、回不去」的预告，避免玩家在过了上浮口后才被「回不了头」打个措手不及。
 */
export function zoneAllowsBacktrack(zoneId: string): boolean {
  // maze（迷路图·双向连通）与 warren（蜂群巢·三卵室三角·有环）都能节点级回头；
  // 层状开阔水域（缺省·connectsTo 只向下）＝单向下潜。warren 是 2026-07-08 新增的 mapShape，
  // 此前漏纳这里 ⇒ 巢窟被当开阔水域（无声呐图 + NodeSelectView 误标单向）·本次补正。
  // acephalum（菌势 boss 割点洞）同样双向：SPEC 深海回响_菌势boss_SPEC §5.1「清空当前节点后可去任意
  // 相邻节点，不限方向不限深浅」——回头是这只 boss 的**核心动词**（退路会长回来），必须归双向这侧。
  // veil（垂帘 boss 帘幕图）同样双向：SPEC 深海回响_垂帘boss_SPEC §8.1 不变量 1 明写「双向连通图（能退
  // 回来），非层状 DAG」，而 §4.3「逃跑只能退进**已清理的**相邻节点」把回头做成了这只 boss 的核心动词
  // ——能退的方向永远在身后（往里逃不是合法选项）。漏纳这里 ⇒ 帘幕被 NodeSelectView 误标「单向下潜」，
  // 与整场战术形状（SPEC §7）直接矛盾。
  const shape = getZone(zoneId)?.mapShape;
  return shape === 'maze' || shape === 'warren' || shape === 'acephalum' || shape === 'veil';
}

/**
 * 这个 zone 是**开阔水**还是**岩里**（＝声呐图该烤成无底蓝水 + 海床，还是烤成隧道 + 房间的洞）。
 *
 * ⚠ **这是与 `zoneAllowsBacktrack` 正交的第二根轴，别再拿那个当代理**（2026-07-26 垂帘实装时分家）。
 * 在垂帘之前，渲染层一直写的是 `isOpenWater = !zoneAllowsBacktrack(zoneId)`——那当时**碰巧**成立，
 * 因为现役 zone 只有两种：层状开阔水（单向下潜）和洞（双向）。垂帘是全仓**第一条「双向连通 ＋ 开阔水」**
 * 的 zone（SPEC 深海回响_垂帘boss_SPEC.md §8.1 不变量 1 要双向〔逃跑只能退进已清理的相邻节点〕，
 * §8 又明写它住在**中层水柱·无底无壁**），两根轴第一次分开 ⇒ 帘幕在 `?editor` 里被烤成了一个洞。
 * **拓扑轴**（能不能回头·`NodeSelectView` 的「单向下潜」预告）继续走 `zoneAllowsBacktrack`；
 * **环境轴**（岩 vs 水）走本函数。两处别再互相借用。
 *
 * 判据用 `mapShape` 的**穷举表**而不是 if 链：加新 mapShape 时不填这张表就是**类型错误**
 * （`Record<NonNullable<...>>` 少一个键 tsc 当场红）⇒「新地图是洞还是开阔水」被强制当场表态，
 * 不会像这次一样默默继承一个碰巧成立的代理（CLAUDE.md 元准则：能变成会失败的检查就别写成散文）。
 */
const OPEN_WATER_BY_MAP_SHAPE: Record<NonNullable<ZoneDef['mapShape']>, boolean> = {
  layered: true, // 层状开阔水域（reef / slope / 临渊·缺省形状）
  maze: false, // 蓝洞群「迷路」——岩里
  warren: false, // 玄青巢窟（蜂群巢）——岩里
  acephalum: false, // 穿岩洞系（菌势割点洞）——岩里
  veil: true, // 苍白垂幕——**中层水柱·无底无壁**（唯一「双向 ＋ 开阔水」的一条·见档头）
};

export function zoneIsOpenWater(zoneId: string): boolean {
  return OPEN_WATER_BY_MAP_SHAPE[getZone(zoneId)?.mapShape ?? 'layered'];
}

export function getEventById(id: string): DiveEvent | undefined {
  return EVENT_DB.get(id);
}

/**
 * 收集一个事件**直接**产出的全部 loot 物品 id（onEnter + 各选项 outcome / check 成败分支）。
 * 固定资源耗尽（2026-06-25）：mapgen 据此判断某资源点是否产出已永久采尽的物品（save 级）。
 * 链式 triggerEventId 不递归（以「直产」为准·避免环 + 越界判定）；事件不存在 → 空集。纯函数。
 */
export function eventLootItemIds(eventId: string): Set<string> {
  const out = new Set<string>();
  const ev = EVENT_DB.get(eventId);
  if (!ev) return out;
  const collect = (o?: Outcome): void => {
    if (!o?.loot) return;
    for (const roll of o.loot) out.add(roll.itemId);
  };
  collect(ev.onEnter);
  for (const opt of ev.options) {
    collect(opt.outcome);
    if (opt.check) {
      collect(opt.check.onSuccess);
      collect(opt.check.onFailure);
    }
  }
  return out;
}

/** 在 zone 当前层选哪些 zoneTag 抽取事件 */
export function tagsForDepth(zone: ZoneDef, depth: number): ZoneTag[] {
  let active: ZoneTag[] = [];
  for (const segment of zone.zoneTagsByDepth) {
    if (depth >= segment.minDepth) active = segment.tags;
  }
  return active;
}

/** 给定 zone + depth + flags，从 EVENT_DB 中筛出可抽取池 */
export function buildEventPool(opts: {
  zone: ZoneDef;
  depth: number;
  profileFlags: Set<string>;
  triggeredEventIds: string[];
  excludeIds?: Set<string>;
  /**
   * 当前下潜的 POI 身份串（POI 固定资源耗尽·2026-06-25）：有 poiId 的事件只在此值匹配时进池；
   * 没设 poiId 的事件不受影响（存量事件零影响）。缺省（非 POI 下潜）→ 所有带 poiId 的事件一律不进池。
   */
  poiId?: string;
  /**
   * 当前下潜的 POI **稳定模板身份**（roaming 专属内容·2026-06-25）：roaming 实例 id（`poi.roam.<runs>.<tpl>`·
   * ＝传入的 poiId）每次出现都变，无法被静态写的事件 poiId 匹配；故 dive-start 另透传稳定的 templateId。
   * 事件 poiId 命中 poiId **或** poiTemplateId 即进池（roaming 内容按 templateId 钉·anchor 仍走 poiId 精确匹配）。
   * 缺省（anchor / 教学下潜）→ undefined ⇒ 不放宽（与旧行为逐字一致）。
   */
  poiTemplateId?: string;
  /**
   * 编辑器全量目录派生（剧情编辑器「真·POI 下潜」走查·2026-06-27·poiEvents.derivePoiDivePool）：
   * true ⇒ 跳过**运行态**门控（prereqFlags / forbiddenFlags / oncePerRun / oncePerSave），
   * 只留**路由**门控（weight>0 / excludeIds / poiId / depth / zoneTags）。让编辑器列出「按深度/zoneTag/poiId
   * 能路由到此 POI 的全部事件」（各事件门控由 UI 另行标注·不在此过滤）。缺省 false ⇒ 与游戏内逐字一致（零影响）。
   */
  ignoreProfileGates?: boolean;
}): DiveEvent[] {
  const tags = new Set(tagsForDepth(opts.zone, opts.depth));
  const triggered = new Set(opts.triggeredEventIds);
  const exclude = opts.excludeIds ?? new Set();
  const pool: DiveEvent[] = [];

  for (const ev of EVENT_DB.values()) {
    if (ev.weight <= 0) continue;
    if (exclude.has(ev.id)) continue;

    // POI 专属事件（POI 固定资源耗尽·2026-06-25 / roaming 内容·2026-06-25）：有 poiId 的事件只在下潜该 POI
    // 时进池——anchor 走 poiId 精确匹配；roaming 走稳定的 poiTemplateId（实例 poiId 每次变·配不上静态事件 poiId）。
    // 任一命中即放行；两者皆不命中则跳过。没设 poiId 的事件落到下面照旧按 zoneTags/depth/flags 过滤（存量零影响）。
    if (ev.poiId && ev.poiId !== opts.poiId && ev.poiId !== opts.poiTemplateId) continue;

    // 深度匹配
    if (opts.depth < ev.depthRange[0] || opts.depth > ev.depthRange[1]) continue;

    // zoneTag 匹配（至少一个交集；如果事件没设 zoneTags，跳过）
    if (!ev.zoneTags || ev.zoneTags.length === 0) continue;
    if (!ev.zoneTags.some((t) => tags.has(t))) continue;

    // 运行态门控（flag / once）：编辑器全量目录派生（ignoreProfileGates）跳过这一段——只看
    // 路由能否到达此 POI，门控留给 UI 标注。游戏内缺省 false ⇒ 逐字一致。
    if (!opts.ignoreProfileGates) {
      // 前置 flag
      if (ev.prereqFlags && !ev.prereqFlags.every((f) => opts.profileFlags.has(f))) continue;
      if (ev.forbiddenFlags && ev.forbiddenFlags.some((f) => opts.profileFlags.has(f))) continue;

      // oncePerRun / oncePerSave
      if (ev.oncePerRun && triggered.has(ev.id)) continue;
      if (ev.oncePerSave && opts.profileFlags.has(`event_seen:${ev.id}`)) continue;
    }

    pool.push(ev);
  }

  return pool;
}

/** 加权随机抽取（确定性版本使用传入的 rng） */
export function pickWeighted<T extends { weight: number }>(
  items: T[],
  rng: () => number = Math.random
): T | null {
  if (items.length === 0) return null;
  const total = items.reduce((a, b) => a + b.weight, 0);
  if (total <= 0) return null;
  let r = rng() * total;
  for (const item of items) {
    r -= item.weight;
    if (r <= 0) return item;
  }
  return items[items.length - 1];
}
