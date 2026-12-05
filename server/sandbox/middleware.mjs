import CONST from "@Piglet/misc/CONST";
import db, { ready } from "../database/db.mjs";
import { databasePath } from "../database/SQLiteORM.mjs";
import config from "./config.mjs";
import { allow, clientIp } from "./rateLimit.mjs";
import { createTenant, getTenant, TenantLimitError } from "./tenants.mjs";

// Only these calls start a sandbox; everything else reads the shared template or an existing sandbox.
const SANDBOX_STARTERS = new Set(["/api/login", "/api/register"]);

const COOKIE = "demo";

// Dev mode reloads modules on every request, which would drop the sandboxes, so it uses the one shared database.
const enabled = process.env.DEMO_SANDBOX
  ? process.env.DEMO_SANDBOX === "1"
  : CONST.isProd;

function readCookie(req, name) {
  for (const part of (req.headers.cookie ?? "").split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=");
  }
  return null;
}

function refuse(res, status, error) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ error }));
}

// Sets req.db to the visitor's sandbox, or to the shared read-only template when they have none yet.
export default async function sandbox(req, res) {
  await ready;

  if (!enabled) {
    req.db = db;
    return;
  }

  const url = req.url.split("?")[0];
  const isApi = url.startsWith("/api/");
  const ip = clientIp(req);

  if (isApi && !allow(`api:${ip}`, config.apiPerMinute, 60 * 1000)) {
    return refuse(res, 429, "Too many requests. Slow down.");
  }

  let tenant = getTenant(readCookie(req, COOKIE));

  if (!tenant && req.method === "POST" && SANDBOX_STARTERS.has(url)) {
    if (!allow(`new:${ip}`, config.newTenantsPerHour, 60 * 60 * 1000)) {
      return refuse(res, 429, "Too many new demo accounts from this address.");
    }

    try {
      tenant = await createTenant(databasePath);
    } catch (error) {
      if (error instanceof TenantLimitError) {
        return refuse(res, 503, "The demo is busy. Try again in a few minutes.");
      }
      throw error;
    }

    const maxAge = Math.floor(config.tenantMaxAgeMs / 1000);
    res.setHeader(
      "Set-Cookie",
      `${COOKIE}=${tenant.id}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`,
    );
  }

  req.db = tenant ? tenant.db : db;
}
