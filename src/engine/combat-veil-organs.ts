// 苍白垂幕 · **器官的两条能力**：护卫体的舍身拦截（SPEC §2.2）与泳钟体的输血（SPEC §2.3）
// —— v1 2026-07-26 作者逐条拍定 · SPEC `docs/spec/深海回响_垂帘boss_SPEC.md`
//
// —— 为什么单独一个文件（不是塞进 combat.ts / combat-mechanics.ts / combat-veil.ts）——
// ① `src/engine/combat.ts` 顶着 `check-file-budget` 的 ratchet 上限（`scripts/file-budget-baseline.json`
//    的条目 ＝ 它的实际行数，**一行余量都没有**）⇒ 连「一个 import + 一个调用点」都放不下。
//    本文件因此**自带分派器** `maybeIntercept`：`combat.ts` 那边只是把原来那行
//    `maybeInterceptJuvenile(...)` **改个名**、import 从 `combat-mechanics` 换到这里，**净 0 行**。
// ② `combat-veil.ts` 装的是**复活队列与回合末结算**（场态时钟）；拦截与输血是**伤害/回合内**的东西，
//    两件事的调用时机、调用方、失效条件都不同 ⇒ 分开放，各自的档头才说得清一件事。
//
// —— 零影响红线（SPEC §13.2·与 `combat-veil.ts` 同一条）——
// `combat.veil == null`（＝一切非垂帘战斗）时本文件的两个入口**零 RNG 消耗、零日志、零字段写入**：
// 拦截分派器先看 `combat.veil`，不是垂帘就原样落到 `maybeInterceptJuvenile`（口孵深鱼那条路
// **逐字节不变**）；输血入口直接返回入参。既有 `scenarios/combat/*.json` baseline 因此全部不动。
//
// —— 分层（2026-09-02 拆环·check-boundaries 规则十二）——
// 本文件是钩子层：原语（getEnemyDef/setCombat/pushCombatLog/resolveDamage）从 `combat-core.ts` 取，**不回引
// `combat.ts`**（同 `combat-flee.ts` / `combat-warren.ts` / `combat-mechanics.ts`）；编排层 import 本文件的两个入口。
// 旧档头那句「互为静态 import·顶层互不调用 ⇒ 循环加载安全」只说明加载期不炸，import 图上仍是环——已拆。
//
// —— RNG 一律可注入 ——
// 两条能力各带一个 RNG 消费点（护卫体的 `interceptChance`、输血的平局随机），签名照
// `advanceQueenRelocation(run, rng = Math.random)` 的房规收一个 `rng` 参数。**别用裸 `Math.random()`**：
// 否则垂帘那两条 combat baseline 不可复现（守 quirk #129 无 flake）。

import type { CombatState, EnemyInstance, GameState } from '@/types';
import { getEnemyDef, setCombat, pushCombatLog, resolveDamage } from './combat-core';
import { latchVeilPhaseTwo, veilFormOf } from './combat-veil';
import { VEIL_UNIT_IDS, veilFormHpMax } from './veil';

// ============================================================
// 共用小工具
// ============================================================

/** 掷一次「概率触发」（`>= 1` ⇒ **不掷骰**·零 RNG——与 `combat-core.ts::rollChance` 同一条契约，只是 rng 可注入）。 */
function roll(chance: number, rng: () => number): boolean {
  if (!Number.isFinite(chance) || chance >= 1) return true;
  if (chance <= 0) return false;
  return rng() < chance;
}

/**
 * 从并列的候选里确定性地取一个（**排序在先**·rng 只在真并列时消费一次）。
 * 空数组 → undefined。单元素 → 直接返回且**不消费 rng**（绝大多数局面零 RNG 成本）。
 */
function pickTied<T extends { instanceId: string }>(tied: readonly T[], rng: () => number): T | undefined {
  if (tied.length <= 1) return tied[0];
  const sorted = [...tied].sort((a, b) => (a.instanceId < b.instanceId ? -1 : 1));
  return sorted[Math.min(sorted.length - 1, Math.floor(rng() * sorted.length))];
}

