import { readTable, writeTable } from "./db";
export type PayrollLine = {
  sourceRef: string; associateId: string; workDate: string; startTime: string | null;
  endTime: string | null; mealHours: number; paycode: string; hours: number;
};
type Batch = { payPeriodStart: string; payPeriodEnd: string };
type Result = { status: number; body: Record<string, unknown> };
type Call = (url: string, init: RequestInit) => Promise<Result>;
export type Delivery = { status: number; action: "imported" | "corrected" | "unchanged" | "failed"; error?: string; code?: string };
export type Receipt = { destination: string; sourceRef: string; content: string; entry: PayrollLine; batch: Batch; confirmedAt: string; action: string };

function content(entry: PayrollLine, batch: Batch) {
  return JSON.stringify({ sourceRef: entry.sourceRef, associateId: entry.associateId,
    workDate: entry.workDate, startTime: entry.startTime ?? null, endTime: entry.endTime ?? null,
    mealHours: entry.mealHours ?? 0.5, paycode: entry.paycode, hours: entry.hours,
    payPeriodStart: batch.payPeriodStart, payPeriodEnd: batch.payPeriodEnd });
}

export async function deliverLine(destination: string, token: string, batch: Batch, entry: PayrollLine, call: Call): Promise<Delivery> {
  const ledger = await readTable<Receipt>("deliveries");
  const key = content(entry, batch);
  const previous = ledger.find((r) => r.destination === destination && r.sourceRef === entry.sourceRef);
  const confirm = async (action: Delivery["action"], status: number): Promise<Delivery> => {
    const receipt: Receipt = { destination, sourceRef: entry.sourceRef, content: key, entry, batch,
      confirmedAt: new Date().toISOString(), action };
    const current = await readTable<Receipt>("deliveries");
    await writeTable("deliveries", [...current.filter((r) => !(r.destination === destination && r.sourceRef === entry.sourceRef)), receipt]);
    return { status, action };
  };
  if (previous?.content === key) return { status: 200, action: "unchanged" };
  const headers = { "Content-Type": "application/json", Authorization: `Bearer ${token}` };
  const url = `${destination}/payroll/v1/time-entries/${encodeURIComponent(entry.sourceRef)}`;
  const fail = (response: Result): Delivery => {
    const detail = Array.isArray(response.body.results) ? response.body.results.find((r) => r.sourceRef === entry.sourceRef) : undefined;
    return { status: response.status, action: "failed",
      code: typeof response.body.code === "string" ? response.body.code : "adp_error",
      error: typeof response.body.error === "string" ? response.body.error : typeof detail?.error === "string" ? detail.error : `ADP answered ${response.status}.` };
  };
  const lookup = await call(url, { headers, cache: "no-store" });
  if (lookup.status !== 200 && lookup.status !== 404) return fail(lookup);
  if (lookup.status === 200) {
    const stored = lookup.body.entry as PayrollLine | undefined;
    const storedBatch = lookup.body.batch as Batch | undefined;
    if (!stored || !storedBatch) return { status: 502, action: "failed", error: "ADP lookup returned no entry or batch." };
    if (content(stored, storedBatch) === key) return confirm("unchanged", 200);
    const correction = await call(url, { method: "PUT", headers,
      body: JSON.stringify({ batch, entry, expected: lookup.body.entry }) });
    if (correction.status === 200) return confirm("corrected", 200);
    // A timeout/retry or concurrent identical request may already have applied
    // this exact correction. A 409 alone is never sufficient proof of success.
    if (correction.status === 409) {
      const checked = await call(url, { headers, cache: "no-store" });
      if (checked.status === 200 && checked.body.entry && checked.body.batch &&
          content(checked.body.entry as PayrollLine, checked.body.batch as Batch) === key) return confirm("unchanged", 200);
    }
    return fail(correction);
  }
  const posted = await call(`${destination}/payroll/v1/time-entries`, {
    method: "POST", headers, body: JSON.stringify({ batch, entries: [entry] }),
  });
  if (posted.status === 201) return confirm("imported", 201);
  if (posted.status === 409) {
    const checked = await call(url, { headers, cache: "no-store" });
    if (checked.status === 200 && checked.body.entry && checked.body.batch &&
        content(checked.body.entry as PayrollLine, checked.body.batch as Batch) === key) return confirm("unchanged", 200);
    return { status: 409, action: "failed", code: "content_conflict", error: "ADP already has different content for this sourceRef. Retry to reconcile the correction." };
  }
  return fail(posted);
}
