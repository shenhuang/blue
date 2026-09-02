# 深海回响 · Lore Ledger

> 维护规则：每次周末内容引擎写新事件后，把引入的新设定事实 append 到对应 zone/band 下。
> 格式：`- [日期] 简述（来源事件 id）`
> 用途：供下批 agent 动笔前读取，避免新事件与已确立设定矛盾。
> 冲突标记：如发现矛盾，在条目前加 `⚠️` 并注明，等待作者裁定。

**状态（2026-09-02 核对）**：本 ledger **无任何 append 条目**（各区仍是 `<!-- 由 weekend 引擎 append -->` 占位·周末引擎已停）；下方分区/band 标题多数已无对应内容——**#294/#300（07-12）删了随机事件池、深度柱/band 与 27 洞穴 zone**（`ZoneTag` 类型里 abyssal/hadal/subhadal/nameless 仍在、无 zone 使用），仅 `lore.json` 的 `_doc` 与 e7c53a1（#295）把「沉船墓园」改「塌架墓园」跟到了本档。ratchet 门现况：`check-lore-refs` 登记 67 · 悬空基线 0 · `loreEntry` 引用只剩 7 条敌人图鉴（`src/data/enemies/*.json`·事件侧零引用）；07-03 补的 `[待过稿]` 标记已随 #265（`932d379`·07-06「100 lore 过稿」）全部清掉，#300 又删 48 条（whalefall/wreck_graveyard/midwater/old_lighthouse/reef 组 + `lore.ch1.*`）。下段为 07-03 当时记录·作沿革保留。

**状态（2026-07-03）**：`scripts/check-lore-refs.mjs` ratchet 基线批量清空（100→0）——原先散落
`lore.*`（bluecaves/deep_water/midwater/old_lighthouse/reef/reef_deep/reef_shallows/trench/vent/
whalefall/wreck_graveyard 11 组 + 7 条独立敌人图鉴）全部在 `src/data/lore.json` 补了登记文案，
均标 `[待过稿]`（草稿·待作者审阅）。文案依据：敌人 codex 字段 / 引用事件的 body+outcome 原文，
未新造设定。**驳回某条草稿请直接编辑该条 body/title 保留 id 已登记态**——删除条目会让 id 重新
悬空、需要重跑 `--update-baseline` 才能收回基线，多一道返工。

---

## 浅水区 / Shallow Zones

### 东礁 · west_reef / 旧灯塔礁 · old_lighthouse_reef
**氛围基调**：写实为主，偶有轻微 uncanny；光线明亮，生物可辨认。所见基本可信。

**已确立事实**：
<!-- 由 weekend 引擎 append -->

---

### 蓝洞群 · blue_caves
**氛围基调**：封闭水域，视野压缩，silence 感强；`canFreeAscend=false`，上浮靠凿洞。入口段 shallow，深层 cave。

**已确立事实**：
<!-- 由 weekend 引擎 append -->

---

### 塌架墓园 · wreck_graveyard
**氛围基调**：废墟感，人类痕迹层叠，历史感重；shallow→twilight；异常可能是结构性的，不必然是超自然的。

**已确立事实**：
- [2026-06-21] 龙骨是船内最后消失的结构；钢肋大多断锈，龙骨仍横于底部，表面包裹生物附着层，折角处常托着未沉入沙的小物件（`wreck_graveyard.the_keel_bone`·76-100m）。
- [2026-06-21] 船底超细粉末淤泥被触碰后数秒内可见度归零；标准处理为水平悬停约30秒等沉（`wreck_graveyard.silt_floor_keel`·78-100m）。
- [2026-06-21] 船内最低点是数十年间所有可滚动物件的汇聚处；物件随机落位，却呈现出一种不自然的秩序感（`wreck_graveyard.the_lowest_point`·76-98m）。
- [2026-06-21] 龙骨底部腐蚀孔洞可穿出至船体外侧；出洞后整条船倒置悬于头顶，方向感需借气泡重新确认（`wreck_graveyard.below_the_hull`·82-100m）。

---

### 远洋中层 · open_midwater
**氛围基调**：开阔、无底感；生物密度低，偶有声呐异常；隶属 twilight band。

**已确立事实**：
- 逆向发光生物（counter-illumination）会在头顶悬停，腹侧亮度匹配上方的蓝光，使其从下方完全隐形——只有进入它正下方才能察觉轮廓（`midwater.the_belly_light`·150-178m）。
- 中层水中存在与潜水员声呐不同频的第二频率信号，来源深于当前位置（`midwater.the_second_ping`·152-180m）。
- 在 155-178m 段，上方的海蓝光可以骤然消失——不因遮挡，因为向上已看不到任何形体（`midwater.the_surface_gone`）。
- 不可见的大型生物经过时，压力波可以以规律的脉冲抵达潜水员身体（`midwater.the_pressure_wave`·185-208m）。
- SOFAR 频道（深海声音汇聚层）附近存在持续上升的低频纯音，非机械噪音，频率位于人类听觉下限附近（`midwater.the_low_tone`·183-208m）。
- 在极深的中层水中，可能进入完全无参照物的状态：无底、无壁、无生物、声呐回显绝对平坦——深度计是唯一可信信息源（`midwater.the_nothing_here`·185-210m）。
- 灯笼鱼腹侧发光器官发出与头顶下行蓝光同色的光，从下方仰视时完全融入背景——此种counter-illumination伪装只在进入正下方时才能被察觉（`midwater.the_countershade`·90-120m）。
- 氮醉可导致腿部自发停止蹬踹而本人未察觉；临床表征在 95-130m 段开始出现：数数困难、注意力漂移、身体动作脱离主观意志（`midwater.the_drift`·95-130m）。
- 樽海鞘（Salpa）形成多节同步收缩的链状聚落，宽可阻断视线；链体透明，穿越时有摩擦阻力（`midwater.the_salp_run`·90-118m）。
- 鲸类主动声呐扫描的能量密度足以被人类以骨骼共振形式感知，在90-120m段无法确定声源方向或距离（`midwater.the_click`·90-120m）。

