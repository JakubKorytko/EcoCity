import db from "@/server/database/db";
import { json } from "@/server/api/helpers";
import { generateToken } from "@/server/api/auth";
import { hashPassword } from "@/server/database/password";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function fail(res, status, error) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  return res.end(JSON.stringify({ error }));
}

export default async function (req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return fail(res, 405, "Method not allowed. Use POST.");
  }

  const body = await json(req);
  const email = String(body.email ?? "").trim().toLowerCase();
  const name = String(body.name ?? "").trim();
  const password = String(body.password ?? "");

  if (!EMAIL_RE.test(email) || email.length > 100) {
    return fail(res, 400, "Enter a valid email address.");
  }
  if (name.length < 2 || name.length > 60) {
    return fail(res, 400, "Name must be 2-60 characters.");
  }
  if (password.length < 8 || password.length > 72) {
    return fail(res, 400, "Password must be 8-72 characters.");
  }

  try {
    const existing = await db.selectWhere("users", { email });
    if (existing.length > 0) {
      return fail(res, 409, "An account with this email already exists.");
    }

    const id = await db.insertInto("users", {
      email,
      password: hashPassword(password),
      role: "user",
    });
    if (!Number.isInteger(id)) {
      return fail(res, 409, "An account with this email already exists.");
    }
    await db.insertInto("userDetails", {
      id,
      name,
      avatar: "/public/images/avatars/placeholder.png",
    });

    const session = await generateToken({ id: String(id), email });
    res.statusCode = 201;
    res.setHeader("Content-Type", "application/json");
    return res.end(JSON.stringify(session));
  } catch (error) {
    console.error("Error during registration:", error);
    return fail(res, 500, "Internal Server Error");
  }
}
