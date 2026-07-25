// 灯塔深度上限（潜点可达深度门）类型 —— data/depth_tiers.json 的形状。
//
// 2026-07-25 作者定案，**取代**已删的「深度柱」（types/columns.ts + data/depth_columns.json·随 #294 删）：
//   旧：每座灯塔一根柱、每档一个**深度窗口** [min,max] + 各自派生 band/POI/坐标（19 档·区间彼此大幅套叠）。
//   新：每座灯塔一串**单调递增的深度上限** caps[]（累进 cap·不是互斥窗口），潜点按**入口深度**归档。
//
// 理念（作者拍·见 docs/spec/深海回响_深度上限_SPEC.md §1）：
//   灯塔升级决定「你**能不能到**这个深度」（可达 / 信息）；氧、氮、温度决定「你到了能**待多久**」（停留）。
// 两轴分离 ⇒ 深度上限是**海图层的门**，不是潜内的墙（潜内没有任何按深度拦路的判定·刻意）。

/** 一座灯塔的深度上限阶梯（data/depth_tiers.json 的一条）。 */
export interface DepthTierColumn {
  /** 宿主灯塔 id（home / 各前哨 result.id）。一座灯塔最多一条。 */
  lighthouseId: string;
  /**
   * 深度上限（米）阶梯，**严格单调递增**（check-depth-tiers 守）。
   * caps[0] ＝ 灯塔建成即有的上限（不需要任何升级）；caps[i>0] ＝ 建到第 i 级深度设施后的上限。
   * length === 1 ⇒ 该灯塔不派生任何深度升级轨（永远只有出厂那一档）。
   */
  caps: number[];
  /**
   * 本章（Ch1）最多允许解锁到第几级——**注解字段**（当前无章节闸机制：造价暂空 ⇒ 实际都建得起来；
   * 将来的闸走材料账单·作者 2026-07-25）。写进数据是为了别随 session churn 丢；
   * check-depth-tiers 只断言它落在 0..caps.length-1 内（防注解本身腐烂）。
   */
  _ch1MaxTier?: number;
  /** 作者注（纯文档·引擎不读）。 */
  _note?: string;
}

/** data/depth_tiers.json 顶层结构。 */
export interface DepthTiersFile {
  lighthouses: DepthTierColumn[];
}
