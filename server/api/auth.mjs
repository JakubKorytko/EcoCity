import crypto from "crypto";
import { reply } from "./helpers.mjs";

const DAY = 24 * 60 * 60 * 1000;

export const SESSION_TTL_MS = 7 * DAY;

export async function getUserDetails(db, userId) {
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
export async function findSession(db, token) {
  if (typeof token !== "string" || !token) return null;
  const [session] = await db.selectWhere("activeSessions", { token });
  if (!session) return null;
  if (Number(session.expiresAt) > Date.now()) return session;
  await db.deleteWhere("activeSessions", { token });
  return null;
}

// Returns null when the session could not be stored.
export async function generateToken(db, userId, ttl = SESSION_TTL_MS) {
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

export const bearerToken = (req) =>
  (req.headers["authorization"] ?? "").split(" ")[1];

// Returns the session for the Bearer token, or answers 401 and returns null.
export async function requireSession(req, res) {
  const session = await findSession(req.db, bearerToken(req));
  if (!session) reply(res, 401, { error: "Sign in to do this." });
  return session;
}
