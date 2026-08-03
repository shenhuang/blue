// 菌势 boss 场态层不变量门（The Host·SPEC docs/spec/深海回响_菌势boss_SPEC.md §4/§5.2.1/§6.2/§7/§12.1·车道③）
//
// **为什么是门而不是散文**：这只 boss 的整套玩法建立在四条**可证伪**的性质上，它们全都会被一次
// 「顺手优化」静默弄坏，而 typecheck 一条都拦不住：
//   ① **确定性**——再生量是玩家步数的确定函数（SPEC §4「没有随机、没有隐藏计时」）。掺进任何
//      RNG / 依赖对象键序的顺序更新，玩家就再也算不清账，SPEC §0「把 boss 从掷骰子变成算术」当场塌。
//   ② **不破上限**——`count ≤ cap` 恒成立，否则「读数即剩余成本」失真。
//   ③ **隔离即断源**——已 sealed 的节点恒 0，且**不作为邻居来源**参与任何节点的再生（SPEC §4 明写）。
//   ④ **割点封锁的整片效果**——把装置装在割点上、清空它切出去那片，那片**永远**回不来。
//      这是整只 boss 的谜题内核（SPEC §7）：没有它，「切连通」就不比「从外往里平推」值钱，
//      抑菌装置退化成一个贵一点的清怪按钮。④ 恰好是 ①②③ 的合取推论，但推论也会被改坏 —— 故直接钉住。
// 另守：时钟恰好每 3 个移动回合触发（SPEC §4）、跨潜次回满 + 装置棘轮（§6.2）、入口未采空恒干净 /
// 采空后可被感染（§12.1）、持久字段 JSON 安全且读点兜底（§11.2·quirk #99 纯加字段的代价）。
//
// 每条不变量都配了**非空对照**（negative control）：先证明「不 seal 时那片真的会长回来」，再断言
// 「seal 后不长」——否则一个恒返回 0 的 regrow 也能把整个门骗绿。
//
// 跑法： npx tsx scripts/playthrough-acephalum-field.ts

import type { CavePortal, DiveMap, PersistentDiveMap } from '../src/types';
import { generateDiveMap } from '../src/engine/mapgen';
import { getZone } from '../src/engine/zones';
import { articulationPoints, hopField } from '../src/engine/graph';
import {
  ACEPHALUM_LEGION_IDS,
  CAP_MAX,
  CAP_MIN,
  REGROW_EVERY_STEPS,
  advanceClock,
  compositionEnemyIds,
  compositionFor,
  relativeDepth,
  stepsUntilRegrow,
  SILVER_NODULE_PER_HARVEST,
  SILVER_NODULE_TOTAL,
  effectiveCleanSet,
  ensureAcephalumField,
  entryNodeId,
  fleeLandingNode,
  harvestSilverNodule,
  initialInfestation,
  isNodeClear,
  mapDepthSpan,
  nodeCap,
  readAcephalumField,
  refillBetweenDives,
  regrow,
  sealNode,
  silverNodeId,
  silverNoduleRemaining,
  type InfestationMap,
} from '../src/engine/acephalum';
import { makeHarness, type PtAssert } from './lib/pt';

const pt = makeHarness('菌势 boss 场态层（菌势boss SPEC §4/§6.2/§7/§12.1）');
const { L } = pt;
const assert: PtAssert = pt.assert;

// ============================================================
// 门槛（全部有名字 + 出处·别散魔数）
// ============================================================

/** 扫多少 seed。120＝照 playthrough-acephalum-mapgen(200) 的先例收一档（本门每 seed 要跑几十次再生结算·整门仍 <5s）。 */
const SEEDS = 120;

/** 每条「跑到收敛」的断言跑几记再生时钟。20 ≫ 任何图的直径（15–25 节点）⇒ 真会长的必然已经长起来了。 */
const REGROW_ROUNDS = 20;

/** 时钟断言扫多少步。30 ＝ 10 个完整周期，足够暴露「首步就触发 / 漂一格 / 用 <= 写成 >=」这类错。 */
const CLOCK_STEPS = 30;

/**
 * **两档深度窗**都要扫（同 playthrough-acephalum-mapgen 的理由）：本门额外一层——`nodeCap` 按洞内
 * **相对**深度归一化，窄窗与宽窗的上限梯度形状不同（窄窗每层跳得慢、宽窗跳得快），只扫一档会漏掉
 * 「梯度塌成常数」这类退化。落点深度柱归属未定（SPEC §12.2），所以两端都钉。
 */
const FIXTURES: Array<{ label: string; d0: number; d1: number }> = [
  { label: '窄深度窗 60m', d0: 180, d1: 240 },
  { label: '宽深度窗 200m', d0: 300, d1: 500 },
];

// ============================================================
// 夹具（**刻意不碰 src/data/zones\***——真实落点属 SPEC §13 lane ⑥·本门只测场态本身）
// ============================================================

const zoneFor = (d0: number, d1: number) =>
  ({
    id: 'zone.acephalum_field_fixture',
    mapShape: 'acephalum',
    depthRange: [d0, d1],
    canFreeAscend: false,
    layerCount: 8,
  }) as unknown as Parameters<typeof generateDiveMap>[0]['zone'];

const genMap = (d0: number, d1: number, seedKey: string): DiveMap =>
  generateDiveMap({ zone: zoneFor(d0, d1), profileFlags: new Set<string>(), seedKey });

/** 手搭小图 → DiveMap（只填本门用得到的字段·edges 只写一次，方向不重要：按无向算）。 */
function tinyMap(ids: string[], edges: Array<[string, string]>, depths?: Record<string, number>): DiveMap {
  const out: Record<string, string[]> = {};
  for (const id of ids) out[id] = [];
  for (const [a, b] of edges) out[a].push(b);
  return {
    zoneId: 'zone.tiny',
    generatedAt: 0,
    startNodeId: ids[0],
    nodes: Object.fromEntries(
      ids.map((id) => [
        id,
        { id, layer: 0, depth: depths?.[id] ?? 0, zoneTag: 'cave', kind: 'rest', connectsTo: out[id], preview: '' },
      ]),
    ),
  } as unknown as DiveMap;
}

/** 本门自备的无向邻接（门不复用被测实现的私有 helper·两套对拍才有意义）。 */
function undirected(map: DiveMap): Record<string, Set<string>> {
  const adj: Record<string, Set<string>> = {};
  for (const id of Object.keys(map.nodes)) adj[id] = new Set();
  for (const [id, n] of Object.entries(map.nodes)) {
    for (const v of n.connectsTo) {
      if (!map.nodes[v]) continue;
      adj[id].add(v);
      adj[v].add(id);
    }
  }
  return adj;
}

/** 删掉 `removed` 后，从 `from` 出发到得了的节点集。 */
function reachableWithout(map: DiveMap, from: string, removed: string): Set<string> {
  const adj = undirected(map);
  const seen = new Set<string>([from]);
  const q = [from];
  for (let h = 0; h < q.length; h++) {
    for (const v of adj[q[h]]) {
      if (v === removed || seen.has(v)) continue;
      seen.add(v);
      q.push(v);
    }
  }
  return seen;
}

