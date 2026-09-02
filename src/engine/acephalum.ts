// 菌势 boss 场态层（The Host / *Physarum acephalum*·SPEC docs/spec/深海回响_菌势boss_SPEC.md §4/§5.2.1/§6.2/§7/§11.2/§12.1·车道③）
//
// **这里是整只 boss 的第二条新规则**（第一条＝次数血条·在 combat 侧）：**再生场**。
// 一句话：**时钟挂在移动上**——每 3 个移动回合，每个节点按**相邻节点当前的菌团数**长回来（不超上限）；
// 装了抑菌装置的节点永不再生、且**不作为邻居来源**参与任何节点的计算。⇒ 从外往里平推是纯浪费，
// 正解是**切连通**（SPEC §7）：把装置装在割点上，一次废掉整片再生源。
//
// 本文件＝**纯函数 + 零 RNG**（唯一例外＝ `fleeLandingNode` 的可注入 rng tiebreak·签名同
// `advanceQueenRelocation(run, rng = Math.random)` 房规，让 scenario 钉得死）。**不改入参**：
// 所有结算返回**新的** infestation 表，回写归通行层/装置层（车道④⑤）。唯一会就地改写的导出是
// `sealNode`（装置层的写门·档头单独标注）。
//
// —— 为什么这些函数住这儿而不是 `dive-move.ts` ——
// `check-file-budget` 的 ratchet（src 默认 900 行）+ SPEC §11.2 明写「再生结算 → 新文件
// `src/engine/acephalum.ts`」。通行层只负责「什么时候调、把结果写回哪」，**决策与结算全在这里**，
// 于是 scenario / 门可以不起一场真潜水就把整套场态钉死（本文件的门＝`scripts/playthrough-acephalum-field.ts`）。
//
// —— 数值一律占位 ——
// 上限曲线 / 再生除数 / 体型分布阈值全部集中在本文件顶部常量区，**待作者统一调**（[[defer-number-tuning]]·
// SPEC §14.2）。改它们不需要碰任何逻辑，门只守**不变量**（确定性 / 不破上限 / 隔离即断源）而不守具体数字。

import type { CombatEncounterDef, DiveMap, DiveNode, InfestationCell, PersistentDiveMap } from '@/types';
import { hopField } from './graph';
import { hashString } from './rng'; // FNV-1a 单一源（2026-09-02 收口·hash01 只剩归一化）

// ============================================================
// 类型
// ============================================================

/** 单节点感染态（形状的单一来源在 `types/dive.ts`·随 `PersistentDiveMap` 一起入档）。 */
export type { InfestationCell };

/** 全图感染态：nodeId → 感染态（JSON 安全的纯 Record·**不是** Map/Set ⇒ 不碰 saveReplacer·quirk #99 纯加字段）。 */
export type InfestationMap = Record<string, InfestationCell>;

/**
 * 逃跑落点用的图上参照（SPEC §5.2.1 第 2 优先级「离入口更近」）。
 *
 * ⚠ **它不再参与「谁是干净的」这件事**（2026-07-25 改设计 B）：干净集**只由 `sealed` 决定**，
 * 而入口那台科技派留下的装置是以「恒在 `sealed` 里」的形式表达的（见 `readAcephalumField`），
 * 银矿节点的临时保护则由读点并进 `AcephalumField.clean`。⇒ 结算层只认一种「干净」，
 * 没有第二套派生口径可漂（旧版的 `entryDepleted` 分支已整条删除）。
 */
export interface FieldOpts {
  /** 入口节点 id。缺省＝`map.startNodeId`（持久图请用 `entryNodeId(pmap)` 从 portals 取·口径单一）。 */
  entryNodeId?: string;
}

/** 三体型组合（SPEC §2/§3·`enemy.acephalum_legion_s/m/l`·hitsToKill 1/3/10）。 */
export interface LegionComposition {
  s: number;
  m: number;
  l: number;
}

// ============================================================
// 常量（**全部占位·待作者统一调**·[[defer-number-tuning]]·SPEC §14.2）
// ============================================================

/**
 * 再生时钟周期＝**几个移动回合**触发一次再生（SPEC §4·作者 2026-07-25 拍「每 3 个移动回合」）。
 * **战斗回合不推进**这条不需要代码：时钟只由通行层在**移动**时调 `advanceClock`，战斗期间玩家不移动
 * ⇒ 一场战斗打多久全图都不会长（SPEC §4「这条约束不需要单独实现」）。
 */
export const REGROW_EVERY_STEPS = 3;

/** 节点菌团上限的下界（最浅处）。1 ⇒ 门口那一带永远只可能长一团。**占位·待作者统一调**。 */
export const CAP_MIN = 1;
/** 节点菌团上限的上界（最深处）。**占位·待作者统一调**。 */
export const CAP_MAX = 5;

/**
 * 再生扩散除数：一次再生长回 `ceil(Σ 邻居菌团数 / 本值)` 团。4 ⇒ 典型 2–4 个邻居、各 1–5 团时
 * 每记时钟长回 1–2 团（走三步长一点，不是走三步全长回来）。**占位·待作者统一调**。
 *
 * ⚠ **改它别改「只看邻居、不看自己」这条形状**：再生量必须是**邻居**当前菌团数的函数，
 * 一旦掺进自身 count，「割点封死 ⇒ 切出去那片恒 0」就不再成立（那是整只 boss 的谜题内核·SPEC §7·由门守）。
 */
export const SPREAD_DIVISOR = 4;

