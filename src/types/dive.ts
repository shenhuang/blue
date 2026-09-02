// 下潜地图与节点图类型
// 对应主 SPEC §6.1 节点图生成

import type { ZoneTag } from './events';
// 持久 dive-target 解析（开阔水域持久化 SPEC §2.2）引用 POI 绑定字段形状（caveEntry/seaEntry）。
// **类型-only 循环**：chart.ts 亦 `import type` 自本文件（CaveRegion/NodeGate…）——两向皆 type-only、
// 编译期擦除、无运行时 require 环（标准做法·单一真相：绑定形状只在 ChartPoi 定义一次）。
import type { ChartPoi } from './chart';

// ============================================================
// 统一门模型（感知门 SPEC·灯/声呐 × 隐藏/锁住·2×2）—— 一个门 = 哪种感官解锁 × 不满足时怎么表现。
// 取代 #262 的 `DiveNode.dark:boolean` + 旧整潜级 `diveModifier.visibility:'clear'|'dark'`（收成一处 per-node·
// live-combine 语义见 dive-select.ts::effectiveGate/gateUnlocked）。runtime 生成·不入存档 → 干净替换。
// ============================================================

/** 哪种感官能解锁这个门（灯＝持续装备态·声呐＝一记 ping 粘住·SPEC §2.2）。 */
export type GateSense = 'lamp' | 'sonar';
/** 门不满足时的表现（SPEC §2）：locked＝看得见但不能选（多数）/ hidden＝根本不显示（伏笔岔口）。 */
export type GateMode = 'hidden' | 'locked';

/** 一个门（感知门 SPEC §2.1）。缺省（无 gate）＝普通节点：有没有灯/声呐都看得见、都能选。 */
export interface NodeGate {
  sense: GateSense;
  mode: GateMode;
  /** 作者供的「为什么这里非这感官不可」成因文案（按剧情/环境而定）·缺省用 sense 的中性兜底（LOCKED_FALLBACK）。 */
  reason?: string;
}

/** 某一 sense 的门密度配比（zone.gates 撒点规格·SPEC §6·dormant·缺省全 0⇒byte-identical）。 */
export interface GateDensity {
  /** 深档密度 0..1（占位·defer-number-tuning）。 */
  deep?: number;
  /** 中档密度 0..1。 */
  mid?: number;
  /** 浅档密度 0..1。 */
  shallow?: number;
  /** 撒到的门里判 hidden 的比例 0..1（其余为 locked·缺省 0＝全 locked）。 */
  hiddenRatio?: number;
}

/** 一个 zone 的门撒点规格（每 sense 一组密度 + hidden/locked 配比·SPEC §6）。缺省全关（dormant）。 */
export interface ZoneGates {
  lamp?: GateDensity;
  sonar?: GateDensity;
}

/**
 * 地图布局风格（**纯渲染**·决定节点图怎么"铺"·不改拓扑/深度/节点数/rng 流/存档）。**三者纵轴 Y 都＝真实深度**
 * （#92「位置即深度」·绝不脱钩·2026-06-27 作者拍），只是横轴 X 用法不同。
 * 单一来源在 `engine/mapLayout.ts`（纯渲染几何·2026-09-02 自 ui 迁入·按此分派铺点）；mapgen 只「盖章」到 DiveMap.layoutStyle 让渲染自描述。
 *  - 'vertical'（默认）：X＝同深兄弟摊开（#92 历史行为·所有不声明的 zone 走这条·逐字节不变）。
 *  - 'horizontal'：X＝进洞树距(layer)·铺宽。仅深度锁带(orientation='horizontal')的洞才呈横向条带；
 *    深度爬升的洞用它会如实呈斜（故那种洞不该横）。
 *  - 'serpentine'：X 随深度三角波左右折返＝下行 switchback（横→下降→反向横·Y 仍是真实深度）。
 *  - 'warren'：蜂群巢（三卵室三角·mapgen-warren 自带坐标）。
 * （radial / spiral 已废——它们把深度塞进半径/角度、违反「位置即深度」。）
 *
 * ⚠ **2026-07-26 分家：生成侧的那一半已搬去 `ScatterDomain`（见下）**。在那之前，上面这句「纯渲染」
 * 是**假的**：`mapgen-maze.ts` 拿 `resolveLayoutStyle(zone)` 同时选**撒点域形状**与**节点预算**
 * （非竖向 ×3），`mapgen-cave.ts` 拿它选深度模型（flat）。于是照本注释那句字面邀请（「想让某 zone 在
 * 调试器/声呐图里长成特定形状＝在这里声明一条」）给一条竖向 maze zone 加一行 `layoutStyle:'serpentine'`，
 * 会让节点数 ±50%、撒点域换形状、同 seedKey 不再同图、氧气预算与可探索时长全变——而形状门
 * （`playthrough-mapshape`）断的是形状指标的**量级**（不退化成一条线），不同规模照样绿 ⇒ **静默**。
 * 之所以一直没炸，只是因为现役声明非竖向 `layoutStyle` 的只有 `zone.serpentine_test`（QA 夹具）与
 * `zone.warren`（走自己的 mapgen、不经 maze）——**碰巧成立的代理**（同 `zoneIsOpenWater` 那次分家）。
 * 现在两根轴各归各：**渲染＝本类型**，**生成＝ `ScatterDomain`**；
 * 由 `scripts/playthrough-layoutstyle-render-only.ts` 焊死（换任一 layoutStyle 取值，图必须逐字节不变）。
 */
