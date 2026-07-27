// boss「被击败」单一真相（2026-07-26·CHANGELOG #340）——**纯叶子**。
//
// 立论（作者拍）：**每只 boss 都有「被击败」这个事实，只是证据不同**。在此之前这个事实
// 不存在，只有四种互不相干的痕迹，而且三种活不过一次上浮：
//   · 猩红＝`run.scarletWave` 越界（run 级·隐性·靠"波次序列走完了"反推）
//   · 玄青＝`run.warrenHunt` 里的 `wallDown`/`eggs`（run 级·记的是"墙破了/卵清了"）
//   · 苍白＝`run.veilCleared`（run 级·记的是"哪些格子清过"，不是"帘首死了"）
//   · 明黄＝`flag.acephalum_cleared.<diveMapId>`（**唯一已持久的一条**·但按图分·且它有自己的活）
// 图鉴只是第一个消费者。月相窗、章节推进、NPC 对话迟早都要问同一个问题「打过没有」——
// 所以先把这个事实收口成一条 profile 级 flag，再让消费者各自去问。
//
// ⚠ **这不是 `enemy_slain:` 的别名**（作者点名）：明黄胥吏**根本没有可杀的东西**——它的
// 胜利条件是把抑菌装置钉满全图（`acephalumEndingTrigger`），一只菌团都不必死。若把"被击败"
// 定义成"某个 defId 死了"，明黄这一支就永远为假。**那正是要收口的理由**，不是要绕开的例外。
//
// ⚠ **刻意不进 `story.*` 命名空间**（quirk #258）：`story.` 前缀要在 engine/story.ts 登记、
// 要被主线链消费，`check-mainline-reachable` 的整套契约（beatFlag / marksPois / chainTail）
// 在 #300 空主线框架下必红。同 `acephalumClearedFlag` 的先例。
//
// 存档：纯 flag 字符串串进既有的 `profile.flags: Set<string>` ⇒ **不改存档形状、不 bump
// SAVE_VERSION**（quirk #99·同 `enemy_seen:` / `enemy_slain:` / `flag.acephalum_cleared.` 三个先例）。
//
// 边界：engine↛ui（check-boundaries 规则一）；本模块**零 import**（连类型都不引）——
// profile 一律收 `{flags}` 的最小结构，免得 combat.ts / acephalum-run.ts 两个调用点绕出循环，
// 也让门 / scenario 不必造整只 profile（同 `markEnemiesSlain` 的口径）。

/**
 * profile.flags 里「这只 boss 已被击败」标记的前缀（**跨 run 跨图跨存档**）。
 * 形状＝`boss_defeated:<BossId>`。命名法照 `enemy_seen:` / `enemy_slain:`（冒号分隔·不带
 * `flag.` 也不带 `story.`），**不照** `flag.acephalum_cleared.<diveMapId>`（点分隔·按图分）——
 * 后者是"这张图打通了"，本模块是"这只 boss 打过了"，两个问题不同，两条 flag 并存不替换。
 */
export const BOSS_DEFEAT_FLAG_PREFIX = 'boss_defeated:';

/**
 * 四只 boss 的稳定标识（＝各自的 code 命名空间·不是俗名·俗名单一真相在
 * `docs/spec/深海回响_Ch1四boss名册.md` §1）。加第五只 boss 时这里加一条。
 */
export const BOSS_IDS = ['warren', 'scarlet_tyrant', 'acephalum', 'veil'] as const;
export type BossId = (typeof BOSS_IDS)[number];

