import server from "@Piglet/libs/server";
import CONST from "@Piglet/misc/CONST";
import sandbox from "@/server/sandbox/middleware";
import { findSession } from "@/server/api/auth";
import { readCookie } from "@/server/api/helpers";
import { startReaper } from "@/server/sandbox/tenants";

startReaper();

server.listen(CONST.PORT, () => {
  console.log("Server is ready!");
});

const forbiddenRoutes = {
  guest: ["DashBoard", "AddNewReport"],
  logged: ["SignIn", "SignUp", "ForgotPassword"],
};

// The report page embeds an OpenStreetMap frame.
const contentSecurityPolicy =
  CONST.contentSecurityPolicy &&
  `${CONST.contentSecurityPolicy}; frame-src https://www.openstreetmap.org`;

server.middleware(async (req, res) => {
  if (contentSecurityPolicy) {
    res.setHeader("Content-Security-Policy", contentSecurityPolicy);
  }

  await sandbox(req, res);
  if (res.writableEnded) return;

  const { type, value } = req.pigDescription ?? {};

  if (type === "Page") {
    try {
      const token = readCookie(req, "session");
      const isLoggedIn = !!(await findSession(req.db, token));
      const routesToCheck =
        forbiddenRoutes[isLoggedIn ? "logged" : "guest"] || [];

      if (routesToCheck.includes(value)) {
        res.writeHead(302, {
          Location: isLoggedIn ? "/" : "/signin",
        });
        res.end();
      }
    } catch (error) {
      console.error("Error checking session:", error);
      res.writeHead(500);
      res.end("Internal Server Error");
    }
  }
});
