// 菌势 boss 落点 + 通关门（The Host·SPEC docs/spec/深海回响_菌势boss_SPEC.md §8/§9/§10/§12·车道⑥）
//
// 前五条门（field / traverse / device / mapgen / combat baseline）各自**自建夹具**：脚本里注册一条
// `zone.acephalum_*_fixture` + 一张手搭图。好处是能钉死一个已知局面，坏处是**它们全绿也不保证真实落点存在**——
// zones.json 那条 zone 写错一个字段、chart_pois.json 忘了 `seaEntry`、结局事件忘了注册进 `EVENT_DB`，
// 前五条门一个都不会红，而玩家进去只会得到一个空洞。
//
// **本门是唯一一条跑真实数据的**：`zone.acephalum` + `poi.anchor.acephalum` + `events/acephalum.json`，
// 一趟真实、程序化的通关，从 dev 入口开局一直打到结局。
//
//   §0 落点自洽 —— zone / anchor / 事件三件套在册且互相对得上；dev 入口（「占位锚点现身」）真的能把它开出来；
//                  下潜落进**持久轨**（`run.diveMapId` 有值 ⇒ 感染态挂得住·否则整只 boss 空转）。
//   §1 出口唯一（SPEC §9）—— `canFreeAscend:false` 生效：洞内非入口节点上浮不了，连「凿穿洞顶」的失保出口
//                  都关着；走回入口门户才出得去（带非空对照：入口能上浮）。
//   §2 洞里只有菌团（SPEC §8）—— 整趟里出现过的**每一个** enemy defId 都是 `enemy.acephalum_legion_*`。
//   §3 完整解锁链 + 完整循环（SPEC §6/§6.2/§7/§12.1·2026-07-25 改设计 A/B）—— 真跑一条**可执行的说明书**：
//                  **第一潜纯侦察**（调查洞口那台装置拿图纸 + 采银·此刻一台装置都造不出来）→ 回港 →
//                  Otto 谈过 → 组装 → 再潜把装置钉在割点上 → 出洞 → …… → `sealed ∪ 已清空` 覆盖全图。
//                  全程无崩溃；每一潜都有**不可逆的进展**（棘轮：采出的银 / 组装出的装置 / 钉住的格子）⇒ 无软锁。
//   §4 结局（SPEC §10）—— 覆盖完成的**那一刻**进结局事件，**恰好一次**；事件解析得到（`getEventById` 非空）；
//                  一次性标记是普通 flag 而**不是** `story.*`（#300 空主线框架·quirk #258）；
//                  通关后重进洞、再次清空，**不再触发**。
//   §5 银矿失守（SPEC §12.1·改设计 B）—— §3 演的是「留一份银不采空」那半个决策；本节**真采空一次**并跑
//                  另一半：采空 → 出洞 → 再潜 → **那一格已经被占据、走进去就得打** → 打穿 → 花一台装置把它
//                  重新钉死。同一节钉死改设计 B 的分水岭：**入口任你怎么折腾都不会脏**（洞口那台科技派留下的
//                  装置一直在运转）⇒ 「收工也要打门口那一场」整条作废，起手永远不开战、随时上得去。
//   §6 通关之后（改设计 B）—— `flag.acephalum_cleared` 之后**洞里不再长菌**：跨潜次不回满、同一潜内走多少步
//                  也不长 ⇒ 洞变成一张安全的资源图（非空对照：通关前同样的走法会长）。
//   §7 非空对照 —— 别的 zone 的「弃战上浮」判据与旧的逐字节一致、且仍有可用者（菌势的门不许漏出去）。
//
// —— 这趟是怎么打的（＝这只 boss 的正解·SPEC §7）——
// 平推没用（打完就长回来·实测「最近的脏格优先」会在 dirty≈10 上原地打转打到天荒地老）。本门照设计打：
//   ① 银矿**刻意不采空**（留最后一份·SPEC §12.1 点名的那个决策）⇒ 那一格保持干净，路上少一场；
//   ② 采到的银回港组装成装置（要先有图纸 + 找 Otto 谈过），**装置钉在割点上**——选哪几个割点用一段贪心
//      （每次挑「装上之后最大剩余连通块最小」的那个），这正是 SPEC §7 说的「这次带的 k 台装哪 k 个收益最大」；
//   ③ 割点封完，图被切成几块互不供给的小片，最后一潜逐片清空 ⇒ 覆盖完成。
// **氧气经济不在本门射程内**（每步 `topUp` 灌满体/氧）：它问的是「这套循环走不走得通」，不是「一瓶气够不够」
// （后者属 SPEC §9 与平衡侧试玩·`defer-number-tuning`）。
//
// 刻意**不测**的（各有其门·不重复守）：拓扑不变量（`-mapgen`）、再生数学（`-field`）、逃跑落点/推进门
// （`-traverse`）、重量与总闸门算式（`-device`）、次数血条（combat baseline）。
//
// 跑法： npx tsx scripts/playthrough-acephalum-endgame.ts

import type { ChartPoi, DiveMap, GameState, Lighthouse, PersistentDiveMap, PlayerProfile } from '../src/types';
import { ZONES, getEventById } from '../src/engine/zones';
import {
  createInitialGameState,
  createStarterLoadout,
  countInInventory,
  acquireIntoProfile,
} from '../src/engine/state';
import { startDiveFromPoi, getPersistentTarget } from '../src/engine/dive-start';
import { listChartAnchors, devRevealPlaceholderAnchors, generateChart, isPoiDepartable } from '../src/engine/chart';
import { moveToNode } from '../src/engine/dive-move';
import { inspectAcephalumDevice, installInhibitor, mineSilverNodule } from '../src/engine/dive-actions';
import { applyPlayerAction } from '../src/engine/combat';
import { assembleItem, canAssembleItem, handleReturnToPort } from '../src/engine/port';
import { executeAscent, isAscentBlocked, isCombatAscentBlocked } from '../src/engine/ascent';
import { articulationPoints, hopField } from '../src/engine/graph';
import {
  ACEPHALUM_BLUEPRINT_FLAG,
  ACEPHALUM_BLUEPRINT_ITEM_ID,
  ACEPHALUM_CLEARED_FLAG,
  ACEPHALUM_DEVICE_EVENT_ID,
  ACEPHALUM_ENDING_EVENT_ID,
  ACEPHALUM_INHIBITOR_ITEM_ID,
  SILVER_NODULE_ITEM_ID,
  SILVER_NODULE_PER_HARVEST,
  type InfestationMap,
  acephalumClearedFlag,
  acephalumEncounterNodeId,
  entryNodeId,
  isFieldFullyContained,
  isNodeClear,
  readAcephalumField,
  silverNodeId,
  silverNoduleRemaining,
} from '../src/engine/acephalum';
import { acephalumNodeActions } from '../src/engine/acephalum-run';
import { resolveOption } from '../src/engine/events';
import { getItemDef } from '../src/engine/items';
import { makeHarness, type PtAssert } from './lib/pt';

const pt = makeHarness('菌势 boss 落点 + 通关（菌势boss SPEC §8/§9/§10/§12）');
const { L } = pt;
const assert: PtAssert = pt.assert;

// ============================================================
// §0 落点自洽（**不建夹具**——本门的意义就在于跑 src/data 里那一份）
// ============================================================

const ZONE_ID = 'zone.acephalum';
const POI_ID = 'poi.anchor.acephalum';
const MAP_ID = 'sea.acephalum';
/** 本 boss 落点的 owner 灯塔（作者 2026-07-25 定：陆坡区·名册 §5）。 */
const SLOPE_LH_ID = 'lighthouse.ch1_slope_outpost';