// ============================================================
// §2.2 护卫体·舍身拦截
// ============================================================

/**
 * **护卫体舍身拦截**（SPEC §2.2·作者 2026-07-26 逐条拍定）。玩家攻击**受保护集**里的单位时：
 *
 * | 项 | 规则 |
 * | --- | --- |
 * | 触发 | 目标的 defId 在某只存活护卫体的 `veilGuard.protects` 里 |
 * | 概率 | 每只存活护卫体各 `interceptChance` |
 * | 顺序 | 按**当前 HP 从高到低**依次问；平局随机；**一只成功即停**（其余不再判） |
 * | 转移量 | **全额转移**，但**按护卫体自己的 `defense` 重算**（`resolveDamage`·下限 0） |
 * | 溢出 | **不溢出**——超出护卫体剩余 HP 的部分到此为止，**不落回原目标** |
 * | 容量 | **护卫体的 HP 就是它的拦截容量，不是次数** |
 *
 * **为什么走 HP 不走次数**：次数制会撞菌势的 `hitsToKill`（SPEC §1.3 明写垂帘不用次数血条）；
 * HP 制**不需要任何新计数字段**。
 *
 * **为什么不复用 `combat-mechanics.ts::maybeInterceptJuvenile`**（形状确实同源·`interceptChance` +
 * 「用拦截者自己的甲算减伤」两条逐条同形）：那个函数**掷骰失败即 `return null`**——只问第一个拦截者；
 * v1 要的是「失败则问下一只」。**直接把它改成 `continue` 会改掉口孵深鱼的行为**（母鱼只有一只，
 * 但那条 `return` 同时也是「不再找别的母鱼」的语义）⇒ 各写各的，共用的是同一个分派点。
 *
 * ⚠ **护卫体之间不互保、也不保护帘首**——这不是实现细节，是 SPEC §2.2 的定位：
 * **护卫体是全场唯一无保护的器官，因此是每一格的必经第一刀**。判据完全交给数据侧的 `protects` 白名单
 * （`veil.json` 里只列捕食体与泳钟体），这里不写任何 defId 字面量。
 *
 * 返回 non-null ＝ 拦截已处理，`applyAttack` 应直接 return 此值；null ＝ 未拦截，继续正常流程。
 */
export function maybeVeilIntercept(
  state: GameState,
  target: EnemyInstance,
  rawDmg: number,
  damageType: string,
  attackName: string,
  rng: () => number = Math.random,
): GameState | null {
  if (state.phase.kind !== 'combat') return null;
  const combat = state.phase.combat;
  if (!combat.veil) return null; // ← 零影响红线：非垂帘战斗到此为止，一个字节都不动

  // 候选＝**存活**、声明了 `veilGuard`、且**受保护集包含本次目标**的护卫体。
  // 目标自己被排除掉两次：一次靠 `protects` 白名单不含护卫体（数据侧），一次靠这里的 instanceId 比对
  // （防「哪天有人往白名单里塞了护卫体自己」时自我拦截成死循环般的怪读数）。
  const guards = combat.enemies.filter((e) => {
    if (e.hp <= 0 || e.instanceId === target.instanceId) return false;
    return getEnemyDef(e.defId)?.veilGuard?.protects.includes(target.defId) === true;
  });
  if (guards.length === 0) return null;

  // 「当前 HP 从高到低，平局随机」＝按 HP 分组、组内随机抽序。**分组随机而不是整表 shuffle**：
  // 无并列时零 RNG 消耗（`pickTied` 的单元素快路），并列时也只为「这一组先问谁」掷一次。
  const byHpDesc = [...new Set(guards.map((g) => g.hp))].sort((a, b) => b - a);
  for (const hp of byHpDesc) {
    let tier = guards.filter((g) => g.hp === hp);
    while (tier.length > 0) {
      const g = pickTied(tier, rng)!;
      tier = tier.filter((x) => x.instanceId !== g.instanceId);
      const def = getEnemyDef(g.defId);
      const cfg = def?.veilGuard;
      if (!def || !cfg) continue;
      if (!roll(cfg.interceptChance, rng)) continue; // 这只没接住 ⇒ **问下一只**（与口孵深鱼的差别就在这一行）

      // 全额转移 → 按**护卫体自己的** defense 重算（非物理伤绕过防御·与主结算同口径）→ **不溢出**。
      // 下限 0 是战斗改版 #290 的全局口径：厚护卫体可以把一击整个吃成 0 伤——那正是它「吃你的判定次数」
      // 的兑现（SPEC §2.1），不是 bug。
      const afterDef = damageType === 'physical' ? resolveDamage(rawDmg, def.defense) : rawDmg;
      const dealt = Math.min(afterDef, g.hp); // 溢出到此为止：**不落回原目标**（SPEC §2.2）
      let s = setCombat(state, (c) => ({
        ...c,
        enemies: c.enemies.map((x) =>
          x.instanceId === g.instanceId
            ? { ...x, hp: Math.max(0, x.hp - dealt), aggro: x.aggro + Math.ceil(dealt / 5) }
            : x,
        ),
      }));
      // §12.3 UI 硬要求：**拦截必须看得见**——玩家打向别人的伤害被接走，没有明确反馈就会读成
      // 「我的伤害凭空消失了」。日志是这条反馈的下限（敌人栏的高亮在 CombatView 那侧）。
      s = pushCombatLog(s, {
        actor: 'enemy',
        text:
          dealt > 0
            ? `${def.name} 横过来挡在前面——${attackName}落在它身上，${dealt} 点。`
            : `${def.name} 横过来挡在前面。${attackName}打在那片硬缘上，什么也没发生。`,
      });
      return s;
    }
  }
  return null; // 一只都没接住 ⇒ 正常流程（伤害照落原目标）
}

