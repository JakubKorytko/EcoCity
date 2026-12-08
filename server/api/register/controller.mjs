import { json, reply, methodNotAllowed, text } from "@/server/api/helpers";
import { generateToken } from "@/server/api/auth";
import { hashPassword } from "@/server/database/password";
import { allow, clientIp } from "@/server/sandbox/rateLimit";
import config from "@/server/sandbox/config";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const HOUR = 60 * 60 * 1000;

export default async function (req, res) {
  if (req.method !== "POST") return methodNotAllowed(res, ["POST"]);

  const body = await json(req);
  const email = text(body.email).toLowerCase();
  const name = text(body.name);
  const password = typeof body.password === "string" ? body.password : "";

  if (!EMAIL_RE.test(email) || email.length > 100) {
    return reply(res, 400, { error: "Enter a valid email address." });
  }
  if (name.length < 2 || name.length > 60) {
    return reply(res, 400, { error: "Name must be 2-60 characters." });
  }
  if (password.length < 8 || password.length > 72) {
    return reply(res, 400, { error: "Password must be 8-72 characters." });
  }
  if (!allow(`register:${clientIp(req)}`, config.registerPerHour, HOUR)) {
    return reply(res, 429, { error: "Too many new accounts. Try again later." });
  }

  const full = () => reply(res, 507, { error: "This demo sandbox is full." });

  try {
    const existing = await req.db.selectWhere("users", { email });
    if (existing.length > 0) {
      return reply(res, 409, {
        error: "An account with this email already exists.",
      });
    }

    const id = await req.db.insertInto("users", {
      email,
      password: hashPassword(password),
      role: "user",
    });
    if (!Number.isInteger(id)) return full();

    const details = await req.db.insertInto("userDetails", {
      id,
      name,
      avatar: "/public/images/avatars/placeholder.png",
    });
    const session = Number.isInteger(details)
      ? await generateToken(req.db, id)
      : null;

    if (!session) {
      await req.db.deleteWhere("userDetails", { id });
      await req.db.deleteWhere("users", { id });
      return full();
    }

    reply(res, 201, session);
  } catch (error) {
    console.error("Error during registration:", error);
    reply(res, 500, { error: "Internal Server Error" });
  }
}
