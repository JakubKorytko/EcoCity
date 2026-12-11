import {
  json,
  reply,
  methodNotAllowed,
  text,
} from "@/server/api/helpers";
import { readSearch, searchReports } from "@/server/api/reports/search";
import { requireSession } from "@/server/api/auth";
import {
  authorize,
  findReport,
  withReportLock,
} from "@/server/api/reportAccess";
import { removePhoto } from "@/server/photos/store";
import { sandboxEnabled } from "@/server/config";
import { allow, clientIp } from "@/server/sandbox/rateLimit";
import geocode from "@/server/api/geocode";
import { STATUSES } from "@/src/modules/statuses.pig";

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

// One address cannot take up the whole shared geocoding queue.
const GEOCODES_PER_MINUTE = 10;

// Coordinates the form got from a place suggestion, or null when none were sent.
function pickedCoordinates({ latitude, longitude }) {
  const picked = { latitude: Number(latitude), longitude: Number(longitude) };
  const valid =
    typeof latitude === "number" &&
    typeof longitude === "number" &&
    Math.abs(picked.latitude) <= 90 &&
    Math.abs(picked.longitude) <= 180;
  return valid ? picked : null;
}

async function coordinatesOf(req, place, body) {
  const picked = pickedCoordinates(body);
  if (picked) return picked;

  const ip = clientIp(req);
  const allowed =
    !sandboxEnabled ||
    allow(`geocode:${ip}`, GEOCODES_PER_MINUTE, 60 * 1000);
  const found = allowed ? await geocode(place, ip) : null;
  return found ?? { latitude: null, longitude: null };
}

// Adds the author, the location and the status history that live in their own tables.
async function describe(db, reports) {
  const geoLocations = new Map(
    (await db.selectAll("geoLocations")).map((geo) => [geo.id, geo]),
  );
  const names = new Map(
    (await db.selectAll("userDetails")).map((user) => [user.id, user.name]),
  );
  const history = await db.queryRows(
    "SELECT * FROM statusHistory ORDER BY CAST(changedAt AS INTEGER), id",
  );

  return reports.map((report) => {
    const geo = geoLocations.get(report.geoLocationId);
    return {
      ...report,
      author: names.get(report.authorId) || "Unknown User",
      geoLocation: {
        latitude: geo?.latitude ?? "",
        longitude: geo?.longitude ?? "",
        city: geo?.city || "Unknown",
      },
      history: history
        .filter((entry) => entry.reportId === report.id)
        .map((entry) => ({
          ...entry,
          changedByName: names.get(entry.changedBy),
        })),
    };
  });
}

async function replyWithReport(req, res, status, id) {
  const report = await findReport(req.db, id);
  if (!report) return reply(res, 404, { error: "Report not found." });
  const [described] = await describe(req.db, [report]);
  reply(res, status, described);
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
    ...(await coordinatesOf(req, location, body)),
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
  const access = await authorize(req, res, body.id);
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

  // The history entry goes first, so a full database cannot leave a change without one.
  let entry;
  if (values.status) {
    entry = await req.db.insertInto("statusHistory", {
      reportId: Number(id),
      status: values.status,
      changedBy: Number(session.userId),
      changedAt,
    });
    if (!Number.isInteger(entry)) return full(res);
  }

  if (!(await req.db.updateWhere("reports", values, { id }))) {
    if (entry) await req.db.deleteWhere("statusHistory", { id: entry });
    return full(res);
  }

  if (city !== undefined) {
    const where = { id: report.geoLocationId };
    const [geo] = await req.db.selectWhere("geoLocations", where);
    // A place saved without coordinates is looked up again.
    if (geo && (geo.city !== city || !geo.latitude)) {
      const moved = { city, ...(await coordinatesOf(req, city, body)) };
      if (!(await req.db.updateWhere("geoLocations", moved, where))) {
        return full(res);
      }
    }
  }

  await replyWithReport(req, res, 200, id);
}

async function deleteReport(req, res) {
  const body = await json(req);
  const access = await authorize(req, res, body.id);
  if (!access) return;
  const { id } = access.report;

  await withReportLock(req.db, id, () => removeReport(req, res, id));
}

// Expects the report lock to be held.
async function removeReport(req, res, id) {
  const report = await findReport(req.db, id);
  if (!report) return reply(res, 404, { error: "Report not found." });
  const { geoLocationId, image } = report;

  // One query, so no other request can add a referencing row in between.
  await req.db.query(`DELETE FROM comments WHERE reportId = ${Number(id)};
    DELETE FROM statusHistory WHERE reportId = ${Number(id)};
    DELETE FROM reports WHERE id = ${Number(id)};
    DELETE FROM geoLocations WHERE id = ${Number(geoLocationId)}`);
  removePhoto(req.photos, image);

  reply(res, 200, { deleted: id });
}

async function readReports(req, res) {
  const params = Object.fromEntries(new URLSearchParams(req.url.split("?")[1]));

  if (params.id !== undefined) return replyWithReport(req, res, 200, params.id);

  const search = readSearch(params);
  if (search.error) return reply(res, 400, { error: search.error });

  let authorId;
  if (search.mine) {
    const session = await requireSession(req, res);
    if (!session) return;
    authorId = session.userId;
  }

  reply(res, 200, await searchReports(req.db, search, authorId));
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
