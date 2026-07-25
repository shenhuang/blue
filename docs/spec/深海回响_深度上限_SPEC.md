# 深海回响 · 灯塔深度上限（潜点可达深度门）SPEC

> **状态：已实装（2026-07-25·#337）**——数据源 `src/data/depth_tiers.json` + 派生层 `src/engine/depthTiers.ts` + 海图判定 `engine/chart.ts::poiDepthGateState` + 守门 `scripts/check-depth-tiers.mjs` / `scripts/playthrough-depth-tiers.ts` 全部落地。**造价暂空**（作者拍：材料系统重做时统一补·见 `defer-number-tuning`）。
>
> **本档 supersedes 并替换 `深海回响_探深深度柱_SPEC.md`（已删）**。旧档那套「每灯塔一根柱、每档一个深度**窗口** [min,max]、19 档、级数 2/3/6/4/4」被作者 2026-07-25 整体推翻；旧机制本身也早在 #294 随机内容层拆除时删光（`depth_columns.json` + `engine/columns.ts`）。
>
> 同时**显式推翻** #297（2026-07-12·观测站重构 SPEC §7）的 D3「Ch1 = 0 深度升级、整套深度升级压缩计划归 Ch2」——深度升级回到 Ch1。

---

## 1. 理念（作者 2026-07-25 拍板）

**灯塔决定你「能不能到」这个深度；氧、氮、温度决定你「到了能待多久」。**

两轴分离是这套设计的全部要点：

- **可达轴（本档）**＝海图层的门。灯塔升级买的是「下得去」，落在**潜点是否出现在海图上**。
- **停留轴**＝潜内的连续代价。氧耗 `×(1+d/50)`、氮气饱和 `ceiling(d)=100(1−e^(−d/100))`、上浮回合 `ceil(d/5)`、警觉深度因子（25m 起爬·60m 饱和）——这些一条都不动。

推论（**别违反**）：**潜内没有任何按深度拦路的判定**。`dive-select` / `dive-move` 一行都不改，`NodeGate` 不加深度 sense。你能不能进这张图在港口就判完了；进去之后往下探多深，由氧和氮说了算。

为什么不是「一个全局深度上限」：深度上限是**每座灯塔各自一条阶梯**。灯塔是信息基建——是那盏灯把那片水的下面照出来的，不是你这个人变得能下更深。

---

## 2. 机制

### 2.1 数据（单一真相源）

`src/data/depth_tiers.json`：每座灯塔一条 `{ lighthouseId, caps: number[] }`。

- `caps[0]` ＝ 灯塔建成即有的上限（不需要任何升级）；
- `caps[i>0]` ＝ 建到第 i 级深度设施后的上限；
- `caps` **严格单调递增**（`check-depth-tiers` 硬门）；
- `caps.length === 1` ⇒ 该灯塔**不派生任何深度升级轨**（永远只有出厂那一档）。

Ch1 定案：

| 灯塔 | caps | Ch1 可达 | 备注 |
|---|---|---|---|
| 家灯塔 `lighthouse.home` | `[25]` | 25m | 不做升级——珊瑚区是浅水 on-ramp |
| 陆坡前哨 | `[50]` | 50m | 同样不做升级（第二区仍是 on-ramp 带） |
| 中层浮标 | `[50, 100, 300, 600]` | **300m** | Ch1 的主纵深区；3 档 600m 留后续章 |
| 热液井台 | `[50, 100, 300]` | **100m** | 浅而危险——**火山喷发把这一带海床顶高了**（作者）；2 档 300m 与中层对齐、留后续章 |
| 海沟前哨 | `[600]` | 600m | 建成即 600m、无升级，但这一档**只挂一个潜点**（科考站电梯入口） |

「Ch1 最多解锁到第几级」写成注解字段 `_ch1MaxTier`（当前无章节闸机制——造价暂空 ⇒ 实际都建得起来；将来的闸走**材料账单**·作者拍）。`check-depth-tiers` 只断言这个注解落在合法范围，防它自己腐烂成假话。

**区域最大深度不另立字段**：一个区的最深＝该区 owner 灯塔的 cap。`chart_regions.json` 一个深度字段都不加——避免双源。

### 2.2 派生（`src/engine/depthTiers.ts`·纯叶子）

一条 column 派生两样东西：

1. **一条 `LighthouseTrack`**：`lhtrack.depth.<short>`，`onlyLighthouse=宿主`，每级一条 `lighthouse.depth.<short>.lv<n>`，`effects: []`（纯门控）。`engine/lighthouses.ts` 加载时合并进 `TRACKS/INDEX` ⇒ `canBuildAt`（needsPrev 连建）/ `buildAtLighthouse` / `getBuiltLevelInTrack` / 建造 UI **零改**。
2. **判定**：入口深度 → 档位 → 与已建级比较 → lit / dim / hidden。

玩家可见名沿用既有设施术语 **「低频声呐」**（#131 的 rename）：它就是那台把更深的水探出来、也把路开出来的东西。

### 2.3 判定链（`engine/chart.ts`）

```
入口深度 = poi.modifier?.depthRange?.[0] ?? zone.depthRange[0]      // poiEntryDepth
档位     = 第一个 caps[i] >= 入口深度 的 i                            // depthTierForDepth
已建级   = 扫 owner 灯塔 builtUpgrades 里本轨最高级                   // depthBuiltLevel
三态     = tier<=built ? lit : tier===built+1 ? dim : hidden          // depthTierRevealState
```

插在 `poiRevealState` 的**发现门之后、月相/天气/能力门之前**（去不了那么深的点，谈潮窗和雾没有意义）。`dim` 走 `poiBlockReason` 给一句可执行的话：「太深了——先把这座灯塔的低频声呐推到 Lv.N（能引到 X 米）」。