// —— 三体型分布的深度阈值：**口径＝洞内相对深度**（`relativeDepth`·与 `nodeCap` 同一条·2026-08-03 改）——
//
// 为什么不是绝对米数（这一改修的就是这个 bug）：旧版写的是绝对阈值（`LARGE_ONSET_DEPTH = 200` /
// `MEDIUM_ONSET_DEPTH = 60`），而 `zone.acephalum` 的 `depthRange` 是 **[45, 85]** ⇒ 超大菌团的占比在整张图上
// 恒为 0，`enemy.acephalum_legion_l`（**全 boss 里唯一标 `role:'boss'` 的菌势单位**）一次都刷不出来，是死代码；
// 中号也几乎全平（120 seed 实测占比 2.9%、约每图 2 只）。这正是 `nodeCap` 档头早就点名的失效模式：
// 「深度窗一宽一窄会让绝对阈值要么全饱和、要么全平」。⇒ 体型分布改用与上限曲线**同一条**口径：在本洞自己的
// `[d0,d1]` 里归一化，**每个 zone 的深度带自己决定大的什么时候出现**。
//
// 副产品（也是这条口径最要紧的性质）：占比对深度窗**尺度不变**——实测 45–85m / 180–240m / 300–500m 三张洞
// 的 s/m/l 占比一模一样（50.7% / 31.9% / 17.4%）⇒ 换深度窗**不可能**意外放大某一档的密度。
// 将来作者要加**绝对**深度项（「更深的洞整体更凶」）——那条钩子仍在 `nodeCap` 档头写的那一处，别在这儿
// 另起一套绝对阈值（两套口径必漂，上面那个 bug 就是第二套口径漂出来的）。
//
// 数值仍**全部占位·待作者统一调**（[[defer-number-tuning]]·SPEC §14.2）；改它们不影响任何不变量。
/** 超大菌团（`_l`）开始出现的**洞内相对深度**（0＝洞口 / 1＝最深）。0.6 ⇒ 只在洞的下四成露面（不是一进洞就见）。 */
const LARGE_ONSET_T = 0.6;
/** 超大菌团占比达上限的洞内相对深度。1 ⇒ 只有最深的那一带吃满。 */
const LARGE_FULL_T = 1;
/** 超大菌团的占比上限（0–1·必须 <1，否则组合会把 s/m 挤空）。**占位·待作者统一调**。 */
const LARGE_FRAC_MAX = 0.5;
/** 中号菌团（`_m`）开始出现的洞内相对深度。0.15 ⇒ 门口那一带（最浅 15%）纯迷你菌团。 */
const MEDIUM_ONSET_T = 0.15;
/** 中号菌团占比达上限的洞内相对深度。 */
const MEDIUM_FULL_T = 0.85;
/** 中号菌团在「扣掉超大之后」的占比上限（0–1·必须 <1）。**占位·待作者统一调**。 */
const MEDIUM_FRAC_MAX = 0.6;

/**
 * 三体型的稳定 code id（SPEC §15 表 1·车道① `src/data/enemies/acephalum.json` 落地）。
 * 放在这里是给车道④⑥「按组合摆遭遇」用的**单一来源**，免得各处再抄一遍字面量。
 */
export const ACEPHALUM_LEGION_IDS = {
  s: 'enemy.acephalum_legion_s',
  m: 'enemy.acephalum_legion_m',
  l: 'enemy.acephalum_legion_l',
} as const;

// ============================================================
// 图基元（**不自建邻接**：复用 graph.ts 的无向口径）
// ============================================================

/**
 * 每个节点的无向邻居表。**刻意用 `hopField(map,[u],1)` 而不是另写一份邻接构建**——
 * 「`connectsTo` 视作无向边」这个口径在 `graph.ts::undirectedAdj` 里已是单一真相（声呐/割点/跳数场共用），
 * 再抄一份必然漂（同 mapshape 门「与 dev 面板共用 analyzeMap」的取舍）。代价是 O(V·(V+E))——
 * 本洞被 SPEC §7.1 卡在 15–25 节点，这点开销可以忽略，而口径漂移的代价不可忽略。
 * 邻居按 id 排序 ⇒ 遍历顺序确定（不赌对象键序）。
 */
function neighborTable(map: DiveMap): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const id of Object.keys(map.nodes)) {
    const field = hopField(map, [id], 1);
    out[id] = Object.keys(field)
      .filter((v) => field[v] === 1)
      .sort();
  }
  return out;
}

// ============================================================
// 上限曲线（越深越高·SPEC §4）
// ============================================================

/** 一张图自身的深度跨度（`nodeCap` 的归一化基准）。空图兜底成 `[0,0]`。 */
export function mapDepthSpan(map: DiveMap): { d0: number; d1: number } {
  const depths = Object.values(map.nodes).map((n) => n.depth);
  if (depths.length === 0) return { d0: 0, d1: 0 };
  return { d0: Math.min(...depths), d1: Math.max(...depths) };
}

/**
 * **洞内相对深度** `t ∈ [0,1]`（0＝本洞最浅处 / 1＝本洞最深处）——本文件所有深度曲线的**单一归一化口径**
 * （`nodeCap` 的上限曲线与 `compositionFor` 的体型分布共用它，两处各写一份必漂）。
 * 退化深度窗（`d0 === d1`）兜底成 0；窗外 clamp 到 [0,1]。纯函数·零 RNG。
 */
export function relativeDepth(depth: number, span: { d0: number; d1: number }): number {
  const range = span.d1 - span.d0;
  const t = range > 0 ? (depth - span.d0) / range : 0;
  return t < 0 ? 0 : t > 1 ? 1 : t;
}

/**
 * 节点菌团上限（SPEC §4「每节点有上限，越深上限越高」·曲线 defer）。
 *
 * **口径＝洞内相对深度**（`relativeDepth`·在本洞自己的 [d0,d1] 里归一化），不是绝对米数。为什么：本洞的
 * 深度柱归属未定（SPEC §12.2 只框到「热液 t4 或海沟 t4」），而深度窗一宽一窄会让绝对阈值要么全饱和、
 * 要么全平——相对口径下**洞内**的「越深越高」在任何深度窗里都成立，这正是玩家在一次下潜里感受得到的
 * 那条梯度。将来作者要加**绝对**深度项（「更深的洞整体更凶」）就在这里加一项，别去改结算。
 * 线性 + 就近取整（`round`）·纯函数·零 RNG。
 */
export function nodeCap(node: DiveNode, span: { d0: number; d1: number }): number {
  return CAP_MIN + Math.round(relativeDepth(node.depth, span) * (CAP_MAX - CAP_MIN));
}

// ============================================================
// 有效干净集（SPEC §6/§12.1）
// ============================================================

/**
 * **有效干净集**＝结算时被当作「恒 0 且不作邻居来源」的节点集。
 *
 * **只有一条口径：传进来的那张表**（2026-07-25 改设计 B 收口）。旧版在这里另挂了一条「入口当且仅当银
 * 未采空时也算干净」的派生分支，于是同一个概念有两个来源；现在入口那台**科技派留下的装置**以「恒在
 * `sealed` 里」表达（`readAcephalumField` 强制并入），银矿节点的临时保护由同一个读点并进
 * `AcephalumField.clean` —— 派生只发生在**一处**，结算层是纯的。
 *
 * 不存在于图上的 id 被忽略（手搭夹具 / 改图之后的陈旧记录不污染干净集）。
 */
