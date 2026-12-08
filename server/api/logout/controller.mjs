import { reply, methodNotAllowed } from "@/server/api/helpers";
import { clearSession, currentSession } from "@/server/api/auth";

export default async function (req, res) {
  if (req.method !== "POST") return methodNotAllowed(res, ["POST"]);

  try {
    const session = await currentSession(req);
    clearSession(req, res);
    if (session) {
      await req.db.deleteWhere("activeSessions", { token: session.token });
    }
    reply(res, 200, { message: "Logout successful." });
  } catch (error) {
    console.error("Error during logout:", error);
    reply(res, 500, { error: "Internal Server Error" });
  }
}
