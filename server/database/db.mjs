import SQLiteORM from "./SQLiteORM.mjs";
import { mockData, setupSchema } from "./helpers.mjs";
import { sandboxEnabled } from "../sandbox/config.mjs";

const db = new SQLiteORM();

// The seeded file doubles as the template every sandbox is copied from.
export const ready = (async () => {
  await setupSchema(db);
  await mockData(db);
  // The shared template must not carry sessions into sandboxes; without sandboxes they stay valid across restarts.
  if (sandboxEnabled) await db.query("DELETE FROM activeSessions");
})();

export default db;