/**
 * **此刻有几只存活护卫体在保护这一只**（纯查表·零 RNG·零副作用）。
 *
 * 存在的理由是 SPEC §12.3 的 v1 新增硬要求：**护卫体的拦截要看得见**——玩家打向别人的伤害被接走，
 * 若没有明确反馈就会读成「我的伤害凭空消失了」。日志是事后反馈，这个是**事前**的那一半
 * （敌人栏上标出「这只被挡着」），让「先解决护卫体」成为一个看得见的决定而不是试出来的经验。
 * 唯一消费者＝`ui/CombatView.tsx`（engine ↛ ui·反向 import 由 `check-boundaries` 规则一守）。
 */
export function veilGuardsProtecting(combat: CombatState, instanceId: string): number {
  if (!combat.veil) return 0;
  const target = combat.enemies.find((e) => e.instanceId === instanceId);
  if (!target || target.hp <= 0) return 0;
  return combat.enemies.filter(
    (e) =>
      e.hp > 0 &&
      e.instanceId !== instanceId &&
      getEnemyDef(e.defId)?.veilGuard?.protects.includes(target.defId) === true,
  ).length;
}

/**
 * **拦截分派器**——`combat.ts::applyAttack` 的**唯一**拦截调用点（净 0 行接线·见文件头 ①）。
 *
 * ⚠ **2026-08-07 起只剩垂帘一条**：原来这里是 `maybeVeilIntercept(...) ?? maybeInterceptJuvenile(...)`，
 * 后半条（口孵深鱼母鱼 `maternalBehavior` 截击）随该族整体删除。**分派器本身保留**——它是 applyAttack
 * 那侧唯一的拦截接线点（净 0 行），将来再加第二种拦截就接回这里，别又去改 combat.ts。
 * 非垂帘战斗逐字节退化成「不拦截」。
 */
export function maybeIntercept(
  state: GameState,
  target: EnemyInstance,
  rawDmg: number,
  damageType: string,
  attackName: string,
): GameState | null {
  return maybeVeilIntercept(state, target, rawDmg, damageType, attackName);
}

// ============================================================
// §2.3 泳钟体·输血
// ============================================================

