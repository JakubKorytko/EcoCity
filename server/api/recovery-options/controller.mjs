import { json, reply, methodNotAllowed, text } from "@/server/api/helpers";
import { QUESTIONS } from "@/server/database/mockData";
import { allow, clientIp } from "@/server/sandbox/rateLimit";

// Which proof a reset needs. Unknown emails look like ordinary accounts.
export default async function (req, res) {
  if (req.method !== "POST") return methodNotAllowed(res, ["POST"]);

  const email = text((await json(req)).email).toLowerCase();
  if (!email) return reply(res, 400, { error: "Email is required." });
  if (!allow(`recovery-options:${clientIp(req)}`, 30, 5 * 60 * 1000)) {
    return reply(res, 429, { error: "Too many attempts. Try again later." });
  }

  try {
    const [user] = await req.db.selectWhere("users", { email });
    reply(
      res,
      200,
      user?.securityHash
        ? { method: "questions", questions: QUESTIONS.map((q) => q.question) }
        : { method: "code" },
    );
  } catch (error) {
    console.error("Error reading recovery options:", error);
    reply(res, 500, { error: "Internal Server Error" });
  }
}
