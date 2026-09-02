// 战斗**原语层**（combat-core）——数据索引 + 状态改写 + 伤害/随机基元。战斗一族的**叶子**。
//
// 为什么有这个文件（2026-09-02·拆 combat 12 文件 import 环）：
// 此前这些原语住在 combat.ts（编排层），而 combat-mechanics / combat-warren / combat-scarlet / combat-veil /
// combat-veil-organs / combat-affixes / stalker … 每个钩子文件都回引 `./combat` 取它们，combat.ts 又 import
// 全部钩子 ⇒ Tarjan 一算，12 个文件是**一整块强连通分量**。运行期没炸只因回引都在函数体内用（模块顶层
// 互不调用·ESM 循环加载碰巧安全）——但**分层不成立**（谁在谁之上说不清），affected 选测也只能把 12 个
// 文件当一块。旧注释「顶层互不调用不入环」是误判：import 图上那就是环，只是没在加载期爆。
//
// 分层（照 mapgen 的先例：`mapgen-*` 只依赖 `mapgen-shared`、`mapgen.ts` 是编排层、零回边）：
//   combat-core.ts（本文件·原语）
//     ← combat-*.ts / stalker.ts（钩子层·各自只依赖本文件 + 叶子模块·**不回引 combat.ts**）
//       ← combat.ts（编排层·唯一 import 全部钩子的地方）
//         ← veil-arrival.ts / dive-*.ts（run 级「到站即开战」·在编排层之上）
// 本文件**只许** import types / data / state 层与非 combat 的 engine 模块；**绝不** import combat.ts 或任何
// combat-* 子模块——由 check-boundaries 规则十二「engine 内无 import 环」守（含 `import type`·分层不许类型环）。
// combat.ts 从这里 re-export 全部名字 ⇒ 外部调用方（scripts/ ui/ 其它 engine）零改动、照旧 `from './combat'`。
//
// 下面每一段都是从 combat.ts **逐字搬来**的（纯代码搬家·零行为改变·combat scenario baseline 逐字节不变）。

import type {
  GameState,
  CombatState,
  CombatAction,
  CombatLogEntry,
  CombatEncounterDef,
  EnemyDef,
  Stats,
} from '@/types';
import actionData from '@/data/actions.json';
import { ENEMY_FILE_MODULES } from '@/data/enemies/registry.generated';
import { clampStats } from './state';

// ——— 数据索引 ———

const ACTIONS: Map<string, CombatAction> = new Map();
for (const a of (actionData as { actions: CombatAction[] }).actions) ACTIONS.set(a.id, a);

// 命中率系统已删（战斗系统改版 2026-07-10·必中）：不再有 ENEMY_BASE_HIT / 负重命中折算——
// 每击必然连上，伤害由 resolveDamage(攻击力 − 防御力·下限0) 单点结算。负重仍影响体力消耗（weightStaminaMult·未删）。
// def.evasion/hitBonus/weightHitMod 三个数据字段已随 #291 全删（惰性数据轴清理·别再指望这里读它们）。

// 敌人库 SPEC 支柱三：从生成的注册表（src/data/enemies/registry.generated.ts·目录自动加载）灌入。
// 新增纯数据敌人＝丢一个 JSON + `npm run gen:enemies`，本文件零改动（registry 过期由 regress 门拦）。
const ENEMY_DEFS: Map<string, EnemyDef> = new Map();
const COMBAT_ENCOUNTERS: Map<string, CombatEncounterDef> = new Map();
for (const file of ENEMY_FILE_MODULES) {
  for (const e of (file.enemies as unknown as EnemyDef[]) ?? []) ENEMY_DEFS.set(e.id, e);
  for (const c of (file.combatEncounters as unknown as CombatEncounterDef[]) ?? []) {
    COMBAT_ENCOUNTERS.set(c.id, c);
  }
}

