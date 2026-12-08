import CONST from "@Piglet/misc/CONST";
import SQLiteORM from "./SQLiteORM.mjs";
import secureSeededAccounts from "./accounts.mjs";
import { mockData, setupSchema } from "./helpers.mjs";
import { sandboxEnabled } from "../config.mjs";

const HOUR = 60 * 60 * 1000;

const db = new SQLiteORM();

// The seeded file doubles as the template every sandbox is copied from.
const ready = (async () => {
  await setupSchema(db);
  await mockData(db);
  await secureSeededAccounts(db, { sandboxEnabled, isProd: CONST.isProd });
  // The shared template must not carry sessions into sandboxes; without sandboxes they stay valid across restarts.
  if (sandboxEnabled) await db.query("DELETE FROM activeSessions");

  // Seed dates are relative to the first run; the demo shifts them so the newest report looks recent.
  const [row] = await db.queryRows(
    `SELECT MAX(CAST(createdAt AS INTEGER), CAST(COALESCE(NULLIF(updatedAt, ''), 0) AS INTEGER)) AS newest
      FROM reports ORDER BY newest DESC LIMIT 1`,
  );
  const newest = row?.newest;
  const shift = Date.now() - 2 * HOUR - Number(newest);
  if (sandboxEnabled && newest && shift > 6 * HOUR) {
    await db.query(
      `UPDATE statusHistory SET changedAt = changedAt + ${shift}`,
    );
    await db.query(`UPDATE reports SET createdAt = createdAt + ${shift},
      updatedAt = CASE WHEN updatedAt IS NULL OR updatedAt = '' THEN updatedAt ELSE updatedAt + ${shift} END`);
    await db.query(`UPDATE comments SET createdAt = createdAt + ${shift},
      updatedAt = CASE WHEN updatedAt IS NULL OR updatedAt = '' THEN updatedAt ELSE updatedAt + ${shift} END`);
  }
})();

// Visitors without a sandbox read the template through a handle that cannot write.
const template = sandboxEnabled
  ? new SQLiteORM(undefined, { readOnly: true })
  : db;

export { ready, template };
export default db;
