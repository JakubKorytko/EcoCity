import fs from "fs";
import path from "path";
import { randomBytes } from "crypto";

const MAX_PHOTO_BYTES = 2 * 1024 * 1024;

const sharedPhotosDir = path.join(
  import.meta.dirname,
  "..",
  "database",
  "photos",
);

const URL_PREFIX = "/api/photos?name=";
const NAME = /^[0-9a-f]{32}\.(jpg|png|webp)$/;

const TYPES = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };

// The file behind a name, or null for any name this store could not have produced.
const photoPath = (dir, name) =>
  dir && NAME.test(name ?? "") ? path.join(dir, name) : null;

// The stored name inside a report's image address, or null for the bundled images.
const photoName = (image) =>
  image?.startsWith(URL_PREFIX) ? image.slice(URL_PREFIX.length) : null;

const countPhotos = (dir) =>
  fs.existsSync(dir) ? fs.readdirSync(dir).length : 0;

// Writes the picture under a random name and returns the address it is served at.
function savePhoto(dir, { ext, data }) {
  fs.mkdirSync(dir, { recursive: true });
  const name = `${randomBytes(16).toString("hex")}.${ext}`;
  fs.writeFileSync(path.join(dir, name), data);
  return URL_PREFIX + name;
}

function removePhoto(dir, image) {
  const file = photoPath(dir, photoName(image));
  if (file) fs.rmSync(file, { force: true });
}

export {
  MAX_PHOTO_BYTES,
  sharedPhotosDir,
  TYPES,
  photoPath,
  photoName,
  countPhotos,
  savePhoto,
  removePhoto,
};
