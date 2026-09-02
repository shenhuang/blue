# 深海回响 · 菌势 boss / The Host（次数血条 · 移动时钟再生 · 抑菌装置领土战）SPEC

> **状态（2026-09-02 核对）：机制层全部实装 · 主线接入仍占位。** 设计 + 六车道实装＝2026-07-25（Cowork 交互 co-design · Opus·§13 六条全部落地、当日全量 regress 98/98 绿）；现行代码＝`engine/acephalum.ts`（`regrow`/`advanceClock`/`refillBetweenDives`/`buildAcephalumEncounter`/`readAcephalumField` …）+ `engine/acephalum-run.ts` + `engine/mapgen-acephalum.ts`（`mapShape:'acephalum'` 割点洞）+ `src/data/enemies/acephalum.json` + `zone.acephalum`/`poi.anchor.acephalum`（`seaEntry:sea.acephalum` 持久轨）+ `scenarios/combat/acephalum_legion_*`（4 条）+ `scripts/playthrough-acephalum-{device,endgame,field,mapgen,traverse}.ts`。**banner 之后 main 上改过本档的**：`7eafab6`（2026-07-26·落点定案 陆坡区 / 洞口 45m / tier 0·§6.1b「银是深区料」作废）、`649ab21`（2026-07-26·地名重取：zone「穿岩洞系」/ POI「泡岩窟」）、`56ec059`（2026-08-07 #346·俗名换轴「明黄胥吏→蜡黄蔓生 / the Sallow Creep」）。**仍占位**：`flag.acephalum_discovered` 无事件置位 ⇒ 正常游玩不可达（随 #300 主线重建接入·§12）；数值 defer。
> **⚠ 2026-09-02 核对·正文与代码一处不符（同日作者拍：正文 tombstone 化·已办）**：§12 表写 `zone.acephalum` `depthRange:[45,145]`（跨度 100m），代码现为 **`[45,85]`**（跨度 40m·#342 `0d54638` 2026-07-26 洞穴图观感换轴时作者对着实装图改的·理由见 `zones.json` 该条 `_placeholder_doc`）——那笔没回写本档。§6.1b 第 3 条 / §12 表「深度窗」行 / §14 表「落点」行三处旧文已划线 + 补现状注。
> 原 banner 续：**作者随后二次改设计**（改设计 A 港口侧 / 改设计 B 洞内侧·2026-07-25），本文档已按代码真值收口——**它是这只 boss 的单一真相**，被推翻的旧设计一律留 `~~旧版~~ → 改为 …` 痕迹（别当成遗漏又长回来）。
>
> Ch1 **第三个 boss**，对应科考队四意识形态分支里的 **科技派·分布主义**（承 `ch1-boss-branches`：生物派·社群主义＝The Warren〔已建成〕/ 生物派·进化主义＝猩红暴君〔已实装机制层〕/ 科技派·中心主义＝苍白垂幕〔~~未建~~ → **2026-07-26/27 #339/#343 已实装 v1**·`深海回响_垂帘boss_SPEC.md`〕）。
>
> 核心一句话——**它没有中枢、杀不死、也不攻击你；你每往前一步，身后的路就多一分被长回来封死，而抑菌装置是唯一能把门永久钉住的东西。**
>
> **数值 / 手感一律 defer**（`defer-number-tuning`）——代码里的常量全是占位，集中在 `src/engine/acephalum.ts` 顶部与 `mapgen-acephalum.ts` 顶部，改它们不必碰逻辑。**深度窗 / 深度柱归属 / 深处回报**同样 defer（§14.2）。**生物定位：黏菌（非头足、非古文明、非人类）**——叙述体守 `check-no-human-assertion` + `protagonist-voice`。**「菌势 / The Host」＝物种/群落名非人名**，可保中文（`no-transliteration-names` 只禁音译人名）。
>
> ⚠ **术语**：玩家手里那件与洞口那台是**同一个东西**，全库统一叫 **抑菌装置**（量词「台」）——旧称已进 `check-terminology` 的 BANNED 词表，写进任何文件都会红。

---

## 0. 北极星 / 为什么

- **boss ＝规则变化，不是数值膨胀**（承 boss 蓝图北极星）：这一只把玩家整套战斗直觉一次性作废——它不攻击、你的伤害数字对它无意义、杀死它的单位不减少它的存在。**玩家必须改用另一套动词（清理 / 隔离 / 算账）才赢得了。**
- **把 boss 从掷骰子变成算术**：击杀按**次数**（2/5/10·§3），必中，不看武器伤害。玩家可以在下潜前**精确算出**这趟要花多少氧、能不能回得来。⇒ **死于缺氧永远是自己账算错了，不是运气**——`deep_game_vision` 的「无脚本死」在这只 boss 上是最纯的形态。
- **重新定义 DPS**：对它而言，强度＝**每回合能落几次判定**，不是伤害数字。大伤害武器废掉，多段 / 快速 / 低体力开销的行动变成硬通货。它逼玩家用另一根轴重估整套装备（接 `weight-systems` 体力预算轴）。
- **主题（不交底·守揭示锁）**：分布主义的美德是韧性（没有单点可杀），恶德是**没有一个自我**。Ch1 只让玩家的身体先学会这件事——它想把整个洞、最终把你，都当成可用的基底。为 Ch2+ 的 Iskra 上传线与水鬼「自我散掉只剩壳」做**情绪伏笔**（承 `ancient-civ-substrate-rule` §四子派系「科技派的陷阱在去中心化极」）。**游戏内绝不点破它与古文明的关系。**

---

## 1. 定调收窄（这场**不是**什么 · 作者 2026-07-25）

1. **不是一场战斗，是一次围困**。没有 HP 条要磨、没有 phase 演出要看、没有「最后一击」。
2. **它不攻击玩家**，一次也没有。全程零敌方伤害输出。
3. **它没有中枢**。不存在「找到它的核心打掉」这条路——那是科技派·中心主义那一只的活（未建）。
4. **不做毒**（§14.1）、**不做孢子 debuff**（§14.1）。张力全部来自「退路会长回来」+ 氧气预算，不靠附加惩罚层。
5. **不掷骰**。命中、击杀次数、再生量、时钟推进——全程确定性。

---

## 2. 命名 · 生物 · 单位（作者 2026-07-25 定）

> **俗名（玩家可见）＝「蜡黄蔓生」/ the Sallow Creep**（**2026-08-07 换轴**·Ch1 四 boss 中英统一走「**一色 + 一件看得见的东西**」的博物学绰号家族·`The Host` 保留、降为英文设计简称层）。⚠ **旧俗名「明黄胥吏 / the Saffron Clerks」已退役并进 `check-terminology` 禁词**——作者否掉了那套家族的中国宫廷出处（明黄＝帝王专色 + 胥吏），**别把它写回任何 `src/` `scripts/` `scenarios/` 文件**；`蜡黄` 是真菌质感的纯颜色词、`蔓生` 说的就是它唯一在做的那件事（你走过的路在身后长回来）。
> **单一真相在 `深海回响_Ch1四boss名册.md`**——名字有疑问先读那档，别在本档另立一份。
> 本档正文与 `src/` 注释里的 **「菌势」降为设计简称层继续用、一处不改**（它与下表的 `菌团` 是同一套同音军事家族·拆了 `菌团` 就没娘家）；`acephalum` 命名空间同样不动。

| 层 | 名 | 说明 |
|---|---|---|
| 层 | 整体 | 可战斗单位 |
|---|---|---|
| **俗名（玩家可见）** | **蜡黄蔓生** | （不另起·杂兵沿用下行「菌团」） |
| 中文（设计简称） | **菌势** | **菌团** |
| 出处 | 「**军势**」的同音改写 | 「**军团**」的同音改写 |
| 英文 | **The Host** | **Legion** |
| 学名 / 生物学 | ***Physarum acephalum*** | **aethalium**（复数 aethalia） |

- **命名是一套同音军事家族**（作者 2026-07-25 定）：菌势←军势、菌团←军团。**将来再加层级沿这条线继续取**（别跳出这套家族另起风格）。
- **中文「势」一字四义全占**：军势 / 势力 / 地势 / 势头——兵、领土、拓扑、生长，正好是这只 boss 的四件事。
- **英文层级自洽**：host > legion 的军制关系，恰好对上 军势 > 军团。且 **host** 一词同时是军队义（a host of / the Lord of Hosts）与生物义（宿主），用英语自带的双关对应中文的同音双关。
- **学名层走生物学**：*P. acephalum*「无头绒泡菌」——对现实中靠拓扑出名的 *P. polycephalum*（多头绒泡菌·会走迷宫解最短路径），从「多头」改成「无头」正好说出它是什么；**aethalium** 是黏菌真实会聚成的大块子实体结构，正是菌团的本体。

- **生物原型**：黏菌。无神经、无器官、无个体边界；同一份原生质在整个洞里铺开。
- **三体型命名已拍**（作者 2026-07-25）：**迷你菌团 / 菌团 / 超大菌团**（沿用口语限定词·不另起专名）。**已实装**＝`enemy.acephalum_legion_s / _m / _l`（`src/data/enemies/acephalum.json`·id 的单一来源在 `engine/acephalum.ts::ACEPHALUM_LEGION_IDS`，别各处再抄字面量）。
- **命名空间已落地**：`acephalum`（唯一、可 grep、不与代码里泛用的 `host` 撞）——`zone.acephalum`（**穿岩洞系**·2026-07-26 地名整批重取·原「黄壁洞」→「明黄岩窟」皆为中间态）/ `poi.anchor.acephalum`（**泡岩窟**·同批改·⚠ **这个名字是给将来 mapgen 定的形状约束**：作者要这张图变成「许多短通道连接的密集扎堆小室」，**现在还不是**）/ 地名单一真相＝ [深海回响_Ch1四boss名册.md](深海回响_Ch1四boss名册.md) §1.1/ `enemy.acephalum_*` / `item.acephalum_inhibitor` / `item.acephalum_blueprint` / `flag.acephalum_*` / 事件 `acephalum.*`。

---

## 3. 击杀＝次数，不是伤害（格血条）

**本 boss 的第一条新规则。**

| 体型 | 命中次数（`hitsToKill`＝`hp`） | code id | `role`（作者 2026-07-25 拍） |
|---|---|---|---|
| 迷你菌团 | **2** | `enemy.acephalum_legion_s` | `'gatekeeper'` |
| 菌团 | **5** | `enemy.acephalum_legion_m` | `'gatekeeper'` |
| 超大菌团 | **10** | `enemy.acephalum_legion_l` | **`role:'boss'`** |

