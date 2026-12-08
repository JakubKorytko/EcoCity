import { json, reply, methodNotAllowed } from "@/server/api/helpers";
import { findSession, getUserDetails } from "@/server/api/auth";

export default async function (req, res) {
  if (req.method !== "POST") return methodNotAllowed(res, ["POST"]);

  const { token } = await json(req);

  try {
    // Guests get a 200 so the console stays free of expected 4xx noise.
    const session = await findSession(req.db, token);
    const user = session && (await getUserDetails(req.db, session.userId));
    reply(res, 200, user ? { token: session.token, user } : {});
  } catch (error) {
    console.error("Error fetching session:", error);
    reply(res, 500, { error: "Internal Server Error" });
  }
}
