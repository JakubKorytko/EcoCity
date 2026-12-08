import {
  json,
  reply,
  methodNotAllowed,
  text,
  toId,
  paginate,
  generateRandomPolishGeoLocation,
} from "@/server/api/helpers";
import { requireSession } from "@/server/api/auth";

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
    ...generateRandomPolishGeoLocation(),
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

  const [report] = await req.db.selectWhere("reports", { id });
  reply(res, 201, report);
}

async function updateReport(req, res) {
  const session = await requireSession(req, res);
  if (!session) return;

  const body = await json(req);
  const id = toId(body.id);
  const [report] =
    id === null ? [] : await req.db.selectWhere("reports", { id });
  if (!report) return reply(res, 404, { error: "Report not found." });

  const [user] = await req.db.selectWhere("users", { id: session.userId });
  const isAdmin = user?.role === "admin";
  const isAuthor = String(report.authorId) === String(session.userId);
  if (!isAdmin && !isAuthor) {
    return reply(res, 403, { error: "You can only change your own reports." });
  }

  const fields = {};
  for (const name of Object.keys(LIMITS)) {
    if (body[name] !== undefined) fields[name] = text(body[name]);
  }
  const error = validate(fields);
  if (error) return reply(res, 400, { error });

  const { location: city, ...values } = fields;
  if (body.status !== undefined) {
    if (!STATUSES.includes(body.status)) {
      return reply(res, 400, { error: "Unknown status." });
    }
    values.status = body.status;
  }

  if (Object.keys(values).length === 0 && city === undefined) {
    return reply(res, 400, { error: "Nothing to update." });
  }

  values.updatedAt = Date.now();
  if (!(await req.db.updateWhere("reports", values, { id }))) return full(res);
  if (city !== undefined) {
    const where = { id: report.geoLocationId };
    if (!(await req.db.updateWhere("geoLocations", { city }, where))) {
      return full(res);
    }
  }

  const [updated] = await req.db.selectWhere("reports", { id });
  reply(res, 200, updated);
}

async function readReports(req, res) {
  const { from, to, id } = Object.fromEntries(
    new URLSearchParams(req.url.split("?")[1]),
  );

  if (id !== undefined) {
    const reportId = toId(id);
    const [report] =
      reportId === null
        ? []
        : await req.db.selectWhere("reports", { id: reportId });
    return report
      ? reply(res, 200, report)
      : reply(res, 404, { error: "Report not found" });
  }

  const reports = await req.db.selectAll("reports");
  const geolocations = new Map(
    (await req.db.selectAll("geolocations")).map((geo) => [geo.id, geo]),
  );

  for (const report of reports) {
    const geo = geolocations.get(report.geoLocationId);
    report.geoLocation = {
      latitude: geo?.latitude ?? 0,
      longitude: geo?.longitude ?? 0,
      city: geo?.city || "Unknown",
    };
  }

  reply(res, 200, paginate(reports, from, to));
}

const handlers = {
  GET: readReports,
  HEAD: readReports,
  POST: createReport,
  PATCH: updateReport,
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
