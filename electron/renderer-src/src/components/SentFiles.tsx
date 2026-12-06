import { useEffect, useState } from 'react';
import { readSentFile } from '../ipc/bridge';
import type { SentRef } from '../state/sent-files';
import { ImageLightbox } from './ImageLightbox';

type Loaded = { dataUrl: string; mime: string; size: number };

function size(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} Ko` : `${(bytes / 1024 / 1024).toFixed(1)} Mo`;
}

// Un fichier joint par l'IA : image et vidéo en aperçu, son lisible, autre fichier à enregistrer. Le contenu est relu
// du disque à l'affichage (jamais gardé dans la conversation) ; un refus ou un fichier disparu s'affiche en clair.
function SentFile({ folder, file }: { folder: string; file: SentRef }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(false);

  useEffect(() => {
    let alive = true;
    setLoaded(null);
    setError(null);
    readSentFile(folder, file.path)
      .then(data => { if (alive) setLoaded({ dataUrl: data.dataUrl, mime: data.mime, size: data.size }); })
      .catch((e: unknown) => { if (alive) setError(e instanceof Error ? e.message : 'fichier illisible'); });
    return () => { alive = false; };
  }, [folder, file.path]);

  const frame = { border: '1px solid #3a3a3a', background: '#111' };
  if (error) {
    return <div data-testid="oa-sent-error" className="rounded-lg px-3 py-2 text-[11px]" style={{ ...frame, color: '#f87171' }}>📎 {file.name} : {error}</div>;
  }
  if (!loaded) {
    return <div data-testid="oa-sent-loading" className="rounded-lg px-3 py-2 text-[11px]" style={{ ...frame, color: '#888' }}>📎 {file.name} — chargement…</div>;
  }
  return (
    <figure data-testid="oa-sent-file" data-kind={file.kind} className="m-0 flex max-w-full flex-col gap-1">
      {file.kind === 'image' && (
        <>
          <img
            data-testid="oa-sent-image"
            src={loaded.dataUrl}
            alt={file.name}
            title={`${file.name} — cliquer pour agrandir`}
            onClick={() => setZoom(true)}
            className="block cursor-zoom-in rounded-lg object-contain"
            style={{ ...frame, maxWidth: 420, maxHeight: 300 }}
          />
          {zoom && <ImageLightbox src={loaded.dataUrl} name={file.name} onClose={() => setZoom(false)} />}
        </>
      )}
      {file.kind === 'video' && <video data-testid="oa-sent-video" src={loaded.dataUrl} controls preload="metadata" className="block rounded-lg" style={{ ...frame, maxWidth: 480, maxHeight: 320 }} />}
      {file.kind === 'audio' && <audio data-testid="oa-sent-audio" src={loaded.dataUrl} controls preload="metadata" className="block" />}
      <figcaption className="flex items-center gap-2 text-[10px]" style={{ color: '#888' }}>
        <span className="truncate" title={file.path}>{file.kind === 'file' ? '📎 ' : ''}{file.name} · {size(loaded.size)}</span>
        <a data-testid="oa-sent-download" href={loaded.dataUrl} download={file.name} className="shrink-0 underline hover:text-white">Enregistrer</a>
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
