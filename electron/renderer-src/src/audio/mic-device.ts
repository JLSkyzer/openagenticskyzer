// The microphone chosen in Réglages › Perception. A device id only means something on this machine, so the choice is kept
// in the page's own storage, not in the project or the global settings. Storage and device list are injected for tests.

export const MIC_DEVICE_KEY = 'oa-mic-device';

export interface MicChoice { id: string; label: string }
export interface DeviceLike { kind: string; deviceId: string; label: string }
export interface StorageLike { getItem(key: string): string | null; setItem(key: string, value: string): void; removeItem(key: string): void }

/** The audio inputs, named. The browser gives no name before the microphone was allowed once: those get « Micro n ». The
 * pseudo-devices « default » and « communications » are left out: « Micro par défaut » stands for the system's choice. */
export function micChoices(devices: DeviceLike[]): { choices: MicChoice[]; named: boolean } {
  const inputs = devices.filter(d => d.kind === 'audioinput' && d.deviceId !== '' && d.deviceId !== 'default' && d.deviceId !== 'communications');
  return { choices: inputs.map((d, i) => ({ id: d.deviceId, label: d.label || `Micro ${i + 1}` })), named: inputs.length > 0 && inputs.every(d => d.label !== '') };
}

/** The saved choice, or null (the system's default microphone). Storage that throws counts as nothing saved. */
export function savedMic(storage: StorageLike): string | null {
  try { return storage.getItem(MIC_DEVICE_KEY) || null; } catch { return null; }
}

/** Saves the choice; null goes back to the default. */
export function saveMic(storage: StorageLike, id: string | null): void {
  try { if (id) storage.setItem(MIC_DEVICE_KEY, id); else storage.removeItem(MIC_DEVICE_KEY); } catch { /* storage unavailable: the default is used */ }
}
