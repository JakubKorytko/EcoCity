import { randomBytes } from "crypto";
import mockData, { DEMO_PASSWORD } from "./mockData.mjs";
import { hashPassword, verifyPassword } from "./password.mjs";

export const DEMO_ACCOUNTS = {
  resident: "test@user.com",
  admin: "test3@user.com",
};

// Deliberately obvious: they guard seeded accounts of a demo, whose password is public too.
export const QUESTIONS = [
  { question: "What is the capital of France?", answer: "Paris" },
  { question: "Which continent is Egypt on?", answer: "Africa" },
];

export const normalizeAnswers = (answers) =>
  answers.every(Boolean) && answers.length === QUESTIONS.length
    ? answers.map((answer) => answer.trim().toLowerCase()).join("|")
    : "";

export const normalizeCode = (code) =>
  code.toUpperCase().replace(/[^0-9A-F]/g, "");

export function newRecoveryCode() {
  const raw = randomBytes(8).toString("hex").toUpperCase();
  return { code: raw.match(/.{4}/g).join("-"), hash: hashPassword(raw) };
}

// A production server with one shared database must accept neither the demo password nor the answers.
async function secureSeededAccounts(db, { sandboxEnabled, isProd }) {
  const locked = !sandboxEnabled && isProd;

  for (const { email } of mockData.users) {
    const [user] = await db.selectWhere("users", { email });
    if (!user) continue;

    const usesDemoPassword = verifyPassword(DEMO_PASSWORD, user.password);
    const values = {};

    if (locked) {
      if (usesDemoPassword) {
        values.password = hashPassword(randomBytes(24).toString("hex"));
      }
      if (user.securityHash) values.securityHash = "";
    } else {
      if (sandboxEnabled && !usesDemoPassword) {
        values.password = hashPassword(DEMO_PASSWORD);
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

export default secureSeededAccounts;
