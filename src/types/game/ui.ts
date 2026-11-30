import type { Placement } from './state.ts';

export const UI_MODES = ['play', 'exchange'] as const;
export type UiMode = (typeof UI_MODES)[number];

/** Client-only state of the game screen, rendered together with the GameView */
export type UiState = {
  addToDictionary: boolean;
  busy: boolean;
  confirmSurrender: boolean;
  /** Tiles put on the board but not submitted yet */
  draft: Placement[];
  error: string | null;
  exchangeIds: number[];
  /** Cell waiting for a joker letter */
  jokerPicker: { col: number; row: number; tileId: number } | null;
  mode: UiMode;
  /** Score preview of the draft, null if the draft is not a valid placement */
  preview: { score: number; words: string[] } | null;
  /** Why the draft is not a valid placement (shown as a hint) */
  previewError: string | null;
  /** Rack order chosen by the player (tile ids) */
  rackOrder: number[];
  /** The finished-game dialog was closed to look at the board */
  resultHidden: boolean;
  selectedTileId: number | null;
  /** Custom turn timer slider is open in the lobby settings */
  timerCustomOpen: boolean;
  toast: string | null;
  /** Unknown words returned by the server for the current draft */
  unknownWords: string[] | null;
};

export const initialUiState = (): UiState => ({
  addToDictionary: false,
  busy: false,
  confirmSurrender: false,
  draft: [],
  error: null,
  exchangeIds: [],
  jokerPicker: null,
  mode: 'play',
  preview: null,
  previewError: null,
  rackOrder: [],
  resultHidden: false,
  selectedTileId: null,
  timerCustomOpen: false,
  toast: null,
  unknownWords: null,
});
