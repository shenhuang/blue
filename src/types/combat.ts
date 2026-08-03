// 战斗系统类型 —— 与战斗系统 SPEC §2–§7 对齐

import type { Stat } from './state';
import type { EquipmentSlot } from './items';
import type { EnemyInstance, EnemyParty, EnemyPartyMemberDef, DamageType } from './enemies';
import type { StatusInstance, StatusKind } from './status';

/** 玩家行动定义（数据驱动） */
export interface CombatAction {
  id: string;
  name: string;
  description: string;

  /** 资源消耗 */
  costStamina: number;
  /** 额外氧气回合消耗（不含战斗基础 tick） */
  costOxygenTurns: number;

  /** 解锁条件 */
  requiresEquipment?: EquipmentSlot;
  requiresItemId?: string;
  /** 是否消耗物品 1 件（消耗品） */
  consumesItem?: boolean;
  /** 解锁该行动的等级（用于潜水刀的"刺击"等高阶动作） */
  minEquipmentLevel?: number;

  /**
   * 兜底攻击（拳脚扭打）：仅在「手里没有任何可用武器攻击」（无解锁武器 + 无弹药）时才上可见清单；
   * 有刀/斧/带弹远程时**隐藏**——避免被武器严格压制（伤更低·体/氧更贵·噪声更高）的死按钮常驻菜单。
   * 缺省 false ＝ 照常显示。判据单点见 combat.ts::hasUsableWeaponAttack（只看持有·不看体/氧）。
   * 仅影响**可见菜单**：checkActionAvailability/applyPlayerAction 不读此字段 ⇒ 直接 invoke 仍照常生效。
   */
  fallbackOnly?: boolean;

  /** 目标 */
  targeting: 'single' | 'self' | 'all_enemies';

  /** 效果（联合类型；引擎按 kind 派发） */
  effect: ActionEffect;
}

export type ActionEffect =
  | AttackEffect
  | RecoverEffect
  | FleeEffect
  | CrowdControlEffect
  | UseItemEffect;

export interface AttackEffect {
  kind: 'attack';
  damage: [number, number]; // 物理伤害区间
  damageType: DamageType;
  /**
   * 命中后给敌人附加状态（战斗系统改版 2026-07-10：空壳 frightened/distracted 已删，只留生效状态；
   * 战斗状态系统 SPEC §2.1/§2.6：kind 泛化到共享 StatusKind + 潜力值 dmgPerTurn 随实例带入）。
   */
  applyStatusOnHit?: { kind: StatusKind; turns: number; dmgPerTurn?: number };
  /** 攻击声响等级（影响增援触发） */
  noise?: number;
}

// DefendEffect（闪避减伤）已删（战斗系统改版 2026-07-10）：闪避动作下线·防御靠防御力常驻减伤。

export interface RecoverEffect {
  kind: 'recover';
  /** 属性恢复量。可缺省（无属性效果的纯"稳住呼吸"stall 动作·理智系统移除后 breathe 即此形态）——读点须 `?? {}`。 */
  deltas?: Partial<Record<Stat, number>>;
  /** 是否受攻击会打断（被打断时按 disruptPenalty 扣属性） */
  disruptable?: boolean;
  disruptPenalty?: Partial<Record<Stat, number>>;
}

export interface FleeEffect {
  kind: 'flee';
  /** 基础脱战成功概率（0–1） */
  baseChance: number;
  /** 失败时被敌人攻击的次数 */
  failExposure: number;
  /**
   * 必定成功（猎手 SPEC §4「decoy 战斗内脱战」·北极星「decoy 永远是出路」）：跳过掷骰直接脱战。
   * 烧一枚消耗品＝代价本身，故可全效（区别 §3 升级规避的守地板）。缺省 false＝旧 flee 掷骰不变。
   */
  guaranteed?: boolean;
}

