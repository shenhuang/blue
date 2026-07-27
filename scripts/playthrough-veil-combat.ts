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
//   D. §5 阶梯：完整体 → 芽体 → **幼体（无限）**；复活出来的是**新 instance**、满 HP、不继承状态/词条/伤口；
//      退化形态 HP 与攻击表确实被削（幅度 defer·门只守「确实变弱」）。⚠ v1 删掉了「两次复活封顶」。
//   E. §7 的核心动词（「平推不收敛」性质门·SPEC §13.2 点名要的那条）：见下方 §E 的档头长注释。
//   F. UI 只读助手（车道⑥要用）：veilRevivalFor / veilFormOf。
//   G. **v1**：§3.1 复活的代价（条目创建时结算·一次收割付三份·幼体尾免费 ⇒ 总代价有上界）
//      + §3.2 的 50% 闩锁（当回合置位·清队列·已扣不退·**不可逆**）。
//   H. **v1**：§2.2 护卫体舍身拦截（HP 高到低·失败问下一只·不溢出·不互保·不护帘首）
//      + §2.3 泳钟体输血（喂最低血者·只补到满·自身下限·逐次递减·帘首仅阶段二入目标集）。
//
// ⚠ 本脚本 import `../src/engine/veil`（车道①的场态纯函数层）。该文件落地前本门会在 import 处红——
//    这是**有意**的：2/3/5 三档与芽体削弱幅度必须从那里派生，抄一份字面量进来就等于多了一份会漂的真相。
//
// 跑法： npx tsx scripts/playthrough-veil-combat.ts

import type { CombatState, EnemyInstance, GameState } from '../src/types';
import { createInitialGameState, createNewRun, createStarterLoadout } from '../src/engine/state';
import { applyPlayerAction, getEnemyDef } from '../src/engine/combat';
import { installedModMeta } from '../src/engine/equipment';
import { runTurnEndHooks } from '../src/engine/combat-turnend';
import {
  maybeVeilRevivalTurnEnd,
  veilCombatStateFor,
  veilRevivalFor,
  veilFormOf,
} from '../src/engine/combat-veil';
import { maybeVeilIntercept, maybeVeilTransfuse, veilGuardsProtecting } from '../src/engine/combat-veil-organs';
import {
  reviveDelayForHops,
  veilRevivedForm,
  veilFormHpMax,
  VEIL_CHARGED_REVIVALS,
  VEIL_BUD_ATTACK_KEEP,
  VEIL_REVIVE_HELM_COST,
  VEIL_PHASE_TWO_HP_RATIO,
  VEIL_UNIT_IDS,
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
// D. §5 形态链：完整体 → 芽体 → **幼体（无限）**（v1 删掉了「两次复活封顶」）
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
  assert(veilFormOf(c, gen1!.instanceId) === 'full', 'D1 第一代复活体是完整体（不是芽体）');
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
  assert(veilFormOf(c, bud!.instanceId) === 'bud', 'D2 第二代＝芽体（veilFormOf 判真·UI 要能分辨三档）');
  assert(bud!.hp === veilFormHpMax(def.hp, 'bud'), 'D2 芽体 HP 必须走 veil.ts::veilFormHpMax 的取整口径（别在战斗层再乘一遍）');
  assert(bud!.hp < def.hp && bud!.hp >= 1, `D2 芽体 HP 必须确实被削（${bud!.hp} < ${def.hp}·幅度 defer）`);
  assert(
    (bud!.phaseAttacksOverride?.length ?? def.attacks.length) < def.attacks.length,
    'D2 芽体攻击表必须被截短（借既有 phaseAttacksOverride 实现·不加新字段）',
  );
  assert(
    bud!.phaseAttacksOverride!.length === Math.min(VEIL_BUD_ATTACK_KEEP, def.attacks.length),
    'D2 截表长度＝VEIL_BUD_ATTACK_KEEP（从 veil.ts 派生）',
  );
  assert(c.veil!.revived[slotKey] === VEIL_CHARGED_REVIVALS, 'D2 该位置已复活次数应到「收费到顶」那一代');
  assert(veilRevivedForm(VEIL_CHARGED_REVIVALS) === 'juvenile', 'D2 收费到顶之后长的是幼体（v1 不再是 null）');
  L(`D2 第二次复活＝芽体（HP ${bud!.hp}/${def.hp}·攻击表 ${bud!.phaseAttacksOverride!.length}/${def.attacks.length} 条）`);

  // 芽体死后 → **幼体**（v1 2026-07-26：原「两次复活封顶」作废·SPEC §5 幼体尾）
  const known2 = new Set([...known, bud!.instanceId]);
  s = endTurn(kill(s, bud!.instanceId));
  for (let t = 0; t < d0; t++) s = endTurn(s);
  c = combatOf(s);
  const juv = c.enemies.find((e) => !known2.has(e.instanceId));
  assert(juv !== undefined, 'D3 ★ 芽体死后必须长出**幼体**——v1 删掉了「两次复活封顶」（SPEC §5 幼体尾）');
  assert(veilFormOf(c, juv!.instanceId) === 'juvenile', 'D3 第三代＝幼体');
  assert(
    juv!.hp === veilFormHpMax(def.hp, 'juvenile') && juv!.hp < bud!.hp,
    `D3 幼体必须比芽体更薄（${juv!.hp} < ${bud!.hp}·幅度 defer）`,
  );
  assert(juv!.phaseAttacksOverride!.length >= 1, 'D3 幼体仍保留 ≥1 条攻击——它不是无害的靶子（否则终局变免费清扫）');
  L(`D3 第三次复活＝幼体（HP ${juv!.hp}/${def.hp}）——位置永远不会真正空掉，§7 的动词活到最后一秒`);

  // 幼体死后**继续**长幼体（无限尾·这是「清空这一格仍要求同时收割」的支点）
  const known3 = new Set([...known2, juv!.instanceId]);
  s = endTurn(kill(s, juv!.instanceId));
  for (let t = 0; t < d0; t++) s = endTurn(s);
  c = combatOf(s);
  const juv2 = c.enemies.find((e) => !known3.has(e.instanceId));
  assert(juv2 !== undefined && veilFormOf(c, juv2!.instanceId) === 'juvenile', 'D4 ★ 幼体死后仍然长幼体（无限尾·SPEC §5）');
  L('D4 幼体尾无限：位置永远不空 ⇒ 「清空这一格」到最后一秒仍要求同时收割');
}

