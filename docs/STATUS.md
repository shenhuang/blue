# 深海回响 · 当前实装状态

> 当前实装状态见下方各节（§1 一句话状态最权威）。完整会话历史 → [docs/archive/CHANGELOG.md](archive/CHANGELOG.md)；已知 quirk 与约定 → [docs/QUIRKS.md](QUIRKS.md)。**活数字（事件 / 敌人 / 脚本 / scenario 计数）以 `npm run handoff` 的 git 真值为准·本档不再硬抄**（防 STATUS 随内容 churn 漂移）。近期 session（新→旧）：
> **2026-08-02 · #345 · 四只 boss 实机试玩的第一批修：缺氧规则重做 + 两条文案 + scenario runner 严格化 + 菌势两条死代码（Cowork 交互·Opus + 2 只并行 subagent·作者五问一次拍完·`regress:sandbox` **108/108**·55/55 combat baseline **逐字节不变**·新 quirk #292/#293·SAVE 不变(21)·push 留 Mac/nightly）**：上一轮试玩留下 A–E 五组发现，本轮做掉机制/死代码类。**⓪ 先核实再提问**（[[verify-dont-assume]]）——作者对低氧死区选的 (a)「死亡判定在行动之前也跑一次」**字面上是空操作**（死区在氧∈[1,最低耗氧)，而判定是 `oxygen<=0`）；据实回报后作者改出更好的一条，核实途中又发现**胜利/脱战判定本来就排在死亡判定之前**、且 `resolveAscent` 缺氧不致死 ⇒ 摆出来后作者选了最硬的一档：**「上浮也该查氧、赢了照样溺亡」＋「小于等于 0 氧就死」**。**① 氧不再是资源门**（quirk #292）：`checkActionAvailability` 那条与体力对称的氧气门整个删除 ⇒ 氧≥1 时每个行动恒可买（含 `costStamina=0` 的调息）⇒ **冻结结构上不可能再现**，而「封闭水域低氧＝有意 attrition」第一次被兑现成**真实的溺亡**而非动不了的界面。**不需要让氧变负**——`clampStats` 兜在 0 而判定是 `<=0`，已完全等价。**② 收成单一真相 `death.ts::anoxiaDeath`**，无例外，战斗内那条摆在三个 `finalize` **之前**（它们都不读玩家的氧）。收成函数当场兑现价值：这条判定原本散在六处字面量，而 **`executeAscent` 整条漏掉**（扣氧到 0 也照样浮上岸），因为没有任何东西负责「这条规则一共该出现在哪些地方」。**③ 门抓到了我自己**：`check-boundaries 规则十一`（禁内联 `.oxygen <= 0`）第一次跑就报红——红的是 `fatalWarning` 的预告判据在复制死亡规则 ⇒ 分出 `isAnoxic` 共用。行为门＝新增 `playthrough-anoxia`（§A 无冻结／§B 赢了照样溺亡／§C 上浮也判／§D 预告与判定同源），**三条回滚实测皆红**。⚠ §C1 起初的断言「溺亡时 `runsCompleted===0`」实跑红，核实后是**断言错了**（`executeDeath` 自己也 +1）⇒ 改钉「恰好 1」，反而更好（变成 2 就说明死亡返回漏在生还结算之后）。**④ 文案两条**（quirk #293）：战场压力从每回合刷一行改成「进场说一次 + 状态条常显」（垂帘 31 回合的仗里它占三分之一日志），进场句改数据驱动 `enterText` **每只 boss 各写各的**（原共用的「它堵住了出口」与 Warren 女王「不攻击·威胁来自巢」的定位打架）；零伤不再写「（生命 -0）」⇒「潜水衣挡下了」。**⑤ `combat.ts` file-budget 当场拦了一次**（1205>1160）⇒ 按 §13.2「同批净挪出等量行」：散文压进 quirk、零伤文案构造挪去 `combat-mechanics::enemyHitLogText` ⇒ 1156→1160。**⑥ 三条并行车道**：scenario runner **未知键即报错**（理智系统删除后三条 baseline 的 `sanityDeltaAtMost` 是哑弹·`melee_detonate` 因此什么都没在验）／菌势大型体阈值改**洞内相对深度**（`legion_l` 恒刷不出＝死代码·实测 RNG 零变化、三档深度窗占比尺度不变）／`acephalumSteps` 移动时钟上 UI。**⑦ 收尾后追加**：作者追问「最后一动救活自己不可能吗？比如下一动到了气穴」——核实后我那句只在战斗内成立（`finalizeFlee` 不移动），**潜点层的气穴是真回氧源且完全免费**，只是卡在一步之差（`moveToNode` 扣完氧立刻判死 ⇒ 游进气穴也死在到达那一刻）。作者选 B「到达即换气、摆在判定之前」+「到了负数也直接吸满」⇒ 气穴 `+6` 改**回满**，顺带解掉试玩 E 组那条「绕一趟净亏」。门＝`playthrough-anoxia §E`（+ 普通格照死 / 已吸空照死两条对照·两条反证皆红）。**遗留等作者拍**：D4 相邻格编队重复（机制不是文案）；E1 warren 外层接线**需要一次设计裁决**——密度表是按距女王跳数排的，照它接等于追猎途中每格都开打，而 B 组读数已说明氧根本不够。B 组数值全部归入将来那次统一调；C 组「垂帘只打器官是永动路」作者判定合理不改。详见 CHANGELOG #345、quirk #292/#293。
> **2026-07-27 · #344 · #343 遗留两条各自收口：shock 电量在拦截时不扣（真 bug·修）＋ 垂帘入口深度档错位（作者裁·mapgen 保证入口落窗内）（Cowork 交互·Opus·作者四问一次拍完·`regress:sandbox` 107/107·55/55 combat baseline **逐字节不变**·新 quirk #291·SAVE 不变(21)·push 留 nightly）**：起手 `npm run handoff` 后**先核实再提问**——作者说的「3（主线）应该重建好了」在树上查不到（`check-mainline-reachable` 报「当前无 story anchor beat」·`story.ts` 仍是休眠脚手架·四条 boss anchor 全不带 `story` 块·#300 之后无重建 commit），据实回报并把四条待裁项一次问齐（主线继续 defer / 深度档选 B / §15.2 保持分层 / 做掉 1+2 再收尾）。**① shock 拦截不扣电**（口孵深鱼时代就在·垂帘护卫体把它放大成每格必经第一刀）：扣电原本挂在 `applyAttack` 末尾，被**拦截转移**与**目标免疫**两条 early return 整个绕过 ⇒ 加伤照转、电不扣。修法**不是把扣电搬到 return 之前而是就地结算**（电在触发那一刻已放出 ⇒ 与走哪条出口无关）⇒ **三条出口由同一处承担**、末尾那块整删、行数 1159→**1156**（§13.2「零余量」现有 4 行）。⚠ **#343 记的「会动口孵深鱼那条 baseline 的电量读数」不成立**：那条 scenario **不带任何 weaponMod**，全库唯一带 shock 的那条既不测拦截也不断言电量 ⇒ 实测 **55/55 逐字节不变**（当初那句是推断不是核实·[[verify-dont-assume]]）。**② 门是本条最值钱的部分**：新增 `playthrough-veil-combat §I`（I1 正常出口对照 / **I2 ★ 拦截出口必须扣同样多的电**），**回滚成旧实现实测 I1 绿、I2 红** ⇒ 证明门抓的正是这个 bug；同批给 `combatScenario` summary 加 **`finalPower`**（`run.power` 住 run 顶层、**不在 `Stats` 里** ⇒ 原先 scenario 层根本断言不了电量·`--bless` 只刷新已存在字段 ⇒ 不污染现有 55 条）。⚠ 门**刻意不写成新 scenario json**——那套 baseline 共享**单一全局 RNG 连续流**，新增一条会移位后面所有 scenario ⇒ **quirk #291**。**③ 垂帘入口深度档已裁**（SPEC §8 的 ⚠ 消掉）：海图判档读 `zone.depthRange[0]`＝声明值 95m，而 v2 起入口是外圈随便一片叶子 ⇒ 实测能落 115m。作者选「mapgen 保证」⇒ 新**不变量 5f**：入口落 `[d0, d0+25%带宽]`（现行 ⇒ **95–100m**·**写比例不写死 100**）。**形状零代价**：把取向归一 + 深度派生整块从第 7 步**前移**成第 5a 步（纯搬运·不消耗 rng），取向选择改成**字典序**（先要「候选池里有点落进窗口」、再取 5c 的 minimax 最大）⇒ 旋转对全图一视同仁、形状一个字节没改；实测 200 seed **5c 两条判据不降反升**（0.38/0.75→0.41/0.80·象限覆盖 99.5%→100%），截图确认仍是「分叉树 + 就近织网」。⚠ **不是 v1.1 那条被否掉的 5a 的复辟**（5a 要「唯一最浅」并为此给入口加几何特权＝那根竖杆；5f 只要「落在窗口里」、窗内照样随机挑）。⚠ **踩过一次**：只把「真叶子」喂给取向评分，而须边被织光时第 5b 步从「最外环无子节点」里挑 ⇒ 取向按 A 集合优化、入口从 B 集合挑，大图 s19 落到 105m、门红 ⇒ 统一成同一个 `entrancePool`。**④ 两条门各守一端**：`veil-mapgen §E` 的 5f（几何端·门自己复算窗口线不 import 常量）＋ `depth-tiers §8`（**语义端**·真实 zone + owner 灯塔 40 seed 断言「与声明值同 tier」）⇒ 带宽或档位边界哪天改了会红在语义那条上。**遗留**：**垂帘还没有人真的玩过一整局**（27–31 格是否太长 / 拦截读不读得懂 / 50% 闩锁有没有感觉）；数值统一调（⚠ 帘首 300 ↔ 复活代价 25 ↔ 恒 3 位置由 `C=0.5H` 锁死）；主线仍空框架 ⇒ 四条 boss anchor 的发现门/打赢标记/章尾归属全部等重建。详见 CHANGELOG #344、quirk #291。
> **2026-07-26 · #343 · 苍白垂帘 v1 五条车道全实装 + 帘幕图形状返工三轮（Cowork 交互·Opus + 3 条 mapgen subagent·`regress:sandbox` 107/107·55/55 combat baseline·新 quirk #289/#290·SAVE 不变(21)·push 留 nightly）**：#341 只到 SPEC，本轮全部落地——**净删芽区**（def / `budZones` / 抑制 / 配对整套·崩解收缩成「帘首死即崩解」＝「单点可杀」的字面兑现·`check-boss-codex` 真红过一次）／**复活代价 + 50% 闩锁 + 幼体尾**（形态链不再封顶·收费只有前两次·`latchVeilPhaseTwo` 唯一写者且永不回 false）／**护卫体拦截 + 泳钟体输血**（新 `engine/combat-veil-organs.ts`）／编队组合表 + 属性重塑 + UI + baseline。**`combat.ts` 净 0 行接线**（改名 `maybeIntercept` + 搭 `maybeConsumeJuvenile` 那一行·1160→1159）、**零影响红线守住**（53 条非垂帘 baseline 逐字节不动）。**最值钱的门是 §E5**：隔离环境实跑「只杀器官不碰中枢」的玩家 ⇒ 帘首恰好掉 `C=150=0.5H` **且不闩锁** ⇒ SPEC §14.2.1「两条通路都不是坏选择」从散文变成会红的检查。**复审抓到一条真 bug**：输血的 HP 上限用 `def.hp` 而非形态满血 ⇒ 满血芽体被判缺血、能被治到自己那档的 2.3 倍、**把 §5「后半场自然变宽」的难度斜坡整个抹掉**（§6.1② 正是拿这条当删芽区群的理由）。**⑤ 形状三轮被作者打回两次**：v1「深度随跳数单调加深」（§15.2③·**我加的**）⇒ **倒漏斗**；v1.1 翻成几何优先、门全绿、**我画的 ASCII 是自己的数据模型没截图** ⇒ 真截出来是「一根 10m 竖杆下面挂个 6m 的团」（成因可算：入口独吞上半带 + 最近的枝也差 72° ⇒ 垂直投影只有 0.31 倍）；**作者最后直接画了参考图**并写「星形树状扩散 + 网状连通」⇒ 重写成**分叉生长的树 + 就近织网**（横窜边改按欧氏距离 ⇒ 无长弦；删「入口枝不挂横窜边」特判 ⇒ 那根长天线没了；入口降成外圈随便一片叶子）。**帘首度数 6→3–4 ⇒ 全图最高度数就是 4**，「按度数猜中枢」候选集 2.7→**12.3**——刚性辐条那版反而在泄露中枢。门新增三条专守观感（无长弦 / 有分叉 / 叶子散布）。**⑥ 把「截图才算验收」机制化**：新 dev 场景 `veil_map` + `shoot.mjs` 加 `--url`/`--click`（**场景注入造不出「哪个面板是展开的」——那是组件 `useState`**）+ 修 harness 在沙箱撞 uid 权限的坑，并把这条连命令写进四处档头。**遗留**：shock 电量在拦截时不扣（口孵深鱼时代就在·垂帘把它放大成常态·修它要动 `combat.ts` 顺序 + 重录那条 baseline）；帘幕规模 10–20→27–31 格（作者已认可）；入口深度现在 95–115 都可能而海图侧仍按 `depthRange[0]` 归档（SPEC §8 标 ⚠ 待裁）。详见 CHANGELOG #343、quirk #289/#290。
> **2026-07-26 · #342 · 洞穴图观感换轴：深度窗 100m→40m 让节点真的读成「密集房间 + 短链接」；修「没连边的两间在图上是通的」（房间外廓 `roomFootprintRadius` 收口进 engine + `mapgen-walls` 构造性保证「非相邻留墙 / 相邻留脖子」·迷宫洞同治·开阔水域不接）；菌势洞改 23 房 + 环秩 9；endgame 门那条过窄断言「装置只能钉割点」换轴成「割点优先」（引擎从无此限制）。全量 107/107。**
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