export interface CrowdControlEffect {
  kind: 'crowd_control';
  /** 对所有敌人威胁度的修改 */
  threatDelta?: number;
  /** 对所有敌人附加的状态（战斗系统改版 2026-07-10：空壳 frightened/distracted 已删，只留 stunned） */
  applyStatusToAll?: { kind: 'stunned'; turns: number };
  /** 高于此威胁度的敌人会逃跑 */
  scareThreatThreshold?: number;
}

export interface UseItemEffect {
  kind: 'use_item';
  /** 引用 items.json 的 consumable.effectOnUse */
}

// PlayerStatus（evading/ambushing/panicked）已删（战斗系统改版 2026-07-10）：闪避/突袭暴击下线、其余为空壳。
// 迎战「先发制人」改由 CombatState.preemptive 承载（首回合免费行动·见下）。

/** 一次战斗的运行时状态 */
export interface CombatState {
  combatId: string;
  encounterId: string;

  /** 当前战场上的敌人 */
  enemies: EnemyInstance[];
  /** 待加入战斗的潜在敌人池（噪声阈值触发增援） */
  reinforcementPool: EnemyParty['joinRules'];

  /**
   * 玩家战斗状态（战斗状态系统 SPEC §2.1）：与 EnemyInstance.statuses 同一形状、同一结算函数
   * （settleStatusesAtTurnStart），applyPlayerAction 顶部结算。**战斗内作用域**——设计意图上不该
   * 跨战斗存在（战斗结束即随之消失·毒不出战·v1 简单默认），不 bump SAVE_VERSION。
   * 注意：`saveGame` 是整个 GameState 落盘（App.tsx 每次 state 变化都存·不区分 phase），若恰好在
   * 战斗中存档，这个字段确实会落进 localStorage——不是「真的从不序列化」，只是「不必特意迁移」。
   * 同版本旧档缺此字段时按 quirk #99 老规矩 `?? []` 兜底（读点：applyPlayerAction/enemyAttackPlayer），
   * 别为了这条 additive 字段单独 bump。
   */
  playerStatuses: StatusInstance[];

  /**
   * 首回合免费行动（战斗系统改版 2026-07-10·取代 ambushing 突袭暴击）：迎战/先发制人开战时置 true，
   * applyPlayerAction 在第一手玩家行动后**跳过一次敌人回合**并清此标（即你抢先出手、它这一下没能还击）。
   * 缺省 undefined＝普通开战（敌人照常响应）。CombatState 不入存档（战斗态不序列化）⇒ 零存档影响。
   */
  preemptive?: boolean;

  /**
   * 战场压力的进场句已经打过了（2026-08-02·D1）。压力**扣减每回合照旧**，只有那一行叙述打一次——
   * 之后由战场状态条常显（`activeEnvironmentalPressure`）。缺省 undefined＝还没打过。
   * 与 playerStatuses 同一口径的战斗内瞬态纯加字段：读点 `?? false` 兜底，不 bump SAVE_VERSION（quirk #99）。
   */
  pressureAnnounced?: boolean;

  /** 战斗已进行回合 */
  turn: number;

  /** 战斗叙事日志（这次战斗内的所有事件） */
  log: CombatLogEntry[];

  /** 战斗结束后跳转的事件 id（来自 encounter.victoryEventId） */
  victoryEventId?: string;
  /** 战斗结束后回到的节点 id（脱战后回 nodeSelect） */
  resumeNodeId: string | null;

  /**
   * 本次 flee 行动脱战成功的标记（typed flag）：
   * applyFlee 成功（掷骰过 / guaranteed）时写入，applyPlayerAction 第 5 步读取后走 finalizeFlee。
   * 日志文案由此降级回纯叙事（不再靠「脱战成功」子串判定·quirk #107 现代化）。
   */
  pendingFleeSuccess?: boolean;