// ============================================================
// G. §3.1 复活的代价 + §3.2 50% 闩锁（v1 2026-07-26 作者定）
// ============================================================
//
// 两条规则是在不同时刻分别拍的，拼起来正好是一句话：**过线之后，它不再造新器官，改为喝掉现有的器官**。
// 本段只钉引擎侧那半（输血那半在 H 段）。最值钱的两条断言是：
//   ① **代价在「条目创建」时结算**（不是复活真正发生时）——`clearedNoRefund` 那条。改成后者，
//      §7 那个动词的最大奖励（一次同时收割＝一次付三份）当场消失（SPEC §4.1 的 ⚠）。
//   ② **闩锁不可逆**——泳钟体在阶段二会把帘首顶回线上，写成实时判就会让复活重新开门、来回振荡。

{
  const helmDef = getEnemyDef(VEIL_UNIT_IDS.helm)!;
  const helmAt = (hp: number): EnemyInstance => ({
    instanceId: 'helm',
    defId: VEIL_UNIT_IDS.helm,
    hp,
    stance: 'unaware',
    aggro: 0,
    statuses: [],
  });
  const helmOf = (st: GameState) => combatOf(st).enemies.find((e) => e.instanceId === 'helm')!;

  // G1 单只死亡 ⇒ 扣一份固定代价
  {
    let s = stateOf(veilCombat([makeBody(1), makeBody(2)], 0, [helmAt(helmDef.hp)]));
    s = endTurn(kill(s, 'e1'));
    assert(
      helmOf(s).hp === helmDef.hp - VEIL_REVIVE_HELM_COST,
      `G1 一个位置开始复活计数 ⇒ 帘首扣一份固定代价（期望 ${helmDef.hp - VEIL_REVIVE_HELM_COST}，实测 ${helmOf(s).hp}）`,
    );
    // 没有新的死亡 ⇒ 不重复收费（幂等：代价挂在「条目创建」上，不是「队列里还有条目」上）
    const after = helmOf(s).hp;
    s = endTurn(s);
    assert(helmOf(s).hp === after, 'G1 同一条待复活条目不许每回合重复收费');
    L(`G1 复活代价：一次死亡扣 ${VEIL_REVIVE_HELM_COST}（帘首 ${helmDef.hp} → ${after}）· 不重复收费`);
  }

  // G2 ★ 同时收割＝一次付三份（这就是 §7 那个动词的最大奖励）
  {
    let s = stateOf(veilCombat([makeBody(1), makeBody(2), makeBody(3)], 0, [helmAt(helmDef.hp)]));
    s = kill(kill(kill(s, 'e1'), 'e2'), 'e3');
    s = endTurn(s);
    assert(
      helmOf(s).hp === helmDef.hp - 3 * VEIL_REVIVE_HELM_COST,
      `G2 ★ 三只同一回合死 ⇒ 一次付三份（期望 ${helmDef.hp - 3 * VEIL_REVIVE_HELM_COST}，实测 ${helmOf(s).hp}）`,
    );
    // 帘首还站着 ⇒ 这**不是**胜利（§4.1「存活敌人 == 0」判的是全场，不是功能体）⇒ 队列照走
    assert(combatOf(s).veil!.revivals.length === 3, 'G2 帘首还站着时功能体清光不算胜利，三条复活计数照常开');
    L(`G2 ★ 一次收割三只 ⇒ 帘首一次掉 ${3 * VEIL_REVIVE_HELM_COST}（削而不杀是伤害最高的打法，不只是通关技巧）`);
  }

  // G3 ★ 幼体尾免费 ⇒ 总代价有上界（`C ＝ 固定值 × VEIL_CHARGED_REVIVALS × 位置数`）
  {
    const d0 = reviveDelayForHops(0) as number;
    let s = stateOf(veilCombat([makeBody(1)], 0, [helmAt(1000)])); // 血够厚 ⇒ 不会中途闩锁，测得出上界
    const slot = combatOf(s).veil!.slots['e1'];
    let lastId = 'e1';
    for (let gen = 0; gen < VEIL_CHARGED_REVIVALS + 4; gen++) {
      s = endTurn(kill(s, lastId));
      for (let t = 0; t < d0; t++) s = endTurn(s);
      const c2 = combatOf(s);
      lastId = c2.enemies.find((e) => c2.veil!.slots[e.instanceId] === slot && e.hp > 0)!.instanceId;
    }
    const spent = 1000 - helmOf(s).hp;
    assert(
      spent === VEIL_CHARGED_REVIVALS * VEIL_REVIVE_HELM_COST,
      `G3 ★ 一个位置的总代价必须封顶在 ${VEIL_CHARGED_REVIVALS} × ${VEIL_REVIVE_HELM_COST}（实测 ${spent}）——` +
        '幼体尾免费是「反复杀器官的总收益有上界」的唯一来源；没有它，放血可以无限（SPEC §5/§3.1）',
    );
    L(`G3 ★ 单位置总代价封顶＝${spent}（收费 ${VEIL_CHARGED_REVIVALS} 次·此后幼体尾免费）`);
  }

  // G4 ★ 50% 闩锁：过线 ⇒ 队列清空 + 永久停止复活 + 已扣的血不退
  {
    const line = Math.ceil(helmDef.hp * VEIL_PHASE_TWO_HP_RATIO);
    let s = stateOf(veilCombat([makeBody(1), makeBody(2)], 0, [helmAt(line + 1)])); // 刚好还在线上
    s = endTurn(kill(s, 'e1'));
    const hpAfterCharge = helmOf(s).hp;
    assert(hpAfterCharge < line, 'G4 前置：这一笔代价应把帘首推过 50%（夹具意图）');
    const c = combatOf(s);
    assert(c.veil!.reviveHalted === true, 'G4 ★ 帘首 <50% ⇒ 闩锁必须当回合置位（玩家读到的分界要与他打出的那一下对齐）');
    assert(c.veil!.revivals.length === 0, 'G4 ★ 闩锁当场清空待复活队列——「从那一刻起场上不再有东西站起来」');

    // ① 已扣的血不退（SPEC §4.1 的 ⚠：条目作废了，血照扣）
    assert(hpAfterCharge === line + 1 - VEIL_REVIVE_HELM_COST, 'G4 ★ 条目被作废，但**已经扣掉的血不退**');
    // ② 之后再死也不复活、也不再收费
    const before = combatOf(s).enemies.length;
    s = endTurn(kill(s, 'e2'));
    for (let t = 0; t < 8; t++) s = endTurn(s);
    assert(combatOf(s).veil!.revivals.length === 0, 'G4 闩锁之后不许再入队');
    assert(combatOf(s).enemies.length === before, 'G4 闩锁之后不许再长出任何 instance');
    assert(helmOf(s).hp === hpAfterCharge, 'G4 闩锁之后不再收费（不造新器官了，自然也不花钱）');
    // ③ 闩锁不可逆：把帘首顶回线上也不许重开
    s = { ...s, phase: { kind: 'combat', combat: { ...combatOf(s), enemies: combatOf(s).enemies.map((e) => (e.instanceId === 'helm' ? { ...e, hp: helmDef.hp } : e)) } } };
    s = endTurn(s);
    assert(
      combatOf(s).veil!.reviveHalted === true,
      'G4 ★ 闩锁**不可逆**：帘首回满血也不许重开复活（泳钟体在阶段二会喂它·实时判会来回振荡·SPEC §14.1⑭）',
    );
    L(`G4 ★ 闩锁：过 ${line} 线当回合置位 + 清队列 + 已扣不退 + 回血也不重开（§6.0 的二阶段由此自己长出来）`);
  }

  // G5 非终局那一格（场上没有帘首）⇒ 一分钱都不收（`C` 的口径就是「帘首那一格」）
  {
    let s = stateOf(veilCombat([makeBody(1), makeBody(2)], 1));
    s = endTurn(kill(s, 'e1'));
    assert(combatOf(s).veil!.revivals.length === 1, 'G5 前置：非终局节点照常复活');
    assert(combatOf(s).veil!.reviveHalted !== true, 'G5 没有帘首的格子永远翻不过 50% 那道线');
    L('G5 场上没有帘首的格子不产生代价（SPEC §14.2.1 的 C 口径＝帘首那一格）');
  }
}

