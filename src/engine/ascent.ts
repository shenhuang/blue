// 上浮 mini-loop
// 主 SPEC §4.1–4.2 上浮与减压系统

import type { GameState, RunState, Stats } from '@/types';
import { clampStats, appendLog } from './state';
import { executeDeath, anoxiaDeath, ageAndDecayDeaths, getPreservationBonus } from './death';
import { miraOfferFor } from './port';
import { getZone } from './zones';
import { getCave } from './caves';
import { acephalumAscentBlockReason } from './acephalum-run'; // 菌势出洞门（SPEC §9/§12.1·非菌势 run 恒 null）
import { N2 } from './nitrogen';
import { oxygenDepthFactor } from './events'; // 氧耗深度因子单一源（ascentBudget 与 tickTurns 同读·本模块经 acephalum-run 本就可达 events·不新增环）

// 氮气分档阈值 N2（SAFE/ONE_STOP/TWO_STOP）迁居 engine/nitrogen.ts（与饱和曲线同住·单点可调）。

export type AscentPlan = {
  /** 减压停留次数（按当前氮气浓度计算） */
  stops: number;
  /** 正常上浮所需总回合数 */
  normalTurns: number;
  /** 强行上浮（跳过减压）所需总回合数 */
  rushedTurns: number;
};

export type AscentMode = 'normal' | 'rushed' | 'emergency';

export type AscentResult = {
  state: GameState;
  bendsType: 0 | 1 | 2 | 3 | 4; // 0 = 无；1/2/3/4 = I/II/III/IV 型
  narrative: string[];
};

/**
 * 深度段上浮回合数（**单一源**·纯函数）：每 5m 一段、每段 1 回合（不含减压停留）。
 * planAscent（上浮屏 / 执行）与 ascentBudget（StatusBar 预告）同读——此前 StatusBar 自抄一份 `Math.ceil(depth / 5)`，
 * 改一处不会同步另一处（2026-09-02 收口）。数值占位·defer-number-tuning。
 */
export function ascentDepthTurns(depth: number): number {
  return Math.ceil(depth / 5);
}

/** 计算上浮方案（只读 stats.nitrogen + currentDepth·收 Pick 让 ascentBudget / 测试不必造整个 RunState）。 */
export function planAscent(run: Pick<RunState, 'stats' | 'currentDepth'>): AscentPlan {
  const stops = computeRequiredStops(run.stats.nitrogen);
  const depthTurns = ascentDepthTurns(run.currentDepth);
  return {
    stops,
    normalTurns: depthTurns + stops, // 每段 1 回合 + 每停留 1 回合
    rushedTurns: Math.ceil(depthTurns / 2),
  };
}

/** StatusBar 氧气预算预告（ascentBudget 的返回形状）。 */
export type AscentBudget = {
  /** 按当前深度氧耗因子折算、还能撑几个标准回合（floor） */
  remainingOxygenTurns: number;
  /** 正常上浮（含减压停留）所需回合 ＝ planAscent().normalTurns */
  ascentTurns: number;
  /** 氧气回合 < 安全上浮回合 ＝ 已过界 */
  overstayed: boolean;
};

/**
 * **UI 用 selector**（守 engine↛ui quirk #95·公式住引擎侧）：把 (氧气, 氮气, 深度) 派生成 StatusBar 那行
 * 「氧气剩余 N 回合 · 安全上浮需 M 回合 · ⚠ 已过界」的三个数——氧耗因子读 events.ts::oxygenDepthFactor（与
 * tickTurns 真扣氧同源）、上浮回合读 planAscent（与上浮屏同源）。此前这三个数在 StatusBar.tsx 里自算一遍，
 * 显示告警与引擎真值是两处各写各的、改氧耗曲线不会同步到告警（2026-09-02 收口）。纯函数·不读随机·不入档。
 */
export function ascentBudget(run: Pick<RunState, 'stats' | 'currentDepth'>): AscentBudget {
  const remainingOxygenTurns = Math.floor(run.stats.oxygen / oxygenDepthFactor(run.currentDepth));
  const ascentTurns = planAscent(run).normalTurns;
  return { remainingOxygenTurns, ascentTurns, overstayed: remainingOxygenTurns < ascentTurns };
}

