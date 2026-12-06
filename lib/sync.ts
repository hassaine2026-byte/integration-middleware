// The sync engine. Eight steps, in order:
// 1. Log in to Deltek, keep the token.
// 2. GET approved time entries from Deltek, live, on every run.
// 3. Resolve the ADP associate ID from the cross-reference. A missing
//    cross-reference fails here, never sent.
// 4. Map paycodes. An unmapped line fails here, never sent.
// 5. Open or create the ADP batch.
// 6. POST the lines to ADP /payroll/v1/time-entries.
// 7. Record per-line results.
// 8. Mark Deltek timesheets Sent / Part Sent.
// Never guess a paycode or an associate ID.
//
// Approved time comes from Deltek. Confirmed payload receipts in deliveries
// track what ADP accepted, so subsequent changes become explicit corrections.

import { readTable, writeTable } from "./db";
import { deliverLine } from "./deliver";
import { defaultSettings } from "./seed";
import {
  PAY_PERIOD_END,
  PAY_PERIOD_START,
  TIME_ENTRIES_WEEK,
} from "./types";
import type {
  LogEntry,
  Mapping,
  RunLine,
  Settings,
  SyncRun,
  TimeEntry,
  Xref,
} from "./types";

type FetchResult = {
  status: number;
  body: Record<string, unknown>;
};

async function callJson(
  url: string,
  init: RequestInit,
  timeoutMs = 30000
): Promise<FetchResult> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal });
    let body: Record<string, unknown> = {};
    const text = await res.text();
    if (text) {
      try {
        body = JSON.parse(text) as Record<string, unknown>;
      } catch {
        body = { raw: text };
      }
    }
    return { status: res.status, body };
  } finally {
    clearTimeout(timer);
  }
}

async function getSettings(): Promise<Settings> {
  const rows = await readTable<Settings>("settings");
  return rows.length > 0 ? rows[0] : defaultSettings();
}

function base(url: string): string {
  return url.replace(/\/+$/, "");
}

// Read one string field, trying several spellings.
function pick(obj: Record<string, unknown>, ...keys: string[]): string {
  for (const k of keys) {
    const v = obj[k];
    if (typeof v === "string" && v) return v;
  }
  return "";
}

function pickNum(obj: Record<string, unknown>, ...keys: string[]): number {
  for (const k of keys) {
    const v = obj[k];
    if (typeof v === "number") return v;
  }
  return 0;
}

// Turn one raw Deltek entry into our TimeEntry shape.
function normalizeEntry(raw: Record<string, unknown>): TimeEntry {
  const employee =
    (raw.employee as Record<string, unknown> | undefined) || undefined;
  return {
    sourceRef: pick(raw, "sourceRef", "source_ref", "id"),
    deltekId:
      pick(raw, "deltekId", "employeeId", "employee_id") ||
      (employee ? pick(employee, "deltekId", "id") : ""),
    employeeName:
      pick(raw, "employeeName", "employee_name") ||
      (employee ? pick(employee, "name") : ""),
    workDate: pick(raw, "workDate", "date"),
    start_time: pick(raw, "start_time", "startTime"),
    end_time: pick(raw, "end_time", "endTime"),
    meal_hours: typeof raw.meal_hours === "number" ? raw.meal_hours : typeof raw.mealHours === "number" ? raw.mealHours : 0.5,
    paycode: pick(raw, "paycode", "payType", "pay_type"),
    hours: pickNum(raw, "hours"),
  };
}

