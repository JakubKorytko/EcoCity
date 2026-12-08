export const MAX_BODY_BYTES = 100 * 1024;

// NUL cannot be stored through the sqlite3 CLI, so a body carrying it counts as unreadable.
function rejectNul(key, value) {
  const hasNul = (text) => text.includes(String.fromCharCode(0));
  if (hasNul(key) || (typeof value === "string" && hasNul(value))) {
    throw new Error("NUL in request body");
  }
  return value;
}

// Always resolves to an object; an unreadable or oversized body becomes {}.
async function json(req) {
  const chunks = [];
  let size = 0;

  try {
    for await (const chunk of req) {
      size += chunk.length;
      if (size <= MAX_BODY_BYTES) chunks.push(chunk);
    }
    if (size > MAX_BODY_BYTES) return {};
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8"), rejectNul);
    return body && typeof body === "object" ? body : {};
  } catch {
    return {};
  }
}

function reply(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(body));
}

function methodNotAllowed(res, allowed) {
  res.setHeader("Allow", allowed.join(", "));
  reply(res, 405, { error: "Method not allowed." });
}

// The trimmed string, or "" for anything that is not a string.
const text = (value) => (typeof value === "string" ? value.trim() : "");

// A non-negative integer given as a number or a string of digits, otherwise null.
const toId = (value) =>
  !Array.isArray(value) && /^\d{1,15}$/.test(String(value))
    ? Number(value)
    : null;

// `from` and `to` are inclusive indexes taken from the query string.
function paginate(list, from, to) {
  const start = toId(from) ?? 0;
  const end = toId(to) === null ? list.length : toId(to) + 1;
  return list.slice(start, end);
}

function readCookie(req, name) {
  for (const part of (req.headers.cookie ?? "").split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key !== name) continue;
    const value = rest.join("=");
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }
  return null;
}

function generateRandomPolishGeoLocation() {
  const lat = (Math.random() * (54.9 - 49.0) + 49.0).toFixed(6);
  const lon = (Math.random() * (24.2 - 14.1) + 14.1).toFixed(6);
  return {
    latitude: parseFloat(lat),
    longitude: parseFloat(lon),
  };
}

async function getCityNameFromCoords(lat, lon) {
  const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}`;

  const response = await fetch(url, {
    headers: { "User-Agent": "EcoCity/0.0.1 (github.com/JakubKorytko/EcoCity)" },
  });

  if (!response.ok) {
    throw new Error(`Nominatim request failed: ${response.status}`);
  }

  const data = await response.json();
  const address = data.address;

  return (
    address?.city ||
    address?.town ||
    address?.village ||
    address?.hamlet ||
    "Unknown"
  );
}

export {
  json,
  reply,
  methodNotAllowed,
  text,
  toId,
  paginate,
  readCookie,
  getCityNameFromCoords,
  generateRandomPolishGeoLocation,
};