/**
 * **这只此刻的满血上限——必须认形态**（SPEC §5 形态链）。
 *
 * ⚠ **别写成 `def.hp`**（2026-07-26 复核抓到的真 bug，记在这里防复发）：退化形态的实际满血是
 * `veilFormHpMax(def.hp, form)`（芽体 ×0.4 / 幼体 ×0.15）。拿 `def.hp` 当上限会同时坏三件事：
 *   ① **§2.3 的「空转」失效**——一只**满血**芽体（6/6）会被判成缺血（6 < 14）⇒ 场上只剩芽体与幼体时
 *      泳钟体永远不会「不空放」；
 *   ② **超上限治疗**——满血芽体被喂到 14 ＝ 它自己那一档的 2.3 倍（幼体 7 倍），场上于此站着一只
 *      HP 与完整体等同、攻击表却仍被截断的东西；
 *   ③ **抹掉 §5 的自然斜坡**（最严重的一条）：芽体恒是全场 HP 最低的那只 ⇒ 泳钟体会**优先且持续**
 *      喂它，而 SPEC §5「打到后半场场上全是芽体与幼体 ⇒ 收割窗口自然变宽 ⇒ 难度曲线自己往下走，
 *      不需要任何额外的仁慈机制」当场被一只只顶回去（§6.1② 正是拿这条当「删芽区群」的理由之一）。
 *
 * 非垂帘位次表里的实例（帘首）⇒ `veilFormOf` 返回 null ⇒ 落 `'full'`，与它没有形态这件事一致。
 */
function hpMaxOf(combat: CombatState, inst: EnemyInstance): number {
  const def = getEnemyDef(inst.defId);
  if (!def) return inst.hp;
  return veilFormHpMax(def.hp, veilFormOf(combat, inst.instanceId) ?? 'full');
}

/**
 * **泳钟体输血**（SPEC §2.3·作者 2026-07-26 定·**撤回了原来那条「泳钟体不给特殊能力」**）。
 *
 * 己方回合**每回合一次**：每只存活泳钟体把**自身当前 HP 的 `shareRatio`（向下取整）**分给
 * **当前 HP 最低的非泳钟体单位**（平局随机）；自身绝不低于 `minSelfHp`；目标集全满血 ⇒ 不输（不空放）。
 *
 * **帘首只在阶段二进目标集**（SPEC §2.3 / §3.2 / §6.0）：判据＝`combat.veil.reviveHalted`（闩锁），
 * **不是**每回合现算帘首血量——两者今天等价，但闩锁是**不可逆**的，现算会在泳钟体把帘首顶回 50%
 * 以上时把它踢出目标集、下回合又加回来，玩家读到的阶段来回跳。同一条 50% 线只能有一个真相源。
 *
 * **它是爆发缓冲、不是续航**：比例取的是**当前值** ⇒ 30 HP 依次给出 12 → 7 → 4 → 2 → 2 → 1，
 * 四五个回合就榨干、累计约等于它自己的血池。**这条性质自带节流，别再加冷却或总量上限。**
 *
 * **作用域＝当前这一格**，不需要为它加任何东西：战斗状态本就每格一场（遭遇 id 编了 nodeId），
 * §4.4 中途逃离该格回满，复活出来的是满 HP 新 instance ⇒ 输出去的血、自己掉的那部分，离开这格即归零。
 *
 * ⚠ **调用点是敌方回合的「前置钩子」**（`combat.ts::runEnemyTurn` 里 `maybeConsumeJuvenile` 那一行，
 * 在 `order` 快照**之前**）而不是每只泳钟体各自的行动格：那样要在 `combat.ts` 的循环体里加一行，
 * 而那个文件一行余量都没有（文件头 ①）。语义差别只有「同一敌方回合内，输血相对各自攻击的先后」，
 * 对玩家不可观测（敌人之间不互相造成伤害）——**唯一的例外是 DoT 在各自回合开头结算**，
 * 于是本回合会被 DoT 削掉的那点血还没削就先参与了「谁最低」的比较。可接受，且它让读数更稳定。
 *
 * 非垂帘战斗 ⇒ **原样返回入参**（零影响红线）。
 */
