// 节点动作（#106 拆分自 dive.ts）：exploreFeature（房内连探付氧）/ restAtNode / breatheAtAirPocket / campAtNode
// + 菌势 boss 的三个动词 installInhibitor / mineSilverNodule / inspectAcephalumDevice
//   （SPEC §6/§12.1·车道⑤·见文件末尾分节）。
// 连探标记 featureDoneFlag 与 dive-select 共用。
// 作者 06-10：rest/camp 改走 passTurnsWithStalker（猎手同拍推进·接触＝伏击中断不发收益）；
// exploreFeature **保持**裸 tickTurns——「连探的代价延迟到下次移动兑现」是成文设计（见其注释），动它需作者另拍。

import type { GameState } from '@/types';
import { tickTurns } from './events';
import {
  addToInventory,
  appendLog,
  enqueuePickup,
  removeFromInventory,
  totalRunInventoryWeight,
} from './state';
import { anoxiaDeath } from './death';
import { featureDoneFlag, enterNodeSelection } from './dive-select';
import { passTurnsWithStalker } from './dive-stalker';
import { weightForItem } from './items';
import {
  ACEPHALUM_DEVICE_EVENT_ID,
  ACEPHALUM_INHIBITOR_ITEM_ID,
  SILVER_NODULE_ITEM_ID,
  harvestSilverNodule,
  sealNode,
} from './acephalum';
import { acephalumContext, acephalumEndingTrigger, acephalumNodeActions } from './acephalum-run';

/**
 * 多事件房间里「凑近探一处 feature」的回合开销（声呐与房间 SPEC §6/§8「连探付氧」）。
 * 不含洋流移动费（你没离开房间）——只是房内挪近、细看的时间。小值＝连探不致命，但每探都耗氧，
 * 形成「再翻一处还是趁早走」的张力（press-your-luck）。
 */
const FEATURE_EXPLORE_TURNS = 1;

/**
 * 探索当前房间里的一个 feature（多事件房间 S1）。在房内凑近细看：
 *   - 付 FEATURE_EXPLORE_TURNS 回合的氧（不含洋流移动费——你没离开房间）；
 *   - 标记已探（run.activeFlags，回到 enterNodeSelection 时该 feature 不再列出）；
 *   - 触发其事件。
 * 与「移动到新节点」解耦：不切 currentNodeId、不触发接近遭遇（探测只在跨节点 moveToNode 触发——
 * 但连探累积的 alert 会在你**下一次移动**时兑现，故「在大房间里翻太久」自有代价）。
 */
export function exploreFeature(state: GameState, featureId: string): GameState {
  const run = state.run;
  if (!run || !run.map || !run.currentNodeId) return state;
  const node = run.map.nodes[run.currentNodeId];
  const feat = node?.features?.find((f) => f.id === featureId);
  if (!feat) return state;
  const doneFlag = featureDoneFlag(node.id, feat.id);
  if (run.activeFlags.has(doneFlag)) return state; // 已探过（守卫，避免重复触发同一 feature）

  // 连探付氧：房内挪近这处、细看（耗回合 + 灯/声呐随 tick 耗电、深水抬 alert）。标记已探。
  const ticked = tickTurns(run, FEATURE_EXPLORE_TURNS);
  const activeFlags = new Set(ticked.activeFlags);
  activeFlags.add(doneFlag);
  let s: GameState = { ...state, run: { ...ticked, activeFlags } };

  // 氧气死亡判定（与 moveToNode 同口径——连探也会把氧耗到见底）
  {
    const drowned = anoxiaDeath(s);
    if (drowned) return drowned;
  }

  return { ...s, phase: { kind: 'dive', subPhase: { kind: 'event', eventId: feat.eventId } } };
}

/**
 * 休息节点：消耗 N 回合换体力恢复。
 * 作者 06-10：休息不再对猎手「免费」——passTurnsWithStalker 逐回合同拍推进（它逼近/扑诱饵/守口/放弃照常走）；
 * 被它摸上来＝伏击开打、觉没睡完 → 不补体力不发「调整呼吸」叙事（interrupted 短路）。
 */
export function restAtNode(state: GameState, turns: number = 3): GameState {
  let s = state;
  if (!s.run) return s;
  const passed = passTurnsWithStalker(s, turns);
  s = passed.state;
  if (passed.interrupted || !s.run) return s;
  const run = s.run;
  const stats = {
    ...run.stats,
    stamina: Math.min(run.staminaMax, run.stats.stamina + 15),
  };
  s = { ...s, run: { ...run, stats } };
  s = appendLog(s, { tone: 'realistic', text: `你停在此处，调整呼吸。体力恢复 +15。` });
  return s;
}

