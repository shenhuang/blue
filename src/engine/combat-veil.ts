// 垂帘 / the Veil boss —— 战斗内**复活队列**与回合末结算
// （SPEC `docs/spec/深海回响_垂帘boss_SPEC.md` §3 / §4.1 / §5 / §6 / §12.2·车道②）
//
// 一句话：**你杀掉的不是个体，是一只动物的器官。在你毁掉中枢之前，它长得回来——而且越靠近中枢长得越快。**
// 等待回合数是 `f(hops)` 的**纯函数**（§3 第一律·唯一输入＝本节点到帘首的跳数），常量与判定住
// `engine/veil.ts`（车道①·场态纯函数层）；本文件只做「在战斗里把它跑起来」这一件事。
//
// —— 三条硬约定（改这个文件前先读完） ——
//
// 1. **§4.1 的顺序不许反：先判全灭 → 再递减倒计时。**
//    顺序反了，2 回合档就永远打不完（最后一只刚死、复活立刻先结算 ⇒ 你刚清空的节点当场又站起来一只）。
//    **「收割窗口」这个核心体验完全由这条顺序产生**——它不是实现细节，是设计的一部分（SPEC §7：
//    正解＝先把所有功能体削到残血、忍着不杀，然后在一个窗口里一次收割；逐只杀＝原地踏步）。
//
// 2. **零影响红线（SPEC §13.2）**：`combat.veil == null`（＝一切非垂帘战斗）时本文件的入口
//    **原样返回入参**——零 RNG 消耗、零日志、零字段写入 ⇒ `scenarios/combat/*.json` 那 53 条既有
//    baseline 逐字节不变。别在通用路径上多掷一次骰、多写一条 log、多改一个字段。
//
// 3. **复活是「场态」，不是伤害管线的一环**（SPEC §1.3）：现行结算里仍有两个**目标侧变换**
//    （`nimble` 词条的 `resolveDodge`、菌势 `hitsToKill` 的 `capHitDamage`）——垂帘一个都不声明，
//    也**绝不碰 `resolveDamage`**。它走的是「回合末重新长一个新 instance 出来」这条完全外挂的路。
//
// —— 状态住哪 ——
// 整队**一个**可选字段 `CombatState.veil`（§12.2·**别挂在 `EnemyInstance` 上**）：
//   - `hops`     本节点到帘首的跳数（唯一的复活时距输入）
//   - `revivals` 待复活队列（{slotKey, defId, turnsLeft}）
//   - `slots`    instanceId → slotKey，恒等于「该位置**当前**的占用者」（复活时旧映射让位给新 instance，
//                于是「这只是不是芽体」「这个位置空没空」都是一次查表，不需要第二套派生口径）
//   - `revived`  slotKey → **已复活次数**（0＝原始体 / 1＝完整复活体 / 2＝芽体 / ≥3＝幼体·§5）
//   - `reviveHalted` §3.2 的闩锁（帘首 <50% ⇒ 全场永久停止复活·`latchVeilPhaseTwo` 是唯一写者）
// 形态**不入队**、每次到点时由 `veilRevivedForm(revived[slotKey])` 现推——队列里没有第二份代数真相可漂。
//
// —— v1（2026-07-26）在这一层加了什么 ——
//   - **复活的代价**（§3.1）：条目**创建**那一刻帘首扣一个固定 HP（前两代收费·幼体尾免费）。
//     ⚠ 不是「复活真正发生时才扣」——step 1 作废队列时**已扣的血不退**，那正是「一次同时收割
//     ＝一次付三份」这个最大奖励的来源（SPEC §4.1 的 ⚠）。
//   - **50% 闩锁**（§3.2）＋ **幼体尾**（§5，形态链不再封顶）。
//   - **芽区群整套删除**（§6.1）：`suppressedDefIds` / `budZones` / 「全部芽区毁掉才崩解」全部没了。
//
// —— 分层（2026-09-02 拆环·check-boundaries 规则十二）——
// 本文件是钩子层：原语（getEnemyDef/setCombat/pushCombatLog）从 `combat-core.ts` 取，**不回引 `combat.ts`**
// （`combat-flee.ts` / `combat-warren.ts` / `combat-mechanics.ts` 同款）；`combat-turnend.ts` / `combat-veil-organs.ts` /
// `veil-run.ts` 在同层或更上层 import 本文件。旧档头那句「互为静态 import·顶层互不调用 ⇒ 循环加载安全」
// 只说明加载期不炸，import 图上仍是环——已拆。

