// 垂帘 / the Veil boss —— 战斗内**复活队列**回归门（SPEC docs/spec/深海回响_垂帘boss_SPEC.md §3/§4.1/§5/§7/§13.2·车道②）
//
// 覆盖 engine/combat-veil.ts（回合末结算）+ engine/combat-turnend.ts（回合末钩子链）+
// CombatState.veil（types/combat.ts 那个 party 级可选字段）。全部用**手搭的最小 CombatState** 驱动，
// 不起真潜水、不依赖 veil.json / zone / mapgen（那些是车道①③④⑤的活）——这样这条门在数值与内容
// 都还在动的时候依然只钉**机制不变量**。
//
// 覆盖（每条对应 SPEC 里的一句话）：
//   A. 零影响红线（§13.2）：不带 `veil` 字段的战斗调 maybeVeilRevivalTurnEnd **返回同一个引用**
//      （零 RNG / 零日志 / 零字段写入）⇒ 既有 53 条 scenarios/combat/*.json baseline 逐字节不变。
//      runTurnEndHooks 同样对普通战斗透明（外移是纯重构）。
//   B. **§4.1 顺序**（本车道最值钱的一条）：最后一只功能体本回合死、场上归零 ⇒ 先判全灭、队列整个作废，
//      **不许**先递减出一个复活。顺序反了 2 回合档就永远打不完——「收割窗口」这个核心体验就是这条顺序本身。
//   C. 复活时距＝纯 f(hops)（§3 第一律）：每一档的到点回合数从 engine/veil.ts 的
//      reviveDelayForHops **派生**（不抄字面量 2/3/5）；返回 null 的外圈档一次都不复活。
//   D. §5 阶梯：完整体 → 芽体 → 不再复活；复活出来的是**新 instance**、满 HP、不继承状态/词条/伤口；
//      芽体 HP 与攻击表确实被削（幅度 defer·门只守「确实变弱」）。
//   E. §7 的核心动词（「平推不收敛」性质门·SPEC §13.2 点名要的那条）：见下方 §E 的档头长注释。
//   F. UI 只读助手（车道⑥要用）：veilRevivalFor / isVeilBud。
//
// ⚠ 本脚本 import `../src/engine/veil`（车道①的场态纯函数层）。该文件落地前本门会在 import 处红——
//    这是**有意**的：2/3/5 三档与芽体削弱幅度必须从那里派生，抄一份字面量进来就等于多了一份会漂的真相。
//
// 跑法： npx tsx scripts/playthrough-veil-combat.ts

import type { CombatState, EnemyInstance, GameState } from '../src/types';
import { createInitialGameState, createNewRun } from '../src/engine/state';
import { getEnemyDef } from '../src/engine/combat';
import { runTurnEndHooks } from '../src/engine/combat-turnend';
import {
  maybeVeilRevivalTurnEnd,
  veilCombatStateFor,
  veilRevivalFor,
  isVeilBud,
} from '../src/engine/combat-veil';
import {
  reviveDelayForHops,
  veilRevivedForm,
  veilBudHpMax,
  VEIL_MAX_REVIVALS,
  VEIL_BUD_ATTACK_KEEP,
} from '../src/engine/veil';
import { makeHarness, type PtAssert } from './lib/pt';

const pt = makeHarness('垂帘（the Veil）战斗内复活队列回归');
const { L } = pt;
const assert: PtAssert = pt.assert;

// ============================================================
// fixture
// ============================================================

/**
 * 功能体替身：veil.json（车道⑤）落地前借一个既有 def 撑住形状——本门只测**机制**，
 * 不测那五只的属性。要求：多于 1 条攻击（才测得出芽体截攻击表）、无 phases/metamorphosis/split
 * （不引别的钩子进来）。
 */
const BODY_DEF = 'enemy.cave_octopus';

function bodyDef() {
  const def = getEnemyDef(BODY_DEF);
  if (!def) throw new Error(`fixture 敌人 def 不存在：${BODY_DEF}`);
  return def;
}

function makeBody(i: number, over: Partial<EnemyInstance> = {}): EnemyInstance {
  return {
    instanceId: `e${i}`,
    defId: BODY_DEF,
    hp: bodyDef().hp,
    stance: 'attacking',
    aggro: 0,
    statuses: [],
    ...over,
  };
}

