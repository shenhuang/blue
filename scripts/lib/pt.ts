// playthrough 公共 harness —— scripts/playthrough-*.ts 各自手抄的样板段
// （const log + L + assert + 结尾双 console.log）收口一处：
//
//   const pt = makeHarness('深度 band / 深入下潜回归');
//   const { L } = pt;
//   const assert: PtAssert = pt.assert;   // 显式类型注解＝保住 asserts 窄化（TS2775 要求）
//   ...
//   pt.done();                            // 成功收尾：打印全部日志 + '✓ <name>通过'
//
// 约定（nightly REPORT 解析依赖·别改格式）：
//   - 日志先缓冲进 log[]，assert 失败时整段吐 stderr 再 throw '断言失败：<msg>'（exit 1）；
//   - 成功时 done() 统一打印日志 + '\n✓ <name>通过'。
// 与既有手抄样板逐字节同格式——迁移只删样板、不动断言语义。
// 各脚本自己的领域 helper（combat 的 snap(label)、scenario 跑批等）不属于样板·留在各脚本。
//
// **不用本 harness 的 playthrough（结构本就不是这套样板·别硬迁·迁了输出格式必变）**：
//   - scenario 跑批 runner（playthrough-scenarios / -combat-scenarios / -mapgen-scenarios）：逐份收集 fails、
//     结尾打 '✓ playthrough 完成' + '全部场景通过（N/M）'；
//   - 计数式断言（playthrough-enemy-library 的 check() 即时打 ✓/✗ 行、playthrough-lunar-dive 的 assert 只计数
//     不抛·结尾打「N 项断言：P 通过 / F 失败」）；
//   - 收集式扫描门（playthrough-coords2d：fails[] 结尾统一报·'✓ playthrough 完成：…'）；
//   - 自有收尾文案（playthrough-combat '✓ …完成'·playthrough-fist-fallback 单行 '✓ …完成（…）'·
//     playthrough-corpse 的 ✓ 行在 log 内、无 '✓ <name>通过' 尾行且断言为裸 throw）。
//   要并入须先接受收尾行变成 '✓ <name>通过'（nightly REPORT 解析口径）——那是格式决定，不是迁移顺手做的事。

/** 断言函数类型（消费方用它给解构出的 assert 显式注解·否则 TS2775：asserts 调用点要求显式类型）。 */
export type PtAssert = (cond: unknown, msg: string) => asserts cond;

export interface PtHarness {
  /** 缓冲日志（几乎不需要直接摸——用 L 追加、done/assert 负责打印）。 */
  log: string[];
  /** 追加一行缓冲日志。 */
  L: (s: string) => void;
  /** 断言：失败时先把缓冲日志吐到 stderr（保留现场），再 throw '断言失败：<msg>'。 */
  assert: PtAssert;
  /** 浮点近似相等（|a-b| ≤ eps·默认 1e-9）。 */
  near: (a: number, b: number, eps?: number) => boolean;
  /** 成功收尾：打印全部缓冲日志 + '\n✓ <name>通过'。 */
  done: () => void;
}

export function makeHarness(name: string): PtHarness {
  const log: string[] = [];
  const L = (s: string): void => {
    log.push(s);
  };
  const assert: PtAssert = (cond, msg) => {
    if (!cond) {
      console.error(log.join('\n'));
      throw new Error('断言失败：' + msg);
    }
  };
  const near = (a: number, b: number, eps = 1e-9): boolean => Math.abs(a - b) <= eps;
  const done = (): void => {
    console.log(log.join('\n'));
    console.log(`\n✓ ${name}通过`);
  };
  return { log, L, assert, near, done };
}

/**
 * 测试侧确定性 PRNG（mulberry32·与 engine/mapgen-shared.ts::makeSeededRng 同一算法·那边种子由
 * zoneId/seedKey 哈希派生、这里直接吃数字种子）。测试自带种子·不依赖全局 Math.random patch（quirk #129）。
 *
 * ⚠ 与 engine/rng.ts::makeLcg **不是同一序列**（LCG ≠ mulberry32）——两边别互换：换了同 seed 不再同图，
 * 所有用它播种的 mapgen 断言 / 冻结图指纹一起移位。playthrough-cave / playthrough-openwater-persist 共用本导出
 * （此前两处逐字节手抄·收口于此）。
 */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
