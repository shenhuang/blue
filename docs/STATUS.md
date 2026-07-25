# 深海回响 · 当前实装状态

> 当前实装状态见下方各节（§1 一句话状态最权威）。完整会话历史 → [docs/archive/CHANGELOG.md](archive/CHANGELOG.md)；已知 quirk 与约定 → [docs/QUIRKS.md](QUIRKS.md)。**活数字（事件 / 敌人 / 脚本 / scenario 计数）以 `npm run handoff` 的 git 真值为准·本档不再硬抄**（防 STATUS 随内容 churn 漂移）。近期 session（新→旧）：
> **2026-07-25 深夜跨 07-26 · #338 · Ch1 四 boss 落点定案：珊瑚 / 陆坡 / 热液 / 中层——深度、`zoneTag`、owner 灯塔与相对坐标同批重算（Cowork 交互·Opus·作者逐条拍板·沙箱全量 `regress:sandbox` 100/100 绿〔build 环境跳〕·SAVE 不变(21)·新 quirk #284·code commit `7eafab6`·push 留 Mac/nightly）**：作者一句话给出四条归属，本 session 把它接到 #337 的深度门机制上。**开工前的冲突体检是最值钱的一步**：四条里**三条与 cap 冲突**，且**性质不同**——玄青(120m 挂热液)落 tier 2 而 Ch1 只建得到 lv1 ⇒ 恒 `dim`（**门按设计正常工作**，只是把 boss 推出 Ch1）；猩红(70m 挂 home cap 25) / 明黄(180m 挂陆坡 cap 50) 是**深于最深 cap ⇒ fail-open 不判**＝**这道门等于不存在**（第一版把三条统称「不可达」，当场更正）。**作者拍的四件**：菌势 §6.1b「银是深区料 ⇒ 洞该落热液或更深」**作废**（资源另行安排·「后面拿到资源再回来打」是接受的节奏）／猩红 `zoneTag` `rock`→`atoll`（丢 mine-gated 矿掉落·「未来矿物系统我会重写」）／**垂帘要 Lv.1 就能去**（中层出厂档就是 50m ⇒ 入口须落 (50,100] ⇒ `[95,115]`）／**猩红开局就能去**，未来用月相窗控制它何时出现。**我漏了一道门、作者点出来的**：**owner 灯塔在不在 `profile.lighthouses` 本身就是第一道门**（`chart.ts::isLit`·比深度门更靠前）⇒ 明黄的门是「建陆坡前哨 ＋ 发现 flag ＋ 银」，够了。落地＝三条 zone 的 `depthRange`/`zoneTag`/`regionId` + 三条 anchor 的 `owner`/相对坐标（换 owner ＝换坐标基准·**必须同批重算**）+ 白名单清空 + 银 tier 口径换理由（`tier:4` 数不动·保住「Mira 只收 T1/T2 ⇒ 银买不到」那道总闸）。**顺手实抓一处存量 bug**：`poi.anchor.scarlet_tyrant` 旧偏移距家灯塔 0.304 > 珊瑚区 radius 0.26 ⇒ **已经掉出区圈外**。**四处测试夹具 re-home**（原本都借 `poi.anchor.warren` 当「随便一个可出海 POI」·换 owner 后全红且报错离真因很远）→ 改用 owner 恒为 home 的 `poi.anchor.scarlet_tyrant`，并**把这道门焊成会红的检查**（新断言：flag 置齐但没建陆坡前哨 ⇒ POI 仍不出现）→ quirk #284。新增**名册 §5「落点单一真相」**（四行表 + 四条别再长回来），四个 boss SPEC 落点段全部指回它。**（07-26 同日续）** 作者顺手把 `zone.acephalum`「黄壁洞」→「**明黄岩窟**」（原名是四只地名里唯一三字·撑成 [色2]+[地形2]·同日先落 `石窟` 又退一格到 `岩窟`：`石窟` 带人工凿建味、这洞是天然岩体），**POI 保留「黄壁洞口」是刻意的**（同「巢窟 / 玄青深宫」·守揭示锁·别改齐）。**遗留**：垂帘实装（作者明说下一步）、猩红月相窗、三条发现 flag 仍无置位源。详见 CHANGELOG #338。
> **2026-07-25 #337 同日续 · Ch1 四 boss 俗名统一成「一色 + 一种权力形态」家族 + 名字三层口径收口（Cowork 交互·Opus·作者逐条拍板·纯命名·唯一代码侧改动＝ `zones.json` 一个显示名·沙箱全量 `regress:sandbox` 100/100 绿〔build 环境跳〕·SAVE 不变(21)·新 quirk #283·新 SPEC `深海回响_Ch1四boss名册.md`·push 留 Mac/nightly）**：作者带来一组新名字（原案 苍白垂帘 / 猩红暴君 / 明黄地纹 / 幽蓝深宫·「四个都和帝王有关」），两轮收敛后**定案＝玄青深宫 / 猩红暴君 / 明黄胥吏 / 苍白垂帘**（社群 / 进化 / 分布 / 中心四支）。**否掉的两处及理由**：「明黄地纹」（非现成词 + 会拆掉 `菌势←军势 / 菌团←军团` 同音军事家族）、「明黄亲卫」（「亲」卫**预设了一个中枢**，而菌势第一律是**没有中枢所以杀不完** ⇒ 名字站到镜像那支垂帘去了；另撞垂帘既有单位名「护卫体」、且亲卫承诺攻击而菌势全程不攻击玩家）⇒ 换成**复数、无名、可替换**的「胥吏」（清掉一个缺自然被补上·唯一解法不是杀而是一道行政手段＝抑菌装置）。**本 session 最值钱的发现**：四个名字里**只有「猩红暴君」是真的玩家可见字符串**，`菌势 / 蜂群 / 垂帘` 只活在 SPEC 与 ~57 处**注释**里（指回 SPEC 的路标、不是名字）⇒ 「该改的」小一个数量级、整库替换是纯 churn。**落成三层口径**（俗名 / 设计简称 / code id·后两层全不改·先例＝#271 尸衣者→水鬼 id 不动），并识别出四只俗名统一站在「**整只东西**」这一层而"整只"的含义正好是四支的差别（整窝 / 那一只 / 整群 / 整只动物）。**英文同批对齐**：the Sable Court / the Scarlet Tyrant / the Saffron Clerks / the Pallid Veil（旧 `The Warren`·`The Host`·`the Veil` 一个不扔、降为英文设计简称层）。**唯一代码侧改动**＝ `zone.warren` 显示名「巢窟」→「**玄青深宫**」；**`poi.anchor.warren` 仍留「巢窟」是刻意的**（海图只见洞口·「深宫」是潜进去才成立的名字＝守揭示锁的免费一手·**别改齐**·→ quirk #283）。**潜点名普查**：真潜点只剩三个、全是 boss 潜点（#300 白板后其余全是 `_test` 夹具），唯一不齐的一对是 `礁隙深处 / 猩红礁滩`（作者未拍）。**遗留**：猩红那对是否成对、`Saffron` 最终选词、四只俗名的真实露出点（图鉴 / UI 字段）随各自实装 session 落地。详见 CHANGELOG #337 同日续（名册段）。
> **2026-07-25 #337 · 深度门重做：灯塔「深度上限」取代深度柱 + 前哨两道门整体拆除 + 建造入口收成一个面板（Cowork 交互·Opus·作者拍板·沙箱全量 `regress:sandbox` 100/100 绿〔build 环境跳〕·SAVE 不变(21)·新 quirk #281·新 SPEC `深海回响_深度上限_SPEC.md`·删旧 `深海回响_探深深度柱_SPEC.md`·push 留 Mac/nightly）**：作者只重做两件事——「每灯塔每级升级解锁的潜点深度上限」+「每区最大深度与深度的理念」。**理念定案：灯塔决定「能不能到」，氧氮温度决定「到了能待多久」**（可达轴住海图层、停留轴住潜内 ⇒ **潜内不加任何按深度拦路的判定**）。新单一数据源 `src/data/depth_tiers.json`（每灯塔一串**单调递增上限** caps[]）+ 纯叶子派生层 `engine/depthTiers.ts` → 一条「低频声呐」轨（复用 0 使用者的 `onlyLighthouse`·合并进 TRACKS ⇒ canBuildAt/建造 UI 零改）+ 判定「**入口深度**定档 → lit/dim 诱饵/hidden」。数值：家 `[25]`·陆坡 `[50]`（两区不做升级）·中层 `[50,100,300,600]`（Ch1 到 300m）·热液 `[50,100,300]`（Ch1 到 100m·火山抬升海床 ⇒ 浅而危险）·海沟 `[600]`（只挂电梯一个点）。**区间是推荐值·向下溢出不设限**（靠氧氮软限制）；**区域最大深度不另立字段**＝owner 灯塔的 cap。**推翻 #297 D3「Ch1=0 深度升级」+ #131 §10 窗口制**。连带**拆掉前哨两道门**（发现门＋解锁门·那四个 anchor flag 白板后全是孤儿 ⇒ 四座前哨正常游玩一座都建不起来）：`outpostUnlocked` 函数删除、章节前哨恒可见、建造门只剩材料＋金币；`MapPopup/HomePopup/OutpostPopup` 三件套删除 ⇒ 点任意灯塔中心/前哨标记直接进 `LighthouseBuildPanel`（未点亮走阶段建造·建满换手成设施轨）。顺带修「海图空态吞掉整张图（含建造入口）」「海沟前哨 mapX 1.065 在图外」两个白板后才暴露的坑，清 `bandAlertFactor`/`bandTags`/`PRESSURE_SCALE` 三个有类型无来源的死字段。新门 `check-depth-tiers` + 新 `playthrough-depth-tiers`；`playthrough-lighthouse §2c` 补回 needsPrev fixture。**遗留**：三个 boss 占位 anchor 的 owner 归属待作者定（门已报软警告）；深度轨造价全空 ⇒ Ch1 现在能免费建满（章节闸留给材料账单）；验收只能走 dev 面板。详见 CHANGELOG #337。
>
## 1. 一句话状态