> ~~命中次数 1 / 3 / 10~~ → **改为 2 / 5 / 10（作者 2026-07-25 二次拍·改设计 A）**。除手感外还有一条实装理由：`hp=1` 时「一击削一格」与「一击即死」在数据上**无法区分**，任何绕过 `capHitDamage` 的改动都是隐形的；**两格起**才验得出削的是格不是血（`scenarios/combat/acephalum_legion_s__two_hits_exact_kill.json`）。数值仍属占位·待作者统一调（§14.2）。

> **只有最大那档标 boss，其余都是普通单位**（作者原话）。`EnemyRole` 现有取值＝`'predator' | 'gatekeeper' | 'swarm' | 'ambusher' | 'boss' | 'miniboss'`——非 boss 两档**已实装为 `'gatekeeper'`**（「挡路、不主动攻击」最贴；`role` 是纯 bestiary 标签、无机制挂靠·quirk #236）。**不要给它们 `miniboss`**，那会把杂兵抬成首领、破坏 boss 收窄。

- **任何落地的攻击固定削 1 格**，与攻击力、防御、武器无关。
- **必中**、无闪避、无伤害浮动（承 #290 战斗改版：必中 + `max(0,攻−防)` 下限 0；这里在**目标侧**把入伤转成「1 格」）。
- **UI**：血条按格分割（`src/ui/CombatView.tsx`·格数取 `def.hitsToKill`）。格数＝剩余命中次数，读数即剩余成本。守 `ui-tidy-preference`（等大方格 / 对齐优先）。
- **它全程零输出**：`attacks: []` + `hostility:'passive'` ⇒ 走 `combat.ts` 既有「无攻击表 passive 守栏」（女王同款·不为它加引擎分支），敌方回合静默跳过、零伤害、零 RNG 消耗。`statusImmunity:['poisoned','bleeding']` 关掉 DoT——DoT 绕防御直落 HP、会绕过「一击一格」，这是**数据侧闭合、非设计增益**（毒轴已砍·§14.1）。

**实装（已落地）**：

| 件 | 落点 |
|---|---|
| 目标侧伤害变换 | `src/engine/combat-mechanics.ts::capHitDamage(def, dmg)`＝`def.hitsToKill ? 1 : dmg` |
| 唯一挂点 | `src/engine/combat.ts:633`（`applyAttack` 里 `dmg = dodged ? 0 : capHitDamage(def, resolveDamage(dmg, effectiveDefense))`）——**没有第二条伤害路径**，`resolveDamage` 签名未动（守 `combat_hp_revamp` 的单点对称不变量） |
| 数据字段 | `EnemyDef.hitsToKill?: number`（`src/types/enemies.ts`·additive·缺省即 identity） |
| 门 | `check-enemy-refs` 规则 **(f)**：`hitsToKill ≡ hp`。血条格数取 `hitsToKill`、真实次数取 `hp`，两者一旦不等玩家看到的「还剩几下」就不是真的——写歪即红 |
| baseline | `scenarios/combat/acephalum_legion_{s__two_hits_exact_kill, m__five_hits_zero_output, l__ten_hits_exact_kill, l__nine_hits_still_alive}.json` |

> **零重录已确认**（原 §14.3④ 的自查项）：不带 `hitsToKill` 的敌人走纯 identity ⇒ 既有 47+ 条 combat baseline **逐字节不变**，一条都没重录。

> **设计后果（要的就是这个）**：玩家的攻击力完全不影响这场 boss。影响的是「每回合能落几次判定」和「每次判定花多少体力/氧」。

---

## 4. 再生场（时钟挂在**移动**上）

**第二条新规则。**

- **时钟单位＝移动回合**（作者 2026-07-25 拍）。**战斗回合不推进再生时钟。**
- 每 **3 个移动回合**，每个节点按**相邻节点当前的菌团数**恢复菌团。
- **每节点有上限，越深上限越高**（具体曲线 defer）。恢复不会超过上限。
- 已装抑菌装置的节点（§6）**永不再生**，且**不作为邻居来源**参与任何节点的再生计算。

> **「正在战斗的节点不纳入计算」自动成立**：时钟只在移动时推进，而战斗期间玩家不移动 ⇒ 一场战斗打多久，全图都不会长。这条约束不需要单独实现。**已确认（作者 2026-07-25：「移动节点才算回合」）**——不存在第二种解读，别再为「战斗节点不纳入计算」另加规则。

**玩家可推理性**：再生量是**你的步数的确定函数**——没有随机、没有隐藏计时。走一步，霉长一分。

**实装（已落地·`src/engine/acephalum.ts`·纯函数零 RNG）**：

```
next[u].count = clean(u) ? 0
              : min(cap[u], count[u] + ceil( Σ_{v∈邻居(u), ¬clean(v)} count[v] / SPREAD_DIVISOR ))
```

- `advanceClock(steps) → { steps, fires }`：恰好每 `REGROW_EVERY_STEPS`(=3) 个**移动**回合触发；唯一调用方＝`acephalum-run.ts::acephalumTransitPatch`（挂在 `dive-move.ts::applyTransit` 更新 `currentNodeId` 的同一点）⇒「战斗回合不推进」自动成立、`prevNodeId` 也只有这一个写点。
- `nodeCap(node, span)`：口径是**洞内相对深度**（在本洞自己的 `[d0,d1]` 里归一化），不是绝对米数——本洞深度窗未定（§12.2），相对口径下「洞内越深上限越高」在任何窗里都成立。将来要加绝对深度项就在这儿加，别去改结算。
- **同时更新**：增量一律读同一份快照 ⇒ 与遍历顺序无关；**只看邻居不看自己** ⇒ 邻居全干净时恒 0（这就是 §7 谜题内核）。三条性质由 `playthrough-acephalum-field` 守（每条都配了非空对照，防「恒返回 0 的 regrow 也能骗绿」）。
- 常量（`REGROW_EVERY_STEPS` / `CAP_MIN` / `CAP_MAX` / `SPREAD_DIVISOR` / 体型分布阈值）**全部占位·集中在文件顶部**·待作者统一调（§14.2）。

---

## 5. 通行规则：推进与逃跑（作者 2026-07-25 定 · 本 boss 的骨架）

### 5.1 推进（主动移动）

- **当前节点必须清干净**（菌团数＝0）才能移动。
- 清干净后可以去**任意相邻节点**（不限方向、不限深浅）。
- 目标节点有菌 → **自动进入战斗**。

⇒ 玩家路径上的每一个节点，都是他在经过的那一刻亲手清出来的。**不存在绕过、跑图、抢跑。**

**实装（已落地）**：

- 推进门＝**单一谓词** `acephalum-run.ts::acephalumMoveBlockReason(state)`：`moveToNode` 用它拒绝移动（且**不收费**——不扣氧、不 tick 回合，被挡不该付钱），`NodeSelectView` 用同一个它把出口置灰并给出理由。**别在 UI 侧另写一份判断。**
- 到站开战＝`acephalum-run.ts::acephalumArrivalEncounter(state, target)`，**两个调用点、同一条语义「脚下这一格有菌就得打」**：① `dive-move.ts::moveToNode` 的到站分发（挂在猎手 / 伏击**之前**——这洞里唯一的敌人就是菌团·§8）；② **`dive-start.ts::startDive` 的起手落点**。
- ⚠ **②不是补丁、是纵深防御**：到站只在移动时发生，而下潜起手没有「到站」这件事——起手落点脚下若有菌，那一团就永远开不了战，而推进门又要求脚下为 0 ⇒ 走不动、装不了、采不了，**洞变砖**。改设计 B 之后现行地图的起手落点（＝入口）不会再脏，这一句仍**照留**（对将来任何非入口起手仍正确；门里对应的断言已改成在**银矿节点**上验）。
- 遭遇组合由 `acephalum.ts::buildAcephalumEncounter(nodeId, count, depth)` 按该节点此刻的菌团数 + 深度**现构**（越深越可能出大的·分布阈值 defer）。

### 5.2 逃跑（战斗中脱离）

- 只能退进**已清理的相邻节点**。
- 一个都没有 → 显示 **被堵住·无法逃跑**。
- **逃跑永远不能把玩家带进未清理的节点**——这是防「一路逃到最深处拿完回报再逃回来」的硬约束（作者 2026-07-25 点名）。逃跑是**纯撤退动词**，不是位移手段。

#### 5.2.1 落点优先级（作者 2026-07-25 定）

候选集＝**当前节点的已清理相邻节点**（未清理的一律不在候选里；已装装置的节点恒满足）。在候选集内按序取：

1. **来时的那个节点**（玩家进入当前节点时所来自的节点）。
2. **离入口更近的节点**（到入口跳数最小者）。
3. **随机**（前两条都并列时的 tiebreak）。

- **来时节点可能已经不在候选集里**（它在你打这一场之前的移动里长回来了）——此时自动落到第 2 条。这正是「退路会长回来」在逃跑侧的具体表现。
- **玩家可预测**：绝大多数情况下落点就是他刚走过来的那一格，逃跑因此是一个**能提前算清后果**的求生决策，而不是抽签。
- **实装（已落地）**：
  - 决策纯函数＝`acephalum.ts::fleeLandingNode(map, infestation, currentNodeId, prevNodeId, cleanIds, opts, rng)`；回写＝`combat-flee.ts::finalizeFlee` → `acephalum-run.ts::applyAcephalumFlee`。候选集为空时 `fleeBlockedReason` 给出可读理由、**按钮直接灰掉**（不是让玩家点完才发现哪儿也没去）。
  - 「来时节点」＝`RunState.prevNodeId`（真条件字段·additive·唯一写点在 `acephalumTransitPatch`）。
  - 「离入口更近」＝`hopField(map, [entryNodeId(pmap)])` 比跳数；入口来源＝`PersistentDiveMap.portals` 里第一个 `kind==='entrance'`，缺则退回 `map.startNodeId`（**已确认**·`acephalum.ts::entryNodeId` 是唯一口径）。
  - 随机 tiebreak 走**可注入 rng**（`advanceQueenRelocation(run, rng = Math.random)` 同款房规）⇒ 门钉得死。
  - **逃跑不推进再生时钟**（实装期定·理由写在 `applyAcephalumFlee` 档头）：时钟单位是「移动回合」＝玩家**主动推进**一步；逃跑是被战斗挤出去的位移，让它也长一次等于给「打不过就退」额外罚一层，而 §5.3 的张力本来就够。**同时**：没打完就退 ⇒ 回写该节点的**存活菌团数**（不是清空、也不是原值）。
  - 落点语义由 `playthrough-acephalum-traverse` §3 守，含**随机游走模糊测试**：逃跑**从不**把玩家送进未清理节点。