export function effectiveCleanSet(map: DiveMap, sealed: readonly string[]): Set<string> {
  const clean = new Set<string>();
  for (const id of sealed) if (map.nodes[id]) clean.add(id);
  return clean;
}

/** 某节点当前是否「已清干净」（SPEC §5.1 推进门 / §5.2 逃跑候选门的谓词·缺席视作 0）。 */
export function isNodeClear(infestation: InfestationMap, nodeId: string): boolean {
  return (infestation[nodeId]?.count ?? 0) <= 0;
}

/**
 * **整只 boss 的完成判据**（SPEC §10「触发＝全图隔离 / 清空完成」）：`sealed ∪ 已清空` 覆盖**每一个**节点。
 *
 * 口径刻意是**并集**而不是「全部 sealed」：SPEC 原文就是这两个的并，而且「全部 sealed」在数据上不可能
 * （银矿存量的总闸门只供得起个位数台装置·SPEC §12.1，洞有 15–25 个节点）。清空而未钉住的节点在此刻同样算数——
 * 而且这个状态**是稳定的**：`regrow` 只从「非干净的邻居」取源，全图皆 0 时任何一格的再生量恒 0（见该函数
 * 性质②）。⇒ 判定为真之后不会因为玩家再走几步就自己变回假。
 *
 * 纯读·零 RNG·不改入参。判据住这里（而不是 run 层）是为了它和 `regrow` 共用同一套「什么叫干净」的定义
 * （`effectiveCleanSet`）——两处各写一份必漂。
 */
export function isFieldFullyContained(map: DiveMap, infestation: InfestationMap, clean: readonly string[]): boolean {
  const cleanSet = effectiveCleanSet(map, clean);
  return Object.keys(map.nodes).every((id) => cleanSet.has(id) || isNodeClear(infestation, id));
}

// ============================================================
// 初始分布 / 再生 / 跨潜次回满
// ============================================================

/**
 * 首次进洞的感染分布（确定性·零 RNG）。
 *
 * **口径＝除有效干净集外全部满上限**。为什么不撒随机 / 不按 seedKey 派生：SPEC §6.2 规定
 * 「未装装置的节点在潜次之间回满上限」（作者原话「都隔了一天，早超过 3 回合了」）——那么**第一次**
 * 进洞正是「隔了很多天」的极限情形，满上限才自洽；另起一套初始分布会让「首潜」与「二潜」凭空不同，
 * 玩家算不清账（SPEC §0「把 boss 从掷骰子变成算术」）。⇒ `initialInfestation` 与 `refillBetweenDives`
 * 是同一条语义的两个入口，不是两套规则。
 */
export function initialInfestation(map: DiveMap, cleanIds: readonly string[] = []): InfestationMap {
  const span = mapDepthSpan(map);
  const clean = effectiveCleanSet(map, cleanIds);
  const out: InfestationMap = {};
  for (const id of Object.keys(map.nodes).sort()) {
    const cap = nodeCap(map.nodes[id], span);
    out[id] = { count: clean.has(id) ? 0 : cap, cap };
  }
  return out;
}

/**
 * **一次再生结算**（SPEC §4·时钟每 `REGROW_EVERY_STEPS` 个移动回合触发一次）。
 *
 *   `next[u].count = clean(u) ? 0 : min(cap[u], count[u] + ceil(Σ_{v∈邻居(u), ¬clean(v)} count[v] / SPREAD_DIVISOR))`
 *
 * 三条性质是这只 boss 的地基（全部由 `playthrough-acephalum-field` 守）：
 *   ① **同时更新**：增量一律读**同一份快照**，与遍历顺序无关 ⇒ 确定性（否则同一份输入换个键序就长出不同的图）。
 *   ② **只看邻居、不看自己**：`count=0` 且邻居全干净 ⇒ 恒 0。⇒ 把割点 seal 掉、再把它切出去那片清空，
 *      那片就**永远**回不来——这就是 SPEC §7 的谜题内核。
 *   ③ **干净节点既不长也不供**：`clean` 集里的节点强制 0，且**被排除在任何节点的邻居求和之外**（SPEC §4 明写）。
 *
 * 入参不被修改；返回新表。`infestation` 里缺席的节点按「count 0 / cap 现算」兜底（图长出新节点时不崩）。
 */
export function regrow(map: DiveMap, infestation: InfestationMap, cleanIds: readonly string[]): InfestationMap {
  const span = mapDepthSpan(map);
  const clean = effectiveCleanSet(map, cleanIds);
  const nbrs = neighborTable(map);
  const capOf = (id: string): number => infestation[id]?.cap ?? nodeCap(map.nodes[id], span);
  const countOf = (id: string): number => infestation[id]?.count ?? 0;

  const out: InfestationMap = {};
  for (const id of Object.keys(map.nodes).sort()) {
    const cap = capOf(id);
    if (clean.has(id)) {
      out[id] = { count: 0, cap };
      continue;
    }
    let source = 0;
    for (const v of nbrs[id] ?? []) {
      if (clean.has(v)) continue; // 干净节点不作再生来源（SPEC §4）
      source += countOf(v);
    }
    const grown = countOf(id) + Math.ceil(source / SPREAD_DIVISOR);
    out[id] = { count: Math.min(cap, Math.max(0, grown)), cap };
  }
  return out;
}

/**
 * 移动时钟推进一格（SPEC §4·**单位＝移动回合**）。传**当前**计数、拿**推进后**的计数与「这一步是否触发再生」。
 *
 *   `const { steps, fires } = advanceClock(run.acephalumSteps ?? 0);`
 *   `run.acephalumSteps = steps; if (fires) 写回 regrow(...)`
 *
 * 恰好每 `REGROW_EVERY_STEPS` 步触发一次（第 3/6/9… 步）。纯函数·零 RNG·**通行层只在移动时调它**
 * ⇒ 「战斗回合不推进再生时钟」自动成立（SPEC §4·别再为此另加规则）。
 */
export function advanceClock(steps: number): { steps: number; fires: boolean } {
  const next = Math.max(0, Math.floor(steps)) + 1;
  return { steps: next, fires: next % REGROW_EVERY_STEPS === 0 };
}