完整 meta-loop 跑通：**港口对话 → 海图选点 → 教学线性下潜 / 节点图随机下潜 → 事件 → 战斗 → 上浮 → 减压 → 死亡 → 葬礼 → 尸体回收 → 衰减 → 回港变卖/回购 → 材料 ＋ 金币 修缮升级**。元进度是「材料经济」（基建地图 Phase A·升级走材料＋金币双资源账单·无建设值点数）。**多灯塔基地数据模型 + reveal/reach 已接入海图**（基建地图 Phase B/C）。

**⚠ 内容层现处「随机内容层已拆、待重做」态（2026-07-12 #294·quirk #244）**：随机事件池 + 深度柱/band + mimic + treasure/Sela/whalefall 竖切整套删除。当前活内容＝**教学线性下潜（tutorial）+ ch1 主线脊柱**——4 主线 beat 从深度柱 re-home 成 `chart_pois` 静态 anchor（`poi.dive.*.story`·mentor_logbook.marksPois 揭示·入潜强制开场 → 圆满/留白结局）+ 稀疏 poiId 内容（blue_caves 2 + rocky_slope 2 lore 读 + 4 story beat poiId）。持久洞（迷路图·`mapShape='maze'`）**可进但内容空**（入口机制留·洞内随机池删·待重做 POI-scoped 内容）。开阔海域仍层状 DAG，但随机事件池空 ⇒ 多为 rest 节点。**纵向深度门＝灯塔「深度上限」**（2026-07-25 #337 重做·`src/data/depth_tiers.json` 单一源·每灯塔一串单调递增上限·潜点按**入口深度**归档·差一级 dim 诱饵；造价暂空待材料重做）。出海走**港口海图 POI 选点**（anchor 持久 + roaming 刷新·两级门控〔发现 flag / 抵达 upgrade〕·深度偏移/洋流/能见度修正）。月相潮汐影响海况与海图情报（§见 月相潮汐 SPEC）。

