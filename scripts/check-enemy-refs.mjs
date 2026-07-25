#!/usr/bin/env node
// 敌人库 SPEC（docs/spec/深海回响_敌人库_SPEC.md §6/§7）的机制门——把"约定"变成会在
// `npm run regress` 里失败的检查。纯读 JSON·无 TS 依赖。任一不过 → exit 1。
//
// 七条门：
//   (a) registry 不过期    —— registry.generated.ts 与 src/data/enemies/*.json 一致（调 gen --check）。
//   (b) 引用完整           —— 每个 combatEncounter 引用的敌人 defId（含增援池）都已注册。
//   (c) 无孤儿敌人         —— 每只敌人 ≥1 bands 且 ≥1 biomes（否则 pickEnemy 永选不中＝死库存）。
//       (c2) boss/miniboss phases 降序；(c3) 水鬼 skinLoot 形状 + defaultSkin∈skinLoot。
//   (d) 有 baseline        —— 每只敌人被 ≥1 个 scenarios/combat/*.json 实跑覆盖。
//   (e) flee/scare 零掉落  —— #244 裁决：材料只走 kill——任何 loot 表（def.loot 与 skinLoot 皮囊变体）
//       的 victoryModifier.flee / .scare 一旦写成非 0 → 红（逃跑/吓退仍是有效脱离结局·只是不掉料）。
//   (f) hitsToKill === hp  —— 次数血条（菌势boss SPEC §3）的**载重不变量**：capHitDamage 每击固定削 1 点
//       ⇒ 真实击杀次数恒 ≡ hp，而 CombatView 的格数取 def.hitsToKill。二者不等＝血条与真实次数脱节。
//   (g) scenario 必带 seed  —— 每份 scenarios/combat/*.json 须有数字 seed，否则该场景会消耗 runner 的单一
//       全局连续 RNG 流 ⇒ 其**后面所有** scenario 的 baseline 集体静默漂移。
//
// 这是 §5 两条自动化入库工作流（描述→实装 / 定时生成）的"绿门"：绿才算"完成"。

import { readdirSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const ENEMIES_DIR = join(ROOT, 'src', 'data', 'enemies');
const COMBAT_SCEN_DIR = join(ROOT, 'scenarios', 'combat');

const errors = [];

// —— 读全部敌人文件 ——
const enemyFiles = readdirSync(ENEMIES_DIR)
  .filter((f) => f.endsWith('.json'))
  .sort();

/** @type {{id:string,bands:string[],biomes:string[],file:string}[]} */
const enemyDefs = [];
/** @type {{id:string,refIds:string[],file:string}[]} */
const encounters = [];

/** 深扫一个对象，收集所有敌人 defId 引用：key="defId" 的字符串值 + addFromPool/reinforcementPool 数组里的字符串。 */
function collectDefIdRefs(node, acc) {
  if (Array.isArray(node)) {
    for (const v of node) collectDefIdRefs(v, acc);
    return;
  }
  if (node && typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) {
      if (k === 'defId' && typeof v === 'string') acc.push(v);
      else if ((k === 'addFromPool' || k === 'reinforcementPool') && Array.isArray(v)) {
        for (const s of v) if (typeof s === 'string') acc.push(s);
      } else collectDefIdRefs(v, acc);
    }
  }
}

/** 深扫收集所有 enemyRef 描述符（key==='enemyRef' 的对象值·敌人库 SPEC §4 支柱二）。 */
function collectEnemyRefs(node, acc) {
  if (Array.isArray(node)) {
    for (const v of node) collectEnemyRefs(v, acc);
    return;
  }
  if (node && typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) {
      if (k === 'enemyRef' && v && typeof v === 'object') acc.push(v);
      else collectEnemyRefs(v, acc);
    }
  }
}

