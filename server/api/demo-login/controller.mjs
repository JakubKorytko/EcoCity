import { json, reply, methodNotAllowed } from "@/server/api/helpers";
import { startSession } from "@/server/api/auth";
import { DEMO_ACCOUNTS } from "@/server/database/accounts";
import { sandboxEnabled } from "@/server/sandbox/config";

// One-click sign in to a seeded account, only where every visitor has a private copy.
export default async function (req, res) {
  if (req.method !== "POST") return methodNotAllowed(res, ["POST"]);
  if (!sandboxEnabled) return reply(res, 404, { error: "Not found." });

  const { role } = await json(req);
  const email = Object.hasOwn(DEMO_ACCOUNTS, role) ? DEMO_ACCOUNTS[role] : null;
  if (!email) return reply(res, 400, { error: "Unknown demo account." });

  try {
    const [account] = await req.db.selectWhere("users", { email });
    const user = account && (await startSession(req, res, account.id));
    if (!user) return reply(res, 507, { error: "This demo sandbox is full." });
    reply(res, 200, { user });
  } catch (error) {
    console.error("Error during demo login:", error);
    reply(res, 500, { error: "Internal Server Error" });
  }
}
