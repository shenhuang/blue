// 灯塔建造面板 —— 海图上点任意灯塔中心 / 前哨标记的**唯一**落点（作者 2026-07-25：「点了以后进入建造界面」）。
//
// 一个面板管两件事（原先分裂成 OutpostPopup「阶段建造」+ 本面板「设施升级」两处·已合并·旧 popup 层已删）：
//   ① **未点亮的前哨** → 分阶段建造（advanceOutpost·材料＋金币门·解锁门已拆见 lighthouses.ts）；
//   ② **已点亮的灯塔** → 设施轨（船坞 / 充电 / 制氧 + 深度上限派生的「低频声呐」轨），
//      走 canBuildAt / buildAtLighthouse 双资源门控；homeOnly / outpostOnly / onlyLighthouse 三级分流。
// 面板头显示该灯塔当前的**潜点深度上限**（新机制的 legibility：玩家得看见「我现在能去多深」）。

import type {
  GameState,
  Lighthouse,
  LighthouseTrack,
  LighthouseUpgradeDef,
  LighthouseEffect,
  OutpostDef,
} from '@/types';
import {
  canBuildAt,
  buildAtLighthouse,
  devBuildAtLighthouse,
  getLighthouseTracks,
  getBuiltLevelInTrack,
  getOutposts,
  outpostStage,
  nextOutpostStage,
  canAdvanceOutpost,
  advanceOutpost,
  devAdvanceOutpost,
  devUnlockChapterRegion,
  isChapterOutpost,
  OUTPOST_MAX_STAGE,
} from '@/engine/lighthouses';
import { depthCapFor, depthCapsFor, depthTrackId } from '@/engine/depthTiers';
import { getOutpostForLighthouse } from '@/engine/outposts';
import { HOME_LIGHTHOUSE_ID } from '@/engine/state';
import { PanelShell } from './PanelShell';
import { UpgradeCostView } from './UpgradeCost';
import { UpgradeEffectDelta, emptyEffectSet, mergeEffectSets, type EffectSet, type StatLine } from './UpgradeEffectDelta';
import { DEV_TOOLS } from './devMode';

// LighthouseEffect → EffectSet（全数值·作者 2026-06-20·#5·喂统一 UpgradeEffectDelta）。
function lighthouseEffectSet(effects: LighthouseEffect[]): EffectSet {
  const stats: StatLine[] = [];
  for (const e of effects) {
    switch (e.kind) {
      case 'rechargeBonus':
        stats.push({ label: e.kind, value: e.value, render: (v) => `出潜电量 +${v}` });
        break;
      case 'oxygenSupply':
        stats.push({ label: e.kind, value: e.value, render: (v) => `出潜氧气 +${v}` });
        break;
    }
  }
  return { stats, unlocks: [] };
}

interface Props {
  state: GameState;
  onStateChange: (s: GameState) => void;
  onClose: () => void;
  /**
   * 只显示这一座灯塔（点海图节点 → 聚焦；缺省＝全部已点亮灯塔·向后兼容）。
   * 可以是**还没点亮的前哨的 result.id**——此时渲染「分阶段建造」段（2026-07-25 合并 OutpostPopup）。
   */
  focusLighthouseId?: string;
}