const ZONE = ZONES.get(ZONE_ID);
assert(ZONE != null, `0: zones.json 应有 ${ZONE_ID}（车道⑥ 落点）`);
const POI = listChartAnchors().find((p) => p.id === POI_ID) as ChartPoi | undefined;
assert(POI != null, `0: chart_pois.json 应有 ${POI_ID}（车道⑥ 落点）`);

assert(ZONE!.mapShape === 'acephalum', '0: zone.mapShape 必须是 acephalum（否则 mapgen 分流不到割点洞·整套谜题消失）');
assert(ZONE!.canFreeAscend === false, '0: zone.canFreeAscend 必须为 false（SPEC §9「离洞必须走回入口门户」）');
assert(ZONE!.generation === 'random', '0: generation 应为 random（否则 dev 潜点面板列不出它）');
assert(
  ZONE!.depthRange[1] - ZONE!.depthRange[0] <= 120,
  `0: 深度**跨度**应 ≤120m（车道② 实测：再宽图会偏竖井、环秩掉档、割点谜题退化·实际 ${ZONE!.depthRange[1] - ZONE!.depthRange[0]}m）`,
);
assert(ZONE!.hunts !== true && (ZONE!.ambushEncounters ?? []).length === 0, '0: 本 zone 不该配猎手/伏击池——洞里唯一的敌人是菌团（SPEC §8·见 §2）');
assert(POI!.zoneId === ZONE_ID, '0: anchor 应指向 zone.acephalum');
assert(
  POI!.story === undefined,
  '0: anchor **不该**带 story 块——带 story ＝ check-mainline-reachable 认的主线 beat，在 #300 空主线框架下必红（quirk #258·同 warren / scarlet 的占位口径）',
);
assert(
  getPersistentTarget(POI!)?.id === MAP_ID,
  `0: anchor 必须解析成持久 dive-target ${MAP_ID}——没有持久图就没地方挂感染态/隔离态/银矿存量，整只 boss 空转`,
);
assert(
  getEventById(ACEPHALUM_ENDING_EVENT_ID) != null,
  `0: 结局事件 ${ACEPHALUM_ENDING_EVENT_ID} 必须注册进 EVENT_DB（quirk #260·忘了会静默变「[事件未找到]」）`,
);
assert(!ACEPHALUM_CLEARED_FLAG.startsWith('story.'), '0: 通关标记不该是 story.*（#300 空主线框架下别替作者铺主线 beat）');
/** 这一张图的通关标记（**每图各一个**·2026-07-25 复审收口·见 `acephalumClearedFlag` 档头）。 */
const CLEARED_FLAG = acephalumClearedFlag(MAP_ID);
assert(
  CLEARED_FLAG !== acephalumClearedFlag('sea.some_other_acephalum_hole'),
  '0: 通关标记必须**按 diveMapId 分**——全局单 flag 会让第二个菌势洞开局即已通关态（满菌但永不再生、结局也不放）',
);
assert(!CLEARED_FLAG.startsWith('story.'), '0: 派生出来的那个也不该是 story.*');
// 解锁链三件套（改设计 A/B）：调查事件在册 + 图纸道具在册且自带 story.setsFlag + 组装账单认那条 flag。
assert(
  getEventById(ACEPHALUM_DEVICE_EVENT_ID) != null,
  `0: 洞口那台装置的调查事件 ${ACEPHALUM_DEVICE_EVENT_ID} 必须注册进 EVENT_DB（quirk #260）`,
);
{
  const bp = getItemDef(ACEPHALUM_BLUEPRINT_ITEM_ID);
  assert(bp != null, `0: ${ACEPHALUM_BLUEPRINT_ITEM_ID} 应在 items.json 在册`);
  assert(
    (bp!.story?.setsFlag ?? []).includes(ACEPHALUM_BLUEPRINT_FLAG),
    '0: 图纸必须自带 story.setsFlag ⇒ 入袋即置 flag（单点 acquireIntoProfile·洞内侧不许手写 setFlag）',
  );
  const dev = getItemDef(ACEPHALUM_INHIBITOR_ITEM_ID);
  assert(
    dev?.assembleCost?.unlockFlag != null,
    '0: 抑菌装置的组装账单必须有 unlockFlag（没有它「第一潜纯侦察」就不成立）',
  );
  assert(
    !ACEPHALUM_BLUEPRINT_FLAG.startsWith('story.') && !dev!.assembleCost!.unlockFlag!.startsWith('story.'),
    '0: 解锁链的两个 flag 都不该是 story.*（#300 空主线框架·quirk #258）',
  );
  // 结局事件里那条 loot 不该发图纸（图纸只有一个来源＝洞口那台装置·别开第二条路）。
  const ending = getEventById(ACEPHALUM_ENDING_EVENT_ID)!;
  for (const o of ending.options ?? [])
    assert(
      (o.outcome?.loot ?? []).every((l) => l.itemId !== ACEPHALUM_BLUEPRINT_ITEM_ID),
      '0: 图纸只该有一个来源（洞口那台装置）',
    );
}

/**
 * 把陆坡前哨硬塞进 profile（**本 boss 的第一道门**·作者 2026-07-25 定落点：穿岩洞系（2026-07-26 前名「黄壁洞 / 明黄岩窟」）归陆坡区）。
 * `poi.anchor.acephalum` 的 owner ＝ `lighthouse.ch1_slope_outpost`，owner 灯塔不在
 * `profile.lighthouses` 里 POI 根本不出现在海图上（`chart.ts::isLit`·不走几何）——这道门比深度门
 * 更靠前。前哨的**建造链**由 `playthrough-outpost` 覆盖，这里只关心「建成之后」。
 */
function withSlopeOutpost<T extends { profile: PlayerProfile }>(s: T): T {
  const lh: Lighthouse = {
    id: SLOPE_LH_ID,
    name: '陆坡前哨',
    mapX: 0.288,
    mapY: 0.781,
    level: 1,
    builtUpgrades: new Set(),
  };
  return { ...s, profile: { ...s.profile, lighthouses: [...s.profile.lighthouses, lh] } };
}

// dev 入口：占位 anchor 的发现 flag 没有任何事件置位源 ⇒ 正常游玩不可见；`?dev` 那颗按钮把它开出来。
{
  const fresh = withSlopeOutpost(createInitialGameState());
  assert(
    !generateChart({ profile: fresh.profile }).pois.some((p) => p.id === POI_ID),
    '0: 未置发现 flag 时 anchor **不该**出现在海图上（占位·正常游玩不可达）',
  );
  // owner 门（落点定案后新增的第一道门）：flag 置齐但没建陆坡前哨 ⇒ 仍不出现。
  const flaggedNoOutpost = devRevealPlaceholderAnchors(createInitialGameState());
  assert(
    !generateChart({ profile: flaggedNoOutpost.profile }).pois.some((p) => p.id === POI_ID),
    '0: 没建陆坡前哨时 anchor 不该出现（owner 灯塔门·chart.ts::isLit·2026-07-25 落点定案）',
  );
  const opened = devRevealPlaceholderAnchors(fresh);
  assert(opened !== fresh, '0: dev「占位锚点现身」应真的改了 state（有 flag 可置）');
  const poi = generateChart({ profile: opened.profile }).pois.find((p) => p.id === POI_ID);
  assert(poi != null, '0: dev 置位后 anchor 应出现在海图上（＝作者点一下就能出海）');
  assert(isPoiDepartable(opened.profile, poi!), '0: dev 置位后应可出海（发现门之外没有别的门挡着）');
  assert(devRevealPlaceholderAnchors(opened) === opened, '0: 全置齐后应返回同一个 state（幂等·按钮自灰）');
}

