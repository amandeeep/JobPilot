import axios from "axios";
import { defaults } from "./defaults.js";
import { sleep } from "./utils.js";

export async function getJson(url) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await axios.get(url, {
        timeout: defaults.requestTimeoutMs,
        signal: AbortSignal.timeout(defaults.requestTimeoutMs),
      });
      if (response.status !== 200) throw new Error("Incomplete response");
      return response.data;
    } catch (error) {
      const status = error.response?.status;
      const retryable = !status || status === 429 || status >= 500;
      if (!retryable || attempt >= defaults.maxAttempts) {
        if (!status) throw error;
        // .status lets the worker tell "board is gone" (404) from temporary failures
        throw Object.assign(new Error(`HTTP ${status}`, { cause: error }), { status });
      }
      await sleep(1000 * 2 ** (attempt - 1));
    }
  }
}