export type LayoutStyle = 'vertical' | 'horizontal' | 'serpentine' | 'warren';

/**
 * 撒点域形状（**纯生成**·地图2D坐标 SPEC·`engine/mapgen-scatter.ts` 消费）——一张图的点撒在**什么形状的域**里，
 * 以及由此派生的**节点预算**（域越宽 POI 越多·作者 2026-06-27）。与 `LayoutStyle` **正交**：
 * 这根轴改的是图**本身**（拓扑 / 深度 / 节点数 / rng 流 ⇒ 动它必重烤 mapgen baseline）；那根轴只改**同一张图怎么画**。
 *  - 'vertical'（默认）：竖条域·深度随行进递增（下潜图）。节点预算 ×2＝历史规模。
 *  - 'horizontal'：横条域·深度锁在 depthRange 窄带里（危险轴＝「进来太远，回得去吗」）。节点预算 ×3。
 *  - 'serpentine'：随深度左右折返的带状域（下行 switchback）。节点预算 ×3。
 * 只有**走撒点脊柱且读 zone** 的生成器认它：`mapgen-maze`（含由它派生的 `mapShape:'veil'`）与持久多口洞
 * `mapgen-cave`。`mapgen-layered` / `mapgen-acephalum` 各自硬传 'vertical'（自己的形状是设计死的·不看 zone）。
 *
 * 类型定义放在 types 而不是 `mapgen-scatter.ts`：`ZoneDef.scatterDomain` 要引用它，而 types ↛ engine。
 * 那边从这里 re-export ⇒ **仍是一处真相**；加一档 kind ⇒ `mapgen-scatter.ts::DOMAIN_ASPECT_FLOOR` 与
 * `mapgen-shared.ts::NODE_COUNT_MULTIPLIER_BY_DOMAIN` 两张穷举 `Record` 当场 tsc 红（少一个键＝类型错误·
 * 先例 `engine/zones.ts::OPEN_WATER_BY_MAP_SHAPE`）。
 */
export type ScatterDomain = 'vertical' | 'horizontal' | 'serpentine';

/**
 * 海图大区 id（单一来源 data/chart_regions.json 的 5 个 owner-anchored 区·engine/regions.ts::allRegions）。
 * 同时用于 ChartRegionDef.id（海图揭示圈）与 ZoneDef.regionId（下潜 zone 归属·地图调试工具分组用）——
 * 两处共用一个类型，防止拼写漂移。新增区先在 chart_regions.json 落数据，再在这里补一个字面量。
 */
export type ChartRegionId = 'reef' | 'slope' | 'midwater' | 'vent' | 'trench';

