import {
  json,
  reply,
  methodNotAllowed,
  text,
  toId,
  paginate,
} from "@/server/api/helpers";
import { requireSession } from "@/server/api/auth";
import geocode from "@/server/api/geocode";

const STATUSES = ["New", "Pending", "Resolved", "Rejected"];
const LIMITS = { title: 100, location: 100, description: 2000 };

// The error message for the first invalid field, or null.
function validate(fields) {
  for (const [name, value] of Object.entries(fields)) {
    if (!value || value.length > LIMITS[name]) {
      const label = name[0].toUpperCase() + name.slice(1);
      return `${label} must be 1-${LIMITS[name]} characters.`;
    }
  }
  return null;
}

const full = (res) => reply(res, 507, { error: "This demo sandbox is full." });

const coordinatesOf = async (place) =>
  (await geocode(place)) ?? { latitude: null, longitude: null };

// Adds the location and the status history that live in their own tables.
async function describe(db, reports) {
  const geoLocations = new Map(
    (await db.selectAll("geoLocations")).map((geo) => [geo.id, geo]),
  );
  const history = await db.queryRows(
    "SELECT * FROM statusHistory ORDER BY CAST(changedAt AS INTEGER), id",
  );

  return reports.map((report) => {
    const geo = geoLocations.get(report.geoLocationId);
    return {
      ...report,
      geoLocation: {
        latitude: geo?.latitude ?? "",
        longitude: geo?.longitude ?? "",
        city: geo?.city || "Unknown",
      },
      history: history.filter((entry) => entry.reportId === report.id),
    };
  });
}

async function findReport(db, value) {
  const id = toId(value);
  const [report] = id === null ? [] : await db.selectWhere("reports", { id });
  return report;
}

async function replyWithReport(req, res, status, id) {
  const report = await findReport(req.db, id);
  if (!report) return reply(res, 404, { error: "Report not found." });
  const [described] = await describe(req.db, [report]);
  reply(res, status, described);
}

// The session, the report and the user's rights over it; null once a reply has been sent.
async function authorize(req, res, body) {
  const session = await requireSession(req, res);
  if (!session) return null;

  const report = await findReport(req.db, body.id);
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

async function createReport(req, res) {
  const session = await requireSession(req, res);
  if (!session) return;

  const body = await json(req);
  const title = text(body.title);
  const location = text(body.location);
  const description = text(body.description);

  const error = validate({ title, location, description });
  if (error) return reply(res, 400, { error });

  const geoLocationId = await req.db.insertInto("geoLocations", {
    ...(await coordinatesOf(location)),
    city: location,
  });
  if (!Number.isInteger(geoLocationId)) return full(res);

  const id = await req.db.insertInto("reports", {
    title,
    description,
    status: "New",
    createdAt: Date.now(),
    authorId: session.userId,
    geoLocationId,
    image: "/public/images/reports/placeholder.png",
  });
  if (!Number.isInteger(id)) {
    await req.db.deleteWhere("geoLocations", { id: geoLocationId });
    return full(res);
  }

  await replyWithReport(req, res, 201, id);
}

async function updateReport(req, res) {
  const body = await json(req);
  const access = await authorize(req, res, body);
  if (!access) return;
  const { session, report, isAdmin } = access;

  const fields = {};
  for (const name of Object.keys(LIMITS)) {
    if (body[name] !== undefined) fields[name] = text(body[name]);
  }
  const error = validate(fields);
  if (error) return reply(res, 400, { error });

  const { location: city, ...values } = fields;
  if (body.status !== undefined) {
    if (!isAdmin) {
      return reply(res, 403, { error: "Only an admin can change the status." });
    }
    if (!STATUSES.includes(body.status)) {
      return reply(res, 400, { error: "Unknown status." });
    }
    if (body.status !== report.status) values.status = body.status;
  }

  if (Object.keys(values).length === 0 && city === undefined) {
    return body.status === undefined
      ? reply(res, 400, { error: "Nothing to update." })
      : replyWithReport(req, res, 200, report.id);
  }

  const changedAt = Date.now();
  values.updatedAt = changedAt;
  const id = report.id;
  if (!(await req.db.updateWhere("reports", values, { id }))) return full(res);

  if (values.status) {
    const entry = await req.db.insertInto("statusHistory", {
      reportId: Number(id),
      status: values.status,
      changedBy: Number(session.userId),
      changedAt,
    });
    if (!Number.isInteger(entry)) return full(res);
  }

  if (city !== undefined) {
    const where = { id: report.geoLocationId };
    const [geo] = await req.db.selectWhere("geoLocations", where);
    if (geo && geo.city !== city) {
      const moved = { city, ...(await coordinatesOf(city)) };
      if (!(await req.db.updateWhere("geoLocations", moved, where))) {
        return full(res);
      }
    }
  }

  await replyWithReport(req, res, 200, id);
}

async function deleteReport(req, res) {
  const access = await authorize(req, res, await json(req));
  if (!access) return;
  const { id, geoLocationId } = access.report;

  // Rows that reference the report go first, its location last.
  await req.db.deleteWhere("comments", { reportId: id });
  await req.db.deleteWhere("statusHistory", { reportId: id });
  await req.db.deleteWhere("reports", { id });
  await req.db.deleteWhere("geoLocations", { id: geoLocationId });

  reply(res, 200, { deleted: id });
}

async function readReports(req, res) {
  const { from, to, id } = Object.fromEntries(
    new URLSearchParams(req.url.split("?")[1]),
  );

  if (id !== undefined) return replyWithReport(req, res, 200, id);

  const reports = await req.db.selectAll("reports");
  reply(res, 200, await describe(req.db, paginate(reports, from, to)));
}

const handlers = {
  GET: readReports,
  HEAD: readReports,
  POST: createReport,
  PATCH: updateReport,
  DELETE: deleteReport,
};

export default async (req, res) => {
  const handler = handlers[req.method];
  if (!handler) return methodNotAllowed(res, Object.keys(handlers));

  try {
    await handler(req, res);
  } catch (error) {
    console.error("Error handling reports:", error);
    reply(res, 500, { error: "Internal Server Error" });
  }
};