/**
 * **「再走几步它就长回来」**——移动时钟的读数侧（`advanceClock` 的逆问句·2026-08-03 加）。
 * 返回 `1..REGROW_EVERY_STEPS`：值为 `k` 就是「再走 `k` 步触发下一记再生」，**恒 ≥1**（0 步没有意义：
 * 刚触发完的那一刻，下一次仍在整整一个周期之后）。
 *
 * —— 为什么它必须住在 engine ——
 * SPEC §4 的整只 boss 靠「玩家算得清账」立命，而 `run.acephalumSteps` 在 UI 里此前是**零匹配**的
 * （只有 playthrough 脚本读得到）⇒ 玩家只能自己数步。要把它显示出来，周期算术必须留在这一侧：
 * `REGROW_EVERY_STEPS` 是本文件的单一来源，UI 抄一份字面量 3 就是第二套口径（也过不了 `engine ↛ ui`
 * 那条边界门的精神·quirk #95）。UI 只渲染这个数。
 *
 * 与 `advanceClock` 严格互逆（由门守）：`stepsUntilRegrow(s) === 1  ⟺  advanceClock(s).fires`。
 * 纯函数·零 RNG。
 */
export function stepsUntilRegrow(steps: number): number {
  const cur = Math.max(0, Math.floor(steps));
  return REGROW_EVERY_STEPS - (cur % REGROW_EVERY_STEPS);
}

/**
 * 跨潜次结转（SPEC §6.2）：**已装装置的节点保持干净（棘轮·玩家的投资不蒸发）；其余全部回满上限**
 * （作者原话「都隔了一天，早超过 3 回合了」）。⇒ 反复短潜白嫖磨掉整个洞的路径被堵死，装置数是唯一不蒸发的东西。
 * 入口（那台科技派留下的装置）与未采空的银矿节点同样保持 0——它们在传进来的干净集里。入参不被修改；返回新表。
 *
 * ⚠ **通关之后不该再调它**（改设计 B·作者 2026-07-25）：`flag.acephalum_cleared` 之后洞里不再长菌，
 * 这个洞变成一张安全的资源图。短路点在 `acephalum-run.ts::applyAcephalumBetweenDives`（那里读得到 profile）。
 */
export function refillBetweenDives(
  map: DiveMap,
  infestation: InfestationMap,
  cleanIds: readonly string[],
): InfestationMap {
  const span = mapDepthSpan(map);
  const clean = effectiveCleanSet(map, cleanIds);
  const out: InfestationMap = {};
  for (const id of Object.keys(map.nodes).sort()) {
    const cap = infestation[id]?.cap ?? nodeCap(map.nodes[id], span);
    out[id] = { count: clean.has(id) ? 0 : cap, cap };
  }
  return out;
}

// ============================================================
// 结局（SPEC §10·作者 2026-07-25 已拍「要做」·触发/路由归 acephalum-run.ts）
// ============================================================

/**
 * 结局事件 id（`src/data/events/acephalum.json`·**必须**在 `zones.ts::EVENT_DB` 里注册·quirk #260）。
 * 内容＝「一路清到最后一间，它被压缩成一团，**第一次表现出个体性——因为只剩一团了，它被迫成为一个『它』**」；
 * 与 The Warren 互为镜像（女王＝一个自我被压成纯功能；菌势＝一堆功能被逼出一个自我）。
 * **零战斗、零伤害**（SPEC §10「不需要它突然长出攻击力就能有高潮」）。
 */
export const ACEPHALUM_ENDING_EVENT_ID = 'acephalum.only_one_left';

/**
 * 「这个洞打通了」的一次性标记的**前缀**（`profile.flags`·跨存档持久）。真正落进 flags 的是
 * `acephalumClearedFlag(diveMapId)`＝`flag.acephalum_cleared.<diveMapId>`——**别直接判这个裸前缀**。
 *
 * **刻意不是 `story.*`**：`story.` 前缀的 flag 要在 `engine/story.ts` 登记、要被主线链消费，而 #300 把主线
 * 整个白板删了 —— 在空白板上替作者铺一条主线 beat 正是 quirk #258 点名要避免的事（`poi.anchor.warren` /
 * `poi.anchor.scarlet_tyrant` 同样只用普通占位 flag、不带 story 块）。本 flag 当前的**唯一消费者是它自己**
 * （守「结局只放一次」）；将来主线要认这场胜利，另起一个 `story.*` 由那时的节拍事件置位即可，别改这个。
 */
export const ACEPHALUM_CLEARED_FLAG = 'flag.acephalum_cleared';

/**
 * **每张图各一个**通关标记（2026-07-25 复审收口）。
 *
 * 为什么不能是全局单 flag：置位与消费的**判据粒度不一样**——置位看的是「这张持久图 `sealed ∪ 已清空`
 * 覆盖全图」（zone 级），消费的却是 `profile.flags`（存档级）。只要将来再建**第二个** `mapShape:'acephalum'`
 * 的洞（SPEC §12.2 明写落点未定、深度柱归属待拍 ⇒ 这不是假想），玩家一进去就是**开局即已通关态**：
 * 满图菌但跨潜次不回满、同一潜内再生时钟也不结算（见 `acephalum-run.ts::AcephalumContext.cleared`），
 * 结局也不会再放。那是一条**静默**地雷（没有任何门会红），而现在改只是一个字符串拼接。
 *
 * 形状＝`flag.acephalum_cleared.<diveMapId>`（`diveMapId` 就是 `PersistentDiveMap.id`／`run.diveMapId`，
 * 如 `sea.acephalum`）。仍是普通 flag、仍不是 `story.*`（前缀档头那条理由不变）。
 */
export function acephalumClearedFlag(diveMapId: string): string {
  return `${ACEPHALUM_CLEARED_FLAG}.${diveMapId}`;
}

// ============================================================
// 体型组合（把「菌团数 N」摊成 s/m/l·SPEC §3/§14.2）
// ============================================================

/**
 * FNV-1a → [0,1)。**不是 RNG**：同一个 nodeId 永远给同一个数（确定性 tiebreak·见 `compositionFor`）。
 * 哈希本体 2026-09-02 收口到 rng.ts::hashString（与旧内联版逐字节等价）；**归一化留在这里**：`h / 2^32`——
 * ⚠ 与 sonar.ts 的同名 hash01（`(h % 100000) / 100000`）归一化不同，两边各守各的，别互换（组合快照钉着）。
 */
function hash01(s: string): number {
  return hashString(s) / 4294967296;
}

/**
 * **洞内相对深度** → 某体型的占比（onset 以浅为 0·full 以深为 max·中间线性）。
 * 入参 `t` / `onsetT` / `fullT` 全是 `relativeDepth` 那把尺子上的数（0–1），**不是米**（见常量区档头）。
 */
