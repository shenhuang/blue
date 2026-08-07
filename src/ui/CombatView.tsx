import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { GameState, EnemyInstance, CombatAction } from '@/types';
import {
  applyPlayerAction,
  listAvailableActions,
  getEnemyDef,
  targetBlockReason,
  type ActionAvailability,
} from '@/engine/combat';
import { getAffixMeta } from '@/engine/affixes';
// 垂帘 boss 的敌人栏读点（SPEC §12.3）：倒计时圈是**这只 boss 唯一的明牌信息**——缺了它玩家
// 没法规划「一个窗口内一次收割」的收割窗口，§7 那个核心动词直接不成立。判据全走引擎侧的只读
// 小助手（守 engine↛ui·quirk #95：UI 不自己解读 combat.veil 的内部形状）。
import { veilRevivalFor, veilFormOf } from '@/engine/combat-veil';
import { veilGuardsProtecting } from '@/engine/combat-veil-organs';
import { activeEnvironmentalPressure } from '@/engine/combat-mechanics';
import { VEIL_UNIT_IDS, veilFormHpMax, type VeilForm } from '@/engine/veil';
import { beginAscent } from '@/engine/transitions';
import { isCombatAscentBlocked } from '@/engine/ascent';
import { StatusBar } from './StatusBar';
import { EnemyPortrait } from './EnemyPortrait';
import { ActionIcon } from './actionIcons';

interface Props {
  state: GameState;
  onStateChange: (s: GameState) => void;
}

