// 共享的线性同余 RNG（Numerical Recipes 经典参数）。
//
// 项目里凡是需要"走入参的确定性随机"都用这一份：海图 roaming 抽取（chart.ts）、
// 事件回归的全局 patch（eventScenario.ts::withSeededRandom）、mapgen 回归（scripts/playthrough-*）。
// 回归脚本此前各自手抄同一套常数（2026-09-02 收口：6 份 makeRng 全改 import 本函数·序列逐字节不变），
// quirk #22「全项目同一套 LCG 数」现由 import 结构保证；测试侧另一支 mulberry32 在 scripts/lib/pt.ts（不同序列·别互换）。
export function makeLcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

/**
 * 确定性字符串哈希（FNV-1a → uint32）。给"走字符串入参的确定性随机"用——
 * 如尸体海流冲走判定（death.ts::deterministicSwept·按 `deathId|itemId` 派生一个稳定 u∈[0,1)）。
 * 纯函数、可复现、不入存档（同 makeLcg 族·quirk #22）。
 *
 * **全仓唯一的 FNV-1a 本体**（2026-09-02 收口·此前 7 份逐字节等价的副本散在各处）：mapgen-shared（种子派生 /
 * caveHash）、stalker（弱变体 / 躲扫描 / 探测判定）、chart（condHash＝`salt:day` 拼串后调此）、sonar.hash01
 * （`% 100000 / 100000`）、acephalum.hash01（`/ 2^32`）、mapLayout.h01（`>>> 8 / 2^24`）都只剩各自的拼串或归一化
 * 那一行、核心走这里。⚠ 两个同名 hash01 的归一化**不同**、各守各的——别顺手「统一」成一个（既有快照钉着）。
 * 等价依据：循环内有无 `>>> 0` 不影响 Math.imul / XOR 的低 32 位、末尾 `>>> 0` 相同 ⇒ 输出 uint32 逐字节一致。
 */
export function hashString(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}
