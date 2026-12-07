import type { HooksFileStatus } from '../../ipc/bridge';
import { t } from '../../../../core/i18n/index.mts';

// What Réglages › Permissions says of each hooks file (core/hooks.mts): its origin, its state, in French.
export interface HooksFileView { title: string; state: 'ok' | 'pending' | 'invalid'; stateLabel: string; hooks: HooksFileStatus['hooks'] }

export function hooksFileView(file: HooksFileStatus): HooksFileView {
  const title = file.scope === 'global' ? t('hook.global') : t('hook.project');
  if (file.error) return { title, state: 'invalid', stateLabel: t('hook.refused', { error: file.error }), hooks: [] };
  if (file.scope === 'projet' && !file.approved) {
    return { title, state: 'pending', stateLabel: t('hook.pending'), hooks: file.hooks };
  }
  return { title, state: 'ok', stateLabel: file.hooks.length ? t('hook.active') : t('hook.none'), hooks: file.hooks };
}

export function hooksEmptyText(files: readonly HooksFileStatus[]): string | null {
  return files.length ? null : t('hook.noFile');
}