  /**
   * 战斗内动态生成敌人（裂球分裂 / 女王补工蜂）的单调序号：spawn 时读 `?? 0` 起步、用完回写。
   * 取代 Date.now()+i——同毫秒多批次 spawn 必撞 instanceId（applyAttack 按 id map 更新会一击打多只
   * + React key 冲突）。缺省 0＝无 spawn 战斗形状不变（#99 守则·不 bump SAVE_VERSION）。
   */
  spawnSeq?: number;

  /**
   * 已「自行离场」的敌人 instanceId（runEnemyTurn fleeing 分支置 hp=0 离场时记录）。
   * finalizeVictory 据此跳过其战利品——#244 裁决「逃跑/吓退不给材料」：只有真被打死的敌人掉料；
   * 被玩家在其转身逃跑时砍死（hp 因攻击归零）仍算击杀、照常掉料。缺省＝无人逃走（普通战斗形状不变）。
   */
  fledInstanceIds?: string[];

  /**
   * 水鬼占据玩家尸体战斗专属：胜/逃后路由回此 DeathRecord 的 corpse subPhase，让玩家仍可打捞物品。
   * 未设（普通战斗）→ finalizeVictory/finalizeFlee 走原有路由（victoryEventId / rest）。
   */
  sourceCorpseId?: string;

  /**
   * boss 阶段索引（instanceId → 当前已触发的最高阶段索引）。
   * 缺省/不在 map 里 = -1（尚未进入任何阶段）。
   * 仅有 phases 的敌人才会有条目，普通敌人不写——零存档影响（#99 守则）。
   */
  bossPhaseIndices?: Record<string, number>;

  /**
   * 链鳗（分节实体）：本场是否「按序攻击」分节链（startCombat 从 enc.attackInOrder 写入）。
   * true ⇒ target 解析锁定最前存活节 + checkActionAvailability 拒打后节 + enemyAttackPlayer 按存活节数派生威胁。
   * 缺省/false ⇒ 无序多成员 party 逐字节不变。CombatState 不入存档（战斗态不序列化）⇒ 零存档影响。
   */
  attackInOrder?: boolean;

  /**
   * The Warren 背水一战标记（蜂群 boss SPEC §4·作者 2026-07-08 三卵室重设计）。
   * **死角是状态、不是地点**：三间卵室都是 hatchery，女王随机起于其一、被打退随机换一间，撤进第三间
   * ＝无处可退。故本标记由 startCombat 从**追猎进度**派生（`warrenHunt.roomsCleared >= WARREN_LAST_STAND_ROOMS`），
   * 不再是某个「最深房间」的静态属性（旧 `warrenRoom.isHatchery` 已废——它在三卵室下会全局为真、
   * 令女王从第一间起就不撤、储备到处只出不进，§4「前两间打不死她」当场塌掉）。
   * true ⇒ 女王 relocate 禁用（`maybeSwarmQueenRelocate`）+ 崩解取胜可落地（`maybeSwarmCollapse`）
   *        + 繁殖储备零恢复（`warrenRecoverReserve`·§15.1 净耗尽硬护栏·quirk #234）。
   * scenario/adhoc 可用 `StartCombatOptions.warrenLastStand` 直接构造（不动 roomsCleared ⇒ 产卵上限不变）。
   * 缺省 ⇒ 不写 ⇒ 逐字节不变。CombatState 不入存档（战斗态不序列化）⇒ 零存档影响。
   */
  warrenLastStand?: boolean;

  /**
   * The Warren 女王在暴露窗被巢「撤走」的标记（typed flag·sibling of pendingFleeSuccess）：
   * maybeSwarmQueenRelocate 命中阈值时置，applyPlayerAction 据此走 finalizeSwarmRelocate（房间清空·女王逃脱）。
   * 缺省 ⇒ 无 ⇒ 普通战斗逐字节不变。
   */
  pendingSwarmRelocate?: boolean;

