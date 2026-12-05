// Electron prefixes a rejected IPC call with "Error invoking remote method '…': Error: " —
// strip it so the user sees the backend's own message. The bridge (bridge.ts::request) already applies it to every
// refusal; calling it again on a clean message changes nothing, so the callers that still do are harmless.
export function cleanIpcError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  return raw.replace(/^Error invoking remote method '[^']*': (Error: )?/, '');
}
