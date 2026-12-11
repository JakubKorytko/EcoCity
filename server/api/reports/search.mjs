import { toId } from "@/server/api/helpers";
import { quote } from "@/server/database/SQLiteORM";
import { STATUSES } from "@/src/modules/statuses.pig";

const WEEK = 7 * 24 * 60 * 60 * 1000;
const DEFAULT_SIZE = 10;
const MAX_SIZE = 50;
const MAX_QUERY = 100;

const FROM = `FROM reports r
  LEFT JOIN geoLocations g ON g.id = r.geoLocationId
  LEFT JOIN userDetails d ON d.id = r.authorId`;

// A positive integer from the query string, the fallback when absent, or null when invalid.
function positive(value, fallback) {
  if (value === undefined) return fallback;
  const number = toId(value);
  return number === null || number < 1 ? null : number;
}

// The filters and paging from the query string, or { error } for the first invalid one.
function readSearch(params) {
  const query = (params.q ?? "").trim();
  if (query.length > MAX_QUERY) {
    return { error: `Search must be at most ${MAX_QUERY} characters.` };
  }

  const status = params.status ?? "";
  if (status && !STATUSES.includes(status)) return { error: "Unknown status." };

  const page = positive(params.page, 1);
  const size = positive(params.size, DEFAULT_SIZE);
  if (page === null) return { error: "Page must be a positive number." };
  if (size === null || size > MAX_SIZE) {
    return { error: `Size must be 1-${MAX_SIZE}.` };
  }

  return {
    query,
    status,
    thisWeek: params.week === "1",
    mine: params.mine === "1",
    page,
    size,
  };
}

// % and _ in the text are matched literally, not as LIKE wildcards.
const likeOf = (text) => quote(`%${text.replace(/[\\%_]/g, "\\$&")}%`);

function whereOf({ query, status, thisWeek, authorId }) {
  const conditions = [];
  if (status) conditions.push(`r.status = ${quote(status)}`);
  if (thisWeek) {
    conditions.push(`CAST(r.createdAt AS INTEGER) >= ${Date.now() - WEEK}`);
  }
  if (authorId !== undefined) conditions.push(`r.authorId = ${Number(authorId)}`);
  if (query) {
    const like = likeOf(query);
    conditions.push(
      `(${["r.title", "r.description", "g.city"]
        .map((column) => `${column} LIKE ${like} ESCAPE '\\'`)
        .join(" OR ")})`,
    );
  }
  return conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
}

const toItem = (row) => ({
  id: row.id,
  title: row.title,
  description: row.description,
  status: row.status,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
  authorId: row.authorId,
  image: row.image,
  author: row.author || "Unknown",
  avatarUrl: row.avatarUrl || null,
  commentsCount: Number(row.commentsCount),
  geoLocation: {
    latitude: row.latitude,
    longitude: row.longitude,
    city: row.city || "Unknown",
  },
});

// One page of reports, newest activity first, with the total the filters match.
async function searchReports(db, search, authorId) {
  const where = whereOf({ ...search, authorId });
  const [{ total }] = await db.queryRows(
    `SELECT COUNT(*) AS total ${FROM} ${where}`,
  );

  const { size } = search;
  const totalPages = Math.max(1, Math.ceil(Number(total) / size));
  const page = Math.min(search.page, totalPages);

  const rows = await db.queryRows(
    `SELECT r.id, r.title, r.description, r.status, r.createdAt, r.updatedAt,
      r.authorId, r.image, g.city, g.latitude, g.longitude,
      d.name AS author, d.avatar AS avatarUrl,
      (SELECT COUNT(*) FROM comments c WHERE c.reportId = r.id) AS commentsCount
    ${FROM} ${where}
    ORDER BY CAST(COALESCE(r.updatedAt, r.createdAt) AS INTEGER) DESC, r.id DESC
    LIMIT ${size} OFFSET ${(page - 1) * size}`,
  );

  return {
    items: rows.map(toItem),
    page,
    totalPages,
    total: Number(total),
    size,
  };
}

export { readSearch, searchReports };
