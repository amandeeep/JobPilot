const PAGE_SIZE = 20;
const filters = new Set([
  "q", "location", "workplace_type", "company", "company_id",
  "source", "language", "page", "deduplicate",
]);
const workplaces = ["Remote", "Hybrid", "Onsite"];
const sources = ["greenhouse", "lever", "ashby", "smartrecruiters"];

function parseFilters(query) {
  const parsed = {};
  for (const [key, value] of Object.entries(query)) {
    if (!filters.has(key) || typeof value !== "string" || value.length > 200 || value.includes("\0")) {
      throw new Error("Unknown, repeated or invalid search parameter");
    }
    if (value.trim()) parsed[key] = value.trim();
  }
  const page = parsed.page ?? "1";
  if (!/^[1-9]\d{0,8}$/.test(page)) throw new Error("page must be a positive integer up to 9 digits");
  parsed.page = Number(page);
  if (parsed.company_id && (!/^[1-9]\d{0,18}$/.test(parsed.company_id) ||
      BigInt(parsed.company_id) > 9223372036854775807n)) {
    throw new Error("Invalid company_id");
  }
  if (parsed.source) {
    parsed.source = parsed.source.toLowerCase();
    if (!sources.includes(parsed.source)) throw new Error("Invalid source");
  }
  if (parsed.workplace_type) {
    parsed.workplace_type = workplaces.find((type) => type.toLowerCase() === parsed.workplace_type.toLowerCase());
    if (!parsed.workplace_type) throw new Error("Use Remote, Hybrid or Onsite for workplace_type");
  }
  if (parsed.deduplicate && !["true", "false"].includes(parsed.deduplicate)) {
    throw new Error("deduplicate must be true or false");
  }
  return parsed;
}

// Compare only employers with multiple boards. Keep separate requisitions if
// the same provider has more than one listing in a group.
const duplicateGroups = `
  SELECT array_agg(m.id ORDER BY m.posted_at DESC NULLS LAST, m.id DESC) AS ids
  FROM matches m
  WHERE m.company_id = ANY (ARRAY(
    SELECT company_id FROM company_providers GROUP BY company_id HAVING count(*) > 1
  )) AND nullif(trim(m.location), '') IS NOT NULL
  GROUP BY m.company_id, lower(trim(m.title)), lower(trim(m.location)), m.workplace_type
  HAVING count(*) > 1 AND count(*) = count(DISTINCT m.source)
     AND count(DISTINCT lower(m.language)) <= 1`;

export function buildSearch(params) {
  const values = [];
  const bind = (value) => `$${values.push(value)}`;
  const where = ["j.is_active"];
  if (params.q) where.push(`j.search @@ plainto_tsquery('english', ${bind(params.q)})`);
  if (params.location?.toLowerCase() === "remote") {
    where.push("(j.workplace_type = 'Remote' OR (j.workplace_type IS NULL AND j.location ILIKE '%remote%'))");
  } else if (params.location) {
    where.push(`strpos(lower(j.location), lower(${bind(params.location)})) > 0`);
  }
  if (params.company) {
    const name = bind(params.company);
    where.push(`(j.company_id = ANY (ARRAY(
      SELECT id FROM companies WHERE strpos(lower(name), lower(${name})) > 0
    )) OR (j.company_id IS NULL AND strpos(lower(j.company), lower(${name})) > 0))`);
  }
  if (params.company_id) where.push(`j.company_id = ${bind(params.company_id)}`);
  if (params.workplace_type) where.push(`j.workplace_type = ${bind(params.workplace_type)}`);
  if (params.source) where.push(`j.source = ${bind(params.source)}`);
  if (params.language) where.push(`lower(j.language) = lower(${bind(params.language)})`);

  const group = params.deduplicate !== "false" && !params.source;
  const text = `
    WITH matches AS NOT MATERIALIZED (
      SELECT j.id, j.company_id, coalesce(c.name, j.company) AS company,
             c.website AS company_website, c.country AS company_country,
             j.title, j.location, j.workplace_type, j.language, j.source, j.posted_at, j.apply_url
      FROM jobs j LEFT JOIN companies c ON c.id = j.company_id
      WHERE ${where.join(" AND ")}
    ), grouped AS MATERIALIZED (
      ${group ? duplicateGroups : "SELECT NULL::bigint[] AS ids WHERE false"}
    ), page AS (
      SELECT * FROM matches WHERE id NOT IN (SELECT unnest(ids[2:]) FROM grouped)
      ORDER BY posted_at DESC NULLS LAST, id DESC
      LIMIT ${PAGE_SIZE} OFFSET ${bind((params.page - 1) * PAGE_SIZE)}
    )
    SELECT totals.total, page.*, coalesce(cardinality(grouped.ids) - 1, 0) AS duplicate_count
    FROM (SELECT (count(*) - (SELECT coalesce(sum(cardinality(ids) - 1), 0) FROM grouped))::int AS total
          FROM matches) totals
    LEFT JOIN page ON true
    LEFT JOIN grouped ON grouped.ids[1] = page.id
    ORDER BY page.posted_at DESC NULLS LAST, page.id DESC`;
  return { text, values };
}

export function jobsHandler(db) {
  return async (req, res) => {
    let params;
    try {
      params = parseFilters(req.query);
    } catch (error) {
      return res.status(400).json({ error: error.message });
    }
    try {
      const { rows } = await db.query(buildSearch(params));
      // The totals row is still present for a page beyond the final result.
      const total = rows[0].total;
      const jobs = rows.filter((row) => row.id != null).map(({ total, ...job }) => job);
      res.json({ total, page: params.page, limit: PAGE_SIZE, jobs });
    } catch (error) {
      console.error("Job search failed:", error.message);
      res.status(500).json({ error: "Could not search jobs" });
    }
  };
}