/** 最小战斗态（带 veil 场态·bodies 全部登记为可复活的功能体）。 */
function veilCombat(bodies: EnemyInstance[], hops: number, others: EnemyInstance[] = []): CombatState {
  return {
    combatId: 'c.veil.test',
    encounterId: 'combat.veil.test',
    enemies: [...bodies, ...others],
    reinforcementPool: undefined,
    playerStatuses: [],
    turn: 1,
    log: [],
    resumeNodeId: null,
    veil: veilCombatStateFor(bodies, hops),
  };
}

/** 最小战斗态（**不带** veil 场态·普通战斗）。 */
function plainCombat(bodies: EnemyInstance[]): CombatState {
  return {
    combatId: 'c.plain.test',
    encounterId: 'combat.plain.test',
    enemies: [...bodies],
    reinforcementPool: undefined,
    playerStatuses: [],
    turn: 1,
    log: [],
    resumeNodeId: null,
  };
}

function stateOf(combat: CombatState): GameState {
  const base = createInitialGameState();
  return {
    ...base,
    run: createNewRun({ zoneId: 'zone.tutorial_reef' }),
    phase: { kind: 'combat', combat },
  };
}

function combatOf(s: GameState): CombatState {
  if (s.phase.kind !== 'combat') throw new Error('不在战斗中');
  return s.phase.combat;
}

const alive = (c: CombatState) => c.enemies.filter((e) => e.hp > 0);

/** 杀掉指定 instanceId（不走伤害管线——本门测的是复活场态，不是 resolveDamage）。 */
function kill(s: GameState, instanceId: string): GameState {
  const c = combatOf(s);
  return {
    ...s,
    phase: {
      kind: 'combat',
      combat: { ...c, enemies: c.enemies.map((e) => (e.instanceId === instanceId ? { ...e, hp: 0 } : e)) },
    },
  };
}

/** 回合末：走真正的钩子链（含垂帘结算），并把 turn 推进一格。 */
function endTurn(s: GameState): GameState {
  const next = runTurnEndHooks(s);
  const c = combatOf(next);
  return { ...next, phase: { kind: 'combat', combat: { ...c, turn: c.turn + 1 } } };
}

// ============================================================
// A. 零影响红线（§13.2）
// ============================================================

{
  const plain = stateOf(plainCombat([makeBody(1), makeBody(2)]));
  const after = maybeVeilRevivalTurnEnd(plain);
  assert(after === plain, 'A1 普通战斗（无 veil 字段）调 maybeVeilRevivalTurnEnd 必须返回**同一个引用**');
  L('A1 无 veil 字段 → 原样返回入参（同一引用·零 RNG / 零日志 / 零字段写入）');

  const before = JSON.stringify(plain);
  const hooked = runTurnEndHooks(plain);
  assert(JSON.stringify(hooked) === before, 'A2 runTurnEndHooks 对普通战斗必须逐字段不变（外移＝纯重构）');
  L('A2 runTurnEndHooks（外移后的回合末链条）对普通战斗逐字段不变');

  // 非战斗 phase 也不该炸
  const port = createInitialGameState();
  assert(maybeVeilRevivalTurnEnd(port) === port, 'A3 非战斗 phase 必须原样返回');
  L('A3 非战斗 phase 原样返回');
}

// ============================================================
// B. §4.1 回合末顺序（本车道最值钱的一条门）
// ============================================================
//
// 「先判是否全灭 → 再递减复活倒计时」。顺序反了，2 回合档就永远打不完（最后一只刚死、
// 复活立刻先结算 ⇒ 你刚清空的节点当场又站起来一只）。这条门就是为了让「谁哪天顺手把两步
// 调个个儿」当场翻红。

