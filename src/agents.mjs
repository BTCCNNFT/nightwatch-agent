import fs from "node:fs/promises";
import path from "node:path";
import { agent, runAgent, tool, chatCompletionsModel } from "@future-agi/omega-core";
import { config } from "./config.mjs";
import { fetchRepoActivity, checkDependencyDrift } from "./scan.mjs";

  export async function scanAll(sinceMap = {}, isFirstRoundNoCheckpoint = false) {
  const results = [];
  const defaultSince = isFirstRoundNoCheckpoint ? new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString() : null;
  for (const repo of config.watchRepos) {
    const since = sinceMap[repo] || defaultSince;
    const activity = await fetchRepoActivity(repo, since);
    const drift = await checkDependencyDrift(repo);
    results.push({
      repo,
      activity,
      dependencyDrift: drift
    });
  }
  return results;
}

export async function runRound(state) {
  const now = new Date().toISOString();
  const roundNumber = (state.roundCount || 0) + 1;
  const isFirstRoundNoCheckpoint = roundNumber === 1 && !state.lastRoundAt && (!state.history || state.history.length === 0);
  const scanData = await scanAll(state.seen || {}, isFirstRoundNoCheckpoint);

  const provider = chatCompletionsModel({
    id: "nightwatch-llm",
    baseUrl: config.omegaBaseUrl,
    apiKey: config.omegaApiKey,
    model: config.omegaModel
  });

  const scanNowTool = tool({
    name: "scan_now",
    description: "Scan watched repositories for new issues, PRs, and dependency drift.",
    inputSchema: {},
    execute: async () => scanData
  });

  const readCheckpointTool = tool({
    name: "read_checkpoint",
    description: "Read current checkpoint state.",
    inputSchema: {},
    execute: async () => state
  });

  const reportDir = config.reportDir;
  await fs.mkdir(reportDir, { recursive: true });
  const dateStr = now.slice(0, 10);
  const reportPath = path.join(reportDir, `${dateStr}.md`);

  const saveReportTool = tool({
    name: "save_report",
    description: "Save morning report markdown.",
    inputSchema: {
      type: "object",
      properties: {
        markdown: { type: "string" }
      },
      required: ["markdown"]
    },
    execute: async ({ markdown }) => {
      await fs.writeFile(reportPath, markdown, "utf8");
      return { success: true, path: reportPath };
    }
  });

  let triageResult = null;
  let fallback = false;
  let fallbackError = null;
  let usage = null;

  try {
    const patrolAgent = agent({
      name: "patrolAgent",
      model: "nightwatch-llm",
      instructions: "You are NightWatch Patrol Agent. Analyze the scan results from the scan_now tool, rank findings by severity (critical, high, normal), and summarize key issues and dependency drifts.",
      tools: [scanNowTool, readCheckpointTool]
    });

    const reporterAgent = agent({
      name: "reporterAgent",
      model: "nightwatch-llm",
      instructions: "You are NightWatch Reporter Agent. Given the patrol analysis, write a concise and professional morning report in markdown format and use save_report to save it.",
      tools: [saveReportTool]
    });

    // Run patrol
    const patrolRes = await runAgent(patrolAgent, "Patrol all watched repos and analyze findings.", {
      providers: [provider],
      maxSteps: 5
    });
    triageResult = patrolRes.content;
    usage = patrolRes.usage;

    // Run reporter
    await runAgent(reporterAgent, `Write morning report based on triage analysis: ${JSON.stringify(triageResult)}`, {
      providers: [provider],
      maxSteps: 3
    });
  } catch (err) {
    fallback = true;
    fallbackError = err.message;
    triageResult = { error: err.message, scanData };
    // Fallback template report
    const markdown = generateFallbackMarkdown(scanData);
    await fs.writeFile(reportPath, markdown, "utf8");
  }

  // Update state seen timestamps
  const newSeen = { ...(state.seen || {}) };
  for (const item of scanData) {
    newSeen[item.repo] = now;
  }

  const counts = {
    repos: scanData.length,
    newIssues: scanData.reduce((acc, r) => acc + (r.activity.newIssues?.length || 0), 0),
    newPrs: scanData.reduce((acc, r) => acc + (r.activity.newPrs?.length || 0), 0),
    stalePrs: scanData.reduce((acc, r) => acc + (r.activity.stalePrs?.length || 0), 0),
    drifts: scanData.reduce((acc, r) => acc + (r.dependencyDrift?.length || 0), 0)
  };

  return {
    ts: now,
    round: roundNumber,
    repos: config.watchRepos,
    counts,
    fallback,
    fallbackError,
    reportPath,
    triageResult,
    usage,
    newSeen
  };
}

function generateFallbackMarkdown(scanData) {
  let md = `# NightWatch Morning Report\n\nGenerated: ${new Date().toISOString()}\n\n`;
  for (const r of scanData) {
    md += `## Repository: ${r.repo}\n\n`;
    if (r.activity.error) {
      md += `*Activity scan error: ${r.activity.error}*\n\n`;
    } else {
      md += `- **New Issues**: ${r.activity.newIssues.length}\n`;
      md += `- **New PRs**: ${r.activity.newPrs.length}\n`;
      md += `- **Stale PRs (>14d)**: ${r.activity.stalePrs.length}\n`;
    }
    if (r.dependencyDrift) {
      md += `- **Dependency Drifts**: ${r.dependencyDrift.length}\n`;
      for (const d of r.dependencyDrift) {
        md += `  - \`${d.name}\`: range \`${d.range}\` -> latest \`${d.latest}\`\n`;
      }
    }
    md += `\n`;
  }
  return md;
}
