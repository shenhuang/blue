// 垂帘 boss 场态层不变量门（the Pallid Veil·SPEC docs/spec/深海回响_垂帘boss_SPEC.md §3/§4/§5/§8.1·车道①）
//
// **为什么是门而不是散文**：这只 boss 的整套玩法压在几条**可证伪**的性质上，它们全都会被一次
// 「顺手加个参数」「顺手 ?? 0」静默弄坏，而 typecheck 一条都拦不住：
//   ① **第一律：复活等待＝ `f(hops)` 的纯函数，永不接受第二个输入**（SPEC §3）。规则对玩家**不明牌**
//      （§10），它同时是玩家唯一的测距仪——任何看不见的位移都会让他学到错的东西。SPEC §14.1① 那个
//      「每破一芽区 ⇒ 全图基准 +1 档」的版本**已被作者否掉**：本门把「只收一个参数」焊成会红的检查
//      （arity + 多传参数也改不了读数 + 同 hops 恒等），想让它长回来的人当场撞墙。
//   ② **时距表的形状**：严格递增（越近越快＝测距仪）、表长 3（SPEC §14.1③ 砍掉了「3 跳＝8 回合」）。
//      具体的 2/3/5 是占位（[[defer-number-tuning]]），但形状不是数值。
//   ③ **形态链 + 收费只有前两次**（SPEC §5/§3.1·v1 2026-07-26 重写）：完整体 → 芽体 → **幼体（无限·免费）**。
//      它让战斗**自己收敛**——阶梯断了终局就永远打不完（或者反过来，芽体这一代消失、难度曲线的自然下坡没了）；
//      而「幼体尾无限 + 只有前两次收费」是**总代价有上界**（`C ＝ 固定值 × 2 × 位置数`）的唯一来源。
//      阶梯长度与收费次数一律从 `VEIL_CHARGED_REVIVALS` 读，**门里不再抄一遍那个 2**（否则改常量门不会红）。
//      ⚠ v1 之前这里是「两次复活封顶」（芽体死后不再复活）——**别把 null 那一档改回来**。
//   ⑥ **§14.2.1 那条关系**：`C ≈ 0.5H`（C2 段）。它不是手感，是「杀器官」与「打中枢」两条通路
//      是否都成立的判据；帘首 HP / 固定代价 / 帘首那格编队人数动其一，本门就该红。
//   ⑦ **§8.3 编队组合表**（C3 段）：每条组合至少一只捕食体、外圈不放泳钟体、按图盖章确定性。
//   ④ **不可达＝`Infinity` 而不是 `undefined`/`NaN`**（SPEC §8.1 点名的坑：`hopField` **不给不可达节点
//      发键**）。漏了 `?? Infinity` 的症状是「外圈的功能体开始复活」——不崩、不报错、regress 照绿，
//      只有玩家会学到错的规则。故单列一条专门断言。
//   ⑤ **帘首取法确定性**（SPEC §8.1「帘首唯一」）：有 `v.helm` 认它、没有则确定性兜底，同图多次调用恒等。
//
// 每条不变量尽量配**非空对照**（negative control）：先证明「该有读数的地方真的有」，再断言
// 「该没有的地方没有」——否则一个恒返回 null 的 `reviveDelayForHops` 也能把整个门骗绿。
//
// 跑法： npx tsx scripts/playthrough-veil-field.ts

import type { DiveMap } from '../src/types';
import { hopField } from '../src/engine/graph';
import {
  VEIL_BUD_ATTACK_KEEP,
  VEIL_BUD_HP_MULT,
  VEIL_JUVENILE_ATTACK_KEEP,
  VEIL_JUVENILE_HP_MULT,
  VEIL_CHARGED_REVIVALS,
  VEIL_REVIVE_HELM_COST,
  VEIL_PHASE_TWO_HP_RATIO,
  VEIL_ENTRANCE_NODE_ID,
  VEIL_FORMATIONS,
  VEIL_FORMATION_SET,
  VEIL_HELM_NODE_ID,
  VEIL_UNIT_IDS,
  VEIL_MIN_HELM_HOPS_FROM_ENTRANCE,
  VEIL_REVIVE_DELAY_BY_HOPS,
  buildVeilEncounter,
  reviveDelayForHops,
  veilFormHpMax,
  veilFormationIndexFor,
  veilHelmNodeId,
  veilHopsToHelm,
  veilNodeCleared,
  veilRevivedForm,
  veilReviveCostsHelm,
  veilReviveDelayAtNode,
  withVeilNodeCleared,
  type VeilForm,
} from '../src/engine/veil';
// 直接读数据文件（不经 `combat.ts` 的注册表）——本门是**纯函数层**的门，不该为了查一个 hp 就把
// 整条战斗管线拖进来。JSON 直读的代价是「字段名写错不会红」，但下面只取 `id`/`hp` 两个最稳的字段。
import veilData from '../src/data/enemies/veil.json';
import { makeHarness, type PtAssert } from './lib/pt';

const pt = makeHarness('垂帘 boss 场态层（垂帘boss SPEC §3/§4/§5/§8.1）');
const { L } = pt;
const assert: PtAssert = pt.assert;

