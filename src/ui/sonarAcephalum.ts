// 菌势洞的声呐感染层——**数据源**（SPEC docs/spec/深海回响_菌势boss_SPEC.md §8「声呐：报感染，不报规模」）。
//
// 为什么单独一个文件、而不是塞进 `SonarScanPanel.tsx`：① 那个文件已经贴着 `check-file-budget` 的 ratchet
// 条目（1141 行·再长就得拆）；② 门（`scripts/playthrough-acephalum-traverse.ts` §7）要能**不拉整棵 React 树**
// 就把「标记层的红点集」钉死——本文件纯数据、零 JSX、零 DOM。渲染层只负责把这里给出的 id 集画成图元。
//
// 三条硬语义（SPEC §8·全部由上述门守）：
//   ① **只报「有没有菌」**——出口是 **id 集合**，`count` / 体型一个都不外泄（画出来的点也一律等大·
//      守 [[ui-tidy-preference]]）。站在菌团面前的战斗屏里几只、各几下全是明牌（`buildAcephalumEncounter`
//      档头），远看只知道「那儿有」。
//   ② **红点＝扫描快照**（既有语义·同猎手 `stalkerSonarBlip`）——同一记 ping 内恒定：你走你的，图上还是
//      ping 那一刻的样子 ⇒ 图会随步数变陈旧，**重新 ping 因此是一个真实的决策**（SPEC §8 末行）。
//   ③ **没 ping 过＝什么都不报**（图还全黑时不画敌显·同女王 quirk #263）。
//
// ⚠ 这**不是欺骗、是分辨率限制**（SPEC §8）：世界仍然诚实，只是远场回波分不出规模——守
// [[perception-rework]] 的世界诚实轴与 `check-no-sonar-deception` 门（本层不引入任何被拆符号）。

import type { GameState } from '@/types';
import { acephalumContext } from '@/engine/acephalum-run';

/**
 * 声呐**扫描班次 key**（`generatedAt|startNodeId|lastScanTurn`）：同一记 ping 内恒定、新 ping 即变，
 * 且跨图 / 跨潜次不误撞。`SonarScanPanel` 的扫描波「一班只播一次」记账与本文件的感染快照取样**共用它**
 * ＝单一来源（两处各写一份必漂：波重播了而红点没刷新，或反过来）。
 */
export function sonarScanKey(state: GameState): string {
  const run = state.run;
  return `${run?.map?.generatedAt ?? 0}|${run?.map?.startNodeId ?? ''}|${run?.lastScanTurn ?? -1}`;
}

/** 菌势洞声呐层的两个 id 集（**非菌势 run 恒 null** ⇒ 渲染层两段都不出元素·标记层逐字节不变）。 */
export interface AcephalumSonarMarks {
  /** 此刻**真有菌**的节点（`count>0`·**活**读数·未经快照——快照见 `sonarInfestedSnapshot`）。 */
  infested: string[];
  /**
   * 已装抑菌装置的节点（SPEC §6·**含洞口那台预置的**·改设计 B）。
   *
   * **为什么 sealed 不走快照**：装置是你自己一台台凿进去的，它的位置是**你的记账**、不是回波的读数——
   * 做成会过期的快照等于让玩家忘记自己刚做过什么。只有感染态是「远看的读数」，也只有它受分辨率
   * 与时效约束（语义①②）。
   */
  sealed: string[];
}

/**
 * 活读数（未经快照）。短路判据与整只 boss 同源（`acephalumContext`＝`zone.mapShape==='acephalum'` +
 * 持久图存在），**不是**「图上有没有 `infestation` 字段」——后者会让全清之后的洞悄悄退化成普通洞。
 * 两个集合都排序 ⇒ 渲染顺序与门的比较都确定（不赌对象键序）。
 */
export function acephalumSonarMarks(state: GameState): AcephalumSonarMarks | null {
  const ctx = acephalumContext(state);
  if (!ctx) return null;
  const { infestation, sealed } = ctx.field;
  return {
    infested: Object.keys(infestation)
      .filter((id) => (infestation[id]?.count ?? 0) > 0)
      .sort(),
    sealed: [...sealed].sort(),
  };
}

/**
 * id 集 → 图上落点（`place` 由渲染层给：房间中心 → `voidTrack` → `projectIntoWater` 防出墙）。找不到位置的
 * id 直接丢（图与场态理论上同源，但兜底比崩好）。放在这儿是为了让渲染层那两行只剩「取数 + 画」。
 */
export function acephalumMarkPoints(
  ids: readonly string[],
  place: (id: string) => { x: number; y: number } | null,
): Array<{ id: string; x: number; y: number }> {
  return ids.flatMap((id) => {
    const p = place(id);
    return p ? [{ id, x: p.x, y: p.y }] : [];
  });
}

/**
 * 快照存放处：**模块级**（跨挂载）——同 `SonarScanPanel::sweepPlayedKey` 的房规。面板随事件视图卸载重挂
 * （见那边档头 bug①），若把快照挂在组件 ref 上，每次重挂都会凭空按当时的真值刷新一遍＝快照语义当场失效。
 * 纯派生态·**不入存档**（同 `sweepPlayedKey`）。
 */
let infestSnapshot: { key: string; ids: string[] } | null = null;

/**
 * **标记层的红点集**（渲染与门的单一来源·语义②③）：没 ping 过 → 空；ping 过 → **ping 那一刻**的 id 集，
 * 直到下一记 ping 才更新（中间你走多少步、洞长回来多少，图上都不动）。
 */
export function sonarInfestedSnapshot(state: GameState): string[] {
  // 没 ping 过（`lastScanTurn` 真条件字段·absent＝本潜从未扫过）⇒ 不报，并把快照清掉（换潜次不留旧图）。
  const marks = state.run?.lastScanTurn === undefined ? null : acephalumSonarMarks(state);
  if (!marks) {
    infestSnapshot = null;
    return [];
  }
  const key = sonarScanKey(state);
  if (infestSnapshot?.key !== key) infestSnapshot = { key, ids: marks.infested };
  return infestSnapshot.ids;
}
