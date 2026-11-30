import { CENTER, PREMIUM_LAYOUT } from '../game/board.ts';
import type { Letter } from '../game/letters.ts';
import { ALPHABET, LETTERS } from '../game/letters.ts';
import { MAX_PLAYERS, RACK_SIZE } from '../game/settings.ts';
import { BOT_LEVEL_NAMES } from '../types/game/bot.ts';
import type { BoardTile, Cell, Move, Tile } from '../types/game/state.ts';
import { BOARD_SIZE } from '../types/game/state.ts';
import type { UiState } from '../types/game/ui.ts';
import type { GameView, PlayerView } from '../types/game/view.ts';
import type { HtmlValue, SafeHtml } from '../utils/html.ts';
import { cls, html } from '../utils/html.ts';
import { header, layout } from './layout.ts';
import { settingsForm, settingsSummary } from './settings.ts';

const PREMIUM_LABELS = { dl: 'Б×2', dw: 'С×2', tl: 'Б×3', tw: 'С×3' } as const;

const has = (cells: Cell[], row: number, col: number) =>
  cells.some((c) => c.row === row && c.col === col);

export const formatClock = (ms: number): string => {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
};

const tile = (
  letter: Letter | null,
  joker: boolean,
  extra: { action?: string; classes?: Record<string, boolean>; tileId?: number } = {}
): SafeHtml =>
  html`<span
    class="${cls({ joker, tile: true, ...extra.classes })}"
    ${extra.action ? html`data-action="${extra.action}"` : null}
    ${extra.tileId !== undefined ? html`data-tile-id="${extra.tileId}"` : null}
  >
    <span class="tile-letter">${letter ? letter.toUpperCase() : ''}</span>
    ${letter && !joker ? html`<span class="tile-value">${LETTERS[letter].value}</span>` : null}
  </span>`;

const playerName = (view: GameView, id: string | null | undefined): string =>
  view.players.find((p) => p.id === id)?.name ?? '—';

const isMyTurn = (view: GameView) =>
  view.status === 'playing' && view.currentPlayerId === view.you && !view.vote;

// ---------- board ----------

const board = (view: GameView, ui: UiState): SafeHtml => {
  const draftAt = (r: number, c: number) => ui.draft.find((p) => p.row === r && p.col === c);
  const rackTile = (id: number) => view.rack.find((t) => t.id === id);
  const votePending = view.vote && view.vote.playerId !== view.you ? view.vote.placements : [];
  const cells: HtmlValue[] = [];
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const placed: BoardTile | null = view.board[r]![c] ?? null;
      const draft = draftAt(r, c);
      const pending = votePending.find((p) => p.row === r && p.col === c);
      const premium = view.settings.bonuses ? PREMIUM_LAYOUT[r]![c] : null;
      let content: HtmlValue = null;
      if (placed) {
        content = tile(placed.letter, placed.joker, {
          classes: { last: has(view.lastMoveCells, r, c) },
        });
      } else if (draft) {
        const t = rackTile(draft.tileId);
        content = tile(t?.joker ? (draft.letter ?? null) : (t?.letter ?? null), Boolean(t?.joker), {
          action: 'draft-tile',
          classes: { draft: true },
          tileId: draft.tileId,
        });
      } else if (pending) {
        content = tile(pending.letter ?? null, false, { classes: { pending: true } });
      } else if (premium) {
        content = html`<span class="premium-label">${PREMIUM_LABELS[premium]}</span>`;
      } else if (r === CENTER.row && c === CENTER.col) {
        content = html`<span class="center-star">★</span>`;
      }
      cells.push(
        html`<div
          class="${cls({ cell: true, [`premium-${premium ?? 'none'}`]: Boolean(premium) })}"
          data-action="cell"
          data-row="${r}"
          data-col="${c}"
        >
          ${content}
        </div>`
      );
    }
  }
  return html`<div class="board-wrap"><div class="board" data-board>${cells}</div></div>`;
};

const legend = (view: GameView): HtmlValue =>
  view.settings.bonuses
    ? html`<div class="legend">
        <span><i class="swatch premium-dl"></i>Буква ×2</span>
        <span><i class="swatch premium-tl"></i>Буква ×3</span>
        <span><i class="swatch premium-dw"></i>Слово ×2</span>
        <span><i class="swatch premium-tw"></i>Слово ×3</span>
      </div>`
    : null;