// ============================================================
// 夹具（手搭小图·**刻意不碰 mapgen**——`mapShape:'veil'` 属车道③·本门只测场态本身）
// ============================================================

/** 手搭小图 → DiveMap（只填本门用得到的字段·edges 只写一次，方向不重要：hopField 按无向算）。 */
function tinyMap(ids: string[], edges: Array<[string, string]>, startNodeId?: string): DiveMap {
  const out: Record<string, string[]> = {};
  for (const id of ids) out[id] = [];
  for (const [a, b] of edges) out[a].push(b);
  return {
    zoneId: 'zone.veil_field_fixture',
    generatedAt: 0,
    startNodeId: startNodeId ?? ids[0],
    orientation: 'horizontal',
    nodes: Object.fromEntries(
      ids.map((id) => [
        id,
        { id, layer: 0, depth: 100, zoneTag: 'midwater', kind: 'rest', connectsTo: out[id], preview: '' },
      ]),
    ),
  } as unknown as DiveMap;
}

/**
 * 主夹具（形状照 SPEC §8.1：双向连通 + 帘首离入口恰好 3 跳 + 一个外圈节点 + 一个不可达孤岛）：
 *
 *   far — v.entrance — r1 — r2 — v.helm — side          island（无边·永远够不着）
 *
 * 到帘首的跳数：helm 0 / r2 1 / side 1 / r1 2 / v.entrance 3 / far 4 / island ∞。
 * ⇒ 内三环（0/1/2）有复活读数、外圈（≥3）没有——这正是「外圈是普通遭遇区、内三环才是 boss」（SPEC §3）。
 */
const MAIN_IDS = [VEIL_ENTRANCE_NODE_ID, 'far', 'r1', 'r2', VEIL_HELM_NODE_ID, 'side', 'island'];
const mainMap = tinyMap(
  MAIN_IDS,
  [
    [VEIL_ENTRANCE_NODE_ID, 'far'],
    [VEIL_ENTRANCE_NODE_ID, 'r1'],
    ['r1', 'r2'],
    ['r2', VEIL_HELM_NODE_ID],
    [VEIL_HELM_NODE_ID, 'side'],
  ],
  VEIL_ENTRANCE_NODE_ID,
);

/** 期望跳数（门自备一份·**不复用被测实现**——两套对拍才有意义）。`null` ＝不可达。 */
const EXPECTED_HOPS: Record<string, number | null> = {
  [VEIL_HELM_NODE_ID]: 0,
  r2: 1,
  side: 1,
  r1: 2,
  [VEIL_ENTRANCE_NODE_ID]: 3,
  far: 4,
  island: null,
};

// ============================================================
// A. 时距表的形状（SPEC §3·数值占位·形状不是数值）
// ============================================================
L('========== A. 复活时距表：三档读数 · 严格递增 · 表长即内环半径 ==========');
{
  // 2/3/5 是**占位**（[[defer-number-tuning]]·SPEC §14.2）：作者统一调数时连同本行一起改，
  // 门在这里红一次是**特性**——它逼着调参的人看一眼下面那三条形状断言还成不成立。
  assert(
    JSON.stringify(VEIL_REVIVE_DELAY_BY_HOPS) === JSON.stringify([2, 3, 5]),
    `时距表应＝[2,3,5]（SPEC §3 三档·实测 ${JSON.stringify(VEIL_REVIVE_DELAY_BY_HOPS)}）——` +
      '这三个数是占位，作者调参时改 veil.ts 常量区 + 本行；形状断言（严格递增 / 表长 3）不许跟着松。',
  );
  assert(
    VEIL_REVIVE_DELAY_BY_HOPS.length === 3,
    `时距表应恰好三档（SPEC §14.1③ 砍掉了「3 跳＝8 回合」那一档·实测 ${VEIL_REVIVE_DELAY_BY_HOPS.length}）`,
  );
  for (let i = 1; i < VEIL_REVIVE_DELAY_BY_HOPS.length; i++) {
    assert(
      VEIL_REVIVE_DELAY_BY_HOPS[i] > VEIL_REVIVE_DELAY_BY_HOPS[i - 1],
      `时距必须严格递增（越靠近中枢长得越快＝玩家唯一的测距仪·SPEC §0/§10）：` +
        `${i - 1} 跳 ${VEIL_REVIVE_DELAY_BY_HOPS[i - 1]} → ${i} 跳 ${VEIL_REVIVE_DELAY_BY_HOPS[i]}`,
    );
    assert(Number.isInteger(VEIL_REVIVE_DELAY_BY_HOPS[i]), '时距必须是整数回合数（战斗回合没有半回合）');
  }
  assert(VEIL_REVIVE_DELAY_BY_HOPS[0] >= 1, '最内环的等待也得 ≥1 回合（0 ＝当场原地复活·收割窗口消失）');

  // 逐档读数：函数与表必须逐项一致（**唯一真相是表**·别让函数里长出第二套 switch）
  for (let h = 0; h < VEIL_REVIVE_DELAY_BY_HOPS.length; h++) {
    assert(
      reviveDelayForHops(h) === VEIL_REVIVE_DELAY_BY_HOPS[h],
      `reviveDelayForHops(${h}) 应＝表里的 ${VEIL_REVIVE_DELAY_BY_HOPS[h]}（实测 ${reviveDelayForHops(h)}）`,
    );
  }
  // 越界＝不复活（非空对照：上一档必须有读数，否则「≥3 → null」是废话）
  assert(
    reviveDelayForHops(VEIL_MIN_HELM_HOPS_FROM_ENTRANCE - 1) !== null,
    '内环最外一档必须仍会复活（非空对照）',
  );
  for (let h = VEIL_REVIVE_DELAY_BY_HOPS.length; h <= VEIL_REVIVE_DELAY_BY_HOPS.length + 5; h++) {
    assert(reviveDelayForHops(h) === null, `${h} 跳应不复活（SPEC §3「≥3 不复活」·实测 ${reviveDelayForHops(h)}）`);
  }
  // 内环半径＝表长（不是第二个旋钮·车道③ mapgen「帘首离入口 ≥3 跳」读的就是它）
  assert(
    VEIL_MIN_HELM_HOPS_FROM_ENTRANCE === VEIL_REVIVE_DELAY_BY_HOPS.length,
    '「帘首到入口的最小跳数」必须派生自时距表长度（同一句话的两半·别让它变成独立旋钮）',
  );
  assert(
    reviveDelayForHops(VEIL_MIN_HELM_HOPS_FROM_ENTRANCE) === null,
    '恰好在 VEIL_MIN_HELM_HOPS_FROM_ENTRANCE 处必须已经不复活（＝玩家的安全集结区从这里开始·SPEC §3/§8.1）',
  );
  L(
    `  ✓ 三档读数 ${VEIL_REVIVE_DELAY_BY_HOPS.join('/')} 回合 · 严格递增 · 表长 ${VEIL_REVIVE_DELAY_BY_HOPS.length}` +
      ` ⇒ 内环半径 ${VEIL_MIN_HELM_HOPS_FROM_ENTRANCE}（≥ 该跳数不复活·非空对照已验）`,
  );
}