/**
 * **「打赢那一刻死的是谁」＝三条战斗路径的证据**（第四条明黄不在此表·见下）。
 *
 * 口径：胜利结算时该 defId 的实例 `hp <= 0` 且**不是自行离场**（#244：逃跑/吓退不算击杀）。
 * 三条都成立是因为胜利本身要求全场归零：
 *   · `enemy.warren_queen`  巢母死 ⇒ `maybeSwarmCollapse` 已把残余巢群清空（背水一战收尾·combat-mechanics.ts）
 *   · `enemy.scarlet_tyrant` 暴君本体死（四波剧情杀的最后一波）
 *   · `enemy.veil_helm`     帘首死 ⇒ `maybeVeilCollapse` 当回合把还挂在干管上的器官一起清零
 *     （中心主义的恶德＝**单点可杀**：一次干净的击杀终结全场）⇒「帘首死」与「胜利那一刻帘首在
 *     死者里」**等价**·SPEC §4.1/§6/§7。⚠ v1 之前这条还要求「全部芽区也已清空」——芽区群随
 *     SPEC §6.1 整节删除（2026-07-26），**结论不变、capstone 仍是帘首**
 *
 * ⚠ **`acephalum: null` 不是漏配**：明黄胥吏没有 capstone 单位——`enemy.acephalum_legion_l`
 * （超大菌团）死掉一只不代表任何事，菌势的第一律就是"没有中枢所以杀不完"。它的证据在
 * `acephalum-run.ts::acephalumEndingTrigger`（装置钉满全图那一刻），**由那里直接调
 * `markBossDefeated('acephalum')`**。别看见 null 就往这儿填一个 defId 回去。
 */
export const BOSS_CAPSTONE_DEF_ID: Record<BossId, string | null> = {
  warren: 'enemy.warren_queen',
  scarlet_tyrant: 'enemy.scarlet_tyrant',
  veil: 'enemy.veil_helm',
  acephalum: null, // 没有可杀的东西——见上
};

/** 拼 flag 字符串（**唯一拼法**·别在别处手拼字面量）。 */
export function bossDefeatFlag(bossId: BossId): string {
  return BOSS_DEFEAT_FLAG_PREFIX + bossId;
}

/**
 * **唯一读者入口**：这只 boss 打过没有（跨 run·跨图·跨存档）。
 * 消费者：图鉴整体条目（`bossCodex` / BestiaryView）；将来的月相窗、章节推进、NPC 对话同问此处。
 */
export function hasDefeatedBoss(flags: ReadonlySet<string>, bossId: BossId): boolean {
  return flags.has(bossDefeatFlag(bossId));
}

/**
 * **唯一写者**：把某只 boss 记成已击败（幂等·无新增时返回**同一个** profile ⇒ 逐字节不变）。
 * 取 `{flags}` 的最小形状（同 `markEnemiesSlain` 的口径）——scenario / 门不必造整只 profile。
 */
export function markBossDefeated<P extends { flags: ReadonlySet<string> }>(
  profile: P,
  bossId: BossId,
): P {
  const key = bossDefeatFlag(bossId);
  if (profile.flags.has(key)) return profile;
  return { ...profile, flags: new Set([...profile.flags, key]) };
}

/**
 * 战斗胜利结算的识别：本场**真被打死**的敌人里，有没有哪只 boss 的 capstone。
 * 收 `{defId, hp}` 的最小形状（同 `markEnemiesSlain`）；调用点 `combat.ts::finalizeVictory`
 * 已按 #244 排除自行离场者。返回**数组**而非单值：不假设一场战斗只可能收掉一只 boss。
 */
export function bossesDefeatedByVictory(
  enemies: ReadonlyArray<{ defId: string; hp: number }>,
): BossId[] {
  const dead = new Set(enemies.filter((e) => e.hp <= 0).map((e) => e.defId));
  return BOSS_IDS.filter((b) => {
    const capstone = BOSS_CAPSTONE_DEF_ID[b];
    return capstone !== null && dead.has(capstone);
  });
}

/** 便捷组合（`finalizeVictory` 的一行）：把本场收掉的全部 boss 记进 profile（幂等）。 */
export function markBossesDefeatedFromVictory<P extends { flags: ReadonlySet<string> }>(
  profile: P,
  enemies: ReadonlyArray<{ defId: string; hp: number }>,
): P {
  let p = profile;
  for (const b of bossesDefeatedByVictory(enemies)) p = markBossDefeated(p, b);
  return p;
}