/**
 * 气穴换气：恢复氧气，不耗回合（一瞬间的事）。
 * 一次性——用过把节点记进 `run.activeFlags`（`air_used:<nodeId>`），重访不再生效，
 * 避免迷路图里来回蹭气穴刷无限氧气。
 */
/** 该节点的气穴用过没有（单一真相·别在 UI 里自己拼 `air_used:` 那个 flag 串）。 */
export function airPocketUsed(state: GameState, nodeId: string): boolean {
  return state.run?.activeFlags.has(`air_used:${nodeId}`) ?? false;
}

/**
 * 气穴换气（**吸满**·一格一次性·作者 2026-08-02 拍）。
 *
 * ⚠ 两条都是同一次拍板的一部分，别只改一半：
 * ① **回满而不是 `+6`**——旧值让气穴成了净亏（试玩实测：绕一趟要 12–14 氧、只回 6），
 *    于是这个地标从来不值得去，它在图上等于不存在。
 * ② **无条件回满，氧已经见底也照吸**（作者原话「到了负数也直接吸满」）——它是缺氧那条硬规则
 *    （quirk #292）唯一的活口：`moveToNode` 在到达气穴时**先**调本函数、**再**判 `anoxiaDeath`
 *    ⇒ 「最后一格游进气穴」是真的能救活自己，而不是差一口气死在门口。
 *
 * 本函数**不扣任何东西**（不 tick 回合、不耗氧）：代价已经付在「游过去」那一段路上了。
 */
export function breatheAtAirPocket(state: GameState): GameState {
  let s = state;
  const run = s.run;
  if (!run || !run.currentNodeId) return s;
  if (airPocketUsed(s, run.currentNodeId)) {
    return appendLog(s, { tone: 'realistic', text: '气穴已经被你吸空了，水面不再晃。' });
  }
  const activeFlags = new Set(run.activeFlags);
  activeFlags.add(`air_used:${run.currentNodeId}`);
  s = { ...s, run: { ...run, stats: { ...run.stats, oxygen: run.oxygenMax }, activeFlags } };
  s = appendLog(s, {
    tone: 'realistic',
    text: '你的头露出水面。空气有股陈年的金属味，但能用。你一直吸到胸口发胀才停下。（氧气回满）',
  });
  return s;
}

/**
 * 扎营点休整：短 / 长两档，消耗回合换体力（长档还排掉一点氮）。
 * 可重复——但 tick 的耗氧是自带代价（与普通 rest 同理，洞里氧气是硬上限）。
 * 作者 06-10：同 restAtNode——猎手同拍推进，被摸上来＝开打且不发任何休整收益（觉没扎完）。
 */
export function campAtNode(state: GameState, mode: 'short' | 'long'): GameState {
  let s = state;
  if (!s.run) return s;
  const turns = mode === 'long' ? 6 : 3;
  const staGain = mode === 'long' ? 30 : 15;
  // 氮气不在原深休息时平白排出（饱和模型：休息这几回合由 passTurnsWithStalker→tickTurns
  // 按 ceiling 自然处理·在原深 N 反而微涨）。排氮只走升浅/上浮——见氮气 SPEC §2 单写者。
  const passed = passTurnsWithStalker(s, turns);
  s = passed.state;
  if (passed.interrupted || !s.run) return s;
  const run = s.run;
  const stats = {
    ...run.stats,
    stamina: Math.min(run.staminaMax, run.stats.stamina + staGain),
  };
  s = { ...s, run: { ...run, stats } };
  s = appendLog(s, {
    tone: 'realistic',
    text:
      mode === 'long'
        ? `你关掉灯，认真扎了一会儿。重新打开灯时状态好多了。（${turns} 回合 · 体力 +${staGain}）`
        : `你卡住自己，听着呼吸。${turns} 回合后再起身，膝盖松了些。（体力 +${staGain}）`,
  });
  return s;
}

// ════════════════════════════════════════════════════════════════════════════
// 菌势 boss · 节点上的三个动词（SPEC docs/spec/深海回响_菌势boss_SPEC.md §6/§12.1·车道⑤）
//
// 三个 action 同一形状，也同一条零回归纪律：**第一句先问 `acephalumNodeActions`**——
// 它在非菌势 run 上恒返回 null，于是别的 zone 里这三个函数是「进来、原样出去」（UI 也压根不渲染入口）。
// 可用性判定不在这儿重写一遍：UI 灰按钮读的是同一个谓词，这里只做程序化触发的兜底（同 NodeSelectView
// 对 locked/moveBlocked 的双层拦截口径）。
// ════════════════════════════════════════════════════════════════════════════