function sizeFrac(t: number, onsetT: number, fullT: number, max: number): number {
  if (fullT <= onsetT) return t >= fullT ? max : 0;
  const u = (t - onsetT) / (fullT - onsetT);
  return (u < 0 ? 0 : u > 1 ? 1 : u) * max;
}

/** `x` 的确定性取整：整数部分 + 「小数部分 > 该节点的固定阈值」时进一（无 RNG·同 nodeId 恒同结果）。 */
function quantize(x: number, threshold: number): number {
  const floor = Math.floor(x);
  return floor + (x - floor > threshold ? 1 : 0);
}

/**
 * 把节点上的**菌团数 N** 确定性地摊成三体型组合（SPEC §2「菌团＝可战斗单位」⇒ N 个菌团＝ N 个单位，
 * 体型决定各自要挨几刀：1/3/10）。**越深越可能出大的**（SPEC §14.2 列的「三体型在各深度的分布」）。
 *
 * 算法：先按**洞内相对深度**算出 `l` 的占比 → 取整；剩下的同样按相对深度算 `m` 的占比 → 取整；余下全是 `s`。
 * 取整的小数部分用 **nodeId 的固定哈希**当阈值（不是 RNG）——同一个节点永远给同一种组合，
 * 但不同节点不会整齐划一，于是同一张图上有「贵的房间」和「便宜的房间」而玩家仍算得清账（SPEC §0）。
 * 恒等式 `s + m + l === count` 由构造保证（由门守）。
 *
 * ⚠ **`span` 是必填的**（`mapDepthSpan(map)`·2026-08-03 起）：体型分布的深度阈值是**本洞里的相对位置**，
 * 不是绝对米数——理由与那次修的死代码见常量区档头。做成必填参数而不是可选兜底，是为了让 typecheck
 * 把每一个调用点都逼着交出它所在的那张图的跨度（可选兜底＝第二套口径＝必漂）。
 *
 * ⚠ 占比曲线与阈值**全是占位**（[[defer-number-tuning]]）；调它们不影响任何不变量。
 */
export function compositionFor(
  nodeId: string,
  count: number,
  depth: number,
  span: { d0: number; d1: number },
): LegionComposition {
  if (!Number.isFinite(count) || count <= 0) return { s: 0, m: 0, l: 0 };
  const n = Math.floor(count);
  const t = relativeDepth(depth, span);
  const l = quantize(n * sizeFrac(t, LARGE_ONSET_T, LARGE_FULL_T, LARGE_FRAC_MAX), hash01(`${nodeId}#l`));
  const rest = n - l;
  const m = quantize(rest * sizeFrac(t, MEDIUM_ONSET_T, MEDIUM_FULL_T, MEDIUM_FRAC_MAX), hash01(`${nodeId}#m`));
  return { s: rest - m, m, l };
}

/** 组合 → 敌人 id 列表（大→小·车道④⑥ 摆遭遇时直接用·id 单一来源见 `ACEPHALUM_LEGION_IDS`）。 */
export function compositionEnemyIds(comp: LegionComposition): string[] {
  const out: string[] = [];
  for (let i = 0; i < comp.l; i++) out.push(ACEPHALUM_LEGION_IDS.l);
  for (let i = 0; i < comp.m; i++) out.push(ACEPHALUM_LEGION_IDS.m);
  for (let i = 0; i < comp.s; i++) out.push(ACEPHALUM_LEGION_IDS.s);
  return out;
}

// ============================================================
// 动态遭遇（SPEC §5.1「目标节点有菌 → 自动进入战斗」·构造归本文件·触发/回写归通行层④）
// ============================================================

/**
 * 动态遭遇 id 前缀。这洞里的遭遇**不进 `COMBAT_ENCOUNTERS` 静态表**——一个节点上摆什么，是
 * 「该节点此刻的菌团数 + 深度」的函数（§5.1/§14.2），随玩家步数每 3 步变一次，写不成 JSON。
 *
 * **id 里编进 nodeId 是刻意的**：它是战斗结束时「该把 0 / 存活数写回哪个节点」的**唯一凭据**
 * （`CombatState.encounterId` 是战斗态里唯一跟着走的字符串）。靠 `run.currentNodeId` 反推会在
 * 「战斗中位移」（逃跑落点·§5.2.1）后指错节点；靠 zone 判定会把这洞里将来别的遭遇（事件战斗）
 * 误判成菌团而把节点清零。⇒ **前缀 + nodeId ＝ 回写的判据**，见 `acephalumEncounterNodeId`。
 */
export const ACEPHALUM_ENCOUNTER_PREFIX = 'combat.acephalum_node.';

/** 反解：这是不是一场菌团遭遇？是则给出它所在的节点 id（回写用），否则 null（别碰）。 */
export function acephalumEncounterNodeId(encounterId: string | undefined): string | null {
  if (!encounterId || !encounterId.startsWith(ACEPHALUM_ENCOUNTER_PREFIX)) return null;
  const nodeId = encounterId.slice(ACEPHALUM_ENCOUNTER_PREFIX.length);
  return nodeId.length > 0 ? nodeId : null;
}

/**
 * 某节点当前的菌团遭遇（`count` 团按 `compositionFor` 摊成 s/m/l·SPEC §2/§3·`span`＝`mapDepthSpan(map)`，
 * 体型按**洞内相对深度**分档·见 `compositionFor` 档头）。`count<=0` ⇒ null
 * ＝**这节点已经清干净了，不该开战**（调用方据此 fall through 到原有到站路由）。
 *
 * `showIntro:false`——它不还手、也不需要一段过场（SPEC §1.2「它对你没有敌意」）；每进一个节点弹一次
 * 确认屏会把 15–25 个节点的洞变成 15–25 次点确认。`introText` 仍给（诚实报**规模**：进了战斗屏，
 * 玩家本来就看得见几只、各几格 —— 声呐的「只报感染不报规模」是**远看**的分辨率限制·SPEC §8，
 * 不是站在它面前还看不清）。纯函数·零 RNG·不读 GameState。
 */
export function buildAcephalumEncounter(
  nodeId: string,
  count: number,
  depth: number,
  span: { d0: number; d1: number },
): CombatEncounterDef | null {
  const comp = compositionFor(nodeId, count, depth, span);
  const members = compositionEnemyIds(comp).map((defId) => ({ defId }));
  if (members.length === 0) return null;
  return {
    id: `${ACEPHALUM_ENCOUNTER_PREFIX}${nodeId}`,
    party: { members },
    showIntro: false,
    introText: '灯圈里全是它——贴着壁、堵着口，缓慢地起伏。它不朝你来。',
  };
}

