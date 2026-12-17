export const config = {
  watchRepos: (process.env.WATCH_REPOS || "future-agi/omega,sonarsource/sonar-scanner-cli").split(",").map(s => s.trim()).filter(Boolean),
  intervalMin: parseInt(process.env.INTERVAL_MIN || "15", 10),
  stateDir: process.env.STATE_DIR || "./state",
  reportDir: process.env.REPORT_DIR || "./reports",
  omegaBaseUrl: process.env.OMEGA_BASE_URL || "http://127.0.0.1:8791/v1beta/openai",
  omegaModel: process.env.OMEGA_MODEL || "gemini-3.5-flash-lite",
  omegaApiKey: process.env.OMEGA_API_KEY || "dummy",
  githubToken: process.env.GITHUB_TOKEN || ""
};