**硬规则只有一条**：档位由**入口深度**唯一决定。作者原话——「开始位置只能更低不能更高（比如一个开始位置是 52m 的潜点，必须要解锁 1 档后才能看到）」。

### 2.4 深度区间是推荐值，不是硬边界

`caps` 之间的区间（如 50–100）只是「该档潜点大致落在哪」的推荐值，喂给 mapgen 的 `zone.depthRange`。

**向下溢出不设上限**（作者 2026-07-25 明确拍板）：一张 1 档（50–100）的图往下探到 250m 是合法的，靠氧/氮软限制。门只看入口深度。

### 2.5 fail-open（不静默锁死内容）

深度门**不参与**（放行）的四种情形：

1. POI 无 owner（owner-less 绝对坐标 lane）；
2. owner 灯塔没配阶梯；
3. 查不到入口深度（zone 缺失）；
4. **入口深度深于该灯塔最深 cap** —— 数据缺口（owner 挂错灯塔之类）。

第 ④ 种是刻意的：不静默把内容锁死，而是由 `check-depth-tiers` 报**警告**（同 `check-mainline-reachable` 对孤儿门 flag 的黄警口径），让缺口在 regress 里可见。

> **当前已知的三条**：`poi.anchor.warren`(120m) / `poi.anchor.scarlet_tyrant`(70m) / `poi.anchor.acephalum`(180m) 全部挂 `owner: lighthouse.home`（cap 25m）——它们是 #300 白板后的 boss 占位 anchor，挂 home 只因为当时没有别的灯塔可挂。**待作者定这三个 boss 各自归哪座灯塔**（定了改 owner 即可）。
>
> 这三条已登记进 `check-depth-tiers.mjs` 的 `ACKNOWLEDGED_OWNER_GAPS` 白名单（作者 2026-07-25：「这些我晚点都会做，实在不行你可以暂时关闭对应的警告」），打印成「已知待办」而**不是**静音——**名单外冒出的新违规照常报警告**；归属修好后门会反过来提示「白名单可清理」，防它变成永久遮羞布。

---

## 3. 连带拆除的两道门（同批·quirk #281）

作者原话：「置位源应该就是那个灯塔中心，点了以后进入建造界面」。为此拆掉挡在建造入口前的两道正交门（QUIRKS #126 那套）：

- **解锁门** `outpostUnlocked`（**函数已删**）：四座前哨的 `requiresFlag` 指向的 anchor flag 在 #300 白板后**没有任何 setter** ⇒ 门恒关 ⇒ 正常游玩一座都建不起来。拆后建造门只剩**材料＋金币**。
- **发现门**（`isOutpostDiscovered`）：**章节前哨恢复恒显**——它是海图上的固定地物。`discoveredFlag` / `outpostState.discovered` 两条通路对**非章节**前哨仍有效。

`requiresAnchor` / `requiresFlag` 字段**保留**，语义降级为「章节前哨标记 + dev 解锁本区要顺手补的上游 beat flag（Aldo/Mira 对话仍读）」。**别看见字段就以为还有门。**

同批修掉三个连带坑：① 海图空态从「取代整张图」改成「叠在图上方一行」（原判据 `chart.pois.length===0` 在白板后把灯塔/前哨标记连地图一起吞掉 ⇒ 建造入口摸不到）；② 海沟前哨 `mapX` 1.065 → 0.95（原坐标在图外，点不到）；③ 标记过滤与 hitTargets 两份逻辑同步。

UI 侧：`MapPopup` / `HomePopup` / `OutpostPopup` 三件套整套删除，未点亮前哨的**阶段建造**并进 `LighthouseBuildPanel`——点海图上任意灯塔中心/前哨标记，直接进同一个建造界面。面板头显示该灯塔当前的潜点深度上限（「可去 100m」），深度轨每级摊开「可去深度 50m → 100m」。

---

## 4. 守门

| 门 | 守什么 |
|---|---|
| `check-depth-tiers`（新·纯 node） | caps 严格单调 / lighthouseId 在册 / 一座灯塔最多一条 / `_ch1MaxTier` 注解合法 / 派生 id 不撞手写轨 ＋ POI owner 归属**软警告** |
| `playthrough-depth-tiers`（新） | 数据自洽、归档边界、三态、建造推进、**端到端 poiRevealState**、fail-open、「深度门不下潜内」 |
| `playthrough-lighthouse` §2c | `needsPrev` 连建 —— fixture 就是深度派生轨（#294 删深度柱后这条门控一度没 fixture） |
| `playthrough-outpost` §7/§8 | 两道门已拆的翻面断言 + promote 后带出厂深度上限 |
| `smoke-chart-ui` N/S | 前哨恒显、空态不吞图、建造面板（已点亮＝设施轨 / 未点亮＝阶段建造）、深度轨呈现 |

---

## 5. 遗留 / 待作者

1. **三个 boss 占位 anchor 的 owner 归属**（见 §2.5 警告）。
2. **造价**：深度轨 `cost` 全空 ⇒ Ch1 现在能免费建到中层 600m / 热液 300m。章节闸将来靠材料账单（`_ch1MaxTier` 是那时的对照表）。
3. **四座前哨的 anchor flag 仍是孤儿**（`story.ch1.anchor.*`）：不影响建造（门已拆），但 Aldo/Mira 的进度对话仍读它们 ⇒ 正常游玩推不动那条对话链。属 #300 主线重建的活。
4. 数值（各档米数）已是作者定案值，但内容侧还没有对应深度的潜点——**验收目前只能走 dev 面板**。
