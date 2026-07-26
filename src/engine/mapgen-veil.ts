// 垂帘 boss 帘幕图生成器（苍白垂帘 / the Pallid Veil · *Apolemia velaria*·SPEC 深海回响_垂帘boss_SPEC §8.1）
// ——generateVeilMap
//
// **这张图只硬保证一件事：帘首离入口够远**（SPEC §8.1 不变量 2 / §3）。理由是机制性的，不是风味：
// 复活等待＝到帘首的跳数的**纯函数**（`veil.ts::reviveDelayForHops`·0→2 / 1→3 / 2→5 / ≥3→不复活），
// 所以「≥3 跳的外圈」就是**普通遭遇区**、内三环才是 boss。入口若落进内三环，玩家一进帘子就没有安全
// 集结区，SPEC §7 那个「先削后一次收割」的动词根本没有地方成立。⇒ 帘首到入口 ≥
// `VEIL_MIN_HELM_HOPS_FROM_ENTRANCE`（＝复活时距表长度·**不是另一个旋钮**）是本生成器的硬产出，
// 由 scripts/playthrough-veil-mapgen.ts 逐 seed 守（CLAUDE.md 元准则：能变成会红的检查就那样做）。
//
// —— 做法：**调现成的 maze 生成器 + 帘首放置后处理**（SPEC §8.1 建议做法·全加法·不动 maze）——
// 1. 拓扑/坐标**一行不自创**：把 zone 包一层「orientation + scatterDomain 都钉成 horizontal」的**视图**
//    交给 `generateMazeMap`。横向口径正是这只 boss 要的形状（`types/dive.ts::orientation`）：深度锁在
//    depthRange 这条窄带里、节点沿水平轴铺开、危险轴从「太深了」换成**「进来太远，回得去吗」**——
//    水柱中的一片水平帘幕，没有底也没有壁（SPEC §8）。**钉在视图上而不是要求 zone 数据填对**：
//    落点车道漏填 `orientation` 时会静默退回竖向下潜图（图照出、门照绿、只是 boss 形状没了）。
// 2. **后处理**：挑「最里面那格」当帘首、把入口与帘首换成稳定 id、把内容抹平成中性节点。
// 3. **断言 + 重摇**：跳数不够就换种子重来（确定性·上限 `MAX_REROLLS`），仍不够则取历次最好的一张
//    （失败会被门逮住·见下方 pickHelm 注）。
//
// —— 分工：本车道**只负责拓扑 + 坐标 + 入口门户 + 帘首那一格的钉位** ——
// 节点内容（各功能体遭遇、芽区、帘首的 boss 遭遇）属敌人数据 / 落点 / 一局接缝车道（SPEC §13 lane ②④⑤）：
// 这里一律给中性 kind，**不写 combatEncounterId / eventId / features**（照 `mapgen-acephalum.ts` 的分工）。
// **上浮封口**（SPEC §8.2「帘幕内不能直接上浮」）在本文件这一侧的落实＝**只有入口标 `ascent_point`**；
// 另一半（`ZoneDef.canFreeAscend:false`）属落点车道的 zone 数据，两边缺一不可。
// 分流入口见 mapgen.ts（zone.mapShape==='veil'）。

import type { DiveMap, DiveNode, ZoneDef, ZoneTag } from '@/types';
import type { GenOpts } from './mapgen-shared';
import { makeSeededRng } from './mapgen-shared';
import { generateMazeMap } from './mapgen-maze';
import { hopField } from './graph';
import { VEIL_ENTRANCE_NODE_ID, VEIL_HELM_NODE_ID, VEIL_MIN_HELM_HOPS_FROM_ENTRANCE } from './veil';

// ============================================================
// 常量（**全部占位·待作者统一调**·[[defer-number-tuning]]·SPEC §14.2）
// ============================================================

/**
 * 帘幕内部节点统一的 `ZoneTag`（SPEC §8：落点＝远洋中层·开阔无底蓝水）。写死而不从
 * `tagsForDepth(zone, depth)` 抽：本图的节点内容不来自事件池（见文件头「分工」），tag 在这里只剩
 * 「这是哪种水」这一个语义，按落点单一真相钉死最省。**占位·待作者统一调**（换落点时同批改）。
 */
const VEIL_ZONE_TAG: ZoneTag = 'midwater';