/** Zone 定义 —— 一个海域 */
export interface ZoneDef {
  id: string;
  name: string;
  description: string;
  /**
   * 归属大区（地图调试工具分组用·2026-07-12 scoping）。可选：深渊无锚点 zone（如 vent_trench/warren/
   * the_deep_gate）与开发测试 zone（horizontal_test）故意不填——落入调试工具的「未分区/开发测试」桶。
   * 共享入口洞穴（如 mirror_maze）只填**主入口**所在区；副入口区不在此体现（见 chart_pois.json owner）。
   * 纯 UI 分组标注，不影响 mapgen/存档/game logic。
   */
  regionId?: ChartRegionId;
  /** 节点图深度跨度 [浅, 深] */
  depthRange: [number, number];
  /** 节点图层数（每层 = 一次选择） */
  layerCount: number;
  /** 每层节点数（min, max） */
  nodesPerLayer: [number, number];
  /** 抽取事件用的 zoneTag 池（每层可不同） */
  zoneTagsByDepth: Array<{ minDepth: number; tags: ZoneTag[] }>;
  /**
   * 开阔水域「侧壁 / 峡谷」配置（#330·开阔水域 SPEC §6）。与 zoneTagsByDepth（底面轴）**正交**——
   * 这是「侧壁轴」：管峡谷墙，不是新 zoneTag。缺省 = 无墙（现状·纯 floor/floorless）。
   *  - side：墙在左 / 右 / 双侧（峡谷横截面）。
   *  - otherSide：仅 side∈{left,right} 有意义/必填——单侧墙时另一侧是 'taper'（floor 上收成缓坡封边）
   *    还是 'midwater'（无墙无底·陆架断崖式敞向蓝水）。side='both' 时不填。
   *  - material：墙面材质（MVP 仅 'rock'·留轴将来可扩珊瑚墙等）。
   * 墙几何派生不入存档（由 zone id + 节点 x 布局确定性算·守感知诚实/可复现）；加此可选字段不 bump SAVE_VERSION。
   * 合法性由 check-openwater-wall 门守（side/otherSide/material 组合·regress 会红）。
   */
  openWaterWall?: { side: 'left' | 'right' | 'both'; otherSide?: 'taper' | 'midwater'; material?: 'rock' };
  /** 解锁条件：哪些 flag 必须存在 */
  requiresFlags?: string[];
  /** MVP 阶段：教学关用 'linearScripted' 表示线性脚本下潜 */
  generation: 'random' | 'linearScripted';
  /** 线性脚本下潜的起始事件 id */
  scriptedStartEventId?: string;
  /**
   * 教学关 node 化（#221+·SPEC docs/spec/深海回响_教学关node化_SPEC.md）：把脚本 beats 钉到 layered 图的指定层首节点
   * （layer 索引 → eventId）。配了它 ⇒ 教学首潜走 layered 多节点图（与重访**共用同一布局**）而非旧单节点图；节点间靠
   * forceAscend 事件退出（玩家被 `run.ascentLocked` 锁住、只能沿单向图前进）。仅首潜生效（mapgen 按 `event_seen:scriptedStartEventId` 门控·重访不钉）。
   */
  scriptedNodeEvents?: Array<{ layer: number; eventId: string; preview?: string }>;
  /**
   * 随机图（generation='random'）的拓扑形态。与 canFreeAscend 正交：
   *  - 'layered'（默认，缺省即此）：层状 DAG——每层 2–3 节点、深度单调递增、只连下一层。
   *    旧灯塔礁 / 塌架墓园等开阔海域用这套。
   *  - 'maze'：洞穴"迷路"图——双向边的连通图，有环（绕一圈回到原点）、死路（dead-end）、
   *    多个"最深点"（局部深度极大）。入口与"洞另一头的出口"都是 ascent_point，其余内部节点
   *    在 canFreeAscend=false 时仍被 isAscentBlocked 锁住。蓝洞群用这套。
   *  - 'warren'（蜂群 boss·SPEC 深海回响_蜂群boss_SPEC §8）：确定性攻坚脊柱（entrance→安全进近→
   *    room1→wall1→room2→wall2→hatchery 死角·女王恒在深处）+ 挂在脊柱上的迷路式分支（死路/汇聚/
   *    资源袋）。脊柱硬保证 §8「外层进近 + 三内层巢室 + 最深 Hatchery 死角」；分支给探索质感。
   *    → mapgen-warren.ts。仍 canFreeAscend=false（唯 entrance 上浮）。
   *  - 'acephalum'（菌势 boss·SPEC 深海回响_菌势boss_SPEC §7.1）：**割点洞**——15–25 节点、双向连通、
   *    入口唯一（portalKind:'entrance'），拓扑硬保证「存在多个割点 + 支线整片挂在少数瓶颈上 + 最深节点
   *    到入口必经割点」。割点＝抑菌装置该装的地方（SPEC §7 的谜题动词是「切连通」而非平推）。
   *    → mapgen-acephalum.ts。配 canFreeAscend=false（SPEC §9：离洞必须走回入口门户）。
   *  - 'veil'（垂帘 boss·SPEC 深海回响_垂帘boss_SPEC §8.1·**v2 2026-07-26 按作者参考图重写**）：
   *    **分叉生长的树 + 就近织网**——帘首（`v.helm`）在图心先岔 3–4 条，每往外一环再分叉；
   *    相邻枝之间按**欧氏距离**就近补短边织出环。⚠ **不是「N 条刚性辐条」**（那版被作者当场否掉：
   *    六条直线在中心汇聚 ⇒ 中枢一眼可见、还长出横跨半图的长弦）。形状特征：边短无长弦 / 叶子是
   *    散在外圈的一节小尾巴 / **中心不靠度数认得出**（帘首度数与别处一样是 3–4）/ 中段有闭环 / 有机不规则。
   *    **深度是几何的派生量**（先撒点、再把 y 仿射成 depth ⇒ quirk #92「位置即深度」从约定变成构造），
   *    帘首落深度带中段。⚠ **环与深度没有函数关系**：环＝到帘首的跳数（复活时距的唯一输入）。
   *    原 v0「水平帘幕 / 深度近似恒定」、v1「深度随到入口跳数单调加深」（长成倒漏斗）、v1.2「六条刚性
   *    辐条」**三版全部作废**（SPEC §14.1⑧·**别长回来**）。双向连通（能退回来——SPEC §4.3 逃跑只能退进
   *    已清理的相邻节点 ⇒ 回头是核心动词）。硬保证：**入口到帘首 ≥ `veil.ts::VEIL_REVIVE_DELAY_BY_HOPS`
   *    的表长**（不是另一个旋钮）——复活等待是到帘首跳数的纯函数，≥3 跳不复活 ⇒ 外圈才是普通遭遇区、
   *    玩家才有安全集结区。
   *    ⚠ **形状类改动的验收标准是截图，不是门全绿**（前后翻过三次车）：
   *    `npm run shoot:sandbox -- --scenes veil_map --url '?editor=playtest' --click 'text=中层区,text=悬粒水柱'`。
   *    → mapgen-veil.ts。配 canFreeAscend=false（SPEC §8.2：帘幕内不能直接上浮·头顶就是它的干管；
   *    生成器侧只把**入口**标 ascent_point，其余节点一律不标）。
   * 注：mapShape 只决定拓扑；上浮语义仍由 canFreeAscend 单独控制（解耦，便于未来组合）。
   */
  mapShape?: 'layered' | 'maze' | 'warren' | 'acephalum' | 'veil';
  /**
   * 地图朝向（**拓扑上被 mapShape='maze' 与 'veil' 读**——'veil' 由 mapgen-veil.ts 在内部把它钉成
   * 'horizontal' 后再交给 maze 生成器，故 veil zone 自己填什么都不改拓扑；其余 mapShape 不读它。
   * 另：mapgen.ts **无条件**把本字段回写进 `map.orientation` 供渲染/布局层用，与 mapShape 无关）：
   *  - 'vertical'（默认）：深度随树距递增，危险轴 = 「太深了」（现有行为）。
   *  - 'horizontal'：深度锁在 depthRange 中值 ± (span/2) 小幅浮动，节点沿水平轴延伸；
   *    危险轴从「太深」换成「进来太远——回得去吗」（探索距离替代深度成为主要压力）。
   *    depthRange 在此模式下表示「基准深度 ± span/2」，而非单调下行窗口。
   */
  orientation?: 'vertical' | 'horizontal';
  /**
   * 地图布局风格（**纯渲染**·见 LayoutStyle）。缺省时兜底：
   * `layoutStyle ?? (orientation==='horizontal' ? 'horizontal' : 'vertical')`（`mapgen-shared.ts::resolveLayoutStyle`）。
   * 想让某 zone 在调试器/声呐图里长成特定形状＝在这里声明一条，别改渲染码——**这句从 2026-07-26 起才是真的**
   * （在那之前它还偷偷决定节点数与撒点域·见 LayoutStyle 档头 ⚠）。改它**不会**改图：
   * 节点数 / 拓扑 / 深度 / rng 流一个字节都不动 ⇒ 不必重烤任何 mapgen baseline。
   * 要改**图**（域形状 + 节点预算）＝ `scatterDomain`。
   */
  layoutStyle?: LayoutStyle;
  /**
   * 撒点域（**生成轴**·见 ScatterDomain）。缺省 → `mapgen-shared.ts::resolveScatterDomain`（**唯一**派生点）：
   * `orientation==='horizontal'` → 'horizontal'，否则 'vertical'。
   * ⚠ **缺省刻意不看 `layoutStyle`**（2026-07-26 两轴分家）——想要蛇行域必须在这里显式声明一行
   * （`zone.serpentine_test` 已随分家补上；那是全仓唯一真正吃到 serpentine 域的现役 zone）。
   * 动它＝动图（节点数 / 坐标 / rng 流全变）⇒ 配了 `scenarios/mapgen/*` baseline 的 zone 要连带重烤。
   */
  scatterDomain?: ScatterDomain;
  /**
   * 洞穴剖面曲线指数 k 的派生区间（仅 mapShape='maze' **且竖向/蛇行**时生效·洞型谱机制。横向口径
   * ——含 orientation='horizontal' 的 maze zone 与整个 mapShape='veil'——深度锁在窄带里，撒点脊柱
   * 一律传 k=1 忽略本字段，见 mapgen-scatter.ts::buildScatterGraph）：
   * 迷路图深度按 depth = d0 + span·frac^k 赋值（frac=树距比例），k 决定「落差发生在行进的哪一段」：
   *  - k<1：进洞先掉竖井、深处横向铺开（井+廊）
   *  - k≈1：匀速下行（旧线性剖面）
   *  - k>1：长平廊道、尽头才突然掉深坑（广中藏深）
   * 配了区间 → 每个地点（seedKey=POI/band id）由 FNV 哈希在 [min,max] 内 log-uniform 派生自己的 k
   * ＝每个洞口有固定「性格」（与 #98 同地点同图同思路·零 rng·不动任何 seed 的生成顺序）。
   * 缺省或无 seedKey → k=1＝逐字节复现旧图。显式 GenOpts.depthCurve 优先（scenario / dev 面板用）。
   * 未来更多剖面变种（虹吸/双坑…）统一在 mapgen 的曲线求值点上扩，别在别处再写深度公式。
   */
  depthCurveRange?: [number, number];
  /**
   * 是否允许在任意节点自由上浮（normal / rushed 模式）。
   *  - true（默认，开阔海域）：玩家可在任何 NodeSelect / RestView 触发 AscentView，三种模式都可用。
   *  - false（洞穴/封闭水道）：normal / rushed 必须在 ascent_point 节点才允许；其它地方只能 emergency，
   *    叙事是"凿穿洞顶"。mapgen 也会避免在中间层生成 ascent_point；末层仍保留 ascent_point 作为洞穴另一端的出口。
   */
  canFreeAscend?: boolean;
  /**
   * 「有位置的猎手」是不是这张图的属性（#318·作者 2026-07-19「有猎手的图默认都会有猎手·不能开关」）：
   * true → startDive 落 `run.huntEnabled`（唯一产者·恒定·无玩家/dev 开关）⇒ 警觉越线时走 stalker
   * 逼近路径（出现→逼近→接触伏击）而非旧瞬时伏击。需配 ambushEncounters（猎手接触触发的遭遇池同源）。
   * 缺省/false ＝无猎手图（走旧瞬时伏击 + weakHunts 浅水旁路）。旧产者 DepthBand.hunts 已随 band 删除（#294）——
   * 本字段是它的 zone 级重接。boss 地盘（warren/scarlet·各有专属追猎编排）与 baseline 测试 zone
   * （vertical_test 等·playthrough-stealth 锁旧路径）**刻意不标**。
   */
  hunts?: boolean;
  /**
   * 深水区 Phase 0b：该 zone 潜伏捕食者可用的遭遇 id 池。警觉越过阈值时 moveToNode 触发其一
   * （复用该 zone 现有的 solo encounter）。空 / 未设 → 该 zone 无主动遭遇——浅水 / 教学 zone 不设，
   * §7.5「浅水免探测压力」天然成立。
   */
  ambushEncounters?: string[];
  /**
   * Q3 浅水弱变体（猎手 SPEC §2.6「浅水小且弱」）：true → 本 zone 的**浅水段**（< ALERT_MIN_DEPTH·
   * 警觉积累不到的那段）有小概率出一只**弱猎手**（慢、单感、不躲声呐、不主动探测）。
   * 与警觉/predatorApproaches 无关（§7.5 浅水免压不破：alert 仍不积累·瞬时伏击路径不变）；
   * 缺省/false ＝浅水照旧绝对安全（逐字节不变）。数据 opt-in（dive-stalker.ts::weakStalkerStep）。
   */
  weakHunts?: boolean;
  /**
   * 弱猎手的专属遭遇池（作者 2026-06-10 拍「更小敌」·#110）：weakHunts 中奖时接触触发的战斗
   * 从这里选（幼体等「小且弱」专属遭遇）；缺省 → 回落 ambushEncounters（旧行为＝撞上成年体）。
   * 只在 weakHunts=true 的 zone 有意义。
   */
  weakHuntEncounters?: string[];
  /**
   * 感知门撒点规格（感知门 SPEC §6·取代 #262 的 `darkEligible:boolean`）：每 sense（灯/声呐）一组深度档密度 +
   * hidden/locked 配比，`sprinkleGates` 据此在候选节点（event/rest）确定性标 `node.gate`。**dormant**（所有 zone
   * 缺省不设 ⇒ 一个门都不撒·byte-identical·浅水/教学/reef 默认关）；激活＝给参与 zone 填 `gates`（内容 session）。
   * 浅水段(<DARK_MIN_DEPTH)即便配了也不撒（守「浅水绝对安全」）。见 `gateDensityForNode`。
   */
  gates?: ZoneGates;
}