/** 装一台装置要花几个下潜回合的氧（用力动作）。**占位·待作者统一调**（[[defer-number-tuning]]）。 */
const INHIBITOR_INSTALL_TURNS = 2;
/** 装装置的体力开销。**占位·待作者统一调**。 */
const INHIBITOR_INSTALL_STAMINA = 10;
/** 凿一次矿要花几个下潜回合的氧。**占位·待作者统一调**。 */
const NODULE_MINE_TURNS = 2;
/** 凿矿的体力开销。**占位·待作者统一调**。 */
const NODULE_MINE_STAMINA = 12;
/** 凑近细看洞口那台装置要花几个回合（同 `FEATURE_EXPLORE_TURNS` 的口径：房内挪近、细看）。**占位**。 */
const DEVICE_INSPECT_TURNS = 1;

/**
 * **安装抑菌装置**（SPEC §6「抑菌装置＝真血条」/ §7「装置装在割点上，一次废掉整片再生源」）。
 *
 * 清空的节点上装一台 ⇒ 该节点**永久干净**（跨潜次棘轮·`refillBetweenDives` 只放过它们），且**不再作为
 * 邻居的再生来源** ⇒ 把它装在图论割点上，被切出去那一片跨潜次恒 0。**这是整只 boss 唯一不蒸发的进度。**
 *
 * 写世界状态的那一半收口在 `acephalum.ts::sealNode`（幂等·同时把该格清零·别在别处 push `sealed`）；
 * 这里只负责「扣掉背包里那一台 + 付氧付力 + 回选点屏」。
 */
export function installInhibitor(state: GameState): GameState {
  const ctx = acephalumContext(state);
  const acts = acephalumNodeActions(state);
  if (!ctx || !acts || acts.installBlockedReason !== null) return state;
  const nodeId = ctx.run.currentNodeId;
  if (!nodeId || !sealNode(ctx.pmap, nodeId)) return state;

  // 付氧付力（凿岩是用力动作）：与 exploreFeature 同口径的裸 tickTurns——不走 passTurnsWithStalker，
  // 因为这洞里唯一的敌人就是菌团（SPEC §8），没有猎手可同拍。
  const ticked = tickTurns(ctx.run, INHIBITOR_INSTALL_TURNS);
  let s: GameState = {
    ...state,
    run: {
      ...ticked,
      inventory: removeFromInventory(ticked.inventory, ACEPHALUM_INHIBITOR_ITEM_ID, 1),
      stats: { ...ticked.stats, stamina: Math.max(0, ticked.stats.stamina - INHIBITOR_INSTALL_STAMINA) },
    },
  };
  s = appendLog(s, {
    tone: 'realistic',
    text: `你把管口抵住岩壁，一下一下砸进去，直到三片倒刺吃住石头。银盐膏顺着管身渗开，在石面上洇出一圈白。这一格，往后不会再长了。（还剩 ${acts.inhibitorsCarried - 1} 台）`,
  });
  // 氧气死亡判定（与 exploreFeature / moveToNode 同口径——凿桩也会把氧耗到见底）。
  {
    const drowned = anoxiaDeath(s);
    if (drowned) return drowned;
  }
  // 结局（SPEC §10）：这一根若正好把最后一格补上（`sealed ∪ 已清空` 覆盖全图）⇒ 进结局事件，不回选点屏。
  // 战斗那条路径走 `applyAcephalumVictory` 的同一个触发器（一次性由 profile flag 守·见 acephalumEndingTrigger）。
  const ending = acephalumEndingTrigger(s, 'node');
  if (ending !== s) return ending;
  return enterNodeSelection(s);
}

/**
 * **凿银矿**（SPEC §12.1·**整只 boss 的经济学**·2026-07-25 改设计 B：矿点在**入口的相邻节点**，不在入口）。
 *
 * 那处矿是装置的唯一闸门料（1 块银 ＝ 1 台装置），**存量有限、可被采空**，采空跨潜次持久
 * （`harvestSilverNodule` 单写门）。采空之后那一格**退回普通节点**：可被感染、可作再生来源
 * ⇒ **整个洞会因为你的开采而变难**；此后想保住它，只能花掉一台装置把它真正钉死。
 * **出口不受影响**——洞口那台科技派留下的装置一直在运转（改设计 B）。
 *
 * ⇒ 「这趟多凿一次多造一台，还是留住门口旁边那块不长东西的地皮」是一个**不需要任何数值就成立**的玩家决策。
 *
 * 承载先于开采：装不下就**一块都不凿**（而不是凿完再丢），否则持久存量会被背包容量白白吃掉。
 */