// ---------- rack and actions ----------

/** Rack tiles in the player's order, without tiles that are on the board as a draft */
export const orderedRack = (view: GameView, ui: UiState): Tile[] => {
  const inDraft = new Set(ui.draft.map((p) => p.tileId));
  const order = new Map(ui.rackOrder.map((id, i) => [id, i]));
  return view.rack
    .filter((t) => !inDraft.has(t.id))
    .sort((a, b) => (order.get(a.id) ?? 99) - (order.get(b.id) ?? 99));
};

const rack = (view: GameView, ui: UiState): SafeHtml => {
  const tiles = orderedRack(view, ui);
  return html`<div class="${cls({ exchange: ui.mode === 'exchange', rack: true })}" data-rack>
    ${tiles.map((t) =>
      tile(t.letter, t.joker, {
        action: 'rack-tile',
        classes: {
          marked: ui.mode === 'exchange' && ui.exchangeIds.includes(t.id),
          selected: ui.mode === 'play' && ui.selectedTileId === t.id,
        },
        tileId: t.id,
      })
    )}
    ${Array.from({ length: Math.max(0, RACK_SIZE - tiles.length) }, () => html`<span class="tile-slot"></span>`)}
  </div>`;
};

const actions = (view: GameView, ui: UiState): SafeHtml => {
  if (view.status !== 'playing' || !view.you) return html``;
  const myTurn = isMyTurn(view);
  if (ui.mode === 'exchange') {
    return html`<div class="actions">
      <p class="hint">Выберите фишки для обмена. Ход перейдёт сопернику.</p>
      <div class="actions-row">
        <button
          class="btn btn-primary"
          data-action="exchange-confirm"
          ${ui.exchangeIds.length && myTurn && !ui.busy ? '' : 'disabled'}
        >
          Обменять (${ui.exchangeIds.length})
        </button>
        <button class="btn" data-action="exchange-cancel">Отмена</button>
      </div>
    </div>`;
  }
  // An invalid draft can't be sent: the hint above the buttons says why
  const canSubmit = myTurn && ui.draft.length > 0 && !ui.busy && !ui.previewError;
  return html`<div class="actions">
    ${
      ui.unknownWords
        ? html`<div class="notice notice-warn" data-unknown>
            <p>
              Нет в словаре:
              ${ui.unknownWords.map((w, i) => html`${i ? ', ' : ''}<b>«${w.toUpperCase()}»</b>`)}
            </p>
            ${
              againstBot(view)
                ? html`<p class="muted small">
                    С компьютером голосования нет: слова проверяет только словарь
                  </p>`
                : view.votesLeft > 0
                  ? html`<label class="checkbox">
                        <input
                          type="checkbox"
                          data-action="add-to-dictionary"
                          ${ui.addToDictionary ? 'checked' : ''}
                        />
                        Добавить в словарь, если примут
                      </label>
                      <button
                        class="btn btn-primary"
                        data-action="vote-request"
                        ${myTurn && !ui.busy ? '' : 'disabled'}
                      >
                        Спросить соперника
                      </button>`
                  : html`<p class="muted small">Голосований в этом ходу больше не осталось</p>`
            }
          </div>`
        : null
    }
    ${ui.error ? html`<p class="form-error">${ui.error}</p>` : null}
    ${!ui.error && ui.previewError ? html`<p class="hint">${ui.previewError}</p>` : null}
    <div class="actions-row">
      <button
        class="btn btn-primary btn-submit"
        data-action="submit"
        ${canSubmit ? '' : 'disabled'}
      >
        Подтвердить${ui.preview ? html` <b>+${ui.preview.score}</b>` : null}
      </button>
      ${
        ui.draft.length
          ? html`<button class="btn" data-action="recall">Убрать</button>`
          : html`<button class="btn" data-action="shuffle" title="Перемешать">Перемешать</button>`
      }
    </div>
    <div class="actions-row">
      <button
        class="btn btn-ghost"
        data-action="exchange-start"
        ${myTurn && view.bagCount > 0 && !ui.busy ? '' : 'disabled'}
      >
        Обмен
      </button>
      <button class="btn btn-ghost" data-action="pass" ${myTurn && !ui.busy ? '' : 'disabled'}>
        Пропуск
      </button>
    </div>
  </div>`;
};