export function computeRequiredStops(nitrogen: number): 0 | 1 | 2 | 3 {
  if (nitrogen < N2.SAFE) return 0;
  if (nitrogen < N2.ONE_STOP) return 1;
  if (nitrogen < N2.TWO_STOP) return 2;
  return 3;
}

/**
 * **区域物理封口**：当前 run 在"封闭水域"（如蓝洞群·`canFreeAscend===false`）且不在 ascent_point 上。
 * 此时 normal / rushed 不允许（头上是岩顶）；只剩 emergency。**只看区域物理·不含教学锁**——
 * 供 AscentView 的 normal/rushed 禁用判定用：教学首潜的 `forceAscend` 退出落在 east_reef（free-ascend），
 * 此处不挡 ⇒ 玩家仍能正常上浮（教学锁只藏「自愿上浮」入口·不该把脚本退出逼成应急上浮·见教学关 node 化 SPEC）。
 */
export function isZoneAscentBlocked(run: RunState): boolean {
  const zone = getZone(run.zoneId);
  if (!zone) return false;
  if (zone.canFreeAscend !== false) return false; // 默认 true → 不挡
  if (!run.map || !run.currentNodeId) return false;
  const node = run.map.nodes[run.currentNodeId];
  // 在 ascent_point 上就放行（那是洞另一头的开口）
  return node?.kind !== 'ascent_point';
}

/**
 * 「玩家此刻能否**自行**上浮」的否定：教学首潜锁（`run.ascentLocked`·强制下行）**或**区域物理封口。
 * 用于**藏自愿上浮入口**（NodeSelectView「此处上浮」/ RestView「从此上浮」）+ 战斗应急上浮逃（CombatView）。
 * 注意：**不**用于 AscentView 的 normal/rushed 禁用——那走 `isZoneAscentBlocked`（否则教学 forceAscend 退出会被逼应急上浮）。
 */
export function isAscentBlocked(run: RunState): boolean {
  if (run.ascentLocked) return true; // 教学首潜：强制下行·整潜锁自愿上浮（先于区域判·#221+·教学关 node 化）
  return isZoneAscentBlocked(run);
}

/**
 * **战斗里那颗「弃战上浮」该不该出现**（`CombatView` 的单点判据·收在引擎侧·守 engine↛ui quirk #95）。
 *
 * ＝ `isAscentBlocked`（教学锁 + 区域物理封口·run 级）**或**菌势的出洞门（脚下这一格没清干净·需要读
 * 持久感染态 ⇒ 只能收 `GameState`）。为什么必须挡在**按钮**这一层而不是只挡 `executeAscent`：`beginAscent`
 * 会先把 phase 换成 `ascent`、战斗态当场丢掉，等 `executeAscent` 再把人放回水里时那一场已经白打完了
 * ——「挡下上浮」反而成了免费脱战。⇒ 按钮不渲染是主门，`executeAscent` 里那条是**纵深防御**（脚本/dev
 * 直呼时兜底），两处走同一个 `acephalumAscentBlockReason`，口径不会漂。
 *
 * 非菌势 run ⇒ 与旧的 `isAscentBlocked(state.run)` 逐字节等价（**别的 zone 的弃战上浮照常可用**·由门守）。
 */
export function isCombatAscentBlocked(state: GameState): boolean {
  if (!state.run) return true;
  // ⚠ **垂帘刻意不在这里加一条**（2026-07-26 作者拍·别再长回来）：它落在**开阔水**里，
  // §8.2 要的是**位置**语义（在帘子底下 ⇒ 挡；退到外缘 ⇒ 放行），而那正是 `isZoneAscentBlocked`
  // 已经做的事——照菌势再加一条「脚下没清干净」会让第一场遭遇变成零出口（逃不掉又浮不上去）。
  // 完整论证见 `veil-run.ts` 的「上浮门整条已删」那段。
  return isAscentBlocked(state.run) || acephalumAscentBlockReason(state) !== null;
}