export async function runSync(mode: "sync" | "resend"): Promise<SyncRun> {
  const startedAt = new Date().toISOString();
  const runId = `RUN-${Date.now()}`;
  const log: LogEntry[] = [];
  const lines: RunLine[] = [];
  let sent = 0;
  let failed = 0;
  let waiting = 0;
  let status: SyncRun["status"] = "done";

  const addLog = (
    step: string,
    message: string,
    extra?: Partial<LogEntry>
  ) => {
    log.push({ time: new Date().toISOString(), step, message, ...extra });
  };

  const settings = await getSettings();
  const mappings = await readTable<Mapping>("mappings");
  const xrefs = await readTable<Xref>("xrefs");
  const mapByDeltek = new Map(
    mappings.map((m) => [m.deltekPaycode, m.adpPaycode])
  );
  const xrefByDeltek = new Map(
    xrefs.map((x) => [x.deltekId, x.adpAssociateId])
  );

  const finish = async (): Promise<SyncRun> => {
    const run: SyncRun = {
      id: runId,
      startedAt,
      finishedAt: new Date().toISOString(),
      mode,
      status,
      sent,
      failed,
      waiting,
      log,
      lines,
    };
    const runs = await readTable<SyncRun>("runs");
    runs.unshift(run);
    await writeTable("runs", runs);
    return run;
  };

  // ---------- Pick the entries to send ----------
  let entries: TimeEntry[] = [];
  // In resend mode, Deltek is not called. The failed lines come from the
  // last run's own line results. Sent lines are never resent.
  let deltekToken = "";

  if (mode === "resend") {
    const runs = await readTable<SyncRun>("runs");
    const last = runs[0];
    const retryable = (last?.lines || []).filter(
      (l) => l.status === "FAILED" || l.status === "WAITING"
    );
    if (retryable.length === 0) {
      addLog("resend", "No failed lines to re-send. Nothing to do.");
      status = "no_failed";
      return finish();
    }
    entries = retryable.map((l) => ({
      sourceRef: l.sourceRef,
      deltekId: l.deltekId,
      employeeName: l.employeeName,
      workDate: l.workDate,
      start_time: l.start_time,
      end_time: l.end_time,
      meal_hours: l.meal_hours,
      paycode: l.paycode,
      hours: l.hours,
    }));
    addLog(
      "resend",
      `Re-sending ${entries.length} failed line(s) only, from run ${last.id}. Sent lines are not resent.`
    );
  }

  // ---------- Step 1: log in to Deltek ----------
  const deltek = base(settings.deltekBaseUrl);
  const deltekLogin = async (): Promise<FetchResult> => {
    const res = await callJson(`${deltek}/auth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: settings.deltekUser,
        password: settings.deltekPass,
      }),
    });
    addLog("1-login", `POST ${deltek}/auth/token`, { status: res.status });
    return res;
  };

  if (mode === "sync") {
    if (!settings.deltekBaseUrl) {
      addLog("1-login", "No Deltek base URL set. Enter it on Connections.");
      status = "error";
      return finish();
    }
    let login: FetchResult;
    try {
      login = await deltekLogin();
    } catch (e) {
      addLog("1-login", `Deltek login failed: ${String(e)}`);
      status = "error";
      return finish();
    }
    if (login.status !== 200 && login.status !== 201) {
      addLog("1-login", `Deltek login failed with status ${login.status}.`);
      status = "error";
      return finish();
    }
    deltekToken = String(login.body.token || "");
    addLog("1-login", "Logged in to Deltek. Token kept for this run.");

    // ---------- Step 2: GET approved time entries, live ----------
    const entriesUrl =
      `${deltek}/api/time-entries?status=approved` +
      `&period=${PAY_PERIOD_START}..${PAY_PERIOD_END}`;
    let got: FetchResult | null = null;
    let firstTry = true;
    for (let attempt = 1; attempt <= 2; attempt++) {
      // Failure switch: the first Deltek call answers 401 on purpose.
      if (settings.simulateExpiredToken && firstTry) {
        firstTry = false;
        addLog(
          "2-entries",
          `GET ${entriesUrl} -> 401 (expired token, simulated). Logging in again and retrying once.`,
          { status: 401 }
        );
        const relogin = await deltekLogin();
        if (relogin.status !== 200 && relogin.status !== 201) {
          addLog("2-entries", "Re-login failed. Run stopped.");
          status = "error";
          return finish();
        }
        deltekToken = String(relogin.body.token || "");
        continue;
      }
      firstTry = false;
      try {
        got = await callJson(entriesUrl, {
          headers: { Authorization: `Bearer ${deltekToken}` },
        });
      } catch (e) {
        addLog("2-entries", `GET approved time entries failed: ${String(e)}`);
        status = "error";
        return finish();
      }
      addLog("2-entries", `GET ${entriesUrl}`, { status: got.status });
      if (got.status === 401 && attempt === 1) {
        // Real 401: re-login once, retry once.
        addLog(
          "2-entries",
          "Deltek answered 401. Logging in again and retrying once."
        );
        const relogin = await deltekLogin();
        if (relogin.status !== 200 && relogin.status !== 201) {
          addLog("2-entries", "Re-login failed. Run stopped.");
          status = "error";
          return finish();
        }
        deltekToken = String(relogin.body.token || "");
        continue;
      }
      break;
    }
    if (!got || (got.status !== 200 && got.status !== 201)) {
      addLog(
        "2-entries",
        `Could not read approved time entries (status ${got?.status}). Run stopped.`
      );
      status = "error";
      return finish();
    }
    const rawList = Array.isArray(got.body)
      ? (got.body as Record<string, unknown>[])
      : ((got.body.entries as Record<string, unknown>[]) || []);
    entries = rawList.map(normalizeEntry).filter((e) => e.sourceRef);
    addLog(
      "2-entries",
      `Got ${entries.length} approved time entr${
        entries.length === 1 ? "y" : "ies"
      } from Deltek.`
    );
  }

  // ---------- Steps 3 and 4: resolve associate IDs, then map paycodes ----------
  // The cross-reference is checked first: a line with no ADP worker fails
  // as worker_not_found before its paycode is even looked at. That is what
  // makes the fix loop work in order: missing worker first, then, once the
  // link is added, the unmapped paycode.
  type Sendable = TimeEntry & { adpPaycode: string; associateId: string };
  const sendable: Sendable[] = [];

  for (const e of entries) {
    const common = {
      sourceRef: e.sourceRef,
      start_time: e.start_time,
      end_time: e.end_time,
    };
    const associateId = xrefByDeltek.get(e.deltekId);
    if (!associateId) {
      // No cross-reference. Fail here, never sent to ADP.
      failed++;
      lines.push({
        ...e,
        status: "FAILED",
        errorCode: "worker_not_found",
        error: `No ADP associate ID for Deltek employee ${e.deltekId}.`,
        httpStatus: 400,
      });
      addLog(
        "3-xref",
        `Line ${e.sourceRef}: no ADP associate for Deltek ${e.deltekId} -> 400 worker_not_found. Not sent.`,
        { ...common, status: 400 }
      );
      continue;
    }
    const mapped = mapByDeltek.get(e.paycode);
    if (!mapped) {
      // Unmapped paycode. Fail here, never sent to ADP.
      failed++;
      lines.push({
        ...e,
        status: "FAILED",
        errorCode: "paycode_unmapped",
        error: `Paycode ${e.paycode} has no ADP mapping.`,
        httpStatus: 400,
      });
      addLog(
        "4-map",
        `Line ${e.sourceRef}: paycode ${e.paycode} is unmapped -> 400 paycode_unmapped. Not sent.`,
        { ...common, status: 400 }
      );
      continue;
    }
    addLog(
      "4-map",
      `Line ${e.sourceRef}: ${e.deltekId} -> ${associateId}, ${e.paycode} -> ${mapped}.`,
      { ...common }
    );
    sendable.push({ ...e, adpPaycode: mapped, associateId });
  }

  if (sendable.length === 0) {
    addLog("5-batch", "No lines left to send. Batch step skipped.");
    status = failed > 0 ? "partial" : "done";
    return finish();
  }

  // ---------- ADP calls. The outage switch makes every ADP call fail 500. ----------
  const adp = base(settings.adpBaseUrl);
  const adpCall = async (
    url: string,
    init: RequestInit
  ): Promise<FetchResult> => {
    if (settings.simulateAdpOutage) {
      return { status: 500, body: { error: "ADP outage (simulated)" } };
    }
    return callJson(url, init);
  };

  if (!settings.adpBaseUrl) {
    addLog("5-batch", "No ADP base URL set. Enter it on Connections.");
    status = "error";
    return finish();
  }

  // Log in to ADP.
  let adpToken = "";
  try {
    const login = await adpCall(`${adp}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: settings.adpUser,
        password: settings.adpPass,
      }),
    });
    addLog("5-batch", `POST ${adp}/auth/login`, { status: login.status });
    if (login.status === 500) {
      addLog(
        "5-batch",
        "ADP answered 500. Run stopped. Lines stay WAITING."
      );
      status = "stopped";
      waiting = sendable.length;
      for (const e of sendable) {
        lines.push({ ...e, mappedPaycode: e.adpPaycode, status: "WAITING" });
      }
      return finish();
    }
    if (login.status !== 200 && login.status !== 201) {
      addLog("5-batch", `ADP login failed with status ${login.status}.`);
      status = "error";
      return finish();
    }
    adpToken = String(login.body.token || "");
  } catch (e) {
    addLog("5-batch", `ADP login failed: ${String(e)}`);
    status = "error";
    return finish();
  }

  // ---------- Step 5: open or create the ADP batch ----------
  let batchId = "";
  try {
    const batch = await adpCall(`${adp}/api/batches`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${adpToken}`,
      },
      body: JSON.stringify({
        payPeriodStart: PAY_PERIOD_START,
        payPeriodEnd: PAY_PERIOD_END,
      }),
    });
    addLog(
      "5-batch",
      `POST ${adp}/api/batches (${PAY_PERIOD_START} to ${PAY_PERIOD_END})`,
      { status: batch.status }
    );
    if (batch.status === 500) {
      addLog(
        "5-batch",
        "ADP answered 500. Run stopped. Lines stay WAITING."
      );
      status = "stopped";
      waiting = sendable.length;
      for (const e of sendable) {
        lines.push({ ...e, mappedPaycode: e.adpPaycode, status: "WAITING" });
      }
      return finish();
    }
    if (batch.status !== 200 && batch.status !== 201) {
      addLog(
        "5-batch",
        `Could not open the ADP batch (status ${batch.status}). Run stopped.`
      );
      status = "error";
      return finish();
    }
    const b = (batch.body.batch as Record<string, unknown>) || batch.body;
    batchId = String(b.id || b.batchId || "");
    addLog("5-batch", `ADP batch ready${batchId ? `: ${batchId}` : ""}.`);
  } catch (e) {
    addLog("5-batch", `ADP batch call failed: ${String(e)}`);
    status = "error";
    return finish();
  }

  // Compare confirmed payloads, reconcile legacy entries, and replace changed
  // content in place. Persist a receipt only after ADP confirms the content.
  for (const [index, e] of sendable.entries()) {
    const waitForRemaining = () => {
      for (const pending of sendable.slice(index + 1)) {
        waiting++;
        lines.push({ ...pending, mappedPaycode: pending.adpPaycode, status: "WAITING" });
      }
    };
    try {
      const result = await deliverLine(adp, adpToken,
        { payPeriodStart: PAY_PERIOD_START, payPeriodEnd: PAY_PERIOD_END },
        { sourceRef: e.sourceRef, associateId: e.associateId, workDate: e.workDate,
          startTime: e.start_time || null, endTime: e.end_time || null,
          mealHours: e.meal_hours, paycode: e.adpPaycode, hours: e.hours }, adpCall);
      const common = { ...e, mappedPaycode: e.adpPaycode, httpStatus: result.status, action: result.action };
      if (result.action !== "failed") {
        sent++;
        lines.push({ ...common, status: "SENT" });
        addLog("7-results", `Line ${e.sourceRef}: ${result.action === "unchanged" ? "unchanged, already confirmed in ADP; no new hours added" : result.action === "corrected" ? "corrected existing ADP line in place" : "imported into ADP"}.`,
          { sourceRef: e.sourceRef, status: result.status });
      } else if (result.status >= 500) {
        waiting++;
        lines.push({ ...common, status: "WAITING", error: result.error, errorCode: result.code });
        addLog("6-post", `Line ${e.sourceRef}: ${result.error}. Retained for retry.`, { status: result.status });
        waitForRemaining();
        break;
      } else {
        failed++;
        lines.push({ ...common, status: "FAILED", error: result.error, errorCode: result.code });
        addLog("7-results", `Line ${e.sourceRef}: ${result.error}`, { status: result.status });
      }
    } catch (error) {
      waiting++;
      lines.push({ ...e, mappedPaycode: e.adpPaycode, status: "WAITING", error: String(error) });
      addLog("6-post", `Line ${e.sourceRef}: delivery unconfirmed; retry will reconcile against ADP. ${String(error)}`);
      waitForRemaining();
      break;
    }
  }

  // ---------- Step 8: mark Deltek timesheets Sent / Part Sent ----------
  if (mode === "sync" && deltekToken) {
    try {
      const ts = await callJson(
        `${deltek}/api/timesheets?week=${TIME_ENTRIES_WEEK}`,
        { headers: { Authorization: `Bearer ${deltekToken}` } }
      );
      addLog(
        "8-mark-sent",
        `GET ${deltek}/api/timesheets?week=${TIME_ENTRIES_WEEK}`,
        { status: ts.status }
      );
      const list = Array.isArray(ts.body)
        ? (ts.body as Record<string, unknown>[])
        : ((ts.body.timesheets as Record<string, unknown>[]) || []);
      // Group this run's lines by Deltek employee.
      const byEmployee = new Map<string, RunLine[]>();
      for (const l of lines) {
        const arr = byEmployee.get(l.deltekId) || [];
        arr.push(l);
        byEmployee.set(l.deltekId, arr);
      }
      for (const t of list) {
        const id = String(t.id || "");
        const empId =
          pick(t, "deltekId", "employeeId", "employee_id") ||
          pick((t.employee as Record<string, unknown>) || {}, "deltekId", "id");
        if (!id || !byEmployee.has(empId)) continue;
        const empLines = byEmployee.get(empId) || [];
        // Only mark a timesheet when at least one of its lines was sent.
        // A timesheet with nothing sent stays as it is.
        if (!empLines.some((l) => l.status === "SENT")) continue;
        const allSent = empLines.every((l) => l.status === "SENT");
        const res = await callJson(
          `${deltek}/api/timesheets/${id}/mark-sent`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${deltekToken}`,
            },
            body: JSON.stringify({ status: allSent ? "Sent" : "Part Sent" }),
          }
        );
        addLog(
          "8-mark-sent",
          `POST ${deltek}/api/timesheets/${id}/mark-sent -> ${
            allSent ? "Sent" : "Part Sent"
          }`,
          { status: res.status }
        );
      }
    } catch (e) {
      addLog(
        "8-mark-sent",
        `Mark-sent step failed: ${String(e)}. Lines already in ADP are safe.`
      );
    }
  } else if (mode === "resend") {
    addLog(
      "8-mark-sent",
      "Re-send only: timesheets were already marked on the first sync."
    );
  }

  status = failed > 0 ? "partial" : sent > 0 ? "done" : "done";
  if (waiting > 0) status = "stopped";
  addLog(
    "done",
    `Run finished: ${sent} sent, ${failed} failed, ${waiting} waiting.`
  );
  return finish();
}