### 5.3 由此生成的难度曲线（零数值）

因为身后的走廊会随步数长回来（§4），**玩家越深，越没资格拒绝一场战斗**：

- 浅处：探头看一眼，觉得太贵就退出去。
- 深处：退路已经长满，撞进一间三只超大菌团（30 次判定）＝只能硬吞那笔氧。

**难度完全由拓扑 + 玩家步数生成，不需要任何数值旋钮。**

### 5.4 不会锁死

「无法逃跑」≠「出不去」。菌团不攻击 ⇒ 打完当前这场永远可行（只是费氧），打完就能移动。**唯一的失败是氧气账算错**（§9）。

---

## 6. 抑菌装置＝真血条

- 清空一个节点后，可在该节点**安装抑菌装置** → 该节点**永久干净**（跨潜次持久，见 §6.2）。
- **重量仍是每潜次带几台的门槛**：`item.acephalum_inhibitor` 重 **4kg**，`RUN_CARRY_WEIGHT`（15kg 硬上限·`weight-systems`）⇒ `floor(15/4)=3` 台上限；带 3 台只剩 3kg（几乎装不回战利品）、带 2 台剩 7kg ⇒ 「这趟带几台」是真决策。由 `playthrough-acephalum-device` §1 实算守（须 ∈[2,3]）。
- > ~~「门槛用重量，**不用钱**」——完全不碰既有经济系统~~ → **改为「重量管物流、金币管组装」（作者 2026-07-25 二次拍·改设计 A 第 4 条）**：配方里加了 **金币 30**（占位）。它把装置接进真经济（卖料换钱 → 造装置），`assembleCost` 因此**真的登记进** `scripts/lib/economy-dag.mjs` 的建造账单扫描（`kind='assemble'`）。**闸门没被钱买穿**：银是 T4，`port.ts::isBuyableFromMira` 只放 T1/T2 ⇒ Mira 那儿买不到银，钱只是附加成本。
- **⇒ boss 的真血条＝已隔离的节点数。** 每一潜是一次领土转化，玩家的永久进度只有这一项。

### 6.1 材料与制造（作者 2026-07-25 拍 · 二次改设计后已实装）

**命名（唯一现行名＝「抑菌装置」·量词「台」不是「根」）**：`item.acephalum_inhibitor` 的显示名在 2026-07-25 改设计 A 里改过一次，**id 没改**。改名的理由：洞口那台科技派留下的同类物件是叙事支点（§12.1 / §9），玩家手里那件必须读起来是**同一个东西的可搬运版**，而旧称把它写成了另一类物件。**退役旧称由 `scripts/check-terminology.mjs` 的 BANNED 列着**（`src/` + `scripts/` + `scenarios/` 全文扫·大小写敏感），这段解释只写在本 SPEC——`docs/` 不在扫描面，写进 `src/` 的任何 `_comment` 都会逼出一条「整文件放行该词」的豁免，把守玩家可见文案（`name` / `description`）的那点价值一起放掉（2026-07-25 复审收口）。

**配方（`items.json::item.acephalum_inhibitor.assembleCost`）＝ `item.silver_nodule` 银质结核 ×1 ＋ `item.manganese_nodule` 锰结核 ×1 ＋ 金币 30（占位）**，`unlockFlag: flag.otto.acephalum_device`。

两件料的分工是设计不是凑数（**单一来源＝`acephalum.ts::LEGION_DROP_ITEM_ID` / `SILVER_NODULE_ITEM_ID`**·由 `playthrough-acephalum-device` §6 守）：

| 料 | 来源 | 是不是闸门 |
|---|---|---|
| `item.manganese_nodule` 锰结核 | **菌团掉落**（洞内料·随洞再生·要多少有多少） | **不是**——它天然管够 |
| `item.silver_nodule` 银质结核 | **银矿节点**（存量有限·采一次少一次·§12.1） | **是**——`1 台 = 1 块银` ⇒ **银存量 ≡ 装置总数**，配方侧再无第二个隐性除数 |

> ⚠ **两者绝不能写成同一个 id**（v0 曾一度同为 `item.vent_sulfide`）——磨菌团就能无限攒料，闸门当场塌掉。已拆成两件（2026-07-25 车道⑥ 修）。

**解锁链（作者 2026-07-25 二次拍·改设计 A 第 3 条·⇒ 第一潜必然是纯侦察）**：

```
洞口那台科技派留下的装置 ──调查(事件 acephalum.entry_device)──▶ item.acephalum_blueprint 抑菌装置图纸
        │ 入袋自动置 flag.acephalum_blueprint（items.json 的 story.setsFlag ·
        │ engine/state.ts::acquireIntoProfile 单点兑现·sticky·幂等·别在洞内侧手写 setFlag）
        ▼
回港找 Otto 谈一次（npcs/otto.json：visibleIf = hasFlag(blueprint) ∧ notHasFlag(device)）
        │ 谈完 setFlag: flag.otto.acephalum_device
        ▼
组装台上「抑菌装置」这一条才出现·engine/port.ts::assembleItem 才肯造
```

- **两个 flag 刻意分开**＝解锁链有两段：「拿到图」与「找人问明白」是两件事。
- 两个 flag 都是**普通 flag、不是 `story.*`**（#300 空主线白板期·quirk #258：`story.` 前缀会被 `check-mainline-reachable` 当主线 beat、要求整套契约）。
- ⇒ **第一潜什么装置都造不出来**，只能侦察 + 拿图 + 采银。这是有意的，由 `playthrough-acephalum-endgame` §3 钉住（断言通关至少跨两潜）。

**其它可获得银结核的区域由作者另行指定**（2026-07-25）⇒ 不存在「本洞采空就封不完全图」的死锁；~~采空的代价是入口失守~~ → **改为「采空的代价是那一格被占据」**（§12.1·出口不再受影响）。

装置的重量 / 金币造价 / 银存量与单次采集量 **仍属占位数值·defer**（§14.2）。

#### 6.1a 银质结核在矿物体系里的位置（**已建成**·2026-07-25 改设计 A）

现有矿物**按 tier + 产区**组织，**不是**按金属种类的「金银铜铁」体系：

| id | 名称 | tier | 来源 |
|---|---|---|---|
| `item.quartz_crystal` | 石英晶柱 | T1 | reef / caves `mine` |
| `item.flint_nodule` | 燧石结核 | T1 | reef `cut` |
| `item.manganese_nodule` | 锰结核 | T2 | trench `mine` ＋ **本 boss：菌团掉落** |
| `item.iron_concretion` | 铁质结核 | T2 | wreck `mine` / `cut` |
| `item.vent_sulfide` | 热液硫化矿 | T3 | vent `mine` |
| **`item.silver_nodule`** | **银质结核** | **T4** | **本 boss：银矿节点 `mine`（岩凿）·2026-07-25 新建** |
| `item.abyssal_crust` | 铁锰结壳 | T4 | trench `mine`·**至今 idle**（未进任何账单·CHANGELOG #235 遗留⑤ 明写「可留作更深档 sink」） |

（另有非 `mine` 系金属/建材：`item.brass_fitting` 黄铜配件〔打捞〕/ `item.scrap_alloy` 废合金〔纯建材〕/ `item.slope_copper_vein` 陆坡铜脉。）

**银质结核的落地口径**（`src/data/items.json`）：`role:'structural'`（`check-build-material-theming` Rule A 硬门）· `category:'material'` 显式那一支（不是「decay eternal + sellPrice 0」的隐性材料兜底·与结核家族其余三条一致：`durable` 永不衰减、`sellPrice>0` 可卖）· id 用家族多数派的 `nodule` 拼法（**别再造第三种**·`flint_nodule` / `manganese_nodule` 同族；`iron_concretion` 是既有的历史不齐，别跟它）· 有图标（`ui/itemIcons.tsx`）。

- **tier=4 是有理由的、不是随手填**：① §6.1b 的金属深度梯把银放在最深一档；② **Mira 只回收 T1/T2**（`port.ts::isBuyableFromMira`）⇒ T4 使银**买不到**，而「银存量 ≡ 装置总数」是这只 boss 的总闸门（§12.1），能用钱买到就当场塌。改 tier 前先想清楚这两条。
- **与已在册的 T4 `item.abyssal_crust` 不冲突**：tier 是深度档不是名额（海沟剥下来的片状结壳 vs 深处凿出的球状结核是两种料）。原本「让银占掉 T4 生态位还是先给结壳一个角色」的问句因此**自然消解**——两条并存。

#### 6.1b ⚠ 银结核已经被规划过——在一份已被删掉的 SPEC 里（2026-07-25 从 git 捞回）

作者记忆无误：**#297（2026-07-12）拍过一整套「金银铜铁铝」材料经济重做**，原文在 `docs/spec/深海回响_观测站重构_SPEC.md` §10——该文件在同一天被 #300 白板删除（commit `e8d1ddf`）。**2026-07-25 已从 git 捞回、单独立档＝`docs/spec/深海回响_材料经济重做_SPEC.md`**（碰材料/账单以那份为准）。要点：

- **删** `废合金 scrap_alloy` / `黄铜配件 brass_fitting`（顺带解 brass 死库存）。
- **新增四种金属结核**：铜质 / 铝质 / **银质** / 金质（作者原文写「结合」·与「结核」同音·按 `铁质结核` 定为**结核**）。保留铁质结核、冷光腺。
- **金属深度梯**：铜(浅) → 铁 → 铝 → **银·金(深)**。
- **区域产出**：珊瑚 z1 铜｜残骸 z2 铜铁少量铝｜中层 z3 铜铁铝｜**热液 z4 铁铝少量金银**｜海沟 z5 未定。
- 前哨建造改**单步·收齐料即建**，各区一张料表。
- 明确标注「**实现属经济重做（#294 同摊）·建议 fresh session 一起做**」。

**对菌势的三条直接影响：**

