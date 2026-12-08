import config from "../config.mjs";

const windows = new Map();

// One IPv6 host usually holds a whole /64, so those addresses count as one.
function network(address) {
  if (!address.includes(":") || address.includes(".")) return address;
  const [head, tail = ""] = address.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const gap = address.includes("::") ? 8 - left.length - right.length : 0;
  const groups = [...left, ...Array(Math.max(0, gap)).fill("0"), ...right];
  return `${groups.slice(0, 4).join(":")}::/64`;
}

function clientIp(req) {
  if (config.trustProxy) {
    const forwarded = req.headers["x-forwarded-for"];
    // The last entry is the one the trusted proxy added; earlier ones come from the client.
    if (forwarded) return network(String(forwarded).split(",").at(-1).trim());
  }
  return network(req.socket.remoteAddress ?? "unknown");
}

// Fixed window counter. Returns false once `limit` hits per `windowMs` are used up.
function allow(key, limit, windowMs) {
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

export { clientIp, allow };
