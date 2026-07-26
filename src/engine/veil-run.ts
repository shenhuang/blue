// 垂帘 boss 的 **run 侧接线**（the Pallid Veil·SPEC docs/spec/深海回响_垂帘boss_SPEC.md §4/§6/§8.2/§12·车道④）
//
// 车道①（`veil.ts`）是**纯场态**：给它一张图 + 一个节点，它算出复活等待、算出逃跑该落哪儿、
// 摆出该打的那场——零 `GameState`、零副作用。车道②（`combat-veil.ts`）是**战斗内**的复活队列。
// 本文件是那两套决策与**真实一局游戏**之间的那条缝：「什么时候调、结果写回哪、在哪些动作上短路成 no-op」。
//
// —— 零回归的形状（硬要求·同 `acephalum-run.ts` 档头）——
// 每个导出的第一句都是 `veilContext(state)`，它在**非垂帘 run 上恒返回 null**（一次 zone 查表·零 RNG），
// 调用方随即原样返回入参 ⇒ 其它水域的移动 / 逃跑 / 上浮 / 战斗收束语义**逐字节不变**。
// 别把任何一条新逻辑写在这条短路之前。
//
// —— 场态住哪儿：`RunState`，**不跨潜次**（SPEC §12.4）——
// 「清空进度只到本次上浮为止」⇒ 比菌势简单一整层：**不需要** `PersistentDiveMap` 就地改写、
// **不需要** `refillBetweenDives`、**不需要**跨潜次结转钩子。整只 boss 在 run 上只占**一个**可选字段
// `run.veilCleared`（已清空节点 id·只增棘轮·`withVeilNodeCleared` 是唯一写法）。重来即从头（SPEC §11）。
//
// —— SPEC §4.4「中途逃离 ⇒ 该节点回满」是**免费**的，别去实现它 ——
// 逃跑时那一格根本没进过 `veilCleared`，而遭遇是每次到站由 `buildVeilEncounter` **现构**的
// ⇒ 下次再进来自然是满编、复活代数也从 0 起。**这条不是省事，是在保核心动词**：若允许
// 「杀两只→逃→回来→接着杀」，玩家就能把「必须在一个窗口内同时杀死」拆成几次分期付款（＝蚕食刷），
// §3 的倒计时也就失去意义了。想给它加「部分记忆」的人：那就是把蚕食刷放回来。
//
// —— 这只 boss 到底改了通行层哪几处（可枚举·共五处）——
//   ① 推进门（`veilMoveBlockReason`·SPEC §4.2）
//   ② 到站遭遇（`veilArrivalCombat`·`dive-move` 与 `dive-start` 两个调用点）
//   ③ **没有上浮门**——SPEC §8.2 是位置语义，`zone.canFreeAscend:false` + 只有外缘标 `ascent_point`
//      就是它的全部（见下方「上浮门整条已删」那段·2026-07-26 作者拍）
//   ④ 战斗收束回写（`applyVeilVictory` / `applyVeilFlee` / `veilFleeBlockedReason`）
//   ⑤ 无第五处——**没有移动时钟**（时钟挂战斗回合·车道②），这正是与菌势镜像的地方。
// ⇒ 实际只有四处（③ 是一条**刻意的空缺**，理由写在下面那段里·别照菌势把它补回来）。

import type { CombatEncounterDef, DiveNode, GameState, RunState } from '@/types';
import { getZone } from './zones';
import { startCombat } from './combat';
import { veilCombatStateFor } from './combat-veil';
import {
  VEIL_FUNCTIONAL_IDS,
  VEIL_UNIT_IDS,
  buildVeilEncounter,
  veilEncounterNodeId,
  veilFleeLandingNode,
  veilHelmNodeId,
  veilHopsToHelm,
  veilNodeCleared,
  withVeilNodeCleared,
} from './veil';

/** 本 run 的垂帘句柄（`run` + 它的图 + 帘首那一格 + 已清空集）。非垂帘 run ⇒ 拿不到。 */
export interface VeilContext {
  run: RunState;
  /** 帘首所在节点 id（`veil.ts::veilHelmNodeId`·优先认 mapgen 钉下的 `v.helm`）。 */
  helmNodeId: string;
  /** 已清空节点 id（SPEC §4.1「清空即永久」·run 级只增棘轮·缺席＝一格都没清）。 */
  cleared: readonly string[];
}