1. **银质结核不是新发明，是那套体系里的既有格子**——命名与 id 都照那套填。⚠ **那摊落地时别另起一个平行的银材料**：直接复用 `item.silver_nodule`，只把「区域产出」接上去即可（原文：热液 z4 少量金银）。**这条警告仍然生效，是本节最要紧的一句。**
2. **产地已对齐**：那套方案里银产自**热液区 z4**；菌势洞的银矿节点是本 boss 自己的产地。两者并存不冲突（"其它可获得银结核的区域由作者另行指定"·§6.1）。
3. ~~**⚠ 深度梯反过来约束了菌势的落点**：银是**深区料** ⇒ **菌势洞本身应落在热液区或更深**，否则浅区凭空产深料、破坏梯度。⇒ §12.2「深度柱归属未定」有硬约束：**热液 t4 或海沟 t4**。~~
   **⇒ 本条 2026-07-25（同日续）作废**，作者拍四只 boss 落点时同批推翻：**明黄岩窟落陆坡区、洞口 45m**（`zone.acephalum` ~~`depthRange:[45,145]`~~ ⚠ 2026-09-02 核对：现状＝`[45,85]`（`src/data/zones.json` `zone.acephalum`·#342 `0d54638` 作者对着实装洞图把跨度从 100m 收到 40m·洞口 45m / 陆坡区不变）·落点表单一真相＝[深海回响_Ch1四boss名册.md](深海回响_Ch1四boss名册.md) §5）。银不再是「深区料」——**`tier:4` 这个数一格不动**，改的是理由：从**深度梯**换成**稀有度 / 加工梯**。真正非保不可的从来不是深度，而是它的机制后果：**Mira 只回收 T1/T2 ⇒ T4 使银买不到**，而「银存量 ≡ 装置总数」是这只 boss 的总闸门（§12.1），能用钱买到就当场塌。
   ⚠ **一条留给将来的软警告**：`economy-dag` 的 F5「tier≈源深」拿「最浅 event/grant 源的深度」反推 tier。**现在不触发**——银在 DAG 里还没有 event/grant 源（洞内由 `mineSilverNodule` 采出、不是 authored 事件 loot ⇒ F5 跳过；本次实测 `check-economy-reachability` 零警告）。**等这一节的「区域产出」接上去之后就会触发**：源深 45m ⇒ 判 T2、与申报 T4 差 2 ⇒ `reach/F5-tier-depth`（**软·不红**）。那不是漂，是口径切换的必然结果——F5 假设 tier 跟深度走，银现在刻意不跟。**别为消它去调 tier（捅穿闸门）或调深度（推翻落点）**；要么接受，要么那时给 F5 加豁免。
   资源怎么拿由作者另行安排；「后面拿到资源再回来打 boss」是作者明确接受的节奏（⇒ 这只 boss 的门是「建成陆坡前哨 ＋ 发现 flag ＋ 银」，**深度这一维恒放行**）。

**排期依赖 —— ~~作者 2026-07-25 拍：走 A（v0 用 `item.vent_sulfide` 占位、经济重做落地后一行换成银结核）~~ → 二次改设计推翻，实际走的是 C（作者 2026-07-25 二次拍·改设计 A 第 5 条）：**

> **`item.silver_nodule` 银质结核已经真建进 `items.json`**（§6.1a）——它就是那套经济重做里「银」那一格的**提前单独落地**。原占位方案就此**退役**——`item.vent_sulfide` 仍是库里正常的热液料，只是**与菌势再无关系**（本 SPEC 与代码里都不再引用它）。

⇒ **菌势对材料经济重做仍然零依赖**（银这一条自带完整定义，那摊落地时只是把区域产出接上来）。

- **若将来真去改配方里的 itemId**：`materialStats` 需求计数夹具会漂，**真值用 node 复刻 `walkDemand` 算，别猜**（quirk #199）；另外改 `SILVER_NODULE_ITEM_ID` 要重生 economy 图（`node scripts/emit-economy-graph.mjs --write`，否则 `check-economy-graph` 红），改**常量名**还要同步 `scripts/lib/economy-dag.mjs` 的 `ENGINE_SOURCES`。
- **（未采纳）B**＝先做经济重做再做菌势（会把菌势整只挂在那摊 game-wide 数据 + 全量 re-bless 后面）。

**新材料两条硬门（quirk #199·`check-build-material-theming`）——已满足**：
1. **必须标 `role`**——不标＝视作非结构，Rule A 会把纯用它的建造阶段判红。银质结核已标 `'structural'`。
2. **Rule B：早期建造（柱 t1 / 哨站 stage0 / L1 轨道）禁 tier≥3 深矿**——银是 T4，故**抑菌装置不可被定位成「早期就该拿到」**，也不许把银写进任何早期建造账单。它是中期产物，现状无碍。

### 6.2 跨潜次持久化（作者 2026-07-25 定）

| 对象 | 潜次之间 |
|---|---|
| 已装装置的节点（含**洞口那台预置的**·§12.1） | **永久干净**（棘轮·玩家的投资不蒸发） |
| 银矿节点（银未采空时） | 干净（**派生的**·会随采空消失·不进 `sealed`） |
| 其余节点 | **回满上限**（作者原话：都隔了一天，早超过 3 回合了） |
| **通关之后（`flag.acephalum_cleared.<diveMapId>`）** | **整洞不再长菌**（下条） |

⇒ 反复短潜白嫖磨掉整个洞的路径被堵死；装置数是唯一不蒸发的东西。

**通关后洞里不再长菌（作者 2026-07-25 二次拍·改设计 B 第 8 条）**：`flag.acephalum_cleared.<diveMapId>` 置位之后，**跨潜次不再回满、同一潜内的再生结算也停** ⇒ 这个洞变成**一张安全的资源图**。

- 实装＝`acephalum-run.ts::applyAcephalumBetweenDives(pmap, zoneId, cleared)` 与同一文件的再生结算点各读一次 flag；**仍然调 `ensureAcephalumField`**（场态字段该在的还在，只是不再补），而不是整条 return——那会让通关后第一次进洞的图连 `infestation` 都没有，读点每次现算，白白多一份漂移面。
- **深处放什么料仍 defer**（§14.2）——「打完之后这张图值不值得再来」这半由那批回报决定。
- 由 `playthrough-acephalum-endgame` §6 守（带非空对照：通关前同样的走法会长）。

---

## 7. 割点：真正的谜题

再生按邻居菌团数算 ⇒ **从外往里平推是纯浪费**（打完就长回来）。正确解法是**切连通**：

- 找到把一整片支线挂在主图上的**瓶颈节点（图论割点 / articulation point）**，把装置装在那儿 → 一次废掉整片再生源。
- 装置**同时是退路保险**：一台装置＝一扇永远开着的门（§5.2 逃跑要求「已清理的邻居」，而已隔离节点恒满足）。
- **拉扯**：「越深回报越好」（§12）把玩家往里拽，「先切割点」要求他稳扎稳打。每潜次的真问题是——**这次带的 k 台装置装哪 k 个，收益最大？**

### 7.1 mapgen（**已实装**·`src/engine/mapgen-acephalum.ts::generateAcephalumMap`）

- `mapShape` 加了一档 `'acephalum'`（`src/types/dive.ts::ZoneDef.mapShape`）·分流入口在 `mapgen.ts`·`zones.ts::zoneAllowsBacktrack` 把它归进**双向**那侧（照 `maze` 处理·兑现 §5.1「清空后可去任意相邻节点」）。
- **规模＝15–25 个节点**（作者 2026-07-25 拍）：够撑起割点谜题、一潜走不完，但玩家一记 ping 能看清全貌。实测 200 seed 交付 15–18，两端都留裕量。
- **怎么保证「多割点」**：借 `mapgen-scatter` 的撒点脊柱（真 2D `node.x`、y≡depth ⇒ 守「位置即深度」）→ 从入口 BFS 出生成树 T → 选若干瓶颈（其中**必有一个是最深节点的祖先**）→ 只删「跨瓶颈边界」的**非树边** ⇒ 瓶颈成割点，且 **T 恒在 ⇒ 全图恒连通**（这就是连通性证明）→ **在各组内部补弦**把环秩顶起来。
  - ⚠ **补弦那一步别删**：不补的话图会退化成一棵光秃秃的树——那时**人人都是割点**，「挑哪几个装」的选择就没了，正是本节要避免的线性推图。
- **配合每潜次 2–3 台装置**（§6）：`BOTTLENECK_TARGET=3` / `NODES_PER_BOTTLENECK=8` 就是照这个量级定的（瓶颈数跟着规模走、不是常数——切太多则每组太小、补弦无候选、图反而塌回树）。
- **割点算法**＝`src/engine/graph.ts::articulationPoints(map)`：迭代式 Hopcroft–Tarjan（显式栈·非递归，深图不爆栈）·与 `hopField` 同族的通用纯函数·复用 `undirectedAdj` 的无向口径。
- **门＝`scripts/playthrough-acephalum-mapgen.ts`**（模板承 `playthrough-warren-mapgen`）：A 纯函数正确性（链/环/星形/多分量/孤立点/重复边）· B **200 seed × 两档深度窗**的洞型不变量（规模 / 全连通 / 入口唯一且 `portalKind:'entrance'` / 割点数 ≥ 阈值 / 最深节点到入口必经割点 / 真瓶颈 ≥2 / 环秩不塌成树 / 双向边对称 / 坐标合法）· C **与暴力法逐图对拍**（逐个删点数连通分量——门不信任被测实现）· D 同 seed 逐字节同图。阈值一律「200 seed 实测最差值 + 裕量」并把分布打进日志。
- **本车道只负责拓扑 + 坐标 + 入口门户 + 银矿节点的钉位**（`SILVER_NODE_ID = 'a.silver'`）：节点内容（谁有菌 / 采集点存量 / 配方）属场态、装置、落点车道，这里一律给中性 `kind`。

### 7.2 通关正解（**实装期发现**·由门钉住·2026-07-25）

设计时只推出「切连通比平推值钱」；实跑之后发现更强的一条：**平推根本不收敛**。

- 再生量＝`ceil(Σ 相邻脏格计数 / 4)` ⇒ 采「最近的脏格优先」这种朴素平推，实测会在 `dirty ≈ 10` 上**原地打转打到天荒地老**：清掉一格，邻居们把它长回来的速度追得上你。
- **正解三步**：
  1. **银矿刻意留最后一份不采空** —— 那一格因此保持干净，路上少一场，且不成为再生源（§12.1 点名的那个决策）。
  2. **装置按「装完之后最大剩余连通块最小」挑割点**（一段贪心）—— 这正是 §7 那句「这次带的 k 台装哪 k 个收益最大」的可执行形式。
  3. **图切碎后逐片清空** —— 每片与外界断源 ⇒ 清完恒 0，不会回来。
- `playthrough-acephalum-endgame` 就是照这条打的，实测 **5 潜通关**（上限 10 潜，且每潜都断言有不可逆进展 ⇒ 无软锁）。
- ⇒ **这条被门钉住了**：谁把数值调到「平推也能过」，或把再生改成「掺自身 count」，门会红。数值调优时这是最先该看的一条约束。