export function CombatView({ state, onStateChange }: Props) {
  const [selectedTarget, setSelectedTarget] = useState<string | null>(null);
  // 道具抽屉（战斗系统改版 2026-07-10）：可用消耗品折叠进「使用道具」，默认收起、可展开可关。
  const [itemDrawerOpen, setItemDrawerOpen] = useState(false);
  // 手机敌人详情展开（战斗界面重设计 2026-07-25）：点开某个敌人后展开成桌面同款详情卡，
  // 与 selectedTarget（真正的攻击目标锁定）分开——关掉详情卡不等于取消目标。
  const [expandedEnemyId, setExpandedEnemyId] = useState<string | null>(null);
  // 手机「敌人／事件」合并 tab（战斗界面重设计 2026-07-25）：默认停在敌人栏。
  const [mobileTab, setMobileTab] = useState<'enemies' | 'log'>('enemies');
  const logRef = useRef<HTMLDivElement>(null);
  // 日志固定高度+内部滚动（见 styles.css .combat-log）：新行进来自动贴底，
  // 不再靠 slice(-5) 截断来防止撑开外层排版——这是真正修容器高度、不是砍内容。
  const combatLogLength = state.phase.kind === 'combat' ? state.phase.combat.log.length : 0;
  useEffect(() => {
    if (logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
    // mobileTab 也要在依赖里：手机上「事件」tab 是按需挂载的，切过去那一刻也要贴底一次，
    // 不然刚切进来时如果日志比视口高会停在顶部。
  }, [combatLogLength, mobileTab]);
  // 手机断点判定（同 DiveHeader.tsx 口径·一次性读取、不订阅 resize）：战斗界面随下潜阶段
  // 整体重挂载，断点没必要在组件生命周期内动态跟手动拖拽窗口——这是既有约定，不是新发明。
  const isMobile = typeof window !== 'undefined' && !!window.matchMedia?.('(max-width: 480px)').matches;

  if (state.phase.kind !== 'combat' || !state.run) return null;
  const combat = state.phase.combat;
  const aliveEnemies = combat.enemies.filter((e) => e.hp > 0);
  // 战场压力现值（D1·随存活敌人实时变化·无压力恒 null）。
  const pressure = activeEnvironmentalPressure(state);
  const actions = listAvailableActions(state);
  // 道具行动（消耗背包里的消耗品·非攻击）折进抽屉：急救包/声诱/光诱等；耗弹的远程攻击（effect.kind==='attack'）仍留主行动区。
  const isItemAction = (a: CombatAction) => a.consumesItem === true && a.effect.kind !== 'attack';
  const itemActions = actions.filter(({ action }) => isItemAction(action));
  const mainActions = actions.filter(({ action }) => !isItemAction(action));
  // 封闭水域离开上浮口（头上是岩顶）→ 战斗里不给紧急上浮：脱离只能靠 flee 再摸回上浮口。
  // 开阔水 / 在上浮口才保留紧急上浮（也是高氮的死亡出口）。见氮气 SPEC §4。
  // 判据整条收在引擎（`isCombatAscentBlocked`）：除区域封口外还含菌势的「门口那一场必须打」
  // （菌势boss SPEC §12.1·入口是 ascent_point ⇒ 区域封口在那儿不成立）。别的 zone 逐字节不变。
  const ascentBlocked = isCombatAscentBlocked(state);

  // 目标不可选门（**判据与文案全走引擎** `targetBlockReason`·quirk #294(e) 那个缺口 2026-08-07 接上）：
  // 现存一条＝ Warren 女王的动态肉盾（她拉的盾还有活的 ⇒ 够不着她）。**别在这里另算判据、也别另写文案**——
  // 引擎那一处返回的字符串就是要显示给玩家的那句；加新门只改引擎那一处，这里自动跟上。
  const blockReasonOf = (e: EnemyInstance): string | undefined => targetBlockReason(state, e.instanceId);

  // 目标锁定：优先「选中的**可选**活敌」→ 缺省首个可选活敌 → 全被挡时退回首个活敌（不留空目标·
  // 引擎那侧照旧会拒这一击并给理由）。⚠ 这一步不能省：选中被挡目标时那一击会被引擎判为不可用，
  // 玩家看到的就是「点了没反应」——链鳗时代由「强制锁最前存活节」兜住，现在由这里兜。
  const selectableEnemies = aliveEnemies.filter((e) => blockReasonOf(e) === undefined);
  const currentTarget =
    selectableEnemies.find((e) => e.instanceId === selectedTarget) ??
    selectableEnemies[0] ??
    aliveEnemies[0];

  function handleAction(action: CombatAction) {
    const target = action.targeting === 'single' ? currentTarget?.instanceId : undefined;
    const result = applyPlayerAction(state, action.id, target);
    onStateChange(result.state);
  }

  // 弃战上浮：转身向上脱离战斗 → 进上浮屏（带 duress·正被咬着 ⇒ resolveAscent 否决干净上浮·SPEC §5）。
  // 不在这里二次确认——上浮屏的单按钮按状态自决（危急/致命才弹确认·避免双重确认 + 文案打架）。
  function handleEmergencyAscent() {
    onStateChange(beginAscent(state, undefined, { duress: true }));
  }

  // 单个行动按钮（主行动区与道具抽屉共用·战斗系统改版 2026-07-10）。
  // ⚠ `fatalWarning` 与 `reason` 是两件事（2026-08-02·A3）：`reason` ＝ 点不了（按钮灰）；
  // `fatalWarning` ＝ **点得了、但点了会死**（按钮照常亮，只把后果说出来）。氧气门删掉之后氧=1 时
  // 每个按钮都是亮的，少了这一句就是偷袭玩家。判据在引擎侧（checkActionAvailability），UI 不另算。
  const actionButton = (action: CombatAction, availability: ActionAvailability) => (
    <button
      className={`btn event-option ${!availability.available ? 'disabled' : ''} ${availability.fatalWarning ? 'action-fatal' : ''}`}
      onClick={() => availability.available && handleAction(action)}
      disabled={!availability.available}
      title={action.description}
    >
      <div className="action-row">
        <span className="action-name">
          <ActionIcon action={action} />
          {action.name}
        </span>
        <span className="action-cost">
          {action.costStamina > 0 && `体力 -${action.costStamina} `}
          {action.costOxygenTurns > 0 && `氧气 -${action.costOxygenTurns}`}
        </span>
      </div>
      <div className="action-desc dim">
        {action.description}
        {!availability.available && availability.reason && (
          <span className="warn"> · {availability.reason}</span>
        )}
        {availability.available && availability.fatalWarning && (
          <span className="warn action-fatal-note"> · {availability.fatalWarning}</span>
        )}
      </div>
    </button>
  );

  // 敌人卡片列表＋日志行（手机合并 tab／桌面独立右栏共用同一份数据，只是外层分组不同——
  // 避免同一段渲染逻辑抄两份）。
  /**
   * 垂帘敌人栏的明牌（SPEC §12.3 的 UI 硬要求·**v1 增删各一**）：
   *  - **倒计时圈**：正在复活的位置还剩几回合。「这是这只 boss 唯一的明牌信息」——缺了它玩家没法规划
   *    收割窗口，§7 的动词不成立。
   *  - **形态可辨**：完整体 / 芽体 / **幼体**（v1 形态链第四档·§5）——三档的打法与威胁完全不同。
   *  - **帘首可辨**：它是唯一永久可杀的目标。
   *  - **v1 新增①「被挡着」**：目标正被 N 只存活护卫体保护（§2.2）——打它有概率被接走。
   *    §12.3 明写「拦截要看得见，否则玩家会读成我的伤害凭空消失了」；日志是事后那一半，这是事前那一半。
   *  - **v1 新增②「停止复活」**：帘首过了 50% ⇒ 闩锁（§3.2）⇒ 二阶段。这是玩家**唯一读得到的阶段分界**，
   *    从那一刻起场上不再有东西站起来。
   *  - **v1 删除「芽区」标签**：芽区群整节删除（§6.1）。
   * 非垂帘战斗（`combat.veil` 缺席）⇒ 恒 null ⇒ 敌人卡 DOM 逐字节不变。
   */
  const veilBadgeFor = (e: EnemyInstance) => {
    if (!combat.veil) return null;
    const revival = veilRevivalFor(combat, e.instanceId);
    // ⚠ **认稳定 id，别用 `role === 'boss'`**（引擎侧 `combat-veil.ts::maybeVeilCollapse` 档头已为同一件事
    // 写过一整段「碰巧成立的代理」的告示，UI 这边 2026-07-26 复核时才补上）：`EnemyRole` 是**内容侧的生态位轴**
    // （`pickEnemy` 拿它当检索过滤器），哪天为了不让帘首被抽进普通遭遇池而改它的 `role`，
    // 下面那两个标签（`· 中枢` 与 `· 不再长了`）会**一起静默消失**——而它们分别是 §12.3 的
    // 「帘首要能与功能体一眼分辨」和 v1 唯一的阶段分界。
    const helm = e.defId === VEIL_UNIT_IDS.helm;
    const def = getEnemyDef(e.defId);
    const form = veilFormOf(combat, e.instanceId);
    return {
      turnsLeft: revival?.turnsLeft,
      form,
      helm,
      shielded: veilGuardsProtecting(combat, e.instanceId),
      phaseTwo: combat.veil.reviveHalted === true,
      // **HP 条的分母必须认形态**（§12.3「每只的 HP 必须读得到·削而不杀要能规划」）：芽体的满血是
      // `def.hp × 0.4`，拿 `def.hp` 当分母会让**刚长出来的**芽体显示 40%、幼体 15% ⇒ 玩家分不出
      // 「这只是新长的」还是「已经被我打掉一半」，而那正是他要规划收割窗口的那个读数。
      hpMax: def && form ? veilFormHpMax(def.hp, form) : undefined,
    };
  };
  const enemyCards = combat.enemies.map((e) => {
    const blockReason = blockReasonOf(e);
    return (
      <EnemyCard
        key={e.instanceId}
        enemy={e}
        veil={veilBadgeFor(e)}
        selected={currentTarget?.instanceId === e.instanceId}
        blockReason={blockReason}
        onSelect={() => {
          if (blockReason) return; // 被挡：不可选（引擎那侧也会拒这一击·此处只是别让玩家先选中再挨拒）
          setSelectedTarget(e.instanceId);
          // 手机：选中即展开详情卡；桌面详情本来就常驻，不需要这步。
          if (isMobile) setExpandedEnemyId(e.instanceId);
        }}
      />
    );
  });
  const logLines = combat.log.map((l, i) => (
    <div key={i} className={`log-line log-${l.actor}`}>
      {l.text}
    </div>
  ));
  const expandedEnemy = isMobile && expandedEnemyId
    ? combat.enemies.find((e) => e.instanceId === expandedEnemyId)
    : undefined;
  const enemyList = (
    <>
      {combat.enemies.length === 0 && <div className="dim">（空）</div>}
      <div className="enemy-grid">{enemyCards}</div>
      {combat.enemies.length > 3 && (
        <div className="dim enemy-scroll-hint">
          {/* 手机横向滑（chip 一排）／桌面（≥1200·PC 端敌人栏改版 2026-07-25）竖排纵向滑——
              两句文案都渲染，CSS 按断点二选一显示，别用一句话应付两种滚动方向。 */}
          <span className="hint-h">← 左右滑动查看全部敌人 →</span>
          <span className="hint-v">↑ 上下滑动查看全部敌人 ↓</span>
        </div>
      )}
    </>
  );

  return (
    <div className="dive combat">
      {/* 左栏（桌面双栏）/ 钉顶（手机）：战斗中状态栏锁定不随滚动（作者：状态挪到事件上方·只滑下面内容）。
          用 .dive-pinned（同事件栏机制）：桌面进 .app-dive 网格左列；手机 sticky 钉顶。不带 .dive-header＝无抽屉。 */}
      <div className="dive-pinned">
        <StatusBar run={state.run} />
        {/* 战场压力常显标（2026-08-02·D1）：这一条**取代**了原来每回合刷一行的日志——同一句话在垂帘
            31 回合的仗里重复 31 遍，把真正在变的信息（谁挡了这一下、谁死了）整个淹掉。日志现在只在
            进场时说一次，持续状态挂在这里。数值是**实时**的（器官被清掉压力就变小），派生在引擎侧
            （activeEnvironmentalPressure·守 engine↛ui），UI 不自己算。无压力的战斗恒 null ⇒ 旧界面逐字节不变。 */}
        {pressure && (
          <div className="combat-pressure" title={pressure.flavors.join('') || undefined}>
            <span className="combat-pressure-tag">场地</span>
            <span className="combat-pressure-cost">{pressure.label}</span>
            <span className="dim"> / 回合</span>
          </div>
        )}
      </div>

      {/* 桌面（≥1200px）敌人是 .dive 网格里真正独立的第三栏（PC 端敌人栏改版 2026-07-25）——
          跟 .dive-pinned／.combat-main 是平级 sibling，不是塞进 .combat-main 内部再切一刀。
          手机（isMobile）不渲染这份：敌人栏改成 .combat-main 里跟事件日志合并的 tab（见下方
          .combat-social），避免同一块内容在 DOM 里出现两次。 */}
      {!isMobile && (
        <div className="combat-enemies">
          <h3>敌人</h3>
          {enemyList}
        </div>
      )}

      <div className="combat-main">
      {isMobile ? (
        <div className="combat-enemies combat-social">
          <div className="combat-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={mobileTab === 'enemies'}
              className={`combat-tab ${mobileTab === 'enemies' ? 'active' : ''}`}
              onClick={() => setMobileTab('enemies')}
            >
              敌人
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mobileTab === 'log'}
              className={`combat-tab ${mobileTab === 'log' ? 'active' : ''}`}
              onClick={() => setMobileTab('log')}
            >
              事件
            </button>
          </div>
          {mobileTab === 'enemies' ? (
            // 展开详情卡时整块盖掉敌人栅格（省空间·作者要求 2026-07-25）——关掉详情卡
            // 才重新露出栅格，不是栅格+详情卡一起堆叠。
            expandedEnemy ? (
              <EnemyDetailCard
                enemy={expandedEnemy}
                veil={veilBadgeFor(expandedEnemy)}
                onClose={() => setExpandedEnemyId(null)}
              />
            ) : (
              enemyList
            )
          ) : (
            <div className="combat-log" ref={logRef}>
              {logLines}
            </div>
          )}
        </div>
      ) : (
        <div className="combat-log" ref={logRef}>
          {logLines}
        </div>
      )}

      <div className="combat-actions">
        <h3>你的行动</h3>
        <ul className="event-options">
          {mainActions.map(({ action, availability }) => (
            <li key={action.id}>{actionButton(action, availability)}</li>
          ))}
          {/* 道具抽屉（可展开可关·战斗系统改版 2026-07-10）：消耗品折进「使用道具」，不再一排铺开挤满行动区。 */}
          {itemActions.length > 0 && (
            <li className={`combat-item-drawer ${itemDrawerOpen ? 'open' : ''}`}>
              <button
                className="btn event-option combat-item-toggle"
                onClick={() => setItemDrawerOpen((o) => !o)}
                aria-expanded={itemDrawerOpen}
                title="展开 / 收起可用道具"
              >
                <div className="action-row">
                  <span className="action-name">使用道具</span>
                  <span className="action-cost">{itemActions.length} 件 · {itemDrawerOpen ? '收起 ▲' : '展开 ▼'}</span>
                </div>
              </button>
              {itemDrawerOpen && (
                <ul className="event-options combat-item-list">
                  {itemActions.map(({ action, availability }) => (
                    <li key={action.id}>{actionButton(action, availability)}</li>
                  ))}
                </ul>
              )}
            </li>
          )}
          {!ascentBlocked && (
            <li>
              <button className="btn event-option danger" onClick={handleEmergencyAscent}>
                ↑ 上浮（弃战脱离）
              </button>
            </li>
          )}
        </ul>
      </div>
      </div>
    </div>
  );
}