// ============================================================
// 逃跑落点（SPEC §5.2.1·决策纯函数归本文件·回写归通行层）
// ============================================================

/**
 * 战斗脱离后的落点（SPEC §5.2.1·作者 2026-07-25 定）。候选集＝**当前节点的已清理相邻节点**
 * （未清理的一律不在候选里 ⇒ 逃跑**永远不能**把玩家带进未清理的节点·防「一路逃到最深处拿完回报再逃回来」）。
 * 干净集里的节点（已装装置 / 入口那台预置装置 / 银未采空的矿点）恒满足「已清理」。候选集内按序取：
 *   1. **来时的那个节点**（`prevNodeId`·可能已经长回来了 ⇒ 自动落到第 2 条·这正是「退路会长回来」在逃跑侧的样子）；
 *   2. **离入口更近**（到入口跳数最小者·复用 `hopField`）；
 *   3. **随机**（前两条并列时的 tiebreak·rng 可注入 ⇒ scenario 钉得死·同 `advanceQueenRelocation` 房规）。
 * 一个候选都没有 → 返回 `null`（＝ SPEC §5.2「被堵住·无法逃跑」）。**这不是锁死**：菌团不攻击，
 * 打完当前这场永远可行（SPEC §5.4）。
 */
export function fleeLandingNode(
  map: DiveMap,
  infestation: InfestationMap,
  currentNodeId: string,
  prevNodeId: string | undefined,
  cleanIds: readonly string[] = [],
  opts: FieldOpts = {},
  rng: () => number = Math.random,
): string | null {
  const clean = effectiveCleanSet(map, cleanIds);
  const nbrs = neighborTable(map)[currentNodeId] ?? [];
  const candidates = nbrs.filter((v) => clean.has(v) || isNodeClear(infestation, v));
  if (candidates.length === 0) return null;
  if (prevNodeId && candidates.includes(prevNodeId)) return prevNodeId;

  const entry = opts.entryNodeId ?? map.startNodeId;
  const toEntry = hopField(map, [entry]);
  let best = Infinity;
  for (const v of candidates) best = Math.min(best, toEntry[v] ?? Infinity);
  const tied = candidates.filter((v) => (toEntry[v] ?? Infinity) === best);
  if (tied.length === 1) return tied[0];
  return tied[Math.min(tied.length - 1, Math.floor(rng() * tied.length))];
}

// ============================================================
// 持久层接线（`PersistentDiveMap` 的兄弟字段·SPEC §11.2/§14.3⑤）
// ============================================================

/**
 * 一张持久图的入口节点 id（SPEC §5.2.1「入口节点来源＝`portals` 里的入口门户」）。
 * `portals` 里第一个 `kind==='entrance'`；没有就退回 `map.startNodeId`（scenario/手搭图不必造 portals）。
 */
export function entryNodeId(pmap: PersistentDiveMap): string {
  return pmap.portals.find((p) => p.kind === 'entrance')?.nodeId ?? pmap.map.startNodeId;
}

/**
 * **银矿节点的稳定 id**（`mapgen-acephalum.ts` 给入口的那个相邻节点起这个名字·单一来源在这儿）。
 * 手搭夹具图不必用它——`silverNodeId` 有确定性兜底（同 `entryNodeId` 的 portals→startNodeId 房规）。
 */
export const SILVER_NODE_ID = 'a.silver';

/**
 * **银矿节点＝入口的相邻节点**（SPEC §12.1·2026-07-25 改设计 B：矿从入口挪到第二个节点）。
 *
 * 取法两段，与 `entryNodeId` 同一房规：**认 mapgen 钉下的稳定 id**（`SILVER_NODE_ID`·当且仅当它真的
 * 是入口的邻居），否则退回**入口邻居里 id 最小者**（排序 ⇒ 确定性·手搭夹具图与将来换生成器都取得到）。
 * 入口没有邻居（退化图）⇒ null ＝ 这张图没有矿点，采矿动词整条消失。
 *
 * ⚠ 为什么必须是**入口的邻居**而不是任意节点：SPEC §12.1 那条决策要「顺路就能采」才成立
 * （第一潜纯侦察也走得到）；同时它离出口只有一步 ⇒ 采空之后长出来的那一格是**你天天要路过的那一格**，
 * 「你的开采让洞变难」才有体感。
 */
export function silverNodeId(map: DiveMap, entry: string): string | null {
  if (!map.nodes[entry]) return null;
  const field = hopField(map, [entry], 1);
  const nbrs = Object.keys(field)
    .filter((v) => field[v] === 1)
    .sort();
  if (nbrs.length === 0) return null;
  return nbrs.includes(SILVER_NODE_ID) ? SILVER_NODE_ID : nbrs[0];
}

/** 一张持久图的场态读取口径（感染态 + 隔离态 + 干净集 + 矿点）——所有读点走这里，别各处抄 `?? 默认`。 */
export interface AcephalumField {
  infestation: InfestationMap;
  /**
   * **隔离态**（含**入口那台预置装置**）。UI 的「已钉住」标记与安装幂等判定读它。
   * 玩家花掉的每一台都在这里，入口那台也在——它们在结算上无差别，区别只在于入口那台不是玩家买的。
   */
  sealed: string[];
  /**
   * **结算用干净集**＝`sealed` ∪（银矿节点·当且仅当银未采空）。`regrow` / `refillBetweenDives` /
   * `isFieldFullyContained` / `fleeLandingNode` 一律传它，**别传 `sealed`**——传错的症状是「矿还没采完的
   * 那一格照样长菌」，两条门（field §A3 / device §5）会当场变红。
   */
  clean: string[];
  /** 入口节点 id（那台科技派留下的装置所在处·恒在 `sealed` 里）。 */
  entryNodeId: string;
  /** 银矿节点 id（入口的相邻节点·null＝这张图没有矿点）。 */
  silverNodeId: string | null;
  /** 银矿是否已采空（派生自 `silverNoduleTaken`·不另存布尔 ⇒ 不可能漂）。 */
  silverDepleted: boolean;
  /** 逃跑落点用（只剩 `entryNodeId` 一项·见 `FieldOpts`）。 */
  opts: FieldOpts;
}