---

## 8. 声呐：报感染，不报规模（作者 2026-07-25 定）

- 一记 ping 揭示全图（承 `sonar-fog-three-layer` #315/#316·无射程无升级）→ 玩家拿到的正是解 §7 割点题需要的**完整连通图 + 感染分布**。
- **只报「这个节点有没有菌」，不报数量、不报体型。**
- **这不是欺骗，是分辨率限制**——先例即 The Warren（「听得见一大团活物但没有分辨率」）。守 `perception-rework` #259 世界诚实轴与 `check-no-sonar-deception` 门（该门是**被拆符号残留**检查，本设计不引入任何被拆符号）。
- 红点＝**扫描快照**（既有语义·同猎手 `stalkerSonarBlip`）⇒ 感染图会随你的步数变陈旧 ⇒ **重新 ping 是一个真实的决策**。没 ping 过＝什么都不报（图还全黑时不画敌显·同女王 quirk #263）。

**实装（已落地）**：数据层单独一个文件 `src/ui/sonarAcephalum.ts`（纯数据·零 JSX·零 DOM），渲染层只负责把它给出的 **id 集**画成图元。

- 为什么单独一个文件：① `SonarScanPanel.tsx` 已贴着 `check-file-budget` 的 ratchet 条目（1141 行）；② 门（`playthrough-acephalum-traverse` §7）要能**不拉整棵 React 树**就把红点集钉死。
- 出口是 **id 集合**，`count` / 体型一个都不外泄（画出来的点也一律等大·守 `ui-tidy-preference`）。战斗屏里几只、各几下全是明牌；远看只知道「那儿有」。
- 快照取样与 `SonarScanPanel` 的扫描波记账**共用同一个 `sonarScanKey`**（`generatedAt|startNodeId|lastScanTurn`）＝单一来源（两处各写一份必漂：波重播了而红点没刷新，或反过来）。
- **快照的生命周期**（`sonarInfestedSnapshot` 的 `infestSnapshot`·下个 session 最容易误读成「活读数」的一处）：它是**模块级**变量、**跨组件挂载持久**（照抄 `SonarScanPanel::sweepPlayedKey` 的房规——面板会随事件视图卸载重挂，挂在组件 ref 上则每次重挂都按当时真值刷新一遍＝快照语义当场失效）、**纯派生态不入存档**、**只按 `sonarScanKey` 失效**（新 ping / 换图 / 换潜次）。⇒ 渲染层读到的红点集**不是**此刻的感染态：`acephalumSonarMarks(state).infested` 才是活读数（供门与调试用），玩家看到的永远是上一记 ping 的样子。


- 非菌势 run 恒 null ⇒ 标记层逐字节不变。

---

## 9. 氧气与死亡（无脚本死）

- 氧气本就以「剩余回合数」计（`Stats.oxygen`），战斗每个行动按 `costOxygenTurns` 扣 ⇒ **战斗＝纯氧气支出**，因为它不还手。
- **离开洞穴必须走回入口门户**（作者 2026-07-25 拍）：**不能在洞内任意节点直接上浮**。⇒「回程」是一段真实的、要花氧的路，`深入 = 承诺` 这条主柱才成立。
- > ~~入口银结核采空后入口本身也会长菌 ⇒ **收工那一场也要打**~~ → **整条作废（作者 2026-07-25 二次拍·改设计 B 第 1 条）**：洞口立着**科技派之前留下的一台抑菌装置**，它一直在运转 ⇒ **入口永久恒干净**，起手永远不开战、随时上得去。银矿挪到了第二个节点（§12.1），采空的代价落在**那一格**，不再危及出口。
- 唯一死法：**深入之后付不起回程的氧**。全程可计算（§0/§3），全程可拒绝（浅处），只在玩家自己关掉退路之后才不可拒绝（§5.3）。
- **封闭洞穴低氧无出路＝作者有意的 attrition**（承 `combat-exit-semantics`）；本 boss 不引入任何新的致死路径。

**实装（已落地·两道门合起来才等于「离洞必须走回入口门户」）**：

| 缝 | 判据 | 落点 |
|---|---|---|
| 洞内不能自由上浮 | `zone.acephalum` 的 `canFreeAscend:false`（＋非 `ascent_point` 节点） | `engine/ascent.ts::isZoneAscentBlocked`（既有） |
| **失保出口也关掉** | 本 `mapShape` 另关了「凿穿洞顶」的 emergency —— 否则**付一次减压病就能绕开整条回程账** | `engine/ascent.ts` |
| **战斗里的「弃战上浮」被挡** | 脚下这一格没清干净 ⇒ 上不去 | `acephalum-run.ts::acephalumAscentBlockReason` → `ascent.ts::isCombatAscentBlocked` |

> **为什么要第三条**：`isZoneAscentBlocked` 在 `kind:'ascent_point'` 的节点上恒 false ⇒ 只要上浮口那一格还脏，「走过去 → 自动开战 → 立刻弃战上浮」就是一条**零成本绕行**，那一场永远不用打。按钮层是主门、`executeAscent` 是纵深防御。
>
> ⚠ 改设计 B 之后入口那一格不会再脏 ⇒ 这条在**现行地图**上恒返回 null、看起来像空转。**照留**：它对任何 `ascent_point` 都正确（将来多出口 / 深处再开一个上浮口），且这条缝一旦重新裂开是**静默的**。

由 `playthrough-acephalum-traverse` §4 守，**带非空对照**：同一颗失保按钮在蓝洞 `maze` 上仍照常生效 ⇒ 关的是本 zone 不是全局。

---

## 10. 结局（作者 2026-07-25 **已拍：要做**）

一路清到最后一间时，它被压缩成一团。此时它第一次表现出「个体性」——**因为只剩一团了，它被迫成为一个「它」**。

- 与 The Warren 互为镜像：女王是**一个自我被压成纯功能**；菌势是**一堆功能被逼出一个自我**。
- 不需要它突然长出攻击力就能有高潮。
- **触发＝全图隔离 / 清空完成**。
- 演出的具体文案 —— 作者 2026-07-25 **暂过**（现有文案可用·真要重写时不受机制约束）。图鉴条目处理仍 defer（§14.2）。

**实装（已落地）**：

| 件 | 落点 |
|---|---|
| 完成判据 | `acephalum.ts::isFieldFullyContained(map, infestation, clean)`＝`sealed ∪ 已清空` 覆盖**每一个**节点 |
| 结局事件 | `ACEPHALUM_ENDING_EVENT_ID = 'acephalum.only_one_left'`（`src/data/events/acephalum.json`·已注册进 `zones.ts::EVENT_DB`·quirk #260）·**零战斗零伤害** |
| 一次性标记 | `acephalumClearedFlag(diveMapId)` → `flag.acephalum_cleared.<diveMapId>`（`profile.flags`·**每张持久图各一个**·2026-07-25 复审收口：置位判据是 zone 级、消费却在存档级，全局单 flag ⇒ 第二个菌势洞开局即已通关态·静默） |

- **判据刻意是并集而不是「全部 sealed」**：「全部 sealed」在数据上不可能（银存量只供得起个位数台装置，洞有 15–25 个节点）。清空而未钉住的节点在此刻同样算数——而且这个状态**是稳定的**：`regrow` 只从「非干净的邻居」取源，全图皆 0 时任何一格的再生量恒 0 ⇒ 判定为真之后不会因为玩家再走几步就自己变回假。
- **flag 刻意不是 `story.*`**：`story.` 前缀要在 `engine/story.ts` 登记、要被主线链消费，而 #300 把主线整个白板删了（quirk #258·同 `poi.anchor.warren` / `poi.anchor.scarlet_tyrant`）。当前**唯一消费者是它自己**（守「结局只放一次」＋ §6.2 的「通关后不再长菌」）。将来主线要认这场胜利，**另起**一个 `story.*` 由那时的节拍事件置位，别改这个。
- 由 `playthrough-acephalum-endgame` §4 守：覆盖完成的**那一刻**进结局、**恰好一次**；事件解析得到；通关后重进洞再次清空**不再触发**。

---

## 11. 引擎映射（复用 vs 新增）

### 11.1 复用（已核对代码真值）

| 复用点 | 位置 | 用途 |
|---|---|---|
| `hopField(map, sources, maxHops?)` | `src/engine/graph.ts:42` | 通用无向 BFS 跳数场——邻接/距离查询（§4 再生、§7 割点分析的基础） |
| `PersistentDiveMap{ id, map, explored, portals }` | `src/types/dive.ts` | **持久层载体**。其档头写明「运行时突变机制〔未来〕在此就地改写」——**本 boss 已成为这条未来的第一个用例**（§11.2·但走的是「另开兄弟字段」，`map` 一字未改） |
| `profile.diveMaps: Map<string, PersistentDiveMap>` | `src/types/state.ts:103` | 跨潜次持久（§6.2） |
| `profile.warrenHunt`（含 `lastVisitDay`·真条件字段·不 bump SAVE） | `src/types/state.ts:132` | **持久化范式先例**：boss 追猎态挂 profile、`createInitialProfile` 不种、`hydrateGameState` 不补 |
| `resolveDamage`（玩家↔敌对称·`max(0,攻−防)`·必中·删闪避） | `src/engine/combat.ts`（#290） | §3 次数血条必须作为**目标侧变换**接在它上面 |
| `ZoneDef.mapShape` | `src/types/dive.ts` | §7.1 **已加一档 `'acephalum'`**（现为 `'layered'｜'maze'｜'warren'｜'acephalum'`） |
| `RUN_CARRY_WEIGHT = 15kg` 背包硬上限 | `weight-systems` | §6 装置数量的天然门槛（4kg/台 ⇒ 3 台） |
| `startDiveFromPoi` → `startDiveIntoPersistent` 持久轨 | `src/engine/dive-start.ts` | §12.2 落点（走 `seaEntry`·**不是** `caveEntry`） |
| `playthrough-warren-mapgen`（200-seed 拓扑不变量门） | `scripts/` | §7.1 割点门的模板 |
| `combat-warren.ts::finalizeSwarmRelocate` 的外移先例 | `src/engine/` | §11.2 `combat-flee.ts` 照同款理由 + 同款 `import type` 回指（ESM 循环加载安全） |
| `engine/state.ts::acquireIntoProfile`（`story.setsFlag` 单点） | `item-as-unlock-reveal` | §6.1 图纸入袋自动置 flag（不论从哪条路拿到·sticky·幂等） |

### 11.2 新增（全加法·**下表是实际落点，不是建议**）

