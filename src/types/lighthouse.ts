// 灯塔基地（多基地）数据模型 + 每灯塔设施升级 —— 基建地图 SPEC §3
//
// Phase B 范围：**数据模型 + 引擎脚手架**。灯塔此刻 inert——
// 设施效果（点亮半径 reveal / 出海拉近 reach）由 Phase C 的 chart.ts/dive.ts 消费；
// 本阶段只把类型钉死 + 聚合成 LighthouseBonuses 供 Phase C 读取。

import type { UpgradeCost, MaterialCost } from './upgrades';

/**
 * 一座灯塔基地（持久，进存档）。家＝第一座灯塔（lighthouse.home，守灯人 Aldo 所在的港口）。
 * 其它灯塔是前哨，靠"修复下潜中发现的废弃灯塔"获得（Phase C）。
 */
export interface Lighthouse {
  id: string;
  name: string;
  /** 海图坐标（0–1 归一化，复用 POI 那套；港口/家在最左 mapX≈0.06） */
  mapX: number;
  mapY: number;
  /** 灯塔等级：决定点亮半径基准 + 可建哪些设施升级（reveal 由 Phase C 消费） */
  level: number;
  /** 该灯塔自己的设施升级集合（与全局随身装备升级 profile.unlockedUpgrades 分开，互不污染） */
  builtUpgrades: Set<string>;
  /** —— 以下为 Phase D（invasion/defense）预留，现在 inert（引擎不读不写、不进任何分支）—— */
  integrity?: number;
  /** 锚定的海域 region id（inert，留给 region 级 threat） */
  region?: string;
}

/**
 * 灯塔设施升级的效果。Phase C 消费（reveal/reach）；Phase B 仅由 getLighthouseBonuses 聚合。
 * 未来扩：服务型（尸体提示/自由上浮/减压）、防御型。
 */
export type LighthouseEffect =
  // —— 深水区前哨补给设施（建成即全额生效·能源容量门控已删 2026-06-21·engine/dive-start.ts 消费）——
  | { kind: 'rechargeBonus'; value: number } // 充电设施：从该前哨深入下潜时电池总量 +value
  | { kind: 'oxygenSupply'; value: number }; // 充氧设施：从该前哨深入下潜时氧气上限 +value

/** 一条灯塔设施升级定义。账单复用全局的材料＋金币双资源 UpgradeCost（Phase A）。 */
export interface LighthouseUpgradeDef {
  id: string;
  /** 在所属设施轨内的级数（1..N，同轨连续） */
  level: number;
  name: string;
  cost: UpgradeCost;
  effects: LighthouseEffect[];
  description: string;
  /** 需要灯塔达到该 level 才能建（缺省 1） */
  requiresLighthouseLevel?: number;
  /**
   * 建成时置一个 profile flag（灯塔/蛙跳重构 step ②·#125「低频声呐」设施派生深入潜点）：
   * buildAtLighthouse / devBuildAtLighthouse 建好本设施 → 把此 flag 加进 profile.flags →
   * 海图上 requiresFlags 含此 flag 的「深入 POI」随之在该灯塔揭示圈内浮现（升级即解锁·扫描即现）。
   */
  setsFlag?: string;
  /**
   * 建成时**授予**的关键道具（capstone 产出·buildAtLighthouse / devBuildAtLighthouse 应用 → addToInventory）。
   * 当前只有手写轨用得上（深度上限派生轨不授予道具·见 engine/depthTiers.ts）。
   */
  grantsItem?: MaterialCost;
}

/** 一条灯塔设施升级轨（如"信标光源"）。 */
export interface LighthouseTrack {
  id: string;
  name: string;
  description: string;
  upgrades: LighthouseUpgradeDef[];
  /** true = 只能建在家灯塔（如船坞）。建造 UI 对前哨灯塔隐藏此轨。 */
  homeOnly?: boolean;
  /** true = 只能建在 OutpostDef 支撑的深水前哨（充电/制氧等补给设施）；家/废墟灯塔隐藏。深水区 Phase 2b。 */
  outpostOnly?: boolean;
  /**
   * 只在某一座指定 id 的灯塔显示（「低频声呐」深度上限设施按宿主灯塔分流）：
   * 每座灯塔各自一条深度轨（engine/depthTiers.ts 从 data/depth_tiers.json 派生）——建造 UI 只在该灯塔露此轨。
   * 与 homeOnly/outpostOnly 并列（最具体·优先判定）。
   */
  onlyLighthouse?: string;
}

/**
 * 一座废弃灯塔的修复定义（基建地图 Phase C）。下潜中遇到 `lighthouse_ruin` 事件，
 * 付一份材料＋金币账单（复用 UpgradeCost，T2/T3 量级）即可点亮一座新灯塔。
 * 修复＝把 `result` push 进 profile.lighthouses（builtUpgrades 由引擎初始化为空 Set）。
 */
export interface LighthouseRuinDef {
  id: string;
  /** 账单：材料 ＋ 金币，复用全局双资源模型（engine/lighthouses.ts 消费）。 */
  cost: UpgradeCost;
  /** 修复成功后上线的灯塔。 */
  result: {
    id: string;
    name: string;
    mapX: number;
    mapY: number;
    level: number;
    region?: string;
  };
}