/** 感染态指纹（确定性对拍·键序无关）。 */
const fpField = (f: InfestationMap): string =>
  JSON.stringify(Object.keys(f).sort().map((id) => [id, f[id].count, f[id].cap]));

/** 全图清零（保留 cap）——「玩家刚把这片清干净」的状态。 */
function zeroed(f: InfestationMap, only?: Set<string>): InfestationMap {
  const out: InfestationMap = {};
  for (const [id, cell] of Object.entries(f)) {
    out[id] = { count: only && !only.has(id) ? cell.count : 0, cap: cell.cap };
  }
  return out;
}

/** 跑 n 记再生时钟（`clean` ＝结算用干净集·**含入口那台预置装置**·见 acephalum.ts::AcephalumField.clean）。 */
function regrowN(map: DiveMap, f: InfestationMap, clean: string[], n: number): InfestationMap {
  let cur = f;
  for (let i = 0; i < n; i++) cur = regrow(map, cur, clean);
  return cur;
}

// ============================================================
// A. 纯函数单元（手搭图·不依赖 mapgen）
// ============================================================
L('========== A. 纯函数单元（上限曲线 / 时钟 / 干净集 / 体型组合） ==========');
{
  // —— A1. nodeCap：值域 + 对深度单调不减 + 退化深度窗不崩 ——
  const span = { d0: 100, d1: 500 };
  let prev = -1;
  for (let d = 100; d <= 500; d += 10) {
    const cap = nodeCap({ depth: d } as never, span);
    assert(cap >= CAP_MIN && cap <= CAP_MAX, `nodeCap(${d}) = ${cap} 越出 [${CAP_MIN}, ${CAP_MAX}]`);
    assert(cap >= prev, `nodeCap 对深度必须单调不减（${d}m 处 ${cap} < 前一档 ${prev}）`);
    prev = cap;
  }
  assert(nodeCap({ depth: 100 } as never, span) === CAP_MIN, '最浅处应取 CAP_MIN');
  assert(nodeCap({ depth: 500 } as never, span) === CAP_MAX, '最深处应取 CAP_MAX');
  assert(nodeCap({ depth: 7 } as never, { d0: 7, d1: 7 }) === CAP_MIN, '退化深度窗（d0===d1）应兜底成 CAP_MIN 而不是 NaN');
  assert(nodeCap({ depth: -50 } as never, span) === CAP_MIN, '越出窗外（更浅）应 clamp 到 CAP_MIN');
  assert(nodeCap({ depth: 9999 } as never, span) === CAP_MAX, '越出窗外（更深）应 clamp 到 CAP_MAX');
  L(`  ✓ nodeCap 值域 [${CAP_MIN},${CAP_MAX}] · 对深度单调不减 · 窗外 clamp · 退化窗兜底`);

  // —— A2. advanceClock：恰好每 REGROW_EVERY_STEPS 步触发一次 ——
  let steps = 0;
  const firedAt: number[] = [];
  for (let i = 0; i < CLOCK_STEPS; i++) {
    const r = advanceClock(steps);
    assert(r.steps === steps + 1, `advanceClock 应恰好推进一格（${steps} → ${r.steps}）`);
    steps = r.steps;
    if (r.fires) firedAt.push(steps);
  }
  const expected: number[] = [];
  for (let s = REGROW_EVERY_STEPS; s <= CLOCK_STEPS; s += REGROW_EVERY_STEPS) expected.push(s);
  assert(
    JSON.stringify(firedAt) === JSON.stringify(expected),
    `时钟触发点应恰为 ${expected.join('/')}，实测 ${firedAt.join('/')}——每 ${REGROW_EVERY_STEPS} 个移动回合一次（SPEC §4）`,
  );
  assert(!advanceClock(0).fires, '第 1 步不该触发（触发在第 3 步）');
  assert(advanceClock(REGROW_EVERY_STEPS - 1).fires, `第 ${REGROW_EVERY_STEPS} 步必须触发`);

  // —— A2b. stepsUntilRegrow：时钟的**读数侧**（UI 显示「再走 N 步」的单一来源·2026-08-03 E5） ——
  // 与 advanceClock **严格互逆**：值恒落在 [1, REGROW_EVERY_STEPS]，且「＝1」⟺「下一步就触发」。
  // 钉死这条＝UI 那句倒计时永远与真正的结算点同步（周期字面量只此一份·UI 不抄）。
  for (let s = 0; s <= CLOCK_STEPS; s++) {
    const left = stepsUntilRegrow(s);
    assert(
      left >= 1 && left <= REGROW_EVERY_STEPS,
      `stepsUntilRegrow(${s}) = ${left} 越出 [1, ${REGROW_EVERY_STEPS}]（0 步的倒计时没有意义）`,
    );
    assert(
      (left === 1) === advanceClock(s).fires,
      `stepsUntilRegrow 与 advanceClock 必须互逆：steps=${s} 时倒计时 ${left} 而 fires=${advanceClock(s).fires}`,
    );
  }
  assert(stepsUntilRegrow(0) === REGROW_EVERY_STEPS, '一步没走时应显示整整一个周期');
  assert(
    stepsUntilRegrow(REGROW_EVERY_STEPS) === REGROW_EVERY_STEPS,
    '刚触发完的那一刻应重新显示整整一个周期（不是 0）',
  );
  assert(stepsUntilRegrow(-5) === REGROW_EVERY_STEPS && stepsUntilRegrow(1.7) === stepsUntilRegrow(1), '负数/小数应与 advanceClock 同样兜底');
  L(`  ✓ 移动时钟恰好每 ${REGROW_EVERY_STEPS} 步触发一次（${CLOCK_STEPS} 步内 ${firedAt.length} 次·点位精确）· 读数侧 stepsUntilRegrow 与之互逆`);

  // —— A3. effectiveCleanSet：**只认传进来的那张表**（2026-07-25 改设计 B 收口） ——
  // 旧版这里另挂了一条「入口当且仅当银未采空时也算干净」的派生分支 ⇒ 同一个概念两个来源。现在派生
  // **只发生在 `readAcephalumField` 一处**（入口强制并进 sealed / 银矿未采空时并进 clean），结算层是纯的。
  const line = tinyMap(['n0', 'n1', 'n2'], [['n0', 'n1'], ['n1', 'n2']]);
  const c1 = effectiveCleanSet(line, ['n0', 'n2']);
  assert(c1.has('n0') && c1.has('n2') && !c1.has('n1'), '干净集应恰＝传进来的那张表');
  const c2 = effectiveCleanSet(line, ['n2']);
  assert(!c2.has('n0') && c2.has('n2'), '**没传进来的入口不再自动算干净**——旧派生分支已整条删除（口径单一）');
  assert(effectiveCleanSet(line, []).size === 0, '空表 ⇒ 空干净集（零隐式成员）');
  assert(effectiveCleanSet(line, ['no.such.node']).size === 0, '不存在的 id 应被忽略（不污染干净集）');
  L('  ✓ 干净集只认传进来的那张表 · 零隐式成员 · 陈旧 id 被忽略（派生收口在 readAcephalumField）');

  // —— A4. compositionFor：恒等式 + 确定性 + 越深越大 + **深度口径是「洞内相对」而非绝对米** ——
  // 参照窗刻意开得很宽（0–800m）：本小节验的是曲线形状，真实 zone 的落地由 §H 单独钉。
  const WIDE = { d0: 0, d1: 800 };
  let deepLarge = 0;
  let shallowLarge = 0;
  for (let i = 0; i < 200; i++) {
    const id = `a.n${i}`;
    for (const count of [0, 1, 2, 3, 5, 8]) {
      for (const depth of [30, 150, 350, 800]) {
        const c = compositionFor(id, count, depth, WIDE);
        assert(
          c.s + c.m + c.l === count && c.s >= 0 && c.m >= 0 && c.l >= 0,
          `compositionFor(${id},${count},${depth}) = ${JSON.stringify(c)} 未摊平成 ${count}（或出现负数）`,
        );
        assert(
          JSON.stringify(compositionFor(id, count, depth, WIDE)) === JSON.stringify(c),
          'compositionFor 必须确定性（同参同结果·零 RNG）',
        );
        assert(compositionEnemyIds(c).length === count, 'compositionEnemyIds 长度应＝菌团数');
      }
    }
    deepLarge += compositionFor(id, 4, 800, WIDE).l;
    shallowLarge += compositionFor(id, 4, 30, WIDE).l;
  }
  assert(shallowLarge === 0, `洞的浅处（0–800m 窗里的 30m）不该出超大菌团，实测 ${shallowLarge} 只`);
  assert(deepLarge > 0, '洞的深处（0–800m 窗里的 800m）应出得了超大菌团（否则深度趋势没接上）');

  // —— A4b. **同一个绝对深度，换一张洞的深度带就该换答案**（2026-08-03 E4 的核心性质） ——
  // 这条正是旧实现（绝对米阈值 LARGE_ONSET_DEPTH=200）**做不到**的：它对同一个 85m 恒给同一个答案，
  // 于是 [45,85] 那张洞里超大菌团恒为 0（`enemy.acephalum_legion_l` ＝全 boss 里唯一标 role:'boss'
  // 的菌势单位，整条死代码）。改成洞内相对深度后，「85m 是不是深处」由**那张洞自己的深度带**说了算。
  let bottomOfShallowCave = 0;
  let sameDepthInDeepCave = 0;
  for (let i = 0; i < 200; i++) {
    const id = `a.n${i}`;
    bottomOfShallowCave += compositionFor(id, 4, 85, { d0: 45, d1: 85 }).l; // 浅洞的洞底
    sameDepthInDeepCave += compositionFor(id, 4, 85, { d0: 0, d1: 800 }).l; // 深洞的洞口附近
  }
  assert(
    bottomOfShallowCave > 0,
    `浅洞（45–85m）的**洞底**必须出得了超大菌团，实测 ${bottomOfShallowCave} 只——` +
      '深度阈值退回绝对米数（旧 LARGE_ONSET_DEPTH=200）就会在这里变红',
  );
  assert(
    sameDepthInDeepCave === 0,
    `同样是 85m，落在 0–800m 那张深洞里只是**洞口附近**，不该出超大菌团（实测 ${sameDepthInDeepCave} 只）`,
  );
  L(`  ✓ 体型分布的深度口径＝洞内相对深度（同一个 85m：浅洞洞底出 ${bottomOfShallowCave} 只大的 / 深洞洞口 0 只）`);
  const idSet = new Set(compositionEnemyIds({ s: 1, m: 1, l: 1 }));
  assert(
    idSet.has(ACEPHALUM_LEGION_IDS.s) && idSet.has(ACEPHALUM_LEGION_IDS.m) && idSet.has(ACEPHALUM_LEGION_IDS.l),
    'compositionEnemyIds 应吐出三体型的稳定 code id',
  );
  L(`  ✓ 体型组合 s+m+l≡N · 确定性 · 越深越可能出大的（30m 出 0 只超大 / 800m 出 ${deepLarge} 只）`);
}

