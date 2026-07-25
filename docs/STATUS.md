# 深海回响 · 当前实装状态

> 当前实装状态见下方各节（§1 一句话状态最权威）。完整会话历史 → [docs/archive/CHANGELOG.md](archive/CHANGELOG.md)；已知 quirk 与约定 → [docs/QUIRKS.md](QUIRKS.md)。**活数字（事件 / 敌人 / 脚本 / scenario 计数）以 `npm run handoff` 的 git 真值为准·本档不再硬抄**（防 STATUS 随内容 churn 漂移）。近期 session（新→旧）：
> **2026-07-25 #337 · 深度门重做：灯塔「深度上限」取代深度柱 + 前哨两道门整体拆除 + 建造入口收成一个面板（Cowork 交互·Opus·作者拍板·沙箱全量 `regress:sandbox` 100/100 绿〔build 环境跳〕·SAVE 不变(21)·新 quirk #281·新 SPEC `深海回响_深度上限_SPEC.md`·删旧 `深海回响_探深深度柱_SPEC.md`·push 留 Mac/nightly）**：作者只重做两件事——「每灯塔每级升级解锁的潜点深度上限」+「每区最大深度与深度的理念」。**理念定案：灯塔决定「能不能到」，氧氮温度决定「到了能待多久」**（可达轴住海图层、停留轴住潜内 ⇒ **潜内不加任何按深度拦路的判定**）。新单一数据源 `src/data/depth_tiers.json`（每灯塔一串**单调递增上限** caps[]）+ 纯叶子派生层 `engine/depthTiers.ts` → 一条「低频声呐」轨（复用 0 使用者的 `onlyLighthouse`·合并进 TRACKS ⇒ canBuildAt/建造 UI 零改）+ 判定「**入口深度**定档 → lit/dim 诱饵/hidden」。数值：家 `[25]`·陆坡 `[50]`（两区不做升级）·中层 `[50,100,300,600]`（Ch1 到 300m）·热液 `[50,100,300]`（Ch1 到 100m·火山抬升海床 ⇒ 浅而危险）·海沟 `[600]`（只挂电梯一个点）。**区间是推荐值·向下溢出不设限**（靠氧氮软限制）；**区域最大深度不另立字段**＝owner 灯塔的 cap。**推翻 #297 D3「Ch1=0 深度升级」+ #131 §10 窗口制**。连带**拆掉前哨两道门**（发现门＋解锁门·那四个 anchor flag 白板后全是孤儿 ⇒ 四座前哨正常游玩一座都建不起来）：`outpostUnlocked` 函数删除、章节前哨恒可见、建造门只剩材料＋金币；`MapPopup/HomePopup/OutpostPopup` 三件套删除 ⇒ 点任意灯塔中心/前哨标记直接进 `LighthouseBuildPanel`（未点亮走阶段建造·建满换手成设施轨）。顺带修「海图空态吞掉整张图（含建造入口）」「海沟前哨 mapX 1.065 在图外」两个白板后才暴露的坑，清 `bandAlertFactor`/`bandTags`/`PRESSURE_SCALE` 三个有类型无来源的死字段。新门 `check-depth-tiers` + 新 `playthrough-depth-tiers`；`playthrough-lighthouse §2c` 补回 needsPrev fixture。**遗留**：三个 boss 占位 anchor 的 owner 归属待作者定（门已报软警告）；深度轨造价全空 ⇒ Ch1 现在能免费建满（章节闸留给材料账单）；验收只能走 dev 面板。详见 CHANGELOG #337。
> **2026-07-25 #336 同日续 · 菌势 boss 六车道全实装 + 同日二次改设计 + 两轮对抗复审（Cowork 交互·Opus 编排 + 6 实装 + 2 复审 + 4 修复 + 1 SPEC 收口 subagent·全量 `regress:sandbox` 98/98 绿〔build 环境跳〕·**SAVE_VERSION 20→21**·新 quirk #279/#280·code commit `ffe7d91`+docs·push 留 Mac/nightly）**：同一天走完「SPEC v0 定稿 → 全实装 → 作者改设计 → 再实装 → SPEC 收口成代码真相」。**Ch1 第三只 boss 机制层可玩**（dev 通路·未接海图）：次数血条 **2/5/10**（目标侧纯变换 `capHitDamage` 接 `combat.ts:633` 单点·不带该字段的敌人是 identity ⇒ 既有 combat baseline **零重录**）· `graph.ts::articulationPoints`（迭代 Hopcroft–Tarjan）+ `mapgen-acephalum.ts`（生成树保连通 + 只删跨瓶颈非树边 + 组内补弦）· `acephalum.ts` 再生场（增量只看邻居 ⇒「seal 割点则切出去那片恒 0」）· `acephalum-run.ts` 一局接缝（`acephalumContext` 唯一短路判据）· 逃跑落点新语义（连带 flee 一族外移进 `combat-flee.ts`·`combat.ts` 预算 1171→1160）· 抑菌装置 + `ItemDef.assembleCost` 港口组装 + 银结核 `item.silver_nodule`(T4) + 图纸→Otto 解锁链（**第一潜必然纯侦察**）· `zone.acephalum`「黄壁洞」（**走 `seaEntry` 不是 `caveEntry`**·后者不看 mapShape·→ quirk #279）· 声呐报感染（快照·只报有无）· 结局。**作者同日二次改设计**：入口＝科技派留下的一台装置 ⇒ **入口永久恒干净**（原「入口失守」整条作废）· 银矿挪到第二节点（采空后被占据）· 通关后不再长菌。**5 条新 playthrough 门** + `check-enemy-refs` 新规则 (f)`hitsToKill≡hp` / (g)`scenarios/combat` 必带 `seed`。复审揪出一条真阻断（采空后起手站在已感染入口上＝整个洞变砖）+ 顺手修 4 处既有 bug（passive 敌逃跑失败必崩 / **持久洞行前装包静默失效** / `victoryEventId` 被丢 / `executeAscent` 战斗态后门）。**平推不收敛**·正解＝留最后一份银不采 + 按「最大剩余连通块最小」挑割点（endgame 门实测 5 潜通关·钉住了数值下界）。详见 CHANGELOG #336 同日续。
> **2026-07-25 #336 同日续 · 战斗界面 PC 敌人栏改右侧第三栏 + 手机敌人/事件合并 tab（Cowork 交互·Fable·作者先拍 mockup 再改代码·scoped regress 5/5 绿·SAVE 不变(20)·无新 quirk·code commit `6845faa`·push 留 Mac/nightly）**：PC（≥1200px）敌人从横向滚动带改成真正独立的第三栏（`grid-column`/`grid-row` 显式指定·非单调列序不钉行号会被 auto-placement 挤进隐式第二行）；中栏（日志+行动）宽度与左栏（状态）同为 `minmax(0,720px)`（第一版误收窄·作者反馈后改正）；敌人多于一屏改竖直滚动。手机（≤480px）敌人栏与事件日志合并成两个 tab，点击敌人展开成桌面同款详情卡（新 `EnemyDetailCard`）、展开时整块盖住敌人栅格而非堆叠、收起态 chip 只留头像环。**工作树另有他人未提交的 acephalum boss/mapgen WIP（~40 文件·本 session 未碰·未纳入 gate）**。详见 CHANGELOG #336 同日续（战斗界面段）。
> **2026-07-25 #336 同日续 · 菌势 boss 设计定稿 + 材料经济重做 SPEC 从 git 捞回（Cowork 交互·Opus·纯 docs 零代码·沙箱全量 `regress:sandbox` 93/93 绿〔build 环境跳〕·SAVE 不变(20)·新 quirk #278·纯 docs 单 commit·push 留 Mac/nightly）**：作者要为 Ch1 补齐科技线两只 boss，本次只做**科技派·分布主义**（中心主义那只仍未建）。新 SPEC `深海回响_菌势boss_SPEC.md`（380 行·v0 定稿未实装）——**菌势 / The Host / *Physarum acephalum***（黏菌·非头足非古文明·守揭示锁·命名＝同音军事家族：菌势←军势 / 单位**菌团**←军团 / 英文 host>legion 军制层级对上）。一句话：**它没有中枢、杀不死、也不攻击你；你每往前一步身后的路就多一分被长回来封死，抑菌装置是唯一能永久钉住门的东西。** 四支柱：**次数血条**（1/3/10 次·任何命中固定削 1 格·必中不看伤害 ⇒ boss 从掷骰子变算术·DPS 重定义成「每回合落几次判定」）／**再生时钟挂移动回合**（战斗不推进 ⇒「战斗节点不计入」自动成立）／**推进要清空当前节点·逃跑只能退进已清理邻居**（落点＝来时→离入口更近〔`hopField`〕→随机）／**抑菌装置＝永久隔离＝真血条是已隔离节点数**（门槛用 15kg 背包重量不用钱）。谜题＝**图论割点**（洞 15–25 节点·新 `mapShape` + `articulationPoints` + 建议 200-seed 割点门）。声呐只报感染不报规模（分辨率限制非欺骗）。唯一死法＝付不起回程氧·离洞必须走回入口。**入口放银结核、银未采空前恒干净、采空后入口也长菌**＝补给点是消耗品而你必须花掉它才有进度。结局＝被逼成一个「它」。毒/孢子已砍。另新 SPEC `深海回响_材料经济重做_SPEC.md`（107 行·**捞回件**）——作者忆起的「金银铜铁铝」体系＝#297 拍过、原文寄居在观测站重构 SPEC §10、被 #300 白板**误伤删除**，靠 `git log -S"铝"` 找回并单独立档（→ quirk #278）。两档接口：银是深料 ⇒ **深度梯反锁菌势洞落热液或更深**；抑菌装置 **v0 用现有材料占位、重做后一行换银结核** ⇒ 菌势零依赖可独立开工。详见 CHANGELOG #336 同日续。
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

- 配表：`items.json` / `actions.json` / `zones.json` / `upgrades.json` + `lighthouse_upgrades.json` / `chart_pois.json` + `chart_regions.json` / `caves.json` / `cave_temperature.json` / `lore.json` / `npcs/<id>.json`。（`depth_columns.json`/`depth_bands.json` 已删·#294。）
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