/**
 * **唯一的短路点**：本 run 是不是在帘幕里？
 *
 * 判据＝`zone.mapShape === 'veil'`（车道③ 的拓扑档位·`ZoneDef` 单一来源），**不是**「图上还有没有活的」——
 * 后者在全清之后会把整套通行语法悄悄关掉（清完最后一格，推进门与逃跑落点规则就一起消失了），
 * 而 SPEC §4 那套规则是这个地点的**恒定**属性：它在一张已经打空的图上本就恒不触发，
 * 撤掉反而会让「还没清干净的残局」失去约束（同 `acephalum-run.ts::AcephalumContext.cleared` 的同款论证）。
 *
 * ⚠ 与菌势不同，这里**不要求持久图**（`run.diveMapId`）：清空进度是 run 级的（SPEC §12.4）。
 */
export function veilContext(state: GameState): VeilContext | null {
  const run = state.run;
  if (!run || !run.map) return null;
  if (getZone(run.zoneId)?.mapShape !== 'veil') return null;
  return { run, helmNodeId: veilHelmNodeId(run.map), cleared: run.veilCleared ?? [] };
}

/** 某节点到帘首的跳数（`?? Infinity` 口径收在 `veil.ts::veilHopsToHelm`·别在别处再算一遍）。 */
function hopsAt(ctx: VeilContext, nodeId: string): number {
  return veilHopsToHelm(ctx.run.map!, nodeId, ctx.helmNodeId);
}

// ============================================================
// ① 推进门（SPEC §4.2）
// ============================================================

/**
 * 「现在还走不动」的**可读理由**（null ＝ 走得动 / 非垂帘 run）。SPEC §4.2：**推进要求当前节点清空**，
 * 清空后才能移动到任意相邻节点。**⇒ 玩家不能留着活的功能体一路冲到帘首。**
 *
 * 这是**单一谓词**：`moveToNode` 用它拒绝移动（且不扣氧不 tick——被挡不该收费），`NodeSelectView`
 * 用同一个它把出口一并置灰并给出理由（守 engine↛ui·quirk #95）。别在 UI 侧另写一份判断。
 *
 * 与菌势同款：刻意**不**校验「目标是不是相邻」——它只关心你**脚下**这一格。
 */
export function veilMoveBlockReason(state: GameState): string | null {
  const ctx = veilContext(state);
  if (!ctx) return null;
  const cur = ctx.run.currentNodeId;
  if (!cur || veilNodeCleared(ctx.cleared, cur)) return null;
  return '帘子还没断——这一片上还挂着活的东西，它们把每一条路都堵着。先清完这一格。';
}

// ============================================================
// ② 到站遭遇（SPEC §4.2「有活物则自动开战」）
// ============================================================

/** 这一格该打的那场（null ＝ 已清空 / 非垂帘 run ⇒ 调用方 fall through 到原有到站路由）。 */
export function veilArrivalEncounter(state: GameState, target: DiveNode): CombatEncounterDef | null {
  const ctx = veilContext(state);
  if (!ctx) return null;
  if (veilNodeCleared(ctx.cleared, target.id)) return null;
  return buildVeilEncounter(target.id, hopsAt(ctx, target.id));
}

/**
 * 到站开战的**单一入口**（`dive-move` 的到站分发 + `dive-start` 的起手落点各调一次·null ＝没这回事）。
 *
 * 为什么不是「返回一个 encounter、让调用方自己 `startCombat`」（＝菌势那一手）：垂帘的战斗**开局就需要
 * 一份场态**——`CombatState.veil`（跳数 + 复活位次表 + 芽区↔功能体配对），而那要在 `startCombat`
 * 造出 `EnemyInstance` **之后**才填得了。把「开战 + 补场态」收成一步 ⇒ 不存在「开了战但忘了补场态」
 * 的第二条路径（那种战斗会静默地一次都不复活，而且不报错、门也照绿）。
 *
 * 起手落点那个调用点**不是补丁，是纵深防御**（同 `acephalum-run.ts::acephalumArrivalEncounter` ②）：
 * 「到站」只在移动时发生，而下潜起手没有「到站」这件事——起手脚下有活的就得当场开战，否则那一格
 * 永远开不了战，而推进门要求脚下已清空 ⇒ 走不动 ⇒ 帘幕变砖。
 */
export function veilArrivalCombat(state: GameState, target: DiveNode): GameState | null {
  const enc = veilArrivalEncounter(state, target);
  if (!enc) return null;
  const ctx = veilContext(state);
  if (!ctx) return null;
  return attachVeilCombatState(startCombat(state, enc), hopsAt(ctx, target.id));
}