export function maybeVeilTransfuse(state0: GameState, rng: () => number = Math.random): GameState {
  if (state0.phase.kind !== 'combat') return state0;
  if (state0.phase.combat.veil == null) return state0; // ← 零影响红线

  // 先把阶段闩上：玩家上一回合可能刚把帘首打过 50%，本回合的输血就该够得着它了。
  // 幂等（`latchVeilPhaseTwo` 自带「已闩就 no-op」），也是「同一条 50% 线只有一个真相源」的兑现。
  let s = latchVeilPhaseTwo(state0);
  if (s.phase.kind !== 'combat') return s;

  const donors = (s.phase.combat as CombatState).enemies.filter(
    (e) => e.hp > 0 && getEnemyDef(e.defId)?.veilTransfusion != null,
  );
  if (donors.length === 0) return s;

  for (const donor0 of donors) {
    if (s.phase.kind !== 'combat') break;
    const combat: CombatState = s.phase.combat;
    const donor = combat.enemies.find((e) => e.instanceId === donor0.instanceId);
    const cfg = donor ? getEnemyDef(donor.defId)?.veilTransfusion : undefined;
    if (!donor || !cfg || donor.hp <= 0) continue; // 本回合已被别的钩子打死 ⇒ 跳过（无幽灵输血）

    // 给得出多少：当前值 × 比例，向下取整，且**绝不让自己低于 minSelfHp**。
    const give = Math.min(Math.floor(donor.hp * cfg.shareRatio), Math.max(0, donor.hp - cfg.minSelfHp));
    if (give <= 0) continue;

    // 目标集＝存活、**不是泳钟体**（不给同类·它们互喂等于原地转圈）、且**真的缺血**（不空放）。
    // 帘首只在闩锁之后进集（见档头）。
    const halted = combat.veil?.reviveHalted === true;
    const candidates = combat.enemies.filter((e) => {
      if (e.hp <= 0 || e.instanceId === donor.instanceId) return false;
      if (getEnemyDef(e.defId)?.veilTransfusion != null) return false; // 同类不互喂
      if (e.defId === VEIL_UNIT_IDS.helm && !halted) return false; // 阶段一够不到中枢
      return e.hp < hpMaxOf(combat, e); // ⚠ 上限必须认形态（见 hpMaxOf 档头那条真 bug）
    });
    if (candidates.length === 0) continue; // 全满血 ⇒ 不输血（SPEC §2.3「空转」）

    const lowest = Math.min(...candidates.map((e) => e.hp));
    const target = pickTied(candidates.filter((e) => e.hp === lowest), rng)!;
    // 只给到目标补满为止：多出来的留在泳钟体自己身上（体液没有凭空蒸发的道理，也免得「给出去的
    // 比对方能收的多」这种读不出来的浪费）。⚠ 「补满」＝**该形态自己的满血**（芽体 6 不是完整体 14）。
    const dealt = Math.min(give, hpMaxOf(combat, target) - target.hp);
    if (dealt <= 0) continue;
    const targetName = getEnemyDef(target.defId)?.name ?? '它';
    const donorName = getEnemyDef(donor.defId)?.name ?? '它';
    s = setCombat(s, (c) => ({
      ...c,
      enemies: c.enemies.map((x) =>
        x.instanceId === donor.instanceId
          ? { ...x, hp: x.hp - dealt }
          : x.instanceId === target.instanceId
            ? { ...x, hp: x.hp + dealt }
            : x,
      ),
    }));
    s = pushCombatLog(s, {
      actor: 'enemy',
      text:
        target.defId === VEIL_UNIT_IDS.helm
          ? `${donorName}整个瘪了下去，里面的东西顺着干管往上走——${targetName}鼓起来一点（+${dealt}）。`
          : `${donorName}挤向${targetName}，一股浑黄的东西从共通的管腔里灌过去（+${dealt}）。`,
    });
  }
  // 输血可能把帘首顶回 50% 以上——**闩锁绝不因此打开**（SPEC §14.1⑭），所以这里不重判、也不需要重判。
  // 这条注释留着，是因为「回血了要不要重新算阶段」是每个读到这里的人都会冒出来的念头。
  return s;
}