类型干净，全套回归门（`npm run regress`）绿。**滚动内容计数 / 最薄档以 `npm run handoff` + `src/data/events|enemies/` 目录为权威。**

---

## 2. 技术栈与运行

```bash
cd ~/Desktop/Blue
npm install
npm run dev        # 启 Vite dev server
npm run typecheck  # tsc --noEmit
npm run build      # 生产构建到 dist/
npm run regress    # 全绿门：typecheck + 全部 playthrough + 数据/边界/文档校验门 + 生产构建
npm run handoff    # 从 git 再生定位（log + status + 最新 nightly REPORT 头 + 本 blockquote + CHANGELOG 尾）
```

迭代跑子集：`node scripts/regress.mjs --only <子串>`（如 `--only typecheck,sonar`）；`--list` 列全部任务；`--skip build` 跳过构建。回归脚本全部种子化（无 flake·quirk #129）。事件 / 战斗 / mapgen 各有专项 runner（`scripts/event-runner.ts` / `combat-runner.ts` + `scenarios/**` 场景库 + dev 面板）——详见 §3。

---

## 3. 已实装的系统

### 状态机（GamePhase）

```
port → dive → combat → dive → ascent → resolution → port
                ↑                ↓
              corpse           funeral → port  ← 死亡分支
```