/**
 * 帘首到入口的最小跳数——**不在这里定义**，从 `veil.ts` 取（`VEIL_MIN_HELM_HOPS_FROM_ENTRANCE`
 * ＝复活时距表长度）。此处只留一句指路：改设计时改那张表，mapgen 与门都会跟着动；在这里抄一个 `3`
 * 就等于给同一条规则开了第二个真相源。**别加常量**。
 */

/**
 * 摇不出合格图时最多重摇几次（含首次共 `MAX_REROLLS+1` 张）。8 ＝ 200 seed 实测重摇率为 0（首张即过）
 * 时留给「将来把图调小 / 深度窗调窄」的裕量；确定性上限，绝不无限循环。**占位·待作者统一调**。
 */
const MAX_REROLLS = 8;

// ============================================================
// 生成器
// ============================================================

/**
 * 帘首＝「最里面那格」。排名口径**逐字对齐 `veil.ts::veilHelmNodeId` 的兜底排序**
 * （到入口跳数越大越优先 → 偏心率越大越优先 → id 字典序越小越优先），这样 mapgen 钉下的 id 与
 * 场态层取不到 id 时的兜底**指向同一格**——两处口径漂了，战斗层算出来的复活时距就跟地图对不上。
 *
 * 为什么主键是「到入口跳数」而不是纯偏心率：SPEC §8.1 的原话是「取偏心率最大的节点」，但偏心率最大的
 * 点在路径型图上**可能就是入口自己**（两端偏心率相同），而本图唯一的硬不变量是「帘首离**入口**够远」。
 * ⇒ 主键取到入口的跳数（直接最大化那条不变量），偏心率降为并列时的次键（仍偏向「外围/尽头」那一侧）。
 * 入口本身天然出局（它到自己 0 跳，恒非最大——除非图上只剩它一个点，那种图连不成帘幕、门会先红）。
 */
function pickHelm(map: DiveMap, entranceId: string): { id: string; hops: number } {
  const fromEntrance = hopField(map, [entranceId]);
  const ids = Object.keys(map.nodes).sort(); // 字典序＝第三级 tie-break（显式确定性·house style）
  let bestId = entranceId;
  let bestHops = -1;
  let bestEcc = -1;
  for (const id of ids) {
    const hops = fromEntrance[id]; // ⚠ hopField 不给不可达节点发键（SPEC §8.1 点名的坑）
    if (hops === undefined) continue; // 到不了的节点绝不当帘首（帘首必须打得到）
    let ecc = 0;
    for (const d of Object.values(hopField(map, [id]))) if (d > ecc) ecc = d;
    if (hops > bestHops || (hops === bestHops && ecc > bestEcc)) {
      bestId = id;
      bestHops = hops;
      bestEcc = ecc;
    }
  }
  return { id: bestId, hops: Math.max(0, bestHops) };
}

