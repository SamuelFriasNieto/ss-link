// Con el juego abierto Azahar impide salir, también si falla la carga o un paso del plan.
export async function play<S extends { dispose(): void } | null>(
  emu: { unload(): void },
  start: () => S,
  run: (session: S) => Promise<void>,
): Promise<void> {
  try {
    const session = start();
    try {
      await run(session);
    } finally {
      session?.dispose();
    }
  } finally {
    emu.unload();
  }
}
