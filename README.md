# NightWatch

NightWatch is an overnight repository patrol agent built for the Night Shift hackathon. It patrols configured GitHub repositories every 15 minutes, performing deterministic scans (new/updated issues & PRs, stale PRs, dependency drift vs npm registry), using Omega AI agents for finding classification and morning report generation, and saving atomic checkpoints to disk so it resumes cleanly if interrupted.

## Architecture

- **Deterministic Scanner (`src/scan.mjs`)**: Fetches GitHub repository activity and package.json dependency drift, classifying issues and PRs by keyword/label rules.
- **Omega AI Agents (`src/agents.mjs`)**: Uses `@future-agi/omega-core` agents (`patrolAgent` and `reporterAgent`) powered by LLM models to analyze triage data and synthesize morning reports. Includes robust fallback handling to rule-based template generation if model calls fail.
- **State Management (`src/state.mjs`)**: Atomic checkpoint saving via tmp + rename and round history logging (`JSONL`).
- **Main Loop (`src/run.mjs`)**: Orchestrates the patrol schedule, handles SIGTERM/SIGINT gracefully, and supports `--once` for single-run checks.

## Quickstart

1. Install dependencies:
   ```bash
   npm install
   ```
2. Run tests:
   ```bash
   npm test
   ```
3. Run a single patrol round:
   ```bash
   npm run once
   ```
4. Start continuous monitoring:
   ```bash
   npm start
   ```

## Configuration (Environment Variables)

| Variable | Description | Default |
| :--- | :--- | :--- |
| `WATCH_REPOS` | Comma-separated list of repos | `future-agi/omega,sonarsource/sonar-scanner-cli` |
| `INTERVAL_MIN` | Minutes between patrol rounds | `15` |
| `STATE_DIR` | Directory for checkpoints and history | `./state` |
| `REPORT_DIR` | Directory for morning markdown reports | `./reports` |
| `OMEGA_BASE_URL` | Omega model provider base URL | `http://127.0.0.1:8791/v1beta/openai` |
| `OMEGA_MODEL` | Model identifier | `gemini-3.5-flash-lite` |
| `OMEGA_API_KEY` | API key | `dummy` |
| `GITHUB_TOKEN` | Optional GitHub personal access token | `""` |

## How the Unattended Run Works

NightWatch persists checkpoints to disk (`state/checkpoint.json`) after every round using atomic file replacement (write to temp file then rename). If interrupted or stopped via SIGINT/SIGTERM, it saves state and resumes cleanly from the last recorded round upon restart.

## Built with

- **Tirion** as the primary build tool: the codebase (scanner, Omega agent
  wiring, state, loop, tests) was written and iterated through Tirion
  headless sessions against a written spec.
- **Omega** (`@future-agi/omega-core`) runs the two agents: `patrolAgent`
  triages scan findings with tools, `reporterAgent` writes and saves the
  morning report with a tool.
- **SonarQube Cloud** quality gate via `sonar-project.properties`.
  Project dashboard:
  https://sonarcloud.io/project/overview?id=BTCCNNFT_nightwatch-agent
  (Automatic Analysis runs on every push to the default branch.)

## Run status

The unattended patrol loop runs every 15 minutes. Live state
(`state/checkpoint.json`, `state/rounds.jsonl`) and generated morning
reports are written locally at runtime and intentionally not committed;
the repository contains the code, tests, and configuration needed to
reproduce the run from a clean checkout.

## Pull the plug

Kill the process at any point (`Ctrl-C`, `kill`, machine restart). The
checkpoint in `state/checkpoint.json` and the append-only
`state/rounds.jsonl` survive; on restart NightWatch logs its resume point
(round count, last round time) and continues from the next round. No round
is ever replayed or fabricated: every JSONL line is written by a round that
actually ran, with its real timestamp and counts.

## Demo outline (3 minutes)

1. Tirion session building/fixing the project from the spec.
2. SonarQube Cloud project page: quality gate status.
3. `npm run once`: one live patrol round, Omega agents triaging real PRs,
   morning report file appearing.
4. Pull the plug mid-loop, restart, show resume log + rounds.jsonl history.
