// 过渡与移动（#106 拆分自 dive.ts）：currentMoveCost（洋流）/ applyTransit（tick + 声呐脉冲归 off）/
// moveToNode（按节点 kind 分发·猎手与伏击经 dive-stalker）。
// 声呐重做（车道 4·感知重做 SPEC §2.2）：移动＝新一回合＝声呐脉冲消散归 off（不再跨回合持续/到站自动扫）——
// ping 是一记瞬时动作，扫在你停留的那一站。

import type { GameState, DiveNode, CurrentStrength } from '@/types';
import { tickTurns, evalCondition } from './events';
import { appendLog } from './state';
import { executeDeath, anoxiaDeath, MADNESS_ASCENT_CAUSE } from './death';
import { enterNodeSelection } from './dive-select';
import { breatheAtAirPocket } from './dive-actions'; // 气穴到达即换气（quirk #292 的活口·见 moveToNode）
import { stalkerStep, weakStalkerStep, maybeApproachEncounter } from './dive-stalker';
import { startCombat } from './combat';
import { buildWarrenArrival } from './combat-warren';
import {
  isScarletGrounds,
  scarletCurrentEncounterId,
  scarletSeabedIntroDue,
  spawnScarletPursuer,
  SCARLET_INTRO_EVENT_ID,
} from './scarlet-hunt';
import {
  resolveHorrorSapienTier,
  horrorSapienChance,
  buildInhabitedCorpseEncounter,
} from './horror-sapien';
// 菌势 boss 的通行层接线（SPEC §4/§5.1·车道④）：推进门 / 移动时钟 / 到站遭遇。
// 三者在非菌势 run 上恒短路成 no-op（见 acephalum-run.ts 档头）⇒ 其它 zone 的移动语义逐字节不变。
import {
  acephalumArrivalEncounter,
  acephalumMoveBlockReason,
  acephalumTransitPatch,
} from './acephalum-run';
// 垂帘 boss 的通行层接线（SPEC §4.2·车道④）：推进门 / 到站开战。**没有第三条**——
// 时钟挂战斗回合而不是移动回合（与菌势镜像），所以这只 boss 一个 transit patch 都不需要。
// 两者在非垂帘 run 上恒短路成 no-op（见 veil-run.ts 档头）⇒ 其它 zone 的移动语义逐字节不变。
import { veilMoveBlockReason } from './veil-run';
import { veilArrivalCombat } from './veil-arrival'; // 「开战 + 补场态」那一步（2026-09-02 从 veil-run 抬出·见该文件档头）

/** 编译期穷尽性检查：将来新增 NodeKind 却忘了在 moveToNode 里处理时，这里会直接报类型错误。 */
function assertNever(x: never): never {
  throw new Error('Unhandled NodeKind: ' + JSON.stringify(x));
}

/**
 * 洋流（海图 POI 修正）对每次节点移动的额外消耗：逆流费力（体力）+ 呼吸更重（氧气）。
 * 纯函数，便于回归断言。none / 未设 → 0。
 */
export function currentMoveCost(
  current: CurrentStrength | undefined,
): { stamina: number; oxygen: number } {
  if (current === 'strong') return { stamina: 8, oxygen: 2 };
  if (current === 'mild') return { stamina: 3, oxygen: 1 };
  return { stamina: 0, oxygen: 0 };
}

/**
 * 过渡到目标节点：tick 过渡回合（1 + 深度差/5）+ 洋流额外消耗 + 叙事日志，并切换 depth/node。
 * 纯过渡，不做死亡判定（moveToNode 紧接着查氧气死亡 + 地点缝 seam 门）。
 */
