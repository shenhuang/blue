// scripts/lib/import-cycles.mjs — import 图求环（Tarjan SCC）+ 剥注释。纯函数·零 IO。
//
// 给谁用：check-boundaries 规则十二「engine 内无 import 环」（2026-09-02）。求环本身不认识文件系统，
// 只吃一张 `Map<节点, 出边[]>`，所以既能喂真实的 src/engine import 图，也能在 node:test 里喂合成小图
// （见 __tests__/check-boundaries.test.mjs）。affected-tests.mjs 那张依赖图将来要查环也可直接复用。
//
// 为什么放 lib 而不是写在门里：check-boundaries.mjs 是「import 即跑门 + process.exit」的顶层脚本，
// 单测没法 import 它取纯函数；照 lib/{repo,economy-dag} 的先例把纯逻辑收到 lib、门只做 IO + 措辞。
//
// 语义（写清·别各自理解）：
//   - 环 ＝ 强连通分量（SCC）里节点数 > 1；**自环也算**（`a → a`·size 1 但有自边）——引擎里一个文件
//     import 自己只可能是笔误，同样该红。
//   - 边的方向＝「importer → 被 import」；`import type` 由调用方决定是否喂进来（规则十二喂：分层不许类型环）。
//   - 指向图外节点（不在 Map 键里的目标）的边忽略——调用方只喂 engine 内部边即可，不必先过滤。
//   - 输出确定：每个环的 members 按字典序，环列表按各自首成员排序；`path` 是该环内一条**最短**的具体环路
//     （`a → b → a`·首尾同一节点），给人读的，不是全部环路。

/**
 * 剥注释：单遍扫描、认三样东西——`//` 行注释、`/* *\/` 块注释（删）、'…' "…" `…` 字符串（整段照抄·内部的
 * `//` `/*` 不是注释）。给「从源码抓 import 说明符」用：档头散文常写「别再 `from './combat'`」这种反例，
 * 不剥会把散文当成边、凭空造环。
 *
 * 为什么不是两条 replace：块注释正则会把行注释里的 glob `scenarios/combat/*.json` 当成块开头、一路吞到下一个
 * `*\/`，把之后的 import 行整段吃掉（拆环前实测 12 个成员少算成 9 个）；行注释正则又会把 `/* see http://x *\/`
 * 里的 `*\/` 吃掉让块永不闭合。状态机一次走完就没有这类互相打架。
 *
 * 近似之处（写清）：正则字面量不识别——`/\/\//` 之类会被当成行注释吃掉**该行余下部分**；单/双引号串不跨行
 * （JS 语法如此·遇换行即收），所以正则里落单的引号最多只连累本行。import 语句不与正则同行 ⇒ 够用。
 * @param {string} src
 * @returns {string} 剥掉注释后的源码（换行保留·行号不变）
 */
export function stripComments(src) {
  let out = '';
  const n = src.length;
  let i = 0;
  while (i < n) {
    const c = src[i];
    const d = src[i + 1];
    if (c === '/' && d === '/') { while (i < n && src[i] !== '\n') i++; continue; }
    if (c === '/' && d === '*') { const end = src.indexOf('*/', i + 2); i = end === -1 ? n : end + 2; continue; }
    if (c === '\'' || c === '"' || c === '`') {
      out += c; i++;
      while (i < n && src[i] !== c && (c === '`' || src[i] !== '\n')) {
        if (src[i] === '\\' && i + 1 < n) { out += src[i]; i++; } // 转义对：连同下一字符照抄（`\'` 不算收尾）
        out += src[i]; i++;
      }
      if (i < n) { out += src[i]; i++; }
      continue;
    }
    out += c; i++;
  }
  return out;
}

/**
 * @param {Map<string, string[]>} edges  节点 → 它 import 的节点列表（同一目标重复出现无妨）
 * @returns {Array<{ members: string[], path: string[] }>}
 */
export function findImportCycles(edges) {
  const nodes = [...edges.keys()];
  const has = (n) => edges.has(n);
  const outOf = (n) => (edges.get(n) ?? []).filter(has);

  // ── Tarjan（迭代式·防深图递归爆栈） ──
  let counter = 0;
  const index = new Map();
  const low = new Map();
  const onStack = new Set();
  const stack = [];
  const sccs = [];
  for (const root of nodes) {
    if (index.has(root)) continue;
    // 手动调用栈：[node, 下一个待访问的出边下标]
    const work = [[root, 0]];
    index.set(root, counter); low.set(root, counter); counter++;
    stack.push(root); onStack.add(root);
    while (work.length) {
      const frame = work[work.length - 1];
      const [v, i] = frame;
      const out = outOf(v);
      if (i < out.length) {
        frame[1] = i + 1;
        const w = out[i];
        if (!index.has(w)) {
          index.set(w, counter); low.set(w, counter); counter++;
          stack.push(w); onStack.add(w);
          work.push([w, 0]);
        } else if (onStack.has(w)) {
          low.set(v, Math.min(low.get(v), index.get(w)));
        }
        continue;
      }
      // v 的出边走完：回填父节点 low，若 v 是 SCC 根则弹出分量
      work.pop();
      if (work.length) {
        const parent = work[work.length - 1][0];
        low.set(parent, Math.min(low.get(parent), low.get(v)));
      }
      if (low.get(v) === index.get(v)) {
        const comp = [];
        let w;
        do { w = stack.pop(); onStack.delete(w); comp.push(w); } while (w !== v);
        sccs.push(comp);
      }
    }
  }

  const cycles = [];
  for (const comp of sccs) {
    const members = [...comp].sort();
    const isSelfLoop = comp.length === 1 && outOf(comp[0]).includes(comp[0]);
    if (comp.length === 1 && !isSelfLoop) continue;
    cycles.push({ members, path: shortestCycleThrough(members[0], new Set(members), outOf) });
  }
  cycles.sort((a, b) => (a.members[0] < b.members[0] ? -1 : a.members[0] > b.members[0] ? 1 : 0));
  return cycles;
}

/** 从 start 出发、只走分量内的边、回到 start 的最短环路（BFS·分量内必存在）。 */
function shortestCycleThrough(start, inComp, outOf) {
  const prev = new Map(); // node → 前驱（BFS 树）
  const queue = [start];
  const seen = new Set([start]);
  while (queue.length) {
    const v = queue.shift();
    for (const w of outOf(v)) {
      if (!inComp.has(w)) continue;
      if (w === start) {
        // 回到起点：沿前驱回溯拼出 start → … → v → start
        const path = [v];
        let cur = v;
        while (cur !== start) { cur = prev.get(cur); path.push(cur); }
        path.reverse();
        path.push(start);
        return path;
      }
      if (!seen.has(w)) { seen.add(w); prev.set(w, v); queue.push(w); }
    }
  }
  return [start]; // 不可达（理论上到不了这里：SCC 内任两点互达）
}
