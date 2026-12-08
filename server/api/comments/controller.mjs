import {
  json,
  reply,
  methodNotAllowed,
  text,
  toId,
  paginate,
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

async function readComments(req, res) {
  const { from, to, reportId } = Object.fromEntries(
    new URLSearchParams(req.url.split("?")[1]),
  );

  let comments = await req.db.selectAll("comments");
  if (reportId !== undefined) {
    comments = comments.filter(
      (comment) => String(comment.reportId) === String(toId(reportId)),
    );
  }

  reply(res, 200, paginate(comments, from, to));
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