function applyTransit(state: GameState, target: DiveNode): GameState {
  const run = state.run!;
  const transitionTurns = 1 + Math.floor(Math.abs(target.depth - run.currentDepth) / 5);

  // 负伤系统整套下线（战斗系统改版 2026-07-10）：原移动 tick 氧耗 × o2CostMult / 洋流 × staminaCostMult 折算已删（恒 1）。
  let ticked = tickTurns(run, transitionTurns);
  // 菌势移动时钟 + 来时节点（SPEC §4/§5.2.1）：与 currentNodeId 写在**同一点**——时钟单位就是「移动回合」，
  // 位置换了一格、步数就走了一格，中间没有第二个写入者。非菌势 run ⇒ 恒 {} ⇒ 展开后逐字节不变。
  // （该函数顺带把到期的再生结算写回持久感染态——场态不住 RunState·见 acephalum-run.ts。）
  const acephalum = acephalumTransitPatch(state, target);
  // 声呐脉冲消散（感知重做 SPEC §2.2「ping 才扫、不 ping 不扫」）：移动＝新一回合＝上一站那记 ping 荡散归 off。
  // 想在新一站看＝到站后再 ping 一记（付电 + 暴露）。旧「持续开/关 + 到站自动扫」双态状态机已删。
  ticked = {
    ...ticked,
    currentDepth: target.depth,
    currentNodeId: target.id,
    ...acephalum,
    visitedNodeIds: [...ticked.visitedNodeIds, target.id],
    sensors: { ...ticked.sensors, sonar: 'off' },
  };

  // 洋流（海图 POI 修正）：每次移动额外耗体力 + 氧气（在死亡判定前应用，使洋流耗氧也能致死）。向上取整。
  const curCost = currentMoveCost(run.diveModifier?.current);
  const hasCurrentCost = curCost.stamina > 0 || curCost.oxygen > 0;
  if (hasCurrentCost) {
    ticked = {
      ...ticked,
      stats: {
        ...ticked.stats,
        stamina: Math.max(0, ticked.stats.stamina - Math.ceil(curCost.stamina)),
        oxygen: Math.max(0, ticked.stats.oxygen - Math.ceil(curCost.oxygen)),
      },
    };
  }

  let s: GameState = { ...state, run: ticked };
  s = appendLog(s, {
    tone: 'system',
    text: `你向下游了 ${transitionTurns} 回合，到达 ${target.depth}m。`,
  });
  if (hasCurrentCost) {
    s = appendLog(s, {
      tone: 'realistic',
      text:
        run.diveModifier?.current === 'strong'
          ? '逆着急流游，关节和肺都在抗议。'
          : '洋流推着你，多费了点力气。',
    });
  }
  return s;
}

