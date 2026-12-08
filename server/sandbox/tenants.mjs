import fs from "fs";
import os from "os";
import path from "path";
import { randomBytes } from "crypto";
import SQLiteORM from "../database/SQLiteORM.mjs";
import config from "../config.mjs";

const tenantsDir = path.join(os.tmpdir(), "ecocity-tenants");
const tenants = new Map();

function getTenant(id) {
  const tenant = tenants.get(id);
  if (!tenant) return null;
  tenant.lastUsed = Date.now();
  return tenant;
}

// Frees a slot for a newcomer by dropping the least recently used of the given sandboxes.
function evictOldest(candidates) {
  const [oldest] = candidates.sort((a, b) => a.lastUsed - b.lastUsed);
  if (oldest) destroyTenant(oldest).catch(console.error);
}

// Copies the seeded template into a private database with its own sqlite3 process.
async function createTenant(templatePath, ip) {
  const ownedByIp = [...tenants.values()].filter((t) => t.ip === ip);
  if (ownedByIp.length >= config.tenantsPerIp) evictOldest(ownedByIp);
  if (tenants.size >= config.maxTenants) evictOldest([...tenants.values()]);

  const id = randomBytes(16).toString("hex");
  const file = path.join(tenantsDir, `${id}.sqlite`);
  fs.copyFileSync(templatePath, file);

  const now = Date.now();
  const pragmas = [
    "PRAGMA foreign_keys = ON",
    `PRAGMA max_page_count = ${config.tenantMaxPages}`,
  ];
  const db = new SQLiteORM(file, { pragmas });
  const photos = path.join(tenantsDir, `${id}-photos`);
  const tenant = { id, ip, file, photos, db, createdAt: now, lastUsed: now };
  tenants.set(id, tenant);

  return tenant;
}

async function destroyTenant(tenant) {
  tenants.delete(tenant.id);
  await tenant.db.close();
  fs.rmSync(tenant.file, { force: true });
  fs.rmSync(tenant.photos, { recursive: true, force: true });
}

function startReaper() {
  fs.mkdirSync(tenantsDir, { recursive: true });
  for (const name of fs.readdirSync(tenantsDir)) {
    try {
      fs.rmSync(path.join(tenantsDir, name), { recursive: true, force: true });
    } catch {
      // A file still locked by a leftover process is skipped; its name is never reused.
    }
  }

  setInterval(() => {
    const now = Date.now();
    for (const tenant of [...tenants.values()]) {
      const idle = now - tenant.lastUsed > config.tenantIdleMs;
      const old = now - tenant.createdAt > config.tenantMaxAgeMs;
      if (idle || old) destroyTenant(tenant).catch(console.error);
    }
  }, config.reaperMs).unref();
}

export { getTenant, createTenant, startReaper };