---

### 鲸落 · whalefall
**氛围基调**：生死共生，腐化与新生并存；食骨虫 Osedax 等分解者为主；有轻度 uncanny（骨架仍在"动"）。

**已确立事实**：
<!-- 由 weekend 引擎 append -->

---

## 深水区 / Deep Bands

### 海沟热液场 · vent_trench（twilight / deep band）
**氛围基调**：高温、化学梯度；热液口烟柱；生物高度特化；声呐失真（热液干扰）；"越深越欺骗"开始显现。

**核心母题（已用）**：
- 声呐回波显示不存在的平台（`trench.the_return`）
- 声呐回波中人形跟随者（`trench.second_diver`）

**已确立事实**：
- 海沟壁面的划痕只朝单一方向延伸：向下（`trench.the_scratches`·248-268m）。没有向上的返回痕迹。
- 海沟中存在宽约两步的独立冷水团，温度约 8°C，边界清晰如穿越幕布；在 250-266m 深度（`trench.the_cold_patch`）。
- 深度计可以在下降途中停止显示变化，而潜水员的体感与气耗仍指示持续下沉（`trench.the_gauge`·252-268m）。信任仪表还是信任身体——无法同时都对。
- 热液场存在不可见的热边界：进入前无任何预警，只有皮肤突然的灼烧感（`vent.the_scalding`·198-222m）。
- 完全冷却死亡的热液烟囱会将周围生态系统清空，留下一根外壁温度与周围海水相同的空洞结构（`vent.the_empty_chimney`·195-220m）。
- 活跃热液场与无生命死区之间的生态边界宽度不足一米：同一水平面内，边界的一侧密布管虫/极端微生物，另一侧是洁净岩面，中间无过渡（`vent.the_boundary`·175-195m）。
- 旧热液通道的矿物沉积形成空心地壳；外表坚实，敲击时有空响，承重不可预测（`vent.the_crust`·175-198m）。
- 已死亡的热液场（无热无流无生物）可能保留20根以上完整烟囱结构；灰色矿物外壁保存完好，但内部无温度无化学梯度（`vent.the_old_field`·172-196m）。
- 海沟twilight段（62-80m）存在前人铺设的导引线网络，老线可辨方向但涂层磨损、部分断股；新访者需判断跟旧线还是自铺（`trench.the_junction`/`trench.the_worn_line`·62-80m）。
- 海沟底质扰动后会在可见度为零的范围内形成均匀悬浮的淤泥云；停止移动并等待是标准恢复协议，任何移动都会加重能见度损失（`trench.the_silt_wake`·62-78m）。
- [2026-06-21] 热液场接近段（25-75m）存在离散的温度异常区：范围约两臂宽，进出边界清晰，与深度压缩无关，来自下方热液系统的对流传导（`vent.the_first_warmth`·28-68m）。
- [2026-06-21] 海底裂缝可以单颗不规则地溢出气泡，间隔不固定；缝边有白色矿物质沉积，无明显热量（`vent.seep_crack`·25-68m）。
- [2026-06-21] 热液矿物质渗出与海水混合时发生沉淀，形成局部奶白色水团，能见度不降但颜色异常；边界整齐，不自然扩散（`vent.milk_water`·30-70m）。

---

### abyssal band（深渊带）
**氛围基调**：真实环境稀疏，氮醉幻觉开始喧哗；生物特征模糊；光不可靠。

**已确立事实**：
<!-- 由 weekend 引擎 append -->

---

### hadal band（超深渊带）
**氛围基调**：压力极值；环境几乎无特征；所见所闻高度可疑；声呐意义崩坏。

**已确立事实**：
<!-- 由 weekend 引擎 append -->

---

### subhadal / nameless band（无名层）
**氛围基调**：规则倒置候选；无参照物；叙事口径「越深越前所未见」的极端。不可交底（quirk #117）。

**已确立事实**：
<!-- 由 weekend 引擎 append -->

---

## 跨区通用设定

**声呐口径**：声呐是"更可信的感官"——但不是绝对可信；热液/深度可令其失真。事件里声呐结果与目视不一致是标准母题，勿在单个 zone 内重复过多。

**氮醉口径**：气泡=事实，所见=可疑；越深，幻觉越"有料"，但游戏永不交底。事件文本永远不替玩家盖章"这是氮醉"。

**死亡口径**：断片/减压伤/港口醒来——事件文本不解释死亡机制，不暗示 respawn（quirk #117 锁盒相关）。

**锁盒（quirk #117）**：失联真相 / 断片说 / 灵界 / 造物主 / 双流派底牌——一个字不进事件文本。

---

*最后更新：由 lore-consistency-review 任务或 weekend 引擎维护。*
