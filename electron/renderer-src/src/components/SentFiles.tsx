import { useEffect, useState } from 'react';
import { mediaUrl, readSentFile, revealFile } from '../ipc/bridge';
import type { SentRef } from '../state/sent-files';
import { ImageLightbox } from './ImageLightbox';
import { VideoLightbox } from './VideoLightbox';
import { useT } from '../i18n/useT';

// `src` is what the player or image shows (a data URI, or an oa-media: URL); `dataUrl` only exists for what is small enough
// to be saved from the page, `diskPath` for what is shown in Explorer instead.
type Loaded = { src: string | null; dataUrl: string | null; diskPath: string; size: number };

function size(bytes: number, t: ReturnType<typeof useT>): string {
  return bytes < 1024 * 1024
    ? t('sent.sizeKb', { n: Math.max(1, Math.round(bytes / 1024)) })
    : t('sent.sizeMb', { n: (bytes / 1024 / 1024).toFixed(1) });
}

// Un fichier joint par l'IA : image et vidéo en aperçu, son lisible, autre fichier à enregistrer. Le contenu est relu
// du disque à l'affichage (jamais gardé dans la conversation) ; un refus ou un fichier disparu s'affiche en clair.
function SentFile({ folder, file }: { folder: string; file: SentRef }) {
  const t = useT();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(false);

  useEffect(() => {
    let alive = true;
    setLoaded(null);
    setError(null);
    readSentFile(folder, file.path)
      .then(async data => {
        // A sound or video is streamed from the disk (seeking, any size); an image comes as a data URI.
        const src = data.dataUrl ?? (data.kind === 'video' || data.kind === 'audio' ? (await mediaUrl(data.diskPath)).url : null);
        if (alive) setLoaded({ src, dataUrl: data.dataUrl, diskPath: data.diskPath, size: data.size });
      })
      .catch((e: unknown) => { if (alive) setError(e instanceof Error ? e.message : t('sent.unreadable')); });
    return () => { alive = false; };
  }, [folder, file.path]);

  const frame = { border: '1px solid #3a3a3a', background: '#111' };
  if (error) {
    return <div data-testid="oa-sent-error" className="rounded-lg px-3 py-2 text-[11px]" style={{ ...frame, color: '#f87171' }}>📎 {file.name} : {error}</div>;
  }
  if (!loaded) {
    return <div data-testid="oa-sent-loading" className="rounded-lg px-3 py-2 text-[11px]" style={{ ...frame, color: '#888' }}>{t('sent.loading', { name: file.name })}</div>;
  }
  return (
    <figure data-testid="oa-sent-file" data-kind={file.kind} className="m-0 flex max-w-full flex-col gap-1">
      {file.kind === 'image' && loaded.src && (
        <>
          <img
            data-testid="oa-sent-image"
            src={loaded.src}
            alt={file.name}
            title={t('sent.zoomHint', { name: file.name })}
            onClick={() => setZoom(true)}
            className="block cursor-zoom-in rounded-lg object-contain"
            style={{ ...frame, maxWidth: 420, maxHeight: 300 }}
          />
          {zoom && <ImageLightbox src={loaded.src} name={file.name} onClose={() => setZoom(false)} />}
        </>
      )}
      {file.kind === 'video' && loaded.src && (
        <>
          <video data-testid="oa-sent-video" src={loaded.src} controls preload="metadata" className="block rounded-lg" style={{ ...frame, maxWidth: 480, maxHeight: 320 }} />
          <button type="button" data-testid="oa-sent-video-zoom" onClick={() => setZoom(true)} className="self-start text-[10px] text-gray-400 underline hover:text-white">{t('media.zoom')}</button>
          {zoom && <VideoLightbox src={loaded.src} name={file.name} onClose={() => setZoom(false)} />}
        </>
      )}
      {file.kind === 'audio' && loaded.src && <audio data-testid="oa-sent-audio" src={loaded.src} controls preload="metadata" className="block" />}
      <figcaption className="flex items-center gap-2 text-[10px]" style={{ color: '#888' }}>
        <span className="truncate" title={loaded.diskPath}>{file.kind === 'file' ? '📎 ' : ''}{file.name} · {size(loaded.size, t)}</span>
        {loaded.dataUrl
          ? <a data-testid="oa-sent-download" href={loaded.dataUrl} download={file.name} className="shrink-0 underline hover:text-white">{t('sent.save')}</a>
          : <button type="button" data-testid="oa-sent-reveal" onClick={() => { revealFile(loaded.diskPath).catch(() => setError(t('sent.notFound'))); }} className="shrink-0 underline hover:text-white">{t('sent.reveal')}</button>}
      </figcaption>
    </figure>
  );
}

export function SentFiles({ folder, files }: { folder: string; files: readonly SentRef[] }) {
  if (files.length === 0) return null;
  return (
    <div data-testid="oa-sent-files" className="ml-9 flex flex-wrap items-start gap-3 px-4 py-1">
      {files.map(file => <SentFile key={file.path} folder={folder} file={file} />)}
    </div>
  );
}