/** 下潜地图（运行时生成） */
export interface DiveMap {
  zoneId: string;
  generatedAt: number;
  nodes: Record<string, DiveNode>;
  startNodeId: string;
  /** 教学关固定指向第一个事件；随机图指向第一层第一个节点 */
  /**
   * 渲染自描述（mapgen 生成时盖章·纯渲染·不入存档/不影响拓扑）：
   * 让 `deriveMapLayout` 与所有消费者（dev 面板/声呐图/猎手 blip）无需拿到 zone 就知道这张图该怎么铺。
   * 缺省（旧图/教学单节点）→ 渲染层兜底 vertical。
   */
  layoutStyle?: LayoutStyle;
  orientation?: 'vertical' | 'horizontal';
}

/** 节点 */
export interface DiveNode {
  id: string;
  layer: number;
  depth: number;
  /**
   * 真 2D 横坐标（**米**·与 depth 同单位·地图2D坐标 SPEC §1·2026-07-20 拍板）：mapgen 撒点产出（Poisson-disk
   * ①条带域 ②Gabriel∪MST 连边）。纵坐标不另存＝`depth` 本身（「位置即深度」构造保证·深水区 SPEC §13 升级）。
   * 渲染 px = x·pxPerMeter（等比）。**可选**：无 x 的图（教学单节点/warren/旧路径）走 `deriveMapLayout`
   * 派生兜底（Phase 1 重心排序）。入档（run.map）⇒ 引入时 SAVE_VERSION 18→19（#99 直接废档）。
   */
  x?: number;
  zoneTag: ZoneTag;
  /** 节点类型 */
  kind: NodeKind;
  /**
   * 事件型节点的事件 id（运行时根据池子抽取）。
   * 「单 feature 房间」(声呐与房间 SPEC §6/§7 S1) 仍走这条：到房间即自动触发＝旧行为不变。
   * 多 feature 房间用下面的 `features`，此字段留空（moveToNode 据 features 路由到房间菜单而非自动触发）。
   */
  eventId?: string;
  /**
   * 节点→战斗绑定（蜂群 boss SPEC §9·补「encounter→node 绑定缺失」）：到达该节点直接触发指定 combat
   * encounter（`CombatEncounterDef.id`），而非从 zone ambush 池随机抽。数据驱动·可复用超出 Warren（任何想把
   * 特定战斗钉到特定节点的图都能用）。moveToNode 见到它就 startCombat(该 id)（本字段落地在节点→战斗触发实装批）。
   * 与 `eventId`/`features` 互斥（一个节点要么事件房、要么钉死战斗）。缺省 undefined ⇒ 普通节点·byte-identical。
   * 蜂群图脊柱：approach/room1/wall1/room2/wall2/hatchery 各钉一枚（见 mapgen-warren.ts）。
   */
  combatEncounterId?: string;
  /**
   * 多事件房间（声呐与房间 SPEC §6「房间可含多个事件点」· §7 S1）。设了即「大房间」：
   * 到达不自动触发，而是把房内**未探**的 feature ＋ 出口一起摆成选项（enterNodeSelection），
   * 玩家逐个凑近看、每探一处付氧（dive.ts::exploreFeature），选出口走人。
   * 缺省（绝大多数房间）→ 走 `eventId` 单事件 ＝ 旧行为（向后兼容，#19 单 tag / #44/#47 loot 隔离在事件数据侧成立）。
   * run 级探索进度记在 run.activeFlags（`feat:<nodeId>:<featureId>`），不入存档形状、不 bump SAVE_VERSION。
   */
  features?: NodeFeature[];
  /** corpse 节点指向的 DeathRecord.id */
  corpseRecordId?: string;
  /** 该节点能去往下一层的节点 ids */
  connectsTo: string[];
  /** 节点选择时的简短预览文本（灯下看到的"地面真相"；被门锁住时由 dive-select 在选点时改写·感知门 SPEC §2.3） */
  preview: string;
  /** UI 提示：附近可能有尸体 */
  hasCorpseHint?: boolean;
  // 节点级声呐欺骗钩子（曾喂假回波/无回波表象）：**感知重做已删**——声呐诚实（SPEC §2.2/§3）。
  /**
   * 该节点自带的门（感知门 SPEC §2.1·取代 #262 的 `dark:boolean`）：撒点 post-pass `sprinkleGates` 在配了
   * `zone.gates` 的区按深度密度确定性标记（sense=lamp/sonar·mode=hidden/locked）。
   *   - mode='hidden'：不满足对应感官时**不显示此选项**（dive-select 过滤掉·满足才现）——伏笔式岔口。
   *   - mode='locked'：**看得见但不能选**、标「需要灯/声呐」（沿用 #221 预告语义）。
   * 与 run 级整潜门（`run.diveModifier.gate`·live-combine）正交：per-node gate 优先，缺省则落整潜门
   * （见 dive-select.ts::effectiveGate）。地标（上浮口/气穴/扎营）+ Lv.1 尸体永不撒门＝骨架永远通。缺省 undefined＝普通节点。
   */
  gate?: NodeGate;
  /**
   * 地点缝（seam·二态致命节点门·**DORMANT**）：进入声明了 seam 的节点时，若玩家不具备
   * `bypassCapability` 能力 → 视作「理智崩溃，疯狂上浮」当场致死（moveToNode 复用
   * `executeDeath(MADNESS_ASCENT_CAUSE)`·见 dive-move.ts / death.ts）。这是取代旧连续「疯掉」轴的
   * **一记二元节点门**：有能力＝安然通过、无能力＝死。**休眠**：当前 0 个节点声明 seam ⇒ 检查永不触发
   * ⇒ 运行时逐字节不变；由作者后续在图上放置（预警/铺垫电报属放置期内容·非本机制）。
   * bypassCapability 能力 id（如 'steady_mind'）走 hasCapability 双源扫描（装备+背包·同
   * events.ts::evalCondition 的 hasCapability 分支）。
   */
  seam?: { bypassCapability: string };
  /**
   * 多口持久洞（多口持久洞 SPEC §2.2）：该 ascent_point 是洞的哪类口。
   *  - 'entrance'：带 POI 的入口（可下潜起手 + 上浮）。
   *  - 'exit'：只能上浮的出口（非 POI·穿流泄流口/烟囱/塌口）。
   * 缺省（undefined）＝普通 ascent_point（单口洞的「洞另一头出口」/ 开阔海域末层上浮口）＝旧语义逐字节不变。
   * 用薄标注而非新 NodeKind：入口/出口在移动/上浮/可达性/声呐上与 ascent_point 全同，避免触动既有 kind 判据。
   */
  portalKind?: 'entrance' | 'exit';
}

