import { json, generateRandomPolishGeoLocation } from "@/server/api/helpers";
import { requireSession } from "@/server/api/auth";

function reply(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(body));
}

async function createReport(req, res) {
  const session = await requireSession(req, res);
  if (!session) return;

  const body = await json(req);
  const title = String(body.title ?? "").trim();
  const location = String(body.location ?? "").trim();
  const description = String(body.description ?? "").trim();

  if (!title || title.length > 100) {
    return reply(res, 400, { error: "Title must be 1-100 characters." });
  }
  if (!location || location.length > 100) {
    return reply(res, 400, { error: "Location must be 1-100 characters." });
  }
  if (!description || description.length > 2000) {
    return reply(res, 400, {
      error: "Description must be 1-2000 characters.",
    });
  }

  const geoLocationId = await req.db.insertInto("geoLocations", {
    ...generateRandomPolishGeoLocation(),
    city: location,
  });
  const id = await req.db.insertInto("reports", {
    title,
    description,
    status: "New",
    createdAt: Date.now(),
    authorId: session.userId,
    geoLocationId,
    image: "/public/images/reports/placeholder.png",
  });

  if (!Number.isInteger(geoLocationId) || !Number.isInteger(id)) {
    return reply(res, 507, { error: "This demo sandbox is full." });
  }

  const [report] = await req.db.selectWhere("reports", { id });
  reply(res, 201, report);
}

const STATUSES = ["New", "Pending", "Resolved", "Rejected"];

async function updateReport(req, res) {
  const session = await requireSession(req, res);
  if (!session) return;

  const body = await json(req);
  const id = parseInt(body.id);
  const [report] = Number.isInteger(id)
    ? await req.db.selectWhere("reports", { id })
    : [];
  if (!report) return reply(res, 404, { error: "Report not found." });

  const [user] = await req.db.selectWhere("users", { id: session.userId });
  const isAdmin = user?.role === "admin";
  const isAuthor = String(report.authorId) === String(session.userId);
  if (!isAdmin && !isAuthor) {
    return reply(res, 403, { error: "You can only change your own reports." });
  }

  const values = {};
  if (body.title !== undefined) {
    const title = String(body.title).trim();
    if (!title || title.length > 100) {
      return reply(res, 400, { error: "Title must be 1-100 characters." });
    }
    values.title = title;
  }
  if (body.description !== undefined) {
    const description = String(body.description).trim();
    if (!description || description.length > 2000) {
      return reply(res, 400, {
        error: "Description must be 1-2000 characters.",
      });
    }
    values.description = description;
  }
  if (body.status !== undefined) {
    if (!STATUSES.includes(body.status)) {
      return reply(res, 400, { error: "Unknown status." });
    }
    values.status = body.status;
  }

  let city;
  if (body.location !== undefined) {
    city = String(body.location).trim();
    if (!city || city.length > 100) {
      return reply(res, 400, { error: "Location must be 1-100 characters." });
    }
  }

  if (Object.keys(values).length === 0 && city === undefined) {
    return reply(res, 400, { error: "Nothing to update." });
  }

  values.updatedAt = Date.now();
  await req.db.updateWhere("reports", values, { id });
  if (city !== undefined) {
    await req.db.updateWhere(
      "geoLocations",
      { city },
      { id: report.geoLocationId },
    );
  }

  const [updated] = await req.db.selectWhere("reports", { id });
  reply(res, 200, updated);
}

export default async (req, res) => {
  if (req.method === "PATCH") {
    try {
      return await updateReport(req, res);
    } catch (error) {
      console.error("Error updating report:", error);
      return reply(res, 500, { error: "Internal Server Error" });
    }
  }

  if (req.method === "POST") {
    try {
      return await createReport(req, res);
    } catch (error) {
      console.error("Error creating report:", error);
      return reply(res, 500, { error: "Internal Server Error" });
    }
  }

  const params = Object.fromEntries(
    new URLSearchParams(req.url.split("?")[1]).entries(),
  );

  const { from, to, id } = params;

  try {
    if (id) {
      const reportId = parseInt(id);
      const reports = await req.db.selectWhere("reports", { id: reportId });

      if (reports.length === 0) {
        res.statusCode = 404;
        res.end(JSON.stringify({ error: "Report not found" }));
        return;
      }

      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(reports[0]));
      return;
    }

    const allReports = await req.db.selectAll("reports");
    const geolocations = await req.db.selectAll("geolocations");

    for (const report of allReports) {
      const geolocation = geolocations.find(
        (geo) => geo.id === report.geoLocationId,
      );

      report.geoLocation = geolocation
        ? {
            latitude: geolocation.latitude,
            longitude: geolocation.longitude,
            city: geolocation.city || "Unknown",
          }
        : {
            latitude: 0,
            longitude: 0,
            city: "Unknown",
          };
    }

    const paginatedReports = allReports.slice(
      from ? Math.max(parseInt(from), 0) : 0,
      to ? Math.min(parseInt(to) + 1, allReports.length) : allReports.length,
    );

    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(paginatedReports));
  } catch (error) {
    console.error("Error fetching reports:", error);
    res.statusCode = 500;
    res.end(JSON.stringify({ error: "Internal Server Error" }));
  }
};
