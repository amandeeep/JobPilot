import { defaults } from "../defaults.js";
import { getJson } from "../http.js";
import { loadTokens, normalizeJob, text } from "../utils.js";

export const source = "ashby";
export const getTokens = () => loadTokens(defaults.ashbyTokensPath);

// Ashby returns a company's whole board in a single response (no pagination).
// An unknown board name answers HTTP 404.
export async function fetchJobs(slug) {
  const data = await getJson(`${defaults.ashbyApiUrl}/${encodeURIComponent(slug)}`);
  if (!Array.isArray(data?.jobs)) throw new Error("Invalid Ashby response");

  return data.jobs
    .filter((job) => job.isListed !== false) // unlisted jobs are not on the public board
    .map((job) => normalizeJob({
      id: job.id,
      company: slug, // Ashby's response has no company name
      title: job.title,
      location: text(job.location),
      // workplaceType can disagree with isRemote, so isRemote is only a fallback
      workplace: job.workplaceType || (job.isRemote === true ? "remote" : null),
      language: null,
      postedAt: job.publishedAt,
      url: text(job.jobUrl) || job.applyUrl,
    }));
}