// ============================================================
// 起手：真实 POI → 持久轨
// ============================================================

/**
 * 起手装备：`tool` 槽放**岩凿**（`mine` 能力·SPEC §12.1 的采集门），战斗一律用**赤手**（`action.fist`）。
 * 这不是将就——它恰好把 SPEC §3 演给你看：**攻击力完全不影响这场 boss**（任何落地的攻击固定削 1 格），
 * 所以「把武器槽让给工具、空手清洞」是这只 boss 上一条真实且合理的玩法。潜水刀与岩凿同属 `tool` 槽，
 * 玩家本来就得二选一。
 */
const START_LOADOUT = { ...createStarterLoadout(), tool: { itemId: 'item.rock_drill', slot: 'tool' as const, level: 1 } };
const ATTACK = 'action.fist';

const BIG = 999999;
/** 体/氧灌满（本门测循环走不走得通·不测资源账·见档头）。 */
function topUp(s: GameState): GameState {
  assert(s.run != null, 'topUp：run 不该中途消失（意外死亡 ⇒ 上一步的断言写错了）');
  return {
    ...s,
    run: {
      ...s.run!,
      oxygenMax: BIG,
      staminaMax: BIG,
      carryWeightLimit: BIG, // 采矿的承载门属 -device 门；这里只要循环跑得完
      stats: { ...s.run!.stats, stamina: BIG, oxygen: BIG, nitrogen: 0 },
    },
  };
}

/**
 * 起手金币（改设计 A：`assembleCost.gold`）。**本门不测经济**——钱怎么赚属 Mira / 平衡侧；这里给足，
 * 好让「银才是闸门」这条在真轨上暴露出来（钱不够会把失败原因搅浑）。
 */
const START_GOLD = 100000;
function freshPort(): GameState {
  // withSlopeOutpost ＝落点定案后的第一道门（owner 灯塔·名册 §5）：不建前哨 POI 就不上图。
  const base = devRevealPlaceholderAnchors(withSlopeOutpost(createInitialGameState()));
  return { ...base, profile: { ...base.profile, equipment: START_LOADOUT, bankedGold: START_GOLD } };
}

/** 组装台此刻拒绝的理由（`ok` 时为 null·解锁链断言用）。 */
function assembleLockReason(st: GameState): string | null {
  const r = canAssembleItem(st.profile.inventory, st.profile.bankedGold, ACEPHALUM_INHIBITOR_ITEM_ID, st.profile.flags);
  return r.ok ? null : r.reason;
}

/** 「找 Otto 谈过」（港口侧自管·本门只把它当前置置上·NPC 对话链由港口侧的门守）。 */
const OTTO_FLAG = getItemDef(ACEPHALUM_INHIBITOR_ITEM_ID)!.assembleCost!.unlockFlag!;
function talkedToOtto(st: GameState): GameState {
  return { ...st, profile: { ...st.profile, flags: new Set([...st.profile.flags, OTTO_FLAG]) } };
}

const pmapOf = (s: GameState): PersistentDiveMap => s.profile.diveMaps.get(MAP_ID)!;
const fieldOf = (s: GameState): InfestationMap => readAcephalumField(pmapOf(s)).infestation;
const sealedOf = (s: GameState): string[] => readAcephalumField(pmapOf(s)).sealed;
const totalCount = (s: GameState): number => Object.values(fieldOf(s)).reduce((a, c) => a + c.count, 0);
const contained = (s: GameState): boolean => {
  const f = readAcephalumField(pmapOf(s));
  return isFieldFullyContained(pmapOf(s).map, f.infestation, f.clean);
};

/** 整趟里出现过的敌人 defId（§2 用）。 */
const seenEnemyIds = new Set<string>();
/** 结局事件出现过几次（§4 用·恰好一次）。 */
let endingSeen = 0;
/** 每一步都过这里：记敌人、数结局。 */
function observe(s: GameState): GameState {
  if (s.phase.kind === 'combat') for (const e of s.phase.combat.enemies) seenEnemyIds.add(e.defId);
  if (
    s.phase.kind === 'dive' &&
    s.phase.subPhase.kind === 'event' &&
    s.phase.subPhase.eventId === ACEPHALUM_ENDING_EVENT_ID
  )
    endingSeen++;
  return s;
}

let s: GameState = observe(startDiveFromPoi(freshPort(), POI!));
assert(s.run != null && s.run.map != null, '0: 应成功起潜');
assert(s.run!.diveMapId === MAP_ID, '0: run.diveMapId 应＝持久图 id（感染态的挂载点）');
const MAP: DiveMap = s.run!.map!;
const ENTRY = entryNodeId(pmapOf(s));
assert(s.run!.currentNodeId === ENTRY, '0: 起手应站在入口门户上');
const NODE_IDS = Object.keys(MAP.nodes).sort();
assert(NODE_IDS.length >= 15 && NODE_IDS.length <= 25, `0: 洞规模应在 15–25 节点（SPEC §7.1·实际 ${NODE_IDS.length}）`);
assert(isNodeClear(fieldOf(s), ENTRY), '0: 入口那台预置装置 ⇒ 入口永久恒干净（改设计 B）');
assert(sealedOf(s).includes(ENTRY), '0: 入口恒在 sealed 里（洞口那台科技派留下的装置·不消耗玩家的任何一台）');
const SILVER = silverNodeId(MAP, ENTRY) as string;
// ⚠ 别在这里断言「SILVER 是入口的邻居」——`silverNodeId` **按构造只从入口邻居里挑**，那条恒真（2026-07-25
//   复审揪出的空断言）。真正会塌的性质是**度 ≥2**（度 1 ⇒ 采空之后那一格没有非干净邻居可当再生来源
//   ⇒ SPEC §12.1「你的开采让洞变难」变成盲肠）。**200 seed 的全量扫描在 `playthrough-acephalum-mapgen`
//   §B⑨b**（那儿报实测裕度）；这里只在**真实那一张图**上再钉一次——本门的职责就是跑 src/data 那一份。
assert(!!SILVER, '0: 真实图上应解析得到银矿节点（SPEC §12.1）');
assert(
  MAP.nodes[SILVER].connectsTo.length >= 2,
  `0: 真实图的银矿节点 ${SILVER} 度只有 ${MAP.nodes[SILVER].connectsTo.length}——只挂在入口上的叶子当矿点，` +
    '采空毫无后果（SPEC §12.1 的反馈回路断掉）。200 seed 扫描见 playthrough-acephalum-mapgen §B⑨b',
);
assert(isNodeClear(fieldOf(s), SILVER), '0: 银未采空 ⇒ 银矿节点也恒干净');
assert(totalCount(s) > 0, '0: 其余节点应满上限（首潜＝隔了很多天·SPEC §6.2 同源）');
const ARTS = articulationPoints(MAP);
assert(ARTS.length >= 2, `0: 图上应有多个割点（SPEC §7.1·实际 ${ARTS.length}）——否则「装哪几台」没得挑`);
const HOPS = hopField(MAP, [ENTRY]);
L(`  0 落点：${NODE_IDS.length} 节点 · 入口 ${ENTRY} · 初始 ${totalCount(s)} 团 · 割点 ${ARTS.length} 个 · dev 入口通 ✓`);

// ============================================================
// 图与行动的公共 helper
// ============================================================

const nbrs = (id: string): string[] => [...MAP.nodes[id].connectsTo].sort();

