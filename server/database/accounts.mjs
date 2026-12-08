import { randomBytes } from "crypto";
import config from "../config.mjs";
import mockData, { QUESTIONS } from "./mockData.mjs";
import { hashPassword, verifyPassword } from "./password.mjs";

const normalizeAnswers = (answers) =>
  answers.every(Boolean) && answers.length === QUESTIONS.length
    ? answers.map((answer) => answer.trim().toLowerCase()).join("|")
    : "";

const normalizeCode = (code) =>
  code.toUpperCase().replace(/[^0-9A-F]/g, "");

function newRecoveryCode() {
  const raw = randomBytes(8).toString("hex").toUpperCase();
  return { code: raw.match(/.{4}/g).join("-"), hash: hashPassword(raw) };
}

// A production server with one shared database must accept neither the demo password nor the answers.
async function secureSeededAccounts(db, { sandboxEnabled, isProd }) {
  const locked = !sandboxEnabled && isProd;

  for (const { email } of mockData.users) {
    const [user] = await db.selectWhere("users", { email });
    if (!user) continue;

    const usesDemoPassword = verifyPassword(config.demoPassword, user.password);
    const values = {};

    if (locked) {
      if (usesDemoPassword) {
        values.password = hashPassword(randomBytes(24).toString("hex"));
      }
      if (user.securityHash) values.securityHash = "";
    } else {
      if (sandboxEnabled && !usesDemoPassword) {
        values.password = hashPassword(config.demoPassword);
      }
      if (!user.securityHash) {
        const answers = QUESTIONS.map((q) => q.answer);
        values.securityHash = hashPassword(normalizeAnswers(answers));
      }
    }

    if (Object.keys(values).length === 0) continue;
    await db.updateWhere("users", values, { id: user.id });
    if (locked) await db.deleteWhere("activeSessions", { userId: user.id });
  }
}

export { normalizeAnswers, normalizeCode, newRecoveryCode };
export default secureSeededAccounts;