/**
 * 房间内的一个「事件点」（声呐与房间 SPEC §6 S1）。一个多事件房间含 1..N 个 feature，
 * 玩家在房内逐个探索（每探付氧），各自触发自己的事件。
 */
export interface NodeFeature {
  /** 节点内唯一 id（f0/f1/f2）。run.activeFlags 用 `feat:<nodeId>:<id>` 记「已探」。 */
  id: string;
  /** 探索该 feature 触发的事件 id。 */
  eventId: string;
  /** 灯下/近处真相短标签（事件标题）——你就在房间里、灯照得到，故按 full 档真相显示。 */
  preview: string;
}

export type NodeKind =
  | 'event' // 普通事件
  | 'ascent_point' // 上浮口
  | 'rest' // 休息点（可消耗回合恢复体力）
  | 'air_pocket' // 气穴：上浮换气，恢复氧气（一次性，用过即枯）
  | 'camp' // 扎营点：消耗较多回合，恢复体力（可重复，自带氧气代价）
  | 'corpse' // 尸体回收点
  | 'shop' // 水下黑市（后期）
  | 'boss'; // 区域 BOSS

// ============================================================
// 多口持久洞（方案 B · 多口持久洞 SPEC §2）—— 一个洞 = 一张冻结进存档的持久地图 + 多口绑定
// ============================================================