for (const f of enemyFiles) {
  let data;
  try {
    data = JSON.parse(readFileSync(join(ENEMIES_DIR, f), 'utf8'));
  } catch (e) {
    errors.push(`[json] ${f} 解析失败：${e.message}`);
    continue;
  }
  for (const e of data.enemies ?? []) {
    enemyDefs.push({
      id: e.id,
      bands: Array.isArray(e.bands) ? e.bands : [],
      biomes: Array.isArray(e.biomes) ? e.biomes : [],
      role: typeof e.role === 'string' ? e.role : undefined,
      threat: typeof e.threat === 'number' ? e.threat : 0,
      threatTier: typeof e.threatTier === 'string' ? e.threatTier : undefined,
      // 次数血条（门 f）：**原样收**，不做 typeof 过滤——写成字符串 "3" 也该红，过滤掉就静默放行了。
      hp: e.hp,
      hitsToKill: e.hitsToKill,
      phases: Array.isArray(e.phases) ? e.phases : undefined,
      hasSkinLoot: Object.prototype.hasOwnProperty.call(e, 'skinLoot'),
      skinLoot: e.skinLoot,
      loot: e.loot,
      defaultSkin: e.defaultSkin,
      headEnrage: e.headEnrage,
      // 动态产出的 defId（warrenReinforce.eggDefId·lay 产卵）：被覆盖的产出者会在战斗中生成它们 ⇒
      // baseline 覆盖到产出者即传递覆盖到产物（见下 (d) 传递闭包）。droneReplenish 已退役（#271→繁殖储备节流）。
      spawnChildren: [
        ...(e.warrenReinforce?.eggDefId ? [e.warrenReinforce.eggDefId] : []),
      ],
      file: f,
    });
  }
  for (const c of data.combatEncounters ?? []) {
    const refIds = [];
    collectDefIdRefs(c, refIds);
    const enemyRefs = [];
    collectEnemyRefs(c, enemyRefs);
    encounters.push({
      id: c.id,
      refIds,
      enemyRefs,
      // 链鳗（分节实体·c4 用）：按序标记 + 节序成员（保序·头在末端）。
      attackInOrder: c.attackInOrder === true,
      members: Array.isArray(c.party?.members) ? c.party.members : [],
      file: f,
    });
  }
}

const enemyIds = new Set(enemyDefs.map((e) => e.id));

// —— (a) registry 不过期 ——
try {
  execFileSync('node', [join(HERE, 'gen-enemy-registry.mjs'), '--check'], { stdio: 'pipe' });
} catch {
  errors.push('[registry] registry.generated.ts 过期（src/data/enemies/ 有增删未同步）。运行: npm run gen:enemies');
}

// —— (b) 引用完整 ——
for (const enc of encounters) {
  for (const ref of enc.refIds) {
    if (!enemyIds.has(ref)) {
      errors.push(`[ref] encounter ${enc.id}（${enc.file}）引用未注册敌人 defId=${ref}`);
    }
  }
}

// —— (b2) enemyRef 可解析（每个描述符至少匹配一只敌人·否则运行期 party 会空·镜像 enemyLibrary.matchEnemies） ——
function threatTierOf(d) {
  if (d.threatTier) return d.threatTier;
  if (d.threat <= 3) return 'low';
  if (d.threat <= 6) return 'mid';
  return 'high';
}
function refMatchCount(ref) {
  return enemyDefs.filter((d) => {
    if (ref.band && !d.bands.includes(ref.band)) return false;
    if (ref.biome && !d.biomes.includes(ref.biome)) return false;
    if (ref.role && d.role !== ref.role) return false;
    if (ref.threatTier && threatTierOf(d) !== ref.threatTier) return false;
    return true;
  }).length;
}
for (const enc of encounters) {
  for (const ref of enc.enemyRefs ?? []) {
    if (refMatchCount(ref) === 0) {
      errors.push(`[enemyRef] encounter ${enc.id}（${enc.file}）的 enemyRef 匹配不到任何敌人：${JSON.stringify(ref)}`);
    }
  }
}

// —— (c) 无孤儿敌人 ——
for (const e of enemyDefs) {
  if (e.bands.length === 0) errors.push(`[orphan] ${e.id}（${e.file}）缺 bands —— pickEnemy 永选不中`);
  if (e.biomes.length === 0) errors.push(`[orphan] ${e.id}（${e.file}）缺 biomes`);
}

// —— (c2) boss/miniboss phases 降序验证 ——
// 约定：phases 必须以 hpThreshold 降序排列（[0.6, 0.3, 0.1]）。
// 错序时引擎 maybeBossPhaseShift 会跳过本应触发的阶段，数据侧拦截优于运行时静默错误。
for (const e of enemyDefs) {
  if (e.role !== 'boss' && e.role !== 'miniboss') continue;
  if (!e.phases || e.phases.length < 2) continue;
  for (let i = 1; i < e.phases.length; i++) {
    if (e.phases[i - 1].hpThreshold <= e.phases[i].hpThreshold) {
      errors.push(
        `[phases] ${e.id}（${e.file}）phases 未降序：` +
          `phases[${i - 1}].hpThreshold=${e.phases[i - 1].hpThreshold} ≤ ` +
          `phases[${i}].hpThreshold=${e.phases[i].hpThreshold}（应降序·最高阈值在 index 0）`,
      );
    }
  }
}

