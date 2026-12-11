// Makes the container's children match the items. An item that did not change keeps its
// element, because re-attaching or recreating one redraws it (and reloads its images).
function syncChildren(container, items, { key, signature, create }) {
  const previous = container.rendered ?? new Map();
  const next = new Map();

  const elements = items.map((item) => {
    const id = key(item);
    const sign = signature(item);
    const old = previous.get(id);
    const element = old?.signature === sign ? old.element : create(item);
    next.set(id, { signature: sign, element });
    return element;
  });

  container.rendered = next;
  for (const child of [...container.children]) {
    if (!elements.includes(child)) child.remove();
  }
  elements.forEach((element, index) => {
    if (container.children[index] !== element) {
      container.insertBefore(element, container.children[index] ?? null);
    }
  });
}

export { syncChildren };
