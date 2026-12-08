import { json, reply, methodNotAllowed, text } from "@/server/api/helpers";
import { startSession } from "@/server/api/auth";
import {
  DUMMY_HASH,
  hashPassword,
  verifyPassword,
} from "@/server/database/password";
import { allow, clientIp } from "@/server/sandbox/rateLimit";
import config from "@/server/config";

const WINDOW_MS = 5 * 60 * 1000;

export default async function (req, res) {
  if (req.method !== "POST") return methodNotAllowed(res, ["POST"]);

  const body = await json(req);
  const email = text(body.email).toLowerCase();
  const password = typeof body.password === "string" ? body.password : "";

  if (!email || !password || password.length > 72) {
    return reply(res, 400, { error: "Email and password are required." });
  }

  const ip = clientIp(req);
  if (
    !allow(`login:${ip}`, config.loginPerIp, WINDOW_MS) ||
    !allow(`login:${ip}:${email}`, config.loginPerAccount, WINDOW_MS)
  ) {
    return reply(res, 429, {
      error: "Too many attempts. Try again in a few minutes.",
    });
  }

  try {
    const [user] = await req.db.selectWhere("users", { email });
    const valid = verifyPassword(password, user?.password ?? DUMMY_HASH);

    if (!user || !valid) {
      return reply(res, 401, { error: "Invalid email or password." });
    }

    const account = await startSession(
      req,
      res,
      user.id,
      body.remember === true,
    );
    if (!account) {
      return reply(res, 507, { error: "This demo sandbox is full." });
    }
    reply(res, 200, { user: account });
  } catch (error) {
    console.error("Error during login:", error);
    reply(res, 500, { error: "Internal Server Error" });
  }
}