/**
 * 开战后把 `CombatState.veil` 补上（SPEC §6/§12.2）。三件事，全部在 `startCombat` 造完实例之后才做得了：
 *
 *  ① **谁可复活**：只有三类功能体（`VEIL_FUNCTIONAL_IDS`）进复活位次表。**帘首与生殖体不进**
 *     （SPEC §6：帘首死＝终局、芽区是可打的独立目标）——这条判据住这里而不是 `combat-veil.ts`，
 *     因为那一层刻意不认识数据（它只收「可复活的那些实例」）。
 *  ② **芽区↔功能体的配对**（SPEC §6「每个芽区只长一类功能体」）：第 i 个生殖体配 `VEIL_FUNCTIONAL_IDS[i]`。
 *     打掉「长捕食体的那个芽区」⇒ 捕食体不再复活。配对**按摆放顺序**而不是写进 JSON：芽区在数据上
 *     是同一个 def 的 N 份（SPEC §14.2「芽区数量 defer」），把配对钉进数据就等于把数量也钉死了。
 *  ③ **跳数**：`f(hops)` 的唯一输入（SPEC §3 第一律）。
 *
 * 非战斗相位 / 拿不到场态 ⇒ 原样返回（scenario 直呼 `startCombat` 时也安全）。
 */
export function attachVeilCombatState(state: GameState, hops: number): GameState {
  if (state.phase.kind !== 'combat') return state;
  const combat = state.phase.combat;
  const revivable = combat.enemies.filter((e) => VEIL_FUNCTIONAL_IDS.includes(e.defId));
  const veil = veilCombatStateFor(revivable, hops);
  const budZones: Record<string, string> = {};
  // ⚠ **round-robin 取模、不是下标直取**：芽区数量是 defer 的（SPEC §14.2「建议 3–4」），而功能体类数是 3。
  // 直取下标时第 4 个及以后的生殖体会配不到东西、整个掉出 `budZones` ⇒ 变成一只**打不打都无所谓**的摆设
  // （既不抑制任何一类，也不挡 §6 的崩解判定），而 SPEC §6 说的是「**全部**芽区毁掉 + 帘首死」。
  // 更糟的是它**不报错、门也不会红**——今天 VEIL_BUD_ZONE_COUNT 恰好等于类数所以看不出来，
  // 作者按 SPEC 建议把它调成 4 的那一刻就静默塌了。取模之后：多出来的芽区与某一类共用，
  // **杀光该类的全部芽区**才停止复活（见 `combat-veil.ts::suppressedDefIds` 的 every 语义）。
  combat.enemies
    .filter((e) => e.defId === VEIL_UNIT_IDS.budZone)
    .forEach((e, i) => {
      budZones[e.instanceId] = VEIL_FUNCTIONAL_IDS[i % VEIL_FUNCTIONAL_IDS.length];
    });
  return {
    ...state,
    phase: {
      ...state.phase,
      combat: { ...combat, veil: Object.keys(budZones).length ? { ...veil, budZones } : veil },
    },
  };
}

// ============================================================
// ③ 上浮门（SPEC §8.2「它挂在你和水面之间」）
// ============================================================

/**
 * **上浮门整条已删**（2026-07-26 作者拍·别再长回来）。
 *
 * 曾经这里有一个 `veilAscentBlockReason`：照菌势 `acephalumAscentBlockReason` 抄的「**脚下这一格没清干净
 * ⇒ 浮不上去**」。**那是洞穴语义，而这里是开阔水**——照抄的结果是帘幕表现得像一个只有一扇门的洞：
 * 起手落在入口就自动开战，此刻逃跑没有已清理邻居可退（§4.3 判「被堵住」）、上浮又被那条门挡住
 * ⇒ **第一场遭遇零出口**，氧不够也必须打完。SPEC §11 明写「不锁死：任何时候都能沿已清理节点退回外缘上浮」，
 * 而在第一场之前那句还不成立。
 *
 * **§8.2 要的从来是位置语义，不是清空语义**：「帘幕内不能直接上浮」——因为**头顶就是它的干管和泳钟群**，
 * 你得先横向退出帘幕才上得去。那正好就是 `zone.canFreeAscend:false` + 只有外缘节点标 `ascent_point`
 * （`ascent.ts::isZoneAscentBlocked`）已经在做的事：**在帘子底下 ⇒ 挡；退到外缘 ⇒ 放行**。
 * 外缘那一格头顶是开阔水，它上面没有帘子——那里能不能上浮与那一格打没打干净无关。
 *
 * 那条门当初想堵的「走回入口 → 自动开战 → 立刻弃战上浮」在这只身上**不是漏洞**：入口本来就是你的出口，
 * 退到那儿就是在离场，没有任何一场被跳过。真正防「终局零成本 `beginAscent`」的是**帘首住在最里面**
 * （≥3 跳·§8.1）而那些节点一个 `ascent_point` 都没有——`isZoneAscentBlocked` 单独就守得住。
 *
 * ⇒ 于是 `isCombatAscentBlocked` 在垂帘 run 上重新与 `isAscentBlocked(run)` 逐字节等价
 * （由 `playthrough-acephalum-endgame §7` 那条「boss 的门不许漏到别的 zone」反过来守）。
 */

