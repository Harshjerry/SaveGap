import axios from "axios";

/**
 * SaveGap React API Client (Axios) for Lambda POST /score.
 * Supports both Vite (VITE_SCORE_URL) and Create React App (REACT_APP_SCORE_URL).
 */
function resolveScoreUrl(overrideUrl) {
  if (overrideUrl) return overrideUrl;

  let viteUrl;
  try {
    viteUrl = import.meta.env.VITE_SCORE_URL;
  } catch {
    viteUrl = undefined;
  }

  const craUrl =
    typeof process !== "undefined" && process?.env ? process.env.REACT_APP_SCORE_URL : undefined;

  return viteUrl || craUrl || "";
}

const api = axios.create({
  timeout: 45000,
  headers: {
    "Content-Type": "application/json",
  },
});

function toFriendlyMessage(rawMsg, status) {
  const msg = String(rawMsg || "").trim();
  const low = msg.toLowerCase();
  if (!msg) return "Unable to reach the live train service right now. Please try again in a moment.";
  if (low.includes("network error") || low.includes("err_network")) {
    return "Network issue while contacting SaveGap live servers. Please check your internet connection and try again.";
  }
  if (low.includes("timeout")) {
    return "The live train check took too long to respond. Please tap Re-check to try again.";
  }
  if (low.includes("leg2 is scheduled to leave before leg1 arrives")) {
    return "Train 2 is scheduled to depart before Train 1 arrives. Please check your train numbers or start dates.";
  }
  if (low.includes("apart (threshold")) {
    return `${msg}. SaveGap cross-station transfers only support stations under 25 km apart.`;
  }
  if (status >= 500) {
    return `Live data temporarily unavailable: ${msg}`;
  }
  return msg;
}

/**
 * Score a train connection using 6 manual parameters via AWS Lambda.
 * Always resolves cleanly or throws an Error with a user-friendly message.
 */
function resolveWatchUrl(overrideUrl) {
  if (overrideUrl) return overrideUrl;
  let viteWatch;
  try {
    viteWatch = import.meta.env.VITE_WATCH_URL;
  } catch {
    viteWatch = undefined;
  }
  if (viteWatch) return viteWatch;
  const scoreUrl = resolveScoreUrl();
  return scoreUrl ? scoreUrl.replace(/\/score\/?$/, "/watch") : "";
}

function buildManualPayload(form) {
  return {
    train1: String(form.train1).trim(),
    train2: String(form.train2).trim(),
    train1_dest: String(form.train1_dest).trim().toUpperCase(),
    train2_start: String(form.train2_start).trim().toUpperCase(),
    train1_start_date: String(form.train1_start_date).trim(),
    train2_start_date: String(form.train2_start_date).trim(),
    ...(form.transfer_mode && form.transfer_mode !== "auto" ? { transfer_mode: form.transfer_mode } : {}),
  };
}

export async function createWatch(form, email, { notifyOnRisk = false, url, signal } = {}) {
  const endpoint = resolveWatchUrl(url);
  if (!endpoint) throw new Error("Alert service URL is not configured.");
  try {
    const { data } = await api.post(
      endpoint,
      { ...buildManualPayload(form), email: String(email || "").trim(), notify_on_risk: Boolean(notifyOnRisk) },
      { signal }
    );
    return data;
  } catch (err) {
    const serverMsg = err?.response?.data?.message || err?.response?.data?.error;
    throw new Error(toFriendlyMessage(serverMsg || err?.message, err?.response?.status));
  }
}

export async function deleteWatch(form, email, { url, signal } = {}) {
  const endpoint = resolveWatchUrl(url);
  if (!endpoint) throw new Error("Alert service URL is not configured.");
  try {
    const { data } = await api.delete(endpoint, {
      data: { ...buildManualPayload(form), email: String(email || "").trim() },
      signal,
    });
    return data;
  } catch (err) {
    const serverMsg = err?.response?.data?.message || err?.response?.data?.error;
    throw new Error(toFriendlyMessage(serverMsg || err?.message, err?.response?.status));
  }
}

export async function refreshWatch(form, email, { url, signal } = {}) {
  const endpoint = resolveWatchUrl(url);
  if (!endpoint) throw new Error("Alert service URL is not configured.");
  try {
    const { data } = await api.post(
      `${endpoint}/refresh`,
      { ...buildManualPayload(form), email: String(email || "").trim() },
      { signal }
    );
    return data;
  } catch (err) {
    const serverMsg = err?.response?.data?.message || err?.response?.data?.error;
    throw new Error(toFriendlyMessage(serverMsg || err?.message, err?.response?.status));
  }
}

export async function scoreByManualSix(
  {
    train1,
    train2,
    train1_dest,
    train2_start,
    train1_start_date,
    train2_start_date,
    origin,
    dest,
    transfer_mode,
    check_arr_backups,
    lenient,
    max_transfer_km,
    max_gap_hr,
    date_mode,
  },
  { url, signal } = {}
) {
  const endpoint = resolveScoreUrl(url);
  if (!endpoint) {
    throw new Error("Connection service URL is not configured. Please check VITE_SCORE_URL in .env.");
  }

  const missing = [
    ["Train 1 number", train1],
    ["Train 2 number", train2],
    ["Train 1 drop station", train1_dest],
    ["Train 2 pickup station", train2_start],
    ["Train 1 start date", train1_start_date],
    ["Train 2 start date", train2_start_date],
  ]
    .filter(([, v]) => !v || !String(v).trim())
    .map(([k]) => k);

  if (missing.length > 0) {
    throw new Error(`Please fill in: ${missing.join(", ")}.`);
  }

  const payload = {
    mode: "manual",
    train1: String(train1).trim(),
    train2: String(train2).trim(),
    train1_dest: String(train1_dest).trim().toUpperCase(),
    train2_start: String(train2_start).trim().toUpperCase(),
    train1_start_date: String(train1_start_date).trim(),
    train2_start_date: String(train2_start_date).trim(),
    ...(origin ? { origin: String(origin).trim().toUpperCase() } : {}),
    ...(dest ? { dest: String(dest).trim().toUpperCase() } : {}),
    ...(transfer_mode && transfer_mode !== "auto" ? { transfer_mode } : {}),
    ...(check_arr_backups !== undefined ? { check_arr_backups } : {}),
    ...(lenient !== undefined ? { lenient } : {}),
    ...(max_transfer_km !== undefined ? { max_transfer_km } : {}),
    ...(max_gap_hr !== undefined ? { max_gap_hr } : {}),
    ...(date_mode ? { date_mode } : {}),
  };

  try {
    const { data } = await api.post(endpoint, payload, { signal });
    return data;
  } catch (err) {
    if (axios.isCancel(err)) {
      throw err;
    }
    const status = err?.response?.status;
    const serverMsg = err?.response?.data?.message || err?.response?.data?.error;
    const wrapped = new Error(toFriendlyMessage(serverMsg || err?.message, status));
    wrapped.status = status;
    wrapped.payload = err?.response?.data;
    throw wrapped;
  }
}
