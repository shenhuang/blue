// boss「被击败」单一真相 + 图鉴整体条目层的不变量门（CHANGELOG #340·engine/bossDefeat.ts / bossCodex.ts）
//
// **为什么是门而不是散文**：这条事实的全部价值在于「四条证据不同的路径答同一个问题」。
// 它有四种静默坏法，typecheck 一条都拦不住：
//   ① **明黄被当成 `enemy_slain:` 的别名**——给 `BOSS_CAPSTONE_DEF_ID.acephalum` 填一个 defId
//      （最像的是 `enemy.acephalum_legion_l`·它 role 就是 'boss'）。症状：杀一只超大菌团就算通关，
//      而菌势第一律是「没有中枢所以杀不完」。故本门单列一条断言把那个 null 焊死。
//   ② **写者不再唯一**——有人在别处手拼 `'boss_defeated:' + id` 或直接 `flags.add(...)`。
//      本门断言 `markBossDefeated` 与 `bossDefeatFlag` 拼出同一个串（拼法只有一处）。
//   ③ **幂等丢失**——每次胜利都 `new Set([...])` ⇒ 同一 profile 反复重建（既有 `markEnemiesSlain`
//      的口径是「无新增返回同一个对象」·逐字节不变是回归夹具的地基）。
//   ④ **两级揭示漏气**——未击败时整体条目/收编集不为空，等于把「这里还有东西」明牌出去
//      （口径同 codex.slainNote·垂帘 SPEC §10）。
//
// 另守：#244「逃跑不算击杀」在 boss 上同样成立（capstone 活着或自行离场 ⇒ 不记）。
//
// 跑法： npx tsx scripts/playthrough-boss-defeat.ts

import {
  BOSS_CAPSTONE_DEF_ID,
  BOSS_DEFEAT_FLAG_PREFIX,
  BOSS_IDS,
  bossDefeatFlag,
  bossesDefeatedByVictory,
  hasDefeatedBoss,
  markBossDefeated,
  markBossesDefeatedFromVictory,
  type BossId,
} from '../src/engine/bossDefeat';
import {
  absorbedMemberIds,
  allBossCodexEntries,
  getBossCodexEntry,
  unlockedBossCodexEntries,
} from '../src/engine/bossCodex';
import { makeHarness, type PtAssert } from './lib/pt';

const pt = makeHarness('boss 被击败单一真相 + 图鉴整体条目（CHANGELOG #340）');
const { L } = pt;
const assert: PtAssert = pt.assert;

/** 最小 profile 形状（同 markEnemiesSlain 的口径：门不必造整只 profile）。 */
function prof(...flags: string[]) {
  return { flags: new Set(flags) };
}

// ============================================================
// A. flag 命名与写读单点
// ============================================================
L('A 命名 / 写读单点');

assert(
  BOSS_IDS.length === 4 && new Set(BOSS_IDS).size === 4,
  `A1: BOSS_IDS 四只且不重（实际 ${BOSS_IDS.join(',')}）`,
);
for (const b of BOSS_IDS) {
  assert(
    bossDefeatFlag(b) === `${BOSS_DEFEAT_FLAG_PREFIX}${b}`,
    `A2 ${b}: flag 形状＝前缀 + BossId`,
  );
  assert(
    !bossDefeatFlag(b).startsWith('story.'),
    `A3 ${b}: ⚠ 不进 story.* 命名空间（quirk #258·check-mainline-reachable 的整套契约在 #300 空主线下必红）`,
  );
  assert(
    !bossDefeatFlag(b).startsWith('enemy_slain:'),
    `A4 ${b}: ⚠ 不是 enemy_slain: 的别名`,
  );
}

// 写者唯一：markBossDefeated 落的就是 bossDefeatFlag 那个串（别处手拼即漂）
{
  const p = markBossDefeated(prof(), 'veil');
  assert(p.flags.has(bossDefeatFlag('veil')), 'A5: markBossDefeated 落的串＝bossDefeatFlag');
  assert(hasDefeatedBoss(p.flags, 'veil'), 'A6: hasDefeatedBoss 读得到同一个串（写读成对）');
  assert(!hasDefeatedBoss(p.flags, 'warren'), 'A7 非空对照：没打的那只仍为 false');
}

// 幂等：无新增 ⇒ 返回**同一个对象**（逐字节不变·同 markEnemiesSlain 口径）
{
  const p1 = markBossDefeated(prof(), 'warren');
  const p2 = markBossDefeated(p1, 'warren');
  assert(p1 === p2, 'A8: 幂等——重复标记返回同一个 profile 引用（不是新建一份）');
  const p3 = markBossDefeated(p1, 'veil');
  assert(p3 !== p1 && hasDefeatedBoss(p3.flags, 'warren'), 'A9: 追加另一只不丢已有的');
}

// ============================================================
// B. 四条证据：三条战斗路径 + 明黄那条**没有可杀的东西**
// ============================================================
L('B 四条胜利路径的识别');

