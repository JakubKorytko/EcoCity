import { reply, methodNotAllowed } from "@/server/api/helpers";
import { bearerToken, findSession } from "@/server/api/auth";

export default async function (req, res) {
  if (req.method !== "POST") return methodNotAllowed(res, ["POST"]);

  try {
    const session = await findSession(req.db, bearerToken(req));
    if (!session) return reply(res, 404, { error: "Session not found." });

    await req.db.deleteWhere("activeSessions", { token: session.token });
    reply(res, 200, { message: "Logout successful." });
  } catch (error) {
    console.error("Error during logout:", error);
    reply(res, 500, { error: "Internal Server Error" });
  }
}
