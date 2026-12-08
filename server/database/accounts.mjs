import { randomBytes } from "crypto";
import mockData, { DEMO_PASSWORD } from "./mockData.mjs";
import { hashPassword, verifyPassword } from "./password.mjs";

// The demo password is public, so a production server with one shared database must not accept it.
async function secureSeededAccounts(db, { sandboxEnabled, isProd }) {
  if (!sandboxEnabled && !isProd) return;

  for (const { email } of mockData.users) {
    const [user] = await db.selectWhere("users", { email });
    if (!user) continue;

    const usesDemoPassword = verifyPassword(DEMO_PASSWORD, user.password);
    if (usesDemoPassword === sandboxEnabled) continue;

    const password = sandboxEnabled
      ? DEMO_PASSWORD
      : randomBytes(24).toString("hex");
    await db.updateWhere(
      "users",
      { password: hashPassword(password) },
      { id: user.id },
    );
    await db.deleteWhere("activeSessions", { userId: user.id });
  }
}

export default secureSeededAccounts;