// ============================================================
// H. §2.2 护卫体舍身拦截 + §2.3 泳钟体输血（真 def·rng 可注入）
// ============================================================
{
  const guardDef = getEnemyDef(VEIL_UNIT_IDS.guard)!;
  const predDef = getEnemyDef(VEIL_UNIT_IDS.predator)!;
  const swimDef = getEnemyDef(VEIL_UNIT_IDS.swimmer)!;
  const helmDef = getEnemyDef(VEIL_UNIT_IDS.helm)!;
  const unit = (id: string, defId: string, hp: number): EnemyInstance => ({
    instanceId: id,
    defId,
    hp,
    stance: 'attacking',
    aggro: 0,
    statuses: [],
  });
  /** 只用来装场面的最小垂帘战斗（不登记可复活位次 ⇒ 与复活队列解耦）。 */
  const scene = (units: EnemyInstance[], halted = false): GameState =>
    stateOf({ ...veilCombat([], 0, units), veil: { hops: 0, revivals: [], slots: {}, revived: {}, ...(halted ? { reviveHalted: true } : {}) } });
  const hpOf = (st: GameState, id: string) => combatOf(st).enemies.find((e) => e.instanceId === id)!.hp;
  /** 掷骰序列（用尽后恒返回最后一个）——让「第一只没接住、问第二只」这类顺序可被钉死。 */
  const seq = (...xs: number[]) => { let i = 0; return () => xs[Math.min(i++, xs.length - 1)]; };

  // H1 拦截：全额转移 + 按护卫体自己的 defense 重算 + 原目标毫发无伤
  {
    const s = scene([unit('g1', VEIL_UNIT_IDS.guard, guardDef.hp), unit('p1', VEIL_UNIT_IDS.predator, predDef.hp)]);
    const target = combatOf(s).enemies.find((e) => e.instanceId === 'p1')!;
    const out = maybeVeilIntercept(s, target, 10, 'physical', '试探', seq(0));
    assert(out !== null, 'H1 受保护集里的目标被打时，护卫体应拦下');
    const expect = guardDef.hp - Math.max(0, 10 - guardDef.defense);
    assert(hpOf(out!, 'g1') === expect, `H1 转移量按**护卫体自己的** defense 重算（期望 ${expect}，实测 ${hpOf(out!, 'g1')}）`);
    assert(hpOf(out!, 'p1') === predDef.hp, 'H1 原目标毫发无伤（全额转移）');
    L(`H1 拦截：10 点打在捕食体上 → 护卫体吃 ${10 - guardDef.defense} 点（按自身 def=${guardDef.defense} 重算）`);
  }

  // H2 概率、顺序（HP 高到低）、失败问下一只、不溢出、非受保护集不触发
  {
    const s = scene([unit('g1', VEIL_UNIT_IDS.guard, guardDef.hp), unit('p1', VEIL_UNIT_IDS.predator, predDef.hp)]);
    const target = combatOf(s).enemies.find((e) => e.instanceId === 'p1')!;
    assert(maybeVeilIntercept(s, target, 10, 'physical', '试探', seq(0.99)) === null, 'H2 掷骰失败 ⇒ 不拦（伤害照落原目标）');

    // 两只护卫体：HP 高的先被问；它失败 ⇒ **问下一只**（这正是不能复用 maybeInterceptJuvenile 的那一行）
    const s2 = scene([
      unit('gHi', VEIL_UNIT_IDS.guard, guardDef.hp),
      unit('gLo', VEIL_UNIT_IDS.guard, 4),
      unit('p1', VEIL_UNIT_IDS.predator, predDef.hp),
    ]);
    const t2 = combatOf(s2).enemies.find((e) => e.instanceId === 'p1')!;
    const first = maybeVeilIntercept(s2, t2, 10, 'physical', '试探', seq(0))!;
    assert(hpOf(first, 'gHi') < guardDef.hp && hpOf(first, 'gLo') === 4, 'H2 ★ 顺序＝当前 HP 从高到低（HP 高的先接）');
    const second = maybeVeilIntercept(s2, t2, 10, 'physical', '试探', seq(0.99, 0))!;
    assert(second !== null && hpOf(second, 'gHi') === guardDef.hp && hpOf(second, 'gLo') < 4, 'H2 ★ 第一只没接住 ⇒ 问下一只（不是就此放行）');
    assert(maybeVeilIntercept(s2, t2, 10, 'physical', '试探', seq(0.99, 0.99)) === null, 'H2 两只都没接住 ⇒ 正常流程');

    // 不溢出：超出护卫体剩余 HP 的部分到此为止，**不落回原目标**
    const s3 = scene([unit('g1', VEIL_UNIT_IDS.guard, 2), unit('p1', VEIL_UNIT_IDS.predator, predDef.hp)]);
    const t3 = combatOf(s3).enemies.find((e) => e.instanceId === 'p1')!;
    const out3 = maybeVeilIntercept(s3, t3, 999, 'physical', '重击', seq(0))!;
    assert(hpOf(out3, 'g1') === 0 && hpOf(out3, 'p1') === predDef.hp, 'H2 ★ 不溢出：护卫体死掉，多出来的伤害不落回原目标');

    // 受保护集之外：护卫体自己、帘首、以及非垂帘战斗
    const s4 = scene([unit('g1', VEIL_UNIT_IDS.guard, guardDef.hp), unit('helm', VEIL_UNIT_IDS.helm, helmDef.hp)]);
    const guardSelf = combatOf(s4).enemies.find((e) => e.instanceId === 'g1')!;
    const helmT = combatOf(s4).enemies.find((e) => e.instanceId === 'helm')!;
    assert(maybeVeilIntercept(s4, guardSelf, 10, 'physical', '试探', seq(0)) === null, 'H2 护卫体之间不互保（SPEC §14.1⑪）');
    assert(maybeVeilIntercept(s4, helmT, 10, 'physical', '试探', seq(0)) === null, 'H2 ★ 帘首不受保护——集火中枢从来不需要先过护卫体（SPEC §14.1⑫）');
    const plain = stateOf(plainCombat([makeBody(1)]));
    assert(
      maybeVeilIntercept(plain, combatOf(plain).enemies[0], 10, 'physical', '试探', seq(0)) === null,
      'H2 非垂帘战斗零影响（红线·SPEC §13.2）',
    );

    // UI 读点
    assert(veilGuardsProtecting(combatOf(s2), 'p1') === 2, 'H2 veilGuardsProtecting 数得对（UI「被挡×N」读点·§12.3 v1 新增）');
    assert(veilGuardsProtecting(combatOf(s2), 'gHi') === 0, 'H2 护卫体自己不算被保护');
    L('H2 拦截：概率 / HP 高到低 / 失败问下一只 / 不溢出 / 不互保 / 不护帘首 / 非垂帘零影响 / UI 读点');
  }

  // H3 输血：给最低血的非泳钟体、只补到满、自身下限、全满不空放、同类不互喂
  {
    const s = scene([
      unit('n1', VEIL_UNIT_IDS.swimmer, swimDef.hp),
      unit('p1', VEIL_UNIT_IDS.predator, 5),
      unit('g1', VEIL_UNIT_IDS.guard, guardDef.hp - 1),
    ]);
    const out = maybeVeilTransfuse(s, seq(0));
    const give = Math.floor(swimDef.hp * 0.4);
    const dealt = Math.min(give, predDef.hp - 5);
    assert(hpOf(out, 'p1') === 5 + dealt, `H3 应喂给**当前 HP 最低**的那只（捕食体 5 → ${5 + dealt}）`);
    assert(hpOf(out, 'n1') === swimDef.hp - dealt, 'H3 泳钟体自己掉同样多（体液不是凭空来的）');
    assert(hpOf(out, 'g1') === guardDef.hp - 1, 'H3 只喂一只（最低那只）');

    // 全满血 ⇒ 不输（不空放）
    const full = scene([unit('n1', VEIL_UNIT_IDS.swimmer, swimDef.hp), unit('p1', VEIL_UNIT_IDS.predator, predDef.hp)]);
    assert(maybeVeilTransfuse(full, seq(0)) === full, 'H3 目标全满血 ⇒ 原样返回（不空放·SPEC §2.3）');

    // 同类不互喂
    const twins = scene([unit('n1', VEIL_UNIT_IDS.swimmer, swimDef.hp), unit('n2', VEIL_UNIT_IDS.swimmer, 3)]);
    assert(maybeVeilTransfuse(twins, seq(0)) === twins, 'H3 泳钟体之间不互喂（互喂等于原地转圈）');

    // 自身下限：只剩 1 HP 给不出东西
    const drained = scene([unit('n1', VEIL_UNIT_IDS.swimmer, 1), unit('p1', VEIL_UNIT_IDS.predator, 1)]);
    assert(maybeVeilTransfuse(drained, seq(0)) === drained, 'H3 自身绝不低于 minSelfHp（1 HP 的泳钟体给不出东西）');

    // 爆发缓冲不是续航：连续输血的量必须**逐次递减**（比例取的是当前值·SPEC §2.3）
    let s2 = scene([unit('n1', VEIL_UNIT_IDS.swimmer, swimDef.hp), unit('p1', VEIL_UNIT_IDS.predator, 1)]);
    const gifts: number[] = [];
    for (let t = 0; t < 4; t++) {
      const before = hpOf(s2, 'n1');
      s2 = { ...maybeVeilTransfuse(s2, seq(0)) };
      // 把目标打回 1 HP，隔离出「泳钟体这一次给了多少」
      s2 = { ...s2, phase: { kind: 'combat', combat: { ...combatOf(s2), enemies: combatOf(s2).enemies.map((e) => (e.instanceId === 'p1' ? { ...e, hp: 1 } : e)) } } };
      gifts.push(before - hpOf(s2, 'n1'));
    }
    assert(gifts[0] > gifts[gifts.length - 1], `H3 ★ 输血量必须逐次递减（实测 ${gifts.join(' → ')}）——它是爆发缓冲、不是续航`);
    L(`H3 输血：${gifts.join(' → ')}（取当前值的 40% ⇒ 自带节流·别再加冷却）`);
  }

  // H3b ★ **输血的上限必须认形态**（2026-07-26 复核抓到的真 bug 的看门人）
  //
  // 芽体/幼体的满血是 `veilFormHpMax(def.hp, form)`（×0.4 / ×0.15），不是 `def.hp`。拿 `def.hp` 当上限
  // 会同时坏三件事（详见 `combat-veil-organs.ts::hpMaxOf` 档头）：§2.3 的「空转」失效、把芽体治到自己
  // 那一档的 2.3 倍、以及**抹掉 §5 的自然斜坡**（芽体恒是全场最低血 ⇒ 泳钟体优先且持续把它顶回去）。
  // ⚠ 本段必须**真的把某个位置推进退化形态**（`revived` 置位），否则 `veilFormOf` 恒 null、测不到东西。
  {
    const swimmer = unit('n1', VEIL_UNIT_IDS.swimmer, swimDef.hp);
    const budOccupant = unit('p1', VEIL_UNIT_IDS.predator, 1); // 位置上站着的是**芽体**（第 2 代）
    const budMax = veilFormHpMax(predDef.hp, 'bud');
    const scene2 = stateOf({
      ...veilCombat([], 0, [swimmer, budOccupant]),
      // slots 指向占用者 + revived=2 ⇒ `veilFormOf` 读出 'bud'（口径见 combat-veil.ts::veilFormOf）
      veil: { hops: 0, revivals: [], slots: { p1: 'slot#0' }, revived: { 'slot#0': 2 } },
    });
    assert(veilFormOf(combatOf(scene2), 'p1') === 'bud', 'H3b 前置：夹具应造出一只芽体');
    const fed = maybeVeilTransfuse(scene2, seq(0));
    assert(
      hpOf(fed, 'p1') <= budMax,
      `H3b ★ 输血绝不许把芽体治到超过**它自己那一档**的满血 ${budMax}（实测 ${hpOf(fed, 'p1')}·完整体是 ${predDef.hp}）`,
    );
    assert(hpOf(fed, 'p1') === budMax, `H3b 只补到芽体满血为止（期望 ${budMax}）`);
    // 空转：满血芽体不该再被判成「缺血」（拿 def.hp 当上限时 6 < 14 恒成立 ⇒ 这条会红）
    const full = stateOf({
      ...veilCombat([], 0, [unit('n1', VEIL_UNIT_IDS.swimmer, swimDef.hp), unit('p1', VEIL_UNIT_IDS.predator, budMax)]),
      veil: { hops: 0, revivals: [], slots: { p1: 'slot#0' }, revived: { 'slot#0': 2 } },
    });
    assert(
      maybeVeilTransfuse(full, seq(0)) === full,
      'H3b ★ **满血芽体**应算「目标全满」⇒ 不输血（§2.3 空转）——这条同时是「§5 的难度斜坡不被泳钟体顶回去」的看门人',
    );
    L(`H3b ★ 上限认形态：芽体满血 ${budMax}（完整体 ${predDef.hp}）· 补到 ${budMax} 即止 · 满血芽体不空放`);
  }

  // H4 ★ 帘首只在闩锁之后进目标集（同一条 50% 线的两半：不再造新器官 ⇒ 改为喝掉现有的器官）
  {
    // 阶段一＝帘首**还在线上**（这里刻意只掉 1 点：它确实受了伤，所以「没输血」不能用「目标全满」解释）
    const phase1 = scene([unit('n1', VEIL_UNIT_IDS.swimmer, swimDef.hp), unit('helm', VEIL_UNIT_IDS.helm, helmDef.hp - 1)]);
    assert(maybeVeilTransfuse(phase1, seq(0)) === phase1, 'H4 ★ 阶段一：帘首虽已受伤，泳钟体仍够不到它（不在目标集）');
    // 阶段二＝帘首已过线（这里**不预设 halted**：输血入口自己先闩锁，验的正是「同一条 50% 线只有一个真相源」）
    const phase2 = scene([unit('n1', VEIL_UNIT_IDS.swimmer, swimDef.hp), unit('helm', VEIL_UNIT_IDS.helm, 10)]);
    const fed = maybeVeilTransfuse(phase2, seq(0));
    assert(combatOf(fed).veil!.reviveHalted === true, 'H4 输血入口应先把阶段闩上（帘首已 <50%）');
    assert(hpOf(fed, 'helm') > 10, 'H4 ★ 阶段二：泳钟体转而给帘首输血（SPEC §2.3/§6.0）');
    assert(hpOf(fed, 'n1') < swimDef.hp, 'H4 输给帘首的血同样是从泳钟体自己身上出的');
    L('H4 ★ 同一条 50% 线：过线之前够不到中枢，过线之后它不再造新器官、改为喝掉现有的器官');
  }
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
    `E2 ★ 平推必须打不完收割打法的那 ${N * K} 回合预算（实测 ${steam.turns} 回合）`,
  );
  // ⚠ v1 之后平推在**没有帘首的格子**里干脆不收敛（幼体尾无限·SPEC §5 删掉了两次封顶）——
  // 那正是「逐只杀＝原地踏步」的字面兑现。**收敛来自别处**，见下方 E5：在帘首那一格，反复杀器官
  // 会一直放帘首的血，直到 §3.1 的上界 `C`。
  L(
    `E2 ★ 平推：吃到 ${steam.revivalsLanded} 次复活·${steam.cleared ? `拖到第 ${steam.turns} 回合才清空` : `${steam.turns} 回合仍未清空`}（收割只要 ${N * K}）`,
  );

  // ④ 对照组：外圈（不复活）平推确实能过 ⇒ 模拟器不是只会说「不收敛」
  let outerHops = -1;
  for (let h = 0; h < 8; h++) if (reviveDelayForHops(h) == null) { outerHops = h; break; }
  assert(outerHops >= 0, 'E4 §3 要求存在「≥N 跳不复活」的外圈档');
  const outer = simulate(outerHops, 'steamroll');
  assert(outer.cleared && outer.revivalsLanded === 0 && outer.turns === N * K,
    `E4 外圈（hops=${outerHops}·不复活）平推应在 ${N * K} 回合零复活清空——安全集结区（§3）`);
  L(`E4 对照组：外圈 hops=${outerHops} 平推 ${outer.turns} 回合零复活清空 ⇒ ②的「不收敛」是不等式的结果、不是模拟器的偏见`);

  // ============================================================
  // E5 ★ 「两个方向都不是坏选择」——`C` 这条上界真的落地（SPEC §14.2.1·作者 2026-07-26 拍）
  // ============================================================
  //
  // 这条钉的是**两条通路的分工**，不是某个数字：
  //   · 反复杀器官（放血）**单独**能把帘首推到 `C ＝ 固定值 × VEIL_CHARGED_REVIVALS × 位置数` ≈ 0.5H，
  //     **推不过去**——最后那一下必须自己打（否则中枢那条通路变成走过场）；
  //   · 也不能形同白干——所以掉的血必须**恰好**是 C，不是 0，也不是「一直掉到死」。
  // 谁把幼体尾改回封顶、或把代价改成「复活时才扣」、或让帘首那一格抽到 4 位置编队，这条会立刻红。
  {
    const helmDef2 = getEnemyDef(VEIL_UNIT_IDS.helm)!;
    const helm: EnemyInstance = { instanceId: 'helm', defId: VEIL_UNIT_IDS.helm, hp: helmDef2.hp, stance: 'unaware', aggro: 0, statuses: [] };
    let s = stateOf(veilCombat(Array.from({ length: N }, (_, i) => makeBody(i + 1)), 0, [helm]));
    let progress = 0;
    for (let turn = 1; turn <= 400; turn++) {
      progress += 1;
      if (progress >= K) {
        progress = 0;
        // 只砍器官——这一段模拟的正是「一门心思杀器官、一下都不打中枢」的那个玩家
        const t = alive(combatOf(s)).find((e) => e.instanceId !== 'helm');
        if (t) s = kill(s, t.instanceId);
      }
      s = endTurn(s);
    }
    const c = combatOf(s);
    const helmNow = c.enemies.find((e) => e.instanceId === 'helm')!;
    const C = VEIL_REVIVE_HELM_COST * VEIL_CHARGED_REVIVALS * N;
    assert(
      helmDef2.hp - helmNow.hp === C,
      `E5 ★ 纯杀器官的总放血量必须恰好等于上界 C=${C}（实测 ${helmDef2.hp - helmNow.hp}）——` +
        '多了说明幼体尾在收费（无限放血），少了说明代价没在「条目创建」时结算（SPEC §3.1/§4.1）',
    );
    assert(
      c.veil!.reviveHalted !== true,
      `E5 ★ C ≈ 0.5H ⇒ 纯放血把帘首推到线上但**推不过去**（实测已闩锁）——否则中枢那条通路变成走过场`,
    );
    assert(alive(c).length > 0, 'E5 纯杀器官打不完这一场（幼体尾无限·最后那一下必须打中枢）');
    L(`E5 ★ 纯杀器官：帘首 ${helmDef2.hp} → ${helmNow.hp}（放血 ${C} ＝ C·恰好停在 0.5H 的线上·未闩锁）⇒ 两条通路都不是坏选择`);
  }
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
  assert(veilFormOf(plainCombat([makeBody(1)]), 'e1') === null, 'F3 非垂帘战斗 veilFormOf 恒 null');
  assert(veilFormOf(c, 'e2') === 'full', 'F3 没死过的原体也读作 full（UI 不该把原体与第一次复活体画成两种东西）');
  L('F 只读助手（veilRevivalFor / veilFormOf）对 instanceId / slotKey / 普通战斗三种输入都正确');
}