// ---------- status, players, log ----------

const timerBar = (view: GameView): HtmlValue => {
  if (view.status !== 'playing') return null;
  const total = (view.settings.turnSeconds ?? 0) * 1000;
  if (view.vote) {
    return html`<div
      class="timer"
      data-timer
      data-deadline="${view.vote.deadline}"
      data-total="30000"
    >
      <span class="timer-text">${formatClock(view.vote.deadline - view.serverNow)}</span>
      <span class="timer-track"><span class="timer-fill"></span></span>
    </div>`;
  }
  if (!total) return null;
  if (view.turnDeadline === null) {
    return html`<div class="timer paused">
      <span class="timer-text">${formatClock(view.turnPausedMs ?? 0)}</span>
    </div>`;
  }
  return html`<div
    class="timer"
    data-timer
    data-deadline="${view.turnDeadline}"
    data-total="${total}"
  >
    <span class="timer-text">${formatClock(view.turnDeadline - view.serverNow)}</span>
    <span class="timer-track"><span class="timer-fill"></span></span>
  </div>`;
};

const againstBot = (view: GameView): boolean =>
  view.players.some((p) => p.bot && p.id !== view.you);

const botThinking = (view: GameView): boolean =>
  view.status === 'playing' &&
  !view.vote &&
  Boolean(view.players.find((p) => p.id === view.currentPlayerId)?.bot);

const statusLine = (view: GameView): SafeHtml => {
  if (botThinking(view)) {
    // The phrase is filled and rotated by the client
    return html`<div class="status bot-thinking" role="status">
      <span class="thinking-dots" aria-hidden="true"><i></i><i></i><i></i></span>
      <span class="bot-phrase" data-bot-phrase>Думаю…</span>
      ${timerBar(view)}
    </div>`;
  }
  let text: HtmlValue;
  if (view.status === 'finished') text = 'Игра окончена';
  else if (view.vote) {
    text =
      view.vote.playerId === view.you
        ? 'Соперник решает, засчитать ли слово…'
        : html`<b>${playerName(view, view.vote.playerId)}</b> просит засчитать слово`;
  } else if (isMyTurn(view)) text = html`<b>Ваш ход</b>`;
  else text = html`Ходит <b>${playerName(view, view.currentPlayerId)}</b>`;
  return html`<div class="${cls({ mine: isMyTurn(view), status: true })}">
    <span class="status-text">${text}</span>
    ${timerBar(view)}
  </div>`;
};

const players = (view: GameView): SafeHtml =>
  html`<ul class="players">
    ${view.players.map(
      (p: PlayerView) =>
        html`<li
          class="${cls({ current: view.status === 'playing' && p.id === view.currentPlayerId, out: p.surrendered, player: true })}"
        >
          <span
            class="${cls({ dot: true, online: p.connected })}"
            title="${p.connected ? 'В игре' : 'Не в сети'}"
          ></span>
          <span class="player-name"
            >${p.name}${p.id === view.you ? html` <span class="muted">(вы)</span>` : null}${
              p.bot ? html` <span class="muted">· ${BOT_LEVEL_NAMES[p.bot]}</span>` : null
            }</span
          >
          ${view.status !== 'lobby' ? html`<span class="player-tiles muted">${p.rackCount} фиш.</span>` : null}
          ${view.status !== 'lobby' ? html`<span class="player-score">${p.score}</span>` : null}
        </li>`
    )}
  </ul>`;

const moveText = (view: GameView, m: Move): HtmlValue => {
  const who = html`<b>${playerName(view, m.playerId)}</b>`;
  switch (m.type) {
    case 'place':
      return html`${who}:
      ${m.words.map((w, i) => html`${i ? ', ' : ''}${w.word.toUpperCase()}`)}${
        m.voted ? html` <span class="badge" title="Принято голосованием">голос.</span>` : null
      }`;
    case 'exchange':
      return html`${who} поменял фишки (${m.exchanged})`;
    case 'pass':
      return html`${who} пропустил ход`;
    case 'timeout':
      return html`${who}: время вышло`;
    case 'surrender':
      return html`${who} сдался`;
  }
};