// ============================================================
// B. **第一律的机械化**（SPEC §3·§14.1① 那个被否掉的版本的守墙）
// ============================================================
L('\n========== B. 第一律：reviveDelayForHops 只收一个参数 · 恒等 · 脏输入一律 null ==========');
{
  // ① arity ＝ 1：想读「已破几个芽区 / 装备 / 进度 / 难度 / 玩家血量」的人必须先把这条门弄红。
  assert(
    reviveDelayForHops.length === 1,
    `reviveDelayForHops 必须是 arity-1 的纯函数（实测 ${reviveDelayForHops.length} 个形参）——` +
      'SPEC §3 第一律：复活等待只由跳数决定。§14.1① 的「每破一芽区 ⇒ 全图基准 +1 档」已被作者否掉：' +
      '规则对玩家不明牌，而它同时是玩家唯一的测距仪，任何看不见的位移都会让他学到错的东西。',
  );
  assert(veilRevivedForm.length === 1, 'veilRevivedForm 同样只该收「已复活次数」一个输入（SPEC §5 的阶梯）');

  // ② 多传参数也改不了读数（arity 检查的补刀：`...rest` 或默认值参数骗得过 fn.length，骗不过这条）
  const sneaky = reviveDelayForHops as unknown as (hops: number, ...rest: unknown[]) => number | null;
  for (let h = 0; h <= 4; h++) {
    assert(
      sneaky(h, 3, { budZonesBroken: 3, gear: 'best', difficulty: 'hard', hp: 1 }, 999) === reviveDelayForHops(h),
      `reviveDelayForHops(${h}, …) 多传的东西一律不许影响读数（第一律·SPEC §3）`,
    );
  }

  // ③ 同 hops 反复调用恒等（零 RNG·零隐藏状态：没有「第二次就变慢」这种东西）
  for (let h = 0; h <= 5; h++) {
    const first = reviveDelayForHops(h);
    for (let i = 0; i < 32; i++) {
      assert(reviveDelayForHops(h) === first, `reviveDelayForHops(${h}) 必须恒等（第 ${i + 2} 次读数漂了）`);
    }
  }

  // ④ 脏输入：一律 null（＝不复活）。失败方向必须是**变弱**，绝不猜档。
  const DIRTY: Array<[unknown, string]> = [
    [Infinity, '不可达（veilHopsToHelm 对够不着的节点就返回它）'],
    [-Infinity, '负无穷'],
    [Number.NaN, 'NaN'],
    [-1, '负跳数'],
    [-0.5, '负小数'],
    [0.5, '小数（跳数只可能是整数·静默 floor 只会把 bug 埋进手感里）'],
    [1.5, '小数'],
    [2.999, '小数（**不许**向下取整成 2 跳的读数）'],
  ];
  for (const [v, why] of DIRTY) {
    assert(
      reviveDelayForHops(v as number) === null,
      `reviveDelayForHops(${String(v)}) 应＝null（${why}）——实测 ${reviveDelayForHops(v as number)}`,
    );
  }
  assert(reviveDelayForHops(-0) === VEIL_REVIVE_DELAY_BY_HOPS[0], '-0 就是 0 跳（帘首那一格）·不该被判成脏输入');
  L('  ✓ arity-1 · 多传参数不改读数 · 同 hops 恒等（32 次）· Infinity/NaN/负数/小数一律 null（失败方向＝变弱）');
}