  /**
   * The Warren 封口墙标记（蜂群 boss SPEC §5·作者 2026-07-08 三卵室追猎）：本场是她那间门口的封口墙
   * （buildWarrenArrival 构造的墙遭遇·startCombat 从 enc.warrenWall 写入）。打穿＝胜利 → finalizeVictory 置
   * run.warrenHunt.wallDown（下次到达她那间＝女王阶段遭遇·非再一道墙）。缺省 ⇒ 无 ⇒ 逐字节不变。
   */
  warrenWall?: boolean;

  /**
   * 垂帘 boss 战场态（垂帘boss SPEC §3/§5/§12.2·**仅垂帘遭遇写入**）：被杀死的功能体在若干战斗回合后
   * 重新长一个出来，等待回合数是 `f(hops)` 的纯函数（§3 第一律·唯一输入＝本节点到帘首的跳数）。
   *
   * **整队一个字段、不挂在 EnemyInstance 上**（§12.2）：一场垂帘战里「谁在排队回来」是**队级**事实，
   * 挂到每只身上会逼所有敌人都长出这几个键。缺省 `undefined` ⇒ 普通战斗里不带该字段的敌人与
   * CombatState 形状**逐字节不变**（既有 53 条 scenarios/combat/*.json baseline 零 re-bless·SPEC §13.2）。
   * 唯一写者＝ engine/combat-veil.ts（开战构造 veilCombatStateFor + 回合末结算 maybeVeilRevivalTurnEnd）。
   * 可选 additive 字段的背书＝ quirk #99（未发布期不做存档迁移·纯加字段不 bump SAVE_VERSION）；
   * 且 CombatState 本就是战斗内作用域、设计上不跨战斗存在 ⇒ 零存档影响。
   */
  veil?: {
    /** 本节点到帘首的跳数（唯一的复活时距输入·§3 第一律：不看装备/进度/难度/玩家血量）。 */
    hops: number;
    /** 待复活队列（形态不存这里·到点由 `revived[slotKey]` 现推 ⇒ 无第二份代数真相）。 */
    revivals: Array<{ slotKey: string; defId: string; turnsLeft: number }>;
    /** instanceId → 该位置的 slotKey，恒指向该位置**当前**的占用者（复活出来的是新 instance·§5）。 */
    slots: Record<string, string>;
    /**
     * slotKey → 该位置**已复活次数**（0=原始体 / 1=完整复活体 / 2=芽体 / ≥3=幼体·§5 的形态链）。
     * ⚠ **v1 之后它不再封顶**——位置永远长得回来，变的是**收不收费**（前两次扣帘首·`veilReviveCostsHelm`）。
     */
    revived: Record<string, number>;
    /**
     * **§3.2 的闩锁**：帘首 HP 掉到满血 50% 以下 ⇒ **全场永久停止复活**。
     *
     * ⚠ **必须是闩锁、不许写成实时判**（SPEC §14.1⑭·作者拍）：泳钟体在阶段二会给帘首输血（§2.3），
     * 实时判会让帘首被顶回线上时复活**重新开门**，来回振荡，玩家也读不出自己在哪个阶段。
     * 一旦置 true 就**永不回 false**（`combat-veil.ts::latchVeilPhaseTwo` 是唯一写者），
     * 且置位当回合**清空待复活队列**——「从那一刻起场上不再有东西站起来」是玩家唯一读得到的阶段分界。
     * 缺省 `undefined` ＝ 还在阶段一（也＝所有没有帘首在场的普通节点：那些格永远翻不过这道线）。
     */
    reviveHalted?: boolean;
  };
}

export interface CombatLogEntry {
  turn: number;
  actor: 'player' | 'enemy' | 'system';
  text: string;
}

