import { json, reply, methodNotAllowed, text } from "@/server/api/helpers";
import { hashPassword, verifyPassword } from "@/server/database/password";
import {
  newRecoveryCode,
  normalizeAnswers,
  normalizeCode,
} from "@/server/database/accounts";
import { allow, clientIp } from "@/server/sandbox/rateLimit";

const WINDOW_MS = 15 * 60 * 1000;

const DUMMY_HASH = hashPassword("no account uses this");

export default async function (req, res) {
  if (req.method !== "POST") return methodNotAllowed(res, ["POST"]);

  const body = await json(req);
  const email = text(body.email).toLowerCase();
  const password = typeof body.password === "string" ? body.password : "";
  const answers = Array.isArray(body.answers) ? body.answers.map(text) : null;
  const proof = answers
    ? normalizeAnswers(answers)
    : normalizeCode(text(body.code));

  if (!email || !proof || proof.length > 200) {
    return reply(res, 400, { error: "Fill in every field." });
  }
  if (password.length < 8 || password.length > 72) {
    return reply(res, 400, { error: "Password must be 8-72 characters." });
  }

  const ip = clientIp(req);
  if (
    !allow(`recover:${ip}`, 20, WINDOW_MS) ||
    !allow(`recover:${ip}:${email}`, 5, WINDOW_MS)
  ) {
    return reply(res, 429, { error: "Too many attempts. Try again later." });
  }

  try {
    const [user] = await req.db.selectWhere("users", { email });
    const stored = answers ? user?.securityHash : user?.recoveryHash;
    const valid = verifyPassword(proof, stored || DUMMY_HASH);

    if (!stored || !valid) {
      return reply(res, 401, { error: "That does not match our records." });
    }

    // A used code is replaced; questions stay as they are.
    const next = answers ? null : newRecoveryCode();
    const saved = await req.db.updateWhere(
      "users",
      {
        password: hashPassword(password),
        ...(next && { recoveryHash: next.hash }),
      },
      { id: user.id },
    );
    if (!saved) {
      return reply(res, 507, { error: "This demo sandbox is full." });
    }
    await req.db.deleteWhere("activeSessions", { userId: user.id });

    reply(res, 200, next ? { recoveryCode: next.code } : {});
  } catch (error) {
    console.error("Error during recovery:", error);
    reply(res, 500, { error: "Internal Server Error" });
  }
}
