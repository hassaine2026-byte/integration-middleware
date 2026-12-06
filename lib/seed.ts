// Seed data for the middleware. seedAll overwrites every table, so it is
// safe to run again and again. Called by POST /api/seed and POST /api/reset.

import { writeTable } from "./db";
import type { Mapping, Settings, Xref } from "./types";

// Defaults come from env vars when set, otherwise empty strings. The user
// enters the real Deltek and ADP base URLs on the Connections page.
export function defaultSettings(): Settings {
  return {
    deltekBaseUrl: process.env.DELTEK_BASE_URL || "",
    deltekUser: process.env.DELTEK_USER || "",
    deltekPass: process.env.DELTEK_PASS || "",
    adpBaseUrl: process.env.ADP_BASE_URL || "",
    adpUser: process.env.ADP_USER || "",
    adpPass: process.env.ADP_PASS || "",
    simulateExpiredToken: false,
    simulateAdpOutage: false,
  };
}

// Paycode mappings at the start. TRV is unmapped on purpose: TRVL exists
// in ADP, and adding TRV -> TRVL is part of the fix loop.
export const SEED_MAPPINGS: Mapping[] = [
  { deltekPaycode: "REG", adpPaycode: "REG" },
  { deltekPaycode: "OT", adpPaycode: "OT" },
  { deltekPaycode: "VAC", adpPaycode: "VAC" },
  { deltekPaycode: "SICK", adpPaycode: "SICK" },
  { deltekPaycode: "HOL", adpPaycode: "HOL" },
];

// Employee cross-reference at the start. Tom (E-1004) is missing on purpose.
export const SEED_XREFS: Xref[] = [
  { deltekId: "E-1001", adpAssociateId: "A-1001" },
  { deltekId: "E-1002", adpAssociateId: "A-1002" },
  { deltekId: "E-1003", adpAssociateId: "A-1003" },
  { deltekId: "E-1005", adpAssociateId: "A-1005" },
];

export async function seedAll(): Promise<Record<string, number>> {
  // Overwrite every table with the seed, settings included. Connection
  // defaults come from env vars, so a reset restores those defaults.
  await writeTable("settings", [defaultSettings()]);
  await writeTable("mappings", SEED_MAPPINGS);
  await writeTable("xrefs", SEED_XREFS);
  await writeTable("runs", []);
  await writeTable("deliveries", []);

  return {
    settings: 1,
    mappings: SEED_MAPPINGS.length,
    xrefs: SEED_XREFS.length,
    runs: 0,
  };
}