/** 打到分出结果（菌团不还手 ⇒ 只是花回合·SPEC §1.2）。顺带记录出现过的敌人 defId。 */
function fightThrough(s0: GameState): GameState {
  let cur = s0;
  for (let i = 0; i < 500 && cur.phase.kind === 'combat'; i++) {
    observe(cur);
    cur = applyPlayerAction(topUp(cur), ATTACK).state;
  }
  assert(cur.phase.kind !== 'combat', '战斗应在 500 次判定内收束（菌团不还手·纯次数血条）');
  return observe(cur);
}

/** 走一步（目标有菌 ⇒ 自动开战 ⇒ 打完）。 */
function step(s0: GameState, to: string): GameState {
  const from = s0.run!.currentNodeId;
  const cur = fightThrough(observe(moveToNode(topUp(s0), to)));
  assert(cur.run != null, `移动到 ${to} 后 run 不该消失`);
  assert(cur.run!.currentNodeId === to, `应走到 ${to}（从 ${from}·实际 ${cur.run!.currentNodeId}）`);
  return cur;
}

/** 朝 dest 走一步（沿最短路·撞见的每一格都会被清干净——这洞就是这么走的·SPEC §5.1）。 */
function stepToward(s0: GameState, dest: string): GameState {
  const here = s0.run!.currentNodeId!;
  const to = hopField(MAP, [dest]);
  const next = nbrs(here).reduce((best, v) => ((to[v] ?? Infinity) < (to[best] ?? Infinity) ? v : best));
  return step(s0, next);
}

/** 一路走到 dest。 */
function walkTo(s0: GameState, dest: string): GameState {
  let cur = s0;
  for (let guard = 0; guard < 200 && cur.run!.currentNodeId !== dest; guard++) cur = stepToward(cur, dest);
  assert(cur.run!.currentNodeId === dest, `walkTo：应抵达 ${dest}`);
  return cur;
}

/** 离脚下最近的、还没清干净的节点（null＝全清了）。 */
function nearestDirty(s0: GameState): string | null {
  const f = fieldOf(s0);
  const from = hopField(MAP, [s0.run!.currentNodeId!]);
  let best: string | null = null;
  for (const id of NODE_IDS) {
    if (isNodeClear(f, id)) continue;
    if (best === null || (from[id] ?? Infinity) < (from[best] ?? Infinity)) best = id;
  }
  return best;
}

/**
 * **这次带的 k 台装置装哪 k 个**（SPEC §7 的那道题·本门的解法）。贪心：每次挑那个「装上之后**最大剩余
 * 连通块**最小」的割点——把图切成越碎的几片，每片就越容易被清干净并**永远保持** 0（再生只从「非干净的
 * 邻居」取源·`regrow` 性质②）。入口在未采空时恒干净，故它天然也是一道墙、不计入连通块。
 * 返回按**由深到浅**排序 ⇒ 先走到最深那个，再一路退着装，路径单调、不来回折返（折返＝白送再生时钟）。
 */
function chooseSeals(alreadySealed: readonly string[], k: number): string[] {
  const cur = new Set(alreadySealed);
  const picked: string[] = [];
  const maxCluster = (blocked: Set<string>): number => {
    const seen = new Set<string>();
    let worst = 0;
    for (const id of NODE_IDS) {
      if (seen.has(id) || blocked.has(id) || id === ENTRY) continue;
      let size = 0;
      const q = [id];
      seen.add(id);
      while (q.length) {
        const u = q.pop()!;
        size++;
        for (const v of nbrs(u)) {
          if (seen.has(v) || blocked.has(v) || v === ENTRY) continue;
          seen.add(v);
          q.push(v);
        }
      }
      worst = Math.max(worst, size);
    }
    return worst;
  };
  for (let i = 0; i < k; i++) {
    let best: string | null = null;
    let bestScore = Infinity;
    // **先割点，割点封完了再退让到普通节点**（2026-07-26 作者确认：引擎本来就允许——
    // `acephalum-run.ts::installBlockedReason` 只要求「这一格已清空 / 没钉过 / 不是还没采完的银矿」，
    // 从来没有「只能钉割点」这条限制）。割点优先仍是 SPEC §7 的正解（一台切下一整片·最省装置），
    // 但**割点是会用完的**：图越网状，2-连通的主体越大，割点全封完仍剩一整块互相当再生源的（实测
    // 23 房 / 环秩 9 的洞：9 个割点封完还剩 32 个菌团）。那时真玩家会继续往普通节点上钉——策略跟上。
    const candidates = ARTS.some((a) => !cur.has(a)) ? ARTS : NODE_IDS.filter((id) => id !== ENTRY);
    for (const a of candidates) {
      if (cur.has(a)) continue;
      const trial = new Set(cur);
      trial.add(a);
      const sc = maxCluster(trial);
      if (sc < bestScore) {
        bestScore = sc;
        best = a;
      }
    }
    if (!best) break;
    cur.add(best);
    picked.push(best);
  }
  return picked.sort((a, b) => (HOPS[b] ?? 0) - (HOPS[a] ?? 0));
}

// ============================================================
// §1 出口唯一（SPEC §9·在**真实 zone** 上验）
// ============================================================
{
  const inward = nbrs(ENTRY)[0];
  const inside = step(s, inward);
  assert(isAscentBlocked(inside.run!), `1: 洞内非入口节点（${inward}）应上浮不了（canFreeAscend:false）`);
  // 失保「凿穿洞顶」在本 zone 也关着——否则付一次减压病就能绕开整条回程账（SPEC §9 的主柱）。
  const emergency = executeAscent(inside, 'emergency');
  assert(emergency.state.run != null, '1: 本 zone 的失保上浮应被挡下（人还在水里·不是结算回港）');
  assert(emergency.state.run!.currentNodeId === inward, '1: 被挡下的上浮不该把人挪走');
  assert(emergency.bendsType === 0, '1: 被挡下的上浮不该结算减压病');
  const back = walkTo(inside, ENTRY);
  assert(!isAscentBlocked(back.run!), '1: 入口门户应能上浮（否则真的出不去了＝软锁）');
  s = back;
  L('  1 出口唯一：洞内上浮被挡 · 失保凿顶在本 zone 关着 · 走回入口即可上浮 ✓');
}

// ============================================================
// §3a 解锁链：**第一潜必然是纯侦察**（改设计 A/B·作者 2026-07-25）
// ============================================================
//
// 这一节是新设计的**可执行说明书**：调查洞口那台装置 → 拿图纸 → 回港找 Otto 谈 → 才造得出装置。
// 于是第一潜手上一台都没有，只能把这个洞走一遍、把「退路会长回来」学会，再回去换对策。
{
  s = walkTo(s, ENTRY); // §1 把人留在了入口，这里只是把前置写明
  const at0 = acephalumNodeActions(s)!;
  assert(at0.deviceInspectable === true, '3a: 站在入口上应能调查那台还在运转的装置');
  assert(at0.nodule === null, '3a: 入口上看不到矿点（矿在隔壁那一格·改设计 B）');
  assert(at0.sealedHere === true, '3a: 入口显「已钉住」（那台是预置的·不是玩家装的）');
  assert(
    assembleLockReason(s) === 'locked',
    '3a: **第一潜此刻一台装置都造不出来**（没拿图纸、没找 Otto 谈过）——这是有意的',
  );

  // 调查 → 事件 → 取图纸（loot 走事件数据·引擎不手写 flag）
  s = observe(inspectAcephalumDevice(topUp(s)));
  assert(
    s.phase.kind === 'dive' && s.phase.subPhase.kind === 'event' && s.phase.subPhase.eventId === ACEPHALUM_DEVICE_EVENT_ID,
    '3a: 调查应路由到洞口那台装置的事件',
  );
  const devEvent = getEventById(ACEPHALUM_DEVICE_EVENT_ID)!;
  const takeIt = (devEvent.options ?? []).find((o) =>
    (o.outcome?.loot ?? []).some((l) => l.itemId === ACEPHALUM_BLUEPRINT_ITEM_ID),
  );
  assert(takeIt != null, '3a: 事件里应有一个「把图纸收起来」的选项（loot 发图纸）');
  assert(
    (devEvent.options ?? []).length >= 2,
    '3a: 也该给一个「先不动它」的出口（别把唯一选项做成强制拿·玩家可以晚点再来）',
  );
  s = resolveOption(s, takeIt!, devEvent).state;
  assert(
    countInInventory(s.run!.inventory, ACEPHALUM_BLUEPRINT_ITEM_ID) === 1,
    '3a: 选完应拿到一张图纸（在背包里·flag 等回港并包时由 acquireIntoProfile 置）',
  );
  assert(
    acephalumNodeActions(s)!.deviceInspectable === false,
    '3a: **只拿得到一次**——同一潜里包里已经有图了，按钮就不该再出现',
  );
  assert(inspectAcephalumDevice(s) === s, '3a: 强行再调查零副作用（可用性门在 action 内复用）');
  L('  3a 解锁链：入口可调查 · 一次拿到图纸 · 拿过就不再给 · 此刻仍造不出任何装置（第一潜＝纯侦察）✓');
}

