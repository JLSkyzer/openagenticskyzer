import { Modal } from './settings/Modal';
import { useT } from '../i18n/useT';

// Une vidéo vue en grand, comme ImageLightbox : fond, ✕ ou Échap la ferme. Le lecteur a aussi son propre plein écran.
export function VideoLightbox({ src, name, onClose }: { src: string; name: string; onClose(): void }) {
  const t = useT();
  return (
    <Modal onClose={onClose} width={1100} dismissOnBackdrop>
      <div data-testid="oa-video-lightbox" className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-xs" style={{ color: '#aaa' }} title={name}>{name}</span>
          <button
            type="button"
            data-testid="oa-video-lightbox-close"
            aria-label={t('lightbox.closeVideo')}
            title={t('lightbox.close')}
            onClick={onClose}
            className="h-6 w-6 shrink-0 rounded bg-gray-800 text-xs text-gray-300 hover:text-white"
          >
            ✕
          </button>
        </div>
        <video src={src} controls autoPlay className="block max-h-[75vh] max-w-full self-center rounded bg-black" />
      </div>
    </Modal>
  );
}
