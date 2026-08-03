// 缺氧规则门（作者 2026-08-02 拍·quirk #292）
//
// 一条规则、两个方向，各自会以不同的方式坏掉：
//
//   §A **氧不再是「买不买得起」的门** —— 拿掉 `checkActionAvailability` 的氧气门之前，氧落进
//       `(0, 最便宜行动的税后耗氧)` 时全部行动判不可用，而死亡判定 `oxygen <= 0` 只在行动**执行后**
//       才跑 ⇒ 人不死也动不了、`legalActions` 为空。三只 `canFreeAscend:false` 的 boss 连「↑ 上浮」
//       都没有 ⇒ 玩家只能关页面。本节钉「氧=1 且体力=0 时仍有可点的行动」。
//
//   §B **氧 ≤ 0 一律溺亡·且优先于胜利/脱战** —— 作者原话「小于等于 0 氧就死」「赢了照样溺亡」。
//       `finalizeVictory` / `finalizeFlee` 都不读玩家的氧，判定摆在它们之后就等于「靠最后一击躲过窒息」。
//       本节构造「这一击正好杀掉最后一只敌人、同时把氧扣到 0」，断言 outcome 是 defeat 而不是 victory。
//
//   §C **上浮也要判** —— `executeAscent` 此前**整条漏掉**这条判定：扣完氧只 clamp 到 0、照样浮上岸。
//       这是「收成一个函数」最直接的收益：散成字面量时，谁也不负责「这条规则一共该出现在哪些地方」。
//
//   §E **气穴＝这条规则唯一的活口** —— 到达气穴即换气（**吸满**）且排在缺氧判定之前 ⇒ 「最后一格游进
//       气穴」真的救得回来，而不是差一口气死在门口。带两条对照：普通格照死 / 已吸空的气穴照死。
//
//   §D **预告与判定同源** —— `fatalWarning` 说的「这一动之后你会窒息」必须与真实结果一致：
//       说了就真死、没说就真不死。两边各写一个 `<= 0` 迟早会分叉（故 death.ts 导出 `isAnoxic`）。
//
// ⚠ 本门**刻意不往 `scenarios/combat/` 新增 baseline**（quirk #291：那套共享单一全局 RNG 连续流，
//    加一条会移位后面所有 scenario）。全部断言写在这里，用 `buildCombatEntryState` 现搭隔离场。
//
// 跑法： npx tsx scripts/playthrough-anoxia.ts

import type { DiveMap, DiveNode, GameState, RunState } from '../src/types';
import { buildCombatEntryState, type CombatScenarioInput } from '../src/engine/combatScenario';
import { applyPlayerAction, checkActionAvailability, getAction, listAvailableActions } from '../src/engine/combat';
import { executeAscent, planAscent } from '../src/engine/ascent';
import { createInitialGameState, createNewRun } from '../src/engine/state';
import { moveToNode } from '../src/engine/dive-move';
import { enterNodeSelection } from '../src/engine/dive-select';
import { anoxiaDeath, isAnoxic } from '../src/engine/death';
import { makeHarness, type PtAssert } from './lib/pt';

const pt = makeHarness('缺氧规则门');
const { L } = pt;
const assert: PtAssert = pt.assert;

const COMBAT = 'combat.tutorial_shark'; // 已注册遭遇（与 playthrough-combat / fist-fallback 共用）
const FREE_ZONE = 'zone.midwater'; // canFreeAscend·非闭合 ⇒ 上浮不被 zone 门挡

function entry(input: CombatScenarioInput): GameState {
  const built = buildCombatEntryState(input);
  if (!built.state) throw new Error(`构造战斗 state 失败：${built.errors.join('; ')}`);
  return built.state;
}