// ============================================================
// C. 形态链 + **收费只有前两次**（SPEC §5/§3.1·v1 2026-07-26 把「封顶」换成了「免费的幼体尾」）
// ============================================================
L('\n========== C. 形态链：完整体 → 芽体 → 幼体（无限·免费）· 收费只有前 VEIL_CHARGED_REVIVALS 次 ==========');
{
  assert(
    Number.isInteger(VEIL_CHARGED_REVIVALS) && VEIL_CHARGED_REVIVALS >= 2,
    `VEIL_CHARGED_REVIVALS 应是 ≥2 的整数（SPEC §5 的阶梯至少要有「完整体 → 芽体」两代·实测 ${VEIL_CHARGED_REVIVALS}）`,
  );
  // 阶梯形状**派生自常量**：门里绝不再抄一遍那个 2，否则改常量门不会红。
  const forms: Array<VeilForm | null> = [];
  for (let g = 0; g <= VEIL_CHARGED_REVIVALS + 4; g++) {
    const expected: VeilForm = g === 0 ? 'full' : g < VEIL_CHARGED_REVIVALS ? 'bud' : 'juvenile';
    assert(
      veilRevivedForm(g) === expected,
      `已复活 ${g} 次之后应长出 ${expected}，实测 ${veilRevivedForm(g)}（SPEC §5）`,
    );
    forms.push(veilRevivedForm(g));
  }
  assert(forms[0] === 'full', '第 1 次复活必须是完整功能体（满 HP·同 def·SPEC §5）');
  assert(forms.includes('bud'), '阶梯里必须真的出现过芽体（非空对照：否则第二代这一档是废话）');
  // **幼体尾＝无限**：这是 v1 最容易被「顺手改回封顶」的一条。SPEC §5 写死了两条理由——
  // ① 位置永远不空 ⇒「清空这一格」到最后一秒仍要求**同时**收割（§4.1 step 1）⇒ §7 的动词活到终局；
  // ② 它与「只有前两次收费」一起，构成「反复杀器官的总收益有上界」（`C ＝ 固定值 × 2 × 位置数`）。
  assert(
    !forms.includes(null),
    `形态链**不许**再出现 null（v1 删掉了「芽体死后不再复活」的封顶·SPEC §5）——实测 ${forms.map((f) => f ?? 'null').join(' → ')}`,
  );
  for (let g = VEIL_CHARGED_REVIVALS; g <= VEIL_CHARGED_REVIVALS + 50; g++) {
    assert(veilRevivedForm(g) === 'juvenile', `第 ${g} 代仍必须是幼体（幼体尾无限·SPEC §5）`);
  }
  for (const bad of [-1, -0.5, 1.5, Number.NaN, Infinity]) {
    assert(veilRevivedForm(bad) === null, `veilRevivedForm(${String(bad)}) 应＝null（脏输入的失败方向＝变弱）`);
  }

  // —— 收费阶梯（SPEC §3.1「免费的尾巴」＝总代价有上界的唯一来源）——
  for (let g = 0; g <= VEIL_CHARGED_REVIVALS + 20; g++) {
    assert(
      veilReviveCostsHelm(g) === g < VEIL_CHARGED_REVIVALS,
      `第 ${g} 次死亡${g < VEIL_CHARGED_REVIVALS ? '应该' : '不该'}向帘首收费（SPEC §3.1·幼体尾免费）`,
    );
  }
  assert(
    !veilReviveCostsHelm(VEIL_CHARGED_REVIVALS),
    '第 VEIL_CHARGED_REVIVALS 次起必须免费——没有这条上界，反复杀器官可以无限放血（SPEC §5）',
  );
  for (const bad of [-1, 1.5, Number.NaN]) {
    assert(!veilReviveCostsHelm(bad), `veilReviveCostsHelm(${String(bad)}) 脏输入应＝不收费（失败方向＝变弱）`);
  }

  // 退化幅度：占位数值，但「一代比一代弱、且都还存在」是形状
  assert(
    VEIL_BUD_HP_MULT > 0 && VEIL_BUD_HP_MULT < 1 && VEIL_JUVENILE_HP_MULT > 0 && VEIL_JUVENILE_HP_MULT < VEIL_BUD_HP_MULT,
    `HP 乘数必须 0 < 幼体(${VEIL_JUVENILE_HP_MULT}) < 芽体(${VEIL_BUD_HP_MULT}) < 1——「逐代退化」是形状不是数值（SPEC §5）`,
  );
  for (const [keep, who] of [
    [VEIL_BUD_ATTACK_KEEP, '芽体'],
    [VEIL_JUVENILE_ATTACK_KEEP, '幼体'],
  ] as const) {
    assert(
      Number.isInteger(keep) && keep >= 1,
      `${who}应至少保留 1 条攻击（实测 ${keep}）——它不是无害的靶子，那会把终局变成免费的清扫时间`,
    );
  }
  assert(
    veilFormHpMax(100, 'full') === 100 && veilFormHpMax(100, 'juvenile') < veilFormHpMax(100, 'bud'),
    '完整体不缩水；幼体必须比芽体更薄（逐代退化）',
  );
  for (const bad of [0, -5, Number.NaN, Infinity]) {
    assert(veilFormHpMax(bad, 'bud') === 1, `veilFormHpMax(${String(bad)}) 应兜底成 1（0 HP 的敌人在战斗层是未定义行为）`);
  }
  for (const f of ['bud', 'juvenile'] as const) {
    assert(veilFormHpMax(1, f) === 1, `完整体只有 1 HP 时${f}仍得有 1 HP（下限兜底）`);
  }
  L(
    `  ✓ 阶梯 ${forms.slice(0, VEIL_CHARGED_REVIVALS + 2).join(' → ')} → …（幼体无限·门里不抄字面量）` +
      ` · HP×{芽体 ${VEIL_BUD_HP_MULT} / 幼体 ${VEIL_JUVENILE_HP_MULT}}（下限 1）· 收费仅前 ${VEIL_CHARGED_REVIVALS} 次`,
  );
}

