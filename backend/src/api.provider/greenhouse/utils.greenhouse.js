import crypto from "node:crypto";

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Same company + title + location => same fingerprint, whatever the source.
export function makeFingerprint(company, title, location) {
  const text = [company, title, location ?? ""].join("|").toLowerCase().replace(/\s+/g, " ").trim();
  return crypto.createHash("sha1").update(text).digest("hex");
}