/** 门户口位的区域标签（多口持久洞 SPEC §2·按 depth 分桶派生）：浅缘 / 侧翼 / 深处。 */
export type CaveRegion = 'rim' | 'flank' | 'deep';

/** 一个门户口位——入口或出口（多口持久洞 SPEC §1/§2.1）。 */
export interface CavePortal {
  /** 对应 DiveMap.nodes 里的节点 id。 */
  nodeId: string;
  /** 'entrance' 可下潜起手 + 上浮；'exit' 仅上浮（非 POI·穿流口）。 */
  kind: 'entrance' | 'exit';
  /** 该口位的绝对深度（= 节点 depth·冗余存便于按深度选口/区域偏置）。 */
  depth: number;
  /** 口位区域（rim/flank/deep·区域偏置绑定用·生成时按 depth 分桶派生）。 */
  region: CaveRegion;
}

/**
 * 一个持久 dive-target（洞 / 开阔海域）的存档记录（开阔水域持久化 SPEC §1·泛化自多口持久洞 §2.1）。首次进生成并冻结于
 * `profile.diveMaps[id]`；再进（含换口进）从这里加载＝同一空间续上次。洞穴（cave.*）与开阔持久海域（sea.*）共用一张 kind-agnostic 记录。
 * 序列化：`saveReplacer/saveReviver` 的 __map 分支（value 内含 DiveMap 纯对象 + explored:Set
 * 自底向上 revive）——零新序列化代码（同 harvestedResources 先例）。改图设计＝全局 bump 弃档（#99·无单图迁移）。
 */
