import db, { ready, template } from "../database/db.mjs";
import { databasePath } from "../database/SQLiteORM.mjs";
import config, { sandboxEnabled } from "./config.mjs";
import { MAX_BODY_BYTES, readCookie } from "../api/helpers.mjs";
import { isSecure } from "../api/auth.mjs";
import { allow, clientIp } from "./rateLimit.mjs";
import { createTenant, getTenant, TenantLimitError } from "./tenants.mjs";
import { MAX_PHOTO_BYTES, sharedPhotosDir } from "../photos/store.mjs";

// Only these API routes start a sandbox; everything else reads the template or an existing sandbox.
const SANDBOX_STARTERS = new Set([
  "/api/login",
  "/api/register",
  "/api/demo-login",
  "/api/recover",
]);

const COOKIE = "demo";

const enabled = sandboxEnabled;

function refuse(res, status, error) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ error }));
}

// Sets req.db and req.photos to the visitor's sandbox; without one they get the read-only template and no photos.
export default async function sandbox(req, res) {
  await ready;

  // The framework routes on this normalized path, so the raw URL must not be matched here.
  const { type, value: route } = req.pigDescription ?? {};
  const isApi = type === "Api";

  const isUpload = isApi && route === "/api/photos" && req.method === "POST";
  const bodyLimit = isUpload ? MAX_PHOTO_BYTES : MAX_BODY_BYTES;
  if (Number(req.headers["content-length"]) > bodyLimit) {
    return refuse(res, 413, "Request is too large.");
  }

  if (!enabled) {
    req.db = db;
    req.photos = sharedPhotosDir;
    return;
  }

  const ip = clientIp(req);

  if (isApi && !allow(`api:${ip}`, config.apiPerMinute, 60 * 1000)) {
    return refuse(res, 429, "Too many requests. Slow down.");
  }

  let tenant = getTenant(readCookie(req, COOKIE));

  if (!tenant && req.method === "POST" && SANDBOX_STARTERS.has(route)) {
    if (!allow(`new:${ip}`, config.newTenantsPerHour, 60 * 60 * 1000)) {
      return refuse(res, 429, "Too many new demo accounts from this address.");
    }

    try {
      tenant = await createTenant(databasePath, ip);
    } catch (error) {
      if (error instanceof TenantLimitError) {
        return refuse(res, 503, "The demo is busy. Try again in a few minutes.");
      }
      throw error;
    }

    const maxAge = Math.floor(config.tenantMaxAgeMs / 1000);
    res.setHeader(
      "Set-Cookie",
      `${COOKIE}=${tenant.id}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${isSecure(req) ? "; Secure" : ""}`,
    );
  }

  req.db = tenant ? tenant.db : template;
  req.photos = tenant?.photos ?? null;
}
