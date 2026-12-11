import config from "@/server/config";

const CACHE_LIMIT = 300;
// The keyed service is fast, so a slow answer is not worth waiting for; the free one is slower.
const KEYED_TIMEOUT_MS = 2000;
const FALLBACK_TIMEOUT_MS = 12000;
const MAX_LABEL = 100;
// Typing is bursty, so the number of lookups running at once is capped for the whole server.
const MAX_RUNNING = 4;

// The keyed service allows 5 requests per second; one is left spare.
const KEYED_PER_SECOND = 4;

const cache = new Map();
// Identical lookups that are still running share one request.
const pending = new Map();
let running = 0;
const keyedStarts = [];

// True while the keyed service still has room in the last second.
function keyedHasRoom() {
  const now = Date.now();
  while (keyedStarts.length && now - keyedStarts[0] >= 1000) keyedStarts.shift();
  if (keyedStarts.length >= KEYED_PER_SECOND) return false;
  keyedStarts.push(now);
  return true;
}

const unique = (parts) => [...new Set(parts.filter(Boolean))];

function toSuggestion({ geometry, properties: p = {} }) {
  const [longitude, latitude] = geometry?.coordinates ?? [];
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;

  const street = [p.street, p.housenumber].filter(Boolean).join(" ");
  const label = unique([p.name, street, p.district, p.city, p.country])
    .join(", ")
    .slice(0, MAX_LABEL);
  return label ? { label, latitude, longitude } : null;
}

async function lookUp(url, timeout) {
  const response = await fetch(url, {
    headers: { "User-Agent": config.geocoder.userAgent },
    signal: AbortSignal.timeout(timeout),
  });
  if (!response.ok) throw new Error(`Suggestions answered ${response.status}`);

  const { features = [] } = await response.json();
  const found = features.map(toSuggestion).filter(Boolean);
  // Different buildings of one square share a label, and the list would repeat it.
  return found.filter(
    (item, index) => found.findIndex((other) => other.label === item.label) === index,
  );
}

// The keyed service first when there is a key, then the free one.
async function lookUpAny(query) {
  const { suggestUrl, suggestKey, fallbackSuggestUrl } = config.geocoder;
  const text = encodeURIComponent(query);
  if (suggestKey && keyedHasRoom()) {
    const keyed = `${suggestUrl}?limit=5&lang=en&text=${text}&apiKey=${encodeURIComponent(suggestKey)}`;
    try {
      return await lookUp(keyed, KEYED_TIMEOUT_MS);
    } catch (error) {
      console.warn("Keyed place suggestions failed:", error.message);
    }
  }
  return lookUp(`${fallbackSuggestUrl}?limit=5&lang=en&q=${text}`, FALLBACK_TIMEOUT_MS);
}

// Places matching a partly typed name; an empty list when the service cannot be asked.
async function suggest(query) {
  const key = query.toLowerCase().replace(/\s+/g, " ");
  if (cache.has(key)) return cache.get(key);
  if (pending.has(key)) return pending.get(key);
  if (running >= MAX_RUNNING) return [];

  running++;
  const task = lookUpAny(key)
    .then((found) => {
      if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value);
      cache.set(key, found);
      return found;
    })
    .catch((error) => {
      console.warn("Place suggestions failed:", error.message);
      return [];
    })
    .finally(() => {
      running--;
      pending.delete(key);
    });
  pending.set(key, task);
  return task;
}

export default suggest;
