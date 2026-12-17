import { config } from "./config.mjs";
import { loadCheckpoint, saveCheckpoint, appendRoundLog } from "./state.mjs";
import { runRound } from "./agents.mjs";

async function main() {
  const args = process.argv.slice(2);
  const isOnce = args.includes("--once");

  const state = await loadCheckpoint();
  console.log(`[NightWatch] Starting up. Resume info: roundCount=${state.roundCount || 0}, lastRoundAt=${state.lastRoundAt || "none"}`);

  let shuttingDown = false;

  async function executeRound() {
    if (shuttingDown) return;
    try {
      console.log(`[NightWatch] Starting round ${(state.roundCount || 0) + 1}...`);
      const roundResult = await runRound(state);
      state.roundCount = roundResult.round;
      state.lastRoundAt = roundResult.ts;
      state.seen = roundResult.newSeen;
      state.history = [...(state.history || []), { round: roundResult.round, ts: roundResult.ts, counts: roundResult.counts }].slice(-50);

      await saveCheckpoint(state);
      await appendRoundLog({
        ts: roundResult.ts,
        round: roundResult.round,
        repos: roundResult.repos,
        counts: roundResult.counts,
        fallback: roundResult.fallback,
        fallbackError: roundResult.fallbackError || null,
        reportPath: roundResult.reportPath
      });

      console.log(`[NightWatch] Round ${roundResult.round} completed. Counts: ${JSON.stringify(roundResult.counts)}. Fallback: ${roundResult.fallback}. Report: ${roundResult.reportPath}`);
    } catch (err) {
      console.error(`[NightWatch] Error in round:`, err);
    }
  }

  process.on("SIGTERM", async () => {
    shuttingDown = true;
    console.log(`[NightWatch] SIGTERM received. Saving checkpoint and exiting.`);
    await saveCheckpoint(state);
    process.exit(0);
  });

  process.on("SIGINT", async () => {
    shuttingDown = true;
    console.log(`[NightWatch] SIGINT received. Saving checkpoint and exiting.`);
    await saveCheckpoint(state);
    process.exit(0);
  });

  await executeRound();

  if (isOnce) {
    console.log(`[NightWatch] --once completed. Exiting.`);
    process.exit(0);
  }

  const intervalMs = config.intervalMin * 60 * 1000;
  setInterval(executeRound, intervalMs);
}

main().catch(err => {
  console.error("Fatal error:", err);
  process.exit(1);
});