| Phase | 子状态 | 文件 |
|---|---|---|
| port | NPC 对话 + 海域选择 + 修缮升级 | `PortView.tsx` + `UpgradePanel.tsx` |
| portEvent | 港口侧 cutscene（捡回剧情物时自动触发） | `PortEventView.tsx` |
| dive.event | 事件选项页 | `EventView.tsx` |
| dive.nodeSelect | 节点图选择 2–3 路 | `NodeSelectView.tsx` |
| dive.rest | 休息节点 / 上浮口 / 气穴 / 扎营 | `RestView.tsx` |
| dive.corpse | 尸体回收 | `CorpseView.tsx` |
| combat | 战斗 | `CombatView.tsx` |
| ascent | 三种上浮模式 | `AscentView.tsx` |
| resolution | 上岸结算 | `ResolutionView.tsx` |
| funeral | 死亡结算 | `CorpseView.tsx :: FuneralView` |

### 引擎模块（`src/engine/`·纯逻辑层·`engine ↛ ui` 由 check-boundaries 强制）

barrel + 兄弟文件拆分的子系统（`dive.ts` = barrel·住 `dive-start/-select/-sensors/-move/-stalker/-actions`·公共 API/路径零改·quirk #105）。主要单点：

- `state.ts` — GameState 构造 + 不可变操作 + inventory 工具 + **存档层**（`SAVE_VERSION = 15`；版本不符 / 损坏一律弃旧档从头开始——`migrateSave` 迁移链已删·quirk #99/#173；纯加字段不必 bump·`createNewRun` 种默认 + 反序列化 `?? 兜底`）。
- `chart.ts` / `regions.ts` / `depthTiers.ts` — 海图 POI 生成/揭示（`poiRevealState`·主线 beat re-home 成静态 anchor·marksPois 揭示）+ 区域揭示配置化 + **深度上限门**（`poiDepthGateState`·#337）。（旧 `columns.ts`/`bands.ts` 深度柱派生已删·#294。）
- `clarity.ts` / `sonar.ts` — 双传感器感知（灯＝诚实近场硬门 / 声呐＝诚实远场侦察）+ 探测暴露（深水区 Phase 0a/0b）。
- `dive-*.ts` — startDive / 海图出海 / 前哨蛙跳 / 节点选择与移动 / 传感器 / 猎手接近 / 气穴换气 / 扎营。
- `mapgen.ts` — 层状 DAG + 迷路图双生成器（`analyzeMap` 结构分析器·dev 面板与回归共用）。
- `combat.ts` / `enemyLibrary.ts` — 战斗状态机 + 敌人库（目录自动加载·`pickEnemy`/`matchEnemies`·`enemyRef` 解析）。
- `ascent.ts` / `nitrogen.ts` — 上浮减压 + 氮气债单写口（quirk #128）。（负伤系统 `injuries.ts`/`modifiers.ts` 整套下线·#290·命中/负伤/闪避改数值化 HP。）
- `upgrades.ts` / `lighthouses.ts` / `port.ts` / `outposts.ts` — 双资源升级（材料+金币）+ 每灯塔设施升级 + Mira 收购/回购 + 前哨。
- `lunar.ts` / `temperature.ts` — 月相潮汐（水面）+ 温度系统。
- `story.ts` / `lore.ts` / `events.ts` / `dialog.ts` — 剧情 flag / lore 账本 / 事件解析与 Outcome / NPC 对话树。
- `eventScenario.ts` / `combatScenario.ts` / `eventGraph.ts` / `eventStats.ts` — 回归框架纯引擎 API（CLI + dev 面板共用）。
- `transitions.ts` / `rng.ts` / `items.ts` / `death.ts` / `equipment.ts` / `materialStats.ts` — 具名 phase 转移（UI 禁 phase 字面量·check-boundaries 规则二）/ 共享 LCG / 物品索引 / 死亡与衰减 / 装备 / 材料统计。

