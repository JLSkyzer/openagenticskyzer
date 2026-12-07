import { useEffect, useState } from 'react';
import { mediaUrl } from '../ipc/bridge';
import type { Attachment } from '../ipc/bridge';
import { VideoLightbox } from './VideoLightbox';
import { useT } from '../i18n/useT';

const AUDIO = /\.(wav|mp3|flac|ogg|opus|m4a|aac|wma)$/i;

// Un son ou une vidéo joint(e) par son chemin : lu directement depuis le disque (protocole oa-media:, avec avance
// rapide), jamais copié dans la conversation. Si le fichier a été déplacé ou supprimé, le nom reste affiché avec la raison.
export function AttachedMedia({ attachment }: { attachment: Attachment }) {
  const t = useT();
  const [source, setSource] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [zoom, setZoom] = useState(false);

  useEffect(() => {
    let alive = true;
    setSource(null);
    setError(false);
    mediaUrl(attachment.content)
      .then(data => { if (alive) setSource(data.url); })
      .catch(() => { if (alive) setError(true); });
    return () => { alive = false; };
  }, [attachment.content]);

  if (error) {
    return <span data-testid="oa-message-media-error" className="rounded bg-gray-800 px-2 py-0.5 text-[10px] text-red-400" title={attachment.content}>🎞️ {attachment.name} : {t('media.missing')}</span>;
  }
  if (!source) {
    return <span data-testid="oa-message-media-loading" className="rounded bg-gray-800 px-2 py-0.5 text-[10px] text-gray-500">🎞️ {attachment.name} — {t('media.loading')}</span>;
  }
  if (AUDIO.test(attachment.name)) {
    return <audio data-testid="oa-message-audio" src={source} controls preload="metadata" title={attachment.name} className="block" />;
  }
  return (
    <div className="flex flex-col items-start gap-1">
      <video data-testid="oa-message-video" src={source} controls preload="metadata" title={attachment.name} className="block rounded-lg bg-black" style={{ maxWidth: 360, maxHeight: 240 }} />
      <button type="button" data-testid="oa-message-video-zoom" onClick={() => setZoom(true)} className="text-[10px] text-gray-400 underline hover:text-white">{t('media.zoom')}</button>
      {zoom && <VideoLightbox src={source} name={attachment.name} onClose={() => setZoom(false)} />}
    </div>
  );
}
