import { sleep } from "/modules/helpers.pig";
import { transition } from "/modules/helpers.pig";

const excludedRoutes = ["/signin", "/signup", "/forgot"];

$H.observe("route");
$H.observe("user");

if (!$H.route || !$H.user) {
  throw out;
}

const logout = async () => {
  await $api("/logout", {
    method: "POST",
  });
  transition(() => {
    $H.user = { email: "", name: "Unknown User", role: "guest", token: "" };
    $H.isAuthenticated = false;
  });
};

// RenderIf draws a new branch after the route or user changes, so the fields are filled once they exist.
const setListenersAndContent = (tries = 30, seen = []) => {
  const name = $H.user?.name ?? "Unknown User";
  const avatars = $elements(".avatar");
  const names = $elements(".username");

  const openProfile = () => $navigate("/profile");
  avatars.forEach((avatar) => {
    avatar.src = $H.user?.avatar ?? "/public/images/avatars/placeholder.png";
    avatar.onclick = openProfile;
  });
  names.forEach((userName) => {
    userName.textContent = name;
    userName.onclick = openProfile;
  });
  $elements(".logout").forEach((button) => {
    button.onclick = logout;
  });

  // Done once two frames in a row found the same elements.
  const settled =
    !$H.isAuthenticated ||
    (names.length > 0 && names.every((el, i) => el === seen[i]));
  if (!settled && tries > 0) {
    requestAnimationFrame(() => setListenersAndContent(tries - 1, names));
  }
};

const updateCurrentPage = (newRoute) => {
  const route = (newRoute || $H.route).split("?")[0];

  $B.currentPage = {
    home: route === "/",
    reports: route === "/reports" || route === "/report",
    dashboardOrNew: route === "/dashboard" ||
      route === "/report/add" ||
      route === "/profile",
  };
};

const hiddenNavBarStyles = [
  ["margin-top", "-72px"],
  ["display", "none"],
];

$B.firstRender = $$(true);

$B.shouldDisplayNavBar = $$(!excludedRoutes.includes($H.route));

if ($B.firstRender) {
  if (!$B.shouldDisplayNavBar) {
    hiddenNavBarStyles.forEach((style) => $this.style.setProperty(...style));
  }
  updateCurrentPage();

  $B.firstRender = false;

  setListenersAndContent();
} else {
  const shouldDisplayNavBarBasedOnNewRoute = !excludedRoutes.includes($H.route);

  (async () => {
    if ($B.shouldDisplayNavBar && !shouldDisplayNavBarBasedOnNewRoute) {
      this.style.setProperty(...hiddenNavBarStyles.at(0));
      await sleep(300);
      this.style.setProperty(...hiddenNavBarStyles.at(1));
    } else if (!$B.shouldDisplayNavBar && shouldDisplayNavBarBasedOnNewRoute) {
      updateCurrentPage();
      this.style.removeProperty("display");
      requestAnimationFrame(() => this.style.removeProperty("margin-top"));
    } else {
      $element("main")?.style.setProperty("opacity", "0");
      await sleep(200);
      updateCurrentPage();
      $element("main")?.style.removeProperty("opacity");
    }
    setListenersAndContent();
  })();
  $B.shouldDisplayNavBar = shouldDisplayNavBarBasedOnNewRoute;
}
