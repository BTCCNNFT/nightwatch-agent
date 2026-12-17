import { config } from "./config.mjs";

export function classifyByRules(items) {
  return items.map(item => {
    const text = `${item.title || ""} ${(item.labels || []).join(" ")}`.toLowerCase();
    let severity = "normal";
    if (
      text.includes("security") ||
      text.includes("cve") ||
      text.includes("crash") ||
      text.includes("data-loss") ||
      text.includes("vulnerability") ||
      text.includes("panic")
    ) {
      severity = "critical";
    } else if (
      text.includes("bug") ||
      text.includes("regression") ||
      text.includes("error") ||
      text.includes("fail") ||
      text.includes("broken")
    ) {
      severity = "high";
    }
    return { ...item, severity };
  });
}

export async function fetchRepoActivity(repo, sinceIso) {
  const headers = {
    "User-Agent": "nightwatch-agent",
    "Accept": "application/vnd.github.v3+json"
  };
  if (config.githubToken) {
    headers["Authorization"] = `token ${config.githubToken}`;
  }

  const url = `https://api.github.com/repos/${repo}/issues?state=open&sort=updated&direction=desc&per_page=30`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);

  try {
    const res = await fetch(url, { headers, signal: controller.signal });
    clearTimeout(timeout);
    if (!res.ok) {
      throw new Error(`GitHub API error ${res.status}: ${res.statusText}`);
    }
    const data = await res.json();
    const sinceDate = sinceIso ? new Date(sinceIso) : new Date(0);
    const now = Date.now();
    const fourteenDaysMs = 14 * 24 * 60 * 60 * 1000;

    const newIssues = [];
    const newPrs = [];
    const stalePrs = [];

    for (const item of data) {
      const updatedAt = item.updated_at;
      const updatedDate = new Date(updatedAt);
      const mapped = {
        number: item.number,
        title: item.title,
        url: item.html_url,
        labels: (item.labels || []).map(l => typeof l === "string" ? l : l.name),
        updatedAt,
        comments: item.comments || 0
      };

      const isPr = !!item.pull_request;

      if (updatedDate > sinceDate) {
        if (isPr) {
          newPrs.push(mapped);
        } else {
          newIssues.push(mapped);
        }
      }

      if (isPr) {
        const ageMs = now - updatedDate.getTime();
        if (ageMs > fourteenDaysMs) {
          stalePrs.push(mapped);
        }
      }
    }

    return {
      repo,
      newIssues: classifyByRules(newIssues),
      newPrs: classifyByRules(newPrs),
      stalePrs: classifyByRules(stalePrs)
    };
  } catch (err) {
    clearTimeout(timeout);
    return {
      repo,
      newIssues: [],
      newPrs: [],
      stalePrs: [],
      error: err.message
    };
  }
}

export function parseMajor(versionStr) {
  if (!versionStr) return null;
  const clean = versionStr.replace(/^[\^~><=v]/, "");
  const parts = clean.split(".");
  const num = parseInt(parts[0], 10);
  return Number.isNaN(num) ? null : num;
}

export async function checkDependencyDrift(repo) {
  const rawUrl = `https://raw.githubusercontent.com/${repo}/HEAD/package.json`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  const headers = { "User-Agent": "nightwatch-agent" };
  if (config.githubToken) {
    headers["Authorization"] = `token ${config.githubToken}`;
  }

  try {
    const res = await fetch(rawUrl, { headers, signal: controller.signal });
    clearTimeout(timeout);
    if (res.status === 404) {
      return null;
    }
    if (!res.ok) {
      throw new Error(`Failed to fetch package.json: ${res.status}`);
    }
    const pkg = await res.json();
    const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
    const entries = Object.entries(deps).slice(0, 12);

    const driftResults = [];
    for (const [name, range] of entries) {
      const registryUrl = `https://registry.npmjs.org/${encodeURIComponent(name)}/latest`;
      const regController = new AbortController();
      const regTimeout = setTimeout(() => regController.abort(), 10000);
      try {
        const regRes = await fetch(registryUrl, { signal: regController.signal });
        clearTimeout(regTimeout);
        if (regRes.ok) {
          const regData = await regRes.json();
          const latestVersion = regData.version;
          const rangeMajor = parseMajor(range);
          const latestMajor = parseMajor(latestVersion);
          if (rangeMajor !== null && latestMajor !== null && latestMajor > rangeMajor) {
            driftResults.push({ name, range, latest: latestVersion });
          }
        }
      } catch {
        clearTimeout(regTimeout);
        // ignore individual registry query failures
      }
    }
    return driftResults;
  } catch (err) {
    clearTimeout(timeout);
    return null;
  }
}
