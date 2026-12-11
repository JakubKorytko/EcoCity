// A report with its comments, or report: null when it does not exist or could not be loaded.
async function loadReportDetails(api, id) {
  const encoded = encodeURIComponent(id);

  try {
    const [report, comments] = await Promise.all([
      api(`/reports?id=${encoded}`, { method: "GET" }),
      api(`/comments?reportId=${encoded}`, { method: "GET" }),
    ]);
    return {
      id: String(id),
      report: report.ok ? await report.json() : null,
      comments: comments.ok ? await comments.json() : [],
    };
  } catch {
    return { id: String(id), report: null, comments: [] };
  }
}

// One report for the edit form, or null.
async function loadReport(api, id) {
  try {
    const response = await api(`/reports?id=${encodeURIComponent(id)}`, {
      method: "GET",
    });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

export { loadReportDetails, loadReport };
