import { json } from "@/server/api/helpers";

export default async function (req, res) {
  if (req.method !== "POST") {
    res.statusCode = 405;
    res.setHeader("Allow", "POST");
    return res.end(JSON.stringify({ error: "Method not allowed. Use POST." }));
  }

  const { token } = await json(req);

  // Guests have no token; a 200 keeps the console free of expected 4xx noise.
  if (!token) {
    res.setHeader("Content-Type", "application/json");
    return res.end(JSON.stringify({}));
  }

  try {
    const sessions = await req.db.selectWhere("activeSessions", { token });

    if (sessions.length === 0) {
      res.setHeader("Content-Type", "application/json");
      return res.end(JSON.stringify({}));
    }

    const session = sessions[0];

    const userDetails = await req.db.selectWhere("userDetails", {
      id: session.userId,
    });
    const details = userDetails[0] || {};
    const [account] = await req.db.selectWhere("users", { id: session.userId });
    const user = {
      id: session.userId,
      email: session.email,
      role: account?.role || "user",
      name: details.name || "Unknown User",
      avatar: details.avatar || "/public/images/avatars/placeholder.png",
    };

    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json");
    return res.end(
      JSON.stringify({
        token: session.token,
        user,
      }),
    );
  } catch (error) {
    console.error("Error fetching session:", error);
    res.statusCode = 500;
    return res.end(JSON.stringify({ error: "Internal Server Error" }));
  }
}
