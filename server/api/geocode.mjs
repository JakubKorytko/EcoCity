const SEARCH_URL = "https://nominatim.openstreetmap.org/search";
const USER_AGENT = "EcoCity/0.0.1 (github.com/JakubKorytko/EcoCity)";

const CACHE_LIMIT = 500;
const TIMEOUT_MS = 4000;
// The Nominatim usage policy allows at most one request per second.
const INTERVAL_MS = 1100;
const MAX_WAITING = 5;

const cache = new Map();
let waiting = 0;
let turn = Promise.resolve();

async function lookUp(query) {
  const url = `${SEARCH_URL}?format=jsonv2&limit=1&q=${encodeURIComponent(query)}`;
  const response = await fetch(url, {
    headers: { "User-Agent": USER_AGENT, "Accept-Language": "en" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`Nominatim answered ${response.status}`);

  const [match] = await response.json();
  const latitude = Number(match?.lat);
  const longitude = Number(match?.lon);
  return Number.isFinite(latitude) && Number.isFinite(longitude)
    ? { latitude, longitude }
    : null;
}

// Coordinates of a place name, or null when it is unknown or the service cannot be asked.
export default async function geocode(place) {
  const key = place.toLowerCase().replace(/\s+/g, " ");
  if (cache.has(key)) return cache.get(key);
  if (waiting >= MAX_WAITING) return null;

  waiting++;
  const result = turn.then(() => lookUp(key));
  turn = result
    .catch(() => {})
    .then(() => new Promise((resolve) => setTimeout(resolve, INTERVAL_MS)));

  try {
    const coordinates = await result;
    if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value);
    cache.set(key, coordinates);
    return coordinates;
  } catch (error) {
    console.warn("Geocoding failed:", error.message);
    return null;
  } finally {
    waiting--;
  }
}