{
  const delay0 = reviveDelayForHops(0);
  assert(delay0 != null && delay0 >= 2, 'B0 帘首那一格必须有有限的复活档（§3）');
  const d0 = delay0 as number;

  let s = stateOf(veilCombat([makeBody(1), makeBody(2), makeBody(3)], 0));
  // t1：杀 A（场上还有 B/C）
  s = endTurn(kill(s, 'e1'));
  let c = combatOf(s);
  assert(c.veil!.revivals.length === 1, 'B1 第一只死后应入队一条待复活');
  assert(c.veil!.revivals[0].turnsLeft === d0, `B1 新入队条目的 turnsLeft 应＝f(hops=0)＝${d0}（本回合不被同一次结算减掉）`);
  L(`B1 杀第一只 → 入队 1 条·turnsLeft=${d0}（从 reviveDelayForHops 派生·非字面量）`);

  // t2：杀 B（场上还有 C）→ A 的倒计时递减一格
  s = endTurn(kill(s, 'e2'));
  c = combatOf(s);
  // ⚠ 取成局部 number 再比：`assert` 是 `asserts cond`，上面 B1 那条把 `c.veil!.revivals.length`
  // 窄化成了字面量类型 `1`，直接再比 `=== 2` 会被 TS 判成「无重叠比较」（TS2367）而红在 typecheck 门上。
  const queuedAfterSecond: number = c.veil!.revivals.length;
  assert(queuedAfterSecond === 2, 'B2 第二只死后队列应有两条');
  assert(
    c.veil!.revivals.some((r) => r.turnsLeft === d0 - 1) && c.veil!.revivals.some((r) => r.turnsLeft === d0),
    'B2 旧条目递减一格、新条目仍是满档',
  );
  assert(alive(c).length === 1, 'B2 场上应只剩一只活的');
  L(`B2 杀第二只 → 队列 [${c.veil!.revivals.map((r) => r.turnsLeft).join(',')}]·场上剩 1 只`);

  // t3：杀掉最后一只 ⇒ 场上归零。**这一刻不许有任何复活落地**。
  const enemiesBefore = combatOf(s).enemies.length;
  s = endTurn(kill(s, 'e3'));
  c = combatOf(s);
  assert(alive(c).length === 0, 'B3 §4.1 step 1：最后一只死的那个回合末，场上必须归零（不许有东西被复活出来）');
  assert(
    c.enemies.length === enemiesBefore,
    'B3 §4.1 顺序被反了：全灭那一回合末冒出了新 instance——「先判全灭 → 再递减」是设计的一部分，不是实现细节',
  );
  // ⚠ 同 B2：先取成局部 number 再比——`assert` 是 `asserts cond`，前面几条把
  // `c.veil!.revivals.length` 窄化成了字面量类型，直接再比会被 TS 判成「无重叠比较」（TS2367）。
  const queuedAfterWipe: number = c.veil!.revivals.length;
  assert(queuedAfterWipe === 0, 'B3 全灭 ⇒ 所有待复活条目作废');
  L('B3 ★ 最后一只死 → 先判全灭：队列整个作废、零复活落地（§4.1 顺序门）');

  // 幂等：再跑一次回合末不该再写
  const s2 = maybeVeilRevivalTurnEnd(s);
  assert(s2 === s, 'B4 全灭且队列已空 ⇒ 再次结算返回同一引用（幂等）');
  L('B4 全灭后重复结算幂等（同一引用）');
}

// ============================================================
// C. 复活时距＝纯 f(hops)（§3 第一律）
// ============================================================

{
  // 三档（帘首那一格 / 1 跳 / 2 跳）全部从 veil.ts 派生——本门不认识 2/3/5 这三个数字。
  for (let hops = 0; hops < 8; hops++) {
    const delay = reviveDelayForHops(hops);
    if (delay == null) {
      // 外圈：根本不复活（§3「≥3 不复活」＝玩家的安全集结区）
      let s = stateOf(veilCombat([makeBody(1), makeBody(2)], hops));
      s = endTurn(kill(s, 'e1'));
      for (let i = 0; i < 12; i++) s = endTurn(s);
      const c = combatOf(s);
      assert(c.veil!.revivals.length === 0, `C-${hops} 外圈档（不复活）不该入队`);
      assert(c.enemies.length === 2, `C-${hops} 外圈档不该长出任何新 instance`);
      L(`C hops=${hops}：reviveDelayForHops 返回 null → 12 个回合内零入队、零复活（安全集结区成立）`);
      continue;
    }
    // 有限档：死后**正好** delay 个回合末重新入场，早一个回合都不许
    let s = stateOf(veilCombat([makeBody(1), makeBody(2)], hops));
    s = endTurn(kill(s, 'e1')); // 死亡那一回合末：入队（不递减）
    let landedAt = -1;
    for (let t = 1; t <= delay + 3; t++) {
      s = endTurn(s);
      const c = combatOf(s);
      if (c.enemies.length > 2) {
        landedAt = t;
        break;
      }
    }
    assert(landedAt === delay, `C-${hops} 复活应在死亡后**第 ${delay} 个**回合末落地（实测 ${landedAt}）`);
    L(`C hops=${hops}：死后第 ${delay} 个回合末复活落地（档位从 veil.ts 派生）`);
  }
}

