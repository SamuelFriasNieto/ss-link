// Electron antepone el canal IPC al mensaje que envía el proceso principal.
export function romError(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  return message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '');
}