// —— (c3) 水鬼 skinLoot 形状 + defaultSkin∈skinLoot ——
// 约定（深水区 SPEC §5 / boss 设计蓝图「水鬼新定位」）：声明 skinLoot 的敌人（水鬼类）——
// skinLoot 必须是非空对象（皮囊 id → LootTable）；每个皮囊变体须是合法 LootTable（guaranteed/rolls
// 至少其一为数组·entry 形如 {itemId:string, qty:[n,n]}）；defaultSkin（若有）必须是 skinLoot 的一个 key。
// 引擎 effectiveLoot 按 EnemyInstance.wornSkin 命中此表替换 loot——数据侧拦截优于运行时静默回落 def.loot。
function isLootTableShape(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const g = v.guaranteed;
  const r = v.rolls;
  if (g !== undefined && !Array.isArray(g)) return false;
  if (r !== undefined && !Array.isArray(r)) return false;
  if (g === undefined && r === undefined) return false; // 至少一个 loot 数组
  const entries = [...(Array.isArray(g) ? g : []), ...(Array.isArray(r) ? r : [])];
  for (const ent of entries) {
    if (!ent || typeof ent.itemId !== 'string') return false;
    if (
      !Array.isArray(ent.qty) ||
      ent.qty.length !== 2 ||
      typeof ent.qty[0] !== 'number' ||
      typeof ent.qty[1] !== 'number'
    ) {
      return false;
    }
  }
  return true;
}
for (const e of enemyDefs) {
  if (!e.hasSkinLoot) continue;
  const sl = e.skinLoot;
  if (!sl || typeof sl !== 'object' || Array.isArray(sl) || Object.keys(sl).length === 0) {
    errors.push(`[skinLoot] ${e.id}（${e.file}）skinLoot 须为非空对象（皮囊 id → LootTable）`);
    continue;
  }
  for (const [skin, table] of Object.entries(sl)) {
    if (!isLootTableShape(table)) {
      errors.push(
        `[skinLoot] ${e.id}（${e.file}）皮囊 "${skin}" 的 loot 表形状非法（需 guaranteed/rolls 数组·entry={itemId,qty:[n,n]}）`,
      );
    }
  }
  if (e.defaultSkin !== undefined && !(e.defaultSkin in sl)) {
    errors.push(`[skinLoot] ${e.id}（${e.file}）defaultSkin="${e.defaultSkin}" 不是 skinLoot 的 key`);
  }
}

// —— (c4) 链鳗「按序」遭遇节序合法 + headEnrage 形状 ——
// 约定（boss 设计蓝图 2026-06-21「链鳗（分节实体）」）：attackInOrder=true 的 encounter 是分节链——
// party.members 即节序（**头在末端**·index 0 = 最前节·逐节解锁）。把「按序」约定落成会红的门：
//   ① ≥2 节（<2 节排序无意义）。
//   ② 末节（头节）须写死 defId（非 enemyRef·头必须确定）且其 def 带 headEnrage（成为最前存活节时狂暴）。
//   ③ 任何声明 headEnrage 的 def——headEnrage 须含非空 transitionText；attacksOverride（若有）须为数组。
// 引擎 maybeChainEelEnrage 对「最前存活节带 headEnrage」者施加 enrage；数据侧拦截缺头/错配优于运行时哑火。
const headEnrageIds = new Set(enemyDefs.filter((d) => d.headEnrage !== undefined).map((d) => d.id));
for (const e of enemyDefs) {
  if (e.headEnrage === undefined) continue;
  const h = e.headEnrage;
  if (!h || typeof h !== 'object' || Array.isArray(h) || typeof h.transitionText !== 'string' || !h.transitionText) {
    errors.push(`[headEnrage] ${e.id}（${e.file}）headEnrage 须含非空 transitionText`);
  }
  if (h && typeof h === 'object' && h.attacksOverride !== undefined && !Array.isArray(h.attacksOverride)) {
    errors.push(`[headEnrage] ${e.id}（${e.file}）headEnrage.attacksOverride 须为数组`);
  }
}
for (const enc of encounters) {
  if (!enc.attackInOrder) continue;
  if (enc.members.length < 2) {
    errors.push(`[ordered] encounter ${enc.id}（${enc.file}）attackInOrder 需 ≥2 节，实际 ${enc.members.length}`);
    continue;
  }
  const head = enc.members[enc.members.length - 1];
  if (!head || typeof head.defId !== 'string') {
    errors.push(`[ordered] encounter ${enc.id}（${enc.file}）末节（头节）须写死 defId（非 enemyRef·头必须确定）`);
  } else if (!headEnrageIds.has(head.defId)) {
    errors.push(
      `[ordered] encounter ${enc.id}（${enc.file}）末节 ${head.defId} 缺 headEnrage（头节须配「成为最前存活节时」的狂暴覆盖）`,
    );
  }
}