/**
 * 垂帘敌人栏徽标（SPEC §12.3·由 `CombatView` 的 `veilBadgeFor` 从引擎只读助手算出）。
 * `null` ＝非垂帘战斗 ⇒ 下面全部分支短路 ⇒ 敌人卡 DOM 与既有逐字节不变。
 */
type VeilBadge = {
  turnsLeft?: number;
  form: VeilForm | null;
  helm: boolean;
  /** 有几只存活护卫体在保护这一只（>0 ⇒ 打它有概率被接走·SPEC §2.2） */
  shielded: number;
  /** 帘首已过 50% ⇒ 复活永久停止（§3.2 闩锁·全场同一个值） */
  phaseTwo: boolean;
  /** **这一档形态自己的满血**（HP 条分母·`undefined` ＝ 用 `def.hp`）。 */
  hpMax?: number;
} | null;

/** 倒计时圈（§12.3「这是这只 boss 唯一的明牌信息」）+ 中枢/形态/被挡/阶段标签。非垂帘 ⇒ 什么都不渲染。 */
function VeilMarks({ veil }: { veil: VeilBadge }) {
  if (!veil) return null;
  return (
    <>
      {veil.helm && <span className="veil-tag veil-tag-helm"> · 中枢</span>}
      {/* 阶段二只挂在帘首那张卡上：它是全场的状态，挂满每张卡只会变成噪声。 */}
      {veil.helm && veil.phaseTwo && <span className="veil-tag veil-tag-phase2"> · 不再长了</span>}
      {veil.form === 'bud' && <span className="veil-tag veil-tag-bud"> · 芽体</span>}
      {veil.form === 'juvenile' && <span className="veil-tag veil-tag-juvenile"> · 幼体</span>}
      {veil.shielded > 0 && (
        <span className="veil-tag veil-tag-shield" title="护卫体会以一定概率替它接下你的攻击（SPEC §2.2）">
          {' '}
          · 被挡{veil.shielded > 1 ? `×${veil.shielded}` : ''}
        </span>
      )}
    </>
  );
}