### 数据（`src/data/`）

- 配表：`items.json` / `actions.json` / `zones.json` / `upgrades.json` + `lighthouse_upgrades.json` / `chart_pois.json` + `chart_regions.json` / `depth_tiers.json`（灯塔深度上限·#337）/ `caves.json` / `cave_temperature.json` / `lore.json` / `npcs/<id>.json`。（旧 `depth_columns.json`/`depth_bands.json` 已删·#294·深度门改由 `depth_tiers.json` 承接·#337。）
- 事件 `events/*.json`——**随机内容层拆除后剩 7 文件 24 事件**（#294）：`tutorial`（教学线）/ `ch1`（主线 beat + 结局）/ `reef` / `blue_caves` / `midwater` / `vent` / `wreck_graveyard`（各留 1–3 条 poiId/lore 内容）。随机池 + 深度带 + 鲸落 + mimic 等 12 文件已删·内容待重做。
- 敌人 `enemies/*.json` — **目录自动加载**：改 JSON 后 `npm run gen:enemies` 重生 `registry.generated.ts`（`check-enemy-refs` 四门守 registry 不过期 / 引用完整 / 无孤儿 / 有 baseline）。
- **逐事件 / 逐敌人的内容清单已移出本档**（旧版每条一段·是 STATUS 膨胀主因）——以数据文件本身 + `npm run handoff` 为权威。

### dev 工作台与回归框架

- DEV 面板（**全部收进 `?editor` 工作台**·游戏内 dev 浮层已撤〔旧 `Shift+D/C/M` / `?dev&panel=`·2026-07-09〕）：事件 / 战斗 / 地图 / 经济 / 装备 / 声呐 等，`game ↛ dev` 由 check-boundaries 规则五 + check-dev-panels（App/main 不得挂 dev 面板）强制（dev 不进 prod 包、不揭整张图）。
- 回归框架：`scenarios/{,combat/,mapgen/,lighthouse/}` 场景库 + 对应 playthrough runner；加内容必配 baseline scenario（自动记忆 scenario_framework）。

### 关键数值（占位平衡·未细调·见准则 defer-number-tuning）

- 起始：体力 100、氧气 60 回合、氮气 0
- 检定公式：`successRate = clamp(0.5 + (stat - dc) × 0.015, 5%, 95%)`
- 减压：氮气 < 40 安全 / < 60 一停 / < 80 二停 / ≥ 80 三停
- 节点过渡 turn 数：`1 + Math.floor(depthDelta / 5)`
- 衰减阈值（diveAge）：organic 2 / consumable 5 / material 12 / durable 25 / eternal ∞
- 升级保鲜加成：lv1 +2 / lv2 +5 / lv3 +10；海流冲走：6% per item per run（lv3 免疫）

---

## 4. 关键设计决策