// ============================================================
// D. §5 两次复活封顶：完整体 → 芽体 → 不再复活
// ============================================================

{
  const d0 = reviveDelayForHops(0) as number;
  const def = bodyDef();

  // 起手就给它挂上状态 + 词条 + 残血：复活出来的那一只一个都不许继承（§5）
  const wounded = makeBody(1, {
    hp: 3,
    statuses: [{ kind: 'bleeding', remainingTurns: 4, dmgPerTurn: 2 }],
    affixes: ['nimble'],
  });
  let s = stateOf(veilCombat([wounded, makeBody(2)], 0));
  const slotKey = combatOf(s).veil!.slots['e1'];
  s = endTurn(kill(s, 'e1'));
  for (let t = 0; t < d0; t++) s = endTurn(s);

  let c = combatOf(s);
  const gen1 = c.enemies.find((e) => e.instanceId !== 'e1' && e.instanceId !== 'e2');
  assert(gen1 !== undefined, 'D1 第一次复活应长出一个新 instance');
  assert(gen1!.instanceId !== 'e1', 'D1 复活出来的是**新** instanceId（不是把尸体扶起来·§1.3「不是尸体复活」）');
  assert(gen1!.hp === def.hp, 'D1 完整功能体＝满 HP');
  assert(gen1!.statuses.length === 0, 'D1 不继承状态/伤口');
  assert(gen1!.affixes === undefined, 'D1 不继承词条（词条夺取是猩红暴君那套·别在这里混）');
  assert(gen1!.phaseAttacksOverride === undefined, 'D1 完整体不截攻击表');
  assert(!isVeilBud(c, gen1!.instanceId), 'D1 第一代复活体不是芽体');
  assert(c.veil!.revived[c.veil!.slots[gen1!.instanceId]] === 1, 'D1 该位置已复活次数＝1');
  assert(veilRevivedForm(0) === 'full', 'D1 veilRevivedForm(0)＝完整体');
  L(`D1 第一次复活＝完整功能体（新 instanceId=${gen1!.instanceId}·满 HP ${gen1!.hp}·零状态零词条）`);

  // 再杀一次 → 芽体
  s = endTurn(kill(s, gen1!.instanceId));
  for (let t = 0; t < d0; t++) s = endTurn(s);
  c = combatOf(s);
  const known = new Set(['e1', 'e2', gen1!.instanceId]);
  const bud = c.enemies.find((e) => !known.has(e.instanceId));
  assert(bud !== undefined, 'D2 第二次复活应长出芽体');
  assert(isVeilBud(c, bud!.instanceId), 'D2 第二代＝芽体（isVeilBud 判真·UI 要能分辨）');
  assert(bud!.hp === veilBudHpMax(def.hp), 'D2 芽体 HP 必须走 veil.ts::veilBudHpMax 的取整口径（别在战斗层再乘一遍）');
  assert(bud!.hp < def.hp && bud!.hp >= 1, `D2 芽体 HP 必须确实被削（${bud!.hp} < ${def.hp}·幅度 defer）`);
  assert(
    (bud!.phaseAttacksOverride?.length ?? def.attacks.length) < def.attacks.length,
    'D2 芽体攻击表必须被截短（借既有 phaseAttacksOverride 实现·不加新字段）',
  );
  assert(
    bud!.phaseAttacksOverride!.length === Math.min(VEIL_BUD_ATTACK_KEEP, def.attacks.length),
    'D2 截表长度＝VEIL_BUD_ATTACK_KEEP（从 veil.ts 派生）',
  );
  assert(c.veil!.revived[slotKey] === VEIL_MAX_REVIVALS, 'D2 该位置已复活次数应到顶');
  assert(veilRevivedForm(VEIL_MAX_REVIVALS) === null, 'D2 到顶后 veilRevivedForm 必须返回 null');
  L(`D2 第二次复活＝芽体（HP ${bud!.hp}/${def.hp}·攻击表 ${bud!.phaseAttacksOverride!.length}/${def.attacks.length} 条）`);

  // 芽体死后不再复活
  const countBefore = combatOf(s).enemies.length;
  s = endTurn(kill(s, bud!.instanceId));
  for (let t = 0; t < d0 + 5; t++) s = endTurn(s);
  c = combatOf(s);
  assert(c.veil!.revivals.length === 0, 'D3 芽体死后不许再入队');
  assert(c.enemies.length === countBefore, 'D3 芽体死后不许再长出任何 instance（§5 两次封顶）');
  L('D3 芽体死后不再复活（两次封顶·战斗自己收敛）');
}