// ============================================================
// B–E. 逐 seed 不变量（两档深度窗）
// ============================================================
for (const fx of FIXTURES) {
  const { d0: D0, d1: D1 } = fx;
  let minCapSeen = Infinity;
  let maxCapSeen = -Infinity;
  let sealSourceStrictCases = 0;
  let bottleneckCases = 0;
  let severedControlCases = 0;
  let silverFeedbackCases = 0;
  let minSeveredSize = Infinity;
  let regrowGrowsCases = 0;

  for (let s = 0; s < SEEDS; s++) {
    const seedKey = `acephalum.field.${fx.label}.${s}`;
    const map = genMap(D0, D1, seedKey);
    const tag = `[${fx.label}·seed ${s}]`;
    const ids = Object.keys(map.nodes);
    const entry = map.startNodeId;
    const adj = undirected(map);
    const span = mapDepthSpan(map);

    // ── B1. initialInfestation：确定性 · 满上限 · 入口干净 ─────────────────
    // 干净集＝入口那台**预置装置**（改设计 B：洞口那台科技派留下的机器恒在 sealed 里 ⇒ 入口永久恒干净）。
    const CLEAN = [entry];
    const init = initialInfestation(map, CLEAN);
    assert(
      fpField(init) === fpField(initialInfestation(map, CLEAN)),
      `${tag}：initialInfestation 应确定性（两次调用逐字节同结果）`,
    );
    for (const id of ids) {
      const cell = init[id];
      assert(!!cell, `${tag}：initialInfestation 漏了节点 ${id}`);
      assert(cell.cap === nodeCap(map.nodes[id], span), `${tag}：${id} 的 cap 与 nodeCap 不一致`);
      assert(
        cell.count === (id === entry ? 0 : cell.cap),
        `${tag}：${id} 初始应＝${id === entry ? '0（入口那台预置装置）' : 'cap（同 §6.2 回满口径）'}`,
      );
      minCapSeen = Math.min(minCapSeen, cell.cap);
      maxCapSeen = Math.max(maxCapSeen, cell.cap);
    }
    // 上限对深度单调（图上真数据·不只是曲线单测）
    const byDepth = [...ids].sort((a, b) => map.nodes[a].depth - map.nodes[b].depth);
    for (let i = 1; i < byDepth.length; i++) {
      assert(
        init[byDepth[i]].cap >= init[byDepth[i - 1]].cap,
        `${tag}：上限必须越深越高（${byDepth[i - 1]} → ${byDepth[i]} 反了）`,
      );
    }

    // ── B2. regrow：确定性 · 上限不被突破 · 非负 ────────────────────────
    const half = zeroed(init, new Set(byDepth.filter((_, i) => i % 2 === 0)));
    assert(
      fpField(regrow(map, half, [])) === fpField(regrow(map, half, [])),
      `${tag}：regrow 应确定性（同输入两次调用逐字节同结果）`,
    );
    // 入参不被修改（纯函数）
    const beforeFp = fpField(half);
    regrow(map, half, []);
    assert(fpField(half) === beforeFp, `${tag}：regrow 不得就地改写入参`);

    let cur = zeroed(init);
    let anyGrew = false;
    for (let r = 0; r < REGROW_ROUNDS; r++) {
      cur = regrow(map, cur, CLEAN);
      for (const id of ids) {
        assert(cur[id].count >= 0, `${tag}：${id} 菌团数为负（第 ${r + 1} 记时钟）`);
        assert(
          cur[id].count <= cur[id].cap,
          `${tag}：${id} 菌团数 ${cur[id].count} 突破上限 ${cur[id].cap}（第 ${r + 1} 记时钟）`,
        );
      }
      if (ids.some((id) => cur[id].count > 0)) anyGrew = true;
    }
    // 全清空 + 无源 ⇒ 恒 0（②「只看邻居、不看自己」的直接推论·同时是下面所有 seal 断言的地基）
    assert(!anyGrew, `${tag}：全图清空后不该凭空长回来（再生量必须只是邻居的函数）`);

    // 非空对照：有源时**确实**会长（否则「seal 后不长」是废话）。
    // 源要挑「有非入口邻居」的节点——只挨着入口的叶子在未采空时四邻皆干净，本来就长不动（不是缺陷）。
    const srcNode = ids.find((id) => id !== entry && [...adj[id]].some((v) => v !== entry));
    assert(!!srcNode, `${tag}：找不到「有非入口邻居」的节点（图退化？）`);
    const seeded = zeroed(init, new Set(ids.filter((id) => id !== srcNode)));
    const grown = regrowN(map, seeded, CLEAN, REGROW_ROUNDS);
    const grewSomewhere = ids.some((id) => grown[id].count > seeded[id].count);
    assert(grewSomewhere, `${tag}：留一个满菌节点当源，${REGROW_ROUNDS} 记时钟后应有节点长回来（非空对照）`);
    regrowGrowsCases++;
    // 满图再生一次仍是满图（不变点·且不越上限）
    assert(fpField(regrow(map, init, CLEAN)) === fpField(init), `${tag}：满上限的图再生一次应保持不变`);

    // ── C1. sealed 恒 0 · 不作邻居来源 ────────────────────────────────
    // 挑一个「有已感染邻居」的非入口节点当装置位
    const sealCand = ids.find((id) => id !== entry && [...adj[id]].some((v) => v !== entry && init[v].count > 0));
    assert(!!sealCand, `${tag}：找不到可用的装置位候选（图退化？）`);
    const sealed = [sealCand as string, entry];
    const afterSeal = regrowN(map, init, sealed, REGROW_ROUNDS);
    assert(afterSeal[sealCand as string].count === 0, `${tag}：已装装置的节点必须恒 0`);

    // 差分对拍（seal 前/后·任意节点的增量都不该因 seal 而变大）
    const oneNoSeal = regrow(map, zeroed(init), CLEAN);
    const baseHalf = zeroed(init, new Set([sealCand as string]));
    const withSeal = regrow(map, baseHalf, sealed);
    const withoutSeal = regrow(map, baseHalf, CLEAN);
    for (const id of ids) {
      assert(
        withSeal[id].count <= withoutSeal[id].count,
        `${tag}：seal 掉 ${sealCand} 后 ${id} 反而长得更多（${withSeal[id].count} > ${withoutSeal[id].count}）`,
      );
    }
    assert(oneNoSeal[sealCand as string].count === 0, `${tag}：空场再生一记仍应处处为 0（清零对照）`);

    // 强对照：只把装置位留成唯一菌源 ⇒ 不 seal 时邻居会长、seal 后邻居一动不动
    const onlySource = zeroed(init, new Set(ids.filter((id) => id !== sealCand)));
    const nbrsOfSeal = [...adj[sealCand as string]].filter((v) => v !== entry);
    if (nbrsOfSeal.length > 0 && onlySource[sealCand as string].count > 0) {
      const openRun = regrow(map, onlySource, CLEAN);
      const sealedRun = regrow(map, onlySource, sealed);
      const someNbrGrew = nbrsOfSeal.some((v) => openRun[v].count > 0);
      assert(someNbrGrew, `${tag}：不 seal 时 ${sealCand} 的邻居应长回来（强对照的非空前提）`);
      for (const v of nbrsOfSeal) {
        assert(
          sealedRun[v].count === 0,
          `${tag}：${sealCand} 被 seal 后仍在给邻居 ${v} 供菌（长到 ${sealedRun[v].count}）——干净节点不得作再生来源（SPEC §4）`,
        );
      }
      sealSourceStrictCases++;
    }

    // ── C2. 割点封锁 ⇒ 切出去那片恒 0（**整只 boss 的谜题内核**·SPEC §7） ──
    const aps = articulationPoints(map).filter((id) => id !== entry);
    let bestAp: string | null = null;
    let bestSevered: Set<string> = new Set();
    for (const ap of aps) {
      const reach = reachableWithout(map, entry, ap);
      const severed = new Set(ids.filter((id) => id !== ap && !reach.has(id)));
      if (severed.size > bestSevered.size) {
        bestAp = ap;
        bestSevered = severed;
      }
    }
    assert(
      !!bestAp && bestSevered.size >= 1,
      `${tag}：找不到能切下整片支线的真瓶颈（mapgen 退化？——playthrough-acephalum-mapgen 该同时红）`,
    );
    const ap = bestAp as string;
    const severed = bestSevered;
    minSeveredSize = Math.min(minSeveredSize, severed.size);
    bottleneckCases++;

    // 玩家把瓶颈 + 它后面那片清干净（这正是「装装置」那一刻的现场）
    const cleared = zeroed(init, new Set([ap, ...severed]));
    // ① 装了装置：那片永远回不来
    const held = regrowN(map, cleared, [ap, entry], REGROW_ROUNDS);
    assert(held[ap].count === 0, `${tag}：割点 ${ap} 装了装置后必须恒 0`);
    for (const id of severed) {
      assert(
        held[id].count === 0,
        `${tag}：割点 ${ap} 被隔离后，它切出去那片里的 ${id} 仍长回 ${held[id].count}——` +
          '整只 boss 的谜题内核塌了（SPEC §7「一次废掉整片再生源」）',
      );
    }
    // ② 非空对照：不装装置的话，同样的现场会被长回来。
    //    前提是瓶颈在主干那侧有**非入口**的邻居当菌源——只挂在入口上的瓶颈本来就没有源可长（入口那台
    //    预置装置恒干净、也不作来源），那不是缺陷、是改设计 B 的入口保证，故此类 seed 跳过对照（命中数打进门日志）。
    const trunkSource = [...adj[ap]].some((v) => v !== entry && !severed.has(v));
    if (trunkSource) {
      const lost = regrowN(map, cleared, CLEAN, REGROW_ROUNDS);
      const reclaimed = [...severed].some((id) => lost[id].count > 0) || lost[ap].count > 0;
      assert(
        reclaimed,
        `${tag}：不装装置时，割点 ${ap} 与它后面那片应该会被长回来（否则上面那条断言是废话·非空对照）`,
      );
      severedControlCases++;
    }

    // ── D. 跨潜次回满 + 装置棘轮（SPEC §6.2） ──────────────────────────
    const refilled = refillBetweenDives(map, cleared, [ap, entry]);
    for (const id of ids) {
      const shouldBeClean = id === ap || id === entry;
      assert(
        refilled[id].count === (shouldBeClean ? 0 : refilled[id].cap),
        `${tag}：跨潜次后 ${id} 应${shouldBeClean ? '保持 0（装置棘轮 / 入口那台预置装置）' : '回满上限'}，实测 ${refilled[id].count}/${refilled[id].cap}`,
      );
      assert(refilled[id].cap === init[id].cap, `${tag}：跨潜次不该改动 ${id} 的上限`);
    }

    // ── E. 入口 vs 银矿节点（SPEC §12.1·2026-07-25 改设计 B） ──────────
    //
    // 改设计 B 把两件事拆开了，本节钉的就是这条拆分：
    //   **入口＝永久恒干净**（洞口那台科技派留下的装置·恒在干净集里·任何时候都不会脏）；
    //   **银矿节点＝会失守的那一格**（未采空时恒干净，采空后退回普通节点 ⇒ 你的开采让洞变难，但出口不受影响）。
    // 纯层只认「谁在干净集里」，故这里用「传 / 不传」演两种态；派生本身（谁该进干净集）由 F 节在持久层验。

    // ① 入口在干净集里 ⇒ 恒 0（哪怕四周长满）
    const surround = regrowN(map, init, CLEAN, REGROW_ROUNDS);
    assert(surround[entry].count === 0, `${tag}：入口那台预置装置在 ⇒ 入口必须恒干净`);
    // ② 入口也不作邻居来源（人为把入口填满，邻居仍不该因它而长）
    const entryLoaded = zeroed(init, new Set(ids.filter((id) => id !== entry)));
    entryLoaded[entry] = { count: entryLoaded[entry].cap, cap: entryLoaded[entry].cap };
    const afterEntryLoaded = regrow(map, entryLoaded, CLEAN);
    assert(afterEntryLoaded[entry].count === 0, `${tag}：干净集里的入口在结算中应被强制归 0`);
    for (const v of adj[entry]) {
      assert(
        afterEntryLoaded[v].count === 0,
        `${tag}：干净的入口不得作为邻居 ${v} 的再生来源（长到 ${afterEntryLoaded[v].count}）`,
      );
    }
    // ③ **非空对照**：把入口从干净集里拿掉，同一份现场它就会被感染 —— 证明 ①② 不是恒真的废话。
    //    （真实游戏里到不了这条分支：`readAcephalumField` 强制把入口并进 sealed。）
    const silver = silverNodeId(map, entry) as string;
    assert(!!silver, `${tag}：入口应至少有一个邻居（＝银矿节点）`);
    const seedAtSilver = zeroed(init, new Set(ids.filter((id) => id !== silver)));
    const entryUnprotected = regrowN(map, seedAtSilver, [], REGROW_ROUNDS);
    assert(
      entryUnprotected[entry].count > 0,
      `${tag}：非空对照——不在干净集里的入口应当会被感染（否则 ①② 是空断言）`,
    );
    // ④ 银矿节点：**在干净集里 ⇒ 恒 0**（未采空的那一格本来就不长东西）
    //    mapgen 刻意挑**度 ≥2** 的入口邻居当矿点：只挂在入口上的叶子采空也没后果，反馈回路会变空话。
    assert(
      [...adj[silver]].some((v) => v !== entry),
      `${tag}：银矿节点 ${silver} 应有非入口邻居（否则采空之后它长不回来·SPEC §12.1 的反馈回路成空话）`,
    );
    silverFeedbackCases++;
    const silverSeed = zeroed(init, new Set([silver]));
    const silverProtected = regrowN(map, silverSeed, [entry, silver], REGROW_ROUNDS);
    assert(
      silverProtected[silver].count === 0,
      `${tag}：银未采空 ⇒ 银矿节点 ${silver} 应恒干净（SPEC §12.1）`,
    );
    // ⑤ 银矿节点：**采空后退出干净集 ⇒ 会被占据**（这就是「你的开采让洞变难」那条反馈回路）
    const silverLost = regrowN(map, silverSeed, CLEAN, REGROW_ROUNDS);
    assert(
      silverLost[silver].count > 0,
      `${tag}：银采空后银矿节点 ${silver} 必须会被感染（SPEC §12.1「整个洞会因为你的开采而变难」）`,
    );
    // ⑥ 而**入口在同一份现场里仍然是 0** —— 采空只让那一格失守，出口一步都不退（改设计 B 的核心）
    assert(
      silverLost[entry].count === 0,
      `${tag}：银采空后入口仍必须恒干净（改设计 B：洞口那台装置一直在运转·出口不受开采影响）`,
    );
    // ⑦ 采空后仍可花一台装置把它重新钉死（代价，不是绝路）
    const silverResealed = regrowN(map, silverSeed, [entry, silver], REGROW_ROUNDS);
    assert(
      silverResealed[silver].count === 0,
      `${tag}：采空后的银矿节点被真正 seal 应重新恒干净（SPEC §12.1「不锁死」）`,
    );
  }

  L(`  【${fx.label}（${D0}–${D1}m）· ${SEEDS} seed】`);
  L(`    ✓ initialInfestation 确定性 · 满上限 · 入口 0 · cap 实测区间 ${minCapSeen}–${maxCapSeen}（曲线值域 ${CAP_MIN}–${CAP_MAX}）`);
  L(`    ✓ regrow 确定性 · 不改入参 · ${REGROW_ROUNDS} 记时钟内 count∈[0,cap] · 空场恒 0 · 满图不变点`);
  L(`    ✓ 非空对照：留一个菌源时确实会长回来（${regrowGrowsCases}/${SEEDS} seed）`);
  L(`    ✓ sealed 恒 0 · 差分不增 · 强对照「唯一菌源被 seal ⇒ 邻居一动不动」（${sealSourceStrictCases}/${SEEDS} seed 命中）`);
  assert(severedControlCases > 0, `${fx.label}：割点非空对照一次都没命中——对照失效，上面的「整片恒 0」成了废话`);
  L(`    ✓ 割点封锁：${bottleneckCases}/${SEEDS} seed 各切下 ≥${minSeveredSize} 个节点，${REGROW_ROUNDS} 记时钟后整片恒 0`);
  L(`    ✓ 割点非空对照：${severedControlCases}/${SEEDS} seed 验到「不装装置则那片会被长回来」`);
  L(`    ✓ 跨潜次：非 sealed 全回满 · sealed 保持 0 · cap 不动`);
  L('    ✓ 入口那台预置装置：恒 0 且不作来源（非空对照：拿掉保护就会脏）');
  L(`    ✓ 银矿节点（${silverFeedbackCases}/${SEEDS} seed 有非入口邻居 ⇒ 反馈回路真的会咬）：未采空恒 0 / 采空后被占据（而入口纹丝不动）/ 采空后仍可被真正 seal 钉死`);
}

