import { GameError } from '../src/game/errors.ts';
import { isLetter } from '../src/game/letters.ts';
import { checkPlacement, playedWords } from '../src/game/rules.ts';
import { normalizeSettings } from '../src/game/settings.ts';
import type { GameSettings } from '../src/types/game/settings.ts';
import type { Placement } from '../src/types/game/state.ts';
import type { UiState } from '../src/types/game/ui.ts';
import { initialUiState } from '../src/types/game/ui.ts';
import type { GameView } from '../src/types/game/view.ts';
import type { Notice } from '../src/types/services/games.ts';
import { formatClock, gameApp, orderedRack } from '../src/views/game.ts';
import { errorText, post } from './api.ts';
import { nextPhrase } from './bot-phrases.ts';
import { $, actionTarget, copyText, pageData, showToast } from './dom.ts';
import type { DropTarget } from './drag.ts';
import { enableDrag } from './drag.ts';
import { settingsEvent } from './settings.ts';

type PageData = { inviteUrl: string; view: GameView };

export const initGame = (): void => {
  const app = $('#app')!;
  const data = pageData<PageData>()!;
  let view = data.view;
  let ui: UiState = initialUiState();
  /** server time - client time, to show timers correctly on devices with a wrong clock */
  let clockOffset = view.serverNow - Date.now();
  let pendingView: GameView | null = null;

  const myTurn = () => view.status === 'playing' && view.currentPlayerId === view.you && !view.vote;

  // ---------- state helpers ----------

  const updatePreview = () => {
    ui.preview = null;
    ui.previewError = null;
    if (
      ui.draft.length === 0 ||
      ui.draft.some((p) => view.rack.find((t) => t.id === p.tileId)?.joker && !p.letter)
    )
      return;
    try {
      const played = playedWords(view.moves, view.startWord);
      const check = checkPlacement(view.board, ui.draft, view.rack, view.settings, played);
      ui.preview = { score: check.score, words: check.words.map((w) => w.word) };
    } catch (err) {
      ui.preview = null;
      ui.previewError = err instanceof GameError ? err.message : null;
    }
  };

  /** Keeps the draft and rack order consistent with a new server state */
  const reconcile = () => {
    const rackIds = new Set(view.rack.map((t) => t.id));
    ui.draft = ui.draft.filter((p) => rackIds.has(p.tileId) && !view.board[p.row]?.[p.col]);
    ui.rackOrder = [
      ...ui.rackOrder.filter((id) => rackIds.has(id)),
      ...view.rack.map((t) => t.id).filter((id) => !ui.rackOrder.includes(id)),
    ];
    ui.exchangeIds = ui.exchangeIds.filter((id) => rackIds.has(id));
    if (ui.selectedTileId !== null && !rackIds.has(ui.selectedTileId)) ui.selectedTileId = null;
    // Every vote starts with "add to the dictionary" off
    if (!view.vote) ui.addToDictionary = false;
    if (view.status !== 'playing') {
      ui.mode = 'play';
      ui.confirmSurrender = false;
    }
    updatePreview();
  };

  const draftChanged = () => {
    ui.unknownWords = null;
    ui.error = null;
    updatePreview();
  };

  // ---------- render ----------

  let drag: { isDragging: () => boolean } | null = null;

  let botPhrase: string | null = null;
  const showBotPhrase = () => {
    const el = $('[data-bot-phrase]', app);
    if (el && botPhrase) el.textContent = botPhrase;
  };
  // While the computer thinks, a new phrase every couple of seconds
  setInterval(() => {
    if (!$('[data-bot-phrase]', app)) return;
    botPhrase = nextPhrase(botPhrase);
    showBotPhrase();
  }, 1700);

  const render = () => {
    if (drag?.isDragging()) return; // re-rendering would kill the dragged element
    app.innerHTML = gameApp(view, ui, data.inviteUrl).toString();
    if ($('[data-bot-phrase]', app)) {
      botPhrase ??= nextPhrase(null);
      showBotPhrase();
    } else botPhrase = null;
    const share = $<HTMLButtonElement>('[data-share]', app);
    if (share && typeof navigator.share === 'function') share.hidden = false;
    document.title = view.status === 'playing' && myTurn() ? 'Ваш ход · Эрудит' : 'Эрудит';
    tick();
  };

  const tick = () => {
    for (const el of app.querySelectorAll<HTMLElement>('[data-timer]')) {
      const deadline = Number(el.dataset['deadline']);
      const total = Number(el.dataset['total']);
      const left = deadline - (Date.now() + clockOffset);
      const text = el.querySelector('.timer-text');
      if (text) text.textContent = formatClock(left);
      const fill = el.querySelector<HTMLElement>('.timer-fill');
      if (fill && total) fill.style.width = `${Math.max(0, Math.min(100, (left / total) * 100))}%`;
      el.classList.toggle('low', left < 10_000);
    }
  };
  setInterval(tick, 250);

  const setView = (next: GameView) => {
    clockOffset = next.serverNow - Date.now();
    if (drag?.isDragging()) {
      pendingView = next;
      return;
    }
    const wasLobby = view.status === 'lobby';
    const wasMyTurn = myTurn();
    view = next;
    if (wasLobby && view.status === 'playing') ui = initialUiState();
    // The turn went away (timeout, pass, exchange): tiles go back to the rack
    if (wasMyTurn && !myTurn() && !view.vote) {
      ui.draft = [];
      ui.unknownWords = null;
      ui.mode = 'play';
    }
    reconcile();
    render();
  };

  // ---------- server events ----------

  let source: EventSource | null = null;
  /** When the server last said anything (it pings every 10 s) */
  let lastEventAt = Date.now();
  const alive = () => (lastEventAt = Date.now());
  /** A new connection must open within this time, or it went into a dead socket: try again */
  const OPEN_TIMEOUT_MS = 3_000;
  let openTimer: ReturnType<typeof setTimeout> | undefined;
  const connect = () => {
    source?.close();
    clearTimeout(openTimer);
    alive();
    const current = new EventSource(`/api/games/events?id=${encodeURIComponent(view.id)}`);
    source = current;
    openTimer = setTimeout(() => {
      if (source === current && current.readyState !== EventSource.OPEN) connect();
    }, OPEN_TIMEOUT_MS);
    source.addEventListener('open', () => {
      clearTimeout(openTimer);
      alive();
    });
    source.addEventListener('ping', alive);
    source.addEventListener('state', (e) => {
      alive();
      setView(JSON.parse((e as MessageEvent<string>).data) as GameView);
    });
    source.addEventListener('notice', (e) => {
      alive();
      const notice = JSON.parse((e as MessageEvent<string>).data) as Notice;
      if (notice.type === 'vote-result') {
        const words = notice.words.map((w) => `«${w.toUpperCase()}»`).join(', ');
        showToast(notice.approved ? `${words}: засчитано` : `${words}: не засчитано`);
        if (notice.playerId === view.you && !notice.approved) ui.unknownWords = null;
      }
    });
  };
  connect();
  /**
   * After a locked screen, a background tab or a network switch the connection is often dead
   * while EventSource still says "open", and it would only notice after a TCP timeout. So:
   * - back to the tab: always reconnect at once, the server sends the full state;
   * - silence longer than the server ping (10 s): the connection is gone, reconnect.
   */
  const SILENCE_MS = 15_000;
  const checkConnection = () => {
    if (
      !source ||
      source.readyState === EventSource.CLOSED ||
      Date.now() - lastEventAt > SILENCE_MS
    )
      connect();
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') connect();
  });
  // Restored from the back/forward cache: the old connection is closed
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) connect();
  });
  window.addEventListener('online', connect);
  setInterval(checkConnection, 5_000);

  // ---------- actions ----------

  const call = async (path: string, body: Record<string, unknown> = {}): Promise<unknown> => {
    ui.busy = true;
    ui.error = null;
    render();
    try {
      return await post(path, { id: view.id, ...body });
    } catch (err) {
      ui.error = errorText(err);
      return undefined;
    } finally {
      ui.busy = false;
      render();
    }
  };

  const placeDraft = (tileId: number, row: number, col: number) => {
    if (
      view.board[row]?.[col] ||
      ui.draft.some((p) => p.row === row && p.col === col && p.tileId !== tileId)
    )
      return;
    const tile = view.rack.find((t) => t.id === tileId);
    if (!tile) return;
    ui.draft = ui.draft.filter((p) => p.tileId !== tileId);
    ui.selectedTileId = null;
    if (tile.joker) {
      ui.jokerPicker = { col, row, tileId };
    } else {
      ui.draft.push({ col, row, tileId });
    }
    draftChanged();
    render();
  };

  const returnToRack = (tileId: number, index?: number) => {
    ui.draft = ui.draft.filter((p) => p.tileId !== tileId);
    if (index !== undefined) {
      // Insert at the visual position among the tiles currently in the rack
      const visible = orderedRack(view, ui)
        .map((t) => t.id)
        .filter((id) => id !== tileId);
      const before = visible[index];
      const order = ui.rackOrder.filter((id) => id !== tileId);
      const at = before === undefined ? order.length : order.indexOf(before);
      order.splice(at, 0, tileId);
      ui.rackOrder = order;
    }
    draftChanged();
    render();
  };

  const submit = async () => {
    const result = (await call('games/move', { placements: ui.draft })) as
      { unknownWords?: string[] } | undefined;
    if (result?.unknownWords) {
      ui.unknownWords = result.unknownWords;
      render();
    }
  };

  const saveSettings = async (partial: Partial<GameSettings>) => {
    const settings = normalizeSettings(partial, view.settings);
    // Optimistic: show the change right away, the server state confirms it
    view = { ...view, settings };
    render();
    await call('games/settings', { settings });
  };

  // ---------- events ----------

  drag = enableDrag(app, {
    onDrop: (tileId: number, target: DropTarget) => {
      if (target.type === 'cell') placeDraft(tileId, target.row, target.col);
      else if (target.type === 'rack') returnToRack(tileId, target.index);
      if (pendingView) {
        const next = pendingView;
        pendingView = null;
        setView(next);
      } else render();
    },
    onStart: () => {
      ui.selectedTileId = null;
    },
  });

  const onSettingsEvent = (event: Event) => {
    if (view.status !== 'lobby' || view.you !== view.hostId) return false;
    const change = settingsEvent(event, view.settings);
    if (!change) return false;
    if (change.type === 'preview') {
      const out = $('.timer-output', app);
      if (out) out.textContent = change.label;
      return true;
    }
    if ((event.target as Element).closest('[data-action="timer-custom"]'))
      ui.timerCustomOpen = true;
    if ((event.target as Element).closest('[data-setting="turnSeconds"]'))
      ui.timerCustomOpen = false;
    if (change.type === 'change') void saveSettings(change.settings);
    else render();
    return true;
  };
  app.addEventListener('input', onSettingsEvent);
  app.addEventListener('change', (event) => {
    if (onSettingsEvent(event)) return;
    const target = actionTarget(event);
    if (target?.dataset['action'] === 'add-to-dictionary') {
      ui.addToDictionary = (target as HTMLInputElement).checked;
    }
  });

  app.addEventListener('click', (event) => {
    if (onSettingsEvent(event)) return;
    const target = actionTarget(event);
    if (!target) return;
    const action = target.dataset['action'];
    const tileId = Number(target.dataset['tileId']);

    switch (action) {
      case 'rack-tile':
        if (ui.mode === 'exchange') {
          ui.exchangeIds = ui.exchangeIds.includes(tileId)
            ? ui.exchangeIds.filter((id) => id !== tileId)
            : [...ui.exchangeIds, tileId];
        } else {
          ui.selectedTileId = ui.selectedTileId === tileId ? null : tileId;
        }
        render();
        return;
      case 'draft-tile':
        returnToRack(tileId);
        return;
      case 'cell': {
        const row = Number(target.dataset['row']);
        const col = Number(target.dataset['col']);
        if (
          ui.selectedTileId !== null &&
          ui.mode === 'play' &&
          view.you &&
          view.status === 'playing'
        ) {
          placeDraft(ui.selectedTileId, row, col);
        }
        return;
      }
      case 'joker-letter': {
        const letter = target.dataset['letter'] ?? '';
        if (ui.jokerPicker && isLetter(letter)) {
          const placement: Placement = { ...ui.jokerPicker, letter };
          ui.draft.push(placement);
        }
        ui.jokerPicker = null;
        draftChanged();
        render();
        return;
      }
      case 'joker-cancel':
        ui.jokerPicker = null;
        render();
        return;
      case 'recall':
        ui.draft = [];
        draftChanged();
        render();
        return;
      case 'shuffle': {
        const order = [...ui.rackOrder];
        for (let i = order.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [order[i], order[j]] = [order[j]!, order[i]!];
        }
        ui.rackOrder = order;
        render();
        return;
      }
      case 'submit':
        void submit();
        return;
      case 'vote-request':
        void call('games/vote-request', { placements: ui.draft });
        return;
      case 'vote-yes':
      case 'vote-no':
        void call('games/vote', {
          addToDictionary: action === 'vote-yes' && ui.addToDictionary,
          approve: action === 'vote-yes',
        });
        return;
      case 'exchange-start':
        ui.draft = [];
        ui.mode = 'exchange';
        ui.exchangeIds = [];
        draftChanged();
        render();
        return;
      case 'exchange-cancel':
        ui.mode = 'play';
        ui.exchangeIds = [];
        render();
        return;
      case 'exchange-confirm': {
        const tileIds = ui.exchangeIds;
        void call('games/exchange', { tileIds }).then((res) => {
          if (res !== undefined) {
            ui.mode = 'play';
            ui.exchangeIds = [];
            render();
          }
        });
        return;
      }
      case 'pass':
        void call('games/pass');
        return;
      case 'surrender-ask':
        ui.confirmSurrender = true;
        render();
        return;
      case 'surrender-cancel':
        ui.confirmSurrender = false;
        render();
        return;
      case 'surrender':
        ui.confirmSurrender = false;
        void call('games/surrender');
        return;
      case 'result-hide':
        ui.resultHidden = true;
        render();
        return;
      case 'start':
        void call('games/start');
        return;
      case 'copy-link':
        void copyText(data.inviteUrl).then((ok) =>
          showToast(ok ? 'Ссылка скопирована' : 'Не удалось скопировать')
        );
        return;
      case 'share-link':
        void navigator
          .share({ text: 'Сыграем в Эрудит?', title: 'Эрудит', url: data.inviteUrl })
          .catch(() => undefined);
        return;
    }
  });

  reconcile();
  render();
};
