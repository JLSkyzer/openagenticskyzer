import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { getGlobalSettings, saveGlobalSettings } from '../ipc/bridge';
import { applyAndSave } from './theme-save';
import './theme.css';

type ThemeName = 'dark' | 'light';

// Matches theme.py::_HEX_COLOR / _DEFAULT_ACCENT exactly.
const ACCENT_HEX = /^#[0-9a-fA-F]{6}$/;
const DEFAULT_ACCENT = '#3b82f6';

interface ThemeState {
  theme: ThemeName;
  accent: string;
  /** Resolve with null once saved, or with the reason the save was refused (the change is then undone). */
  setTheme(theme: ThemeName): Promise<string | null>;
  setAccent(accent: string): Promise<string | null>;
  reload(): Promise<void>;
}

const ThemeContext = createContext<ThemeState | null>(null);

function applyToDocument(theme: ThemeName, accent: string) {
  document.documentElement.setAttribute('data-theme', theme);
  document.documentElement.style.setProperty('--accent', ACCENT_HEX.test(accent) ? accent : DEFAULT_ACCENT);
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeName>('dark');
  const [accent, setAccentState] = useState(DEFAULT_ACCENT);
  // `latest`: what is on screen now; `saved`: what the worker last accepted (or served), where a refusal goes back.
  const latest = useRef<{ theme: ThemeName; accent: string }>({ theme: 'dark', accent: DEFAULT_ACCENT });
  const saved = useRef<{ theme: ThemeName; accent: string }>({ theme: 'dark', accent: DEFAULT_ACCENT });

  // (Re)load the persisted theme — global-settings is already served by
  // worker.mjs/SettingsService. Also used after the global settings were reset.
  const reload = useCallback(async () => {
    try {
      const settings = await getGlobalSettings();
      const nextTheme: ThemeName = settings.theme === 'light' ? 'light' : 'dark';
      const nextAccent = ACCENT_HEX.test(settings.accent_color) ? settings.accent_color : DEFAULT_ACCENT;
      setThemeState(nextTheme);
      setAccentState(nextAccent);
      applyToDocument(nextTheme, nextAccent);
      latest.current = { theme: nextTheme, accent: nextAccent };
      saved.current = { theme: nextTheme, accent: nextAccent };
    } catch {
      // Keep the dark/default-accent initial state — no settings backend available
      // yet is not a reason to crash with an unhandled rejection.
      applyToDocument('dark', DEFAULT_ACCENT);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  // A change is shown at once; a refused save (after a data-folder move) goes back to the last saved value and
  // resolves with the reason, for the Appearance tab to show (theme-save.ts). Never an unhandled rejection.
  const setTheme = useCallback(
    (next: ThemeName) => applyAndSave(next, {
      apply: value => {
        setThemeState(value);
        applyToDocument(value, latest.current.accent);
        latest.current = { ...latest.current, theme: value };
      },
      save: value => saveGlobalSettings({ theme: value }),
      saved: () => saved.current.theme,
      onSaved: value => { saved.current = { ...saved.current, theme: value }; },
    }),
    [],
  );

  const setAccent = useCallback(
    (next: string) => {
      if (!ACCENT_HEX.test(next)) return Promise.resolve(null);
      return applyAndSave(next, {
        apply: value => {
          setAccentState(value);
          applyToDocument(latest.current.theme, value);
          latest.current = { ...latest.current, accent: value };
        },
        save: value => saveGlobalSettings({ accent_color: value }),
        saved: () => saved.current.accent,
        onSaved: value => { saved.current = { ...saved.current, accent: value }; },
      });
    },
    [],
  );

  return <ThemeContext.Provider value={{ theme, accent, setTheme, setAccent, reload }}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeState {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme doit être utilisé à l’intérieur de ThemeProvider');
  return ctx;
}
