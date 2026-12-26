# JobPilot

Collects public job postings from company career pages (Greenhouse, Lever, Ashby,
SmartRecruiters), stores them in PostgreSQL and keeps them fresh.

## Run the backend

```bash
cd backend
npm install
cp .env.example .env        # only for a new checkout, then set DATABASE_PG_NEON
npm run db:init             # create or upgrade the schema and import company data
npm run worker              # leave running in one terminal
npm run dev                 # run in a second terminal from backend/
```

## Search jobs

The Express server defaults to port 3000. Try
[`GET /jobs?q=software+developer&location=remote&page=2`](http://localhost:3000/jobs?q=software+developer&location=remote&page=2).
Only active jobs appear. Results are sorted by posting date, newest first, with
undated jobs last and the job ID breaking ties. The response contains `total`,
`page`, `limit` (20) and `jobs`. An out-of-range page returns an empty list with the
same total. Invalid parameters return HTTP 400.

| Parameter | Behavior |
| --- | --- |
| `q` | English full-text search of the title, requiring all searchable terms |
| `location` | Case-insensitive substring of the job location. `remote` also finds remote roles listed under a city |
| `workplace_type` | Remote, Hybrid or Onsite |
| `company`, `company_id` | Part of the display name or the exact company ID returned in a job |
| `source` | greenhouse, lever, ashby or smartrecruiters |
| `language` | Exact posting language code, ignoring case |
| `page` | Positive page number, starting at 1 |
| `deduplicate` | Defaults to true. Set to false to see every matching posting |

Search groups likely cross-provider duplicates after applying filters. The company
ID, title, nonempty location and workplace type must agree. Different known languages
or multiple listings from the same source keep the group separate. The newest listing
shows `duplicate_count` for the additional matches. No source jobs are deleted.

## Company data

Run `npm run db:init` from `backend/` after updating a provider CSV and token list.
The command validates both files, imports `companies` and `company_providers`, then
links existing jobs in batches. It can be rerun after an interruption. The worker
looks up the company ID when saving new jobs. The API uses the directory's name,
website and country, with the original job company text as a fallback.

Automatic matches require the same normalized display name, board slug and
known country. Companies with different slugs or missing countries may appear
separately. Company country comes from the CSV and can differ from job location.

[Provider API notes](backend/docs/provider-apis.md)
