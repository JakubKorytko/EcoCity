const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const getUrlParams = () =>
  Object.fromEntries(new URLSearchParams(window.location.search).entries());

function getReportsCount(reports) {
  return {
    total: reports.length,
    pending: reports.filter(
      (report) => report.status.toLowerCase() === "pending",
    ).length,
    resolved: reports.filter(
      (report) => report.status.toLowerCase() === "resolved",
    ).length,
  };
}

const WEEK = 7 * 24 * 60 * 60 * 1000;

// Empty filters let every report through.
function filterReports(reports, { query = "", status = "", thisWeek = false }) {
  const needle = query.trim().toLowerCase();

  return reports.filter(
    (report) =>
      (!status || report.status === status) &&
      (!thisWeek || Date.now() - Number(report.createdAt) <= WEEK) &&
      (!needle ||
        [report.title, report.description, report.geoLocation?.city].some(
          (value) => value?.toLowerCase().includes(needle),
        )),
  );
}

// The slice for a page, clamped to the pages that exist.
function pageOf(list, wanted, size = 10) {
  const totalPages = Math.max(1, Math.ceil(list.length / size));
  const page = Math.min(Math.max(1, wanted), totalPages);

  return {
    items: list.slice((page - 1) * size, page * size),
    page,
    totalPages,
    totalReports: list.length,
    reportsPerPage: size,
  };
}

function notImplemented(actionName) {
  window.ecoCityToastManager.show({
    type: "info",
    title: actionName,
    message: "This feature is not implemented yet.",
  });
}

function getTimeDifference(timestamp) {
  const now = Date.now();
  const diff = now - timestamp;

  const seconds = Math.floor(diff / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);

  if (days > 0) return `${days} day${days > 1 ? "s" : ""} ago`;
  if (hours > 0) return `${hours} hour${hours > 1 ? "s" : ""} ago`;
  if (minutes > 0) return `${minutes} minute${minutes > 1 ? "s" : ""} ago`;
  return `${seconds} second${seconds !== 1 ? "s" : ""} ago`;
}

function getRecentReportsArray(reports, users, count = 3) {
  if (!Array.isArray(reports) || !Array.isArray(users)) return [];

  return reports
    .sort((a, b) => {
      // Sort by updatedAt if available, otherwise use createdAt
      const timeA = a.updatedAt || a.createdAt;
      const timeB = b.updatedAt || b.createdAt;
      return timeB - timeA;
    })
    .slice(0, count)
    .map((report) => {
      const user = users.find((user) => user.id === report.authorId);
      const timeReference = report.updatedAt || report.createdAt;

      return {
        id: report.id,
        authorId: report.authorId,
        author: user ? user.name : "Unknown",
        avatarUrl: user ? user.avatar : null,
        timeDifference: getTimeDifference(timeReference),
        title: report.title,
        description: report.description,
        status: report.status,
        image: report.image,
        geoLocation: report.geoLocation,
      };
    });
}

const toast = (type, title, message) =>
  window.ecoCityToastManager.show({ type, title, message });

function transition(callback) {
  if (document.startViewTransition) {
    return document.startViewTransition(callback);
  }

  return callback();
}

export {
  sleep,
  getUrlParams,
  filterReports,
  pageOf,
  getReportsCount,
  getTimeDifference,
  getRecentReportsArray,
  transition,
  notImplemented,
  toast,
};
