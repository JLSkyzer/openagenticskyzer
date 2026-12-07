import { useState } from 'react';
import { useTheme } from '../../theme/ThemeProvider';
import { useT } from '../../i18n/useT';
import { Group, Row, Section } from './parts';

// Mirrors settings.py's Apparence tab: two theme buttons and a color input. Both apply
// immediately and persist through ThemeProvider (no need to press Enregistrer), exactly
// like the NiceGUI original (_set_theme / normalize_accent write straight away).
// A refused save (after a data-folder move) is undone by ThemeProvider; its reason is shown
// here, on one line, rather than one toast per step of the accent picker.
export function AppearanceTab() {
  const t = useT();
  const { theme, accent, setTheme, setAccent } = useTheme();
  const [refusal, setRefusal] = useState<string | null>(null);
  const themeButton = (id: string, name: 'dark' | 'light', label: string) => (
    <button
      id={id}
      onClick={() => { void setTheme(name).then(setRefusal); }}
      className="rounded-lg px-3 py-1.5 text-xs"
      style={{
        background: theme === name ? 'var(--accent)' : '#1f2937',
        color: theme === name ? '#fff' : '#d1d5db',
        border: 'none',
        cursor: 'pointer',
      }}
    >
      {label}
    </button>
  );

  return (
    <div className="flex flex-col gap-5">
      <div>
        <Section title={t('set.app.title')} badge="GLOBAL" />
        <Group>
          <Row label={t('set.app.theme')} hint={t('set.app.themeHint')}>
            <div className="flex gap-2">
              {themeButton('oa-theme-dark-btn', 'dark', t('set.app.dark'))}
              {themeButton('oa-theme-light-btn', 'light', t('set.app.light'))}
            </div>
          </Row>
          <Row label={t('set.app.accent')} hint={t('set.app.accentHint')} last>
            <input
              id="oa-accent-input"
              type="color"
              value={accent}
              onChange={event => { void setAccent(event.target.value).then(setRefusal); }}
              className="h-7 w-12 cursor-pointer rounded border-0 bg-transparent p-0"
            />
          </Row>
        </Group>
        {refusal && (
          <p data-testid="oa-appearance-refused" role="alert" className="mt-2 text-xs" style={{ color: '#f87171' }}>
            {t('set.app.refused', { reason: refusal })}
          </p>
        )}
      </div>
    </div>
  );
}