| 决策 | 取值 |
|---|---|
| 地图结构 | 随机节点 + 深度推进（开阔 = 层状 DAG / 洞穴 = 迷路图） |
| 时间粒度 | 回合制，事件可加额外消耗 |
| 死亡模型 | 硬核 Roguelike + 尸体回收 + 材料经济永久积累 |
| 恐惧节奏 | 环境压迫 + 二态「地点缝」死亡门（seam·DORMANT·作者后置放点） |
| 上浮 | 随时可上浮 + 应急上浮必得严重减压病 |
| 装备 | 5 固定槽位 + 装备 + 词缀（MVP 仅等级）|
| 战斗经济 | 双资源直读（体力 + 氧气回合）·无位置维度（武器性格代替） |
| 伤害类型 | 物理单轨 |
| 重生叙事 | **D 设定**：早期不同潜水员 → 中期故障 → 终局揭示一直是同一人（`flag.d_reveal` 冻结·归 St7 capstone） |
| 深度纵轴 | **灯塔深度上限**（#337·2026-07-25）：每座灯塔一串单调递增的潜点深度上限，「低频声呐」升级逐级推深。理念＝灯塔管「能不能到」、氧氮温度管「能待多久」；潜内无按深度拦路的判定。造价暂空（材料重做时补） |

---

## 5. 还没接的功能（开放项）

> 已 ship 的功能进度史在 [docs/archive/CHANGELOG.md](archive/CHANGELOG.md)（按编号·别回堆进本档）；方向性北极星 / SPEC 在 `docs/spec/`（按本 session 方向懒加载·别开局全读）。下面只留**未建**的开放项：

- [ ] **战斗中氮气 ×1.5** —— per 战斗 SPEC §10，未实装。
- 数值/手感统一留最后一次性调（准则 defer-number-tuning）·机制/内容侧不受限。

---

## 6. 已知 quirk 和约定

迁出至 [docs/QUIRKS.md](QUIRKS.md)（编号只增不重排·别处引用「quirk #N」）。基建机制（边界门 / handoff / 并发隔离 / 深度上限 等）见 QUIRKS + CLAUDE.md 顶部约定。

## 7. 仓库结构

```
Blue/
├── CLAUDE.md                         项目约定（顶部约定 + 文档维护 / 起手 / 并发隔离）
├── README.md
├── docs/
│   ├── STATUS.md                     ← 本文件（当前状态·只留当前 + 最近 ~2 session）
│   ├── QUIRKS.md                     append-only quirk / 约定（编号只增）
│   ├── DEV_TOOLS.md                  dev 面板/编辑器说明
│   ├── spec/                         设计 SPEC（按方向懒加载）
│   ├── infra/                        基建提案 / 并发隔离 / 并行 session
│   ├── skills/                       项目内 SKILL 草案
│   └── archive/                      CHANGELOG.md（进度史）+ nightly/（夜间 REPORT·只留最近几份）
├── src/
│   ├── App.tsx, main.tsx, styles.css
│   ├── types/                        TypeScript 类型
│   ├── engine/                       纯逻辑层（§3·engine ↛ ui 强制）
│   ├── ui/                           React 视图（每 phase 一个）+ ui/dev/（仅 DEV·tree-shake）
│   └── data/                         JSON 配表（§3·events/ enemies/ npcs/ + depth_tiers 等）
├── scripts/                          regress / handoff / 各 playthrough / check-* 门 / runner / psm
└── scenarios/                        回归场景库（事件 / combat/ / mapgen/ / lighthouse/）
```

## 8. 下次接手（轻起手·省上下文）

按 CLAUDE.md「起手约定」：**定位用 `npm run handoff` 从 git 再生**（别手抄「做了什么」）；起手只「定位」（`git log -3` + `git status` + 瞥最新 `docs/archive/nightly/REPORT-*` 确认基线绿），**全量 `npm run regress` 留到 ship 前**，便宜体检用 `npm run regress:quick`（只 typecheck）。SPEC 按本 session 方向懒加载 `docs/spec/` 对应那条（别全读·会撑爆上下文）。写主角 POV 先过叙事定调（剧情 SPEC §2 voice）。
