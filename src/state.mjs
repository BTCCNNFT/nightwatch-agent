import fs from "node:fs/promises";
import path from "node:path";
import { config } from "./config.mjs";

const STATE_FILE = path.join(config.stateDir, "checkpoint.json");
const ROUNDS_FILE = path.join(config.stateDir, "rounds.jsonl");

export async function loadCheckpoint() {
  try {
    const data = await fs.readFile(STATE_FILE, "utf8");
    return JSON.parse(data);
  } catch {
    return {
      lastRoundAt: null,
      roundCount: 0,
      seen: {},
      history: []
    };
  }
}

export async function saveCheckpoint(state) {
  await fs.mkdir(config.stateDir, { recursive: true });
  const tmpFile = `${STATE_FILE}.${Math.random().toString(36).slice(2)}.tmp`;
  const content = JSON.stringify(state, null, 2);
  await fs.writeFile(tmpFile, content, "utf8");
  await fs.rename(tmpFile, STATE_FILE);
}

export async function appendRoundLog(roundSummary) {
  await fs.mkdir(config.stateDir, { recursive: true });
  const line = JSON.stringify(roundSummary) + "\n";
  await fs.appendFile(ROUNDS_FILE, line, "utf8");
}