// ============================================================
// E. §7 核心动词：「平推不收敛」性质门（SPEC §13.2 点名要的那条）
// ============================================================
//
// **它钉住的不是某个数字，是一条关系。** §7 的动词是「你不能一只一只杀，必须把整个节点在同一个
// 窗口里一次收割」。把它写成会红的检查，要害在于**别把杀一只当成一个回合**——真实战斗里放倒一只
// 功能体要花好几回合的输出（§7 第 3 条：攻击力不如「这一回合能落几次判定」）。于是：
//
//   记 N＝节点内功能体数、k＝放倒一只所需回合数、d＝reviveDelayForHops(hops)。
//   - 收割打法（削而不杀 → 最后一回合一次全杀）：花 N·k 回合，**零复活落地**，一次清空；
//   - 逐只杀（平推）：第一只在第 k 回合倒下 ⇒ 它在第 k+d 回合末站起来。
//     只要 **k + d < N·k**（即 d < (N−1)·k），平推就来不及在自己「本该收工」的那一回合前收干净——
//     它得为同一个位置付第二次、第三次学费。
//
// ⇒ 门＝三条：①收割打法零复活清空；②同样的输出预算下平推**打不完**、且确有复活落地；
//   ③把 ①② 之间那条不等式**显式**断言出来（`d < (N−1)·k`），失败信息直指「这个档被调松了」。
// 谁把 2/3/5 往上调（或把节点人头往下调）到不等式不成立，②③ 立刻红。
//
// ④＝对照组：同一个模拟器在**外圈**（reviveDelayForHops 返回 null）会老老实实报「平推能过」——
//   证明②的「不收敛」不是模拟器的偏见，而是这条不等式的结果。这一条同时也是 §3「≥3 不复活 ⇒ 玩家
//   有一个安全集结区」的门。