import type { CombatState, EnemyInstance, GameState } from '@/types';
import { getEnemyDef, setCombat, pushCombatLog } from './combat-core';
// 场态纯函数层（`engine/veil.ts`）——**档位与削弱幅度的唯一真相**，本文件一个数字都不抄：
//   - `reviveDelayForHops(hops)` → 等几个**战斗回合**回来；`null` ＝ 这个跳数根本不复活（§3 的 ≥3 档）。
//   - `veilRevivedForm(timesRevived)` → 已经复活过 n 次的位置，**下一次**长出来的是什么（0⇒完整体 /
//     1⇒芽体 / ≥2⇒幼体·§5 的阶梯·**v1 之后不封顶**，`null` 只剩「脏输入」一个含义）。
//   - `veilReviveCostsHelm(timesRevived)` → 这一次要不要向帘首收费（只有前 `VEIL_CHARGED_REVIVALS` 次·§3.1）。
//   - `veilFormHpMax(fullHpMax, form)` / `veilFormAttackKeep(form)` → 退化形态的 HP 上限与截表长度
//     （取整口径收在那边·别在这里再乘一遍）。
import {
  reviveDelayForHops,
  veilRevivedForm,
  veilReviveCostsHelm,
  veilFormHpMax,
  veilFormAttackKeep,
  VEIL_REVIVE_HELM_COST,
  VEIL_PHASE_TWO_HP_RATIO,
  VEIL_UNIT_IDS,
  type VeilForm,
} from './veil';

/** 垂帘战场态（`CombatState.veil` 的非空形态·形状单一真相在 `types/combat.ts`）。 */
export type VeilCombatState = NonNullable<CombatState['veil']>;
/** 待复活队列的一条（形态不存这里·到点由 `revived[slotKey]` 现推·见档头）。 */
export type VeilRevivalEntry = VeilCombatState['revivals'][number];

// ============================================================
// 只读小助手（UI / 一局接缝共用·纯查表·零副作用）
// ============================================================

/** 本场全部「位置」（slotKey·去重 + 排序 ⇒ 结算顺序确定·与 Object 键序无关）。 */
export function veilSlotKeys(veil: VeilCombatState): string[] {
  return [...new Set(Object.values(veil.slots))].sort();
}

/** 某位置当前的占用者实例（可能是**尸体**——待复活期间它就停在 hp≤0 上）。 */
function occupantOf(
  enemies: readonly EnemyInstance[],
  slots: Readonly<Record<string, string>>,
  slotKey: string,
): EnemyInstance | undefined {
  return enemies.find((e) => slots[e.instanceId] === slotKey);
}

/**
 * 该位置此刻的待复活条目（UI 的「倒计时圈」读点·§12.3「这是这只 boss 唯一的明牌信息」）。
 * 参数收 slotKey **或** instanceId（UI 手上只有 instanceId·先查 `slots` 再退回当 slotKey 用）。
 * 非垂帘战斗 / 该位置没在复活 ⇒ null。
 */
export function veilRevivalFor(
  combat: CombatState,
  slotKeyOrInstanceId: string,
): VeilRevivalEntry | null {
  const veil = combat.veil;
  if (!veil) return null;
  const slotKey = veil.slots[slotKeyOrInstanceId] ?? slotKeyOrInstanceId;
  return veil.revivals.find((r) => r.slotKey === slotKey) ?? null;
}

/**
 * 这只**站在场上的是哪一代**（§5 形态链·UI 要能一眼分辨完整体 / 芽体 / 幼体）。
 *
 * 判据＝该位置**此前**的已复活次数（`slots` 恒指向当前占用者 ⇒ 「现在站在这儿的这只」就是
 * 第 `revived[slotKey]` 代）。`'full'` 同时覆盖**原体**（还没死过）与**第一次复活的完整功能体**——
 * 两者在场上逐字节等价（满 HP、全攻击表），UI 也不该把它们画成两种东西。
 * 非垂帘战斗 / 不在位次表里的实例（帘首）⇒ `null`。
 */