export function LighthouseBuildPanel({ state, onStateChange, onClose, focusLighthouseId }: Props) {
  const tracks = getLighthouseTracks();
  // 聚焦的是一座**未点亮前哨**（result.id 还没进 profile.lighthouses）→ 走阶段建造段。
  const pendingOutpost: OutpostDef | undefined =
    focusLighthouseId && !state.profile.lighthouses.some((l) => l.id === focusLighthouseId)
      ? getOutposts().find((o) => o.result.id === focusLighthouseId)
      : undefined;

  function handleBuild(lighthouseId: string, upgradeId: string) {
    onStateChange(buildAtLighthouse(state, lighthouseId, upgradeId));
  }

  // Dev 测试建造（#118·与港口修缮「测试解锁/一键升满」同款 quirk #110 口径）：
  // 0 成本直建；一键建满只扫**该灯塔可见轨**（trackVisible 过滤后）——别给家灯塔
  // 建出 outpostOnly 的能源设施（可见性即合法性·引擎侧已建/未知 no-op 兜底）。
  function handleDevBuild(lighthouseId: string, upgradeId: string) {
    onStateChange(devBuildAtLighthouse(state, lighthouseId, upgradeId));
  }
  function handleDevBuildAll(lighthouseId: string, visibleTracks: LighthouseTrack[]) {
    let s = state;
    for (const t of visibleTracks) for (const u of t.upgrades) s = devBuildAtLighthouse(s, lighthouseId, u.id);
    if (s !== state) onStateChange(s);
  }

  // 内容型界面统一壳（quirk #112）：金币头固定、设施轨在中间滚、返回钉底通栏（从右上挪下来，
  // 与各页跳转操作对齐）。整页替换 SeaChartView 渲染（无页眉在上）→ 用默认预算、不加修饰类。
  return (
    <PanelShell
      className="lighthouse-build"
      title="设施升级"
      sub={<>银行 {state.profile.bankedGold} 金币 · 低频声呐升级</>}
      onClose={onClose}
    >
      {pendingOutpost && (
        <OutpostStageSection outpost={pendingOutpost} state={state} onStateChange={onStateChange} />
      )}
      {state.profile.lighthouses
        .filter((lh) => !focusLighthouseId || lh.id === focusLighthouseId)
        .map((lh) => {
        // 深水区 Phase 2b：补给设施（充电/制氧）只在 OutpostDef 支撑的深水前哨可建。
        const outpost = getOutpostForLighthouse(lh.id);
        const trackVisible = (t: LighthouseTrack): boolean => {
          if (t.onlyLighthouse) return lh.id === t.onlyLighthouse;
          if (t.homeOnly) return lh.id === HOME_LIGHTHOUSE_ID;
          if (t.outpostOnly) return !!outpost;
          return true;
        };
        const visibleTracks = tracks.filter(trackVisible);
        const depthCap = depthCapFor(state.profile, lh.id);
        return (
        <div key={lh.id} className="lighthouse-section">
          <div className="lighthouse-section-head">
            <span className="lighthouse-section-name">{lh.name}</span>
            <span className="dim lighthouse-section-meta">
              Lv.{lh.level}
              {/* 潜点深度上限（2026-07-25 新机制的 legibility）：让玩家在建造界面直接看见「这盏灯现在能引到多深」。 */}
              {depthCap !== undefined && ` · 可去 ${depthCap}m`}
            </span>
          </div>
          {/* dev「一键建满」单独一行（不挤进名称行·否则四字哨站名换行·作者 2026-06-14 #2）。 */}
          {DEV_TOOLS && (
            <button
              className="btn small upgrade-dev-unlock"
              onClick={() => handleDevBuildAll(lh.id, visibleTracks)}
            >
              测试：一键建满（0 成本）
            </button>
          )}
          {visibleTracks.map((track) => (
            <LighthouseTrackCard
              key={track.id}
              track={track}
              lighthouse={lh}
              state={state}
              onBuild={handleBuild}
              onDevBuild={handleDevBuild}
            />
          ))}
        </div>
        );
      })}
    </PanelShell>
  );
}

/**
 * 未点亮前哨的**分阶段建造**段（2026-07-25 从 OutpostPopup 合并进来·旧 popup 层已删）。
 * 门只剩材料＋金币（解锁门已拆·见 engine/lighthouses.ts::isChapterOutpost 档头）。
 * 建满 → advanceOutpost 内部 promote 成灯塔 ⇒ 本段消失、上面的设施轨段接管（同一个面板内无缝换手）。
 */