**新文件（5 个）**

| 文件 | 职责 |
|---|---|
| `src/engine/acephalum.ts` | **场态纯函数**（零 RNG·不改入参）：`regrow` / `advanceClock` / `refillBetweenDives` / `initialInfestation` / `nodeCap` / `effectiveCleanSet` / `isFieldFullyContained` / `fleeLandingNode` / `buildAcephalumEncounter` / `compositionFor`；持久层接线 `readAcephalumField`（**唯一做派生的地方**）· `ensureAcephalumField` · `sealNode`（唯一写门）· `harvestSilverNodule`（唯一写门）；以及全部 id / 常量的**单一来源** |
| `src/engine/acephalum-run.ts` | **真实一局的接缝**：`acephalumContext(state)` 是**唯一短路判据**（`zone.mapShape==='acephalum'` ∧ 持久图存在——**不是**「图上有没有菌」，后者在全清之后会把整套规则悄悄关掉）；`applyAcephalumBetweenDives` / `acephalumMoveBlockReason` / `acephalumTransitPatch` / `acephalumArrivalEncounter` / `acephalumAscentBlockReason` / `applyAcephalumFlee` / `acephalumFleeBlockedReason` / `acephalumNodeActions` |
| `src/engine/mapgen-acephalum.ts` | `generateAcephalumMap`（§7.1） |
| `src/engine/combat-flee.ts` | flee 一族从 `combat.ts` **整条外移**（`fleeEngagedSurcharge` / `fleeBlockedReason` / `finalizeFlee`）——`combat.ts` 顶着 `check-file-budget` ratchet，与其挤不如把「怎么活着离开一场战斗」这条缝搬出来自成一处（先例＝`combat-warren.ts::finalizeSwarmRelocate`）。**ratchet 条目随之 1171 → 1160**。零回归：非菌势 run 上与外移前逐字节等价 |
| `src/ui/sonarAcephalum.ts` | 声呐感染红点**数据层**（§8·纯数据零 JSX） |

**改到既有文件的加法**

| 新增 | 实际落点 | 说明 |
|---|---|---|
| 割点计算 `articulationPoints(map)` | `src/engine/graph.ts` | 迭代 Hopcroft–Tarjan（显式栈）·与 `hopField` 同族的通用纯函数·§7 谜题与 §7.1 门共用 |
| 感染态 / 隔离态 / 银矿存量 | `PersistentDiveMap` 的**兄弟字段**：`infestation?: Record<string, InfestationCell>` / `sealed?: string[]` / **`silverNoduleTaken?: number`** | **纯加可选字段 ⇒ 未 bump `SAVE_VERSION`**（quirk #99）·纯 Record/数组（不是 Map/Set）⇒ 不碰 `saveReplacer/saveReviver`·**绝不改写 `map`**（那是首次生成即冻结的） |
| 移动时钟 / 来时节点 | `RunState.acephalumSteps?: number` / `RunState.prevNodeId?: string` | §4/§5.2.1·additive·唯一写点＝`acephalumTransitPatch`（展开在 `dive-move.ts::applyTransit` 更新 `currentNodeId` 的同一点 ⇒ 时钟与位置永不脱节） |
| 次数血条 | `EnemyDef.hitsToKill?` + `combat-mechanics.ts::capHitDamage`，挂在 `combat.ts:633` | §3·不带该字段的敌人纯 identity·门 (f) 守 `hitsToKill ≡ hp` |
| 通行 / 到站 / 出洞 | `dive-move.ts` / `dive-start.ts` / `ascent.ts` 各接一条短路 | §5/§9·非菌势 run 恒短路 ⇒ 逐字节不变 |
| 洞内三个动词 | `dive-actions.ts::installInhibitor` / `mineSilverNodule` / `inspectAcephalumDevice` | §6/§12.1·可用性谓词统一走 `acephalumNodeActions` |
| 抑菌装置 / 图纸 / 银质结核 | `src/data/items.json` 三条 | §6.1·装置 `category:'consumable'` 是**机制选择**（只有 consumable 才进「行前装包」`dive-start.ts::applyCarryItems`）·刻意不给 consumable 元数据 ⇒ 战斗「使用道具」不列它 |
| 港口组装 | `engine/port.ts::assembleItem` / `canAssembleItem` 读 `assembleCost.unlockFlag` | §6.1 解锁链第二段 |
| Otto 问询 | `src/data/npcs/otto.json`（`visibleIf` + `setFlag`） | §6.1·承 `npc-progression-dialog` |
| zone / anchor / 事件 | `zones.json` / `chart_pois.json` / `events/acephalum.json` | §12.2 |
| 三体型敌人 | `src/data/enemies/acephalum.json`（+ `gen:enemies` 重生 `registry.generated.ts`） | §3·专属占位 `band.acephalum`·无 zone 引用 ⇒ 永不被随机 `pickEnemy` 选中 |

---

## 12. 落点 / 主线门（**机制已实装 · 主线接入仍占位**）

### 12.1 入口节点 + 银矿节点（作者 2026-07-25 拍 → **同日二次改设计 B·下表是现行真相**）

> ~~**入口节点有银结核，采空之后入口也会长菌**；采空的代价是**入口失守**，收工那一场也要打（§9）。~~
> → **改为（作者 2026-07-25 二次拍·改设计 B 第 1/2 条）**：
> **① 入口＝科技派之前留下的一台抑菌装置**（叙事物件）⇒ **入口永久恒干净**，且**不消耗玩家的装置数**。
> **② 银矿挪到第二个节点**（入口的**相邻**节点）——采空的代价落在**那一格**，不再危及出口。
> ⇒ 原「入口产银 → 采空 → 入口失守 → 收工也要打门口那一场」整条**作废**，别再长回来。

| 节点 | 行为 |
|---|---|
| **入口节点**（洞口那台预置装置） | **永久恒干净**：永不被感染、不参与再生、不作为邻居来源。**无条件** —— 玩家出得去的底线保证不再挂在任何状态上。安装动作在此恒不可用（那台是白送的、不许再叠一台） |
| **银矿节点·银未采空** | 干净（**派生的**，不进 `sealed`——落进去就得在采空那一刻删掉，而 `sealed` 是只增不减的棘轮） |
| **银矿节点·银已采空** | **转为普通节点**：可被感染、可作再生来源、也可以**花掉一台装置**被永久隔离 |

**经济学（形状没变，只是落点从入口挪到了第二格）：**

- **补给点是消耗品，而你必须花掉它才有进度。** 银＝装置＝唯一的永久进度（§6）；每采一次，就离「连那块干净地皮也没了」近一步。
- **由此长出一个纯玩家决策，且不需要任何数值**：这趟多采一份银多造一台装置，还是留住最后那点银、保下那一格？（`playthrough-acephalum-endgame` 的通关正解就选了「留一份不采空」·§7.2）
- **采空后有反馈回路（要的就是这个）**：那一格一旦可被感染，它同时也变成邻居的再生来源 ⇒ **整个洞会因为你的开采而变难**。而且它离出口只有一步 ⇒ **是你天天要路过的那一格**，体感落在正确的地方。
- **不锁死**：外部另有银来源（§6.1）；且玩家随时可以花一台装置把那格重新钉死。采空是代价，不是绝路。

**实装（已落地·`src/engine/acephalum.ts`）**：

| 件 | 落点 / 值 |
|---|---|
| 入口 id 口径 | `entryNodeId(pmap)`＝`portals` 里第一个 `kind==='entrance'`，缺则退回 `map.startNodeId` |
| 入口那台装置 | 读点 `readAcephalumField` **强制并入** `sealed`（**不是**「首次写入的默认值」——那样一份被写坏的存档就能把门口弄丢） |
| 银矿节点 id | `SILVER_NODE_ID = 'a.silver'`（mapgen 钉位）；`silverNodeId(map, entry)` 取法两段：认这个稳定 id（**当且仅当它真是入口的邻居**），否则退回**入口邻居里 id 最小者**（排序 ⇒ 确定性·手搭夹具图也取得到） |
| 存量 | `SILVER_NODULE_TOTAL = 8` / `SILVER_NODULE_PER_HARVEST = 2` ⇒ **4 次采空**；配方 1 块/台 ⇒ **总共可造 8 台**（**占位·待作者统一调**） |
| 「已采空」 | **派生**自 `pmap.silverNoduleTaken`（`remaining <= 0`）——不另存布尔 ⇒ 结构上不可能漂成「还有余量却已采空」。旧的 `entryDepleted` + `entryNoduleTaken` 双字段**已合并成这一个** |
| 唯一写门 | `harvestSilverNodule(pmap)`（采矿）/ `sealNode(pmap, nodeId)`（安装）——别在别处 `pmap.sealed.push(...)`，那会绕开「同时把该节点清零」半条语义 |
| 采集能力门 | `mine`（岩凿·`capability_mechanism`）＋ 承载门（重量制·先查后凿） |

> **8 是这么定的**（占位）：mapgen 实测真瓶颈 3–5 个 ⇒ 解题必需 3–5 台；**+1** 把采空的那格钉回去（这正是上面的反馈回路，得付得起）；**+2** 余量（钉错一两次 / 为退路多买一扇门）。⇒ 落在 6–8，取上界。**远不够**把 15–25 个节点全钉死——否则「装哪 k 个」的取舍当场消失。另有硬约束：它必须 **> 单潜次背得下的台数**（`floor(15/4)=3`），否则「多潜几次攒装置」这条循环不成立。由 `playthrough-acephalum-device` §6 守。

> **叙事上最狠的一层**：洞自己供给了消灭它的手段——而你每挖一次，就把那份供给所在的地皮往它嘴里推一寸。门口那台不是你的功劳，是**之前下来的人**留下的。

### 12.2 其余落点（**已实装为 dev 可玩占位**）

