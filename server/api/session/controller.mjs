import { reply, methodNotAllowed } from "@/server/api/helpers";
import { currentSession, getUserDetails } from "@/server/api/auth";
import { sandboxEnabled } from "@/server/sandbox/config";

export default async function (req, res) {
  if (req.method !== "POST") return methodNotAllowed(res, ["POST"]);

  try {
    // Guests get a 200 so the console stays free of expected 4xx noise.
    const session = await currentSession(req);
    const user = session && (await getUserDetails(req.db, session.userId));
    reply(res, 200, { demo: sandboxEnabled, ...(user && { user }) });
  } catch (error) {
    console.error("Error fetching session:", error);
    reply(res, 500, { error: "Internal Server Error" });
  }
}
