// Next.js ejecuta register() una vez al arrancar el servidor: si falta o es inválida
// una variable obligatoria, el arranque falla con un mensaje claro (F1-02).
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { getEnv, EnvValidationError } = await import("@/core/env");
  try {
    getEnv();
  } catch (err) {
    if (err instanceof EnvValidationError) {
      console.error(`\n[MY LIFE OS] ${err.message}\n`);
      process.exit(1);
    }
    throw err;
  }

  // D-032. El `if` con NEXT_RUNTIME literal permite a Next quitar este import del bundle edge.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { initSetupToken } = await import("./instrumentation-node");
    await initSetupToken();
  }
}
