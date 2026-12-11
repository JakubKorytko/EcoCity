import {
  json,
  reply,
  methodNotAllowed,
  text,
  toId,
} from "@/server/api/helpers";
import { requireSession } from "@/server/api/auth";

async function createComment(req, res) {
  const session = await requireSession(req, res);
  if (!session) return;

  const body = await json(req);
  const reportId = toId(body.reportId);
  const content = text(body.content);

  if (reportId === null) {
    return reply(res, 400, { error: "Report is required." });
  }
  if (!content || content.length > 1000) {
    return reply(res, 400, { error: "Comment must be 1-1000 characters." });
  }

  const reports = await req.db.selectWhere("reports", { id: reportId });
  if (reports.length === 0) {
    return reply(res, 404, { error: "Report not found" });
  }

  const id = await req.db.insertInto("comments", {
    reportId,
    authorId: session.userId,
    content,
    createdAt: Date.now(),
  });

  if (!Number.isInteger(id)) {
    return reply(res, 507, { error: "This demo sandbox is full." });
  }

  const [comment] = await req.db.selectWhere("comments", { id });
  reply(res, 201, comment);
}

// The comments of one report, oldest first, each with its author's name and photo.
async function readComments(req, res) {
  const { reportId } = Object.fromEntries(
    new URLSearchParams(req.url.split("?")[1]),
  );

  const id = toId(reportId);
  if (id === null) return reply(res, 400, { error: "Report is required." });

  const rows = await req.db.queryRows(
    `SELECT c.id, c.reportId, c.authorId, c.content, c.createdAt, c.updatedAt,
      d.name AS authorName, d.avatar AS authorAvatar
    FROM comments c LEFT JOIN userDetails d ON d.id = c.authorId
    WHERE c.reportId = ${id}
    ORDER BY CAST(c.createdAt AS INTEGER), c.id`,
  );

  reply(
    res,
    200,
    rows.map(({ authorName, authorAvatar, ...comment }) => ({
      ...comment,
      author: {
        name: authorName || "Unknown User",
        avatar: authorAvatar || "/public/images/avatars/placeholder.png",
      },
    })),
  );
}

const handlers = {
  GET: readComments,
  HEAD: readComments,
  POST: createComment,
};

export default async (req, res) => {
  const handler = handlers[req.method];
  if (!handler) return methodNotAllowed(res, Object.keys(handlers));

  try {
    await handler(req, res);
  } catch (error) {
    console.error("Error handling comments:", error);
    reply(res, 500, { error: "Internal Server Error" });
  }
};