export interface PersistentDiveMap {
  /** 稳定 dive-target id（= 生成 seed·= diveMaps key·= harvest 记账 key·命名空间 cave.<短名> / sea.<短名>）。 */
  id: string;
  /** 冻结的地图（首次进生成→冻结；运行时突变机制〔未来〕在此就地改写）。 */
  map: DiveMap;
  /** 曾被探明过的节点 id（跨 run 持久·驱动声呐图「已探片」预亮 + 海图认知）。 */
  explored: Set<string>;
  /** 生成时落定的入口/出口门户清单。绑定/渲染/守门读它，不必扫全图。 */
  portals: CavePortal[];
  /**
   * **感染态**（菌势 boss·SPEC 深海回响_菌势boss_SPEC §4/§11.2·车道③）：nodeId → 当前菌团数 + 该节点上限。
   * 这是 `map` 档头写的「运行时突变机制〔未来〕在此就地改写」的**第一个真用例**——但**刻意另开兄弟字段
   * 而不是改写 `map` 本身**（SPEC §14.3⑤）：`map` 是首次生成即冻结的拓扑，感染态是每潜次都在变的场，
   * 混进去会与 `explored`/`portals` 的既有语义纠缠、也会让「图是冻结的」这条不再成立。
   * 结算全部走 `engine/acephalum.ts`（纯函数·regrow/refillBetweenDives）；读点走
   * `readAcephalumField(pmap)` 单点 `?? 默认` 兜底（缺席＝这洞你还没进过 ⇒ 现算 `initialInfestation`）。
   * **纯加可选字段 ⇒ 不 bump `SAVE_VERSION`**（quirk #99）；纯 Record（**不是** Map/Set）⇒ 不碰
   * `saveReplacer/saveReviver`、JSON 原生 round-trip。非菌势洞恒缺席 ⇒ 逐字节等价旧行为。
   */
  infestation?: Record<string, InfestationCell>;
  /**
   * **隔离态**（菌势 boss·SPEC §6「抑菌装置＝真血条」·§11.2）：已装抑菌装置 ⇒ **永久干净**的节点 id 列表。
   * 语义（结算侧口径见 `engine/acephalum.ts::effectiveCleanSet`）：这些节点**永不再生**，且**不作为邻居来源**
   * 参与任何节点的再生计算 ⇒ 装在割点上就一次废掉整片再生源（SPEC §7 的谜题内核）。**跨潜次棘轮**：
   * `refillBetweenDives` 把其余节点全部回满上限，只有它们保持 0（SPEC §6.2·玩家的投资不蒸发）。
   * **唯一写门＝`engine/acephalum.ts::sealNode`**（车道⑤ 安装 action 调它·别在别处 push，会绕开「同时清零」半条语义）。
   *
   * ⚠ **入口节点恒在这张表里**（2026-07-25 改设计 B·作者拍）：洞口立着**科技派之前留下的一台抑菌装置**，
   * 它是叙事物件、不消耗玩家的任何一台 ⇒ 入口**永久恒干净**，玩家出得去的底线保证不再有任何条件。
   * 预置由读点 `engine/acephalum.ts::readAcephalumField` **强制并入**（不是「首次写入的默认值」——
   * 那样一份被写坏的存档就能把门口弄丢），`ensureAcephalumField` 顺手落盘。
   *
   * 排序后存（确定性·便于对拍）。additive·optional·`string[]` JSON 安全·不 bump `SAVE_VERSION`（#99）。
   */
  sealed?: string[];
  /**
   * **银矿节点已被采走的量**（菌势 boss·SPEC §12.1·车道⑤·2026-07-25 改设计 B 从 `entryNoduleTaken` 改名）。
   * 缺省 0 ＝一块没动过。矿点**不在入口**，而在**入口的相邻节点**（`engine/acephalum.ts::silverNodeId`）。
   *
   * 「是否已采空」**派生自本字段**（`remaining <= 0`·见 `silverNoduleRemaining` / `isSilverDepleted`），
   * 不另存布尔 ⇒ 结构上不可能漂成「还有余量却已采空」。**唯一写门＝`engine/acephalum.ts::harvestSilverNodule`**
   * （别在别处 `pmap.silverNoduleTaken = ...`）。
   *
   * 语义（SPEC §12.1 的反馈回路·改设计 B 后挂在这个节点而非入口上）：未采空 ⇒ 该节点恒干净；
   * 采空 ⇒ 它**退回普通节点**（可被感染、可作再生来源、也可以花掉一台装置被真正 `sealed`）
   * ⇒ **整个洞会因为你的开采而变难**，但**出口不受影响**（入口那台装置一直在运转）。
   * 为什么存量而不是只存布尔：一次性全给就没有「这趟多采一份、还是留住那块干净地皮」的决策，
   * 无限矿则整只 boss 没有闸门。
   * additive·optional·number JSON 安全·不 bump `SAVE_VERSION`（quirk #99）。
   */
  silverNoduleTaken?: number;
}

