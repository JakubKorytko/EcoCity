import fs from "fs";
import { reply, methodNotAllowed } from "@/server/api/helpers";
import {
  authorize,
  findReport,
  withReportLock,
} from "@/server/api/reportAccess";
import config, { sandboxEnabled } from "@/server/sandbox/config";
import cleanImage from "@/server/photos/clean";
import {
  MAX_PHOTO_BYTES,
  TYPES,
  photoPath,
  photoName,
  countPhotos,
  savePhoto,
  removePhoto,
} from "@/server/photos/store";

const PLACEHOLDER = "/public/images/reports/placeholder.png";
const UPLOAD_TIMEOUT_MS = 30 * 1000;

// Each sandbox, or each user of the shared database, buffers one upload at a time.
const uploading = new Set();

const query = (req) => new URLSearchParams(req.url.split("?")[1]);

// The whole body, or null once it grows past the limit. A body that stalls drops the connection.
async function readBody(req) {
  const chunks = [];
  let size = 0;
  const deadline = setTimeout(() => req.destroy(), UPLOAD_TIMEOUT_MS);
  try {
    for await (const chunk of req) {
      size += chunk.length;
      if (size <= MAX_PHOTO_BYTES) chunks.push(chunk);
    }
  } finally {
    clearTimeout(deadline);
  }
  return size > MAX_PHOTO_BYTES ? null : Buffer.concat(chunks);
}

async function readPhoto(req, res) {
  const name = query(req).get("name");
  const file = photoPath(req.photos, name);
  if (!file || !fs.existsSync(file)) {
    return reply(res, 404, { error: "Photo not found." });
  }

  res.writeHead(200, {
    "Content-Type": TYPES[name.split(".")[1]],
    "Cache-Control": "private, max-age=3600",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
  });
  res.end(req.method === "HEAD" ? undefined : fs.readFileSync(file));
}

async function setImage(req, report, image) {
  const values = { image, updatedAt: Date.now() };
  return req.db.updateWhere("reports", values, { id: report.id });
}

async function uploadPhoto(req, res) {
  const access = await authorize(req, res, query(req).get("reportId"));
  if (!access) return;

  const uploader = sandboxEnabled ? req.db : access.session.userId;
  if (uploading.has(uploader)) {
    return reply(res, 429, { error: "Another photo is still uploading." });
  }
  uploading.add(uploader);

  let body;
  try {
    body = await readBody(req);
  } finally {
    uploading.delete(uploader);
  }
  if (!body) return reply(res, 413, { error: "The photo is over 2 MB." });

  const picture = cleanImage(body);
  if (!picture) {
    return reply(res, 415, { error: "Send a JPEG, PNG or WebP picture." });
  }

  const { id } = access.report;
  await withReportLock(req.db, id, () => replacePhoto(req, res, id, picture));
}

// Expects the report lock to be held.
async function replacePhoto(req, res, id, picture) {
  // Read again, as the report may have changed while the body was arriving.
  const report = await findReport(req.db, id);
  if (!report) return reply(res, 404, { error: "Report not found." });

  // Counting and writing happen in one tick, so parallel uploads cannot pass the limit together.
  const replaced = photoName(report.image) ? 1 : 0;
  if (
    sandboxEnabled &&
    countPhotos(req.photos) - replaced >= config.photosPerTenant
  ) {
    return reply(res, 507, {
      error: `This demo keeps up to ${config.photosPerTenant} photos.`,
    });
  }
  const image = savePhoto(req.photos, picture);

  if (!(await setImage(req, report, image))) {
    removePhoto(req.photos, image);
    return reply(res, 507, { error: "This demo sandbox is full." });
  }
  removePhoto(req.photos, report.image);
  reply(res, 201, { image });
}

async function deletePhoto(req, res) {
  const access = await authorize(req, res, query(req).get("reportId"));
  if (!access) return;
  const { id } = access.report;

  await withReportLock(req.db, id, async () => {
    const report = await findReport(req.db, id);
    if (!report) return reply(res, 404, { error: "Report not found." });

    if (!(await setImage(req, report, PLACEHOLDER))) {
      return reply(res, 507, { error: "This demo sandbox is full." });
    }
    removePhoto(req.photos, report.image);
    reply(res, 200, { image: PLACEHOLDER });
  });
}

const handlers = {
  GET: readPhoto,
  HEAD: readPhoto,
  POST: uploadPhoto,
  DELETE: deletePhoto,
};

export default async (req, res) => {
  const handler = handlers[req.method];
  if (!handler) return methodNotAllowed(res, Object.keys(handlers));

  try {
    await handler(req, res);
  } catch (error) {
    console.error("Error handling photos:", error);
    reply(res, 500, { error: "Internal Server Error" });
  }
};