{
  /** 节点功能体数（SPEC §7 的例子就是「节点里三只功能体」·内容侧最终数量 defer）。 */
  const N = 3;
  /** 放倒一只功能体所需回合数（占位·defer-number-tuning：门守关系不守数字，但 k≥2 才谈得上「削而不杀」）。 */
  const K = 2;

  type Strategy = 'steamroll' | 'harvest';

  /** 用真结算跑一局：返回 {cleared, turns, revivalsLanded}。 */
  function simulate(hops: number, strategy: Strategy, maxTurns = 400) {
    let s = stateOf(veilCombat(Array.from({ length: N }, (_, i) => makeBody(i + 1)), hops));
    let progress = 0; // 平推：对当前目标已投入的回合数
    let revivalsLanded = 0;
    for (let turn = 1; turn <= maxTurns; turn++) {
      const c = combatOf(s);
      if (strategy === 'steamroll') {
        progress += 1;
        if (progress >= K) {
          progress = 0;
          const target = alive(c)[0];
          if (target) s = kill(s, target.instanceId);
        }
      } else if (turn === N * K) {
        // 收割：前 N·K−1 回合只削不杀，最后一回合一次把场上全部放倒
        for (const e of alive(combatOf(s))) s = kill(s, e.instanceId);
      }
      const before = combatOf(s).enemies.length;
      s = endTurn(s);
      const c2 = combatOf(s);
      revivalsLanded += c2.enemies.length - before;
      if (alive(c2).length === 0 && c2.veil!.revivals.length === 0) {
        return { cleared: true, turns: turn, revivalsLanded };
      }
    }
    return { cleared: false, turns: maxTurns, revivalsLanded };
  }

  const d0 = reviveDelayForHops(0) as number;

  // ③ 载荷不等式（先断言·失败信息最直白）
  assert(
    d0 < (N - 1) * K,
    `E3 ★ §7 动词红线：帘首那一格的复活档 d=${d0} 必须 < (N−1)·k=${(N - 1) * K}` +
      `（N=${N} 只功能体·每只需 k=${K} 回合放倒）。否则「逐只杀」在自己收工前一次复活都吃不到，` +
      `§7「必须在一个窗口里一次收割」这个动词当场失效——数值可以调，这条关系不能破。`,
  );
  L(`E3 ★ 不等式成立：d(hops=0)=${d0} < (N−1)·k=${(N - 1) * K}`);

  // ① 收割打法：零复活、一次清空
  const harvest = simulate(0, 'harvest');
  assert(harvest.cleared, 'E1 收割打法（削而不杀 → 一次全杀）必须能清空节点');
  assert(harvest.revivalsLanded === 0, 'E1 收割打法期间不许有任何复活落地（窗口成立）');
  assert(harvest.turns === N * K, `E1 收割打法应在第 ${N * K} 回合清空（实测 ${harvest.turns}）`);
  L(`E1 收割：第 ${harvest.turns} 回合清空·复活落地 ${harvest.revivalsLanded} 次`);

  // ② 同样的输出预算下平推打不完
  const steam = simulate(0, 'steamroll');
  assert(
    steam.revivalsLanded >= 1,
    'E2 ★ 平推打法必须至少吃到一次复活——否则「逐只杀也能过」，§7 的动词已经没了',
  );
  assert(
    steam.turns > N * K,
    `E2 ★ 平推必须打不完收割打法的那 ${N * K} 回合预算（实测 ${steam.turns} 回合才清空）`,
  );
  L(`E2 ★ 平推：吃到 ${steam.revivalsLanded} 次复活·拖到第 ${steam.turns} 回合才清空（收割只要 ${N * K}）`);

  // ④ 对照组：外圈（不复活）平推确实能过 ⇒ 模拟器不是只会说「不收敛」
  let outerHops = -1;
  for (let h = 0; h < 8; h++) if (reviveDelayForHops(h) == null) { outerHops = h; break; }
  assert(outerHops >= 0, 'E4 §3 要求存在「≥N 跳不复活」的外圈档');
  const outer = simulate(outerHops, 'steamroll');
  assert(outer.cleared && outer.revivalsLanded === 0 && outer.turns === N * K,
    `E4 外圈（hops=${outerHops}·不复活）平推应在 ${N * K} 回合零复活清空——安全集结区（§3）`);
  L(`E4 对照组：外圈 hops=${outerHops} 平推 ${outer.turns} 回合零复活清空 ⇒ ②的「不收敛」是不等式的结果、不是模拟器的偏见`);
}

// ============================================================
// F. UI 只读助手（车道⑥）
// ============================================================

{
  const d0 = reviveDelayForHops(0) as number;
  let s = stateOf(veilCombat([makeBody(1), makeBody(2)], 0));
  s = endTurn(kill(s, 'e1'));
  const c = combatOf(s);
  const byInstance = veilRevivalFor(c, 'e1');
  assert(byInstance != null && byInstance.turnsLeft === d0, 'F1 veilRevivalFor 用 instanceId 查得到倒计时（UI 的倒计时圈读点）');
  const bySlot = veilRevivalFor(c, c.veil!.slots['e1']);
  assert(bySlot != null && bySlot.turnsLeft === d0, 'F1 veilRevivalFor 用 slotKey 同样查得到');
  assert(veilRevivalFor(c, 'e2') === null, 'F2 没在复活的位置返回 null');
  assert(veilRevivalFor(plainCombat([makeBody(1)]), 'e1') === null, 'F3 非垂帘战斗恒 null');
  assert(!isVeilBud(plainCombat([makeBody(1)]), 'e1'), 'F3 非垂帘战斗 isVeilBud 恒 false');
  L('F 只读助手（veilRevivalFor / isVeilBud）对 instanceId / slotKey / 普通战斗三种输入都正确');
}

pt.done();