/**
 * **读取侧 `?? 默认` 兜底的单点**（quirk #99 纯加字段的代价收口在这里·同 `hydrateGameState` 的思路），
 * 也是**唯一一处**做派生的地方（`clean` 的两条来源都在这儿并起来，结算层因此是纯的）。
 *
 *   - `sealed`：**强制并入入口**（＝科技派之前留下、还在运转的那台抑菌装置·作者 2026-07-25 改设计 B）。
 *     刻意是「强制并入」而不是「首次写入的默认值」：入口恒干净是**不变量**，不该由一份可能被写坏的
 *     存档字段来兜底。它**不消耗玩家的任何一台装置**（`installInhibitor` 从来没在这儿扣过东西）。
 *   - `clean`：`sealed` ∪ 银矿节点（当且仅当未采空）。银矿那半是**会消失的**保护，故不落进 `sealed`
 *     ——落进去就得在采空那一刻把它删掉，而 `sealed` 是只增不减的棘轮。
 *   - `infestation` 缺席 ⇒ 现算 `initialInfestation(map, clean)`（＝「这洞你还没进过」）。
 *
 * **纯读·不改 `pmap`**。
 */
export function readAcephalumField(pmap: PersistentDiveMap): AcephalumField {
  const entry = entryNodeId(pmap);
  const silver = silverNodeId(pmap.map, entry);
  const silverDepleted = silverNoduleRemaining(pmap) <= 0;
  const sealed = [...new Set([entry, ...(pmap.sealed ?? [])])].sort();
  const clean = silver && !silverDepleted ? [...new Set([...sealed, silver])].sort() : sealed;
  return {
    infestation: pmap.infestation ?? initialInfestation(pmap.map, clean),
    sealed,
    clean,
    entryNodeId: entry,
    silverNodeId: silver,
    silverDepleted,
    opts: { entryNodeId: entry },
  };
}

/**
 * **就地**把缺省场态种进持久图（`PersistentDiveMap` 档头写明「运行时突变机制在此就地改写」——
 * 本 boss 是这条的第一个用例·SPEC §14.3⑤）。通行层在开潜解析到这张图时调一次，之后读点直读。
 * 幂等。**只碰 `infestation` / `sealed` 两个兄弟字段，绝不改写 `map`**（那是首次生成即冻结的·
 * 感染态另开字段正是为了不与 `explored`/`portals` 纠缠）。
 *
 * `sealed` 用赋值而不是 `??=`：读点会把入口强制并进来，落盘一次让存档自描述（看存档就知道门口钉着一台）。
 */
export function ensureAcephalumField(pmap: PersistentDiveMap): AcephalumField {
  const field = readAcephalumField(pmap);
  pmap.infestation ??= field.infestation;
  pmap.sealed = field.sealed;
  return readAcephalumField(pmap);
}

/**
 * **装置层（车道⑤）的写门**：把一个节点永久隔离（SPEC §6「抑菌装置＝真血条」·跨潜次棘轮）。
 * 本文件唯一会**就地改写** `pmap` 的导出——装置安装是一次真实的世界状态变更，收口在这一处
 * （别在别处 `pmap.sealed.push(...)`，那会绕开「同时把该节点清零」这半条语义）。
 * 幂等：已 sealed 直接返回 false（**入口恒在 `sealed` 里** ⇒ 在门口调它恒 false·那台装置是白送的、
 * 不许玩家再往上叠一台）。银矿未采空时**不必**也**不应**用它（那格此刻是派生的干净·见 `readAcephalumField`）。
 * 返回是否真的发生了变更（供调用方决定要不要扣装置 / 记日志）。
 */
export function sealNode(pmap: PersistentDiveMap, nodeId: string): boolean {
  if (!pmap.map.nodes[nodeId]) return false;
  const field = ensureAcephalumField(pmap);
  if (field.sealed.includes(nodeId)) return false;
  pmap.sealed = [...field.sealed, nodeId].sort();
  pmap.infestation = { ...field.infestation, [nodeId]: { ...field.infestation[nodeId], count: 0 } };
  return true;
}

// ============================================================
// 银矿节点 + 解锁链（SPEC §12.1·**整只 boss 的经济学**·车道⑤·2026-07-25 改设计 B 矿点从入口挪到第二节点）
// ============================================================

/**
 * 抑菌装置的道具 id（`src/data/items.json`·SPEC §6）。放在这儿是给「安装 action / 组装 / 门」用的
 * **单一来源**——同 `ACEPHALUM_LEGION_IDS` 的理由：别让同一个字面量散在四个文件里各抄一遍。
 */
export const ACEPHALUM_INHIBITOR_ITEM_ID = 'item.acephalum_inhibitor';

/**
 * 银矿节点的产物（SPEC §12.1 的**银质结核**·`item.silver_nodule`）。原来的占位 `item.vent_sulfide`
 * 已退役——2026-07-25 改设计 A 把银真建进了 `items.json`（T4·`structural`·Mira 收不了 ⇒ 买不穿闸门）。
 *
 * ⚠ **改这一行必须重生 economy 图**：`node scripts/emit-economy-graph.mjs --write`，否则
 * `check-economy-graph` 红；**改这个常量的名字**还要同步 `scripts/lib/economy-dag.mjs` 的
 * `ENGINE_SOURCES`（那门会明确报出来，不会静默）。
 *
 * ⚠ **它必须与 `LEGION_DROP_ITEM_ID` 是两件不同的料**——原因见后者档头（v0 曾一度同为硫化矿，
 * 那会让「银存量＝装置总数的唯一闸门」当场塌掉·SPEC §12.1 的经济学内核）。由
 * `playthrough-acephalum-device` §6 守。
 */
export const SILVER_NODULE_ITEM_ID = 'item.silver_nodule';

/**
 * **抑菌装置图纸**的道具 id（`src/data/items.json`·2026-07-25 改设计 A/B 的**解锁链第一段**）。
 * 洞口那台还在运转的装置上取下的图 → 回港找 Otto 谈一次 → 组装台上才出现「抑菌装置」这一条。
 *
 * ⚠ **别在洞内侧手写 `setFlag`**：`items.json` 的 `story.setsFlag` 已挂 `flag.acephalum_blueprint`，
 * 由 `engine/state.ts::acquireIntoProfile` 单点兑现（不论从哪条路拿到都置位·sticky·幂等）。
 * 洞内侧要做的只有一件事：让那次调查**把这件道具发给玩家**。
 */
export const ACEPHALUM_BLUEPRINT_ITEM_ID = 'item.acephalum_blueprint';

