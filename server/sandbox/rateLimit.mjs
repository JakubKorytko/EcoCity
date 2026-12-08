import config from "./config.mjs";

const windows = new Map();

export function clientIp(req) {
  if (config.trustProxy) {
    const forwarded = req.headers["x-forwarded-for"];
    // The last entry is the one the trusted proxy added; earlier ones come from the client.
    if (forwarded) return String(forwarded).split(",").at(-1).trim();
  }
  return req.socket.remoteAddress ?? "unknown";
}

// Fixed window counter. Returns false once `limit` hits per `windowMs` are used up.
export function allow(key, limit, windowMs) {
  const now = Date.now();
  const entry = windows.get(key);

  if (!entry || now >= entry.resetAt) {
    windows.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }

  entry.count += 1;
  return entry.count <= limit;
}

setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of windows) {
    if (now >= entry.resetAt) windows.delete(key);
  }
}, 60 * 1000).unref();
