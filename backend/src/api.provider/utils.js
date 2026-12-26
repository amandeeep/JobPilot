import crypto from "node:crypto";
import { readFileSync } from "node:fs";

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function loadTokens(path) {
  const tokens = JSON.parse(readFileSync(path, "utf8"));
  if (!Array.isArray(tokens) || tokens.some((token) => !text(token))) {
    throw new Error("Invalid company list: " + path);
  }
  return [...new Set(tokens.map(text))];
}

export function text(value) {
  return typeof value === "string" ? value.trim() || null : null;
}

export function workplaceType(value, location) {
  const label = Array.isArray(value) && value.length === 1 ? value[0] : value;
  switch (text(label)?.toLowerCase()) {
    case "remote": return "Remote";
    case "hybrid": return "Hybrid";
    case "on-site":
    case "on site":
    case "onsite": return "Onsite";
    default: return /\bremote\b/i.test(location ?? "") ? "Remote" : null;
  }
}

export function makeFingerprint(company, title, location) {
  const key = [company, title, location ?? ""].join("|").toLowerCase().replace(/\s+/g, " ").trim();
  return crypto.createHash("sha1").update(key).digest("hex");
}

// A partial result must never reach the repository's job-closing update.
export function normalizeJob({ id, company, title, location, workplace, language, postedAt, url }) {
  const jobId = Number.isSafeInteger(id) ? String(id) : text(id);
  title = text(title);
  url = text(url);
  if (!jobId || !title || !url || !/^https?:\/\//i.test(url) || !URL.canParse(url)) {
    throw new Error("Invalid job ID, title or URL");
  }
  return {
    source_job_id: jobId,
    company,
    title,
    location,
    workplace_type: workplaceType(workplace, location),
    language: text(language),
    posted_at: postedAt ?? null,
    apply_url: url,
    fingerprint: makeFingerprint(company, title, location),
  };
}