function EnemyCard({
  enemy,
  veil,
  selected,
  blockReason,
  onSelect,
}: {
  enemy: EnemyInstance;
  veil?: VeilBadge;
  selected: boolean;
  /** 被目标门挡住时的理由（引擎 `targetBlockReason` 出·**这句直接显示给玩家**·可选＝没被挡）。 */
  blockReason?: string;
  onSelect: () => void;
}) {
  const def = getEnemyDef(enemy.defId);
  if (!def) return null;
  // 分母优先取**这只此刻这一档的满血**（垂帘退化形态：芽体 ×0.4 / 幼体 ×0.15·`veil.hpMax`），
  // 缺省回落 `def.hp`（一切非垂帘敌人逐字节不变）。理由见 `veilBadgeFor` 里那段 ⚠。
  const hpPct = Math.max(0, (enemy.hp / (veil?.hpMax ?? def.hp)) * 100);
  const dead = enemy.hp <= 0;
  // 次数血条（hitsToKill·菌势 boss SPEC §3）：以「打几下」记血的敌人——血条画成**等大分格**，
  // 读数即剩余命中次数（守 ui-tidy-preference：等大方格 / 对齐优先·不加插画）。不带该字段的敌人
  // 走下面原来那条连续条，DOM/CSS 逐字节不变。cells 即格数（＝def.hitsToKill·不变量 ===def.hp）。
  const cells = def.hitsToKill && def.hitsToKill > 0 ? def.hitsToKill : 0;
  const cellsLeft = Math.min(cells, Math.max(0, enemy.hp));
  // 活着但被目标门挡住 → 淡化 + 禁用 + 把引擎给的那句理由挂上（title 悬停 / 卡片内一行提示）。
  // 淡化而不划掉：与「已死」区分开（.dead 有删除线·见 styles.css）。
  const blocked = !dead && blockReason !== undefined;
  return (
    <button
      className={`enemy-card ${selected ? 'selected' : ''} ${dead ? 'dead' : ''} ${blocked ? 'blocked' : ''}`}
      onClick={onSelect}
      disabled={dead || blocked}
      title={blocked ? blockReason : undefined}
    >
      {/* 手机（≤480px·styles.css 同断点）：名字/姿态隐藏、血条改画成头像四周的圆环——
          --hp-pct 只是喂给圆环 conic-gradient 的变量，宽屏下这条变量没人读、零视觉影响。 */}
      <div
        className={`enemy-portrait-ring ${cells ? 'hp-ring-grid' : ''} ${veil?.turnsLeft != null ? 'veil-reviving' : ''}`}
        style={{ '--hp-pct': `${hpPct}%`, ...(cells ? { '--hp-cells': cells } : {}) } as CSSProperties}
      >
        <EnemyPortrait def={def} size={40} />
        {/* 倒计时圈（SPEC §12.3）：这个位置几回合后会长回来。**唯一的明牌信息**——没有它，
            §7 的「削而不杀、一个窗口内一次收割」玩家规划不出来。 */}
        {veil?.turnsLeft != null && (
          <span className="veil-revive-badge" aria-label={`${veil.turnsLeft} 回合后长回来`}>
            {veil.turnsLeft}
          </span>
        )}
      </div>
      <div className="enemy-card-body">
        <div className="enemy-name">
          <span>
            {def.name}
            <VeilMarks veil={veil ?? null} />
            {(enemy.affixes ?? []).length > 0 && (
              <span className="enemy-affix-tags">
                {(enemy.affixes ?? []).map((affixId) => {
                  const meta = getAffixMeta(affixId);
                  if (!meta) return null;
                  return (
                    <span key={affixId} className="enemy-affix-tag" style={{ color: meta.color }}>
                      {meta.name}
                    </span>
                  );
                })}
              </span>
            )}
          </span>
          <span className={`stance stance-${enemy.stance}`}>
            {stanceLabel(enemy.stance)}
          </span>
        </div>
        {/* 被挡提示：整句用引擎给的理由（单一真相·别在这儿改写措辞）。 */}
        {blocked && <div className="enemy-blocked-hint">{blockReason}</div>}
        <div className="enemy-hp">
          {cells ? (
            <div className="hp-bar hp-grid" aria-label={`剩余 ${cellsLeft} / ${cells} 格`}>
              {Array.from({ length: cells }, (_, i) => (
                <span key={i} className={`hp-cell ${i < cellsLeft ? 'on' : ''}`} />
              ))}
            </div>
          ) : (
            <div className="hp-bar">
              <div className="hp-fill" style={{ width: `${hpPct}%` }} />
            </div>
          )}
          <span className="hp-text">
            {cells ? `${cellsLeft} / ${cells} 格` : `${enemy.hp} / ${def.hp}`}
          </span>
        </div>
      </div>
    </button>
  );
}