assert(
  BOSS_CAPSTONE_DEF_ID.acephalum === null,
  'B1 ★ 明黄胥吏没有 capstone——它的胜利条件是抑菌装置钉满全图，一只菌团都不必死；' +
    '给这里填任何 defId（最像的是 role=boss 的 enemy.acephalum_legion_l）＝把「被击败」退化成 enemy_slain: 的别名',
);
for (const b of ['warren', 'scarlet_tyrant', 'veil'] as BossId[]) {
  assert(typeof BOSS_CAPSTONE_DEF_ID[b] === 'string', `B2 非空对照 ${b}: 另外三条确有 capstone`);
}

{
  const dead = (defId: string) => ({ defId, hp: 0 });
  const alive = (defId: string) => ({ defId, hp: 7 });

  assert(
    bossesDefeatedByVictory([dead('enemy.warren_queen'), dead('enemy.warren_spawn')]).join() ===
      'warren',
    'B3 玄青：巢母死 ⇒ 记（maybeSwarmCollapse 已把残余巢群清空·背水一战收尾）',
  );
  assert(
    bossesDefeatedByVictory([dead('enemy.scarlet_tyrant')]).join() === 'scarlet_tyrant',
    'B4 猩红：暴君本体死 ⇒ 记',
  );
  assert(
    bossesDefeatedByVictory([dead('enemy.veil_helm'), dead('enemy.veil_bract')]).join() === 'veil',
    'B5 苍白：帘首死 ⇒ 记（胜利要求全场归零 ⇒「帘首死 + 芽区清空」与此等价·SPEC §4.1/§7）',
  );
  assert(
    bossesDefeatedByVictory([dead('enemy.acephalum_legion_l'), dead('enemy.acephalum_legion_m')])
      .length === 0,
    'B6 ★ 明黄：超大菌团死掉也**不**记——它不是中枢（证据在 acephalumEndingTrigger）',
  );

  // #244 同口径：没死 / 自行离场的 capstone 不算
  assert(
    bossesDefeatedByVictory([alive('enemy.warren_queen'), dead('enemy.warren_spawn')]).length === 0,
    'B7: capstone 还活着 ⇒ 不记',
  );
  assert(
    bossesDefeatedByVictory([]).length === 0,
    'B8: 空场 ⇒ 不记（调用点已按 #244 摘掉自行离场者·逃跑不算击杀）',
  );

  // 不假设一场只收一只
  const two = bossesDefeatedByVictory([dead('enemy.veil_helm'), dead('enemy.scarlet_tyrant')]);
  assert(two.length === 2, 'B9: 同场收掉两只 ⇒ 两条都记（不做「一场一只」的隐含假设）');

  // 组合入口（finalizeVictory 的那一行）
  const p = markBossesDefeatedFromVictory(prof(), [dead('enemy.veil_helm')]);
  assert(hasDefeatedBoss(p.flags, 'veil'), 'B10: markBossesDefeatedFromVictory 串起识别 + 写入');
}

// ============================================================
// C. 图鉴整体条目层（两级揭示）
// ============================================================
L('C 图鉴整体条目');

{
  const entries = allBossCodexEntries();
  assert(entries.length > 0, 'C1: boss_codex.json 至少一条（结构层已落地）');
  for (const e of entries) {
    assert(
      (BOSS_IDS as readonly string[]).includes(e.id),
      `C2 ${e.id}: 条目 id ⊆ BOSS_IDS（静态门 check-boss-codex 同守·此处防运行期漂）`,
    );
    assert(e.memberIds.length > 0, `C3 ${e.id}: 至少收一个成员`);
    assert(
      e.overview.trim() !== '' && e.defeatedNote.trim() !== '',
      `C4 ${e.id}: 两栏文案都不空（作者现场拍·不许 TODO 占位上线）`,
    );
  }
  const first = entries[0];
  assert(getBossCodexEntry(first.id)?.name === first.name, 'C5: getBossCodexEntry 按 id 取得到');
}

// ★ 两级揭示：没打赢时**连存在都不提示**
{
  const none = new Set<string>();
  assert(unlockedBossCodexEntries(none).length === 0, 'C6 ★ 未击败 ⇒ 一条整体条目都不返回');
  assert(absorbedMemberIds(none).size === 0, 'C7 ★ 未击败 ⇒ 不收编任何成员（成员照常各自平铺）');

  const won = new Set([bossDefeatFlag('warren')]);
  const unlocked = unlockedBossCodexEntries(won);
  assert(unlocked.length === 1 && unlocked[0].id === 'warren', 'C8: 击败哪只出哪只');
  const absorbed = absorbedMemberIds(won);
  assert(
    absorbed.has('enemy.warren_queen') && absorbed.size === unlocked[0].memberIds.length,
    'C9: 收编集＝该条目的成员集（解锁后成员收进整体条目底下）',
  );
  assert(
    !absorbed.has('enemy.veil_helm'),
    'C10 非空对照：没打赢的那只，成员一个都不收编（仍平铺）',
  );
}

pt.done();