const movesLog = (view: GameView): SafeHtml =>
  html`<div class="card log">
    <h3 class="section-title">Ходы</h3>
    ${
      view.moves.length === 0
        ? html`<p class="muted small">
            ${view.startWord ? `Начальное слово: ${view.startWord.toUpperCase()}` : 'Пока ходов не было'}
          </p>`
        : html`<ol class="moves" reversed>
            ${[...view.moves]
              .reverse()
              .map(
                (m) =>
                  html`<li>
                    <span>${moveText(view, m)}</span
                    >${m.type === 'place' ? html`<span class="move-score">+${m.score}</span>` : null}
                  </li>`
              )}
          </ol>`
    }
  </div>`;

const sidebar = (view: GameView): SafeHtml =>
  html`<aside class="sidebar">
    <div class="card">
      ${players(view)}
      <p class="muted small bag-info">В мешке: <b data-bag>${view.bagCount}</b></p>
      <p class="muted small">${settingsSummary(view.settings)}</p>
      ${
        view.status === 'playing' && view.you
          ? html`<button class="btn btn-ghost btn-danger btn-small" data-action="surrender-ask">
              Сдаться
            </button>`
          : null
      }
    </div>
    ${movesLog(view)}
  </aside>`;

// ---------- dialogs ----------

const dialog = (body: HtmlValue, extraClass = ''): SafeHtml =>
  html`<div class="overlay">
    <div class="${`dialog ${extraClass}`}" role="dialog" aria-modal="true">${body}</div>
  </div>`;

const jokerDialog = (): SafeHtml =>
  dialog(
    html`<h3>Какую букву поставить?</h3>
      <div class="letter-grid">
        ${ALPHABET.map((l) => html`<button class="letter-btn" data-action="joker-letter" data-letter="${l}">${l.toUpperCase()}</button>`)}
      </div>
      <button class="btn btn-ghost btn-wide" data-action="joker-cancel">Отмена</button>`
  );

const voteDialog = (view: GameView): HtmlValue => {
  const vote = view.vote;
  if (!vote || !view.you || vote.playerId === view.you) return null;
  if (vote.voted.includes(view.you)) return null;
  return html`<div class="vote-panel" role="dialog">
    <p><b>${playerName(view, vote.playerId)}</b> просит засчитать:</p>
    <p class="vote-words">
      ${vote.words.map((w, i) => html`${i ? ', ' : ''}«${w.toUpperCase()}»`)}
    </p>
    ${vote.addToDictionary ? html`<p class="muted small">Если засчитать, слово добавится в словарь</p>` : null}
    <div class="actions-row">
      <button class="btn btn-primary" data-action="vote-yes">Засчитать</button>
      <button class="btn" data-action="vote-no">Не засчитывать</button>
    </div>
  </div>`;
};

const surrenderDialog = (): SafeHtml =>
  dialog(
    html`<h3>Сдаться?</h3>
      <p>Игра закончится, победа достанется сопернику.</p>
      <div class="actions-row">
        <button class="btn btn-danger" data-action="surrender">Сдаться</button>
        <button class="btn" data-action="surrender-cancel">Продолжить игру</button>
      </div>`
  );

const resultDialog = (view: GameView): SafeHtml => {
  const result = view.result!;
  const won = view.you !== null && result.winnerIds.includes(view.you);
  const title =
    result.winnerIds.length === 0
      ? 'Ничья'
      : view.you === null
        ? `Победа: ${result.winnerIds.map((id) => playerName(view, id)).join(', ')}`
        : won
          ? 'Победа!'
          : 'Поражение';
  const reason = {
    passes: 'Все пропустили ходы',
    surrender: 'Соперник сдался',
    tiles: 'Фишки закончились',
  }[result.reason];
  return dialog(
    html`<h3 class="result-title">${title}</h3>
      <p class="muted">
        ${result.reason === 'surrender' && !won && view.you ? 'Вы сдались' : reason}
      </p>
      <ul class="result-scores">
        ${[...view.players]
          .sort((a, b) => b.score - a.score)
          .map((p) => html`<li><span>${p.name}</span><b>${p.score}</b></li>`)}
      </ul>
      <div class="actions-row">
        <a class="btn btn-primary" href="/">Новая игра</a>
        <button class="btn" data-action="result-hide">Посмотреть доску</button>
      </div>`,
    'result'
  );
};

