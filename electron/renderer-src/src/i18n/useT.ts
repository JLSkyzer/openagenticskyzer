import { useSyncExternalStore } from 'react';
import { getLanguage, onLanguageChange, resolveLanguage, setLanguage, t, type Language, type LanguageSetting } from '../../../core/i18n/index.mts';
import { getGlobalSettings, saveGlobalSettings } from '../ipc/bridge';

/** `t` for a component: the component is redrawn when the language changes (no remount, so no state is lost). */
export function useT(): typeof t {
  useSyncExternalStore(onLanguageChange, getLanguage);
  return t;
}

export function useLanguage(): Language {
  return useSyncExternalStore(onLanguageChange, getLanguage);
}

function apply(setting: unknown): void {
  setLanguage(resolveLanguage(setting, navigator.language));
}

/** Reads the saved `language` setting once at startup (French if the worker cannot answer yet). */
export async function loadLanguage(): Promise<LanguageSetting> {
  try {
    const settings = await getGlobalSettings();
    apply(settings.language);
    return settings.language === 'fr' || settings.language === 'en' ? settings.language : 'auto';
  } catch { return 'auto'; }
}

/** Saves the choice, then applies it here (the worker applies it on its side when it saves). */
export async function chooseLanguage(setting: LanguageSetting): Promise<void> {
  await saveGlobalSettings({ language: setting });
  apply(setting);
}