// ============================================================
// §3 完整循环：采银 → 清 → 装装置 → 出洞 → 回港组装 → 再潜（§2/§4 在其中一并观测）
// ============================================================

const MAX_DIVES = 10;
/**
 * 每趟从**洞外**带回多少块银（作者 2026-07-26：「我会在别的地方加入银矿」⇒ 银不再只由这个洞产）。
 * 3 ＝一趟最多背得动 3 台装置（weight 4 × 3 ＝12kg·RUN_CARRY_WEIGHT 15kg·items.json 抑菌装置 ②），
 * 给到刚好不让**经济**成为本门的瓶颈，又不让「这趟带几台」那个真决策失效。
 * ⚠ 经济侧待作者改写：SPEC §12.1 与 items.json ③ 的「银存量 ≡ 装置总数上限」现在只描述**洞内**那一路。
 */
const OUTSIDE_SILVER_PER_TRIP = 3;
/** 每一潜里最多做多少个动作（走一步 / 钉一根）——纯防跑飞的天花板，不是设计常量。 */
const ACTS_PER_DIVE = 300;

let dives = 0;
let harvests = 0;
let stakesPlaced = 0;
let assembled = 0;
let finalCleared = false;

for (dives = 1; dives <= MAX_DIVES && !contained(s); dives++) {
  const sealedBefore = sealedOf(s).length;
  const harvestsBefore = harvests;
  const stakesBefore = stakesPlaced;

  // (a) 银矿（SPEC §12.1·整只 boss 的经济学·改设计 B：矿在**入口的相邻节点**）：采，但**刻意留最后一份
  //     不采空**——采空＝那一格退回普通节点、会长菌、还变成邻居的再生来源；留一份＝路上少一场。
  //     这正是 SPEC §12.1 点名的那个「不需要任何数值就成立」的玩家决策，本门把它当作正解演一遍。
  //     ⚠ **另一半（真采空）由 §5 单独跑一趟**——留一份的走法整条绕开了「那一格也会长菌」那条路径。
  if (silverNoduleRemaining(pmapOf(s)) > SILVER_NODULE_PER_HARVEST) {
    s = walkTo(s, SILVER); // 银未采空 ⇒ 那一格干净 ⇒ 顺路一步就到
    while (silverNoduleRemaining(pmapOf(s)) > SILVER_NODULE_PER_HARVEST) {
      const before = silverNoduleRemaining(pmapOf(s));
      s = observe(mineSilverNodule(topUp(s)));
      assert(silverNoduleRemaining(pmapOf(s)) < before, '3: 站在未采空的银矿节点上、带着岩凿，采集应当生效');
      harvests++;
    }
  }
  assert(
    silverNoduleRemaining(pmapOf(s)) > 0 && isNodeClear(fieldOf(s), SILVER),
    '3: 刻意留了一份没采 ⇒ 银矿节点应始终恒干净（SPEC §12.1）',
  );
  assert(isNodeClear(fieldOf(s), ENTRY), '3: 入口那台预置装置 ⇒ 门口每一潜都是干净的（改设计 B·出口无条件）');

  const carried = countInInventory(s.run!.inventory, ACEPHALUM_INHIBITOR_ITEM_ID);
  const targets = carried > 0 ? chooseSeals(sealedOf(s), carried) : [];

  if (targets.length > 0) {
    // (b) 把这一潜带下来的装置钉到割点上（由深到浅·路径单调）。
    for (const t of targets) {
      s = walkTo(s, t);
      const after = installInhibitor(topUp(s));
      assert(after !== s, `3: 清干净的割点 ${t} 上、包里有装置，安装应当生效`);
      s = observe(after);
      stakesPlaced++;
      if (contained(s)) break;
    }
    // 钉完还没封住 ⇒ **同一潜里顺手把够得着的脏水清了**（真玩家的走法：能钉的钉完，剩下的用脚清；
    // 清空本来就不花装置）。少了这一步，「钉桩」和「收官清空」会被人为切成互斥的两种潜次，
    // 而实际上它们本就发生在同一趟——密洞里尤其如此（割点封完之后靠的就是这一段）。
    for (let act = 0; act < ACTS_PER_DIVE && !contained(s); act++) {
      const target = nearestDirty(s);
      if (target === null) break;
      s = stepToward(s, target);
    }
    if (contained(s)) finalCleared = true;
  } else if (!canAssembleItem(s.profile.inventory, s.profile.bankedGold, ACEPHALUM_INHIBITOR_ITEM_ID, s.profile.flags).ok) {
    // (c) 装置用完了、料也不够再造 ⇒ 收官潜：割点已经把图切碎，逐片清空（每次去**最近**的一格脏水——
    //     这一步最省移动，而移动就是再生时钟）。
    for (let act = 0; act < ACTS_PER_DIVE && !contained(s); act++) {
      const target = nearestDirty(s);
      if (target === null) break;
      s = stepToward(s, target);
    }
    finalCleared = contained(s);
  } else {
    // (d) 还造得出装置、但这一潜手上没有（首潜就是这种）⇒ 进去转一圈把菌团料带回来，回港再组装。
    //     「深处走一趟」＝顺路把沿途每一格都清了（SPEC §5.1），料自然到手。
    const deepest = NODE_IDS.reduce((b, v) => ((HOPS[v] ?? 0) > (HOPS[b] ?? 0) ? v : b), ENTRY);
    s = walkTo(s, deepest);
  }

  if (contained(s)) break;

  // (e) 收工：走回入口 → 上浮 → 回港（SPEC §9「离洞必须走回入口门户」——回程是一段真实的路）。
  s = walkTo(s, ENTRY);
  s = executeAscent(topUp(s), 'normal').state;
  assert(s.run != null, '3: 从入口正常上浮不该直接把 run 收掉（结算走 handleReturnToPort）');
  const back = handleReturnToPort(s);
  assert(back.state.run === null, '3: 回港后 run 应为 null');
  s = back.state;

  // (f) 港口组装（SPEC §6.1「洞内材料 + 港口组装」）：料换装置，装置是唯一不蒸发的进度。
  //     **先过解锁链**：图纸此刻已随背包并进仓库 ⇒ flag 自动置（acquireIntoProfile 单点）；
  //     再模拟「找 Otto 谈过」（NPC 对话链属港口侧车道·由那边的门守·这里只把它当前置置上）。
  // 洞外银补给（见 OUTSIDE_SILVER_PER_TRIP）：本门测的是**这套循环走不走得通**，不是「洞自带的银够不够」。
  s = { ...s, profile: acquireIntoProfile(s.profile, [{ itemId: SILVER_NODULE_ITEM_ID, qty: OUTSIDE_SILVER_PER_TRIP }]) };

  if (dives === 1) {
    assert(
      s.profile.flags.has(ACEPHALUM_BLUEPRINT_FLAG),
      '3f: 回港并包之后图纸的 flag 应自动置位（items.json 的 story.setsFlag ⇒ acquireIntoProfile 单点·洞内侧不手写）',
    );
    assert(
      assembleLockReason(s) === 'locked',
      '3f: **只有图纸还不够**——没找 Otto 谈过之前仍然造不出来（解锁链刻意分两段）',
    );
    s = talkedToOtto(s);
  }
  const madeBefore = countInInventory(s.profile.inventory, ACEPHALUM_INHIBITOR_ITEM_ID);
  s = assembleItem(s, ACEPHALUM_INHIBITOR_ITEM_ID, 99);
  assembled += countInInventory(s.profile.inventory, ACEPHALUM_INHIBITOR_ITEM_ID) - madeBefore;

  // **无软锁**：每一潜都得有**不可逆**的进展（棘轮：采出的银 / 钉住的格子 / 组装出的装置）。
  // 刻意不比「总菌团数降了没有」——跨潜次回满是设计（SPEC §6.2），比那个必然假红。
  assert(
    harvests > harvestsBefore || stakesPlaced > stakesBefore || sealedOf(s).length > sealedBefore || assembled > 0,
    `3: 第 ${dives} 潜什么棘轮都没推动（采银 / 钉装置 / 组装全没发生）＝软锁`,
  );

  // (g) 再潜（真实「行前装包」轨：背得下几根就带几根）。
  const carry = countInInventory(s.profile.inventory, ACEPHALUM_INHIBITOR_ITEM_ID);
  s = observe(
    startDiveFromPoi(s, POI!, {
      carryItems: carry > 0 ? [{ itemId: ACEPHALUM_INHIBITOR_ITEM_ID, qty: carry }] : undefined,
    }),
  );
  assert(s.run != null, '3: 再潜应成功');
}