// ============================================================
// ④ 战斗收束回写（SPEC §4.1 胜＝清空 / §4.3 逃＝落点）
// ============================================================

/** 把某节点记进 run 级清空集（只增棘轮·`withVeilNodeCleared` 是唯一写法）。 */
function markCleared(state: GameState, nodeId: string): GameState {
  if (!state.run) return state;
  return { ...state, run: { ...state.run, veilCleared: withVeilNodeCleared(state.run.veilCleared ?? [], nodeId) } };
}

/**
 * 胜利回写（SPEC §4.1 step 1）：**该节点标记 cleared**（永久·直到本次上浮）。
 * 节点来自 `encounterId`（`veilEncounterNodeId`），**不靠 `currentNodeId` 反推**——脱战会改
 * `currentNodeId`，反推必错。
 *
 * 「所有待复活条目作废」那半已经在战斗层做掉了（`combat-veil.ts::maybeVeilRevivalTurnEnd` 的 step 1），
 * 这里只落 run 级的那一半——**两边合起来才是 §4.1 的完整意思**，别把任一半挪到对面去
 * （战斗层不认识 run，run 层看不见回合末）。
 */
export function applyVeilVictory(state: GameState): GameState {
  if (state.phase.kind !== 'combat') return state;
  const nodeId = veilEncounterNodeId(state.phase.combat.encounterId);
  if (!nodeId) return state;
  if (!veilContext(state)) return state;
  return markCleared(state, nodeId);
}

/**
 * 脱战回写 + **落点位移**（SPEC §4.3/§4.4）。两件事：
 *
 *  ① **不标记 cleared** —— 你没打完就退了。于是下次再进来这一格是**满编**的（§4.4「回满」），
 *     而这条是**免费**的：遭遇每次到站现构、复活代数活在 `CombatState` 里随战斗一起消失。
 *     档头写了为什么这条必须是这样（＝蚕食刷）。
 *  ② **把玩家挪进 `veilFleeLandingNode` 选的已清理邻居**（来时节点 → 离入口更近 → 随机·§4.3）。
 *     候选集只含**已清理**的邻居 ⇒ 逃跑**永远不能**把玩家带得更深（「能退的方向永远在身后」）。
 *     候选为空在这里已不可能——`veilFleeBlockedReason` 早在行动可用性上就把「逃跑」置灰了；
 *     真撞上（脚本直呼 `applyFlee`）则原地不动，绝不越界落点。
 *
 * `rng` 可注入（同 `advanceQueenRelocation(run, rng = Math.random)` 房规）：只在「离入口同样近」并列时
 * 才被消费 ⇒ 绝大多数局面零 RNG 消耗。
 */
export function applyVeilFlee(state: GameState, rng: () => number = Math.random): GameState {
  if (state.phase.kind !== 'combat') return state;
  const nodeId = veilEncounterNodeId(state.phase.combat.encounterId);
  if (!nodeId) return state;
  const ctx = veilContext(state);
  if (!ctx) return state;
  const { run } = ctx;
  const landing = veilFleeLandingNode(run.map!, nodeId, run.prevNodeId, ctx.cleared, undefined, rng);
  const node = landing ? run.map!.nodes[landing] : undefined;
  if (!landing || !node) return state; // 被堵住：原地不动（可用性门本该已拦下）
  return {
    ...state,
    run: {
      ...run,
      currentNodeId: landing,
      prevNodeId: nodeId,
      currentDepth: node.depth,
      visitedNodeIds: [...run.visitedNodeIds, landing],
    },
  };
}

/**
 * 「逃跑」这个行动现在**不可用**的理由（null ＝ 可用 / 非垂帘 run）。SPEC §4.3：一个已清理的相邻节点
 * 都没有 → 显示**被堵住**（不是报错、不是静默失败——按钮在，灰着，写着原因）。
 *
 * ⚠ 传 `() => 0` 而不是默认 rng：本函数被 `checkActionAvailability` 调用，而后者在 UI 每次重绘时都会跑
 * （`listAvailableActions`）。这里只问「有没有候选」，不问「是哪一个」，所以必须**零 RNG 消耗**——
 * 否则渲染会污染战斗随机序列，scenario baseline 当场变得不可复现。
 */
export function veilFleeBlockedReason(state: GameState): string | null {
  if (state.phase.kind !== 'combat') return null;
  const nodeId = veilEncounterNodeId(state.phase.combat.encounterId);
  if (!nodeId) return null;
  const ctx = veilContext(state);
  if (!ctx) return null;
  const landing = veilFleeLandingNode(ctx.run.map!, nodeId, ctx.run.prevNodeId, ctx.cleared, undefined, () => 0);
  return landing ? null : '被堵住 · 无法逃跑';
}
