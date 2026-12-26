import { defaults } from "../defaults.js";
import { getJson } from "../http.js";
import { loadTokens, normalizeJob, text } from "../utils.js";

export const source = "greenhouse";
export const getTokens = () => loadTokens(defaults.greenhouseTokensPath);

export async function fetchJobs(boardToken) {
  const url = `${defaults.greenhouseApiUrl}/${encodeURIComponent(boardToken)}/jobs`;
  const data = await getJson(url);
  if (!Array.isArray(data?.jobs) ||
      (data.meta?.total != null && data.meta.total !== data.jobs.length)) {
    throw new Error("Invalid or incomplete Greenhouse response");
  }

  return data.jobs.map((job) => normalizeJob({
    id: job.id,
    company: text(job.company_name) || boardToken,
    title: job.title,
    location: text(job.location?.name),
    workplace: Array.isArray(job.metadata)
      ? job.metadata.find((item) => item?.name === "Workplace Type")?.value
      : null,
    language: job.language,
    postedAt: job.first_published || job.updated_at,
    url: job.absolute_url,
  }));
}