/**
 * 上浮屏要渲染的「唯一一个上浮动作」（上浮系统 SPEC §2 结果表）。
 * `ready`＝给一个按钮；`blocked`＝闭合水域离开上浮口、先摸回「↑」（UI 在无退路时兜失保 emergency）。
 */
export type AscentResolution =
  | {
      kind: 'ready';
      mode: AscentMode;
      /** 按钮文案（已把代价如实写进去） */
      label: string;
      /** 危急/可能致死 → UI 弹一道确认防误点 */
      needsConfirm: boolean;
      confirmText?: string;
      /** 是否被追（供 UI 着色/措辞·非禁用判据） */
      hunted: boolean;
    }
  | {
      kind: 'blocked';
      reason: string;
    };

/**
 * **上浮单点真相**（上浮系统 SPEC §2）：把 (氧气, 氮气, 深度, 是否被追) 映射到唯一一个上浮动作——
 * 删掉旧的「正常/强行/应急」并列假选择（根因见 SPEC §0：上浮即结算、氧气不结转 ⇒ 省氧无下家 ⇒
 * 「氧气↔减压病」只在快淹死时才分叉）。纯函数·不读随机·不入档；UI 只渲染它 + 一个按钮。
 *
 * 行 F（猎手贴邻）**不在此处**：由 dive-stalker.ts::beginAscentFromDive 在进上浮屏前拦成接触伏击（决策②）。
 * ⇒ 走到这里时 `run.stalker` 为真 == 「被追但拉开了一跳以上」。
 */
export function resolveAscent(run: RunState, opts?: { duress?: boolean }): AscentResolution {
  // 闭合水域离开上浮口（蓝洞·头上岩顶）：先摸回「↑」。失保 emergency 由 AscentView 在无退路时兜。
  if (isZoneAscentBlocked(run)) {
    return {
      kind: 'blocked',
      reason: '头上是岩顶，水道在收窄——回到标着「↑」的上浮口才能上浮。',
    };
  }

  const plan = planAscent(run);
  const stops = computeRequiredStops(run.stats.nitrogen);
  const oxygen = run.stats.oxygen;
  const hunted = !!run.stalker;
  const duress = opts?.duress === true;
  // 「没法安稳悬停减压」：被追且仍有氮债（决策①：0 停留＝无悬停窗口可被趁）·或弃战逃上浮（duress·正被咬着上浮·SPEC §5）。
  // ⇒ 否决干净 normal、落 rushed（氧再够也带伤）。战斗清掉 stalker，故弃战靠 duress 而非 hunted 兜。
  const denyClean = (hunted && stops >= 1) || duress;

  // 选 mode（氧气兜底优先于 deny）：氧 < rushedTurns ⇒ 连强行都不够 ⇒ emergency；
  // 否则 denyClean / 氧不够走完减压 ⇒ rushed；否则 normal。
  let mode: AscentMode;
  if (oxygen < plan.rushedTurns) mode = 'emergency';
  else if (denyClean || oxygen < plan.normalTurns) mode = 'rushed';
  else mode = 'normal';

  // 诚实性：预测减压病分级·IV 型＝会死 → 任何 mode 都弹死亡确认（别让按钮静默送命·尤其高氮 rushed→IV）。
  const lethal = determineBends(run.stats.nitrogen, mode, run.currentDepth) >= 4;

  let label: string;
  if (mode === 'normal') {
    // 不在文案里许诺「无减压病」——残余氮 ≥ TWO_STOP 仍给 I 型（determineBends 兜）。D＝被追但 0 停留·直上甩开。
    label = hunted ? `正常上浮（直上甩开 · ${plan.normalTurns} 回合）` : `正常上浮（${plan.normalTurns} 回合）`;
  } else if (mode === 'rushed') {
    label = duress
      ? '强行上浮（弃战 · 必得减压病）'
      : hunted
        ? '强行上浮（甩开猎手 · 必得减压病）'
        : `上浮（氧气不足 · 跳过减压 · 必得减压病 · ${plan.rushedTurns} 回合）`;
  } else {
    label = duress ? '应急上浮（弃战 · 可能死于减压病）' : '上浮（氧气危急 · 可能死于减压病）';
  }

  const needsConfirm = mode === 'emergency' || lethal;
  const confirmText = !needsConfirm
    ? undefined
    : mode === 'emergency'
      ? '氧气见底，这一程几乎必得重度减压病、深处可能致死。仍要上浮？'
      : '你体内氮气太多——这样硬冲上去，减压病会要命。仍要上浮？';

  return { kind: 'ready', mode, label, needsConfirm, confirmText, hunted };
}