// ============================================================
// C2. §14.2.1 那条**关系**（不是数字）：`C ＝ 固定代价 × 收费次数 × 帘首那格位置数 ≈ 0.5 × 帘首满血`
// ============================================================
L('\n========== C2. C ≈ 0.5H：杀器官与打中枢两条通路都不是坏选择（SPEC §14.2.1） ==========');
{
  const helmDef = (veilData.enemies as Array<{ id: string; hp: number }>).find((e) => e.id === VEIL_UNIT_IDS.helm);
  assert(helmDef != null, `veil.json 里必须有 ${VEIL_UNIT_IDS.helm}（帘首＝唯一 capstone）`);
  const H = helmDef!.hp;

  // 帘首那一格恒 3 位置（作者 2026-07-26 拍）——**这条不是美术偏好，是 C 这条判据能不能守住的前提**：
  // 位置数若在 3–4 之间随机跳，C 就跟着在 150–200 浮动，两条通路是否都成立变成掷骰的结果。
  const helmSizes = [...new Set(VEIL_FORMATION_SET.helm.map((i) => VEIL_FORMATIONS[i].length))];
  assert(
    helmSizes.length === 1,
    `VEIL_FORMATION_SET.helm 里的组合必须**位置数一致**（实测 ${helmSizes.join('/')}）——否则 C 随编队浮动、§14.2.1 的判据守不住`,
  );
  const C = VEIL_REVIVE_HELM_COST * VEIL_CHARGED_REVIVALS * helmSizes[0];
  // 判据留 ±20% 的带宽：作者拍的是「≈0.5H·让两个方向都不是坏选择」，不是一个精确数。
  // C ≥ 0.5H ⇒ 纯靠杀器官就能翻进阶段二、中枢变成走过场；C ≪ 0.5H ⇒ 杀器官形同白干。
  assert(
    C >= 0.4 * H && C <= 0.6 * H,
    `C ＝ ${VEIL_REVIVE_HELM_COST} × ${VEIL_CHARGED_REVIVALS} × ${helmSizes[0]} ＝ ${C}，应落在 0.5×H＝${0.5 * H} 附近（±20%）——` +
      'SPEC §14.2.1：动帘首 HP、动固定代价、或改帘首那一格的编队人数，三者任一都要回头对一次这个式子。',
  );
  assert(
    VEIL_PHASE_TWO_HP_RATIO > 0 && VEIL_PHASE_TWO_HP_RATIO < 1,
    `闩锁血线应落在 (0,1)（实测 ${VEIL_PHASE_TWO_HP_RATIO}）`,
  );
  // 代价单独**永远杀不死帘首**：闩锁在 50% 就停止收费 ⇒ 「反复杀器官」最多把它推进阶段二。
  assert(
    C < H,
    `复活代价的上界 C=${C} 必须小于帘首满血 H=${H}——否则纯放血就能打完，中枢那条通路整个作废`,
  );
  L(`  ✓ H=${H} · 固定代价=${VEIL_REVIVE_HELM_COST} · 收费 ${VEIL_CHARGED_REVIVALS} 次 · 帘首格 ${helmSizes[0]} 位置 ⇒ C=${C}（0.5H=${0.5 * H}）`);
}

