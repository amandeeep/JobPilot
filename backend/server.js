import express from "express";
import { pool } from "./src/configs/postgres.db.js";
import { jobsHandler } from "./src/jobs.js";

const app = express();
app.get("/", (req, res) => res.json({ service: "JobPilot", search: "/jobs" }));
app.get("/jobs", jobsHandler(pool));

await pool.query("SELECT 1");
const port = Number(process.env.PORT || 3000);
app.listen(port, () => console.log(`JobPilot listening on port ${port}`));
