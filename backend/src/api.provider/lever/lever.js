import { defaults } from "../defaults.js";
import { getJson } from "../http.js";
import { loadTokens, normalizeJob, text } from "../utils.js";

export const source = "lever";
let euSlugs;

export function getTokens() {
  const globalSlugs = loadTokens(defaults.leverTokensPath);
  euSlugs = new Set(loadTokens(defaults.leverEuTokensPath));
  return [...new Set([...globalSlugs, ...euSlugs])];
}

function normalize(slug, posting) {
  const categories = posting.categories;
  return normalizeJob({
    id: posting.id,
    company: slug,
    title: posting.text,
    location: text(categories?.location) || text(categories?.allLocations?.[0]),
    workplace: posting.workplaceType,
    language: posting.language,
    postedAt: posting.createdAt == null ? null : new Date(posting.createdAt).toISOString(),
    url: text(posting.hostedUrl) || posting.applyUrl,
  });
}

export async function fetchJobs(slug) {
  euSlugs ??= new Set(loadTokens(defaults.leverEuTokensPath));
  const base = euSlugs.has(slug) ? defaults.leverApiUrlEu : defaults.leverApiUrlGlobal;
  const size = defaults.leverPageSize;
  const jobs = new Map();

  for (let page = 0; page < defaults.leverMaxPages; page++) {
    const url = `${base}/${encodeURIComponent(slug)}?mode=json&skip=${page * size}&limit=${size}`;
    const postings = await getJson(url);
    if (!Array.isArray(postings) || postings.length > size) {
      throw new Error("Invalid Lever page");
    }
    for (const posting of postings) {
      const job = normalize(slug, posting);
      if (jobs.has(job.source_job_id)) throw new Error("Overlapping Lever pages");
      jobs.set(job.source_job_id, job);
    }
    if (postings.length < size) return [...jobs.values()];
  }
  throw new Error("Lever pagination limit reached before final page");
}
