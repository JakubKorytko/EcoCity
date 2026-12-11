import CONST from "@Piglet/misc/CONST";

// Values from a .env file in the working directory; variables already set win over it.
try {
  process.loadEnvFile();
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

// Dev mode reloads modules on every request, which would drop the sandboxes, so it uses the one shared database.
const sandboxEnabled = process.env.DEMO_SANDBOX
  ? process.env.DEMO_SANDBOX === "1"
  : CONST.isProd;

const env = (name, fallback) => Number(process.env[name] ?? fallback);

const config = {
  // The password of the seeded accounts wherever they can be signed in to.
  demoPassword: process.env.DEMO_PASSWORD || "password123",

  geocoder: {
    url:
      process.env.GEOCODER_URL || "https://nominatim.openstreetmap.org/search",
    // Tried first when a key is set; Photon, which needs none, answers otherwise.
    suggestUrl:
      process.env.SUGGESTER_URL || "https://api.geoapify.com/v1/geocode/autocomplete",
    suggestKey: process.env.SUGGESTER_KEY || "",
    // Photon is built for search as you type, which the Nominatim policy forbids.
    fallbackSuggestUrl: "https://photon.komoot.io/api/",
    // Nominatim asks every application to identify itself.
    userAgent:
      process.env.GEOCODER_USER_AGENT ||
      "EcoCity/0.0.1 (github.com/JakubKorytko/EcoCity)",
  },

  // Live sandboxes, each one backed by its own sqlite3 process.
  maxTenants: env("DEMO_MAX_TENANTS", 25),
  tenantIdleMs: env("DEMO_TENANT_IDLE_MS", HOUR),
  tenantMaxAgeMs: env("DEMO_TENANT_MAX_AGE_MS", 3 * HOUR),
  // 4 KiB pages; the seeded template is about 11 pages.
  tenantMaxPages: env("DEMO_TENANT_MAX_PAGES", 256),

  photosPerTenant: env("DEMO_PHOTOS_PER_TENANT", 5),

  apiPerMinute: env("DEMO_API_PER_MINUTE", 120),
  newTenantsPerHour: env("DEMO_NEW_TENANTS_PER_HOUR", 5),
  tenantsPerIp: env("DEMO_TENANTS_PER_IP", 3),

  // Login attempts per 5 minutes and new accounts per hour, from one address.
  loginPerIp: env("DEMO_LOGINS_PER_IP", 30),
  loginPerAccount: env("DEMO_LOGINS_PER_ACCOUNT", 10),
  registerPerHour: env("DEMO_REGISTRATIONS_PER_HOUR", 10),

  // Behind a reverse proxy the client address comes from X-Forwarded-For.
  trustProxy: process.env.DEMO_TRUST_PROXY === "1",
  reaperMs: env("DEMO_REAPER_MS", MINUTE),
};

export { sandboxEnabled };
export default config;