/**
 * 一个节点的感染态（菌势 boss·SPEC §4）：当前菌团数 `count` + 该节点上限 `cap`（越深越高·曲线 defer）。
 * 上限随感染态一起存而不是每次现算——`cap` 是「这个节点最多长多少」的**已落定事实**，存下来让
 * 存档里的场自洽（改曲线常量不会让旧档的账突然对不上；真要重算走 `initialInfestation`）。
 * 结算见 `engine/acephalum.ts`；纯对象 ⇒ JSON 原生 round-trip。
 */
export interface InfestationCell {
  count: number;
  cap: number;
}

/**
 * 一个持久 dive-target 的解析结果（开阔水域持久化 SPEC §2.2·discriminated union）。
 * `dive-start.ts::getPersistentTarget` 把一个 POI 解析成它，收口洞穴 + 开阔海域**两条持久轨**成一条
 * load-or-generate 路径——`kind` 只在「用哪个生成器 / 怎么解析起手节点」两处分派：
 *   - `'cave'`      → `generatePersistentCaveMap`（多口门户/区域/深度）+ `resolveCaveEntryNode` 挑起手节点。
 *   - `'openwater'` → `generateDiveMap`（层状 DAG·复用现有生成器·冻结原样·MVP 单入口＝`map.startNodeId`）。
 * `id`＝稳定 dive-target id（`diveMaps` key·= 生成 seed·= harvest 记账 key·命名空间 `cave.<短名>`/`sea.<短名>`）。
 * `entry`＝对应 POI 绑定字段（`caveEntry`/`seaEntry`）——门户解析细节按 `kind` 分派，持久轨（注册表/冻结/
 * overlay/写回）**同一条**。多入口＝给 `seaEntry` 补 `entryNodeId?/mouthDepth?` 并换起手解析器，不重写轨（SPEC §5·defer）。
 */
export type PersistentTarget =
  | { kind: 'cave'; id: string; entry: NonNullable<ChartPoi['caveEntry']> }
  | { kind: 'openwater'; id: string; entry: NonNullable<ChartPoi['seaEntry']> };

/**
 * 一个持久洞的生成参数（多口持久洞 SPEC §2.4·**数据驱动**·单一来源 data/caves.json·engine/caves.ts::getCave）。
 * 这组数据＝生成器的**全部**输入：「加大洞」改 sizeScale/depthRange；「这洞将来要挂很多口」调大 entrancePortals。
 * **没有任何口数/形状写死在 mapgen 代码里**——全是这张表（§5 可扩展硬要求落成机制·§7 守门）。
 */
export interface CaveGenParams {
  /** 稳定洞 id（= 生成 seed·= diveMaps key·命名空间 cave.<短名>）。 */
  caveId: string;
  /** 复用哪个 zone 的内容池/标签/敌人（事件抽取走 buildEventPool(zone)·内容仍是 zone 的）。 */
  zoneId: string;
  /** 绝对深度窗口 [浅, 深]（核心钉 d1·入口/出口散布其间·§3.3 模型 B）。 */
  depthRange: [number, number];
  /** 图规模（节点数派生·N≈2×sizeScale·沿用 maze layerCount 语义·#175）。 */
  sizeScale: number;
  /** 要预留的**入口门户**数（≥ 预期挂口数·留余量给「以后别处加口」·§3.2/§3.4）。 */
  entrancePortals: number;
  /** 要预留的**出口门户**数（≥1·从不死胡同·穿流口·§1）。 */
  exitPortals: number;
  /**
   * 入口门户的声明深度（可选·跨 beacon 洞用·如 [20,90]=reef 浅口 + vent 深口）。
   * 缺省 → 在 [d0, d0+0.55·span] 浅—中段自动均布。绑定时 POI 的 mouthDepth 反挑最近的入口门户（§2.3）。
   */
  entranceDepths?: number[];
  /** 出口门户的声明深度（可选）。缺省 → 在 [d0+0.35·span, ~d1) 中—深段自动均布。 */
  exitDepths?: number[];
  /** 深度密度剖面曲线 k 区间（沿用 #114 depthCurveRange·决定哪段深度节点多＝洞胖瘦·§3.3 模型 B）。 */
  depthCurveRange?: [number, number];
  /**
   * 穿越发现 flag（多口持久洞 SPEC §6.2·跨 beacon T3b）：设了 ⇒ 玩家**从本洞任一出口门户（portalKind:'exit'）
   * 上浮**时 engine（ascent.ts::executeAscent）置此 flag——揭示对侧口 POI（副口 anchor 的 requiresFlags 消费它·
   * 跨 beacon「一口入、对侧出」＝顺穿流·§1）。单一来源在此（caves.json）：副口 POI 的 requiresFlags 与此值
   * **同串**（check-cave-bindings 焊死漂移＝红）。缺省（单口/双口都直接可见的洞·如 cave.blue_caves）⇒ 不置任何穿越 flag。
   */
  traversalFlag?: string;
}