assert(contained(s), `3: 应在 ${MAX_DIVES} 潜内「sealed ∪ 已清空」覆盖全图（实际卡住了）`);
assert(dives >= 2, '3: 通关至少要跨两潜（第一潜连组装权都没有 ⇒ 必须回港走完解锁链再来·改设计 A/B）');
assert(
  harvests > 0 && stakesPlaced > 0 && assembled > 0 && finalCleared,
  `3: 四个动作都该真的发生过（采矿 ${harvests} / 组装 ${assembled} / 钉桩 ${stakesPlaced} / 收官清空 ${finalCleared}）`,
);
// **割点优先**（2026-07-26 换轴·原断言是「每一台都必须在割点上」）：
// 引擎从不限制装置只能钉割点（`installBlockedReason` 只看「清干净了没」），SPEC §7 的「切连通」说的是
// **正解**——一台装置切下一整片最省。图密到割点不够用时（作者 2026-07-26 把洞改成密集房间后即如此），
// 旧断言会把「玩家把剩下的普通节点也钉了」判成违规，等于用一条过窄的断言反推「洞不许变密」。
// 现在守的是那条真的该守的性质：**只要还有没封的割点，就不许先去钉普通节点**（贪心必须先吃割点）。
const nonArtSealed = sealedOf(s).filter((id) => id !== ENTRY && !ARTS.includes(id));
assert(
  nonArtSealed.length === 0 || ARTS.every((a) => sealedOf(s).includes(a)),
  `3: 割点优先被破坏——钉了普通节点 ${nonArtSealed.join('/')}，但还有割点没封（SPEC §7「切连通」是正解：` +
    '一台装置切下一整片最省；只有割点全封完、图仍未封住时才该往普通节点上补）',
);
L(
  `  3 完整循环：${dives} 潜 · 采银 ${harvests} 次（刻意留一份不采空）· 港口组装 ${assembled} 台 · ` +
    `钉下 ${stakesPlaced} 台于割点 ${sealedOf(s).filter((id) => id !== ENTRY).join('/')} · 收官清空 ✓`,
);

// ============================================================
// §2 洞里只有菌团（SPEC §8）
// ============================================================
{
  assert(seenEnemyIds.size > 0, '2: 整趟里总该打过点什么（一个敌人都没见过 ⇒ 上面的循环没真跑）');
  for (const id of seenEnemyIds) {
    assert(
      /^enemy\.acephalum_legion_[sml]$/.test(id),
      `2: 洞里只该有菌团（SPEC §8）——出现了 ${id}。别往这个 zone 撒 ambient 敌人 / 战斗事件：` +
        '车道④ 按 encounterId 前缀判定「这场打完该把哪个节点清零」，混进别的遭遇会打架。',
    );
  }
  L(`  2 只有菌团：出现过的敌人 ${[...seenEnemyIds].sort().join(' / ')} ✓`);
}

// ============================================================
// §4 结局（SPEC §10）
// ============================================================
{
  assert(endingSeen === 1, `4: 结局应恰好触发一次（实际 ${endingSeen} 次）`);
  assert(s.profile.flags.has(CLEARED_FLAG), '4: 触发时应置下一次性标记（这一张图的那一个）');
  const ev = getEventById(ACEPHALUM_ENDING_EVENT_ID)!;
  assert((ev.weight ?? 0) === 0, '4: 结局事件 weight 应为 0（不进随机池·只由引擎直接路由）');
  assert((ev.options ?? []).length > 0, '4: 结局事件应有可选项（否则玩家出不去这一屏）');
  for (const o of ev.options ?? []) {
    assert(o.outcome?.triggerCombatId == null, '4: 结局不该拉战斗（SPEC §10「不需要它突然长出攻击力」）');
    // Outcome 根本没有「扣血」这条通道（deltas 只管 stamina/oxygen/nitrogen），所以「它没有攻击力」
    // 在数据层的等价物就是这三条：不拉战斗、不弄死人、也别拿资源当惩罚（SPEC §10「不需要它突然长出攻击力」）。
    assert(o.outcome?.endDive !== 'death', '4: 结局不该弄死人');
    for (const [k, v] of Object.entries(o.outcome?.deltas ?? {}))
      assert((v ?? 0) >= 0, `4: 结局不该扣资源当惩罚（${k}=${v}）`);
    assert((o.outcome?.loot ?? []).length === 0, '4: 结局不该发东西（这一幕是演出·不是宝箱）');
    assert(
      o.outcome?.setProfileFlags == null && o.outcome?.applyFlags == null,
      '4: 结局事件不该自己置 flag（一次性由引擎单点守·别开第二个写口）',
    );
  }

  // 重进不重复触发：再潜一次（没钉住的格子会回满·SPEC §6.2），把场态压成「只剩门口旁边一格」再打一场胜仗
  // ——引擎若没守住一次性，这一刻就会再放一次结局。
  let re = observe(startDiveFromPoi(handleReturnToPort(s).state, POI!));
  assert(re.run != null, '4: 通关后应还能再进这个洞（打通 ≠ 洞消失）');
  const pmap = pmapOf(re);
  const f = readAcephalumField(pmap);
  const victim = NODE_IDS.find((v) => v !== entryNodeId(pmap) && !f.sealed.includes(v));
  assert(victim != null, '4: 总该有个没钉住的格子可用来造这个局面');
  const setField = (only: string | null): void => {
    const next: InfestationMap = {};
    for (const [id, cell] of Object.entries(readAcephalumField(pmap).infestation))
      next[id] = { ...cell, count: id === only ? 1 : 0 };
    pmap.infestation = next;
  };
  // 先把全图压平走到 victim 的隔壁（沿途无战斗、也长不出东西——再生只从非 0 的邻居取源）。
  setField(null);
  re = walkTo(re, nbrs(victim!)[0]);
  // 再把 victim 点着，并把移动时钟归零（下一步是第 1 步 ⇒ 不触发再生·`REGROW_EVERY_STEPS` 的倍数才触发）
  // ⇒ 这一步之后全图必然又是「覆盖完成」，把「会不会再放一次结局」单独暴露出来。
  setField(victim!);
  re = { ...re, run: { ...re.run!, acephalumSteps: 0 } };
  const seenBefore = endingSeen;
  re = step(re, victim!); // 走进去 → 开战 → 打完 ⇒ 全图再次「覆盖完成」
  assert(contained(re), '4: 这一局面打完后应再次覆盖全图（否则下面那条断言没意义）');
  assert(endingSeen === seenBefore, '4: 通关后重进、再次清空，**不该**再触发一次结局');
  L(`  4 结局：${ACEPHALUM_ENDING_EVENT_ID} 已注册 · 覆盖完成即触发 · 恰好一次 · 零战斗零伤害 · 重进不复触发 ✓`);
}