// ---------- lobby ----------

const lobby = (view: GameView, ui: UiState, inviteUrl: string): SafeHtml => {
  const isHost = view.you === view.hostId;
  const ready = view.players.length >= 2;
  const invite = html`<section class="card stack">
    <h2 class="section-title">Пригласите друга</h2>
    <p class="muted small">Отправьте ссылку: друг введёт имя и попадёт в эту игру</p>
    <div class="invite">
      <input class="input invite-url" value="${inviteUrl}" readonly data-invite-url />
      <button class="btn" data-action="copy-link">Копировать</button>
      <button class="btn" data-action="share-link" data-share hidden>Поделиться</button>
    </div>
  </section>`;
  return html`<main class="page narrow lobby">
    ${view.players.length < MAX_PLAYERS ? invite : null}
    <section class="card stack">
      <h2 class="section-title">Игроки ${view.players.length}/${MAX_PLAYERS}</h2>
      ${players(view)}
      ${
        isHost
          ? html`<button
              class="btn btn-primary btn-wide"
              data-action="start"
              ${ready && !ui.busy ? '' : 'disabled'}
            >
              ${ready ? 'Начать игру' : 'Ждём второго игрока…'}
            </button>`
          : html`<p class="muted center">
              Ждём, когда ${playerName(view, view.hostId)} начнёт игру…
            </p>`
      }
      ${ui.error ? html`<p class="form-error">${ui.error}</p>` : null}
    </section>
    <section class="card">
      <h2 class="section-title">
        Настройки${isHost ? null : html` <span class="muted small">меняет создатель</span>`}
      </h2>
      ${settingsForm({ editable: isHost, settings: view.settings, timerCustomOpen: ui.timerCustomOpen })}
    </section>
  </main>`;
};

// ---------- screen ----------

export const gameScreen = (view: GameView, ui: UiState, inviteUrl: string): SafeHtml => {
  if (view.status === 'lobby') return lobby(view, ui, inviteUrl);
  return html`<main class="game">
      <section class="play">
        ${statusLine(view)} ${voteDialog(view)} ${board(view, ui)} ${legend(view)}
      </section>
      <section class="controls">
        ${view.you ? rack(view, ui) : html`<p class="muted center">Вы наблюдаете за игрой</p>`}
        ${actions(view, ui)}
      </section>
      ${sidebar(view)}
    </main>
    ${ui.jokerPicker ? jokerDialog() : null} ${ui.confirmSurrender ? surrenderDialog() : null}
    ${view.status === 'finished' && !ui.resultHidden ? resultDialog(view) : null}
    ${ui.toast ? html`<div class="toast" role="status">${ui.toast}</div>` : null}`;
};

export const topbarRight = (view: GameView): SafeHtml =>
  html`<span class="game-code" title="Код игры">${view.id}</span> ${
      view.status !== 'finished' && !view.players.some((p) => p.bot)
        ? html`<button class="btn btn-small" data-action="copy-link">Ссылка</button>`
        : null
    }`;

/** Everything inside #app: re-rendered by the client on every update */
export const gameApp = (view: GameView, ui: UiState, inviteUrl: string): SafeHtml =>
  html`${header(topbarRight(view))}${gameScreen(view, ui, inviteUrl)}`;

export const gamePage = (
  assetVersion: string,
  view: GameView,
  ui: UiState,
  inviteUrl: string
): string =>
  layout({
    assetVersion,
    body: html`<div id="app">${gameApp(view, ui, inviteUrl)}</div>`,
    data: { inviteUrl, view },
    page: 'game',
    title: view.status === 'lobby' ? 'Комната · Эрудит' : 'Эрудит',
  });