/** 图纸入袋后置下的里程碑 flag（**引擎不写它**·见上·这里只是给可用性判定读的单一来源）。 */
export const ACEPHALUM_BLUEPRINT_FLAG = 'flag.acephalum_blueprint';

/**
 * **入口那台装置的调查事件 id**（`src/data/events/acephalum.json`·必须注册进 `zones.ts::EVENT_DB`·quirk #260）。
 * 调查一次 → 拿到图纸（事件的 `outcome.loot` 发·flag 由 `acquireIntoProfile` 自动置）。
 * ⇒ **第一潜必然是纯侦察**（没有图纸就没有 Otto 那段对话，没那段对话就一台装置都造不出来）——这是有意的。
 */
export const ACEPHALUM_DEVICE_EVENT_ID = 'acephalum.entry_device';

/**
 * **菌团掉落的那件料**（SPEC §6.1「清掉的菌团身上取料，回港组装成装置」）——占位＝**锰结核**
 * （`item.manganese_nodule`·T2·`structural`·现有材料·**不新建**）。
 *
 * 为什么是它：黏菌把水里的金属一层层沉在体内、凿开菌团能取出黑色的球状结核，这在现实里站得住
 * （深海锰结核本就是微生物介导沉积的产物），而该材料现有的描述「比看起来沉…也许不是本地长的」
 * 恰好配得上一个来路可疑的产地。它在库里此前**没有任何消费者**（只有一个图标），拿来当洞内料
 * 不会扰动任何既有建造账单（`check-build-material-theming` / `check-economy-reachability` 零影响）。
 *
 * ⚠ **它与 `SILVER_NODULE_ITEM_ID` 必须是两件不同的料**，这不是洁癖，是 SPEC §12.1 的经济学内核：
 * 抑菌装置的配方＝「**菌团料 ×1 ＋ 银质结核 ×1 ＋ 金币**」（SPEC §6.1「洞内材料 + **另需银结核**」）。菌团料
 * **随洞再生、要多少有多少**（走三步就长回来）⇒ 它天然不是闸门；银**存量有限、采一次少一次、
 * 采空后那一格就被占据**（§12.1）⇒ 它才是「玩家总共造得出几台装置」的唯一闸门。v0 一度让两者同为
 * `item.vent_sulfide`（车道① 与车道⑤ 各自挑了同一个占位 id），于是磨菌团也能无限攒料、闸门形同虚设。
 * 现已拆成两件（2026-07-25·车道⑥ 修）。
 */
export const LEGION_DROP_ITEM_ID = 'item.manganese_nodule';

/**
 * 银矿节点的**总存量**（单位＝矿块·SPEC §12.1「存量有限、可被采空」）。
 *
 * ⚠ **这个数就是「玩家总共能造几台装置」**（SPEC §14.2 点名的那一项）：改设计 A 之后配方是
 * **1 块银 / 台**（`items.json::item.acephalum_inhibitor.assembleCost`）⇒ **可造台数 ≡ 银存量**，
 * 中间再没有第二个隐性除数。
 *
 * **8 是这么定的**（占位·**待作者统一调**·[[defer-number-tuning]]）：
 *   - mapgen 实测全图约 8 个割点，其中**真瓶颈 3–5 个**（`playthrough-acephalum-mapgen` 守的那一档）
 *     ⇒ 解开 SPEC §7 那道题的**必需开销 3–5 台**；
 *   - **+1**：银采空之后那一格会被占据，想把它钉回去要一台（这正是 §12.1 的反馈回路，得付得起）；
 *   - **+2 余量**：允许玩家钉错一两次、或为退路多买一扇门（SPEC §7「装置同时是退路保险」）。
 *   ⇒ 3–5 ＋1 ＋2 落在 **6–8**，取上界 8：够解题、够容错，而**远不够**把 15–25 个节点全钉死
 *   （否则「这次带的 k 台装哪 k 个」的取舍当场消失）。
 *   另有一条硬约束：它必须 **> 单潜次背得下的台数**（`floor(15kg / 4kg) = 3`），否则「多潜几次攒装置」
 *   这条循环不成立——由 `playthrough-acephalum-device` §6 守。
 */
export const SILVER_NODULE_TOTAL = 8;

/**
 * **单次采集量**（一次「凿」拿走几块 ＝ 几台装置的份）。`SILVER_NODULE_TOTAL / 本值` ＝采空需要凿几次
 * （当前 8/2 = 4 次）。刻意 >1 且 <总量：一次性全给就没有「这趟多凿一次、还是留住那块不长东西的地皮」
 * 的决策（SPEC §12.1），一次一块则把决策稀释成八次没有分量的点击。**占位·待作者统一调**。
 */
export const SILVER_NODULE_PER_HARVEST = 2;

/** 银矿的剩余存量（0 ⇒ 已采空·缺省＝一块没动过）。纯读。 */
export function silverNoduleRemaining(pmap: PersistentDiveMap): number {
  return Math.max(0, SILVER_NODULE_TOTAL - (pmap.silverNoduleTaken ?? 0));
}

/**
 * **银矿的唯一写门**（SPEC §12.1·车道⑤）：凿一次，返回**实际**拿到几块（0 ＝已经采空了）。
 *
 * 只写一个字段（`silverNoduleTaken`）——「是否采空」是它的派生（`silverNoduleRemaining(pmap) <= 0`），
 * 故结构上不可能漂成「还有余量却已采空」（旧版那对 `entryNoduleTaken`/`entryDepleted` 双字段已合并）。
 *
 * 见底那一刻发生的事**不在这里写**、而是**立刻由读点改口径**：`readAcephalumField` 不再把银矿节点
 * 并进 `clean` ⇒ 它退回普通节点（可被感染 / 可作再生来源 / 也可以花一台装置真正 seal）。
 * ⇒ 这就是 SPEC §12.1 那条反馈回路的唯一触发点：**整个洞会因为你的开采而变难**——但**出口不受影响**
 * （2026-07-25 改设计 B：入口那台科技派留下的装置一直在运转，门口永远开着）。
 *
 * 就地改写 `pmap`（同 `sealNode`·世界状态真变了）。最后一次不足额时按剩余量给（不透支、不四舍五入）。
 */
export function harvestSilverNodule(pmap: PersistentDiveMap): number {
  const remaining = silverNoduleRemaining(pmap);
  if (remaining <= 0) return 0;
  const took = Math.min(SILVER_NODULE_PER_HARVEST, remaining);
  pmap.silverNoduleTaken = (pmap.silverNoduleTaken ?? 0) + took;
  return took;
}