// ============================================================
// C3. §8.3 编队组合表：每条至少一只捕食体 · 外圈无泳钟体 · 按图盖章确定性
// ============================================================
L('\n========== C3. 编队组合表（SPEC §8.3） ==========');
{
  const allSets = [...VEIL_FORMATION_SET.helm, ...VEIL_FORMATION_SET.inner, ...VEIL_FORMATION_SET.outer];
  // **三组下标的并集必须恰好覆盖整张表**：抓的是「表里长出了一条任何环都抽不到的死条目」——
  // 那种条目读起来像设计的一部分，实际永远不会出现在游戏里（下一个人会照它调参、调了个空气）。
  assert(
    new Set(allSets).size === VEIL_FORMATIONS.length,
    `三组下标的并集应恰好覆盖 VEIL_FORMATIONS 全部 ${VEIL_FORMATIONS.length} 条（实测 ${new Set(allSets).size} 条被引用）——` +
      '差额＝抽不到的死条目',
  );
  for (const i of allSets) {
    assert(VEIL_FORMATIONS[i] != null, `VEIL_FORMATION_SET 引用了不存在的组合下标 ${i}`);
  }
  // 帘首那一格 hops 0 **本来就是内环**（`reviveDelayForHops(0)` 有值）⇒ helm 必须是 inner 的子集。
  // 两套集合一分家，§8.3 那张表就有了第二个真相源：「内环能抽哪几条」会有两个互相矛盾的答案。
  for (const i of VEIL_FORMATION_SET.helm) {
    assert(
      (VEIL_FORMATION_SET.inner as readonly number[]).includes(i),
      `帘首那一格允许的组合 #${i + 1} 必须也在内环集里（helm ⊆ inner·hops 0 就是内环最里那一环）`,
    );
  }
  VEIL_FORMATIONS.forEach((f, i) => {
    // **硬约束**（SPEC §8.3 末）：没有捕食体的一格就是一堆互相照顾的沙袋，没人打你——
    // 护卫体只保护捕食体与泳钟体、泳钟体只喂伤得最重的。同 §6.1③ 删芽区是同一条理由。
    assert(
      f.includes(VEIL_UNIT_IDS.predator),
      `组合 #${i + 1} 里没有捕食体（${f.join(' + ')}）——SPEC §8.3 的硬约束：没人打你的一格不是谜题，是长仗`,
    );
    assert(f.length >= 2, `组合 #${i + 1} 至少要有 2 个位置——「一个窗口内同时收割」需要同时存在多个目标`);
  });
  for (const i of VEIL_FORMATION_SET.outer) {
    // 作者拍（SPEC §14.1⑬）：外圈本来就不复活，放一个回血单位只会把「安全集结区」拖成没有谜题的长仗。
    assert(
      !VEIL_FORMATIONS[i].includes(VEIL_UNIT_IDS.swimmer),
      `外圈组合 #${i + 1} 不许放泳钟体（SPEC §8.3/§14.1⑬）`,
    );
  }

  // 盖章的确定性与「换个种子换套编队」：同节点恒等；坐标不同 ⇒ 至少能取到多于一种组合（非空对照）。
  const node = (id: string, depth: number, x: number) => ({ id, depth, x });
  for (const hops of [0, 1, 2, 3, 5]) {
    const n = node('v.r1.0', 100, 3);
    const first = veilFormationIndexFor(n, hops);
    for (let k = 0; k < 16; k++) {
      assert(veilFormationIndexFor(n, hops) === first, `同节点同跳数的编队盖章必须恒等（quirk #98/#100 同地同图）`);
    }
    const legal = hops === 0 ? VEIL_FORMATION_SET.helm : reviveDelayForHops(hops) != null ? VEIL_FORMATION_SET.inner : VEIL_FORMATION_SET.outer;
    assert(
      (legal as readonly number[]).includes(first),
      `hops=${hops} 抽到的组合 #${first + 1} 不在该环允许集里`,
    );
  }
  const seen = new Set<number>();
  for (let d = 95; d <= 115; d++) for (let x = 0; x < 12; x++) seen.add(veilFormationIndexFor(node('v.r1.0', d, x), 1));
  assert(seen.size >= 2, `换坐标必须真的换得出不同编队（实测只有 ${seen.size} 种）——否则「按图盖章」形同固定编队`);

  // 帘首那一格＝帘首 + 编队；其余格＝纯编队。
  const helmEnc = buildVeilEncounter(node(VEIL_HELM_NODE_ID, 107, 5), 0)!;
  assert(
    helmEnc.party.members[0].defId === VEIL_UNIT_IDS.helm,
    '帘首必须排在终局那一格成员表最前（UI 与 §6 崩解都按 defId 找它，但排序影响玩家读图）',
  );
  assert(
    helmEnc.party.members.filter((m) => m.defId === VEIL_UNIT_IDS.helm).length === 1,
    '帘首全场唯一（SPEC §8.1 不变量 1）',
  );
  for (const hops of [1, 2, 3, 4]) {
    const enc = buildVeilEncounter(node(`v.r${hops}.0`, 100 + hops, hops), hops)!;
    assert(
      !enc.party.members.some((m) => m.defId === VEIL_UNIT_IDS.helm),
      `hops=${hops} 那一格不许出现帘首（它只住在图心）`,
    );
  }
  L(`  ✓ ${VEIL_FORMATIONS.length} 条组合各含捕食体 · 外圈无泳钟体 · 盖章恒等且随坐标变（${seen.size} 种）· 帘首只在 hops 0`);
}