// ============================================================
// §A 死区消失：氧=1、体力=0 时仍点得动东西
// ============================================================
L('========== §A 低氧死区（氧气门已删）==========');
{
  // 体力=0 ⇒ 全部攻击被体力门挡（那条门是**有意保留**的：体力＝行动预算）。此时唯一的活路是
  // `action.breathe`（costStamina=0 / costOxygenTurns=2）——旧实现里它被氧气门挡掉，于是一个都不剩。
  const s = entry({ combatId: COMBAT, seed: 1, stats: { oxygen: 1, stamina: 0 } });
  const avail = listAvailableActions(s).filter((a) => a.availability.available);
  assert(avail.length > 0, `A1 ★ 氧=1 体力=0 时 legalActions 为空＝冻结（旧实现的低氧死区），实际可用 ${avail.length} 个`);
  assert(
    avail.some((a) => a.action.id === 'action.breathe'),
    'A1: 兜底那条必须是调息（costStamina=0）——它是体力见底时唯一买得起的行动',
  );
  L(`  氧=1 / 体力=0 → 可用行动 ${avail.length} 个（含调息）✓`);

  // 对照：体力门**没有**被顺手删掉——氧气门与体力门是两件事，只删了前者。
  const slash = getAction('action.knife_slash');
  assert(!!slash, 'A2 fixture: action.knife_slash 应存在');
  const slashAvail = checkActionAvailability(s, slash!);
  assert(!slashAvail.available && /体力不足/.test(slashAvail.reason ?? ''), 'A2: 体力门应照常挡住刀法（只删氧气门）');
  L('  对照：体力门仍在（刀法「体力不足」）✓');

  // 氧=1 但体力充足 ⇒ 攻击也照常可用（旧实现这里同样是灰的）。
  const s2 = entry({ combatId: COMBAT, seed: 1, stats: { oxygen: 1 } });
  const slash2 = checkActionAvailability(s2, slash!);
  assert(slash2.available, 'A3 ★ 氧=1 时攻击必须可用——氧气不再是「买不买得起」的门');
  L('  氧=1 / 体力满 → 刀法可用 ✓');
}

// ============================================================
// §B 战斗内：氧 ≤ 0 一律溺亡，且优先于胜利
// ============================================================
L('========== §B 缺氧优先于胜利/脱战 ==========');
{
  // 构造「这一击正好杀掉最后一只敌人」：把场上敌人 HP 全压到 1，玩家氧=1（刀法耗氧 1 ⇒ 扣完归 0）。
  const s0 = entry({ combatId: COMBAT, seed: 1, stats: { oxygen: 1 } });
  assert(s0.phase.kind === 'combat', 'B fixture: 应处于战斗态');
  const weakened: GameState =
    s0.phase.kind === 'combat'
      ? {
          ...s0,
          phase: {
            ...s0.phase,
            combat: { ...s0.phase.combat, enemies: s0.phase.combat.enemies.map((e) => ({ ...e, hp: 1 })) },
          },
        }
      : s0;

  const res = applyPlayerAction(weakened, 'action.knife_slash');
  assert(
    res.outcome === 'defeat',
    `B1 ★ 最后一击杀穿全场、但氧同时归零 ⇒ 必须判 defeat（作者：赢了照样溺亡），实际 ${res.outcome}`,
  );
  assert(res.state.run === null || res.state.run === undefined, 'B1: 溺亡后 run 应被 executeDeath 清空');
  const cause = res.state.profile.deaths.at(-1)?.cause;
  assert(cause === '战斗中窒息', `B1: 死因应是「战斗中窒息」，实际 ${String(cause)}`);
  L('  一击杀穿全场 + 氧归零 → defeat / 死因「战斗中窒息」✓');

  // 非空对照：同一击、同样杀穿全场，但氧留够 ⇒ 正常 victory。若 B1 是因为别的原因红，这条会跟着红。
  const s1 = entry({ combatId: COMBAT, seed: 1, stats: { oxygen: 20 } });
  const weakened2: GameState =
    s1.phase.kind === 'combat'
      ? {
          ...s1,
          phase: {
            ...s1.phase,
            combat: { ...s1.phase.combat, enemies: s1.phase.combat.enemies.map((e) => ({ ...e, hp: 1 })) },
          },
        }
      : s1;
  const res2 = applyPlayerAction(weakened2, 'action.knife_slash');
  assert(res2.outcome === 'victory', `B2 对照: 氧留够时同一击应 victory，实际 ${res2.outcome}`);
  L('  对照：氧充足时同一击 → victory ✓');
}