/** 战斗 encounter 数据（来自 enemies/*.json 的 combatEncounters） */
export interface CombatEncounterDef {
  id: string;
  party: { members: EnemyPartyMemberDef[] };
  /** 进入战斗的过场文本 */
  introText?: string;
  /** 胜利后跳转的事件 id */
  victoryEventId?: string;
  reinforcementPool?: EnemyParty['joinRules'];
  /**
   * 高等级遭遇前序叙事（boss 设计蓝图 2026-06-21）：true + introText 有值时，enterCombat 先切到
   * pre_combat 子阶段让玩家读文案确认后再进战斗。缺省/false → 直接进战（逐字节不变）。
   * 仅 EventView 触发的 combat 走这条；猎手伏击走 startCombat 直接路径（不停顿）。
   */
  showIntro?: boolean;
  /**
   * 链鳗（分节实体·boss 设计蓝图 2026-06-21）：标记本遭遇为「按序攻击」分节链——
   * party.members 即节序（**头在末端**·index 0 = 最前节·须先死），玩家每次只能命中**最前存活节**，
   * 前节死后才解锁下一节（combat.ts target 解析 + checkActionAvailability 双层门）。
   * 缺省/false ⇒ 普通无序多成员 party（slope_patrol / spider_crabs_pair）逐字节不变——
   * 新约束**仅**对显式标 true 的遭遇生效。check-enemy-refs (c4) 验证标了的遭遇节序合法（≥2 节 + 末节带 headEnrage）。
   */
  attackInOrder?: boolean;
  /**
   * 猎手档案（猎手 SPEC §2.2 per-encounter「给现有敌打标签、不是加敌」）：该遭遇被选为猎手
   * （zone ambushEncounters → maybeSpawnStalker）时的个体差异。缺省/缺字段 → 沿用深度派生默认（逐字节不变）。
   */
  stalker?: StalkerProfile;

  // The Warren 房间标记 `warrenRoom.isHatchery` **已删**（作者 2026-07-08 三卵室重设计）：死角是**状态不是地点**，
  // 由 startCombat 从 `run.warrenHunt.roomsCleared` 派生进 `CombatState.warrenLastStand`。遭遇 def 不再承载它。
  // scenario/adhoc 要构造背水一战 → `StartCombatOptions.warrenLastStand`（见 combat.ts）。

  /**
   * The Warren 封口墙遭遇（蜂群 boss SPEC §5）：标 true ⇒ startCombat 写 CombatState.warrenWall ⇒ 打穿胜利后
   * finalizeVictory 置 run.warrenHunt.wallDown。仅 warren_wall_* 遭遇（+ buildWarrenArrival 运行时构造）带此标·缺省逐字节不变。
   */
  warrenWall?: boolean;
}

/**
 * per-encounter 猎手档案（猎手 SPEC §2.2/§5/§6/§7 多样性）。全部可选——只写差异、其余按深度派生。
 * 数据住各 enemies/*.json 的 combatEncounters；engine/stalker.ts::maybeSpawnStalker 合并。
 */
export interface StalkerProfile {
  /** 它靠什么感官锁定你（§2.2）：light / sound / both。缺省 → 深度派生（深=both·浅=sound/light 交替）。 */
  sensesBy?: 'light' | 'sound' | 'both';
  /** 主动探测（§2.2/§2.3 后期型）：searching 态会自己发探测重新咬上（T2 迷彩可规避·§3）。 */
  active?: boolean;
  /** 执着度（§6）：守窄缝口外的回合预算。执着等待者给大值（缺省 STALKER_PATIENCE）。 */
  patience?: number;
  /** 个体速率（§7 速率分布·边分数/回合）。缺省 STALKER_HSPEED。 */
  hspeed?: number;
  /** 体型覆盖（§5）：'large' 钉死大型（钻不进窄缝）/ 'small' 钉死小型（无视深度派生）。缺省 → 按深度。 */
  size?: 'small' | 'large';
  /**
   * 嗅觉覆盖（负伤 SPEC §6.1 scent 第三通道）：钉死这只猎手嗅不嗅得到血。
   * 缺省 → 按遭遇成员的 EnemyDef.scent 派生（任一成员嗅觉系即 true）。
   */
  scent?: boolean;
}
