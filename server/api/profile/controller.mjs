import { json, reply, methodNotAllowed, text } from "@/server/api/helpers";
import { requireSession, getUserDetails } from "@/server/api/auth";
import { withReportLock } from "@/server/api/reportAccess";
import {
  newRecoveryCode,
  normalizeAnswers,
  normalizeCode,
} from "@/server/database/accounts";
import { verifyPassword } from "@/server/database/password";
import { allow, clientIp } from "@/server/sandbox/rateLimit";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const WINDOW_MS = 15 * 60 * 1000;
const CODE_TRIES = 5;

const full = (res) => reply(res, 507, { error: "This demo sandbox is full." });

// Changes the signed in user's name and, with the recovery proof, the e-mail; a used code is replaced.
async function updateProfile(req, res) {
  const session = await requireSession(req, res);
  if (!session) return;

  const body = await json(req);
  const name = body.name === undefined ? undefined : text(body.name);
  const email =
    body.email === undefined ? undefined : text(body.email).toLowerCase();

  if (name !== undefined && (name.length < 2 || name.length > 60)) {
    return reply(res, 400, { error: "Name must be 2-60 characters." });
  }
  if (email !== undefined && (!EMAIL_RE.test(email) || email.length > 100)) {
    return reply(res, 400, { error: "Enter a valid email address." });
  }

  await withReportLock(req.db, `user:${session.userId}`, async () => {
    const [account] = await req.db.selectWhere("users", { id: session.userId });
    if (!account) return reply(res, 401, { error: "Sign in to do this." });

    const changesEmail = email !== undefined && email !== account.email;
    if (changesEmail) {
      // Seeded accounts prove it with questions, registered ones with their code.
      const asksQuestions = Boolean(account.securityHash);
      const stored = account.securityHash || account.recoveryHash;
      if (!stored) {
        return reply(res, 403, {
          error: "This account has no way to prove it is you, so its e-mail stays as it is.",
        });
      }
      const ip = clientIp(req);
      if (!allow(`profile:${ip}:${account.id}`, CODE_TRIES, WINDOW_MS)) {
        return reply(res, 429, { error: "Too many attempts. Try again later." });
      }
      const proof = asksQuestions
        ? normalizeAnswers(Array.isArray(body.answers) ? body.answers.map(text) : [])
        : normalizeCode(text(body.code));
      if (!proof || proof.length > 200 || !verifyPassword(proof, stored)) {
        return reply(res, 401, {
          error: asksQuestions
            ? "Those answers do not match."
            : "That recovery code does not match.",
        });
      }
      const [taken] = await req.db.selectWhere("users", { email });
      if (taken) {
        return reply(res, 409, {
          error: "An account with this email already exists.",
        });
      }
    }

    if (name !== undefined) {
      const saved = await req.db.updateWhere("userDetails", { name }, { id: account.id });
      if (!saved) return full(res);
    }
    let next = null;
    if (changesEmail) {
      next = account.securityHash ? null : newRecoveryCode();
      const saved = await req.db.updateWhere(
        "users",
        { email, ...(next && { recoveryHash: next.hash }) },
        { id: account.id },
      );
      if (!saved) return full(res);
      await req.db.updateWhere("activeSessions", { email }, { userId: account.id });
    }

    reply(res, 200, {
      user: await getUserDetails(req.db, account.id),
      ...(next && { recoveryCode: next.code }),
    });
  });
}

export default async function (req, res) {
  if (req.method !== "PATCH") return methodNotAllowed(res, ["PATCH"]);

  try {
    await updateProfile(req, res);
  } catch (error) {
    console.error("Error updating profile:", error);
    reply(res, 500, { error: "Internal Server Error" });
  }
}
