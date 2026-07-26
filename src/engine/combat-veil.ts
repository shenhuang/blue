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
//   - `revived`  slotKey → **已复活次数**（0＝原始体 / 1＝完整复活体 / 2＝芽体 / ≥2 不再复活·§5）
// 形态**不入队**、每次到点时由 `veilRevivedForm(revived[slotKey])` 现推——队列里没有第二份代数真相可漂。
//
// —— 循环 import 的房规 ——
// 本文件与 `combat.ts` 互为静态 import（`combat-flee.ts` / `combat-warren.ts` / `combat-mechanics.ts`
// 都这么干），条件是**模块顶层互不调用**（只在运行时进函数体）⇒ ESM 循环加载安全。

import type { CombatState, EnemyInstance, GameState } from '@/types';
import { getEnemyDef, setCombat, pushCombatLog } from './combat';
// 场态纯函数层（`engine/veil.ts`）——**档位与削弱幅度的唯一真相**，本文件一个数字都不抄：
//   - `reviveDelayForHops(hops)` → 等几个**战斗回合**回来；`null` ＝ 这个跳数根本不复活（§3 的 ≥3 档）。
//   - `veilRevivedForm(timesRevived)` → 已经复活过 n 次的位置，**下一次**长出来的是什么（0⇒完整体 /
//     1⇒芽体 / 到顶⇒null 不再复活·§5 的阶梯）。
//   - `veilBudHpMax(fullHpMax)` → 芽体 HP 上限（取整口径收在那边·别在这里再乘一遍）。
import {
  reviveDelayForHops,
  veilRevivedForm,
  veilBudHpMax,
  VEIL_MAX_REVIVALS,
  VEIL_BUD_ATTACK_KEEP,
  VEIL_UNIT_IDS,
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
 * 这只是不是**芽体**（§5 第 2 次复活长出来的半透明货色·UI 要能与完整功能体分辨）。
 * 判据＝该位置的已复活次数已经到顶（`revived >= VEIL_MAX_REVIVALS`）——因为 `slots` 恒指向当前占用者，
 * 到顶即「现在站在这儿的这只就是那具芽体」。非垂帘战斗恒 false。
 */
export function isVeilBud(combat: CombatState, instanceId: string): boolean {
  const veil = combat.veil;
  if (!veil) return false;
  const slotKey = veil.slots[instanceId];
  if (slotKey === undefined) return false;
  return (veil.revived[slotKey] ?? 0) >= VEIL_MAX_REVIVALS;
}

// ============================================================
// 构造（开战时由一局接缝 / scenario 调）
// ============================================================

/**
 * 从「本场可复活的功能体」建初始场态。
 *
 * **谁可复活由调用方决定**（本文件不认识数据）：SPEC §6 明写**帘首（`role:'boss'`）与生殖体／芽区
 * 不入复活队列**——帘首死＝终局，芽区是可打的独立目标（打掉即某类功能体不再复活）。调用方只把
 * 捕食体／护卫体／泳钟体这三类传进来。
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
// §6 中枢那一格：芽区抑制 + 终局同时死亡
// ============================================================

/**
 * **已被打掉的芽区所对应的功能体 defId 集**（SPEC §6「每个芽区只长一类功能体」）。
 * 打掉「长捕食体的那个芽区」⇒ 捕食体不再复活。**纯派生**（每回合从场面现推）——
 * 不额外存一份「已抑制清单」，于是不存在第二份真相可漂。
 *
 * 配对表 `budZones` 由一局接缝在开战后填（`veil-run.ts::attachVeilCombatState`）；
 * 非终局节点没有芽区 ⇒ 这里恒返回空集 ⇒ 复活不受抑制。
 *
 * ⚠ **这不违反 §3 第一律**：被抑制的是「还长不长」，**不是「等几回合」**。
 * 等待时距仍然只由跳数决定（`reviveDelayForHops` 仍是 arity-1 纯函数）——SPEC §14.1① 否掉的那个版本
 * 是「每破一芽区 ⇒ 全图复活基准 **+1 档**」，那才是往时距里掺第二个输入。别把这两件事混起来。
 */
function suppressedDefIds(combat: CombatState): ReadonlySet<string> {
  const budZones = combat.veil?.budZones;
  if (!budZones) return new Set();
  // ⚠ **一类被抑制 ⟺ 长它的芽区「全部」没了**（不是「任意一个」）。芽区数量是 defer 的
  // （SPEC §14.2 建议 3–4），一旦多于功能体类数，配对会 round-robin ⇒ 某一类可能挂着两个芽区；
  // 写成「任意一个死了就停」会让第二个芽区白站着，SPEC §6「全部芽区毁掉」当场缩水成「打掉一半就行」。
  const byDefId = new Map<string, string[]>();
  for (const [instanceId, defId] of Object.entries(budZones)) {
    (byDefId.get(defId) ?? byDefId.set(defId, []).get(defId)!).push(instanceId);
  }
  const out = new Set<string>();
  for (const [defId, zones] of byDefId) {
    const allGone = zones.every((id) => {
      const inst = combat.enemies.find((e) => e.instanceId === id);
      return !inst || inst.hp <= 0; // 查不到＝压根没摆出来，与死了同义
    });
    if (allGone) out.add(defId);
  }
  return out;
}

/**
 * **终局：全部芽区毁掉 + 帘首死 ⇒ 全场同时永久死亡**（SPEC §6）。
 * 取胜演出＝整片帘子在同一秒失去张力、开始下沉。
 *
 * 这不是"顺手的收尾动画"，它兑现的是这只 boss 的**北极星**（SPEC §0/§6）：
 * **你杀掉的不是个体，是一只动物的器官**——中枢一断，还挂在干管上的那些器官不需要你再一个个补刀，
 * 它们本来就不是活物。中心主义的恶德是**单点可杀**：一次干净的击杀终结全场（对照菌势——那只没有中枢，
 * 所以杀不完）。
 *
 * 只在**摆了芽区的那一格**（＝帘首那一格）生效：`budZones` 缺席 ⇒ 恒 no-op。
 * 挂在回合末结算的**最前面**（先于 §4.1 step 1 的全灭判定）⇒ 崩解当回合就收束成胜利，
 * 不会多空转一个回合。
 */
function maybeVeilCollapse(state: GameState): GameState {
  if (state.phase.kind !== 'combat') return state;
  const combat = state.phase.combat;
  const budZones = combat.veil?.budZones;
  if (!budZones || Object.keys(budZones).length === 0) return state;
  // 帘首＝认**稳定 id**（`VEIL_UNIT_IDS.helm`·与下一行判芽区的写法对齐）。
  // ⚠ **别改回 `role === 'boss'`**（2026-07-26 修·「碰巧成立的代理」一类）：`EnemyRole` 是**内容侧的
  // 生态位轴**（`enemyLibrary.ts::pickEnemy` 拿它当检索过滤器：「这段需要什么样的威胁」），而这里要答的是
  // **本场的战斗结构轴**（「谁是中枢·杀了它触发 §6 全场崩解」）。两者今天重合只因为 `buildVeilEncounter`
  // 只在 hops===0 那一格摆一只 `role:'boss'`——终局编队一动（§14.2 明写芽区数量/属性 defer），
  // 或者哪天为了不让帘首被 `pickEnemy` 抽进普通遭遇池而改它的 `role`，`helm` 就变 `undefined`、
  // `maybeVeilCollapse` 恒早退，**§6「整片帘子在同一秒失去张力」那一幕永久消失**（战斗仍靠全灭收束
  // ⇒ 不卡死、不报错、门也照绿——只是设计里的北极星没了）。用常量表不算硬编码：`veil.ts::VEIL_UNIT_IDS`
  // 就是为这件事存在的。
  const helm = combat.enemies.find((e) => e.defId === VEIL_UNIT_IDS.helm);
  if (!helm || helm.hp > 0) return state; // 帘首还站着 ⇒ 帘子还有张力
  // ⚠ **按 defId 扫场上真实的生殖体，不是扫 `budZones` 的 key**：两者今天等价，但 key 集合来自开战那一刻
  // 的配对表——哪天配对逻辑漏了谁（芽区数 > 类数时的下标越界就是这么发生的），漏掉的那只会**不挡崩解**，
  // 于是「全部芽区毁掉」变成「配上对的那些毁掉就行」。以场面为准 ⇒ 配对表漏人也塌不了这条。
  if (combat.enemies.some((e) => e.defId === VEIL_UNIT_IDS.budZone && e.hp > 0)) return state;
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
 * 而终局那一格（§6：帘首 + 芽区 + 功能体同场）用后者才是对的——把功能体清光但帘首还站着**不是**胜利，
 * 复活钟必须继续走，这正是 §7「既要维持收割窗口、又要腾出输出去打芽区和帘首」那份压力的来源。
 *
 * 非垂帘战斗（`combat.veil == null`）**原样返回入参**（零影响红线·档头第 2 条）。
 */
export function maybeVeilRevivalTurnEnd(state0: GameState): GameState {
  if (state0.phase.kind !== 'combat') return state0;
  if (state0.phase.combat.veil == null) return state0; // ← 零影响红线的实现点：普通战斗到此为止，一个字节都不动

  // §6 终局崩解**先于** §4.1 step 1：中枢与全部芽区都没了 ⇒ 场上其余器官同时松开 ⇒ 下一句的全灭判定
  // 当回合就把这场收成胜利（否则要多空转一个回合才收束）。非终局节点恒 no-op。
  const state = maybeVeilCollapse(state0);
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
    if (form == null) continue; // 已封顶（入队时就该拦下·此处是防御性重判）
    const isBud = form === 'bud';
    // §5：复活出来的是**新 instance**——新 instanceId、满 HP、**不继承词条/状态/伤口**
    //（词条夺取是猩红暴君那套，别在这里混）。芽体＝半透明没长全：HP 按比例缩、攻击表截断
    // （借既有的 `phaseAttacksOverride` 实现截表·不加新字段）。
    const inst: EnemyInstance = {
      instanceId: `${combat.combatId}.veil.${seq}`,
      defId: r.defId,
      hp: isBud ? veilBudHpMax(def.hp) : def.hp, // 取整口径单点在 veil.ts（别在这里再乘一遍·两处必漂）
      stance: 'attacking', // 它是长回来接着打你的（不走 alerted 那一档 ⇒ 不额外掷骰）
      aggro: 0,
      statuses: [],
      ...(isBud ? { phaseAttacksOverride: def.attacks.slice(0, VEIL_BUD_ATTACK_KEEP) } : {}),
    };
    seq += 1;
    // 旧占用者（尸体）的映射让位：`slots` 恒＝该位置**当前**的占用者（见档头）
    for (const [iid, key] of Object.entries(slots)) if (key === r.slotKey) delete slots[iid];
    slots[inst.instanceId] = r.slotKey;
    revived[r.slotKey] = timesBefore + 1;
    spawned.push(inst);
    logs.push(
      isBud
        ? `一具半透明的${def.name}从芽区抽出来，还没长全就接进了原来的位置。`
        : `一具新的${def.name}顺着干管滑下来，接进了原来的位置。`,
    );
  }

  // 入队：此刻**空着**（无存活占用者）、**没排队**、且**还能再长**的位置。
  // 全部条件都从当前场面现推 ⇒ 不需要记「本回合谁死了」这种额外账，重复调用天然幂等。
  const nextRevivals = [...pending];
  const delay = reviveDelayForHops(veil.hops); // null ＝ ≥3 跳的外圈：根本不复活（§3）
  if (delay != null) {
    const enemiesNow = spawned.length ? [...combat.enemies, ...spawned] : combat.enemies;
    // §6：芽区被打掉的那一类不再长（纯派生·见 `suppressedDefIds` 档头「这不违反 §3 第一律」那段）
    const suppressed = suppressedDefIds({ ...combat, enemies: enemiesNow });
    for (const slotKey of veilSlotKeys({ ...veil, slots })) {
      const occ = occupantOf(enemiesNow, slots, slotKey);
      if (!occ || occ.hp > 0) continue; // 位置还有活物 / 查不到占用者 → 不入队
      if (nextRevivals.some((r) => r.slotKey === slotKey)) continue; // 已在排队
      if (veilRevivedForm(revived[slotKey] ?? 0) == null) continue; // §5 封顶：芽体死后不再复活
      if (suppressed.has(occ.defId)) continue; // §6：长它的那个芽区已经没了
      nextRevivals.push({ slotKey, defId: occ.defId, turnsLeft: delay });
    }
  }

  if (spawned.length === 0 && veil.revivals.length === 0 && nextRevivals.length === 0) return state;

  let s = setCombat(state, (c) => ({
    ...c,
    ...(spawned.length ? { enemies: [...c.enemies, ...spawned], spawnSeq: seq } : {}),
    veil: { ...veil, revivals: nextRevivals, slots, revived },
  }));
  for (const text of logs) s = pushCombatLog(s, { actor: 'enemy', text });
  return s;
}