// 敌人详情卡（手机·战斗界面重设计 2026-07-25）：点开敌人栏里的某个敌人后展开，内容与桌面
// EnemyCard 常驻显示的一样（词条/姿态/血条），带独立关闭按钮。故意不复用 EnemyCard 本体——
// 那是个 <button>，关闭按钮不能再嵌一个 <button> 进去（无效 HTML）；这里整块只读展示 + 一个
// 平级关闭按钮，逻辑上更干净，也不用动已经在跑的 EnemyCard。
function EnemyDetailCard({ enemy, veil, onClose }: { enemy: EnemyInstance; veil?: VeilBadge; onClose: () => void }) {
  const def = getEnemyDef(enemy.defId);
  if (!def) return null;
  const dead = enemy.hp <= 0;
  const hpPct = Math.max(0, (enemy.hp / def.hp) * 100);
  const cells = def.hitsToKill && def.hitsToKill > 0 ? def.hitsToKill : 0;
  const cellsLeft = Math.min(cells, Math.max(0, enemy.hp));
  return (
    <div className={`enemy-detail-card ${dead ? 'dead' : ''}`}>
      <button
        type="button"
        className="enemy-detail-close"
        onClick={onClose}
        aria-label="收起敌人详情"
        title="收起"
      >
        ×
      </button>
      <div
        className={`enemy-portrait-ring ${cells ? 'hp-ring-grid' : ''} ${veil?.turnsLeft != null ? 'veil-reviving' : ''}`}
        style={{ '--hp-pct': `${hpPct}%`, ...(cells ? { '--hp-cells': cells } : {}) } as CSSProperties}
      >
        <EnemyPortrait def={def} size={40} />
        {veil?.turnsLeft != null && (
          <span className="veil-revive-badge" aria-label={`${veil.turnsLeft} 回合后长回来`}>
            {veil.turnsLeft}
          </span>
        )}
      </div>
      <div className="enemy-card-body">
        <div className="enemy-name">
          <span>
            {def.name}
            <VeilMarks veil={veil ?? null} />
            {(enemy.affixes ?? []).length > 0 && (
              <span className="enemy-affix-tags">
                {(enemy.affixes ?? []).map((affixId) => {
                  const meta = getAffixMeta(affixId);
                  if (!meta) return null;
                  return (
                    <span key={affixId} className="enemy-affix-tag" style={{ color: meta.color }}>
                      {meta.name}
                    </span>
                  );
                })}
              </span>
            )}
          </span>
          <span className={`stance stance-${enemy.stance}`}>{stanceLabel(enemy.stance)}</span>
        </div>
        <div className="enemy-hp">
          {cells ? (
            <div className="hp-bar hp-grid" aria-label={`剩余 ${cellsLeft} / ${cells} 格`}>
              {Array.from({ length: cells }, (_, i) => (
                <span key={i} className={`hp-cell ${i < cellsLeft ? 'on' : ''}`} />
              ))}
            </div>
          ) : (
            <div className="hp-bar">
              <div className="hp-fill" style={{ width: `${hpPct}%` }} />
            </div>
          )}
          <span className="hp-text">
            {cells ? `${cellsLeft} / ${cells} 格` : `${enemy.hp} / ${def.hp}`}
          </span>
        </div>
      </div>
    </div>
  );
}

function stanceLabel(stance: string): string {
  switch (stance) {
    case 'unaware': return '未察觉';
    case 'alerted': return '警戒';
    case 'attacking': return '攻击中';
    case 'enraged': return '狂暴';
    case 'fleeing': return '逃跑';
    default: return stance;
  }
}