// —— (d) 有 baseline ——
/** combatId → 该 encounter 的全部敌人 defId */
const encRefById = new Map(encounters.map((e) => [e.id, e.refIds]));
const covered = new Set();
let scenFiles = [];
try {
  scenFiles = readdirSync(COMBAT_SCEN_DIR).filter((f) => f.endsWith('.json'));
} catch {
  errors.push(`[baseline] 找不到 ${COMBAT_SCEN_DIR}`);
}
for (const f of scenFiles) {
  let s;
  try {
    s = JSON.parse(readFileSync(join(COMBAT_SCEN_DIR, f), 'utf8'));
  } catch (e) {
    errors.push(`[json] scenarios/combat/${f} 解析失败：${e.message}`);
    continue;
  }
  // —— (g) 每份 scenario 必带数字 seed（见文件头「七条门」·顺带在 (d) 这趟已解析的 JSON 上判） ——
  // 为什么这条必须由门守：`scripts/playthrough-combat-scenarios.ts` 默认走**单一全局连续 RNG 流**
  // （开头 `Math.random = makeLcg(COMBAT_SCN_SEED)`·PT_PER_SCENARIO_SEED 默认关）。今天新增一条 scenario
  // 之所以**没有**打乱既有 baseline，唯一的原因是库里每一条都带 seed ⇒ runCombatScenario 走
  // `withSeededRandom(input.seed, …)`：临时把 Math.random 换成自己那条 LCG、finally 还原，**一次都不消耗**
  // 那条全局流。而 withSeededRandom 对 `seed === undefined` 是直接执行（scenarioShared.ts）——于是一条漏写
  // seed 的 scenario 会就地从全局流里抽走**不确定条数**的随机数，把流的游标往前推 ⇒ 排在它后面的每一条
  // scenario 拿到的都是错位的随机序列，命中/分裂/掉落全变 ⇒ 一次提交里几十条无关 baseline 齐刷刷变红，
  // 而红的原因（"我只是加了一条场景"）几乎无从查起，最省事的"修法"又恰恰是把 expect 改成现状＝静默祝福回归。
  // 所以：漏 seed 不是风格问题，是会静默腐蚀整套 baseline 的隔离性破口，在数据侧当场拦掉。
  if (typeof s.seed !== 'number' || !Number.isFinite(s.seed)) {
    errors.push(
      `[scenarioSeed] scenarios/combat/${f} 缺 seed（实际 ${JSON.stringify(s.seed)}）——须为数字。` +
        `无 seed 的场景不走 withSeededRandom，会消耗 runner 的单一全局连续 RNG 流 ⇒ ` +
        `排在它之后的所有 combat baseline 随机序列错位、集体静默漂移（且极难归因）。` +
        `随便挑一个数（现有场景多为 1），再在 Mac 上 \`--bless\` 生成本场景的 expect 即可`,
    );
  }
  if (s.combatId && encRefById.has(s.combatId)) {
    for (const d of encRefById.get(s.combatId)) covered.add(d);
  }
  if (Array.isArray(s.enemyDefIds)) for (const d of s.enemyDefIds) covered.add(d);
}
// 传递闭包：被 baseline 覆盖的产出者，其战斗中动态生成的 defId（spawnChildren）也算被覆盖——
// 它们由已覆盖的产出者实跑生成（如 warren_egg 由女王 warrenReinforce 产下·warren_queen__reinforce_egg_lifecycle）。
for (let grew = true; grew; ) {
  grew = false;
  for (const e of enemyDefs) {
    if (!covered.has(e.id)) continue;
    for (const child of e.spawnChildren ?? []) {
      if (!covered.has(child)) { covered.add(child); grew = true; }
    }
  }
}
for (const e of enemyDefs) {
  if (!covered.has(e.id)) {
    errors.push(`[baseline] ${e.id} 无 combat baseline（scenarios/combat/ 无场景覆盖它）`);
  }
}