// ============================================================
// F. 持久层接线（PersistentDiveMap 兄弟字段·SPEC §11.2/§14.3⑤·quirk #99）
// ============================================================
L('\n========== F. 持久层：兄弟字段 · 读点兜底 · sealNode 写门 · JSON 安全 ==========');
{
  const map = genMap(FIXTURES[0].d0, FIXTURES[0].d1, 'acephalum.field.persist');
  const entry = map.startNodeId;
  const portals: CavePortal[] = [{ nodeId: entry, kind: 'entrance', depth: map.nodes[entry].depth, region: 'rim' }];
  const pmap: PersistentDiveMap = { id: 'cave.acephalum_fixture', map, explored: new Set<string>(), portals };

  // —— F1. 入口口径：portals 优先、退回 startNodeId ——
  assert(entryNodeId(pmap) === entry, 'entryNodeId 应取 portals 里的入口门户');
  assert(
    entryNodeId({ ...pmap, portals: [] }) === map.startNodeId,
    'entryNodeId 在没有 portals 时应退回 map.startNodeId（scenario/手搭图不必造 portals）',
  );

  // —— F1b. 银矿节点＝入口的相邻节点（改设计 B·mapgen 钉了稳定 id·取不到时确定性兜底） ——
  const silver = silverNodeId(map, entry) as string;
  assert(!!silver && map.nodes[entry].connectsTo.includes(silver), '银矿节点必须是**入口的相邻节点**（SPEC §12.1·改设计 B）');
  assert(silver === silverNodeId(map, entry), 'silverNodeId 应确定性（同一张图恒同一格）');
  assert(silverNodeId(map, 'no.such.node') === null, 'silverNodeId 对不存在的入口应返回 null 而不是崩');

  // —— F2. 读点 `?? 默认` 兜底 + **两条派生**（入口预置 / 银矿保护·改设计 B 的收口处） ——
  const bare = readAcephalumField(pmap);
  assert(
    bare.sealed.length === 1 && bare.sealed[0] === entry,
    '缺席的 sealed 应兜底成**只含入口那台预置装置**（洞口那台科技派留下的机器·不消耗玩家的任何一台）',
  );
  assert(
    bare.clean.includes(entry) && bare.clean.includes(silver) && bare.clean.length === 2,
    '干净集应＝sealed ∪ 银矿节点（银未采空时）',
  );
  assert(bare.silverNodeId === silver && bare.silverDepleted === false, '缺席的 silverNoduleTaken 应兜底成「一块没动过」');
  assert(fpField(bare.infestation) === fpField(initialInfestation(map, bare.clean)), '缺席的 infestation 应兜底成 initialInfestation（按干净集）');
  assert(bare.infestation[entry].count === 0 && bare.infestation[silver].count === 0, '首潜时入口与银矿节点都该是 0');

  // 采空 ⇒ 银矿节点退出干净集（**入口一步不退**）。走真写门，不手改字段。
  {
    const t: PersistentDiveMap = { ...pmap, portals: [...portals] };
    let took = 0;
    for (let i = 0; i < 64 && silverNoduleRemaining(t) > 0; i++) took += harvestSilverNodule(t);
    assert(took === SILVER_NODULE_TOTAL, `采空应恰好取到 ${SILVER_NODULE_TOTAL} 块（实测 ${took}）`);
    assert(harvestSilverNodule(t) === 0, '采空之后再凿应拿到 0 块（不透支）');
    assert(t.silverNoduleTaken === SILVER_NODULE_TOTAL, '唯一写门只动 silverNoduleTaken 这一个字段');
    const after = readAcephalumField(t);
    assert(after.silverDepleted === true, '「已采空」应派生自存量（不另存布尔 ⇒ 不可能漂）');
    assert(!after.clean.includes(silver), '采空后银矿节点应退出干净集（退回普通节点·可被感染 / 可作再生来源）');
    assert(after.clean.includes(entry) && after.sealed.includes(entry), '采空对入口零影响（洞口那台一直在运转·改设计 B）');
    assert(
      Math.ceil(SILVER_NODULE_TOTAL / SILVER_NODULE_PER_HARVEST) * SILVER_NODULE_PER_HARVEST >= SILVER_NODULE_TOTAL,
      '前置：单次采集量应整除得动总存量（否则最后一凿按剩余给·此断言只是把两个常量的关系写死在门里）',
    );
  }

  // 入口是**强制并入**而不是「首次写入的默认值」：存档里那张表被写坏（比如空表）也不该把门口弄丢。
  {
    const t: PersistentDiveMap = { ...pmap, sealed: [], portals: [...portals] };
    assert(readAcephalumField(t).sealed.includes(entry), '入口必须被强制并进 sealed（不变量·不是可被存档覆盖的默认值）');
  }
  // 用中间变量接住比较结果：直接 assert 会把 pmap.infestation 的类型窄化成 undefined，污染后面的断言。
  const stillBare = pmap.infestation === undefined && pmap.sealed === undefined;
  assert(stillBare, 'readAcephalumField 必须纯读（不得就地种字段——种字段是 ensureAcephalumField 的活）');

  // —— F3. ensureAcephalumField：就地种 + 幂等 + 绝不改写 map ——
  const mapFpBefore = JSON.stringify(pmap.map);
  ensureAcephalumField(pmap);
  assert(!!pmap.infestation && !!pmap.sealed, 'ensureAcephalumField 应就地种上兄弟字段');
  // 幂等＝**不覆盖已有进度**：人为改一格（模拟玩家清了一个节点）后再 ensure，那格必须原样还在
  const touched = Object.keys(map.nodes).find((id) => id !== entry) as string;
  (pmap.infestation as InfestationMap)[touched] = { count: 0, cap: (pmap.infestation as InfestationMap)[touched].cap };
  const touchedFp = fpField(pmap.infestation as InfestationMap);
  ensureAcephalumField(pmap);
  assert(
    fpField(pmap.infestation as InfestationMap) === touchedFp,
    'ensureAcephalumField 必须幂等（已有的场态一格都不许被重种覆盖——否则每次开潜都把洞刷回满）',
  );
  assert(JSON.stringify(pmap.map) === mapFpBefore, 'ensureAcephalumField 绝不得改写冻结的 map（SPEC §14.3⑤ 另开兄弟字段的全部理由）');

  // —— F4. sealNode：唯一写门 · 幂等 · 同时清零 · 排序稳定 ——
  const target = Object.keys(map.nodes).find((id) => id !== entry) as string;
  const second = Object.keys(map.nodes).find((id) => id !== entry && id !== target) as string;
  assert(sealNode(pmap, target) === true, 'sealNode 首次应返回 true（真的发生了变更）');
  assert(sealNode(pmap, target) === false, 'sealNode 重复调用应幂等返回 false');
  assert(sealNode(pmap, 'no.such.node') === false, 'sealNode 对不存在的节点应返回 false 而不是塞脏数据');
  assert(pmap.infestation![target].count === 0, 'sealNode 应同时把该节点清零（装置装上那一刻它就是干净的）');
  sealNode(pmap, second);
  assert(
    JSON.stringify(pmap.sealed) === JSON.stringify([...(pmap.sealed as string[])].sort()),
    'sealed 应保持排序（确定性·便于对拍）',
  );
  const held = regrowN(map, pmap.infestation as InfestationMap, readAcephalumField(pmap).clean, REGROW_ROUNDS);
  assert(held[target].count === 0 && held[second].count === 0, 'sealNode 写进去的节点在结算中必须恒 0');
  assert(isNodeClear(held, target), 'isNodeClear 应对 sealed 节点为真（§5.1 推进门 / §5.2 逃跑候选门共用的谓词）');

  // —— F5. JSON 安全（存档 round-trip·纯加字段不 bump SAVE_VERSION 的前提·quirk #99） ——
  const wire = { infestation: pmap.infestation, sealed: pmap.sealed, silverNoduleTaken: 4 };
  const back = JSON.parse(JSON.stringify(wire)) as typeof wire;
  assert(
    fpField(back.infestation as InfestationMap) === fpField(pmap.infestation as InfestationMap) &&
      JSON.stringify(back.sealed) === JSON.stringify(pmap.sealed) &&
      back.silverNoduleTaken === 4,
    '三个兄弟字段必须 JSON 原生 round-trip（Record/string[]/number·不得混进 Map/Set ⇒ 不碰 saveReplacer）',
  );
  const infWire: unknown = pmap.infestation;
  const sealedWire: unknown = pmap.sealed;
  assert(
    !(infWire instanceof Map) && !(infWire instanceof Set) && !(sealedWire instanceof Set) && Array.isArray(sealedWire),
    '兄弟字段不得用 Map/Set（那要动 saveReplacer·纯加字段的零成本前提就没了）',
  );
  L('  ✓ 入口口径 portals→startNodeId · 读点兜底纯读 · ensure 就地种且不碰 map · sealNode 幂等写门 · JSON 原生 round-trip');
}