// ============================================================
// §5 银矿失守之后（SPEC §12.1「采空是代价，不是绝路」·真实 zone·**独立的一趟**）
// ============================================================
//
// §3 那条通关循环演的是 SPEC §12.1 那个决策的**一半**：留一份银不采空 ⇒ 那一格保持干净。
// 本节演另一半，而且一步不省地真跑：**真采空一次 → 出洞 → 再潜 → 那一格已经被占据、走进去就得打 →
// 打穿 → 花一台装置把它重新钉死**。
//
// 同一节钉死 **2026-07-25 改设计 B 的分水岭**：采空的代价落在**银矿那一格**上，**入口一步都不退**
// （洞口那台科技派留下的装置一直在运转）⇒ 旧设计里的「入口失守 / 收工也要打门口那一场」整条作废。
// 这条不是散文——旧版那三条断言全部翻面写在下面，改回去就会红。
{
  let t = observe(startDiveFromPoi(talkedToOtto(freshPort()), POI!));
  assert(t.run != null && t.run.currentNodeId === ENTRY, '5: 独立一趟应从入口起手');

  // (a) **真采空**（§3 刻意不做的那一步）。承载灌大 ⇒ 银全留在背包里（背包账属 -device 门）。
  t = walkTo(t, SILVER); // 银未采空 ⇒ 那一格干净 ⇒ 一步就到
  let picks = 0;
  for (let i = 0; i < 64 && silverNoduleRemaining(pmapOf(t)) > 0; i++) {
    t = observe(mineSilverNodule(topUp(t)));
    picks++;
  }
  assert(picks > 1 && silverNoduleRemaining(pmapOf(t)) === 0, `5a: 那处矿应能被真的采空（采了 ${picks} 次）`);
  assert(readAcephalumField(pmapOf(t)).silverDepleted === true, '5a: 采空 ⇒ 派生态翻成 true（那一格退回普通节点）');
  assert(isNodeClear(fieldOf(t), SILVER), '5a: 采空**当潜**它仍是 0（失去的是「不长东西」的资格·不是当场长出来）');

  // (b) 进去转一圈把菌团料带回来（一台装置＝洞内料 + 银 + 金币·SPEC §6.1）。来回踩同一条边即可：
  //     走动本身就是再生时钟（SPEC §4），长回来的每一团都是下一次的料。
  const NB = nbrs(SILVER).find((v) => v !== ENTRY) ?? ENTRY;
  for (let i = 0; i < 24 && !canAssembleItem(
    [...t.profile.inventory, ...t.run!.inventory], t.profile.bankedGold, ACEPHALUM_INHIBITOR_ITEM_ID, t.profile.flags,
  ).ok; i++) {
    t = step(t, t.run!.currentNodeId === SILVER ? NB : SILVER);
  }

  // (c) 收工：走回入口 → 上浮 → 回港组装。
  //     ⚠ **旧设计的翻面**：这一路上门口那一场**根本不存在**——入口恒干净，走到就能上去。
  t = walkTo(t, ENTRY);
  assert(isNodeClear(fieldOf(t), ENTRY), '5c: 入口恒干净（改设计 B·不是「刚好被清过」）');
  assert(!isAscentBlocked(t.run!) && !isCombatAscentBlocked(t), '5c: 站在入口上随时能上浮（出口无条件）');
  t = executeAscent(topUp(t), 'normal').state;
  assert(t.run != null, '5c: 从入口正常上浮不该被挡');
  t = handleReturnToPort(t).state;
  const made0 = countInInventory(t.profile.inventory, ACEPHALUM_INHIBITOR_ITEM_ID);
  t = assembleItem(t, ACEPHALUM_INHIBITOR_ITEM_ID, 1);
  assert(
    countInInventory(t.profile.inventory, ACEPHALUM_INHIBITOR_ITEM_ID) === made0 + 1,
    '5c: 采空这一趟带回来的料应至少够组装一台（否则「花一台装置把那一格重新钉死」在真轨上不可达）',
  );

  // (d) **再潜：门口照样是干净的，起手不开战**（旧设计里这里是「起手就打门口那一场」——整条作废）。
  t = observe(startDiveFromPoi(t, POI!, { carryItems: [{ itemId: ACEPHALUM_INHIBITOR_ITEM_ID, qty: 1 }] }));
  assert(t.run!.currentNodeId === ENTRY, '5d: 再潜仍从入口起手');
  assert(isNodeClear(fieldOf(t), ENTRY), '5d: 入口跨潜次仍恒干净（洞口那台装置一直在运转）');
  assert(t.phase.kind !== 'combat', '5d: **起手不该开战** —— 「收工/开工都要打门口那一场」在改设计 B 下整条作废');
  assert(!isAscentBlocked(t.run!) && !isCombatAscentBlocked(t), '5d: 一进洞就想上去也随时可以（出口永远开着）');
  assert(
    !isNodeClear(fieldOf(t), SILVER),
    '5d: 采空后的银矿节点跨潜次回满（SPEC §6.2/§12.1·你的开采让洞变难·代价落在这一格）',
  );

  // (e) **走进那一格就得打**（SPEC §5.1 到站遭遇）——采空的代价是一场真实的战斗，不是一句提示。
  //     顺带：脚下这一格没清干净时「弃战上浮」不给（纵深防御·SPEC §9·非空对照＝上一条的入口）。
  t = observe(moveToNode(topUp(t), SILVER));
  assert(t.phase.kind === 'combat', '5e: 走进被占据的银矿节点应自动开战');
  assert(
    t.phase.kind === 'combat' && acephalumEncounterNodeId(t.phase.combat.encounterId) === SILVER,
    '5e: 那一场应挂在**银矿节点**上（回写靠 encounterId 里编的 nodeId）',
  );
  // ⚠ 这一条在这里是**端到端 sanity，不是真覆盖**：站在非 `ascent_point` 的银矿节点上，旧判据
  //   （`isAscentBlocked` ⇐ `canFreeAscend:false` + 不在 ascent_point）本来就已经 true ⇒ 换成菌势的门
  //   之前它也是 true。**真覆盖在 `playthrough-acephalum-device` §5e3**（夹具的第二上浮口 `d`：
  //   区域封口判据在 `ascent_point` 上恒 false，只有菌势那条门挡得住）。别把这里当成守它的地方。
  assert(isCombatAscentBlocked(t), '5e: 脚下没清干净 ⇒ 战斗里不该出现「弃战上浮」（SPEC §9）');
  {
    // 纵深防御：就算有人绕过按钮直呼引擎，也上不去、也不结算（人留在水里·不掉减压病）。
    const forced = executeAscent(topUp(t), 'normal');
    assert(forced.state.run != null && forced.bendsType === 0, '5e: 直呼 executeAscent 也应被挡下（不结算·不掉人）');
    assert(forced.state.run!.currentNodeId === SILVER, '5e: 被挡下的上浮不该把人挪走');
    // **战斗态不许被丢掉**（2026-07-25 复审补）：挡下上浮若顺手把 phase 换成 dive/rest，那这条纵深防御
    // 自己就成了零成本脱战（不扣氧、存活菌团数不回写）。断言 phase 仍是 combat ＝ 把那个后门焊死。
    assert(forced.state.phase.kind === 'combat', '5e: 被挡下的上浮**不该丢掉战斗态**（否则挡上浮＝免费脱战）');
    assert(
      forced.state.phase.kind === 'combat' && forced.state.phase.combat.encounterId === (t.phase as { combat: { encounterId: string } }).combat.encounterId,
      '5e: 被挡下的上浮不该换掉这一场（同一场遭遇原样留着）',
    );
  }

  // (f) 打穿 ⇒ 归 0 ⇒ 走得动了。菌团一次也不还手 ⇒ 这一场永远打得完（SPEC §5.4「不会锁死」）。
  t = fightThrough(t);
  assert(isNodeClear(fieldOf(t), SILVER), '5f: 打赢后那一格应归 0');

  // (g) **重新钉死**（SPEC §12.1 最后一行）：花掉那一台 ⇒ 那一格恒 0 ⇒ 下一潜走过去不再开战。
  const sealedBefore = sealedOf(t).length;
  t = observe(installInhibitor(topUp(t)));
  assert(sealedOf(t).length === sealedBefore + 1 && sealedOf(t).includes(SILVER), '5g: 银矿节点应能被真正 seal');
  t = walkTo(t, ENTRY);
  t = executeAscent(topUp(t), 'normal').state;
  t = handleReturnToPort(t).state;
  t = observe(startDiveFromPoi(t, POI!));
  assert(fieldOf(t)[SILVER]?.count === 0, '5g: 钉死后的银矿节点跨潜次恒 0（代价是一台装置）');
  t = observe(moveToNode(topUp(t), SILVER));
  assert(t.phase.kind !== 'combat', '5g: 钉死之后走过去不再开战 —— 那一台买回来的正是这个');

  L(
    `  5 银矿失守：真采空（${picks} 次）· 出洞回港组装 · 再潜那一格已被占据、走进去真开战（弃战上浮被挡 · 直呼引擎也挡）· ` +
      '打穿即可推进 · 花一台重新钉死后走过去不再开战 · **全程入口纹丝不动（起手不开战 / 随时上得去）** ✓',
  );
}

