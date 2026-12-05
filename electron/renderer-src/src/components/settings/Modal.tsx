import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createModalStack, MODAL_BASE_Z } from './modal-stack';

// Open modals, in opening order: the last one opened is drawn on top and is the one Escape closes (modal-stack.ts).
const openModals = createModalStack();

// Card dialog stacked above the maximized settings dialog (settings.py's nested ui.dialog).
// Escape closes ONLY the topmost modal: the listener runs in the capture phase and stops
// the event, so neither the modal below nor the settings dialog's own handler sees it.
export function Modal({
  children,
  onClose,
  width = 420,
  tone = 'default',
  dismissOnBackdrop = false,
}: {
  children: ReactNode;
  onClose(): void;
  width?: number;
  tone?: 'default' | 'danger';
  // A click on the dark backdrop closes it (NiceGUI's ui.dialog does). Off by default: confirmations
  // stacked on the settings dialog must not vanish on a stray click.
  dismissOnBackdrop?: boolean;
}) {
  const identity = useRef({});
  const [zIndex, setZIndex] = useState(MODAL_BASE_Z);
  // Read through a ref: a new onClose identity (an inline arrow, on every render of the owner) must not register the
  // modal again, which would move it to the top of the Escape order without raising it.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Registered once, when it opens, before the first paint: its level and its place in the Escape order.
  useLayoutEffect(() => {
    const me = identity.current;
    setZIndex(openModals.push(me));
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !openModals.isTop(me)) return;
      event.stopImmediatePropagation();
      onCloseRef.current();
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      openModals.remove(me);
    };
  }, []);

  return (
    <div
      data-testid="oa-modal-backdrop"
      className="fixed inset-0 flex items-center justify-center"
      style={{ background: 'rgba(0,0,0,0.6)', zIndex }}
      // Only a press on the backdrop itself: one that starts inside the card and ends outside (a text
      // selection) must not close it.
      onMouseDown={dismissOnBackdrop ? event => { if (event.target === event.currentTarget) onClose(); } : undefined}
    >
      <div
        data-testid="oa-modal"
        className="rounded-xl p-4"
        style={{
          width,
          maxWidth: '90vw',
          maxHeight: '85vh',
          overflowY: 'auto',
          color: '#e0e0e0',
          background: tone === 'danger' ? '#1a0a0a' : '#111',
          border: tone === 'danger' ? '1px solid #7f1d1d' : '1px solid #2a2a2a',
        }}
      >
        {children}
      </div>
    </div>
  );
}