function OutpostStageSection({
  outpost,
  state,
  onStateChange,
}: {
  outpost: OutpostDef;
  state: GameState;
  onStateChange: (s: GameState) => void;
}) {
  const stage = outpostStage(state.profile, outpost.id);
  const next = nextOutpostStage(state.profile, outpost.id);
  const canBuild = canAdvanceOutpost(state.profile, outpost.id);
  // 建成后这盏灯能引到多深（未点亮时 depthCapFor 取出厂档 caps[0]）——先把「建它能换到什么」摊开。
  const caps = depthCapsFor(outpost.result.id);

  return (
    <div className="lighthouse-section">
      <div className="lighthouse-section-head">
        <span className="lighthouse-section-name">{outpost.name}</span>
        <span className="dim lighthouse-section-meta">
          {stage === 0 ? '未动工' : `修建中 ${stage}/${OUTPOST_MAX_STAGE}`}
          {caps && caps.length > 0 && ` · 点亮后可去 ${caps[0]}m`}
        </span>
      </div>
      {next && (
        <div className="upgrade-line">
          <div className="upgrade-line-head">
            <span className="upgrade-line-name">{next.label}</span>
            <span className="upgrade-line-progress">
              {stage} / {OUTPOST_MAX_STAGE}
            </span>
          </div>
          <UpgradeCostView
            cost={next.cost}
            inventory={state.profile.inventory}
            bankedGold={state.profile.bankedGold}
            actionLabel="建造"
            onConfirm={() => onStateChange(advanceOutpost(state, outpost.id))}
            disabled={!canBuild}
          />
        </div>
      )}
      <p className="dim upgrade-line-desc">灯亮起来之后，才能往上装设施。</p>
      {/* dev 家族（#110·从旧 OutpostPopup 迁来）：免料推进 / 一键解锁本区。 */}
      {DEV_TOOLS && (
        <div className="chart-outpost-actions">
          <button
            className="btn small upgrade-dev-unlock"
            onClick={() => onStateChange(devAdvanceOutpost(state, outpost.id))}
          >
            测试推进（dev）
          </button>
          {isChapterOutpost(outpost) && (
            <button
              className="btn small upgrade-dev-unlock"
              onClick={() => onStateChange(devUnlockChapterRegion(state, outpost.id))}
            >
              解锁本区（dev）
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function LighthouseTrackCard({
  track,
  lighthouse,
  state,
  onBuild,
  onDevBuild,
}: {
  track: LighthouseTrack;
  lighthouse: Lighthouse;
  state: GameState;
  onBuild: (lighthouseId: string, upgradeId: string) => void;
  onDevBuild: (lighthouseId: string, upgradeId: string) => void;
}) {
  const haveLevel = getBuiltLevelInTrack(lighthouse, track);
  // 深度上限轨（派生轨·effects 恒空 ⇒ 走 LighthouseEffect 那条路什么都显示不出来）：
  // 直接从 caps 造前后对比（Lv.0 50m → Lv.1 100m）——这条轨的「效果」就是那个数字，别为它加一种 LighthouseEffect
  // kind（会变成第二个深度真相源·单一源是 data/depth_tiers.json）。
  const depthCaps = track.id === depthTrackId(lighthouse.id) ? depthCapsFor(lighthouse.id) : undefined;
  const depthSet = (cap: number | undefined): EffectSet =>
    cap === undefined
      ? emptyEffectSet()
      : { stats: [{ label: 'depthCap', value: cap, render: (v) => `可去深度 ${v}m` }], unlocks: [] };
  // 每级 before＝低级累计·after＝含本级累计（前缀和）→ 喂统一 UpgradeEffectDelta（数值前后对比·作者 2026-06-20·#5/#6）。
  const rowSets: { before: EffectSet; after: EffectSet }[] = [];
  let cum = emptyEffectSet();
  track.upgrades.forEach((u, i) => {
    if (depthCaps) {
      rowSets.push({ before: depthSet(depthCaps[i]), after: depthSet(depthCaps[i + 1]) });
      return;
    }
    const thisSet = lighthouseEffectSet(u.effects);
    const before = cum;
    const after = mergeEffectSets(cum, thisSet);
    rowSets.push({ before, after });
    cum = after;
  });

  return (
    <div className="upgrade-line">
      <div className="upgrade-line-head">
        <span className="upgrade-line-name">{track.name}</span>
        <span className="upgrade-line-progress">
          Lv.{haveLevel} / {track.upgrades.length}
        </span>
      </div>
      <div className="upgrade-line-desc">{track.description}</div>
      <div className="upgrade-line-rows">
        {track.upgrades.map((u, i) => (
          <LighthouseUpgradeRow
            key={u.id}
            def={u}
            level={i + 1}
            before={rowSets[i].before}
            after={rowSets[i].after}
            lighthouse={lighthouse}
            state={state}
            onBuild={onBuild}
            onDevBuild={onDevBuild}
          />
        ))}
      </div>
    </div>
  );
}

function LighthouseUpgradeRow({
  def,
  level,
  before,
  after,
  lighthouse,
  state,
  onBuild,
  onDevBuild,
}: {
  def: LighthouseUpgradeDef;
  level: number;
  before: EffectSet;
  after: EffectSet;
  lighthouse: Lighthouse;
  state: GameState;
  onBuild: (lighthouseId: string, upgradeId: string) => void;
  onDevBuild: (lighthouseId: string, upgradeId: string) => void;
}) {
  const built = lighthouse.builtUpgrades.has(def.id);
  const avail = canBuildAt(state.profile, lighthouse, def.id);
  // 账单之外的门（前置/灯塔等级）→ 传 UpgradeCostView 的 disabled + 文案；材料/金币不足由它自算（统一账单 UI·作者 2026-06-20）。
  const reason = avail.ok ? undefined : avail.reason;
  const extraBlocked = !built && (reason === 'needsPrev' || reason === 'needsLighthouseLevel');
  const extraLabel =
    reason === 'needsPrev' ? '需要前一级' : reason === 'needsLighthouseLevel' ? '灯塔等级不足' : undefined;

  return (
    <div className={`upgrade-row ${built ? 'owned' : ''}`}>
      <div className="upgrade-row-main">
        <div className="upgrade-row-name">{def.name}</div>
        <div className="upgrade-row-desc">{def.description}</div>
        <UpgradeEffectDelta
          before={before}
          after={after}
          beforeLabel={`Lv.${level - 1}`}
          afterLabel={`Lv.${level}`}
          build={level === 1}
        />
        {!built && (
          <UpgradeCostView
            cost={def.cost}
            inventory={state.profile.inventory}
            bankedGold={state.profile.bankedGold}
            actionLabel="建造"
            onConfirm={() => onBuild(lighthouse.id, def.id)}
            disabled={extraBlocked}
            disabledLabel={extraLabel}
          />
        )}
        {/* Dev 测试建造（?dev 门后·与港口修缮「测试解锁」同款 #110 口径）：跳过材料/金币/
            前置/灯塔等级，真建造路径零触碰；普通访客 DEV_TOOLS=false 不渲染。 */}
        {DEV_TOOLS && !built && (
          <button
            className="btn small upgrade-dev-unlock"
            onClick={() => onDevBuild(lighthouse.id, def.id)}
          >
            测试建造（0 成本）
          </button>
        )}
      </div>
      <div className="upgrade-row-side">
        {built && <span className="upgrade-status owned">已建</span>}
      </div>
    </div>
  );
}