export function getAction(id: string): CombatAction | undefined { return ACTIONS.get(id); }
export function getEnemyDef(id: string): EnemyDef | undefined { return ENEMY_DEFS.get(id); }
export function getEncounter(id: string): CombatEncounterDef | undefined {
  return COMBAT_ENCOUNTERS.get(id);
}
export function listActions(): CombatAction[] { return [...ACTIONS.values()]; }
/** 全部已注册的 EnemyDef（顺序：JSON 文件加载顺序） */
export function listAllEnemyDefs(): EnemyDef[] { return [...ENEMY_DEFS.values()]; }
/** 全部已注册的 CombatEncounterDef（顺序：JSON 文件加载顺序） */
export function listAllEncounters(): CombatEncounterDef[] { return [...COMBAT_ENCOUNTERS.values()]; }

// ——— 工具：日志推送（主流程与 combat-mechanics 钩子共用·故 export） ———

export function pushCombatLog(state: GameState, entry: Omit<CombatLogEntry, 'turn'>): GameState {
  if (state.phase.kind !== 'combat') return state;
  const combat = state.phase.combat;
  const newLog: CombatLogEntry[] = [...combat.log, { turn: combat.turn, ...entry }];
  return {
    ...state,
    phase: { ...state.phase, combat: { ...combat, log: newLog } },
  };
}

export function setCombat(state: GameState, mutator: (c: CombatState) => CombatState): GameState {
  if (state.phase.kind !== 'combat') return state;
  return { ...state, phase: { ...state.phase, combat: mutator(state.phase.combat) } };
}

// ——— 一次玩家行动的结果形状（编排层 combat.ts 与收束钩子 combat-flee / combat-warren 共用） ———

export interface CombatTurnResult {
  state: GameState;
  outcome: 'continue' | 'victory' | 'flee' | 'defeat';
}

// ——— 数值基元：资源增减 / 随机区间 / 伤害结算 / 概率触发 ———

export function applyStatsDelta(state: GameState, deltas: Partial<Record<keyof Stats, number>>): GameState {
  if (!state.run) return state;
  let stats: Stats = { ...state.run.stats };
  for (const [k, v] of Object.entries(deltas) as [keyof Stats, number][]) {
    stats[k] = stats[k] + v;
  }
  // 上限 clamp（战斗系统改版 2026-07-10）：负伤下线后体力上限恒 run.staminaMax（无 staminaMaxDelta 折算）；生命上限＝run.hpMax。
  stats = clampStats(stats, { stamina: state.run.staminaMax, oxygen: state.run.oxygenMax, hp: state.run.hpMax });
  // dev 试玩 godMode：HP/氧气不跌破 1 ⇒ 战斗即死判定（hp<=0 / oxygen<=0）与事件 hp 伤永不致死。缺省 undefined 逐字节等价。
  if (state.run.devFlags?.godMode) {
    stats = { ...stats, hp: Math.max(1, stats.hp), oxygen: Math.max(1, stats.oxygen) };
  }
  return { ...state, run: { ...state.run, stats } };
}

export function randRange([min, max]: [number, number]): number {
  return min + Math.floor(Math.random() * (max - min + 1));
}

/**
 * 伤害结算单点（战斗系统改版 2026-07-10·作者「任何单位攻击任何单位都是这个逻辑」）：
 * 落到目标的伤害 = max(0, 攻击力 − 防御力)。**下限 0**（重甲挡弱器＝真打不动·逼换武器/找弱点）、**必中**（无命中骰）。
 * 玩家↔敌人↔敌人共用本函数（对称·可拓展）。防御力语义＝物理减伤：非物理伤（电/火）调用方传 defense=0（弱点/免疫轴另走）。
 * 纯函数·零 RNG（伤害区间的随机在调用方 randRange 已摇好·此处只做减法）。
 */
export function resolveDamage(rawAttack: number, defense: number): number {
  return Math.max(0, rawAttack - Math.max(0, defense));
}

/**
 * 概率触发（武器改装组件用）：chance 缺省 / ≥1 ⇒ 必触发且**不掷骰**（零 RNG 消耗·守既有 baseline）；
 * <1 才 Math.random() 掷一次。仅在装了 mod 的攻击里调用 ⇒ 无 mod 战斗零额外 RNG。
 */
export function rollChance(chance?: number): boolean {
  if (chance === undefined || chance >= 1) return true;
  return Math.random() < chance;
}