| 件 | 实际值 |
|---|---|
| zone | **`zone.acephalum`「穿岩洞系」**（2026-07-26 地名整批重取·「黄壁洞」/「明黄岩窟」皆中间态·名册 §1.1）·`mapShape:'acephalum'`·`canFreeAscend:false`·`requiresFlags:['flag.acephalum_discovered']`（**当前无任何事件置位 ⇒ 正常游玩不可达·纯占位**·同 `zone.warren` / `zone.scarlet_tyrant_grounds` 先例）·**`regionId:'slope'`**（2026-07-25 同日续·落点定案后填上·原来刻意不填是因为归属未定） |
| POI | **`poi.anchor.acephalum`「泡岩窟」**（2026-07-26 同批·名册 §1.1·⚠ 名字先行＝将来 mapgen 的形状约束「密集扎堆小室」·现状未实现）·**`owner:'lighthouse.ch1_slope_outpost'`**（相对偏移 `+0.04,+0.10` ⇒ 绝对 `0.328,0.881`·距前哨 0.108 < 陆坡区 radius 0.164）·**不带 `story` 块**（quirk #258：带 `story` ＝ `check-mainline-reachable` 认的主线 beat，在 #300 空主线框架下必红·先例＝warren / scarlet 路线 P） |
| **持久轨** | ⚠ **`seaEntry: { seaId: 'sea.acephalum' }`——不是 `caveEntry`**。`caveEntry` 会改用 `generatePersistentCaveMap`（另一套门户生成器·**不看 `mapShape`**），把割点拓扑整个绕开；`seaEntry` 这条轨复用 `generateDiveMap` ⇒ 正常分流到 `generateAcephalumMap`。命名空间 `sea.*` 是该轨的既有约定（别新造第三种） |
| 为什么必须持久 | 感染态 / 隔离态（装置棘轮·含洞口那台预置的）/ 银矿存量**全部住在 `PersistentDiveMap` 上** ⇒ 没有 `run.diveMapId` 这只 boss 就是**一个空洞** |
| 深度窗 | ~~**`depthRange:[45,145]`**（2026-07-25 同日续·作者定案）——**跨度 100m 不是占位**（车道② 实测：≤120m 跨度环秩最好；200m 以上图会偏竖井、割点谜题掉档·**跨度只平移不改宽**）；**绝对深度 45–145m 是落点定案**~~ ⚠ 2026-09-02 核对：现状＝**`depthRange:[45,85]`**（`src/data/zones.json` `zone.acephalum`·#342 `0d54638` 2026-07-26 作者对着实装洞图改：跨度 100m 时 18–23 个节点被摊成竖井 + 长隧道，收到 40m 房间才挤到一起、颈变短、长出岩柱；收到 25m 则房间边界熔掉——理由全文见该条 `_placeholder_doc`）。「跨度只平移不改宽」那条随之作废，**改跨度先按 `docs/infra/ui-shoot.md` 截 `?editor=playtest` 洞图看**。绝对深度仍是陆坡区·入口 45m ⇒ tier 0 ⇒ 深度恒放行。原 180–280m 是贴 §6.1b「银是深区料」的占位，那条已作废 |
| zoneTag | `zoneTagsByDepth` 按洞口 / 洞深分段：`0–70m: ['cave','slope']`（洞口开在陆坡上·吃陆坡事件池）、`70m 以下: ['cave']`。⚠ `tagsForDepth` 是**取最后一个 minDepth ≤ depth 的段、整段替换**（不是并集） |
| dev 怎么进 | `?dev` 下海图上的「占位锚点现身（dev）」按钮（`SeaChartView`·数据驱动置位全部占位 anchor 的 `requiresFlags`）→ 这条就出现在图上、可出海 |
| 事件 | `src/data/events/acephalum.json`＝`acephalum.entry_device`（调查洞口那台装置 → 发图纸）+ `acephalum.only_one_left`（结局）·**已注册进 `zones.ts::EVENT_DB`**（quirk #260·`check-event-registered` 门守） |

- **洞里刻意不配 `ambushEncounters` / `hunts` / `gates`**：这洞里唯一的敌人就是菌团（§8）——撒别的 ambient 敌人会与通行层「按 encounterId 前缀归属节点」的回写判据打架。
- ~~**深度柱归属仍未定**——硬约束是**热液 t4 或海沟 t4**（§6.1b）。~~ **已拍（2026-07-25 同日续）：陆坡区 · 入口 45m · tier 0**（深度轨口径也早已从「深度柱」换成「灯塔深度上限」·quirk #281）。落点表见 [深海回响_Ch1四boss名册.md](深海回响_Ch1四boss名册.md) §5。**这只 boss 的门是「建成陆坡前哨」**（owner 灯塔不在 `profile.lighthouses` 里 POI 就不出现·`chart.ts::isLit`）＋ 发现 flag ＋ 银——**不是深度**。
- **越往深处回报越好 —— 具体回报内容仍 defer**（作者 2026-07-25 二次拍时确认继续 defer）。⚠ 它现在多背一层意义：§6.2「通关后洞里不再长菌」把这里变成一张安全资源图，**深处放什么决定了打完之后还回不回来**。
- **真实主线接入随 #300 主线重建 defer**：发现门 `flag.acephalum_discovered` 的置位源 / 章尾归属 / 打赢的 `story.*` flag——**别在空白板上替作者铺**（同猩红暴君的处理）。

---

## 13. 实装拆分（lane 计划 · **六条全部完成 · 2026-07-25**）

| lane | 状态 | 最终落在哪些文件 |
|---|---|---|
| ① 战斗层 | ✅ | `types/enemies.ts`（`hitsToKill`）· `engine/combat-mechanics.ts`（`capHitDamage`）· `engine/combat.ts:633`（唯一挂点）· `data/enemies/acephalum.json` + `registry.generated.ts` · `ui/CombatView.tsx`（分格血条）· `scenarios/combat/acephalum_legion_*.json` ×4 · `scripts/check-enemy-refs.mjs` 规则 (f) |
| ② 地图层 | ✅ | `engine/mapgen-acephalum.ts`（新）· `engine/mapgen.ts`（分流）· `engine/graph.ts`（`articulationPoints`）· `types/dive.ts`（`mapShape` 一档）· `engine/zones.ts`（`zoneAllowsBacktrack`）· `scripts/playthrough-acephalum-mapgen.ts` |
| ③ 场态层 | ✅ | `engine/acephalum.ts`（新·全部纯函数）· `types/dive.ts`（`infestation` / `sealed` / `silverNoduleTaken` 三个兄弟字段 + `InfestationCell`）· `types/state.ts`（`acephalumSteps` / `prevNodeId`）· `scripts/playthrough-acephalum-field.ts` |
| ④ 通行层 | ✅ | `engine/acephalum-run.ts`（新·接缝）· `engine/combat-flee.ts`（新·flee 一族外移）· `engine/dive-move.ts` · `engine/dive-start.ts` · `engine/ascent.ts` · `ui/NodeSelectView.tsx` · `ui/sonarAcephalum.ts` + `ui/SonarScanPanel.tsx` · `scripts/playthrough-acephalum-traverse.ts` |
| ⑤ 装置层 | ✅ | `data/items.json` 三条（装置 / 图纸 / 银质结核）· `engine/dive-actions.ts`（三个动词）· `engine/port.ts`（组装 + `unlockFlag`）· `data/npcs/otto.json` · `ui/itemIcons.tsx` · `scripts/lib/economy-dag.mjs` + `docs/economy-dag.mmd` · `scripts/playthrough-acephalum-device.ts` |
| ⑥ 落点 | ✅ | `data/zones.json`（`zone.acephalum`）· `data/chart_pois.json`（`poi.anchor.acephalum` + `seaEntry`）· `data/events/acephalum.json` + `engine/zones.ts::EVENT_DB` · `ui/SeaChartView.tsx`（dev 现身按钮）· `scripts/playthrough-acephalum-endgame.ts` |

**5 条新 regress 门**（`scripts/regress.mjs` 自动收 `playthrough*.ts` ⇒ 无需注册）：

| 门 | 钉什么 |
|---|---|
| `playthrough-acephalum-mapgen` | 拓扑不变量（200 seed × 两档深度窗 + 暴力对拍 + 确定性） |
| `playthrough-acephalum-field` | 场态数学（确定性 / 不破上限 / 隔离即断源 / 割点封锁整片效果·**每条配非空对照**） |
| `playthrough-acephalum-traverse` | **接线**（同一套数学有没有真挂在一局上）：推进门 / 移动时钟 / 逃跑落点 + 模糊测试 / 出洞 / 战斗收束回写 / 声呐层 |
| `playthrough-acephalum-device` | 玩家的永久进度：重量闸门 / 安装门 / 跨潜次棘轮 / 割点整片 / 银矿 / 两件料不同 |
| `playthrough-acephalum-endgame` | **唯一一条跑真实数据的**：真 zone + 真 anchor + 真事件，一趟程序化通关（实测 5 潜）+ 解锁链 + 结局恰好一次 + 通关后不再长菌 |

- 并行按 `cowork-parallel-agents` 车道纪律（共享主树·严格无重叠·合并后必跑完整 regress）——本次照此执行，合并后全量 **98/98 绿**。
- 沙箱回归＝ **`npm run regress:sandbox`**（quirk #274）。
- `docs/QUIRKS.md` / `docs/archive/CHANGELOG.md` 是 append-only：**只在 `main` 整合时写**（`check-append-only-docs` 门）。

---

## 14. 已砍 / defer / 已核实 / 待拍张力

### 14.1 已砍（作者 2026-07-25 · 别再长回来）

1. **毒（中毒状态 → 每 tick 额外一次判定；以及「毒随再生传给下一代菌团」的传播变体）——不做。** 作者：太复杂了，先不做；装置可能就够了。
   - 保留记录：原始设计里「免疫出血（撕裂）、不免疫中毒」是把毒设成针对本 boss 的**二级选项**。它与装置在**同一根轴**（削减再生）上，因此**砍掉不会有任何东西塌**。若将来要捡回来，前置是 `combat-status-system`（设计锁定·未实装）。
2. **孢子代价（击破菌团抬高氧耗 / 压体力上限）——不做。** 张力已由「退路会长回来」（§5.3）提供，不需要附加惩罚层，且砍掉它保住了「它对你没有敌意，它不是掠食者，它是天气」这个内核。
3. **「不给它名字直到最后一间」的图鉴合并机制——不采用**（作者已定名菌势 / The Host）。
4. **入口失守（银采空 → 入口可被感染 → 收工也要打门口那一场）——作废**（作者 2026-07-25 **二次拍**·改设计 B 第 1/2 条）。入口＝科技派留下的那台装置，**永久恒干净**；银矿挪到第二个节点，代价落在那儿（§12.1/§9）。⚠ 这条曾是 v0 里被反复强调的「最狠的一层」，**读到旧描述别以为是遗漏**。
5. **「门槛用重量、不用钱、完全不碰经济系统」——作废**（作者 2026-07-25 **二次拍**·改设计 A 第 4 条）。重量仍管「每潜带几台」，但**组装要金币 30**（占位），`assembleCost` 已登记进 economy-dag 的建造账单扫描（§6）。
6. **「v0 用 `item.vent_sulfide` 占位、经济重做后一行换成银结核」（原排期方案 A）——作废**（作者 2026-07-25 **二次拍**·改设计 A 第 5 条）。银质结核 `item.silver_nodule` **已真建**（T4·`structural`），占位料退役（§6.1a/§6.1b）。⚠ **保留**的是那条警告：材料经济重做落地时**别另起一个平行的银材料**。
7. **命中次数 1 / 3 / 10 —— 改成 2 / 5 / 10**（作者 2026-07-25 二次拍·§3）。`hp=1` 让「一击一格」在数据上不可验，别改回去。

