// One order for every open modal (settings confirmations, the model selector, the prompt library, the command palette,
// the onboarding wizard): the last one opened is drawn on top AND is the one Escape closes. Before, every modal had the
// same z-index, so the document order decided what was drawn on top while Escape followed the opening order: Ctrl+K
// over the prompt library opened the palette behind it, invisible.

/** The level of the first modal; above the settings dialog (z-index 50). */
export const MODAL_BASE_Z = 60;
/** Never level with the toasts (z-index 80): a notice stays readable over any modal. */
export const MODAL_MAX_Z = 79;

export interface ModalStack {
  /** Registers a modal that just opened; returns its z-index, above every modal still open. */
  push(modal: object): number;
  remove(modal: object): void;
  /** The modal Escape closes: the last one opened that is still open. */
  isTop(modal: object): boolean;
}

export function createModalStack(): ModalStack {
  const open: Array<{ modal: object; z: number }> = [];
  return {
    push(modal) {
      const top = open[open.length - 1];
      const z = top === undefined ? MODAL_BASE_Z : Math.min(top.z + 1, MODAL_MAX_Z);
      open.push({ modal, z });
      return z;
    },
    remove(modal) {
      const index = open.findIndex(entry => entry.modal === modal);
      if (index >= 0) open.splice(index, 1);
    },
    isTop(modal) {
      return open[open.length - 1]?.modal === modal;
    },
  };
}