/** 减压病分级判定 */
function determineBends(
  nitrogenAtStart: number,
  mode: AscentMode,
  depth: number
): 0 | 1 | 2 | 3 | 4 {
  if (mode === 'emergency') {
    // 应急上浮：高深度直接致命
    if (depth >= 25 && nitrogenAtStart >= N2.ONE_STOP) return 4;
    if (nitrogenAtStart >= N2.TWO_STOP) return 4;
    return 3;
  }
  if (mode === 'rushed') {
    if (nitrogenAtStart >= N2.TWO_STOP) return 4;
    if (nitrogenAtStart >= N2.ONE_STOP) return 3;
    if (nitrogenAtStart >= N2.SAFE) return 2;
    return 1;
  }
  // normal：完全合规 → 无；否则按残余氮判
  if (nitrogenAtStart >= N2.TWO_STOP) return 1;
  return 0;
}

/** 执行上浮 */
export function executeAscent(state: GameState, mode: AscentMode): AscentResult {
  let s = state;
  if (!s.run) return { state: s, bendsType: 0, narrative: [] };

  const run = s.run;

  // 菌势洞的出洞门（菌势boss SPEC §9/§12.1·作者 2026-07-25 拍「离洞必须走回入口门户」）。**两条**：
  //  ① **没有第二个出口**：现行封闭水域（蓝洞/巢窟）在 AscentView 留了一手「失保凿顶 emergency」——
  //     `res.kind==='blocked' && !returnTo` 时给一颗应急按钮，防被强制塞进上浮屏后无按钮卡死。那颗按钮会
  //     **整条绕开 §9**：付一次重度减压病就能从洞底任意一格上岸，而「回程是一段要花氧的真实路程」正是这只
  //     boss 的主柱（§9「唯一死法＝深入之后付不起回程的氧」）。⇒ 本 zone 关掉它。
  //  ② **门口那一场必须打**：①（＝`isZoneAscentBlocked`）在**入口**上恒 false（入口 kind 是 `ascent_point`），
  //     于是入口一旦失守（§12.1 采空后入口也长菌），「回到入口→自动开战→立刻弃战上浮」就能零成本跳过它。
  //     `acephalumAscentBlockReason` 补的就是这一格：脚下没清干净 ⇒ 浮不上去。**不会锁死**的论证见该函数档头。
  // 两条都不上浮、不结算，把玩家放回水里（不是死按钮——那才是真卡死）。非菌势 zone 逐字节不变。
  // 垂帘只走**上面两条里的第一条**（SPEC §8.2）：关掉「失保凿顶 emergency」——中层虽是开阔水，
  // 但帘幕底下头顶不是水面、是它的干管和泳钟群，「凿穿洞顶」这个动作在这儿根本不存在。
  // **它没有第二条门**（不照菌势加「脚下没清干净」——理由见 veil-run.ts「上浮门整条已删」那段）：
  // 退到外缘 `ascent_point` 就该放行，那一格打没打干净与头顶有没有帘子无关。非垂帘 zone 逐字节不变。
  const acephalumBlock =
    acephalumAscentBlockReason(s) ??
    (isZoneAscentBlocked(run) && getZone(run.zoneId)?.mapShape === 'acephalum'
      ? '头顶是实心的岩。这洞只有一个口，你得原路游回去。'
      : null) ??
    (isZoneAscentBlocked(run) && getZone(run.zoneId)?.mapShape === 'veil'
      ? '头顶不是水面，是它。你得先横着退出帘幕，才浮得上去。'
      : null);
  if (acephalumBlock) {
    // ⚠ **战斗态下被直呼时原样返回**（2026-07-25 复审）：下面那句会把 phase 换成 `dive/rest`，若入参 phase
    // 是 `combat`，整个战斗态当场被丢掉——不扣氧、不扣体力、存活菌团数不回写（`applyAcephalumFlee` 根本没跑）
    // ⇒ 「挡下上浮」反而成了**零成本脱战**，正是本条纵深防御要堵的那个洞（见 `isCombatAscentBlocked` 档头
    // 「beginAscent 会先把 phase 换成 ascent、战斗态当场丢掉」那段的同一类失败）。UI 侧不可达
    // （按钮由 `isCombatAscentBlocked` 挡），但这条本来就是给脚本 / dev 直呼兜底的——它自己不能是后门。
    // 不写日志（战斗屏没有那条日志的落点），什么都不改：调用方拿回来的是同一个 state。
    // 门：`playthrough-acephalum-endgame` §5e 直呼 `executeAscent` 后断言 `phase.kind` 仍是 `combat`。
    if (state.phase.kind === 'combat') return { state, bendsType: 0, narrative: [] };
    s = appendLog(
      { ...s, phase: { kind: 'dive', subPhase: { kind: 'rest' } } },
      { tone: 'realistic', text: acephalumBlock },
    );
    return { state: s, bendsType: 0, narrative: [] };
  }

  const plan = planAscent(run);
  const narrative: string[] = [];

  // 计算氧气与时间消耗
  const turns = mode === 'normal' ? plan.normalTurns : mode === 'rushed' ? plan.rushedTurns : 1;
  let oxygen = run.stats.oxygen - turns;

  // 氮气：正常上浮按 5/回合排出，强行/应急仅按 2/回合
  const nitrogenReduce = mode === 'normal' ? turns * 5 : turns * 2;
  const nitrogen = Math.max(0, run.stats.nitrogen - nitrogenReduce);

  // 减压病判定
  const bends = determineBends(run.stats.nitrogen, mode, run.currentDepth);

  if (mode === 'normal' && plan.stops > 0) {
    narrative.push(`你按建议在 ${plan.stops} 个深度停留减压。气泡顺着面镜边缘升起。`);
  } else if (mode === 'rushed') {
    narrative.push('你跳过了减压停留。背后的水变浅，但你的关节在响。');
  } else if (mode === 'emergency') {
    narrative.push('你拉响应急上浮。世界变得很白，然后很黑。');
    oxygen = Math.max(0, oxygen - 5); // 剧烈呼吸额外耗氧
  }

  // 死亡判定（应急上浮 + IV 型 = 死亡）·dev 试玩 godMode 不致死（缺省 undefined 逐字节等价）
  if (bends === 4 && !run.devFlags?.godMode) {
    narrative.push('血液里的氮气炸开。你没能挣扎到岸边。');
    return {
      state: executeDeath(s, '严重减压病（IV 型）'),
      bendsType: 4,
      narrative,
    };
  }

  // 应用属性
  const newStats: Stats = clampStats(
    { ...run.stats, oxygen, nitrogen },
    { stamina: run.staminaMax, oxygen: run.oxygenMax, hp: run.hpMax }
  );

  // 减压病的持久效果：写入 profile.flags 给下一次 run 用
  const flags = new Set(s.profile.flags);
  // ⚠ 有写无读（2026-09-02 核对·#347）：`debuff.bends_ii/_iii` 全库无消费者——II 型叙事「下次出海体力会差一些」
  // 目前没有机制兑现。留缝等作者拍效果（减压病重做记忆里 0–V 档也读它）；别当已实装的 debuff 引用。
  if (bends === 2) flags.add('debuff.bends_ii');
  if (bends === 3) flags.add('debuff.bends_iii');

  // 穿越发现（多口持久洞 SPEC §6.2·T3b）：从持久洞的**出口门户**（portalKind:'exit'·顺流泄出口·§1）上浮
  // ⇒ 置该洞的 traversalFlag，揭示对侧口 POI（跨 beacon·副口 anchor 的 requiresFlags 消费它）。只认出口——
  // 从入口上浮是来路、不揭示。非持久下潜 run.diveMapId 缺席 / 洞无 traversalFlag（单口·blue_caves）⇒ 跳过（零影响）。
  if (run.diveMapId && run.map && run.currentNodeId) {
    const surfacedFrom = run.map.nodes[run.currentNodeId]?.portalKind;
    const traversalFlag = getCave(run.diveMapId)?.traversalFlag;
    if (surfacedFrom === 'exit' && traversalFlag) flags.add(traversalFlag);
  }

  s = {
    ...s,
    profile: { ...s.profile, flags },
    run: {
      ...run,
      stats: newStats,
      currentDepth: 0,
      turn: run.turn + turns,
    },
  };

  // —— 上浮途中缺氧（作者 2026-08-02 拍「小于等于 0 氧就死」·quirk #292·**本处此前整条漏掉**）——
  // 上浮要花 `turns` 回合的氧（应急再额外 -5），此前扣完只 clamp 到 0、**不判死**：氧刚好见底也照样浮上岸。
  // 与「氧≤0 一律溺亡」冲突，也架空了「回程的氧要留够」这条主柱（菌势 §9「唯一死法＝深入之后付不起回程」）。
  // ⚠ 摆在减压病叙述**之前**、profile 结算（runsCompleted/day/战利品）之前：淹死在半路的人不算完成一次 run。
  // ⚠ 也摆在 IV 型判定**之后**：氮气炸开是更早发生的那件事，死因不该被后来的缺氧盖掉。
  {
    const drowned = anoxiaDeath(s, '上浮途中氧气耗尽');
    if (drowned) {
      return { state: drowned, bendsType: bends, narrative: [...narrative, '你看见水面在上头晃——只是没能游到那儿。'] };
    }
  }

  if (bends === 1) narrative.push('上岸后你皮肤上有几片瘙痒的红斑——I 型减压病，几天就消。');
  if (bends === 2) narrative.push('膝盖和肩膀像是被人拧过——II 型减压病。下次出海体力会差一些。');
  if (bends === 3) narrative.push('你失去了一段时间的记忆。Aldo 把你从船上拖回来时你已经不认得他了——III 型减压病。');

  for (const line of narrative) {
    s = appendLog(s, { tone: bends >= 2 ? 'uncanny' : 'realistic', text: line });
  }

  // 推进到结算
  const lootValue = computeLootValue(run);

  // 这次 run 结束：海底所有死者老化到当天 + 衰减（按 diedOnDay 派生 age）
  const newDay = (s.profile.day ?? s.profile.runsCompleted) + 1; // 月相时间：生还上浮推进一天（SPEC §2.1）
  const agedDeaths = ageAndDecayDeaths(
    s.profile.deaths,
    newDay,
    getPreservationBonus(s.profile.unlockedUpgrades),
    s.profile.unlockedUpgrades.has('upgrade.salvage_guild.lv3'),
  );

  s = {
    ...s,
    profile: {
      ...s.profile,
      deaths: agedDeaths,
      runsCompleted: s.profile.runsCompleted + 1,
      day: newDay,
    },
    phase: {
      kind: 'resolution',
      outcome: {
        survived: true,
        maxDepthReached: run.currentDepth, // 注意：在这里 run 还是上浮前的 depth
        goldEarned: run.gold, // 上岸时实际入袋（事件给的金币）；战利品要回港找 Mira 兑
        lootValue,
        loot: run.inventory,
        newLoreEntries: [],
        cause: bends > 0 ? `减压病 ${'I'.repeat(bends)} 型` : undefined,
      },
    },
  };

  return { state: s, bendsType: bends, narrative };
}

/**
 * 战利品的"潜在变卖价值" —— 按 Mira 收购价估算（floor(sellPrice × ratio) × qty）。
 * eternal/story 物品不计入（不卖）。这只是一个数字给 resolution 显示，
 * 实际入账要走 Mira 面板 (engine/port.ts::sellItemToMira)。
 */
export function computeLootValue(run: RunState): number {
  let total = 0;
  for (const inv of run.inventory) {
    if (inv.qty <= 0) continue;
    total += miraOfferFor(inv.itemId) * inv.qty;
  }
  return total;
}
