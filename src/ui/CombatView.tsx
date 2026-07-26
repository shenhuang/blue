import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { GameState, EnemyInstance, CombatAction } from '@/types';
import { applyPlayerAction, listAvailableActions, getEnemyDef, type ActionAvailability } from '@/engine/combat';
import { frontmostLivingSegment } from '@/engine/chain-eel';
import { getAffixMeta } from '@/engine/affixes';
// 垂帘 boss 的敌人栏读点（SPEC §12.3）：倒计时圈是**这只 boss 唯一的明牌信息**——缺了它玩家
// 没法规划「一个窗口内一次收割」的收割窗口，§7 那个核心动词直接不成立。判据全走引擎侧的只读
// 小助手（守 engine↛ui·quirk #95：UI 不自己解读 combat.veil 的内部形状）。
import { veilRevivalFor, isVeilBud } from '@/engine/combat-veil';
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

  // 链鳗（分节实体）按序门：attackInOrder 遭遇里玩家只能打**最前存活节**，后节被前节挡着（不可选）。
  // 缺省（非按序遭遇）→ attackInOrder=false ⇒ 目标可自由选、逐字节不变（守既有战斗 UI）。
  const attackInOrder = combat.attackInOrder === true;
  const frontSeg = frontmostLivingSegment(combat.enemies);

  // 目标锁定：按序遭遇强制锁最前存活节（与引擎 applyAttack 同口径）；否则保留「选中的活敌·缺省首个活敌」。
  const currentTarget = attackInOrder
    ? frontSeg
    : aliveEnemies.find((e) => e.instanceId === selectedTarget) ?? aliveEnemies[0];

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
  const actionButton = (action: CombatAction, availability: ActionAvailability) => (
    <button
      className={`btn event-option ${!availability.available ? 'disabled' : ''}`}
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
      </div>
    </button>
  );

  // 敌人卡片列表＋日志行（手机合并 tab／桌面独立右栏共用同一份数据，只是外层分组不同——
  // 避免同一段渲染逻辑抄两份）。
  /**
   * 垂帘敌人栏的三条明牌（SPEC §12.3 的三条 UI 硬要求）：**倒计时圈**（正在复活的位置还剩几回合）、
   * **芽体可辨**（第 2 次复活长出来的半透明货色·打法完全不同）、**帘首/芽区与功能体可辨**
   * （它们是不同的目标类别——芽区决定「哪一类不再回来」，帘首决定终局）。
   * 非垂帘战斗（`combat.veil` 缺席）⇒ 恒 null ⇒ 敌人卡 DOM 逐字节不变。
   */
  const veilBadgeFor = (e: EnemyInstance) => {
    if (!combat.veil) return null;
    const revival = veilRevivalFor(combat, e.instanceId);
    const role: 'helm' | 'budZone' | null =
      getEnemyDef(e.defId)?.role === 'boss' ? 'helm' : combat.veil.budZones?.[e.instanceId] ? 'budZone' : null;
    return { turnsLeft: revival?.turnsLeft, bud: isVeilBud(combat, e.instanceId), role };
  };
  const enemyCards = combat.enemies.map((e) => {
    // 链鳗：活着但不是最前存活节 → 被挡住（不可选·给提示）；非按序遭遇恒可达。
    const reachable = !attackInOrder || e.instanceId === frontSeg?.instanceId;
    return (
      <EnemyCard
        key={e.instanceId}
        enemy={e}
        veil={veilBadgeFor(e)}
        selected={currentTarget?.instanceId === e.instanceId}
        reachable={reachable}
        onSelect={() => {
          if (!reachable) return;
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
type VeilBadge = { turnsLeft?: number; bud: boolean; role: 'helm' | 'budZone' | null } | null;

/** 倒计时圈（§12.3「这是这只 boss 唯一的明牌信息」）+ 类别/芽体标签。非垂帘 ⇒ 什么都不渲染。 */
function VeilMarks({ veil }: { veil: VeilBadge }) {
  if (!veil) return null;
  return (
    <>
      {veil.role === 'helm' && <span className="veil-tag veil-tag-helm"> · 中枢</span>}
      {veil.role === 'budZone' && <span className="veil-tag veil-tag-bud-zone"> · 芽区</span>}
      {veil.bud && <span className="veil-tag veil-tag-bud"> · 芽体</span>}
    </>
  );
}

function EnemyCard({
  enemy,
  veil,
  selected,
  reachable,
  onSelect,
}: {
  enemy: EnemyInstance;
  veil?: VeilBadge;
  selected: boolean;
  reachable: boolean;
  onSelect: () => void;
}) {
  const def = getEnemyDef(enemy.defId);
  if (!def) return null;
  const hpPct = Math.max(0, (enemy.hp / def.hp) * 100);
  const dead = enemy.hp <= 0;
  // 次数血条（hitsToKill·菌势 boss SPEC §3）：以「打几下」记血的敌人——血条画成**等大分格**，
  // 读数即剩余命中次数（守 ui-tidy-preference：等大方格 / 对齐优先·不加插画）。不带该字段的敌人
  // 走下面原来那条连续条，DOM/CSS 逐字节不变。cells 即格数（＝def.hitsToKill·不变量 ===def.hp）。
  const cells = def.hitsToKill && def.hitsToKill > 0 ? def.hitsToKill : 0;
  const cellsLeft = Math.min(cells, Math.max(0, enemy.hp));
  // 链鳗：活着但被前节挡住——不可选·禁用按钮·给提示（与引擎 checkActionAvailability 的 reason 同口径）。
  const blocked = !dead && !reachable;
  return (
    <button
      className={`enemy-card ${selected ? 'selected' : ''} ${dead ? 'dead' : ''} ${blocked ? 'blocked' : ''}`}
      onClick={onSelect}
      disabled={dead || blocked}
      title={blocked ? '够不到——它身前还有节段挡着，先清掉最前面的。' : undefined}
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
            {blocked && <span className="enemy-blocked-hint"> · 被前节挡住</span>}
          </span>
          <span className={`stance stance-${enemy.stance}`}>
            {stanceLabel(enemy.stance)}
          </span>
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