### 14.2 数值 / 内容 defer（`defer-number-tuning` · **作者稍后一次性拍**）

代码里全部相关常量都是占位、集中放置，改它们不必碰逻辑：

| 项 | 常量 / 位置 |
|---|---|
| 节点菌团上限曲线 | `acephalum.ts::CAP_MIN` / `CAP_MAX` / `nodeCap` |
| 再生量公式 | `acephalum.ts::SPREAD_DIVISOR` / `REGROW_EVERY_STEPS` |
| 三体型在各深度的分布 | `acephalum.ts` 的 `LARGE_/MEDIUM_ONSET_DEPTH` 等阈值 |
| 装置重量 / 金币造价 | `items.json::item.acephalum_inhibitor.weight`(4) / `assembleCost.gold`(30) |
| **银存量与单次采集量**（＝装置总数的总闸门） | `acephalum.ts::SILVER_NODULE_TOTAL`(8) / `SILVER_NODULE_PER_HARVEST`(2)——**要保证够封关键割点 + 余量、且 > 单潜背得下的台数** |
| 敌人 threat / speed / 掉落量 | `data/enemies/acephalum.json` |
| mapgen 规模与瓶颈数 | `mapgen-acephalum.ts::SCATTER_TARGET_N` / `BOTTLENECK_TARGET` / `NODES_PER_BOTTLENECK` / `CYCLE_RANK_TARGET` |
| 每回合可落判定次数与氧耗 | 战斗行动侧（非本 boss 专属） |

⚠ **调数值时的硬约束**：`playthrough-acephalum-endgame` 钉住「**平推不收敛**、正解＝留银 + 挑割点 + 逐片清」（§7.2）。把数字调到平推也能过，那条门会红——**那是设计，不是门太严**。

**内容 defer**：深处回报内容（§12.2·现在还多背一层「打完之后还回不回来」）· 落点深度柱归属（热液 t4 / 海沟 t4 二选一）· 洞的绝对深度窗 · 图鉴条目处理。结局演出文案**作者已暂过**（不再 defer）。

> **已从本表移出（2026-07-25 已拍·见 §15）**：三体型中文名与命中次数、`role` 归属、洞的规模、每潜次装置数量级、装置来源与配方、解锁链、入口 / 银矿归属、离洞方式、结局做不做、通关后是否再长菌。

### 14.3 已核实（实装期逐条结清）

1. ~~**逃跑落点的挂点**：现有 flee 未见在 `dive-*.ts` 里选择落点节点，很可能是新语义~~ → **已核实：确实是新语义**。原 flee ＝「原地站着喘气 + 回 rest/corpse 子阶段」，全库没有任何落点决策点。新增＝决策纯函数 `acephalum.ts::fleeLandingNode`（可注入 rng）＋ 回写 `combat-flee.ts::finalizeFlee`；flee 一族因此**整条从 `combat.ts` 外移**到新文件 `combat-flee.ts`（`check-file-budget` 压力·ratchet 1171→1160）。非菌势 run 上逐字节等价旧语义。**顺带定死一条**：逃跑**不推进**再生时钟（§5.2.1）。
2. ~~`role:'boss'` 分配~~ **已拍并实装**：超大菌团 `role:'boss'`，其余两档 `'gatekeeper'`。符合 quirk #236「boss 收窄到 ch1 四分支 capstone」——菌势＝科技派·分布主义那一支。
3. ~~**`check-enemy-refs` 只对有 `phases` 的 boss/miniboss 验阈值降序**~~ → **已核实：菌势不用 `phases`，那条规则直接跳过、降级安全**。同门另**新增**了规则 (f)（`hitsToKill ≡ hp`）专守本 boss。
4. ~~**次数血条与既有战斗 baseline**~~ → **已核实：零重录**。`capHitDamage` 对不带 `hitsToKill` 的敌人是纯 identity，47+ 条 combat baseline 一条都没动。
5. ~~**`PersistentDiveMap` 就地突变是第一次真用**~~ → **已核实：走的就是「另开兄弟字段」那条路**，`map` 一字未改。落地的是**三个**字段：`infestation` / `sealed` / `silverNoduleTaken`（原设想的 `entryDepleted` + `entryNoduleTaken` 双字段**已合并成后一个**，「已采空」改为派生 ⇒ 结构上不可能漂）。**未 bump `SAVE_VERSION`**（quirk #99 纯加字段），读点 `?? 默认` 兜底收口在 `readAcephalumField` 一处。
6. ~~声呐低分辨率的 UI 表达~~ **已拍并实装**：声呐报感染就行了，不另做图元体系（§8·数据层 `ui/sonarAcephalum.ts`）。

### 14.4 已知张力（**作者待拍**·实装期浮现·不属本 SPEC 的机制缺陷）

1. **岩凿与潜水刀同占 `tool` 槽** ⇒ 想在银矿那格采矿就得把刀卸了下水。有意思的是这**反而演出了 §3**（攻击力对本 boss 无意义 ⇒ 赤手也是一击一格），`playthrough-acephalum-endgame` 就是拿岩凿 + `action.fist` 打完全程的。但「二选一」是不是作者要的手感，**待拍**。
2. **武器中途换装**（把武器当背包物品带下水、代价是负重）—— 作者已拍**另开 session 单独做**，**不属本 SPEC**。这里只登记它与上一条的关系：那摊落地后，张力① 大概率自动消解。

---

## 15. 拍板状态（2026-07-25 · 一次拍完 + 同日二次改设计 · **机制层已全部实装**）

设计层**全部拍完并落地**；剩余只有数值（§14.2）与两条待拍张力（§14.4）。

| # | 决策 | 现行结论（＝代码真值） |
|---|---|---|
| 1 | 三体型中文名 | 迷你菌团 / 菌团 / 超大菌团（`enemy.acephalum_legion_s/m/l`） |
| 2 | 命中次数 | ~~1 / 3 / 10~~ → **2 / 5 / 10**（二次拍·§3·门 (f) 守 `hitsToKill ≡ hp`） |
| 3 | `role` 归属 | 超大＝`role:'boss'`；其余两档 `'gatekeeper'` |
| 4 | 洞的规模 | **15–25 节点**（实测交付 15–18） |
| 5 | 每潜次装置数 | **2–3 台**（装置 4kg / 背包 15kg ⇒ 上限 3·门实算守） |
| 6 | 装置来源 / 配方 | 洞内材料 + 港口组装；~~v0 用 `item.vent_sulfide` 占位~~ → **银质结核 `item.silver_nodule` 已真建**。配方＝**银 ×1 ＋ 锰结核 ×1 ＋ 金币 30**（二次拍·§6.1） |
| 7 | 解锁链 | **新增（二次拍）**：调查洞口那台装置 → 图纸 `item.acephalum_blueprint`（自动置 `flag.acephalum_blueprint`）→ 回港找 **Otto** 谈（置 `flag.otto.acephalum_device`）→ 才能组装 ⇒ **第一潜必然纯侦察** |
| 8 | 入口节点 | ~~放银结核·采空后入口也会长菌~~ → **科技派留下的一台抑菌装置·永久恒干净·不消耗玩家装置数**（二次拍·§12.1） |
| 9 | 银矿节点 | **新增（二次拍）**：**入口的相邻节点**（`a.silver`）；采空后可被感染 / 可作再生源 / 也可花一台装置钉死 |
| 10 | 离洞方式 | **必须走回入口门户**，洞内不可自由上浮；未清干净时**战斗里的弃战上浮也被挡**（§9） |
| 11 | 再生时钟 | **移动节点才算一回合**（战斗回合不计；**逃跑也不计**·实装期定） |
| 12 | 通关之后 | **新增（二次拍）**：`flag.acephalum_cleared.<diveMapId>` 之后**洞里不再长菌**，变成一张安全的资源图（§6.2） |
| 13 | 结局 | **做**——全图 `sealed ∪ 已清空` 覆盖时触发「它被逼成一个『它』」（`acephalum.only_one_left`·普通 flag 非 `story.*`）。**文案作者已暂过** |
| — | 逃跑落点 | 来时节点 → 离入口更近者 → 随机（§5.2.1·可注入 rng） |
| — | 声呐 | 只报感染，不报数量/体型；不另做图元（§8） |
| — | 毒 / 孢子 / 入口失守 / 重量即唯一门槛 | **砍掉**，别长回来（§14.1） |

**仍 defer（作者稍后一次性拍）**

| 类 | 项 |
|---|---|
| **数值** | 上限曲线 / 再生除数 / 时钟周期 / 体型分布阈值 / 装置重量与金币 / **银存量 8 与单采 2** / 敌人 threat·speed·掉落 / mapgen 规模与瓶颈数（清单与常量名见 §14.2） |
| **落点** | ~~深度柱归属（**热液 t4 或海沟 t4**·硬约束见 §6.1b）· 洞的绝对深度窗（跨度 100m 那半不是占位）~~ ⚠ 2026-09-02 核对：现状＝落点已定案（陆坡区·洞口 45m·tier 0·§6.1b 第 3 条已作废）、深度窗＝`[45,85]`（跨度 40m·#342 `0d54638`·§12 表「深度窗」行）——本行两项都不再待定 |
| **内容** | 深处回报放什么（§12.2·兼决定「通关后还回不回来」）· 图鉴条目处理 |
| **主线** | 发现门 `flag.acephalum_discovered` 置位源 / 章尾归属 / 打赢的 `story.*` —— 随 #300 主线重建（别在空白板上替作者铺） |
| **待拍张力**（§14.4） | ① 岩凿与潜水刀同占 `tool` 槽（门口采矿就得卸刀）· ② 武器中途换装＝**另开 session**、不属本 SPEC |

**下个 session 碰这只 boss 时**：机制层是完整可玩的（`?dev` → 海图「占位锚点现身」→ 黄壁洞口）。改任何数值前先看 §14.2 末尾那条硬约束与 §7.2 的正解；改场态 / 通行 / 装置任一处，对应的 `playthrough-acephalum-*` 门会直接告诉你踩了哪条不变量。
