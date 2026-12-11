import { shrinkPhoto } from "/modules/photo.pig";
import { asDataUrl, bindPhotoPicker } from "/modules/photoPicker.pig";
import { bindPlaceSuggestions } from "/modules/placeSuggestions.pig";
import { toast } from "/modules/helpers.pig";
import { loadReport } from "/modules/reportDetails.pig";

$H.observe("editedReport");
$H.observe("user");

// With ?id= the form edits that report instead of creating one.
// The router's params describe the target page; the address bar can lag behind.
const editId = window.location.params?.id;
if (editId && !$H.user) throw out;

// After signing out there is nothing to explain, only a page to leave.
if (editId && $H.user.role === "guest") {
  $navigate("/");
  throw out;
}

// Every visit loads the report again, so the form never starts from stale data.
if (editId && $B.requested !== String(editId)) {
  $B.requested = String(editId);
  $H.editedReport = null;
  loadReport($api, editId).then((report) => {
    $H.editedReport = { id: String(editId), report };
  });
}
if (editId && $H.editedReport?.id !== String(editId)) throw out;

const editing = editId ? $H.editedReport.report : null;
const canEdit =
  editing && ($H.user?.id === editing.authorId || $H.user?.role === "admin");

if (editId && !canEdit) {
  toast("error", "Cannot edit", "You can only edit your own reports.");
  $navigate("/");
  throw out;
}

$element("button.cancel").onclick = () =>
  $navigate(editing ? `/report?id=${editing.id}` : "/");

const description = $element("#description");
const count = () => {
  $element(".counter").textContent =
    `${description.value.length}/${description.maxLength}`;
};
description.value = "";
description.oninput = count;

$element("PageHeader").pass(
  editing
    ? { title: "Edit Report", subtitle: "Update the details of your report." }
    : {
        title: "Submit Environmental Report",
        subtitle: "Help keep our city clean by reporting environmental issues.",
      },
);

if (editing) {
  $element("button[type='submit']").textContent = "Save Changes";
  $element("#title").value = editing.title;
  $element("#location").value = editing.geoLocation?.city ?? "";
  description.value = editing.description;
}
count();

// A picked suggestion also supplies the coordinates.
const place = $element("#location");
bindPlaceSuggestions({
  input: place,
  list: $element("#suggestions"),
  search: async (query) => {
    const response = await $api(`/places?q=${encodeURIComponent(query)}`, {
      method: "GET",
    });
    return response.ok ? response.json() : null;
  },
});

// The choice lives on the drop zone, so it survives the script running again.
const zone = $element(".dropzone");
const current =
  editing?.image && !editing.image.endsWith("/placeholder.png")
    ? editing.image
    : null;

const showPhoto = (source) => {
  const preview = $element(".preview");
  if (source) preview.src = source;
  preview.hidden = !source;
  $element(".prompt").hidden = Boolean(source);
  $element(".remove").hidden = !source;
};

const choose = async (file) => {
  if (!file) return;
  const shrunk = shrinkPhoto(file);
  zone.pending = shrunk;
  try {
    const source = await asDataUrl(await shrunk);
    // A later choice or removal wins over a slow earlier one.
    if (zone.pending !== shrunk) return;
    delete zone.dataset.removed;
    zone.dataset.source = source;
    showPhoto(source);
  } catch {
    if (zone.pending !== shrunk) return;
    zone.pending = null;
    delete zone.dataset.source;
    showPhoto(zone.dataset.removed ? null : current);
    toast("error", "Photo not added", "That file is not a picture.");
  }
};

bindPhotoPicker({
  input: $element("#photo"),
  area: zone,
  guard: $element(".card"),
  onFile: choose,
});

$element(".remove").onclick = () => {
  zone.pending = null;
  delete zone.dataset.source;
  if (current) zone.dataset.removed = "true";
  showPhoto(null);
};

showPhoto(zone.dataset.source ?? (zone.dataset.removed ? null : current));

// Resolves to the server's message when the photo change fails, otherwise to null.
const changePhoto = async (reportId) => {
  const chosen = zone.pending;
  if (!chosen && !zone.dataset.removed) return null;

  const response = await $api(`/photos?reportId=${reportId}`, {
    method: chosen ? "POST" : "DELETE",
    body: chosen ? await chosen : undefined,
  });
  return response.ok ? null : ((await response.json()).error ?? "Try again.");
};

const submitButton = $element("button[type='submit']");
submitButton.onclick = async (e) => {
  if (!$element("form", HTMLFormElement.prototype).checkValidity()) return;
  e.preventDefault();
  if (submitButton.disabled) return;
  submitButton.disabled = true;

  try {
    const response = await $api("/reports", {
      method: editing ? "PATCH" : "POST",
      body: JSON.stringify({
        ...(editing && { id: editing.id }),
        title: $element("#title").value,
        location: place.value,
        // Coordinates only count while the text is still the picked suggestion.
        ...(place.picked?.label === place.value && {
          latitude: place.picked.latitude,
          longitude: place.picked.longitude,
        }),
        description: $element("#description").value,
      }),
    });
    const result = await response.json();

    if (!response.ok) {
      return toast("error", "Report not saved", result.error ?? "Try again.");
    }

    // The report is saved by now, so later failures must not lead to sending it again.
    let photoError = null;
    try {
      photoError = await changePhoto(result.id);
    } catch {
      photoError = "Could not reach the server.";
    }

    if (photoError) {
      toast("error", "Photo not saved", photoError);
    } else if (editing) {
      toast("success", "Report updated", "Your changes are saved.");
    } else {
      toast("success", "Report sent", "Thanks for helping keep the city clean.");
    }
    $navigate(`/report?id=${result.id}`);
  } catch {
    toast("error", "Report not saved", "Could not reach the server.");
  } finally {
    submitButton.disabled = false;
  }
};
