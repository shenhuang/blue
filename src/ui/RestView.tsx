import type { GameState } from '@/types';
import { enterNodeSelection, restAtNode, breatheAtAirPocket, airPocketUsed, campAtNode, beginAscentFromDive } from '@/engine/dive';
import { isAscentBlocked } from '@/engine/ascent';
import { DiveHeader } from './DiveHeader';

interface Props {
  state: GameState;
  onStateChange: (s: GameState) => void;
}

export function RestView({ state, onStateChange }: Props) {
  if (!state.run || !state.run.map || !state.run.currentNodeId) return null;
  const node = state.run.map.nodes[state.run.currentNodeId];

  function handleRest() {
    onStateChange(restAtNode(state, 3));
  }

  function handleContinue() {
    onStateChange(enterNodeSelection(state));
  }

  function handleAscendHere() {
    // 经猎手拦截入口（06-11）：贴邻的猎手会在你转身向上时先手扑上；不贴邻照常上浮。
    onStateChange(beginAscentFromDive(state));
  }

  function handleBreathe() {
    onStateChange(breatheAtAirPocket(state));
  }

  function handleCamp(mode: 'short' | 'long') {
    onStateChange(campAtNode(state, mode));
  }

  const kind = node.kind;
  const isAscentPoint = kind === 'ascent_point';
  const title =
    kind === 'air_pocket'
      ? '气穴'
      : kind === 'camp'
        ? '扎营点'
        : isAscentPoint
          ? '上浮口'
          : '安静的水域';
  // 判据走引擎谓词（别在 UI 里拼 `air_used:` 那个 flag 串·守 engine↛ui quirk #95）。
  const airUsed = kind === 'air_pocket' && airPocketUsed(state, node.id);

  return (
    <div className="dive">
      <DiveHeader state={state} onStateChange={onStateChange} />
      <article className="event tone-realistic">
        <h2 className="event-title">{title}</h2>
        <div className="event-body">
          <p>{node.preview}</p>
          {isAscentPoint && (
            <p className="dim">向上的礁脊在头顶。从这里上浮比较稳妥。</p>
          )}
          {kind === 'air_pocket' && (
            <p className="dim">
              {airUsed
                ? '礁顶那一囊空气已经进了你的肺。剩下的只是水。'
                : '礁顶兜住的一囊空气。能换口气——但只有这么一囊。'}
            </p>
          )}
          {kind === 'camp' && (
            <p className="dim">卡住浮力，能踏实歇一会儿。代价是流逝的氧气。</p>
          )}
        </div>
        <ul className="event-options">
          {kind === 'air_pocket' && !airUsed ? (
            // ⚠ 常态下**看不到这颗按钮**：`moveToNode` 到达气穴时已经自动吸过（作者 2026-08-02 拍·
            // 缺氧判定就发生在到达那一刻，留给玩家按一下的时机根本不存在）。留着它是给「不经 moveToNode
            // 落到气穴上」的路径兜底（起手落点 / 将来的传送类机制），不是主路径。
            <li>
              <button className="btn event-option" onClick={handleBreathe}>
                上去呼吸（氧气回满）
              </button>
            </li>
          ) : kind === 'camp' ? (
            <>
              <li>
                <button className="btn event-option" onClick={() => handleCamp('short')}>
                  短暂休整（3 回合 · 体力 +15）
                </button>
              </li>
              <li>
                <button className="btn event-option" onClick={() => handleCamp('long')}>
                  认真扎营（6 回合 · 体力 +30 · 氮气 −5）
                </button>
              </li>
            </>
          ) : (
            <li>
              <button className="btn event-option" onClick={handleRest}>
                停下来调整呼吸（3 回合 · 体力 +15）
              </button>
            </li>
          )}
          <li>
            <button className="btn event-option" onClick={handleContinue}>
              继续下潜
            </button>
          </li>
          {isAscentPoint && !isAscentBlocked(state.run) && (
            <li>
              <button className="btn event-option ascend" onClick={handleAscendHere}>
                ↑ 从此上浮
              </button>
            </li>
          )}
        </ul>
      </article>
    </div>
  );
}
