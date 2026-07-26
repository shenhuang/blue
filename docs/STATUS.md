# 深海回响 · 当前实装状态

> 当前实装状态见下方各节（§1 一句话状态最权威）。完整会话历史 → [docs/archive/CHANGELOG.md](archive/CHANGELOG.md)；已知 quirk 与约定 → [docs/QUIRKS.md](QUIRKS.md)。**活数字（事件 / 敌人 / 脚本 / scenario 计数）以 `npm run handoff` 的 git 真值为准·本档不再硬抄**（防 STATUS 随内容 churn 漂移）。近期 session（新→旧）：
> **2026-07-26 · #341 · 苍白垂帘 v1 设计返工：中枢回到单点（删芽区）+ 拓扑从迷宫换成辐射蛛网 + 三类功能体各占一条轴（Cowork 交互·Opus·作者逐条拍板·**纯 docs 零代码**·唯一改动＝垂帘 SPEC v0→v1·与 #340 并发同树·`playthrough-acephalum-endgame` 收尾时为红且**归属对方在飞的 `zones.json`**·其余 106 门实测绿·SAVE 不变(21)·无新 quirk·push 留 Mac/nightly）**：起于作者「这个 boss 应该是有个中心，然后发散出来的分裂节点」。#339 刚把 v0 全实装完，本轮改的是**已发货代码的设计前提**，代码返工留下个 session。**① 拓扑辐射化**（帘首居图心·枝不等长·枝间横窜边）——收益是机制的不是观感的：跳数 ≡ 环序号 ⇒ §3 那个 2/3/5 梯度**变成画在地图上的同心圆**，且「帘首到入口 ≥3 跳」从"生成完断言、不满足重摇"变成结构上天然成立；另一层是**中心主义的形状就该是中心**（与菌势"无中枢的网"严格镜像，放在迷宫角落这组对照白设计了）。**② 入口在最浅处**（作者提）⇒ 不用碰渲染层（默认 `vertical` 就是 Y≡真实深度 #92·我上一轮提的"改 `layoutStyle:'radial'` 分环源"整条不需要）+ 退路方向 ≡ 上浮方向；代价＝「深度近似恒定（水平帘幕）」作废，改成随跳数单调加深。**③ 本轮最值钱的一条不是设计出来的**：作者只说「可以有一点杂乱度」，写进 SPEC 才看清它在守什么——**完美对称的蛛网里度数最高的点就是帘首**，而声呐诚实揭示拓扑（quirk #219）⇒ 对称图等于白送中枢位置、§10 的不明牌当场失效 ⇒ **不对称写成硬不变量**。同批新增「每个 ≥1 跳节点至少两条出边」（防死枝把「被堵住」从战术困境变成地图坑人）。**④ 删芽区群**（作者「就核心就可以了」）：它在**稀释这只 boss 的论点**（中心主义的恶德是单点可杀，芽区群把它变成四点可杀）；v0 用它挡的悬崖其实是 §5 芽体在挡；且它兑现出来是**四个沙袋**（终局 7 个目标里 4 个被动）。**⑤ 我提出、被作者当场驳回并写进 SPEC 防复发的一条**：我说删芽区会露出"没东西拦着第一回合冲帘首"的洞——**访问本来就被推进门门住**（到帘首那格前 1/2 跳都已清过），顶着压力集火中枢正是 §7 要的那一幕，不是洞。**⑥ 三类分工**按「凭什么难在窗口内被收掉」切：捕食体＝你不敢留 / 护卫体＝吃你的判定次数（**舍身拦截·也拦帘首** ⇒ 终局正解＝「解决护卫体 → 在它 2 回合长回来之前打穿帘首」，**「同时性」在终局被再强调一次**，正好补上芽区腾出的位置）/ 泳钟体＝占收割带宽（**作者拍不给特殊能力**·三个方案全进「别再长回来」·改用属性形状立身⚠ 现存 `hp10/def0/speed9` 与之相反，是 v1 唯一不能 defer 的数值）。**⑦ 顺手核出三处真值漂移**：`combat.ts` **余量归零**（实测 1160≡预算·#339 写的「1157 还剩 3 行」已过期）；zone 名已在 649ab21 改成「悬粒水层」；v1 车道 1 会撞 #340 新增的 `check-boss-codex`（**门在干活**·同批删 `memberIds`）。**（同日续·器官规则定稿）** ⑩ 那条"唯一未决"当场拍完，并连带长出四条新机制，**v1 设计层就此封口**：**护卫体拦截**（受保护集＝{捕食体,泳钟体}·**互不保护、不保护帘首**·每只 50%·HP 高到低·平局随机·一只成功即停·全额转移但按自身防御重算·不溢出·**走 HP 不走次数**）——**发现仓里已有同形先例** `maternalBehavior`／`interceptChance`／`armorWhileProtected`，⇒ 我原先"别再往战斗里塞随机"的顾虑不成立（⚠ 但不能直接复用那个函数：它掷骰失败即 `return null`）；**泳钟体输血**（作者同日撤回自己上一轮"不给特殊能力"·自身当前 HP 40% 下取整·给最低 HP 者·帘首仅 <50% 入目标集·只在本格生效·40% 取当前值 ⇒ 几何衰减 ⇒ **是爆发缓冲不是续航**）；**复活开始收费**（每次复活计数开始扣帘首一个**固定** HP——作者同日自己推翻"按满 HP 80%"，因为那会让**杀最厚的泳钟体最划算**、诱导挑单位杀）⇒ **我算完把原本要写的批评删了**：代价在死亡那刻结算，一次同时收割＝**一次付三份** ⇒ **§7 的动词从"通关技巧"变成"伤害最高的打法"**（⚠ §4.1 新约定：清空作废待复活条目**但已扣的血不退**，谁改成"复活时才扣"这条规则就废了）；**幼体尾**（芽体死后仍复活成极易杀的幼体、**不扣核心**、可无限）＝**"总代价有上界"的唯一来源**，也让位置永不真正空掉；**帘首 <50% 闩锁停复活**，而同一条 50% 正是泳钟体可喂中枢的开关 ⇒ **两条不同时候拍的规则自己咬合成二阶段**（过线后「不再造新器官，改喝现有的」·因此**不需要 `phases`**）。另新增 **§8.3 编队组合表**（八条·mapgen 按种子盖章·外圈不放泳钟·硬约束「每格至少一只捕食体」）与 **§14.2.1 一条关系**：`C ＝ 固定值×2×位置数 ≈ 0.5×帘首满血`（作者「让两个方向都不是坏选择」）——⚠ 现有帘首 60 HP 撑不住，**必须抬一个量级**。**（同日再续·作者反馈「有很多假设」）** 作者读完档后给了一条方法论反馈：「**不确定请核实清楚，不要私自乱加东西**」。**当场可验**——同一轮我有两处没核就写（`combat.ts` 余量、zone 名），以及**至少 9 条把自己的提议与作者拍板条款同版式写进正文**；危害是具体的：SPEC 是单一真相，下个 session 会把每条当拍过的实装，**建议一旦语气同化就无法区分**。⇒ 不删内容、**改成分层**：新增 **§15.2「未经作者确认的项」**，9 条逐条列出并附作者原话对照，已被驳回的四条列同段备查；§15.1 标题从「设计层已封口」改成「**作者拍板的部分已封口**」。作者随后「看着可以，先按照这套做」⇒ §15.2 标为**暂按通过、与 §15.1 不同等级、实装中可直接推翻**——**照原话记不升格**（这正是该反馈要防的事）。同批拍板 **帘首满血 `H ＝ 300`**（取代占位 60·由 `C≈0.5H` 推出的固定代价 25/19 显式标未确认）；⚠ **`veil.json` 的 `hp: 60` 没动**（v1 其余机制未实装，单独抬 HP 只会让现役那场纯粹更肉）。沉淀进自动记忆 `verify-dont-assume`。**遗留**：**代码返工五条车道整体未开工——作者明确「我别的 session 实装」**，本 session 到 SPEC 为止（③④ 都动 `combat-veil.ts` 挂点须串行·各带一个 RNG 消费点 ⇒ **rng 必须可注入**）；两个地名待定；`playthrough-acephalum-endgame` 收尾时仍红且归属并发 session 在飞的改动。详见 CHANGELOG #341。
> **2026-07-26 · #340 · Ch1 四 boss 地区整批重取名（色字退回 boss 俗名层）+ boss「被击败」收口成单一真相 + 图鉴「整体条目」两级层（Cowork 交互·Opus + 2 只读 Explore subagent·决策由作者上条 session 拍完·沙箱全量 `regress:sandbox` **107/107 绿**〔build 环境跳〕·SAVE 不变(21)·新 quirk #287·两个 commit `649ab21`〔A〕/`4908ece`〔B〕·push 留 Mac/nightly）**：一个 session 两件事，**A 先落、单独 commit**（混一个 diff 没法审）。**⓪ 起手就撞上共享主树的并发**：工作树带着一整套未提交但已全绿的垂帘实装，而 A 要改的 `zone.veil_curtain` 名字就长在那批新增块里 ⇒ 「A 单独 commit」在磁盘层面不成立——**没替另一条 session 做主，问了作者**（答「那边 commit 了」）。收尾时同一件事又发生一次（另一条 session 正在返工垂帘 SPEC v1：删芽区群 + 删生殖体），该文件全程未 `git add`。**A**：六个 `name` 字段整批重取（`猩红礁滩→散礁海域`/`明黄岩窟→穿岩洞系`/`玄青深宫→磨光隧群`/`苍白水柱→悬粒水层`/`礁隙深处→七彩礁滩`/`黄壁洞口→泡岩窟`），三层分工＝**POI 朴素地貌 / zone 结构 / boss 俗名带色**（名册 §1.1 新单一真相）；色字退回 boss 层顺带解掉「玄青深宫」一词干两份活的重名。**最值钱的一条是删东西**：#337/#338 两次留下的「zone 名潜进去才露出＝守揭示锁」**实测证伪**——`SeaChartView` 把 POI 名（大标题）与 zone 名（副标题）画在同一张卡片上，那道锁从来不成立；该立论在**四份文档里各活一份**、还被当成「别改齐 POI」的理由（结论对、理由假），本次全删并换成「一层一个职责」→ quirk #287。记了两条：「泡岩窟」是**给将来 mapgen 定的形状约束**（密集扎堆小室·现在还不是·名字先行是刻意的）、「石窟」仍禁用。**B**：新 `engine/bossDefeat.ts`（纯叶子·零 import·`boss_defeated:<BossId>` 进 `profile.flags`·`markBossDefeated` 唯一写者/幂等·`hasDefeatedBoss` 唯一读者·不进 `story.*`·不 bump SAVE），四条证据接线＝三条战斗路径（巢母死 / 暴君本体死 / 帘首死⇒芽区必然已清空·等价性写进注释）+ 明黄在 `acephalumEndingTrigger` 自己调（与 `acephalumClearedFlag` **并存不替换**）。⚠ **`BOSS_CAPSTONE_DEF_ID.acephalum=null` 是这个模块存在的理由**——明黄没有可杀的东西，填任何 defId 回去当场被门 B1/B6 打红。图鉴加**真两级**：新 `boss_codex.json` + 派生层 `bossCodex.ts` + 新门 `check-boss-codex`（id ⊆ BOSS_IDS / 成员 defId 在册 / capstone 在册 / **文案不许空**），未击败＝条目连存在都不提示、击败后成员收编进条目底下。文案作者拍了一条口味：**帝王/朝廷意象只活在名字上，正文一律观察体**（初稿「穿着帝王的黄」被否）。**`check-file-budget` 实抓**：`combat.ts` 正好卡在 1160/1160 ⇒ 没手改 baseline，照 `combat-warren.ts` 先例外移成 `enemyLibrary::markVictoryRecords`，净增 0 行。**遗留**：垂帘 v1 若删 `enemy.veil_gonozooid` 则 `check-boss-codex` 会红（**门在干活**·同批删 memberIds）；`boss_defeated:` 目前只有图鉴一个消费者（月相窗/章节/NPC 未接）；三条发现 flag 仍无置位源。详见 CHANGELOG #340、quirk #287。
> **2026-07-26 · #339 · 苍白垂帘 boss 全实装（Ch1 第四支·最后一支·**四只里第一只正常游玩可达**）+ 由它掰出的「碰巧成立的代理」专项审计与四处分家（Cowork 交互·Opus 编排 + 5 subagent〔3 实装并行车道 / 1 整局门 / 1 只读审计〕+ 2 拆轴 subagent·沙箱全量 `regress:sandbox` **105/105 绿**〔build 环境跳〕·SAVE 不变(21)·既有 53 条 combat baseline 逐字节未动·新 quirk #285/#286·push 留 Mac/nightly）**：SPEC §13 的六条车道全部落地——`veil.ts`（**§3 第一律写成 arity-1 纯函数**·门里验「多传一个参数也改不了读数」）／`mapgen-veil.ts` + `mapShape:'veil'`（帘首到入口 ≥3 跳**硬**断言·200-seed 实测最小 5、重摇率 0）／`combat-veil.ts` + 新 `combat-turnend.ts`（**§4.1 先判全灭 → 再递减**·顺序反了 2 回合档永远打不完；SPEC §13.1 预告的 A3 如期撞上——`combat.ts` 1160≡预算，把回合末链条整条外移腾到 1153）／`veil-run.ts` 一局接缝／5 个 def + `zone.veil_curtain` + `poi.anchor.veil`（**无发现 flag**·门＝中层浮标 + 声呐 Lv.1）／倒计时圈 + 首杀解锁图鉴（新 `enemy_slain:` 两级揭示）。新增 4 条 playthrough + 2 条 combat baseline。**作者当场拍的三件**：zone/POI 名暂留「苍白水柱 / 无底蓝水」（**待拍**）；上浮门整条删（见下）；**掉落＝器官一件不给、全收在帘首头上**（它们不是动物是器官·且器官掉料会给「削而不杀→反复收割」加一条与 §7 动词反向的诱因）。**本 session 最值钱的一段在实装之后**：作者在 `?editor` 里**用眼睛**发现帘幕被烤成了洞——根因是渲染层长期写 `isOpenWater = !zoneAllowsBacktrack()`，拿**拓扑轴**答**环境轴**，两轴在垂帘之前碰巧重合（垂帘是全仓第一条「双向连通 ＋ 开阔水」）。同型的第二处是我自己犯的：`veilAscentBlockReason` 照菌势抄了「脚下没清干净 ⇒ 浮不上去」，那是**洞穴**语义，副作用是**第一场遭遇零出口**（逃跑判「被堵住」+ 上浮被挡），与 §11「不锁死」直接矛盾——整条删掉，§8.2 要的位置语义 `canFreeAscend:false` + 外缘 `ascent_point` 本来就在做。⇒ 作者追问「以后还会有类似问题吗」，**全仓专项审计**捞出 6 处「碰巧成立的代理」，作者拍板全修：`warrenChambers` 的 `kind==='boss'`（下一只 boss 用这个 kind ⇒ 女王落到别人地盘 + 消耗一次 rng + 蜂群封口墙开打）→ 改认稳定 id；`victoryConditions.includes('flee')` 决定敌人自撤退（结算轴 vs AI 行为轴·**垂帘护卫体只靠没写 'flee' 挡着**，而 §7 正解就是把全员按在 ≤30% HP）→ 拆 `EnemyDef.retreatsAtLowHp` + 门 (i3)「boss 同场全体不许自撤退」；`layoutStyle`「纯渲染」却决定撒点域 + ±50% 节点数 → 拆 `ZoneDef.scatterDomain`（逐字节不变用 16 zone×20 seed 指纹脚本证·同一 md5）；`describeCaveShape` 漏抄判据后半 → 抽 `depthCurveApplies`；`combat-veil` 的 `role==='boss'` → 改认 `VEIL_UNIT_IDS.helm`；`threatTier:"medium"` ×3 错字 + `check-enemy-refs` 枚举门。**机制化手法定形＝穷举 `Record`**（加一档不填即 tsc 红·范本 `zones.ts::OPEN_WATER_BY_MAP_SHAPE`），新门一律做变异测试。**遗留**：zone/POI 两个名字待拍；`combat.ts` 贴着 1157/1160；数值全占位；主线接入随 #300 defer。详见 CHANGELOG #339、quirk #285/#286。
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
