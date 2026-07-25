// 图上跳数（无权最短路）——单一真相
//
// 为什么是 BFS 而不是「邻居最高热度 −1」的不动点迭代：每条边恒减 1 ⇒ 「最高邻居 −1」的不动点
// 恰是「到源点的最短跳数」的对偶。而无权图的最短跳数**不需要迭代到收敛**——BFS 按跳数非降序访问，
// 第一次碰到某节点时拿到的就是它的最小 dist，不会再被更新。松弛到不动点最坏 O(V·E)；BFS 一趟 O(V+E)，
// 结果完全一样（作者 2026-07-08 讨论）。
//
// **别把「热度」当作要传播的量**：传播的是 `dist`，热度/密度只是它的一个纯函数（查表·见 warren-hunt.ts）。
// 这样 f 怎么改都不碰遍历，遍历也能被别处直接复用。
//
// 泛化（都在同一趟里）：多热源 → 把所有源一起入队（多源 BFS·仍 O(V+E)）；源初始值不等 → 按偏移入桶队列；
// 边有代价 → 那才升级成 Dijkstra O(E log V)（目前边全等权·用不上）。
//
// **无向语义**：邻接按无向算（layered 图的 connectsTo 是单向的，warren/maze 是双向的）。声呐侧同款
// 无向邻接（sonar.ts::buildUndirectedAdjacency·「照得到你来时的上游」），两者是同一个「图上跳数」概念。
// （旧 revealSonarScan 射程 BFS 已随声呐无升级化删·2026-07-19——一记 ping 全图揭示、无跳数过滤。）

import type { DiveMap } from '@/types';

/** 无向邻接表（connectsTo 两端都登记·与 sonar/mapLayout 同口径）。 */
function undirectedAdj(map: DiveMap): Record<string, string[]> {
  const adj: Record<string, string[]> = {};
  const add = (a: string, b: string) => {
    (adj[a] ??= []).push(b);
  };
  for (const id of Object.keys(map.nodes)) adj[id] ??= [];
  for (const [id, n] of Object.entries(map.nodes)) {
    for (const v of n.connectsTo) {
      if (!map.nodes[v]) continue; // 悬挂边防御
      add(id, v);
      add(v, id);
    }
  }
  return adj;
}

/**
 * 从 `sources`（一个或多个源点）出发的无向 BFS 跳数场：`nodeId → 到最近源点的跳数`。
 * 源点自身 = 0。不可达节点**不出现在结果里**（调用方用 `?? Infinity` 或视作「够远」兜底）。
 * 纯函数·零 RNG·O(V+E)。`maxHops` 给定时提前截断（省遍历·超出者不出现）。
 */
export function hopField(map: DiveMap, sources: string[], maxHops?: number): Record<string, number> {
  const adj = undirectedAdj(map);
  const dist: Record<string, number> = {};
  const queue: string[] = [];
  for (const s of sources) {
    if (!map.nodes[s] || dist[s] !== undefined) continue;
    dist[s] = 0;
    queue.push(s);
  }
  for (let head = 0; head < queue.length; head++) {
    const u = queue[head];
    const du = dist[u];
    if (maxHops !== undefined && du >= maxHops) continue;
    for (const v of adj[u] ?? []) {
      if (dist[v] !== undefined) continue;
      dist[v] = du + 1;
      queue.push(v);
    }
  }
  return dist;
}

/**
 * **割点**（articulation point / cut vertex）：删掉它会让图的连通分量变多的那些节点。
 * 与 `hopField` 同族的通用纯函数——同一份**无向**邻接（`undirectedAdj`·`connectsTo` 视作无向边）。
 *
 * 用途（菌势 boss·SPEC 深海回响_菌势boss_SPEC §7）：把一整片支线挂在主图上的**瓶颈节点**。
 * 在那儿装抑菌装置＝一次废掉整片再生源 ⇒ 「切连通」是这只 boss 的谜题动词。mapgen 侧的
 * 割点不变量门（scripts/playthrough-acephalum-mapgen.ts）与将来的场态/装置层共用这一处实现，
 * **别再各写一份**（两套图论实现必然漂·同 mapshape 门「与 dev 面板共用 analyzeMap」的取舍）。
 *
 * 算法＝标准 Hopcroft–Tarjan（DFS 时间戳 disc + 回边最小可达 low）：
 *   - 非根 u 有子 v 满足 `low[v] >= disc[u]` ⇒ u 是割点（v 那棵子树回不到 u 的祖先）；
 *   - 根是割点 ⟺ 它在 DFS 树里有 ≥2 个子。
 * **迭代实现（显式栈）**：图虽小，但递归深度受数据摆布、爆栈是静默事故——迭代没有这个风险。
 *
 * 确定性：节点顺序＝`map.nodes` 的键序，邻居顺序＝邻接表既有顺序（不赌 Set 迭代序）；
 * 返回值按节点键序排列。O(V+E)·零 RNG·不修改入参。
 *
 * 边界：非连通图逐分量各跑一遍（每个分量各判自己的根）；孤立点不是割点；
 * 双向 `connectsTo` 会让同一条无向边在邻接表里出现两次——「跳过通向父节点的边」按**节点**判
 * （`v !== parent[u]`），故重复项被一并跳过，语义即「简单图」（本数据模型无真多重边）。
 */
export function articulationPoints(map: DiveMap): string[] {
  const adj = undirectedAdj(map);
  const ids = Object.keys(adj);
  const n = ids.length;
  const index: Record<string, number> = {};
  for (let i = 0; i < n; i++) index[ids[i]] = i;
  // 邻居索引表（保持邻接表既有顺序 ⇒ 遍历顺序稳定）
  const nbrs: number[][] = ids.map((id) => adj[id].map((v) => index[v]));

  const disc = new Array<number>(n).fill(-1); // 发现时间（-1 = 未访问）
  const low = new Array<number>(n).fill(0);
  const parent = new Array<number>(n).fill(-1);
  const isAP = new Array<boolean>(n).fill(false);
  let timer = 0;

  for (let s = 0; s < n; s++) {
    if (disc[s] >= 0) continue;
    let rootChildren = 0;
    disc[s] = low[s] = timer++;
    // 显式栈：每帧记「当前节点 u + 下一个要看的邻居下标 i」（递归展开）
    const stack: Array<{ u: number; i: number }> = [{ u: s, i: 0 }];
    while (stack.length > 0) {
      const frame = stack[stack.length - 1];
      const u = frame.u;
      if (frame.i < nbrs[u].length) {
        const v = nbrs[u][frame.i++];
        if (v === u) continue; // 自环：对连通性无影响
        if (disc[v] < 0) {
          parent[v] = u;
          disc[v] = low[v] = timer++;
          if (u === s) rootChildren++;
          stack.push({ u: v, i: 0 });
        } else if (v !== parent[u]) {
          // 回边（含指向已完成子树的横叉边·无向 DFS 里它们都是回边）
          if (disc[v] < low[u]) low[u] = disc[v];
        }
      } else {
        // u 的邻居走完 —— 回溯，把 low 抬给父，并判父是不是割点
        stack.pop();
        const p = parent[u];
        if (p >= 0) {
          if (low[u] < low[p]) low[p] = low[u];
          if (p !== s && low[u] >= disc[p]) isAP[p] = true;
        }
      }
    }
    if (rootChildren > 1) isAP[s] = true; // 根：≥2 个 DFS 子 ⇒ 割点
  }

  return ids.filter((_, i) => isAP[i]);
}
