# Provider APIs

All four are public and need no API key. `{slug}` / `{id}` is the company id from the token files.

| Provider | URL | Pagination | If the company does not exist |
|---|---|---|---|
| Greenhouse | `https://boards-api.greenhouse.io/v1/boards/{board_token}/jobs` | none (`meta.total` is checked) | HTTP 404 |
| Lever (global) | `https://api.lever.co/v0/postings/{slug}?mode=json&skip=&limit=` | `skip` / `limit` (100) | HTTP 404 |
| Lever (EU) | `https://api.eu.lever.co/v0/postings/{slug}?mode=json&skip=&limit=` | same | HTTP 404 |
| Ashby | `https://api.ashbyhq.com/posting-api/job-board/{slug}` | none, whole board in one response | HTTP 404 |
| SmartRecruiters | `https://api.smartrecruiters.com/v1/companies/{id}/postings?limit=100&offset=` | `offset` in steps of the `limit` the server returns | **HTTP 200 with 0 jobs** (not 404) |

Notes
- Ashby: jobs with `isListed: false` are skipped. Add `?includeCompensation=true` later for salary.
- SmartRecruiters: the list has no public job link, so the apply URL is built as
  `https://jobs.smartrecruiters.com/{id}/{postingId}`. `remote` and `hybrid` are separate flags;
  neither set means unknown.
- A company that returns 404 has its jobs closed and is retried every `deadBoardRetryDays` (7).
