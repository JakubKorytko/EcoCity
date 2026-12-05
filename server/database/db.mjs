import SQLiteORM from "./SQLiteORM.mjs";
import { mockData, setupSchema } from "./helpers.mjs";

const db = new SQLiteORM();

// The seeded file doubles as the template every sandbox is copied from.
export const ready = (async () => {
  await setupSchema(db);
  await mockData(db);
  await db.query("DELETE FROM activeSessions");
})();

export default db;
