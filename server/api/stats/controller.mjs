import { reply, methodNotAllowed } from "@/server/api/helpers";
import { currentSession } from "@/server/api/auth";

const counts = (where = "") => `SELECT COUNT(*) AS total,
  COALESCE(SUM(status = 'Pending'), 0) AS pending,
  COALESCE(SUM(status = 'Resolved'), 0) AS resolved
  FROM reports ${where}`;

const numbers = (row) =>
  Object.fromEntries(Object.entries(row).map(([key, value]) => [key, Number(value)]));

export default async (req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    return methodNotAllowed(res, ["GET", "HEAD"]);
  }

  try {
    const [all] = await req.db.queryRows(counts());
    const [{ comments }] = await req.db.queryRows(
      "SELECT COUNT(*) AS comments FROM comments",
    );
    const stats = {
      ...numbers(all),
      open: Number(all.total) - Number(all.resolved),
      comments: Number(comments),
    };

    const session = await currentSession(req);
    if (session) {
      const [mine] = await req.db.queryRows(
        counts(`WHERE authorId = ${Number(session.userId)}`),
      );
      stats.mine = numbers(mine);
    }

    reply(res, 200, stats);
  } catch (error) {
    console.error("Error reading stats:", error);
    reply(res, 500, { error: "Internal Server Error" });
  }
};