// ============================================================
// §6 通关之后：洞里不再长菌（改设计 B·作者 2026-07-25）
// ============================================================
//
// 「打通了这个洞」在改设计 B 里有一个具体的机制后果：`flag.acephalum_cleared` 之后**跨潜次不再回满、
// 同一潜内的再生时钟也不再结算** ⇒ 洞变成一张安全的资源图。少了任一半都会露馅：只停回满而不停时钟，
// 你清完的图会在走回入口的路上又长起来；只停时钟而不停回满，第二天进来它照样是满的。
{
  // 先把场态压平（＝「你刚把这个洞清干净」的现场·§4 那段造局面留下的残余不该混进来）。
  const pmap = pmapOf(s);
  const flat: InfestationMap = {};
  for (const [id, cell] of Object.entries(readAcephalumField(pmap).infestation)) flat[id] = { ...cell, count: 0 };
  pmap.infestation = flat;
  const port = handleReturnToPort(s).state;
  assert(port.profile.flags.has(CLEARED_FLAG), '6: 前置——这一档已经通关');

  let t = observe(startDiveFromPoi(port, POI!));
  assert(totalCount(t) === 0, '6: 通关后**跨潜次不再回满**（洞里不再长菌·SPEC §6.2 的回满在此关掉）');
  assert(t.phase.kind !== 'combat', '6: 起手当然也不会开战');
  const WALK = 12; // ≫ REGROW_EVERY_STEPS ⇒ 通关前这么走必然长好几轮
  for (let i = 0; i < WALK; i++) t = step(t, nbrs(t.run!.currentNodeId!)[0]);
  assert(
    totalCount(t) === 0,
    `6: 通关后同一潜内走 ${WALK} 步也不长（再生时钟停·否则清完的图会在回程路上又长起来）`,
  );
  assert((t.run!.acephalumSteps ?? 0) >= WALK, '6: 步数照记（停的是再生结算，不是时钟本身）');

  // **非空对照**：把通关标记拿掉，**同一张图**跨潜次照样回满 ⇒ 上面两条不是「场态本来就空」的废话。
  const relapsed = {
    ...port,
    profile: { ...port.profile, flags: new Set([...port.profile.flags].filter((f) => f !== CLEARED_FLAG)) },
  };
  const ctl = startDiveFromPoi(relapsed, POI!);
  assert(totalCount(ctl) > 0, '6 非空对照：没有通关标记时同一张图跨潜次照样回满（SPEC §6.2）');
  L(`  6 通关之后：跨潜次不回满 · 同一潜走 ${WALK} 步也不长 · 拿掉标记则照常回满（非空对照）✓`);
}

// ============================================================
// §7 非空对照：别的 zone 的「弃战上浮」照常可用（零回归）
// ============================================================
{
  // §5 那条门加在 `isCombatAscentBlocked` 上，它是 CombatView 那颗「弃战上浮」的唯一判据。
  // 若它在别处也开始返 true，全游戏的战斗脱离出口就被悄悄关掉了 —— 这一节把「非菌势 run 上与旧判据
  // 逐字节等价」钉死（含一个**真的会出按钮**的正例，避免「全 true 也能全绿」的空对照）。
  // ⚠ 本节曾在 2026-07-26 因垂帘短暂变红（那只当时照抄了一条同款「脚下没清干净 ⇒ 上不去」的门）。
  // **修的是垂帘、不是这条断言**：垂帘落在开阔水，§8.2 要的是位置语义（`isZoneAscentBlocked` 已经在做），
  // 照抄洞穴语义会让它的第一场遭遇零出口。⇒ 这里**照旧只排除菌势自己**，别为了让新 boss 过关而把
  // 断言改松成白名单——它是「谁往 `isCombatAscentBlocked` 上加东西，谁就要先证明那不是洞穴语义」的看门人。
  const anchors = listChartAnchors().filter((p) => p.zoneId !== ZONE_ID);
  assert(anchors.length > 0, '7: 应有别的 anchor 可作对照');
  let sawAvailable = false;
  for (const a of anchors) {
    const o = startDiveFromPoi(freshPort(), a);
    if (!o.run) continue;
    assert(
      isCombatAscentBlocked(o) === isAscentBlocked(o.run),
      `7: 非菌势 run（${a.zoneId}）上新判据应与旧判据逐字节等价 —— 菌势的门不该漏到别的 zone`,
    );
    if (!isCombatAscentBlocked(o)) sawAvailable = true;
  }
  assert(sawAvailable, '7: 至少要有一个 zone 的「弃战上浮」仍然可用（否则这一节是空对照）');
  L(`  7 非空对照：${anchors.length} 个非菌势 anchor 上「弃战上浮」判据与旧的逐字节一致，且仍有可用者 ✓`);
}

pt.done();