/** 玩家点选了一个节点 → 进入该节点。过渡耗回合，再按节点 kind 决定下一步 */
export function moveToNode(state: GameState, nodeId: string): GameState {
  const run = state.run;
  if (!run || !run.map) return state;
  const target = run.map.nodes[nodeId];
  if (!target) return state;

  // 菌势推进门（SPEC §5.1「当前节点必须清干净才能移动」）：拒绝**在过渡之前**——被堵住不该收氧气和回合的费；
  // 给一条可读理由（不是静默失败·NodeSelectView 用同一个谓词把出口一并置灰）。非菌势 run ⇒ 恒 null ⇒ 逐字节不变。
  const acephalumBlocked = acephalumMoveBlockReason(state);
  if (acephalumBlocked) return appendLog(state, { tone: 'system', text: acephalumBlocked });

  // 垂帘推进门（SPEC §4.2「推进要求当前节点清空」）：同上一条的形状——两只 boss 刻意复用同一套通行语法，
  // 只换里面的时钟。⇒ 玩家不能留着活的功能体一路冲到帘首。非垂帘 run ⇒ 恒 null ⇒ 逐字节不变。
  const veilBlocked = veilMoveBlockReason(state);
  if (veilBlocked) return appendLog(state, { tone: 'system', text: veilBlocked });

  // 迷路图：重访已到过的节点时事件不重播（用 append-only 的 visitedNodeIds 判定，首次到达尚不在表里）
  const isRevisit = run.visitedNodeIds.includes(target.id);

  // 过渡（tick + 洋流消耗 + 叙事）
  let s = applyTransit(state, target);

  // —— 气穴到达即换气（作者 2026-08-02 拍·**必须在缺氧判定之前**）——
  // 这是 quirk #292「氧≤0 一律溺亡」唯一的活口：气穴回满氧且不收任何费用，所以「最后一格游进气穴」
  // 应当真的救得回来，而不是差一口气死在门口（`applyTransit` 已把 currentNodeId 换成 target）。
  // 改成到达自动触发（而非 RestView 里那颗按钮）的理由：判定就发生在到达那一刻，留给玩家按一下的时机
  // 根本不存在。已吸空的气穴 ⇒ 函数内自己 no-op（只写一行日志）⇒ 救不了你，这是有意的。
  if (target.kind === 'air_pocket') s = breatheAtAirPocket(s);

  // 检查氧气死亡（洋流耗氧也算）·判定单点在 death.ts::anoxiaDeath（quirk #292）
  {
    const drowned = anoxiaDeath(s);
    if (drowned) return drowned;
  }
  // 地点缝 seam（二态致命节点门·**DORMANT**·见 types/dive.ts DiveNode.seam）：进入声明了 seam 的节点时，
  // 若玩家不具备 seam.bypassCapability 能力 → 视作「疯狂上浮」当场致死（复用 evalCondition 的 hasCapability
  // 双源扫描：装备 + 背包·同 events.ts）。当前 0 节点声明 seam ⇒ 此检查永不触发 ⇒ 运行时逐字节不变。
  if (
    target.seam &&
    !evalCondition(s, { kind: 'hasCapability', capability: target.seam.bypassCapability })
  ) {
    return executeDeath(s, MADNESS_ASCENT_CAUSE);
  }

  // 菌势到站遭遇（SPEC §5.1「目标节点有菌 → 自动进入战斗」）：组合按该节点**此刻的菌团数 + 深度**现构
  // （acephalum.ts::buildAcephalumEncounter·三体型 hitsToKill 1/3/10）。摆在猎手/伏击分发**之前**——
  // 这洞里唯一的敌人就是菌团（SPEC §8），不该再叠一层追猎。目标已清空 / 非菌势 ⇒ null ⇒ fall through 旧路径。
  const acephalumEnc = acephalumArrivalEncounter(s, target);
  if (acephalumEnc) return startCombat(s, acephalumEnc);

  // 垂帘到站开战（SPEC §4.2「有活物则自动开战」）：**开战 + 补场态收成一步**（`CombatState.veil` 要在
  // startCombat 造出实例之后才填得了·见 veil-arrival.ts::veilArrivalCombat 档头）——所以这里返回的是
  // 已经开好的 state 而不是一个 encounter。同样摆在猎手/伏击分发之前：帘幕里唯一的敌人就是它自己。
  const veilCombat = veilArrivalCombat(s, target);
  if (veilCombat) return veilCombat;

  // 高警觉 + 该 zone 有潜伏捕食者 → 遭遇（先于节点 kind 分发；摸黑可避免）。四条路径：
  //   - 猩红暴君 boss（zone.scarlet_tyrant_grounds·engine/scarlet-hunt.ts·猩红暴君boss SPEC §4/§7/§8）→
  //     独立编排的逐波追猎，**不读 huntEnabled**（§11.3⑤·该字段产者 #318 起＝zone.hunts·猩红地盘刻意不标）：wave0 到海床节点触发
  //     开场事件；wave>=1 时无追猎者→现身，有追猎者→推进（复用与 huntEnabled 分支相同的 stalkerStep 主体）。
  //   - 深 band（run.huntEnabled·猎手 SPEC Phase 1）→ 有位置的逼近猎手（出现→逼近→接触才伏击·非接触则照常进节点）；
  //   - 浅水弱变体（猎手 Q3·zone.weakHunts 数据 opt-in·浅水线下小概率）→ 同款逼近猎手的弱版（weakStalkerStep
  //     返回 null＝没 opt-in/没现身 → fall through 旧路径＝逐字节不变）；
  //   - 其它（POI 下潜 / 旧路径）→ 旧 alert→伏击瞬时遭遇（逐字节不变·守 playthrough-stealth §4-§6）。
  if (isScarletGrounds(s.run!)) {
    const encId = scarletCurrentEncounterId(s.run!);
    if (encId !== null) {
      if ((s.run!.scarletWave ?? 0) === 0) {
        // wave0：还没打过第一波——到海床节点（seabedNodeIds）触发开场事件，outcome 引第一波战斗。
        if (scarletSeabedIntroDue(s.run!, target.id)) {
          return { ...s, phase: { kind: 'dive', subPhase: { kind: 'event', eventId: SCARLET_INTRO_EVENT_ID } } };
        }
      } else if (!s.run!.stalker) {
        // 上一波已胜、这一波的追猎者还没现身 → 隔几跳现身（STALKER_SPAWN_HOPS·同猎手 SPEC §2.4 惯例）。
        const pursuer = spawnScarletPursuer(s.run!);
        if (pursuer) {
          s = appendLog(
            { ...s, run: { ...s.run!, stalker: pursuer } },
            { tone: 'uncanny', text: '黑水更深处，又有一团暗红离开了礁影——朝你来了。' },
          );
        }
      } else {
        // 已有追猎者 → 推进一步（复用猎手主体：逼近 / 搜寻 / 接触判定全同 huntEnabled 路径）。
        const hunted = stalkerStep(s, target, run.currentNodeId ?? undefined);
        if (hunted.contact) return hunted.state;
        s = hunted.state;
      }
    }
  } else if (s.run!.huntEnabled) {
    // run.currentNodeId（applyTransit 前）＝你刚离开的节点 → 对穿接触判定（§5）。
    const hunted = stalkerStep(s, target, run.currentNodeId ?? undefined);
    if (hunted.contact) return hunted.state; // 接触→伏击 combat，提前返回
    s = hunted.state; // 现身 / 逼近 / 跟丢：更新 s（含 run.stalker + 叙事），继续进节点
  } else {
    const weak = weakStalkerStep(s, target, run.currentNodeId ?? undefined);
    if (weak) {
      if (weak.contact) return weak.state; // 弱变体追上 → 伏击 combat（复用浅水池＝小且弱）
      s = weak.state; // 现身 / 逼近 / 跟丢（有它在时旧瞬时伏击让位——捕食者已在场）
    } else {
      const approached = maybeApproachEncounter(s, target);
      if (approached) return approached;
    }
  }

  // 根据节点 kind 决定下一步（声呐重做：到站不自动扫——想看新一站就再 ping 一记·感知重做 SPEC §2.2）
  switch (target.kind) {
    case 'event':
      // 多事件「大房间」(S1)：到房间不自动触发——摆出房内未探 feature ＋ 出口，玩家自己选探哪个 / 走哪条。
      // 重访也走这条：enterNodeSelection 据 activeFlags 过滤掉已探的 feature（探完只剩出口＝安静房间）。
      if (target.features && target.features.length > 0) {
        return enterNodeSelection(s);
      }
      // 重访：（单事件房间）事件已结算过，不重播——退化成一段安静水域（仍可休息/继续/回头）。
      if (isRevisit) {
        s = appendLog(s, { tone: 'realistic', text: '你回到这片水域，只剩自己搅起的沉积慢慢落下。' });
        return { ...s, phase: { kind: 'dive', subPhase: { kind: 'rest' } } };
      }
      if (target.eventId) {
        return { ...s, phase: { kind: 'dive', subPhase: { kind: 'event', eventId: target.eventId } } };
      }
      // 没事件 ID 的 event 节点，退化为休息
      return { ...s, phase: { kind: 'dive', subPhase: { kind: 'rest' } } };

    case 'rest':
    case 'ascent_point':
    case 'air_pocket':
    case 'camp':
      // 休息 / 地标节点都复用 rest subPhase；RestView 按 node.kind 分渲染（普通休息 / 上浮 / 换气 / 扎营）
      return { ...s, phase: { kind: 'dive', subPhase: { kind: 'rest' } } };

    case 'corpse': {
      // 重访已被回收的尸体没意义；未回收则判断有无水鬼占据
      if (target.corpseRecordId && !isRevisit) {
        const record = s.profile.deaths.find((d) => d.id === target.corpseRecordId);
        const tier = resolveHorrorSapienTier(target.depth);
        if (record && tier > 0 && Math.random() < horrorSapienChance(tier)) {
          // 被占据：先打一场战斗；胜/逃后 finalizeVictory/finalizeFlee 自动路由回 corpse subPhase
          const encounter = buildInhabitedCorpseEncounter(record, tier as 1 | 2 | 3);
          return startCombat(s, encounter, { sourceCorpseId: record.id });
        }
        return { ...s, phase: { kind: 'dive', subPhase: { kind: 'corpse', deathRecordId: target.corpseRecordId } } };
      }
      return { ...s, phase: { kind: 'dive', subPhase: { kind: 'rest' } } };
    }

    case 'shop':
      return { ...s, phase: { kind: 'dive', subPhase: { kind: 'rest' } } };

    case 'boss': {
      // The Warren 到达路由（蜂群 boss SPEC §5/§8/§9·三卵室追猎·作者 2026-07-08）：她那间墙未破→封口墙 party；
      // 墙已破→女王阶段遭遇；非她那间且有卵→空卵室（提前凿卵）；已清空→安静水域（重访不重播）。
      // 非 warren 图 / 未落位 ⇒ buildWarrenArrival 返回 null ⇒ 落 rest（逐字节不变）。
      const warrenEnc = buildWarrenArrival(s, target.id);
      if (warrenEnc) return startCombat(s, warrenEnc);
      return { ...s, phase: { kind: 'dive', subPhase: { kind: 'rest' } } };
    }

    default:
      return assertNever(target.kind);
  }
}
