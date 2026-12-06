import { useCallback, useEffect, useRef, useState } from 'react';
import { MAX_SECONDS, recordMic, type MicDeps, type Recorder } from '../audio/mic-recorder';
import { savedMic } from '../audio/mic-device';
import { transcribeMic } from '../ipc/bridge';

/** The real browser, handed to the recorder (tests give it a fake one). */
export function browserMic(): MicDeps {
  return {
    getUserMedia: constraints => navigator.mediaDevices.getUserMedia(constraints),
    createContext: () => new AudioContext(),
    createWorkletNode: context => new AudioWorkletNode(context as unknown as AudioContext, 'mic-tap') as never,
    setTimer: (callback, ms) => window.setTimeout(callback, ms),
    clearTimer: handle => window.clearTimeout(handle as number),
  };
}

export type MicState = 'idle' | 'recording' | 'transcribing' | 'error';

const mmss = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/**
 * The microphone of the input bar. A click records (red dot, length, level); a second click, or the end of the 5 minutes,
 * stops and transcribes; Escape cancels. The text obtained goes to `onText` (the bar appends it to the box): it is never
 * sent. An error is shown as it is, never as silence.
 */
export function MicButton({ folder, disabled, onText }: { folder: string | null; disabled?: boolean; onText(text: string): void }) {
  const [state, setState] = useState<MicState>('idle');
  const [seconds, setSeconds] = useState(0);
  const [level, setLevel] = useState(0);
  const [message, setMessage] = useState('');
  const recorder = useRef<Recorder | null>(null);
  const ticker = useRef<number | null>(null);
  const mounted = useRef(true);

  const stopTicker = () => { if (ticker.current !== null) { window.clearInterval(ticker.current); ticker.current = null; } };

  const transcribe = useCallback(async (wav: Uint8Array) => {
    if (!folder) { setState('error'); setMessage('Ouvre d’abord un dossier de projet.'); return; }
    setState('transcribing');
    try {
      const { text } = await transcribeMic(folder, wav);
      if (!mounted.current) return;
      if (text.trim()) onText(text.trim());
      setState('idle');
    } catch (error) {
      if (!mounted.current) return;
      setState('error');
      setMessage(error instanceof Error ? error.message : String(error));
    }
  }, [folder, onText]);

  const finish = useCallback(async () => {
    const current = recorder.current;
    if (!current) return;
    recorder.current = null;
    stopTicker();
    setLevel(0);
    try { await transcribe(await current.stop()); }
    catch (error) { if (mounted.current) { setState('error'); setMessage(error instanceof Error ? error.message : String(error)); } }
  }, [transcribe]);

  const cancel = useCallback(() => {
    recorder.current?.cancel();
    recorder.current = null;
    stopTicker();
    setLevel(0);
    setState('idle');
  }, []);

  const start = async () => {
    setMessage('');
    try {
      const started = await recordMic(browserMic(), { onLevel: setLevel, deviceId: savedMic(window.localStorage) });
      if (!mounted.current) { started.cancel(); return; }
      recorder.current = started;
      setSeconds(0);
      setState('recording');
      ticker.current = window.setInterval(() => setSeconds(value => Math.min(value + 1, MAX_SECONDS)), 1000);
      // The 5 minutes reached by themselves: what was said is transcribed, not lost.
      void started.limit.then(wav => { if (wav && recorder.current === started) { recorder.current = null; stopTicker(); setLevel(0); void transcribe(wav); } });
    } catch (error) {
      setState('error');
      setMessage(error instanceof Error ? error.message : String(error));
    }
  };

  // Escape cancels a recording in progress (and only then: it is left alone otherwise).
  useEffect(() => {
    if (state !== 'recording') return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.stopPropagation(); cancel(); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [state, cancel]);

  // Leaving the page (a folder change, the app closing) releases the microphone.
  useEffect(() => () => { mounted.current = false; recorder.current?.cancel(); stopTicker(); }, []);

  const click = () => {
    if (state === 'recording') void finish();
    else if (state === 'idle' || state === 'error') void start();
  };
  const title = state === 'recording' ? 'Arrêter et transcrire (Échap : annuler)'
    : state === 'transcribing' ? 'Transcription en cours…'
      : state === 'error' ? `${message} — cliquer pour réessayer`
        : 'Dicter avec le micro';
  return (
    <>
      <button
        id="oa-mic-btn"
        type="button"
        data-testid="oa-mic-btn"
        data-state={state}
        title={title}
        aria-label={title}
        disabled={disabled || state === 'transcribing'}
        onClick={click}
        className="flex h-10 shrink-0 items-center justify-center gap-1 rounded-lg px-2 text-sm text-gray-300"
        style={{ background: state === 'recording' ? '#7f1d1d' : '#111827', border: `1px solid ${state === 'error' ? '#b91c1c' : '#374151'}`, cursor: state === 'transcribing' ? 'wait' : 'pointer' }}
      >
        {state === 'recording' ? (
          <>
            <span aria-hidden style={{ width: 8, height: 8, borderRadius: 4, background: '#ef4444', opacity: 0.45 + level * 0.55 }} />
            <span data-testid="oa-mic-time" className="text-[11px] tabular-nums">{mmss(seconds)}</span>
          </>
        ) : state === 'transcribing' ? '⏳' : '🎙️'}
      </button>
      {state === 'error' && message && (
        <span data-testid="oa-mic-error" role="alert" className="max-w-[18rem] self-center text-[11px] text-red-400">{message}</span>
      )}
    </>
  );
}