/**
 * 一个前哨建造阶段（深水区 Phase 2a 跨 run 前哨脊柱）。每个 OutpostDef 有 OUTPOST_MAX_STAGE 个阶段
 * （勘察清理 / 运来部件 / 通电点亮）。账单复用全局材料＋金币双资源；advanceOutpost 按当前阶段校验、扣料、
 * 推进一阶。进度靠 profile.flags 的阶段标记持久（半亮扛过死亡）——**不动存档形状、不需迁移**（作者 2026-06-04）。
 */
export interface OutpostStageDef {
  /** 该阶段建造选项的 UI 标签（含账单，给玩家看）。 */
  label: string;
  cost: UpgradeCost;
  /** 完成该阶段（未到点亮）的叙事。 */
  narrative?: string;
}

/**
 * 一座可分阶段建造的深水前哨（深水区 Phase 2a）。复用灯塔网——**点亮即 push 一座 Lighthouse**（沿用 Phase C
 * reveal/reach），但建造是**多阶段、跨 run 持久**（进度＝profile.flags 的 outpostStageFlag，不入 lighthouses 形状）。
 * 建到 OUTPOST_MAX_STAGE（点亮）→ promote：把 result push 进 profile.lighthouses。半亮（≥ OUTPOST_USABLE_STAGE）
 * 即可作蛙跳出潜点：缩短下一更深 band 的蛙跳预耗氧（从前哨所在 band 底起跳、而非从水面）。
 */
export interface OutpostDef {
  id: string;
  name: string;
  // 注：旧 `bandId`（蛙跳出潜 band）已删（#131 老蛙跳废弃）——前哨建满 promote 成灯塔后，能去多深由该灯塔的
  // **深度上限阶梯**决定（data/depth_tiers.json·lighthouseId 指向 result.id·2026-07-25），不再由前哨直接蛙跳。
  /**
   * **章节前哨标记**（旧名「解锁门」·#118 §10 2026-06-12）。值为 Ch1Anchor 字符串
   * （'slope'|'midwater'|'vent'；reef 由 home 灯塔覆盖不设哨站）。缺省 → 非章节前哨。
   *
   * ⚠ **2026-07-25 起它不再是建造门**（quirk #281·旧 `outpostUnlocked` 已删）：建造入口＝海图上点前哨标记
   * 直接开建造面板，门只剩材料＋金币。本字段现在的两个作用：① `isChapterOutpost` 判据（海图恒显 + dev 解锁条）；
   * ② `devUnlockChapterRegion` 顺手补的上游 beat flag（Aldo/Mira 对话 visibleIf 仍读那些 anchor flag）。
   */
  requiresAnchor?: string;
  /**
   * 同上的非锚点版（任意剧情 flag·不占用 story.ts 的 4 个 canon anchor·守 quirk #117/#118）。
   * requiresAnchor 与 requiresFlag 二选一（前者优先）；都缺省 → 非章节前哨。
   * ⚠ 同样**不再是建造门**（2026-07-25·见 requiresAnchor 注）。
   */
  requiresFlag?: string;
  /**
   * 发现门（作者 2026-06-14·区域揭示）：非章节前哨的地图标记只在此剧情 flag 置位后才现身
   * （「下潜中找到它才出现」·将来的废墟/野哨站用）。
   * ⚠ **章节前哨已不吃这条**（2026-07-25 恢复恒显·见 engine/lighthouses.ts::isOutpostDiscovered 档头）：
   * 那版发现门在 #300 白板后没有任何 setter ⇒ 四座前哨永久不可见、建造入口摸不到。
   */
  discoveredFlag?: string;
  /**
   * 水下前哨（会衰减；深水区 Phase 2b）。缺省/false = 水上或前期前哨（只增不减，如 home / ruin_north）。
   * 衰减按"自上次维护以来经过的 run 数"算（profile.outpostState），后果＝设施掉线 / 半亮回退 / 蛙跳失效，
   * 可重新 ferry 材料维护补回（engine/outposts.ts）。
   */
  submerged?: boolean;
  /** 建造阶段（索引 0 = 第一阶段；长度 = OUTPOST_MAX_STAGE）。 */
  stages: OutpostStageDef[];
  /** 点亮后 push 进 profile.lighthouses 的灯塔（复用 LighthouseRuinDef.result 形状）。 */
  result: {
    id: string;
    name: string;
    mapX: number;
    mapY: number;
    level: number;
    region?: string;
  };
}

/** lighthouse_upgrades.json 顶层结构。 */
export interface LighthouseUpgradesFile {
  tracks: LighthouseTrack[];
  /** 可修复的废弃灯塔（Phase C 修复循环；缺省空）。 */
  ruins?: LighthouseRuinDef[];
  /** 可分阶段建造的深水前哨（深水区 Phase 2a 跨 run 前哨脊柱；缺省空）。 */
  outposts?: OutpostDef[];
  /** 家灯塔定义（海图坐标 + 名/级·single source·engine/state.ts 消费）。所有 beacon 位置全在本文件＝编辑器统一读写。 */
  home?: { id: string; name: string; mapX: number; mapY: number; level: number };
}

/** 聚合某座灯塔已建设施的派生加成（Phase C 读取消费）。 */
export interface LighthouseBonuses {
  // —— 深水区前哨补给（建成即全额生效·能源容量门控已删 2026-06-21·dive-start.ts 消费）——
  /** 充电设施给的电池总量加成（深入下潜时计入随身加成）。 */
  rechargeBonus: number;
  /** 充氧设施给的氧气上限加成（深入下潜时计入随身加成）。 */
  oxygenSupply: number;
}