export function mineSilverNodule(state: GameState): GameState {
  const ctx = acephalumContext(state);
  const acts = acephalumNodeActions(state);
  if (!ctx || !acts?.nodule || acts.nodule.blockedReason !== null) return state;

  // 承载门（重量制·先查后凿）：dev unlimitedSupplies 照既有口径不计负重。
  const yieldQty = acts.nodule.nextYield;
  const run0 = ctx.run;
  if (
    !run0.devFlags?.unlimitedSupplies &&
    totalRunInventoryWeight(run0.inventory) + weightForItem(SILVER_NODULE_ITEM_ID, yieldQty) > run0.carryWeightLimit
  ) {
    return appendLog(state, { tone: 'system', text: '背包已经装不下了——先腾出地方，这些矿才带得走。' });
  }

  const took = harvestSilverNodule(ctx.pmap);
  if (took <= 0) return state; // 竞态兜底：谓词说还有、写门说没了 ⇒ 什么都不做（绝不发空物品）
  const depletedNow = acts.nodule.remaining - took <= 0;
  const ticked = tickTurns(run0, NODULE_MINE_TURNS);
  let s: GameState = {
    ...state,
    run: {
      ...ticked,
      inventory: addToInventory(ticked.inventory, SILVER_NODULE_ITEM_ID, took),
      stats: { ...ticked.stats, stamina: Math.max(0, ticked.stats.stamina - NODULE_MINE_STAMINA) },
    },
  };
  s = enqueuePickup(s, [{ itemId: SILVER_NODULE_ITEM_ID, qty: took }], '开采');
  s = appendLog(s, {
    tone: 'realistic',
    text: depletedNow
      ? '最后几块凿下来，凿头碰到的只剩素净的岩。这条脉到头了——这一格，从现在起和洞里其它地方没有分别。'
      : `凿头咬进矿脉，敲下几块沉甸甸的料，断面灰白。剩下的还嵌在岩里，下次再来。（余 ${acts.nodule.remaining - took} 块）`,
  });
  {
    const drowned = anoxiaDeath(s);
    if (drowned) return drowned;
  }
  return enterNodeSelection(s);
}

/**
 * **调查洞口那台还在运转的抑菌装置**（2026-07-25 改设计 B·**解锁链第一段**）。
 *
 * 付一个回合的氧凑近细看 → 进 `acephalum.entry_device` 事件 → 事件的 `outcome.loot` 发**抑菌装置图纸**
 * （`item.acephalum_blueprint`）。**引擎不写 flag**：`items.json` 的 `story.setsFlag` 已挂
 * `flag.acephalum_blueprint`，由 `state.ts::acquireIntoProfile` 单点兑现（洞里捡 / 回港并包 / dev 发物
 * 都置位·sticky·幂等）。回港找 Otto 谈过（`flag.otto.acephalum_device`）才造得出装置。
 *
 * ⇒ **第一潜必然是纯侦察**：没图纸就没有 Otto 那段对话，没那段对话组装台上根本没有「抑菌装置」这一条。
 * 这是作者要的节奏——先让玩家空手走一遍这个洞，把「退路会长回来」学会，再给他唯一的对策。
 *
 * 只拿得到一次：可用性谓词 `deviceInspectable` 双源判「已经有图了」（profile flag ∪ 本潜背包）。
 * 走 `exploreFeature` 同款的裸 `tickTurns`（这洞里没有猎手可同拍·SPEC §8）。
 */
export function inspectAcephalumDevice(state: GameState): GameState {
  const ctx = acephalumContext(state);
  const acts = acephalumNodeActions(state);
  if (!ctx || !acts?.deviceInspectable) return state;

  const ticked = tickTurns(ctx.run, DEVICE_INSPECT_TURNS);
  const s: GameState = { ...state, run: ticked };
  {
    const drowned = anoxiaDeath(s);
    if (drowned) return drowned;
  }
  return { ...s, phase: { kind: 'dive', subPhase: { kind: 'event', eventId: ACEPHALUM_DEVICE_EVENT_ID } } };
}