export function veilFormOf(combat: CombatState, instanceId: string): VeilForm | null {
  const veil = combat.veil;
  if (!veil) return null;
  const slotKey = veil.slots[instanceId];
  if (slotKey === undefined) return null;
  const times = veil.revived[slotKey] ?? 0;
  return times === 0 ? 'full' : veilRevivedForm(times - 1);
}

/** 场上的帘首实例（**认稳定 id 不认 `role`**·理由见 `maybeVeilCollapse` 档头）。非终局那一格 ⇒ undefined。 */
function helmInstance(combat: CombatState): EnemyInstance | undefined {
  return combat.enemies.find((e) => e.defId === VEIL_UNIT_IDS.helm);
}

/**
 * **§3.2 的闩锁**：帘首 HP 掉到满血 `VEIL_PHASE_TWO_HP_RATIO` 以下 ⇒ **全场永久停止复活**。
 *
 * 三件事一起发生（这就是 §6.0 的「二阶段」，没有第四件——**不用 `phases`**·SPEC §14.3②）：
 *   ① `reviveHalted` 置 true 且**永不回 false**（本函数是唯一写者·幂等·可以随便多调）；
 *   ② **待复活队列当场清空**——「从那一刻起场上不再有东西站起来」是玩家唯一读得到的阶段分界；
 *   ③ 泳钟体的目标集从此包含帘首（`combat-veil-organs.ts` 读同一个标记）⇒ 它不再造新器官，
 *      改为**喝掉现有的器官**。两条规则是不同时刻分别拍的，拼起来正好是这一句话。
 *
 * ⚠ **别改回实时判**（SPEC §14.1⑭）：泳钟体能把帘首顶回线上，实时判会让复活重新开门、来回振荡。
 * 非垂帘战斗 / 这一格没有帘首（＝所有非终局节点）⇒ 原样返回（那些格永远翻不过这道线，正确）。
 */
export function latchVeilPhaseTwo(state: GameState): GameState {
  if (state.phase.kind !== 'combat') return state;
  const combat = state.phase.combat;
  const veil = combat.veil;
  if (!veil || veil.reviveHalted) return state;
  const helm = helmInstance(combat);
  const def = helm ? getEnemyDef(helm.defId) : undefined;
  if (!helm || !def || helm.hp <= 0) return state;
  if (helm.hp >= def.hp * VEIL_PHASE_TWO_HP_RATIO) return state;
  const s = setCombat(state, (c) => ({
    ...c,
    veil: c.veil ? { ...c.veil, reviveHalted: true, revivals: [] } : c.veil,
  }));
  return pushCombatLog(s, {
    actor: 'system',
    text: '干管上那些还没长完的芽一起停住了，慢慢瘪下去。它不再往外补东西——从这里开始，它在往回收。',
  });
}

// ============================================================
// 构造（开战时由一局接缝 / scenario 调）
// ============================================================

/**
 * 从「本场可复活的功能体」建初始场态。
 *
 * **谁可复活由调用方决定**（本文件不认识数据）：SPEC §6 明写**帘首（`role:'boss'`）不入复活队列**
 * ——它是唯一能被永久杀死的东西，死了就是终局。调用方只把捕食体／护卫体／泳钟体这三类传进来。
 *
 * slotKey ＝ `${defId}#${序号}`（人读得懂·战斗内唯一即可——场态不跨潜次持久化·§12.4）。
 */
export function veilCombatStateFor(
  revivable: readonly EnemyInstance[],
  hops: number,
): VeilCombatState {
  const slots: Record<string, string> = {};
  revivable.forEach((e, i) => {
    slots[e.instanceId] = `${e.defId}#${i}`;
  });
  return { hops, revivals: [], slots, revived: {} };
}

// ============================================================
// §6 中枢那一格：帘首死 ⇒ 全场同时永久死亡（**单点**·v1 芽区群已删）
// ============================================================

