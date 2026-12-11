const DEBOUNCE_MS = 300;
const MIN_CHARS = 3;

// Shows a list of places under the input while the user types; `search(query)` resolves to
// [{ label, ... }] or null. The picked place stays on `input.picked` until the text changes.
function bindPlaceSuggestions({ input, list, search }) {
  let shown = [];
  let active = -1;

  const close = () => {
    shown = [];
    active = -1;
    list.hidden = true;
    list.replaceChildren();
    input.setAttribute("aria-expanded", "false");
  };

  const highlight = (index) => {
    active = index;
    [...list.children].forEach((item, i) =>
      item.classList.toggle("active", i === index),
    );
  };

  const pick = (suggestion) => {
    input.value = suggestion.label;
    input.picked = suggestion;
    close();
  };

  const show = (suggestions) => {
    close();
    if (!suggestions?.length) return;
    shown = suggestions;
    list.replaceChildren(
      ...suggestions.map((suggestion, index) => {
        const item = document.createElement("li");
        item.setAttribute("role", "option");
        item.textContent = suggestion.label;
        // mousedown fires before the input loses focus, which would close the list first.
        item.onmousedown = (event) => {
          event.preventDefault();
          pick(suggestion);
        };
        item.onmouseenter = () => highlight(index);
        return item;
      }),
    );
    list.hidden = false;
    input.setAttribute("aria-expanded", "true");
  };

  input.oninput = () => {
    input.picked = null;
    clearTimeout(input.timer);
    const query = input.value.trim();
    // A reply that arrives after newer typing is dropped.
    const request = (input.request = (input.request ?? 0) + 1);
    if (query.length < MIN_CHARS) return close();

    input.timer = setTimeout(async () => {
      try {
        const found = await search(query);
        if (input.request === request) show(found);
      } catch {
        // Typing the place by hand still works without suggestions.
      }
    }, DEBOUNCE_MS);
  };

  input.onkeydown = (event) => {
    if (list.hidden) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      highlight((active + step + shown.length) % shown.length);
    } else if (event.key === "Enter" && active >= 0) {
      event.preventDefault();
      pick(shown[active]);
    } else if (event.key === "Escape") {
      close();
    }
  };
  input.onblur = close;
}

export { bindPlaceSuggestions };
