import { Modal } from './settings/Modal';
import { useT } from '../i18n/useT';

// Une image vue en grand : un clic sur le fond, le bouton ✕ ou Échap la ferme (Modal gère l'ordre des Échap).
export function ImageLightbox({ src, name, onClose }: { src: string; name: string; onClose(): void }) {
  const t = useT();
  return (
    <Modal onClose={onClose} width={1000} dismissOnBackdrop>
      <div data-testid="oa-lightbox" className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-xs" style={{ color: '#aaa' }} title={name}>{name}</span>
          <button
            type="button"
            data-testid="oa-lightbox-close"
            aria-label={t('lightbox.closeImage')}
            title={t('lightbox.close')}
            onClick={onClose}
            className="h-6 w-6 shrink-0 rounded bg-gray-800 text-xs text-gray-300 hover:text-white"
          >
            ✕
          </button>
        </div>
        <img
          data-testid="oa-lightbox-image"
          src={src}
          alt={name}
          className="block max-h-[70vh] max-w-full self-center object-contain"
        />
      </div>
    </Modal>
  );
}