// ============================================================
// I. 放电芯扣电的三条出口（SPEC §13.1b·2026-07-27 修）
// ============================================================
//
// combat.ts::applyAttack 在命中那一刻给伤害加上放电芯的 `bonusDamage` 并扣 `run.power`。原实现把
// **扣电挂在函数末尾**，而中间有两条 early return —— 拦截转移（就是本 boss 的护卫体·每一格的必经
// 第一刀）与目标免疫 —— 都从扣电前面跳走 ⇒ **加伤照样转移出去、一点电不扣**。口孵深鱼时代就在，
// 垂帘把它从边角放大成常态（§13.1b）。修法：扣电**就地结算**——电在触发那一刻已经放出去了，与这
// 一击后续走哪条出口无关。本节钉住的就是那个语义：**被拦截的一击与正常一击扣掉同样多的电**。
//
// ⚠ 免疫那条出口没有 fixture：全库没有 `immunity` 含 physical 的敌人 def（正常游玩触发不到）。
//   它与另两条现由同一处代码承担，不为它造一只替身敌人。
// ⚠ 为什么这条门写在这里而不是 `scenarios/combat/*.json`：那套 baseline 默认共享**单一全局
//   Math.random 连续流**（playthrough-combat-scenarios.ts §PER_SCENARIO_SEED），新增一条会把它后面
//   所有 scenario 的流整体移位 ⇒ 54 条无关 baseline 全要重 bless。本脚本手搭 state、自带 RNG 边界，
//   零影响。（`finalPower` 断言字段同批加进了那套 harness，将来要断电量不必再绕。）