/**
 * **终局：帘首死 ⇒ 全场同时永久死亡**（SPEC §6·**v1 2026-07-26 收缩：删掉「全部芽区毁掉」那半个条件**）。
 * 取胜演出＝整片帘子在同一秒失去张力、开始下沉。
 *
 * 这不是"顺手的收尾动画"，它兑现的是这只 boss 的**北极星**（SPEC §0/§6）：
 * **你杀掉的不是个体，是一只动物的器官**——中枢一断，还挂在干管上的那些器官不需要你再一个个补刀，
 * 它们本来就不是活物。中心主义的恶德是**单点可杀**：一次干净的击杀终结全场（对照菌势——那只没有中枢，
 * 所以杀不完）。
 *
 * ⚠ **v1 之前这里还要求「全部生殖体（芽区）也死了」**——芽区群随 SPEC §6.1 整节删除
 * （作者：「芽区没必要，就核心就可以了」）。**别把那半个条件长回来**（SPEC §14.1⑥）：它当年正是
 * 把「单点可杀」这个论点稀释成「四点可杀」的那件东西，而「终局缺进度反馈」现在由帘首自己在掉的血
 * （§3.1）＋ 形态链（§5）＋ 50% 闩锁（§3.2）三样一起做（SPEC §6.2）。
 *
 * 只在**帘首在场的那一格**生效：查不到帘首 ⇒ 恒 no-op（所有非终局节点）。
 * 挂在回合末结算的**最前面**（先于 §4.1 step 1 的全灭判定）⇒ 崩解当回合就收束成胜利，
 * 不会多空转一个回合。
 */
function maybeVeilCollapse(state: GameState): GameState {
  if (state.phase.kind !== 'combat') return state;
  const combat = state.phase.combat;
  if (!combat.veil) return state;
  // 帘首＝认**稳定 id**（`VEIL_UNIT_IDS.helm`）。
  // ⚠ **别改回 `role === 'boss'`**（2026-07-26 修·「碰巧成立的代理」一类）：`EnemyRole` 是**内容侧的
  // 生态位轴**（`enemyLibrary.ts::pickEnemy` 拿它当检索过滤器：「这段需要什么样的威胁」），而这里要答的是
  // **本场的战斗结构轴**（「谁是中枢·杀了它触发 §6 全场崩解」）。两者今天重合只因为 `buildVeilEncounter`
  // 只在 hops===0 那一格摆一只 `role:'boss'`——终局编队一动（§8.3 编队从组合表里随机抽），
  // 或者哪天为了不让帘首被 `pickEnemy` 抽进普通遭遇池而改它的 `role`，`helm` 就变 `undefined`、
  // `maybeVeilCollapse` 恒早退，**§6「整片帘子在同一秒失去张力」那一幕永久消失**（战斗仍靠全灭收束
  // ⇒ 不卡死、不报错、门也照绿——只是设计里的北极星没了）。用常量表不算硬编码：`veil.ts::VEIL_UNIT_IDS`
  // 就是为这件事存在的。
  const helm = helmInstance(combat);
  if (!helm || helm.hp > 0) return state; // 帘首还站着 ⇒ 帘子还有张力
  if (!combat.enemies.some((e) => e.hp > 0)) return state; // 已经全空：没什么可崩的（幂等）
  const s = setCombat(state, (c) => ({
    ...c,
    enemies: c.enemies.map((e) => (e.hp > 0 ? { ...e, hp: 0 } : e)),
    veil: c.veil ? { ...c.veil, revivals: [] } : c.veil,
  }));
  return pushCombatLog(s, {
    actor: 'system',
    text: '整片帘子在同一秒失去了张力。还挂在干管上的那些东西一起松开、开始往下沉——它们从来就不是活物。',
  });
}

// ============================================================
// 回合末结算（`runEnemyTurn` 尾部经 `combat-turnend.ts::runTurnEndHooks` 调）
// ============================================================

/**
 * 垂帘回合末结算（§4.1）：
 *
 * ```
 * 回合末：
 *   1. 若节点内存活功能体 == 0 → 战斗胜利·节点标记 cleared·所有待复活条目作废
 *   2. 否则 → 所有待复活条目 turnsLeft -= 1；到 0 者本回合末重新入场
 * ```
 *
 * **顺序不许反**（理由见档头第 1 条：收割窗口就是这条顺序本身）。本函数只负责第 1 步里的
 * **作废队列**——真正的「胜利 / 节点 cleared」回写归一局接缝（`veil-run.ts`·车道④），
 * 这里不碰任何 run 级状态。
 *
 * 「存活功能体 == 0」在本实现里判的是**存活敌人 == 0**：普通节点上两者恒等（场上只有功能体），
 * 而终局那一格（§6：帘首 + 编队同场）用后者才是对的——把功能体清光但帘首还站着**不是**胜利，
 * 复活钟必须继续走，这正是 §7「既要维持收割窗口、又要腾出输出去打帘首」那份压力的来源。
 *
 * **v1 在 step 2 上加了两件事**（SPEC §3.1/§3.2·都不动上面那条顺序）：
 *   - **入队即收费**：每开一条复活计数，帘首扣 `VEIL_REVIVE_HELM_COST`（前两代收费·幼体尾免费）。
 *   - **50% 闩锁**：帘首过线 ⇒ 复活永久停止（`latchVeilPhaseTwo`·清空队列）。
 *
 * 非垂帘战斗（`combat.veil == null`）**原样返回入参**（零影响红线·档头第 2 条）。
 */
