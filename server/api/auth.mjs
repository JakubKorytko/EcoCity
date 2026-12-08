import crypto from "crypto";
import { readCookie, reply } from "./helpers.mjs";
import config from "../config.mjs";

const DAY = 24 * 60 * 60 * 1000;

const SESSION_TTL_MS = DAY;
const REMEMBER_TTL_MS = 30 * DAY;

const SESSION_COOKIE = "session";

const isSecure = (req) =>
  !!req.socket.encrypted ||
  (config.trustProxy && req.headers["x-forwarded-proto"] === "https");

// Without a lifetime the cookie ends with the browser session.
function setCookie(req, res, value, maxAgeMs) {
  const age = maxAgeMs === undefined ? "" : `; Max-Age=${maxAgeMs / 1000}`;
  const secure = isSecure(req) ? "; Secure" : "";
  res.appendHeader(
    "Set-Cookie",
    `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax${age}${secure}`,
  );
}

// Stores a session and puts its token in the cookie. Returns the user, or null when it could not be stored.
async function startSession(req, res, userId, remember = false) {
  const ttl = remember ? REMEMBER_TTL_MS : SESSION_TTL_MS;
  const session = await generateToken(req.db, userId, ttl);
  if (!session) return null;
  setCookie(req, res, session.token, remember ? ttl : undefined);
  return session.user;
}

const clearSession = (req, res) => setCookie(req, res, "", 0);

async function getUserDetails(db, userId) {
  const [account] = await db.selectWhere("users", { id: userId });
  if (!account) return null;
  const [details = {}] = await db.selectWhere("userDetails", { id: userId });
  return {
    id: account.id,
    email: account.email,
    role: account.role || "user",
    name: details.name || "Unknown User",
    avatar: details.avatar || "/public/images/avatars/placeholder.png",
  };
}

// The live session for a token, or null; an expired one is removed.
async function findSession(db, token) {
  if (typeof token !== "string" || !token) return null;
  const [session] = await db.selectWhere("activeSessions", { token });
  if (!session) return null;
  if (Number(session.expiresAt) > Date.now()) return session;
  await db.deleteWhere("activeSessions", { token });
  return null;
}

// Returns null when the session could not be stored.
async function generateToken(db, userId, ttl) {
  const user = await getUserDetails(db, userId);
  if (!user) return null;

  const token = crypto.randomBytes(16).toString("hex");
  const stored = await db.insertInto("activeSessions", {
    userId: user.id,
    email: user.email,
    token,
    createdAt: Date.now(),
    expiresAt: Date.now() + ttl,
  });

  return Number.isInteger(stored) ? { token, user } : null;
}

const currentSession = (req) =>
  findSession(req.db, readCookie(req, SESSION_COOKIE));

// Returns the session from the cookie, or answers 401 and returns null.
async function requireSession(req, res) {
  const session = await currentSession(req);
  if (!session) reply(res, 401, { error: "Sign in to do this." });
  return session;
}

export {
  SESSION_TTL_MS,
  REMEMBER_TTL_MS,
  SESSION_COOKIE,
  isSecure,
  startSession,
  clearSession,
  getUserDetails,
  findSession,
  currentSession,
  requireSession,
};
