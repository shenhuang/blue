import type { RunState } from '@/types';
import { ascentBudget } from '@/engine/ascent';

interface Props {
  run: RunState;
}

export function StatusBar({ run }: Props) {
  const { stats, currentDepth, oxygenMax } = run;
  // 负伤系统整套下线（战斗系统改版 2026-07-10）：体力上限恒 run.staminaMax（无负伤折算）。
  const staminaMax = run.staminaMax;
  // 「氧气剩余 / 安全上浮需 / 已过界」三个数＝引擎 selector ascentBudget（氧耗因子与 tickTurns 真扣氧同源、
  // 上浮回合与上浮屏 planAscent 同源、减压停留同读 N2 阈值）——本组件只渲染，别在这儿复刻任何公式（2026-09-02 收口）。
  const { remainingOxygenTurns, ascentTurns, overstayed } = ascentBudget(run);

  return (
    <div className="status-bar">
      <div className="status-row">
        <span className="depth">深度 {currentDepth}m</span>
      </div>
      <div className="status-stats">
        {/* 生命值（战斗系统改版 2026-07-10）：伤害落点·归零死·潜内持久。放首位＝生存主轴。 */}
        <StatPill label="生命" value={stats.hp} max={run.hpMax} tint="red" />
        <StatPill label="体力" value={stats.stamina} max={staminaMax} tint="green" />
        <StatPill label="氧气" value={stats.oxygen} max={oxygenMax} tint="cyan" suffix=" 回合" />
        <StatPill label="氮气" value={stats.nitrogen} max={100} tint="yellow" invert />
        <StatPill label="电量" value={run.power} max={run.powerMax} tint="amber" />
      </div>
      <div className={`status-warn ${overstayed ? 'danger' : ''}`}>
        氧气剩余 {remainingOxygenTurns} 回合 ・ 安全上浮需 {ascentTurns} 回合
        {overstayed && '  ⚠ 已过界'}
      </div>
    </div>
  );
}

interface PillProps {
  label: string;
  value: number;
  max: number;
  tint: 'green' | 'cyan' | 'yellow' | 'amber' | 'red';
  suffix?: string;
  invert?: boolean;
}

function StatPill({ label, value, max, tint, suffix, invert }: PillProps) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return (
    <div className={`stat-pill tint-${tint}`}>
      <div className="stat-label">{label}</div>
      <div className="stat-bar">
        <div
          className={`stat-fill ${invert ? 'invert' : ''}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <div className="stat-value">
        {Math.round(value)}
        {suffix ?? ` / ${max}`}
      </div>
    </div>
  );
}
