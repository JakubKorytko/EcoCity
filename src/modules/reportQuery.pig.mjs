import { getTimeDifference } from "/modules/helpers.pig";

const DEBOUNCE_MS = 250;

// Waits for a pause in calls, so typing sends one request instead of one per letter.
function debounce(task, wait = DEBOUNCE_MS) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => task(...args), wait);
  };
}

const withTime = (item) => ({
  ...item,
  timeDifference: getTimeDifference(Number(item.updatedAt || item.createdAt)),
});

// Loads pages of reports. A newer request aborts the older one, and an aborted or failed
// request resolves to null so the list on screen stays as it was.
function createReportLoader(api, { mine = false } = {}) {
  let current;

  return async ({ query = "", status = "", week = false, page = 1, size }) => {
    current?.abort();
    const controller = (current = new AbortController());

    const params = new URLSearchParams({ page });
    if (query.trim()) params.set("q", query.trim());
    if (status) params.set("status", status);
    if (size) params.set("size", size);
    if (week) params.set("week", "1");
    if (mine) params.set("mine", "1");

    try {
      const response = await api(`/reports?${params}`, {
        method: "GET",
        signal: controller.signal,
      });
      if (!response.ok) return null;
      const result = await response.json();
      return { ...result, items: result.items.map(withTime) };
    } catch {
      return null;
    }
  };
}

// What the pagination footer needs to draw itself.
const pagingOf = ({ page, totalPages, total, size }) => ({
  page,
  totalPages,
  totalReports: total,
  reportsPerPage: size,
});

export { debounce, createReportLoader, pagingOf };