// ============================================================
// G. 逃跑落点（SPEC §5.2.1·决策纯函数在场态层·回写归通行层）
// ============================================================
L('\n========== G. 逃跑落点优先级（来时节点 → 离入口更近 → 随机） ==========');
{
  //   entry — a — cur —┬— b        （b / c 到入口等距 ⇒ 第 3 条随机 tiebreak 有得测）
  //                     └— c
  const map = tinyMap(
    ['entry', 'a', 'cur', 'b', 'c'],
    [
      ['entry', 'a'],
      ['a', 'cur'],
      ['cur', 'b'],
      ['cur', 'c'],
    ],
    { entry: 10, a: 20, cur: 30, b: 40, c: 35 },
  );
  const caps = initialInfestation(map, ['entry']);
  const allClear = zeroed(caps);
  const hops = hopField(map, ['entry']);
  assert(hops['a'] === 1 && hops['b'] === 3 && hops['c'] === 3, '夹具跳数应为 a=1 / b=c=3');

  // ① 来时节点优先（哪怕它离入口更远）
  assert(
    fleeLandingNode(map, allClear, 'cur', 'b', [], { entryNodeId: 'entry' }) === 'b',
    '来时节点已清理时应恒选它（第 1 优先级）',
  );
  // ② 来时节点已长回来 ⇒ 落到「离入口更近」
  const bDirty = { ...allClear, b: { count: 1, cap: allClear['b'].cap } };
  assert(
    fleeLandingNode(map, bDirty, 'cur', 'b', [], { entryNodeId: 'entry' }) === 'a',
    '来时节点长回来后应落到离入口更近的已清理邻居（第 2 优先级·「退路会长回来」在逃跑侧的样子）',
  );
  // ③ 未清理的节点永不成为落点（防「一路逃到最深处」）
  const onlyDeep = { ...allClear, a: { count: 1, cap: allClear['a'].cap }, c: { count: 1, cap: allClear['c'].cap } };
  assert(
    fleeLandingNode(map, onlyDeep, 'cur', undefined, [], { entryNodeId: 'entry' }) === 'b',
    '候选集只该含已清理的相邻节点',
  );
  // ④ 一个都没有 ⇒ 被堵住（null·非抛错·非把玩家塞进脏节点）
  const allDirty = caps;
  assert(
    fleeLandingNode(map, allDirty, 'cur', 'b', [], { entryNodeId: 'entry' }) === null,
    '没有已清理邻居时应返回 null（＝「被堵住·无法逃跑」·SPEC §5.2）',
  );
  // ⑤ 已装装置的邻居恒满足「已清理」（装置同时是退路保险·SPEC §7）
  assert(
    fleeLandingNode(map, allDirty, 'cur', undefined, ['b'], { entryNodeId: 'entry' }) === 'b',
    '已装装置的邻居应恒是合法落点（一台装置＝一扇永远开着的门）',
  );
  // ⑥ 并列时的随机 tiebreak 可注入（scenario 钉得死）：把 a 堵上 ⇒ 候选只剩等距的 b / c
  const tie = { ...allClear, a: { count: 1, cap: allClear['a'].cap } };
  const lowRng = fleeLandingNode(map, tie, 'cur', undefined, [], { entryNodeId: 'entry' }, () => 0);
  const highRng = fleeLandingNode(map, tie, 'cur', undefined, [], { entryNodeId: 'entry' }, () => 0.999);
  assert(lowRng === 'b' && highRng === 'c', `并列 tiebreak 应可由注入 rng 钉死（实测 ${lowRng} / ${highRng}）`);
  L('  ✓ 来时节点 → 离入口更近 → 可注入随机 · 未清理节点永不成为落点 · 无候选返回 null · 装置恒是合法落点');
}

