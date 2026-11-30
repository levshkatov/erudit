/**
 * Pointer-based drag and drop for tiles: works the same for mouse, touch (iOS/Android) and pen.
 * HTML5 drag and drop is not used: it doesn't work with touch on iOS.
 * A press that moves less than THRESHOLD px is left to the regular click handler (tap to select).
 */
const THRESHOLD = 6;

export type DropTarget =
  | { col: number; row: number; type: 'cell' }
  /** Index in the rack where the tile should be inserted */
  | { index: number; type: 'rack' }
  | { type: 'none' };

export type DragHandlers = {
  /** Drop (or cancel with type "none") */
  onDrop: (tileId: number, target: DropTarget) => void;
  /** Called once the press turned into a drag */
  onStart: (tileId: number) => void;
};

const findTarget = (x: number, y: number): DropTarget => {
  const el = document.elementFromPoint(x, y);
  const cell = el?.closest<HTMLElement>('[data-action="cell"]');
  if (cell)
    return { col: Number(cell.dataset['col']), row: Number(cell.dataset['row']), type: 'cell' };
  const rack = el?.closest<HTMLElement>('[data-rack]');
  if (rack) {
    const tiles = [
      ...rack.querySelectorAll<HTMLElement>('[data-action="rack-tile"]:not(.dragging)'),
    ];
    const index = tiles.findIndex((t) => {
      const r = t.getBoundingClientRect();
      return x < r.left + r.width / 2;
    });
    return { index: index === -1 ? tiles.length : index, type: 'rack' };
  }
  return { type: 'none' };
};

export const enableDrag = (
  root: HTMLElement,
  handlers: DragHandlers
): { isDragging: () => boolean } => {
  let state: {
    clone: HTMLElement | null;
    el: HTMLElement;
    offsetX: number;
    offsetY: number;
    pointerId: number;
    startX: number;
    startY: number;
    tileId: number;
  } | null = null;
  let hover: HTMLElement | null = null;
  let suppressClick = false;

  const setHover = (el: HTMLElement | null) => {
    if (hover === el) return;
    hover?.classList.remove('drop-hover');
    hover = el;
    hover?.classList.add('drop-hover');
  };

  root.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    const el = (event.target as Element).closest<HTMLElement>(
      '[data-action="rack-tile"], [data-action="draft-tile"]'
    );
    if (!el || root.querySelector('.rack.exchange')) return;
    const rect = el.getBoundingClientRect();
    state = {
      clone: null,
      el,
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      tileId: Number(el.dataset['tileId']),
    };
  });

  window.addEventListener(
    'pointermove',
    (event) => {
      if (!state || event.pointerId !== state.pointerId) return;
      if (!state.clone) {
        if (Math.hypot(event.clientX - state.startX, event.clientY - state.startY) < THRESHOLD)
          return;
        const rect = state.el.getBoundingClientRect();
        const clone = state.el.cloneNode(true) as HTMLElement;
        clone.classList.add('drag-clone');
        // Bigger than a board cell so the finger doesn't hide it completely
        const size = Math.max(rect.width, 44);
        clone.style.width = `${size}px`;
        clone.style.height = `${size}px`;
        state.offsetX = size / 2;
        state.offsetY = size * 0.9;
        document.body.append(clone);
        state.clone = clone;
        state.el.classList.add('dragging');
        handlers.onStart(state.tileId);
      }
      event.preventDefault();
      state.clone.style.transform = `translate(${event.clientX - state.offsetX}px, ${event.clientY - state.offsetY}px)`;
      const target = findTarget(event.clientX, event.clientY);
      setHover(
        target.type === 'cell'
          ? root.querySelector<HTMLElement>(
              `[data-action="cell"][data-row="${target.row}"][data-col="${target.col}"]`
            )
          : null
      );
    },
    { passive: false }
  );

  const finish = (event: PointerEvent, cancelled: boolean) => {
    if (!state || event.pointerId !== state.pointerId) return;
    const { clone, el, tileId } = state;
    state = null;
    setHover(null);
    if (!clone) return; // it was a tap: the click handler deals with it
    clone.remove();
    el.classList.remove('dragging');
    suppressClick = true;
    setTimeout(() => (suppressClick = false), 0);
    handlers.onDrop(
      tileId,
      cancelled ? { type: 'none' } : findTarget(event.clientX, event.clientY)
    );
  };
  window.addEventListener('pointerup', (e) => finish(e, false));
  window.addEventListener('pointercancel', (e) => finish(e, true));

  // A drag ends with a click on the element under the pointer: swallow it
  root.addEventListener(
    'click',
    (event) => {
      if (suppressClick) {
        event.stopPropagation();
        event.preventDefault();
      }
    },
    true
  );

  return { isDragging: () => Boolean(state?.clone) };
};