// ============================================================
// §C 上浮途中缺氧（此前整条漏掉）
// ============================================================
L('========== §C 上浮也判缺氧 ==========');
{
  /** 最小可上浮 run：free-ascend 区、无 map ⇒ 不被 zone 门挡。 */
  function runWith(oxygen: number, depth: number): RunState {
    const r0 = createNewRun({ zoneId: FREE_ZONE });
    return { ...r0, zoneId: FREE_ZONE, currentDepth: depth, stats: { ...r0.stats, oxygen, nitrogen: 0 } };
  }
  function stateWith(run: RunState): GameState {
    return { ...createInitialGameState(), run, phase: { kind: 'ascent', targetDepth: 0 } };
  }

  const DEPTH = 60;
  const plan = planAscent(runWith(99, DEPTH));
  L(`  fixture: depth ${DEPTH} → normal ${plan.normalTurns} 回合 / rushed ${plan.rushedTurns} 回合`);

  // 氧恰好等于正常上浮的耗氧 ⇒ 扣完归 0 ⇒ 溺在半路。
  const justEnough = executeAscent(stateWith(runWith(plan.normalTurns, DEPTH)), 'normal');
  assert(
    justEnough.state.phase.kind === 'funeral',
    `C1 ★ 氧恰好扣到 0 的上浮必须溺亡（此前照样浮上岸），实际 phase=${justEnough.state.phase.kind}`,
  );
  const c1cause = justEnough.state.profile.deaths.at(-1)?.cause;
  assert(c1cause === '上浮途中氧气耗尽', `C1: 死因应是「上浮途中氧气耗尽」，实际 ${String(c1cause)}`);
  // ⚠ 不能断言 `runsCompleted === 0`——`executeDeath` **自己**也 +1（死也算结束了一局）。
  // 真正要钉的是**没有走两遍结算**：死亡返回若漏在生还结算之后，这里会变成 2（死一次 + 上岸一次）。
  assert(
    justEnough.state.profile.runsCompleted === 1,
    `C1 ★ 溺亡应恰好结算一次（executeDeath 自己 +1）；变成 2 就说明死亡判定漏在了生还结算之后，实际 ${justEnough.state.profile.runsCompleted}`,
  );
  L('  氧 == 上浮耗氧 → 溺亡 / 恰好结算一次（未走生还那条）✓');

  // 非空对照：多留一口气就活着上岸（判据是 `<= 0`，多 1 就够）。
  const survives = executeAscent(stateWith(runWith(plan.normalTurns + 1, DEPTH)), 'normal');
  assert(
    survives.state.phase.kind !== 'funeral',
    `C2 对照: 多留 1 点氧应活着上浮，实际 phase=${survives.state.phase.kind}`,
  );
  assert(survives.state.profile.runsCompleted === 1, 'C2 对照: 活着上岸应结算一次 run');
  L('  对照：多留 1 点氧 → 上岸 + 结算 ✓');
}

// ============================================================
// §D 预告与判定同源
// ============================================================
L('========== §D fatalWarning 与真实结果一致 ==========');
{
  const slash = getAction('action.knife_slash')!;

  // 氧=1、刀法耗氧 1 ⇒ 预告必须出现，且实跑真的死。
  const doomed = entry({ combatId: COMBAT, seed: 7, stats: { oxygen: 1 } });
  const warn = checkActionAvailability(doomed, slash);
  assert(warn.available, 'D1: 行动仍然可用（警示不是禁用）');
  assert(!!warn.fatalWarning, 'D1 ★ 氧=1 出刀应给「这一动之后你会窒息」的预告');
  const real = applyPlayerAction(doomed, 'action.knife_slash');
  assert(real.outcome === 'defeat', `D1 ★ 预告说会死就必须真的死，实际 ${real.outcome}`);
  L('  氧=1 → 有预告 + 实跑真死 ✓');

  // 氧充足 ⇒ 不给预告，实跑也不死（防「见谁都喊狼来了」）。
  const safe = entry({ combatId: COMBAT, seed: 7, stats: { oxygen: 20 } });
  const noWarn = checkActionAvailability(safe, slash);
  assert(!noWarn.fatalWarning, 'D2 对照: 氧充足不该给预告');
  assert(applyPlayerAction(safe, 'action.knife_slash').outcome !== 'defeat', 'D2 对照: 氧充足这一击不该死');
  L('  对照：氧充足 → 无预告 + 实跑不死 ✓');

  // 谓词自身：判据是 `<= 0` 而非 `< 0`（clampStats 把氧兜在 0·不入负 ⇒ 写成 `< 0` 会永远不触发）。
  assert(isAnoxic(0) && isAnoxic(-1) && !isAnoxic(1), 'D3: isAnoxic 判据应为 `<= 0`');
  // 谓词与致死函数同源：无 run 时不该假装死了。
  assert(anoxiaDeath(createInitialGameState()) === null, 'D3: 无 run 时 anoxiaDeath 应返回 null（不是死亡态）');
  L('  isAnoxic 判据 `<= 0` / 无 run 不误判 ✓');
}