export function generateVeilMap(opts: GenOpts, baseD0: number, baseD1: number): DiveMap {
  const { zone, rng = Math.random } = opts;
  const d0 = baseD0;
  const d1 = baseD1;

  // —— zone 视图：**把生成侧的两根轴都钉住**（见文件头 1.）——
  // `orientation` 钉 horizontal＝拓扑口径（深度锁带）；`scatterDomain` 钉 horizontal＝撒点域形状 + 节点预算
  // （横向 ×3）。后者在 2026-07-26 两轴分家前是钉 `layoutStyle` 实现的——那时 maze 生成器拿渲染字段当生成
  // 输入，所以这里必须替落点车道把渲染字段也抢过来钉死，否则 zone 里填一句「换个画法」就把帘幕的规模改了。
  // 分家后**渲染轴不必再抢**：`layoutStyle` 已经改不动图（`playthrough-layoutstyle-render-only.ts` 焊死），
  // 作者要给帘幕换画法直接在 zone 里写就行；渲染用的 `map.layoutStyle` / `map.orientation` 由 mapgen.ts 从
  // **真实 zone** 回写（veil 分支兜底 horizontal），不经本视图。
  // `zoneTagsByDepth` 也一并钉住：maze 会拿它抽事件池 / 选 zoneTag，而帘幕的节点内容整体归别的车道
  // （下面会连 tag 一起重写）⇒ 这里只需给它一段合法的、不依赖 zone 数据的输入，顺带免掉「落点车道忘了
  // 填这个字段 ⇒ 生成器在 tagsForDepth 里崩」这类脆弱耦合。
  const veilZone: ZoneDef = {
    ...zone,
    orientation: 'horizontal',
    scatterDomain: 'horizontal',
    zoneTagsByDepth: [{ minDepth: 0, tags: [VEIL_ZONE_TAG] }],
  };

  // —— 重摇用的确定性子 rng：从传入 rng 取**一个**数当种子基，各次尝试各派生一条独立流 ——
  // 这样「同 seedKey 同图」（#98）与「同一次调用内各尝试互不相关」两件事同时成立，且不依赖 opts.seedKey
  // （教学/夹具路径可能只给 rng 不给 seedKey）。
  const seedBase = Math.floor(rng() * 0xffffffff);

  let best: { map: DiveMap; helm: string; hops: number } | null = null;
  for (let attempt = 0; attempt <= MAX_REROLLS; attempt++) {
    const raw = generateMazeMap(
      {
        ...opts,
        zone: veilZone,
        rng: makeSeededRng(zone.id, `veil#${attempt}`, seedBase),
        // 尸体 pass 关掉：帘幕里的节点内容属别的车道（见文件头「分工」），本图的节点会被整体抹平重建，
        // 留着只是白耗 rng + 让「这张图有什么」多一个来源。
        deaths: [],
        targetCorpseId: undefined,
        // 多事件房间同理关掉（本图不抽事件）。
        maxRoomFeatures: 1,
        roomFeatureChanceBonus: 0,
      },
      d0,
      d1,
    );
    const { id: helm, hops } = pickHelm(raw, raw.startNodeId);
    if (best === null || hops > best.hops) best = { map: raw, helm, hops };
    if (hops >= VEIL_MIN_HELM_HOPS_FROM_ENTRANCE) break;
  }
  // `best` 恒非 null（循环至少跑一次）；跳数仍不够时用历次最好的那张——**不是静默降级**：
  // 200-seed 门把 `hops >= VEIL_MIN_HELM_HOPS_FROM_ENTRANCE` 钉成**硬**不变量，真摇不出来门会红，
  // 而不是让一张没有安全集结区的帘幕悄悄进游戏（失败方向＝红，不是弱）。
  const { map: raw, helm } = best!;

  // —— 后处理：换稳定 id + 抹平内容（中性 kind·不写 combatEncounterId / eventId / features）——
  const oldIds = Object.keys(raw.nodes);
  const entranceOld = raw.startNodeId;
  const indexOf = new Map(oldIds.map((id, i) => [id, i])); // 序号沿用 maze 的插入序 ⇒ 同 seed 同名
  const idOf = (old: string): string =>
    old === entranceOld ? VEIL_ENTRANCE_NODE_ID : old === helm ? VEIL_HELM_NODE_ID : `v.n${indexOf.get(old)}`;

  const nodes: Record<string, DiveNode> = {};
  for (const old of oldIds) {
    const src = raw.nodes[old];
    const isEntrance = old === entranceOld;
    nodes[idOf(old)] = {
      id: idOf(old),
      layer: src.layer,
      depth: src.depth,
      x: src.x,
      zoneTag: VEIL_ZONE_TAG,
      // **上浮封口**（SPEC §8.2）：只有入口是 `ascent_point`——帘子挂在你和水面之间，头顶就是它的干管与
      // 泳钟群，得先横向退出帘幕才上得去。maze 那边的「洞另一头的出口」在这里被一并降成普通节点：
      // 中层是开阔水，多留一个上浮口就等于给终局开了一扇零成本的后门（combat-exit-semantics）。
      kind: isEntrance ? 'ascent_point' : 'rest',
      connectsTo: src.connectsTo.map(idOf),
      // 预览文案：**内部节点一律同一句**（含帘首）。SPEC §10 规则不明牌、§8.1/§10 声呐「红点之间没有
      // 分辨率」——若给帘首单写一句，相邻格的预览就成了一台白送的中枢探测器。这不是偷懒，是守那条锁。
      preview: isEntrance
        ? '开阔的蓝水，上面还有光。帘子的边缘从这里往里铺开——回头从这儿上浮。'
        : '半透明的丝一条接一条垂在水里，缓慢地起伏。没有底，也没有壁。',
      ...(isEntrance ? { portalKind: 'entrance' as const } : {}),
    };
  }

  return { zoneId: zone.id, generatedAt: Date.now(), nodes, startNodeId: VEIL_ENTRANCE_NODE_ID };
}