// ============================================================
// D. 跳数场：正确性 + **不可达＝Infinity**（SPEC §8.1 点名的坑）
// ============================================================
L('\n========== D. veilHopsToHelm：手搭图逐格对拍 · 不可达必须是 Infinity ==========');
{
  const helm = veilHelmNodeId(mainMap);
  assert(helm === VEIL_HELM_NODE_ID, `图里有 ${VEIL_HELM_NODE_ID} 时必须认它（实测 ${helm}）`);

  for (const [id, want] of Object.entries(EXPECTED_HOPS)) {
    const got = veilHopsToHelm(mainMap, id);
    assert(
      got === (want === null ? Infinity : want),
      `${id} 到帘首应为 ${want === null ? '∞（不可达）' : want} 跳，实测 ${got}`,
    );
    // 显式传帘首 id 应与缺省一致（省一次搜索的那条路不许算出第二套读数）
    assert(veilHopsToHelm(mainMap, id, VEIL_HELM_NODE_ID) === got, `${id}：显式传帘首与缺省取法读数必须一致`);
  }

  // **专门一条**：不可达节点必须是 Infinity，不是 undefined / NaN / 0（SPEC §8.1
  // 「hopField 不给不可达节点发键」）。漏了 `?? Infinity` 的症状是外圈开始复活——不崩、不报错、regress 照绿。
  const raw = hopField(mainMap, [VEIL_HELM_NODE_ID]);
  assert(raw['island'] === undefined, '前置：hopField 确实不给不可达节点发键（这条坑还在，本门才有意义）');
  const iso = veilHopsToHelm(mainMap, 'island');
  assert(iso === Infinity, `不可达节点必须得到 Infinity（实测 ${String(iso)}）`);
  assert(typeof iso === 'number' && !Number.isNaN(iso), '不可达节点不得得到 undefined / NaN（`?? Infinity` 的全部理由）');
  assert(reviveDelayForHops(iso) === null, 'Infinity 喂进时距表应干净地落到「不复活」（两个函数的接缝）');
  // 图上没有的 id / 帘首不在图上 ⇒ 同样是 Infinity（不崩、不猜）
  assert(veilHopsToHelm(mainMap, 'no.such.node') === Infinity, '不存在的节点应得到 Infinity 而不是崩');
  assert(veilHopsToHelm(mainMap, 'r1', 'no.such.helm') === Infinity, '帘首不在图上时应处处 Infinity（失败方向＝变弱）');

  // 组合口径：veilReviveDelayAtNode ≡ reviveDelayForHops ∘ veilHopsToHelm（别让第三种写法长出来）
  let innerCount = 0;
  let outerCount = 0;
  for (const id of MAIN_IDS) {
    const composed = reviveDelayForHops(veilHopsToHelm(mainMap, id));
    assert(veilReviveDelayAtNode(mainMap, id) === composed, `${id}：veilReviveDelayAtNode 必须等于两步组合`);
    if (composed === null) outerCount++;
    else innerCount++;
  }
  assert(innerCount > 0 && outerCount > 0, '夹具必须同时含内环与外圈节点（否则下面的分区断言是空的）');
  // 第一律的图上表达：**同跳数 ⇒ 同读数**（r2 与 side 都是 1 跳·分处主干与支线）
  assert(
    veilReviveDelayAtNode(mainMap, 'r2') === veilReviveDelayAtNode(mainMap, 'side'),
    '同跳数的两格必须给出同一个等待（复活等待只是 hops 的函数·SPEC §3 第一律）',
  );
  // 外圈＝普通遭遇区：入口那一格（3 跳）起就不复活了（SPEC §3/§8.1 玩家的安全集结区）
  assert(
    veilReviveDelayAtNode(mainMap, VEIL_ENTRANCE_NODE_ID) === null,
    `入口（离帘首 ${EXPECTED_HOPS[VEIL_ENTRANCE_NODE_ID]} 跳）必须不复活——` +
      '这是玩家的安全集结区，也是「帘首到入口 ≥3 跳」那条 mapgen 不变量（车道③ 的 200-seed 门守）的意义',
  );
  L(
    `  ✓ 逐格跳数对拍（内环 ${innerCount} 格 / 外圈 ${outerCount} 格）· 同跳数同读数 · 不可达/不存在/无帘首一律 Infinity→null`,
  );
}