// ============================================================
// H. **真实 zone.acephalum**：超大菌团不是死代码（2026-08-03·E4）
// ============================================================
//
// **为什么这一节破例读 `src/data/zones.json`**（本门其余各节刻意只用夹具·见档头）：
// 被这一节钉住的不是「曲线形状对不对」（§A4 已钉），而是**这条曲线落在作者真正发布的那张深度带上
// 会不会退化**。2026-08-03 之前它退化了：阈值写成绝对米数（`LARGE_ONSET_DEPTH = 200`），而
// `zone.acephalum.depthRange` 是 **[45, 85]** ⇒ 超大菌团的占比在整张图上恒为 0，
// `enemy.acephalum_legion_l`（**全 boss 里唯一标 `role:'boss'` 的菌势单位**·hitsToKill=10·
// 它自己的 combat baseline 都在 `scenarios/combat/` 躺着）一次都刷不出来。
// typecheck 绿、既有五条 acephalum 门全绿、`check-enemy-refs` 也绿——**没有任何门看得见它**，
// 因为每一条都只跑自己的夹具窗。这一节就是补上那只眼睛：**曲线必须在真实落点上活着**。
//
// ⇒ 将来 lane ⑥ 改这个洞的 `depthRange`（作者 2026-07-26 已经为了房间密度从 100m 收到 40m 一次），
// 或谁把体型阈值改回绝对米数，都会在这里当场变红，而不是静默退化成「洞里只有小菌团」。
L('\n========== H. 真实 zone.acephalum：三体型都活着（体型分布落在真实深度带上不退化） ==========');
{
  const REAL_ZONE_ID = 'zone.acephalum';
  /** 扫多少 seed。60＝本节只做纯函数派生（不跑再生结算）·比 B–E 便宜得多，整节 <1s。 */
  const REAL_SEEDS = 60;
  /**
   * 「深处」的判据：出得了超大菌团的节点，其**洞内相对深度**必须严格大于此值。
   * 0.5 ＝「至少要过了洞的一半」——比曲线里的 `LARGE_ONSET_T`（0.6）宽一档，留出调参裕量：
   * 本节守的是「不是一进洞就见」这条设计意图，不是守某个具体的 onset 数字（数值 defer）。
   */
  const LARGE_MIN_RELATIVE_DEPTH = 0.5;

  const zone = getZone(REAL_ZONE_ID);
  assert(!!zone, `H: 找不到 ${REAL_ZONE_ID}（zone 被删/改名 ⇒ 整只 boss 没有落点·先修那边）`);
  assert(zone!.mapShape === 'acephalum', `H: ${REAL_ZONE_ID} 的 mapShape 应为 'acephalum'（谜题图形状·别改）`);

  let minLargeT = Infinity;
  let shallowestLargeDepth = Infinity;
  let totalL = 0;
  let totalM = 0;
  let totalS = 0;
  let seedsWithLarge = 0;

  for (let s = 0; s < REAL_SEEDS; s++) {
    const map = generateDiveMap({ zone: zone!, profileFlags: new Set<string>(), seedKey: `acephalum.realzone.${s}` });
    const span = mapDepthSpan(map);
    const ids = Object.keys(map.nodes).sort();
    // 干净集传空：本节只问「体型分布」，不问「哪一格干净」（那是 B–E 的活）⇒ 每格都按自己的上限满团。
    const init = initialInfestation(map, []);
    const deepest = ids.reduce((a, b) => (map.nodes[a].depth >= map.nodes[b].depth ? a : b));
    const shallowest = ids.reduce((a, b) => (map.nodes[a].depth <= map.nodes[b].depth ? a : b));

    // ① 最深处必须真的派生得出超大菌团（**这一条就是 legion_l 死代码的证伪点**）。
    const deepComp = compositionFor(deepest, init[deepest].count, map.nodes[deepest].depth, span);
    assert(
      deepComp.l >= 1,
      `H[seed ${s}]：真实 zone（${zone!.depthRange[0]}–${zone!.depthRange[1]}m）最深处 ${deepest}` +
        `（${map.nodes[deepest].depth}m·${init[deepest].count} 团）派生出 ${JSON.stringify(deepComp)}——` +
        '一只超大菌团都没有 ⇒ `enemy.acephalum_legion_l`（全 boss 里唯一标 role:\'boss\' 的菌势单位）是死代码。' +
        '体型阈值退回绝对米数就会长这样（2026-08-03 前正是如此）。',
    );
    seedsWithLarge++;

    // ② 但**不是一进洞就见**：出大的那些节点必须都在洞的深处；最浅的那一格必须纯小。
    const shallowComp = compositionFor(shallowest, init[shallowest].count, map.nodes[shallowest].depth, span);
    assert(
      shallowComp.l === 0,
      `H[seed ${s}]：洞最浅处 ${shallowest}（${map.nodes[shallowest].depth}m）不该出超大菌团（实测 ${JSON.stringify(shallowComp)}）`,
    );
    for (const id of ids) {
      const node = map.nodes[id];
      const comp = compositionFor(id, init[id].count, node.depth, span);
      totalS += comp.s;
      totalM += comp.m;
      totalL += comp.l;
      if (comp.l > 0) {
        const t = relativeDepth(node.depth, span);
        assert(
          t > LARGE_MIN_RELATIVE_DEPTH,
          `H[seed ${s}]：${id} 在洞内相对深度 ${t.toFixed(2)}（${node.depth}m）就出了超大菌团——` +
            `应只在深处（>${LARGE_MIN_RELATIVE_DEPTH}）出现，否则一进洞就撞十下的账`,
        );
        minLargeT = Math.min(minLargeT, t);
        shallowestLargeDepth = Math.min(shallowestLargeDepth, node.depth);
      }
      // 恒等式在真实图上再钉一次（§A4 用的是合成 id·这里是真 mapgen 出的 id + 真 cap）。
      assert(
        comp.s + comp.m + comp.l === init[id].count,
        `H[seed ${s}]：${id} 的组合 ${JSON.stringify(comp)} 未摊平成 ${init[id].count} 团`,
      );
    }
  }

  // ③ 三体型**都**要有量：任一档恒 0 就是又一条静默死代码（中号在旧实现里也几乎全平：
  //    MEDIUM_ONSET_DEPTH=60 落在 45–85m 窗里 ⇒ 120 seed 全库只出 240 只、约每图 2 只）。
  assert(totalS > 0 && totalM > 0 && totalL > 0, `H: 三体型都该出得来，实测 s=${totalS} m=${totalM} l=${totalL}`);
  assert(seedsWithLarge === REAL_SEEDS, `H: 每一个 seed 的最深处都该出得了超大菌团（${seedsWithLarge}/${REAL_SEEDS}）`);
  L(
    `  ✓ 真实 zone.acephalum（${zone!.depthRange[0]}–${zone!.depthRange[1]}m·${REAL_SEEDS} seed）：` +
      `每图最深处必出超大菌团 · 三体型实测 s=${totalS} / m=${totalM} / l=${totalL}`,
  );
  L(
    `  ✓ 大的只在深处：出超大菌团的最浅节点在相对深度 ${minLargeT.toFixed(2)}（${shallowestLargeDepth}m）` +
      `> 门槛 ${LARGE_MIN_RELATIVE_DEPTH}`,
  );
}

pt.done();
