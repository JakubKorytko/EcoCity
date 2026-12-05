import { json } from "@/server/api/helpers";
import { requireSession } from "@/server/api/auth";

function reply(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(body));
}

async function createComment(req, res) {
  const session = await requireSession(req, res);
  if (!session) return;

  const body = await json(req);
  const reportId = parseInt(body.reportId, 10);
  const content = String(body.content ?? "").trim();

  if (!Number.isInteger(reportId)) {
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

export default async (req, res) => {
  if (req.method === "POST") {
    try {
      return await createComment(req, res);
    } catch (error) {
      console.error("Error creating comment:", error);
      return reply(res, 500, { error: "Internal Server Error" });
    }
  }

  const params = Object.fromEntries(
    new URLSearchParams(req.url.split("?")[1]).entries(),
  );

  const { from, to, reportId } = params;

  try {
    let filteredComments = await req.db.selectAll("comments");

    if (reportId) {
      filteredComments = filteredComments.filter(
        (comment) => String(comment.reportId) === String(parseInt(reportId)),
      );
    }

    const paginatedComments = filteredComments.slice(
      from ? Math.max(parseInt(from), 0) : 0,
      to
        ? Math.min(parseInt(to) + 1, filteredComments.length)
        : filteredComments.length,
    );

    res.setHeader("Content-Type", "application/json");
    res.statusCode = 200;
    res.end(JSON.stringify(paginatedComments));
  } catch (error) {
    console.error("Error fetching comments:", error);
    res.statusCode = 500;
    res.end(JSON.stringify({ error: "Internal Server Error" }));
  }
};