// ============================================================
// E. 帘首取法：稳定 id 优先 + 确定性兜底（SPEC §8.1「帘首唯一」）
// ============================================================
L('\n========== E. veilHelmNodeId：认 v.helm · 无 v.helm 时确定性兜底 ==========');
{
  // ① 有 v.helm ⇒ 认它（同图多次调用恒等）
  for (let i = 0; i < 5; i++) {
    assert(veilHelmNodeId(mainMap) === VEIL_HELM_NODE_ID, '同一张图多次调用必须恒等（帘首唯一·SPEC §8.1）');
  }

  // ② 没有 v.helm ⇒ 兜底取「最里面那格」（离入口最远·不可达者绝不入选）
  //    v.entrance — n1 — n2 — n3 — n4      （n2 另挂一条支线 b1）
  const noHelm = tinyMap(
    [VEIL_ENTRANCE_NODE_ID, 'n1', 'n2', 'n3', 'n4', 'b1'],
    [
      [VEIL_ENTRANCE_NODE_ID, 'n1'],
      ['n1', 'n2'],
      ['n2', 'n3'],
      ['n3', 'n4'],
      ['n2', 'b1'],
    ],
    VEIL_ENTRANCE_NODE_ID,
  );
  const fb = veilHelmNodeId(noHelm);
  assert(fb === 'n4', `无 v.helm 时应兜底到离入口最远的 n4（实测 ${fb}）`);
  for (let i = 0; i < 5; i++) assert(veilHelmNodeId(noHelm) === fb, '兜底取法必须确定性（同图多次调用恒等）');
  // 兜底结果可直接喂给 veilHopsToHelm（帘首自身 0 跳）
  assert(veilHopsToHelm(noHelm, fb) === 0, '兜底出来的帘首到自己应是 0 跳');
  assert(
    veilHopsToHelm(noHelm, VEIL_ENTRANCE_NODE_ID) === 4,
    '兜底帘首到入口的跳数应可算（本夹具 4 跳·顺带满足 §8.1 的 ≥3）',
  );

  // ③ 平局按 id 字典序（等距 + 等偏心率 ⇒ 取 id 最小者·确定性 tiebreak）
  const tie = tinyMap(
    [VEIL_ENTRANCE_NODE_ID, 'p', 'q'],
    [
      [VEIL_ENTRANCE_NODE_ID, 'p'],
      [VEIL_ENTRANCE_NODE_ID, 'q'],
    ],
    VEIL_ENTRANCE_NODE_ID,
  );
  assert(veilHelmNodeId(tie) === 'p', `平局应按 id 字典序取最小（实测 ${veilHelmNodeId(tie)}）`);

  // ④ 不可达节点绝不当帘首（帘首必须打得到）
  const withIsland = tinyMap([VEIL_ENTRANCE_NODE_ID, 'a', 'zz_island'], [[VEIL_ENTRANCE_NODE_ID, 'a']], VEIL_ENTRANCE_NODE_ID);
  assert(veilHelmNodeId(withIsland) === 'a', `孤岛节点不该被选成帘首（实测 ${veilHelmNodeId(withIsland)}）`);

  // ⑤ 没有 v.entrance ⇒ 退回 map.startNodeId 当入口（同 acephalum::entryNodeId 的房规）
  const noEntrance = tinyMap(['s', 'm', 'e'], [['s', 'm'], ['m', 'e']], 's');
  assert(veilHelmNodeId(noEntrance) === 'e', `无 v.entrance 时应以 startNodeId 为入口取最远格（实测 ${veilHelmNodeId(noEntrance)}）`);

  // ⑥ 空图不崩（返回稳定 id·后续跳数处处 Infinity ⇒ 处处不复活·失败方向仍是变弱）
  const empty = { zoneId: 'zone.empty', generatedAt: 0, startNodeId: 'x', nodes: {} } as unknown as DiveMap;
  assert(veilHelmNodeId(empty) === VEIL_HELM_NODE_ID, '空图应返回稳定 id 而不是崩');
  assert(veilHopsToHelm(empty, 'x') === Infinity, '空图上任何节点到帘首都应是 Infinity');

  L('  ✓ 认 v.helm · 无则取最里面那格（等距按 id 字典序）· 孤岛不入选 · 无 v.entrance 退 startNodeId · 空图不崩');
}

// ============================================================
// F. 清空集（SPEC §4「清空即永久」·只增棘轮·纯函数不改入参）
// ============================================================
L('\n========== F. 清空集：谓词 · 加法写 · 幂等 · 不改入参 ==========');
{
  const before: string[] = ['r2'];
  const snapshot = JSON.stringify(before);
  assert(veilNodeCleared(before, 'r2'), '已记进清空集的节点应判为已清空');
  assert(!veilNodeCleared(before, 'r1'), '没记进去的节点不该判为已清空（零隐式成员）');
  assert(!veilNodeCleared([], 'r2'), '空清空集里什么都不算清空');

  const after = withVeilNodeCleared(before, 'r1');
  assert(JSON.stringify(before) === snapshot, 'withVeilNodeCleared 不得就地改写入参（纯函数）');
  assert(veilNodeCleared(after, 'r1') && veilNodeCleared(after, 'r2'), '加法写应保留旧成员并加上新成员');
  assert(JSON.stringify(after) === JSON.stringify([...after].sort()), '清空集应保持排序（确定性·便于对拍）');
  const again = withVeilNodeCleared(after, 'r1');
  assert(JSON.stringify(again) === JSON.stringify(after), '重复记同一格应幂等');
  assert(again !== after, '仍应返回新数组（调用方不该拿到同一个引用而误以为可以就地改）');
  L('  ✓ 谓词零隐式成员 · 加法写不改入参 · 排序稳定 · 幂等（清空即永久＝只增棘轮·SPEC §4.1）');
}

// ============================================================
// G. 纯度：全套调用一遍，图一个字节都不许变
// ============================================================
L('\n========== G. 纯度：零副作用（不改入参 · 不持有隐藏状态） ==========');
{
  const fp = JSON.stringify(mainMap);
  for (const id of MAIN_IDS) {
    veilHopsToHelm(mainMap, id);
    veilReviveDelayAtNode(mainMap, id);
  }
  veilHelmNodeId(mainMap);
  assert(JSON.stringify(mainMap) === fp, '场态层的任何调用都不得改写传进来的 DiveMap（纯读·零副作用）');
  // 隐藏状态对照：把上面整套再跑一遍，读数逐格不变（没有「第二次进来就不一样」这种东西）
  const first = MAIN_IDS.map((id) => veilReviveDelayAtNode(mainMap, id));
  const second = MAIN_IDS.map((id) => veilReviveDelayAtNode(mainMap, id));
  assert(JSON.stringify(first) === JSON.stringify(second), '同一张图重复求值必须逐格恒等（零 RNG·零隐藏状态）');
  L('  ✓ DiveMap 逐字节不变 · 重复求值逐格恒等');
}

pt.done();