{
  const SHOCK_MOD = 'item.mod.shock_core';
  const shockTool = { itemId: 'item.dive_knife.standard', slot: 'tool' as const, level: 1, mod: SHOCK_MOD };
  const shockCost = installedModMeta({ ...createStarterLoadout(), tool: shockTool }, 'tool')?.powerCost ?? 0;
  assert(shockCost > 0, `I0 ${SHOCK_MOD} 必须有正的 powerCost（否则本节测不出东西）`);

  /** 装了放电芯的最小战斗态（power 起手满·从 items.json 派生 cost·不抄字面量）。 */
  const shockState = (combat: CombatState): GameState => {
    const base = stateOf(combat);
    return { ...base, run: { ...base.run!, equipment: { ...base.run!.equipment, tool: shockTool } } };
  };
  const powerOf = (s: GameState) => s.run!.power;
  const veilUnit = (i: number, defId: string): EnemyInstance => {
    const def = getEnemyDef(defId);
    if (!def) throw new Error(`fixture 敌人 def 不存在：${defId}`);
    return { instanceId: `e${i}`, defId, hp: def.hp, stance: 'attacking', aggro: 0, statuses: [] };
  };

  // I1 正常出口：命中 → 扣一份电（这条修复前后都绿·作为 I2 的对照基线）。
  {
    const s0 = shockState(plainCombat([makeBody(1)]));
    const before = powerOf(s0);
    const s1 = applyPlayerAction(s0, 'action.knife_slash', 'e1').state;
    assert(
      powerOf(s1) === before - shockCost,
      `I1 正常命中必须扣 ${shockCost} 电（实际 ${before} → ${powerOf(s1)}）`,
    );
    L(`I1 正常出口：命中扣电 ${before} → ${powerOf(s1)}`);
  }

  // I2 ★ 拦截出口：护卫体接走这一击 → **仍然**扣同一份电（修复前这条恒红）。
  {
    const s0 = shockState(veilCombat([veilUnit(1, VEIL_UNIT_IDS.predator), veilUnit(2, VEIL_UNIT_IDS.guard)], 0));
    const before = powerOf(s0);
    const guardHpBefore = combatOf(s0).enemies.find((e) => e.instanceId === 'e2')!.hp;
    // interceptChance 是 0.5 ⇒ 把 Math.random 钉成 0（必拦截）。本节测的是扣电，不是掷骰。
    const realRandom = Math.random;
    Math.random = () => 0;
    let s1: GameState;
    try {
      s1 = applyPlayerAction(s0, 'action.knife_slash', 'e1').state;
    } finally {
      Math.random = realRandom;
    }
    const guardAfter = combatOf(s1).enemies.find((e) => e.instanceId === 'e2')!;
    assert(
      guardAfter.hp < guardHpBefore,
      `I2 前置：这一击必须确实被护卫体接走（护卫体 HP ${guardHpBefore} → ${guardAfter.hp}·没掉血说明没拦到、后面那条断言就白测了）`,
    );
    assert(
      powerOf(s1) === before - shockCost,
      `I2 ★ 被拦截的一击必须照样扣 ${shockCost} 电（实际 ${before} → ${powerOf(s1)}；修复前恒 ${before}＝加伤白送）`,
    );
    L(`I2 ★ 拦截出口：加伤转移给护卫体、电照扣 ${before} → ${powerOf(s1)}（SPEC §13.1b 从散文变成会红的检查）`);
  }
}

pt.done();
