import crypto from "crypto";

async function getUserDetails(db, user) {
  const userDetails = await db.selectWhere("userDetails", { id: user.id });
  const details = userDetails[0] || {};
  const [account] = await db.selectWhere("users", { id: user.id });
  return {
    id: user.id,
    email: user.email,
    role: account?.role || "user",
    name: details.name || "Unknown User",
    avatar: details.avatar || "/public/images/avatars/placeholder.png",
  };
}

export async function generateToken(db, user) {
  const details = await getUserDetails(db, user);

  if (!details) return null;

  const token = crypto.randomBytes(16).toString("hex");
  const session = {
    userId: details.id,
    email: details.email,
    token: token,
    createdAt: Date.now(),
  };

  await db.insertInto("activeSessions", session);

  return {
    token: token,
    user: {
      ...details,
      avatar: details.avatar,
    },
  };
}

// Returns the session for the Bearer token, or answers 401 and returns null.
export async function requireSession(req, res) {
  const token = (req.headers["authorization"] ?? "").split(" ")[1];
  const sessions = token
    ? await req.db.selectWhere("activeSessions", { token })
    : [];

  if (sessions.length === 0) {
    res.statusCode = 401;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ error: "Sign in to do this." }));
    return null;
  }

  return sessions[0];
}

export default async function authMiddleware(req, res, next) {
  const authHeader = req.headers["authorization"];
  if (!authHeader) {
    res.statusCode = 401;
    res.end(JSON.stringify({ error: "Authorization header missing" }));
    return;
  }

  const token = authHeader.split(" ")[1];
  const sessions = await req.db.selectWhere("activeSessions", { token });
  if (sessions.length === 0) {
    res.statusCode = 401;
    res.end(JSON.stringify({ error: "Invalid or missing token" }));
    return;
  }

  // Attach the session to the request object
  req.session = sessions[0];
  next();
}
