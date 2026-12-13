import { shrinkPhoto } from "/modules/photo.pig";
import { asDataUrl, bindPhotoPicker } from "/modules/photoPicker.pig";
import { toast } from "/modules/helpers.pig";

$H.observe("user");

if (!$H.user) throw out;
if ($H.user.role === "guest") {
  $navigate("/signin");
  throw out;
}

$element("PageHeader").pass({
  title: "Your profile",
  subtitle: "Change your name, photo or email.",
});

const PLACEHOLDER = "/public/images/avatars/placeholder.png";
const name = $element("#name");
const email = $element("#email");
const codeField = $element(".code-field");
const form = $element("form", HTMLFormElement.prototype);
const save = $element(".save");
const avatar = $element(".avatar");
const remove = $element(".remove");

// What the user typed and chose survives the script running again.
if (!form.dataset.filled) {
  form.dataset.filled = "true";
  name.value = $H.user.name;
  email.value = $H.user.email;
}

// Read at call time: a handler from an earlier run of this script can still be the one that runs.
const savedPhoto = () => $H.user.avatar ?? PLACEHOLDER;
const hasPhoto = () => savedPhoto() !== PLACEHOLDER;
const staged = () => form.pendingPhoto ?? null;
const removing = () => form.dataset.removed === "true";

const emailChanged = () =>
  email.value.trim().toLowerCase() !== $H.user.email.toLowerCase();

const proofInputs = () => [...codeField.querySelectorAll("input")];

const shownPhoto = () => {
  if (staged()) return form.previewUrl;
  if (removing()) return PLACEHOLDER;
  return savedPhoto();
};

// The preview shows the choice as the photo will look once saved.
const refresh = () => {
  avatar.src = shownPhoto();
  remove.hidden = !staged() && (removing() || !hasPhoto());
  codeField.hidden = !emailChanged();

  const changed =
    name.value.trim() !== $H.user.name ||
    emailChanged() ||
    Boolean(staged()) ||
    removing();
  save.disabled =
    form.dataset.busy === "true" ||
    !changed ||
    (emailChanged() && proofInputs().some((input) => !input.value.trim()));
};

name.oninput = refresh;
email.oninput = refresh;
codeField.oninput = refresh;

const choose = async (file) => {
  if (!file) return;
  try {
    const shrunk = await shrinkPhoto(file);
    form.previewUrl = await asDataUrl(shrunk);
    form.pendingPhoto = shrunk;
    delete form.dataset.removed;
    refresh();
  } catch {
    toast("error", "Photo not added", "That file is not a picture.");
  }
};

bindPhotoPicker({
  input: $element("#avatar-file"),
  area: $element(".photo"),
  guard: $element(".card"),
  onFile: choose,
});

remove.onclick = () => {
  form.pendingPhoto = null;
  form.previewUrl = null;
  if (hasPhoto()) form.dataset.removed = "true";
  refresh();
};

$element(".saved").onclick = () => {
  $element(".new-code").hidden = true;
  $element(".new-code code").textContent = "";
};

const send = async (path, options) => {
  const response = await $api(path, options);
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? "Try again.");
  return result;
};

const answerField = (question, index) => {
  const label = document.createElement("label");
  label.htmlFor = `answer-${index}`;
  label.textContent = question;
  const input = document.createElement("input");
  input.type = "text";
  input.id = `answer-${index}`;
  input.autocomplete = "off";
  return [label, input];
};

// Accounts with recovery questions get them in place of the code field.
if (!form.dataset.method) {
  form.dataset.method = "code";
  send("/recovery-options", {
    method: "POST",
    body: JSON.stringify({ email: $H.user.email }),
  })
    .then(({ method, questions }) => {
      if (method !== "questions") return;
      form.dataset.method = method;
      codeField.querySelectorAll("label, input").forEach((el) => el.remove());
      codeField.prepend(...questions.flatMap(answerField));
      $element(".proof-name").textContent =
        "the answers to this account's recovery questions are the proof";
      refresh();
    })
    .catch(() => delete form.dataset.method);
}

const proof = () => {
  const values = proofInputs().map((input) => input.value);
  return form.dataset.method === "questions"
    ? { answers: values }
    : { code: values[0] };
};

save.onclick = async (event) => {
  if (!form.checkValidity()) return;
  event.preventDefault();
  if (save.disabled) return;
  form.dataset.busy = "true";
  refresh();

  let user = $H.user;
  try {
    const profileChanged = name.value.trim() !== user.name || emailChanged();
    if (profileChanged) {
      const result = await send("/profile", {
        method: "PATCH",
        body: JSON.stringify({
          name: name.value,
          email: email.value,
          ...(emailChanged() && proof()),
        }),
      });
      user = result.user;
      proofInputs().forEach((input) => (input.value = ""));
      if (result.recoveryCode) {
        $element(".new-code code").textContent = result.recoveryCode;
        $element(".new-code").hidden = false;
      }
    }

    try {
      if (staged()) {
        const result = await send("/photos?avatar=1", {
          method: "POST",
          body: await form.pendingPhoto,
        });
        user = { ...user, avatar: result.avatar };
      } else if (removing()) {
        const result = await send("/photos?avatar=1", { method: "DELETE" });
        user = { ...user, avatar: result.avatar };
      }
      form.pendingPhoto = null;
      form.previewUrl = null;
      delete form.dataset.removed;
      toast("success", "Profile saved", "Your changes are saved.");
    } catch (error) {
      toast("error", "Photo not saved", error.message);
    }

    name.value = user.name;
    email.value = user.email;
    $H.user = user;
  } catch (error) {
    toast("error", "Profile not saved", error.message || "Could not reach the server.");
  } finally {
    delete form.dataset.busy;
    refresh();
  }
};

refresh();