// ============================================================
// §E 气穴＝这条规则唯一的活口（到达即换气·在缺氧判定之前）
// ============================================================
L('========== §E 最后一格游进气穴能救活自己 ==========');
{
  /** 两格小图：n0 起点 → n1（kind 由调用方给）。移动耗氧＝1 回合 tick（同深度 ⇒ transitionTurns=1）。 */
  function twoNodeMap(targetKind: DiveNode['kind']): DiveMap {
    const mk = (id: string, kind: DiveNode['kind'], connectsTo: string[]): DiveNode => ({
      id, layer: 0, depth: 20, zoneTag: 'reef', kind, connectsTo, preview: '',
    });
    return {
      zoneId: FREE_ZONE,
      generatedAt: 0,
      startNodeId: 'n0',
      nodes: { n0: mk('n0', 'rest', ['n1']), n1: mk('n1', targetKind, ['n0']) },
    };
  }
  function atN0(oxygen: number, targetKind: DiveNode['kind']): GameState {
    const r0 = createNewRun({ zoneId: FREE_ZONE });
    const run: RunState = {
      ...r0, zoneId: FREE_ZONE, map: twoNodeMap(targetKind), currentNodeId: 'n0',
      currentDepth: 20, visitedNodeIds: ['n0'], stats: { ...r0.stats, oxygen },
    };
    // 用引擎自己的入口进选点态（choices 由它派生·手搓一个空 choices 就等于在夹具里复制一份路由逻辑）。
    return enterNodeSelection({ ...createInitialGameState(), run, phase: { kind: 'dive', subPhase: { kind: 'rest' } } });
  }

  // 氧=1，走一格耗掉它 ⇒ 到达时氧归 0。落在气穴上：先吸满、再判死 ⇒ 活。
  const saved = moveToNode(atN0(1, 'air_pocket'), 'n1');
  assert(
    saved.phase.kind !== 'funeral',
    `E1 ★ 最后一格游进气穴必须救得回来（到达即换气排在 anoxiaDeath 之前），实际 phase=${saved.phase.kind}`,
  );
  assert(
    saved.run?.stats.oxygen === saved.run?.oxygenMax,
    `E1: 气穴是**吸满**不是 +6（作者 2026-08-02 拍·旧值让绕路净亏），实际 ${saved.run?.stats.oxygen}/${saved.run?.oxygenMax}`,
  );
  L(`  氧=1 → 走进气穴 → 活着且氧满（${saved.run?.oxygenMax}）✓`);

  // 非空对照①：同样的氧、同样的一格，但那格不是气穴 ⇒ 死。证明救你的是气穴，不是「移动本身不判死」。
  const drowned = moveToNode(atN0(1, 'rest'), 'n1');
  assert(drowned.phase.kind === 'funeral', `E2 对照: 同一步走进普通格应溺亡，实际 phase=${drowned.phase.kind}`);
  L('  对照：同一步走进普通格 → 溺亡 ✓');

  // 非空对照②：气穴一格一次性 —— 已吸空的救不了你（`breatheAtAirPocket` 自己 no-op）。
  const usedStart = atN0(1, 'air_pocket');
  const usedState: GameState = {
    ...usedStart,
    run: { ...usedStart.run!, activeFlags: new Set([...usedStart.run!.activeFlags, 'air_used:n1']) },
  };
  const noRescue = moveToNode(usedState, 'n1');
  assert(
    noRescue.phase.kind === 'funeral',
    `E3 对照: 已吸空的气穴不该救你（一格一次性），实际 phase=${noRescue.phase.kind}`,
  );
  L('  对照：已吸空的气穴 → 照样溺亡 ✓');
}

pt.done();
