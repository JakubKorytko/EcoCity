const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const getUrlParams = () =>
  Object.fromEntries(new URLSearchParams(window.location.search).entries());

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

const toast = (type, title, message) =>
  window.ecoCityToastManager.show({ type, title, message });

function transition(callback) {
  if (document.startViewTransition) {
    const running = document.startViewTransition(callback);

    // A hidden tab skips the animation, which rejects ready while the callback still runs.
    running.ready.catch(() => {});
    return running;
  }

  return callback();
}

export {
  sleep,
  getUrlParams,
  getTimeDifference,
  transition,
  notImplemented,
  toast,
};
