const asDataUrl = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });

// Sends a file chosen with the input, or dropped on the area, to onFile.
// `guard` is the wider element where a dropped file must not replace the page.
function bindPhotoPicker({ input, area, guard, onFile }) {
  input.onchange = () => {
    const file = input.files[0];
    // Choosing the same file again has to count as a change.
    input.value = "";
    onFile(file);
  };

  area.ondragover = (event) => {
    event.preventDefault();
    area.classList.add("over");
  };
  area.ondragleave = (event) => {
    if (!area.contains(event.relatedTarget)) area.classList.remove("over");
  };
  area.ondrop = (event) => {
    event.preventDefault();
    area.classList.remove("over");
    onFile(event.dataTransfer.files[0]);
  };

  guard.ondragover = (event) => event.preventDefault();
  guard.ondrop = (event) => event.preventDefault();
}

export { asDataUrl, bindPhotoPicker };
