import { useCallback, useEffect, useRef, useState } from 'react';
import { Modal } from './settings/Modal';

type Tool = 'pen' | 'marker' | 'rect' | 'ellipse' | 'arrow';
interface Point { x: number; y: number }
interface Stroke { tool: Tool; color: string; width: number; points: Point[] }

const TOOLS: Array<{ id: Tool; label: string; icon: string }> = [
  { id: 'pen', label: 'Crayon', icon: '✏️' },
  { id: 'marker', label: 'Feutre', icon: '🖍️' },
  { id: 'rect', label: 'Rectangle', icon: '▭' },
  { id: 'ellipse', label: 'Cercle', icon: '◯' },
  { id: 'arrow', label: 'Flèche', icon: '➜' },
];
const COLORS = ['#ef4444', '#f59e0b', '#22c55e', '#3b82f6', '#a855f7', '#ffffff', '#000000'];

/** Dessine un tracé sur le contexte (coordonnées de l'image réelle). Exporté pour les tests. */
export function drawStroke(ctx: CanvasRenderingContext2D, stroke: Stroke): void {
  const { tool, color, points } = stroke;
  if (points.length === 0) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = tool === 'marker' ? stroke.width * 3 : stroke.width;
  if (tool === 'marker') ctx.globalAlpha = 0.4;
  const first = points[0];
  const last = points[points.length - 1];
  ctx.beginPath();
  if (tool === 'pen' || tool === 'marker') {
    ctx.moveTo(first.x, first.y);
    if (points.length === 1) ctx.lineTo(first.x + 0.01, first.y);
    for (const point of points.slice(1)) ctx.lineTo(point.x, point.y);
    ctx.stroke();
  } else if (tool === 'rect') {
    ctx.strokeRect(first.x, first.y, last.x - first.x, last.y - first.y);
  } else if (tool === 'ellipse') {
    ctx.ellipse((first.x + last.x) / 2, (first.y + last.y) / 2, Math.abs(last.x - first.x) / 2, Math.abs(last.y - first.y) / 2, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    const angle = Math.atan2(last.y - first.y, last.x - first.x);
    const head = Math.max(12, stroke.width * 4);
    ctx.moveTo(first.x, first.y);
    ctx.lineTo(last.x, last.y);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(last.x, last.y);
    ctx.lineTo(last.x - head * Math.cos(angle - Math.PI / 6), last.y - head * Math.sin(angle - Math.PI / 6));
    ctx.lineTo(last.x - head * Math.cos(angle + Math.PI / 6), last.y - head * Math.sin(angle + Math.PI / 6));
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

// Modifier une image jointe avant l'envoi : on dessine par-dessus (pointer une info), puis « Appliquer » remplace
// la pièce jointe par un PNG. Annuler/Effacer ne touchent que les tracés, l'image d'origine reste intacte tant qu'on n'applique pas.
export function ImageEditor({ src, name, onApply, onClose }: { src: string; name: string; onApply(dataUrl: string): void; onClose(): void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [current, setCurrent] = useState<Stroke | null>(null);
  const [tool, setTool] = useState<Tool>('pen');
  const [color, setColor] = useState(COLORS[0]);
  const [size, setSize] = useState(4);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const image = new Image();
    image.onload = () => {
      imageRef.current = image;
      setLoaded(true);
    };
    image.onerror = () => setFailed(true);
    image.src = src;
  }, [src]);

  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    const image = imageRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !image || !ctx) return;
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    ctx.drawImage(image, 0, 0);
    for (const stroke of strokes) drawStroke(ctx, stroke);
    if (current) drawStroke(ctx, current);
  }, [strokes, current]);

  useEffect(() => { if (loaded) redraw(); }, [loaded, redraw]);

  const toImagePoint = (event: React.PointerEvent<HTMLCanvasElement>): Point => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * canvas.width,
      y: ((event.clientY - rect.top) / rect.height) * canvas.height,
    };
  };
  // L'épaisseur choisie est en pixels d'écran : on la convertit pour qu'elle reste lisible sur une grande image.
  const imageWidth = () => {
    const canvas = canvasRef.current;
    if (!canvas) return size;
    const rect = canvas.getBoundingClientRect();
    return size * (canvas.width / Math.max(1, rect.width));
  };

  const onDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    setCurrent({ tool, color, width: imageWidth(), points: [toImagePoint(event)] });
  };
  const onMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    setCurrent(stroke => {
      if (!stroke) return stroke;
      const point = toImagePoint(event);
      const points = stroke.tool === 'pen' || stroke.tool === 'marker' ? [...stroke.points, point] : [stroke.points[0], point];
      return { ...stroke, points };
    });
  };
  const onUp = () => {
    if (current) setStrokes(list => [...list, current]);
    setCurrent(null);
  };

  const apply = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    onApply(canvas.toDataURL('image/png'));
  };

  const button = (active: boolean) => ({
    background: active ? '#4c1d95' : '#1f1f1f',
    border: active ? '1px solid #a855f7' : '1px solid #333',
  });

  return (
    <Modal onClose={onClose} width={1100}>
      <div data-testid="oa-image-editor" className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-xs" style={{ color: '#aaa' }} title={name}>Modifier {name}</span>
          <button type="button" aria-label="Fermer l’éditeur" title="Fermer sans appliquer" onClick={onClose} className="h-6 w-6 rounded bg-gray-800 text-xs text-gray-300 hover:text-white">✕</button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {TOOLS.map(item => (
            <button
              key={item.id}
              type="button"
              data-testid={`oa-editor-tool-${item.id}`}
              data-active={tool === item.id}
              title={item.label}
              aria-label={item.label}
              onClick={() => setTool(item.id)}
              className="h-8 w-8 rounded text-sm"
              style={button(tool === item.id)}
            >
              {item.icon}
            </button>
          ))}
          <span className="mx-1 h-6 w-px" style={{ background: '#333' }} />
          {COLORS.map(value => (
            <button
              key={value}
              type="button"
              data-testid="oa-editor-color"
              data-color={value}
              title={value}
              aria-label={`Couleur ${value}`}
              onClick={() => setColor(value)}
              className="h-6 w-6 rounded-full"
              style={{ background: value, border: color === value ? '2px solid #fff' : '1px solid #555' }}
            />
          ))}
          <label className="ml-2 flex items-center gap-1 text-[10px]" style={{ color: '#aaa' }}>
            Épaisseur
            <input type="range" min={2} max={20} value={size} onChange={event => setSize(Number(event.target.value))} aria-label="Épaisseur du trait" />
          </label>
          <span className="flex-1" />
          <button type="button" data-testid="oa-editor-undo" disabled={strokes.length === 0} onClick={() => setStrokes(list => list.slice(0, -1))} className="rounded px-2 py-1 text-xs disabled:opacity-40" style={button(false)}>↶ Annuler</button>
          <button type="button" data-testid="oa-editor-clear" disabled={strokes.length === 0} onClick={() => setStrokes([])} className="rounded px-2 py-1 text-xs disabled:opacity-40" style={button(false)}>Tout effacer</button>
        </div>
        <div className="flex justify-center overflow-auto rounded" style={{ background: '#000', maxHeight: '60vh' }}>
          {failed ? (
            <span className="p-6 text-xs" style={{ color: '#f87171' }}>Impossible de charger cette image.</span>
          ) : (
            <canvas
              ref={canvasRef}
              data-testid="oa-editor-canvas"
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
              className="block max-h-[60vh] max-w-full cursor-crosshair object-contain"
              style={{ touchAction: 'none' }}
            />
          )}
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded px-3 py-1.5 text-xs" style={button(false)}>Annuler</button>
          <button type="button" data-testid="oa-editor-apply" disabled={!loaded} onClick={apply} className="rounded px-3 py-1.5 text-xs text-white disabled:opacity-40" style={{ background: '#7c3aed' }}>Appliquer</button>
        </div>
      </div>
    </Modal>
  );
}
