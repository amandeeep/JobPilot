import axios from "axios";
import { defaults } from "./defaults.greenhouse.js";
import { makeFingerprint, sleep } from "./utils.greenhouse.js";

// Every provider exports the same two things:
//   source          - name stored in the database
//   fetchJobs(token) - returns jobs already converted to our own shape
export const source = "greenhouse";

async function request(boardToken) {
  const url = `${defaults.greenhouseApiUrl}/${encodeURIComponent(boardToken)}/jobs`;

  for (let attempt = 1; attempt <= defaults.maxAttempts; attempt++) {
    try {
      const response = await axios.get(url, {
        timeout: defaults.requestTimeoutMs,
        signal: AbortSignal.timeout(defaults.requestTimeoutMs), // also covers a hanging connection
      });
      return response.data.jobs ?? [];
    } catch (error) {
      const status = error.response?.status;
      const retryable = !status || status === 429 || status >= 500;
      if (!retryable || attempt === defaults.maxAttempts) {
        throw new Error(status ? `HTTP ${status}` : error.message);
      }
      await sleep(1000 * 2 ** (attempt - 1)); // wait 1s, then 2s
    }
  }
}

function workplaceType(metadata, location) {
  const value = Array.isArray(metadata)
    ? metadata.find((item) => item?.name === "Workplace Type")?.value
    : null;
  const label = Array.isArray(value) && value.length === 1 ? value[0] : value;
  if (typeof label === "string") {
    switch (label.trim().toLowerCase()) {
      case "remote": return "Remote";
      case "hybrid": return "Hybrid";
      case "on-site":
      case "on site":
      case "onsite": return "Onsite";
    }
  }
  return /\bremote\b/i.test(location ?? "") ? "Remote" : null;
}

function normalize(boardToken, job) {
  if (!job.id || !job.title || !job.absolute_url) return null;

  const company = job.company_name || boardToken;
  const title = job.title.trim();
  const location = job.location?.name?.trim() || null;

  return {
    source_job_id: String(job.id),
    company,
    title,
    location,
    workplace_type: workplaceType(job.metadata, location),
    language: typeof job.language === "string" ? job.language.trim() || null : null,
    posted_at: job.first_published || job.updated_at || null,
    apply_url: job.absolute_url,
    fingerprint: makeFingerprint(company, title, location),
  };
}

export async function fetchJobs(boardToken) {
  const rawJobs = await request(boardToken);
  return rawJobs.map((job) => normalize(boardToken, job)).filter(Boolean);
}
