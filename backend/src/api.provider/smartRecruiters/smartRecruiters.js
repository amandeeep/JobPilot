import { defaults } from "../defaults.js";
import { getJson } from "../http.js";
import { loadTokens, normalizeJob, text } from "../utils.js";

export const source = "smartrecruiters";
export const getTokens = () => loadTokens(defaults.smartRecruitersTokensPath);

// "Lisboa, , Portugal" -> "Lisboa, Portugal"
const cleanLocation = (value) =>
  text(value)?.split(",").map((part) => part.trim()).filter(Boolean).join(", ") || null;

function normalize(companyId, posting) {
  const location = posting.location;
  return normalizeJob({
    id: posting.id,
    company: text(posting.company?.name) || companyId,
    title: posting.name,
    location: cleanLocation(location?.fullLocation) ||
      [text(location?.city), text(location?.region)].filter(Boolean).join(", ") || null,
    // remote and hybrid are two separate flags; neither set = unknown
    workplace: location?.remote ? "remote" : location?.hybrid ? "hybrid" : null,
    language: posting.language?.code,
    postedAt: posting.releasedDate,
    // the list response has no public page link, but this URL redirects to the job page
    url: `https://jobs.smartrecruiters.com/${encodeURIComponent(companyId)}/${encodeURIComponent(posting.id)}`,
  });
}

// Pages are read in steps of the limit the server reports (it caps `limit` at 100).
// NOTE: an unknown company does NOT return 404 here, it returns 200 with 0 postings.
export async function fetchJobs(companyId) {
  const jobs = new Map();
  let offset = 0;
  let total = 0;

  for (let page = 0; page < defaults.smartRecruitersMaxPages; page++) {
    const url = `${defaults.smartRecruitersApiUrl}/${encodeURIComponent(companyId)}/postings` +
      `?limit=${defaults.smartRecruitersPageSize}&offset=${offset}`;
    const data = await getJson(url);

    if (!Array.isArray(data?.content) || !Number.isInteger(data.totalFound) ||
        !Number.isInteger(data.limit) || data.limit < 1 || data.content.length > data.limit) {
      throw new Error("Invalid SmartRecruiters page");
    }
    total = data.totalFound;

    for (const posting of data.content) {
      const job = normalize(companyId, posting);
      if (jobs.has(job.source_job_id)) throw new Error("Overlapping SmartRecruiters pages");
      jobs.set(job.source_job_id, job);
    }

    offset += data.limit;
    if (data.content.length < data.limit || offset >= total) {
      // jobs changed while we were reading: refuse a partial list
      if (jobs.size !== total) throw new Error("Incomplete SmartRecruiters response");
      return [...jobs.values()];
    }
  }
  throw new Error("SmartRecruiters pagination limit reached before final page");
}
