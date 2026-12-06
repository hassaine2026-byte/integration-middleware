// Shared shapes for the middleware. Plain objects only, no classes.
// The middleware holds NO time entries of its own. Hours live only in
// Deltek until a sync runs. Entries appear here only as run line results,
// created during a run from the live Deltek fetch.

// Connection settings, stored in the settings table.
export type Settings = {
  deltekBaseUrl: string;
  deltekUser: string;
  deltekPass: string;
  adpBaseUrl: string;
  adpUser: string;
  adpPass: string;
  // Switches for testing failure paths.
  simulateExpiredToken: boolean;
  simulateAdpOutage: boolean;
};

// One paycode mapping: Deltek pay type -> ADP paycode.
export type Mapping = {
  deltekPaycode: string;
  adpPaycode: string;
};

// One employee cross-reference: Deltek employee ID -> ADP associate ID.
export type Xref = {
  deltekId: string;
  adpAssociateId: string;
};

// One time line as it came from Deltek. start_time and end_time travel
// with the line all the way to ADP, and show in the run log.
export type TimeEntry = {
  sourceRef: string;
  deltekId: string;
  employeeName: string;
  workDate: string;
  start_time: string;
  end_time: string;
  meal_hours: number;
  paycode: string;
  hours: number;
};

// One line of the step-by-step run log.
export type LogEntry = {
  time: string;
  step: string;
  message: string;
  status?: number;
  sourceRef?: string;
  start_time?: string;
  end_time?: string;
};

// Result for one line inside a run. Created during a run only, from the
// live Deltek fetch. The middleware keeps no time entries outside a run.
export type RunLine = TimeEntry & {
  mappedPaycode?: string;
  associateId?: string;
  status: "SENT" | "FAILED" | "WAITING";
  errorCode?: string;
  error?: string;
  httpStatus?: number;
};

// One sync run, with its full log and per-line results.
export type SyncRun = {
  id: string;
  startedAt: string;
  finishedAt: string;
  mode: "sync" | "resend";
  status: "done" | "partial" | "stopped" | "error" | "no_failed";
  sent: number;
  failed: number;
  waiting: number;
  log: LogEntry[];
  lines: RunLine[];
};

// Pay period for the open batch. Shared with the Deltek and ADP apps.
export const PAY_PERIOD_START = "2026-11-30";
export const PAY_PERIOD_END = "2026-12-13";
export const TIME_ENTRIES_WEEK = "2026-11-30";