// —— (e) flee/scare 零掉落（#244 裁决机制化）——
// 作者拍板（CHANGELOG 5e0a64d「逃跑/吓退不再给动物材料」）：flee/scare 掉率削弱「战斗=进度」+
// 主题怪（逃了怎么采到材料）+ 配合 stalker 可刷 → 材料掉率只走 kill。victoryConditions 仍保留
// flee/scare 三态（有效脱离结局），但所有 loot 表（def.loot 与 skinLoot 各皮囊变体）的
// victoryModifier.flee / .scare 若写出必须为 0；缺省键＝无此路径掉率·放行。
for (const e of enemyDefs) {
  const tables = [['loot', e.loot]];
  if (e.skinLoot && typeof e.skinLoot === 'object' && !Array.isArray(e.skinLoot)) {
    for (const [skin, table] of Object.entries(e.skinLoot)) tables.push([`skinLoot["${skin}"]`, table]);
  }
  for (const [name, table] of tables) {
    const vm = table && typeof table === 'object' && !Array.isArray(table) ? table.victoryModifier : undefined;
    if (!vm || typeof vm !== 'object') continue;
    for (const path of ['flee', 'scare']) {
      if (vm[path] !== undefined && vm[path] !== 0) {
        errors.push(
          `[fleeLoot] ${e.id}（${e.file}）${name}.victoryModifier.${path}=${vm[path]}` +
            `——#244 裁决：逃跑/吓退不掉材料·须为 0（材料掉率只走 kill）`,
        );
      }
    }
  }
}

// —— (f) 次数血条：hitsToKill === hp（菌势boss SPEC §3 的载重不变量·2026-07-25）——
// 为什么必须由门守：`combat-mechanics.ts::capHitDamage` 把**任何**落地攻击固定削成 1 点 ⇒ 打死一只带
// hitsToKill 的敌人所需的真实次数恒 ≡ 它的 hp；而 `ui/CombatView.tsx` 的分格血条格数取的是 def.hitsToKill。
// 两者一旦不等，玩家看到的「还剩几下」就不是真的还剩几下——而这只 boss 的全部设计（SPEC §0「把 boss 从
// 掷骰子变成算术」）就建立在这个读数可信上。此前只靠「写歪由该敌的 combat baseline 当场变红」，那**只对
// 已配 baseline 的那几只成立**（门 d 保证每只都有 baseline，但 baseline 只在有人重录时才比对具体伤害序列，
// 且新敌人配 baseline 与写 hitsToKill 是两次独立的动作）⇒ 漂移可以是静默的。这里补成数据侧的死判据。
// 缺省 hitsToKill（绝大多数敌人）＝不走次数血条，零成本跳过。
for (const e of enemyDefs) {
  if (e.hitsToKill === undefined || e.hitsToKill === null) continue;
  if (typeof e.hitsToKill !== 'number' || !Number.isInteger(e.hitsToKill) || e.hitsToKill <= 0) {
    errors.push(`[hitsToKill] ${e.id}（${e.file}）hitsToKill=${JSON.stringify(e.hitsToKill)} 须为正整数`);
    continue;
  }
  if (e.hitsToKill !== e.hp) {
    errors.push(
      `[hitsToKill] ${e.id}（${e.file}）hitsToKill=${e.hitsToKill} ≠ hp=${JSON.stringify(e.hp)}` +
        `——每击固定削 1 点 ⇒ 真实击杀次数恒＝hp，二者不等则 CombatView 的格数与真实次数脱节（SPEC §3）`,
    );
  }
}

// —— 汇报 ——
if (errors.length) {
  console.error(`✗ check-enemy-refs：${errors.length} 处问题`);
  for (const e of errors) console.error('  - ' + e);
  process.exit(1);
}
console.log(
  `✓ check-enemy-refs：${enemyDefs.length} 敌人 / ${encounters.length} encounter · 引用完整 · 无孤儿 · boss 阶段降序 · 水鬼 skinLoot 合规 · 链鳗按序节序合规 · 全有 baseline · flee/scare 零掉落 · 次数血条 hitsToKill≡hp（${
    enemyDefs.filter((e) => e.hitsToKill !== undefined && e.hitsToKill !== null).length
  } 只）· ${scenFiles.length} 份 combat scenario 全带 seed（RNG 流隔离）· registry 最新`,
);
