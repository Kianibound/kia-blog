// Keeps the free-tier Neon compute awake while developing locally.
// Run in a terminal while the backend is up:  node keep-neon-warm.mjs
// It hits GET /health/db (a real SELECT 1) every 3 minutes; Neon sleeps
// after ~5 idle minutes, so this removes the ~2s cold start on first use.
// Stop it with Ctrl+C. Nothing is written anywhere.
//
// /health/db is secret-gated: set HEALTH_CHECK_SECRET in this process's env
// to the same value the backend uses; it is sent as the x-health-secret
// header and never logged. Any cron job pinging /health/db must do the same.
const URL =
  process.env.NEST_HEALTH_DB_URL ?? "http://localhost:3000/health/db";
const INTERVAL_MS = 3 * 60 * 1000;
const HEALTH_CHECK_SECRET = process.env.HEALTH_CHECK_SECRET;

if (!HEALTH_CHECK_SECRET) {
  console.error(
    "HEALTH_CHECK_SECRET is not set. /health/db requires it (x-health-secret header); " +
      "set it to the same value as the backend env and run again. Refusing to ping without it.",
  );
  process.exit(1);
}

async function ping() {
  const start = performance.now();
  try {
    const res = await fetch(URL, {
      headers: { "x-health-secret": HEALTH_CHECK_SECRET },
      signal: AbortSignal.timeout(15000),
    });
    const hint =
      res.status === 401
        ? " (unauthorized: HEALTH_CHECK_SECRET does not match the backend value)"
        : "";
    console.log(
      `[${new Date().toLocaleTimeString("fa-IR")}] ${URL} -> ${res.status} in ${Math.round(performance.now() - start)}ms${hint}`,
    );
  } catch (error) {
    console.log(`[${new Date().toLocaleTimeString("fa-IR")}] ${URL} FAILED: ${error.message}`);
  }
}

await ping();
setInterval(ping, INTERVAL_MS);
