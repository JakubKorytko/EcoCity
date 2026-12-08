import { reply, toId } from "@/server/api/helpers";
import { requireSession } from "@/server/api/auth";

const locks = new WeakMap();

// Runs changes to one report's photo and row one after another, so no file is left unreferenced.
function withReportLock(db, id, task) {
  const pending = locks.get(db) ?? new Map();
  locks.set(db, pending);

  const result = (pending.get(id) ?? Promise.resolve()).then(task);
  const settled = result.catch(() => {});
  pending.set(id, settled);
  settled.then(() => pending.get(id) === settled && pending.delete(id));
  return result;
}

async function findReport(db, value) {
  const id = toId(value);
  const [report] = id === null ? [] : await db.selectWhere("reports", { id });
  return report;
}

// The session, the report and the user's rights over it; null once a reply has been sent.
async function authorize(req, res, reportId) {
  const session = await requireSession(req, res);
  if (!session) return null;

  const report = await findReport(req.db, reportId);
  if (!report) {
    reply(res, 404, { error: "Report not found." });
    return null;
  }

  const [user] = await req.db.selectWhere("users", { id: session.userId });
  const isAdmin = user?.role === "admin";
  const isAuthor = String(report.authorId) === String(session.userId);
  if (!isAdmin && !isAuthor) {
    reply(res, 403, { error: "You can only change your own reports." });
    return null;
  }

  return { session, report, isAdmin };
}

export { withReportLock, findReport, authorize };
