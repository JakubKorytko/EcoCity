// Rebuilds an image from its structural parts only: metadata and trailing bytes are left behind.

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_KEEP = new Set(
  "IHDR PLTE IDAT IEND tRNS gAMA cHRM sRGB iCCP sBIT pHYs bKGD acTL fcTL fdAT".split(
    " ",
  ),
);
const WEBP_KEEP = new Set(["VP8 ", "VP8L", "VP8X", "ALPH", "ANIM", "ANMF", "ICCP"]);

// Where the compressed data that starts at `from` ends, i.e. at the next real marker.
function endOfScan(data, from) {
  for (let at = data.indexOf(0xff, from); at !== -1; at = data.indexOf(0xff, at + 1)) {
    const next = data[at + 1];
    const isData = next === 0x00 || next === 0xff || (next >= 0xd0 && next <= 0xd7);
    if (next !== undefined && !isData) return at;
  }
  return -1;
}

// JFIF (APP0), ICC profiles (APP2) and the Adobe colour marker (APP14) affect how the picture looks.
function keepJpegSegment(marker, body) {
  if (marker === 0xfe) return false;
  // Other APP0 kinds can carry a thumbnail of the original.
  if (marker === 0xe0) {
    return body.toString("latin1", 0, 4) === "JFIF" && body[4] === 0;
  }
  if (marker < 0xe0 || marker > 0xef) return true;
  if (marker === 0xee) return true;
  return marker === 0xe2 && body.toString("latin1", 0, 11) === "ICC_PROFILE";
}

function cleanJpeg(data) {
  const parts = [data.subarray(0, 2)];
  let scans = 0;
  let at = 2;

  while (at + 1 < data.length) {
    if (data[at] !== 0xff) return null;
    const marker = data[at + 1];

    if (marker === 0xff) {
      at += 1;
      continue;
    }
    if (marker === 0xd9) {
      if (!scans) return null;
      parts.push(data.subarray(at, at + 2));
      return Buffer.concat(parts);
    }
    if (at + 4 > data.length) return null;

    const end = at + 2 + data.readUInt16BE(at + 2);
    if (end < at + 4 || end > data.length) return null;

    if (keepJpegSegment(marker, data.subarray(at + 4, end))) {
      parts.push(data.subarray(at, end));
    }
    at = end;

    if (marker === 0xda) {
      const next = endOfScan(data, at);
      if (next === -1) return null;
      parts.push(data.subarray(at, next));
      scans += 1;
      at = next;
    }
  }
  return null;
}

function cleanPng(data) {
  const parts = [PNG_SIGNATURE];
  const seen = new Set();
  let at = PNG_SIGNATURE.length;

  while (at + 12 <= data.length) {
    const end = at + 12 + data.readUInt32BE(at);
    const type = data.toString("latin1", at + 4, at + 8);
    if (end > data.length || (!seen.size && type !== "IHDR")) return null;

    if (PNG_KEEP.has(type)) parts.push(data.subarray(at, end));
    seen.add(type);
    at = end;

    if (type === "IEND") {
      return seen.has("IDAT") ? Buffer.concat(parts) : null;
    }
  }
  return null;
}

function cleanWebp(data) {
  const size = data.readUInt32LE(4) + 8;
  if (size > data.length) return null;

  const parts = [];
  let hasPicture = false;
  let at = 12;

  while (at + 8 <= size) {
    const type = data.toString("latin1", at, at + 4);
    const length = data.readUInt32LE(at + 4);
    const end = at + 8 + length + (length % 2);
    if (end > size) return null;

    if (WEBP_KEEP.has(type)) {
      const chunk = Buffer.from(data.subarray(at, end));
      // Clears the flags that announce EXIF and XMP chunks.
      if (type === "VP8X" && length >= 1) chunk[8] &= ~0x0c;
      parts.push(chunk);
    }
    hasPicture ||= type === "VP8 " || type === "VP8L" || type === "ANMF";
    at = end;
  }

  if (!hasPicture) return null;
  const body = Buffer.concat([Buffer.from("WEBP", "latin1"), ...parts]);
  const header = Buffer.alloc(8);
  header.write("RIFF", 0, "latin1");
  header.writeUInt32LE(body.length, 4);
  return Buffer.concat([header, body]);
}

// The type is decided by the bytes, never by a file name or header. Returns null for anything else.
function cleanImage(data) {
  let ext = null;
  let cleaned = null;

  if (data.length > 4 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) {
    ext = "jpg";
    cleaned = cleanJpeg(data);
  } else if (data.length > 8 && data.subarray(0, 8).equals(PNG_SIGNATURE)) {
    ext = "png";
    cleaned = cleanPng(data);
  } else if (
    data.length > 20 &&
    data.toString("latin1", 0, 4) === "RIFF" &&
    data.toString("latin1", 8, 12) === "WEBP"
  ) {
    ext = "webp";
    cleaned = cleanWebp(data);
  }

  return cleaned ? { ext, data: cleaned } : null;
}

export default cleanImage;