export function maybeVeilRevivalTurnEnd(state0: GameState): GameState {
  if (state0.phase.kind !== 'combat') return state0;
  if (state0.phase.combat.veil == null) return state0; // ← 零影响红线的实现点：普通战斗到此为止，一个字节都不动

  // §6 终局崩解**先于** §4.1 step 1：中枢没了 ⇒ 场上其余器官同时松开 ⇒ 下一句的全灭判定
  // 当回合就把这场收成胜利（否则要多空转一个回合才收束）。非终局节点恒 no-op。
  // §3.2 闩锁紧随其后：玩家这一回合可能刚把帘首打过 50%，队列必须**在递减之前**清空——
  // 否则本回合还会冒出一只「阶段一的遗留复活」，玩家读到的分界就错了一格。
  const state = latchVeilPhaseTwo(maybeVeilCollapse(state0));
  if (state.phase.kind !== 'combat') return state;
  const combat = state.phase.combat;
  const veil = combat.veil;
  if (veil == null) return state;

  // —— §4.1 step 1：先判全灭 ——
  // 场上归零 ⇒ 这一回合的收割成功了：整个队列作废（那些「本该 1 回合后回来」的东西再也不回来了）。
  if (!combat.enemies.some((e) => e.hp > 0)) {
    if (veil.revivals.length === 0) return state; // 幂等：队列已空就别再写一次
    return setCombat(state, (c) => ({
      ...c,
      veil: c.veil ? { ...c.veil, revivals: [] } : c.veil,
    }));
  }

  // —— §4.1 step 2：递减 → 到点入场 → 最后才把本回合新空出来的位置入队 ——
  // 入队放在递减**之后**：本回合刚死的那一只等的是完整的 f(hops) 个回合，不该被同一回合的递减吃掉一格。
  const due: VeilRevivalEntry[] = [];
  const pending: VeilRevivalEntry[] = [];
  for (const r of veil.revivals) {
    const next = { ...r, turnsLeft: r.turnsLeft - 1 };
    (next.turnsLeft <= 0 ? due : pending).push(next);
  }

  let seq = combat.spawnSeq ?? 0;
  const slots: Record<string, string> = { ...veil.slots };
  const revived: Record<string, number> = { ...veil.revived };
  const spawned: EnemyInstance[] = [];
  const logs: string[] = [];

  for (const r of due) {
    const def = getEnemyDef(r.defId);
    if (!def) continue; // 数据缺失：这条静默作废（不复活、也不崩）
    const timesBefore = revived[r.slotKey] ?? 0;
    const form = veilRevivedForm(timesBefore);
    if (form == null) continue; // 只剩「脏输入」一个含义（v1 之后形态链不封顶·见 veil.ts）
    const keep = veilFormAttackKeep(form); // null ＝ 完整体·不截表
    // §5：复活出来的是**新 instance**——新 instanceId、满 HP、**不继承词条/状态/伤口**
    //（词条夺取是猩红暴君那套，别在这里混）。退化形态（芽体 / 幼体）＝没长全：HP 按比例缩、攻击表截断
    // （借既有的 `phaseAttacksOverride` 实现截表·不加新字段）。
    const inst: EnemyInstance = {
      instanceId: `${combat.combatId}.veil.${seq}`,
      defId: r.defId,
      hp: veilFormHpMax(def.hp, form), // 取整口径单点在 veil.ts（别在这里再乘一遍·两处必漂）
      stance: 'attacking', // 它是长回来接着打你的（不走 alerted 那一档 ⇒ 不额外掷骰）
      aggro: 0,
      statuses: [],
      ...(keep == null ? {} : { phaseAttacksOverride: def.attacks.slice(0, keep) }),
    };
    seq += 1;
    // 旧占用者（尸体）的映射让位：`slots` 恒＝该位置**当前**的占用者（见档头）
    for (const [iid, key] of Object.entries(slots)) if (key === r.slotKey) delete slots[iid];
    slots[inst.instanceId] = r.slotKey;
    revived[r.slotKey] = timesBefore + 1;
    spawned.push(inst);
    logs.push(
      form === 'full'
        ? `一具新的${def.name}顺着干管滑下来，接进了原来的位置。`
        : form === 'bud'
          ? `一具半透明的${def.name}从干管上抽出来，还没长全就接进了原来的位置。`
          : `又一小团东西从同一个缺口挤出来，勉强算得上是${def.name}。这次连形状都没长齐。`,
    );
  }

  // 入队：此刻**空着**（无存活占用者）、**没排队**的位置。全部条件都从当前场面现推
  // ⇒ 不需要记「本回合谁死了」这种额外账，重复调用天然幂等。
  //
  // ⚠ **v1：条目创建即向帘首收费**（SPEC §3.1）——不是「复活真正发生时才扣」。这条**别改**：
  // 一次成功的同时收割＝三只同时死＝**三份代价一次付清**，然后 step 1 把队列整个作废、
  // **已经扣掉的血不退**（SPEC §4.1 的 ⚠）。改成复活时才扣，§7 那个动词的最大奖励当场消失。
  const nextRevivals = [...pending];
  const delay = reviveDelayForHops(veil.hops); // null ＝ ≥3 跳的外圈：根本不复活（§3）
  let helmCost = 0;
  if (delay != null && !veil.reviveHalted) {
    const enemiesNow = spawned.length ? [...combat.enemies, ...spawned] : combat.enemies;
    for (const slotKey of veilSlotKeys({ ...veil, slots })) {
      const occ = occupantOf(enemiesNow, slots, slotKey);
      if (!occ || occ.hp > 0) continue; // 位置还有活物 / 查不到占用者 → 不入队
      if (nextRevivals.some((r) => r.slotKey === slotKey)) continue; // 已在排队
      const times = revived[slotKey] ?? 0;
      if (veilRevivedForm(times) == null) continue; // 只有脏数据会落这里（形态链不封顶）
      if (veilReviveCostsHelm(times)) helmCost += VEIL_REVIVE_HELM_COST; // §5 幼体尾免费 ⇒ 总代价有上界
      nextRevivals.push({ slotKey, defId: occ.defId, turnsLeft: delay });
    }
  }

  if (spawned.length === 0 && veil.revivals.length === 0 && nextRevivals.length === 0 && helmCost === 0) return state;

  let s = setCombat(state, (c) => ({
    ...c,
    enemies: [
      // §3.1 的代价落在这里，与新长出来的器官**同一次写入**——「它每长回一件，都在花自己」
      // （帘首扣血 ⇒ HP 条真的在动 ⇒ 玩家打器官时看得见中枢在掉·SPEC §6.2① 的那份中途反馈）。
      // 下限 0：代价单独绝不会杀死帘首——闩锁在 50% 就停止收费（§3.2），这是它自带的上界。
      ...(helmCost > 0
        ? c.enemies.map((e) => (e.defId === VEIL_UNIT_IDS.helm && e.hp > 0 ? { ...e, hp: Math.max(0, e.hp - helmCost) } : e))
        : c.enemies),
      ...spawned,
    ],
    ...(spawned.length ? { spawnSeq: seq } : {}),
    veil: { ...veil, revivals: nextRevivals, slots, revived },
  }));
  if (helmCost > 0 && helmInstance(combat)) {
    s = pushCombatLog(s, {
      actor: 'system',
      text: `干管深处传来一次抽动——帘首瘪下去一圈，缺口那边正在补新的东西上来（−${helmCost}）。`,
    });
  }
  for (const text of logs) s = pushCombatLog(s, { actor: 'enemy', text });
  // 收费可能正好把帘首推过 50%：**同一回合内**闩锁，别拖到下一回合（玩家读到的分界必须与他打出的
  // 那一下对齐）。幂等 ⇒ 上面已经闩过就是 no-op。
  return latchVeilPhaseTwo(s);
}
