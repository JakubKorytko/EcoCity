import { reply, methodNotAllowed } from "@/server/api/helpers";
import { requireSession } from "@/server/api/auth";
import { sandboxEnabled } from "@/server/config";
import { allow, clientIp } from "@/server/sandbox/rateLimit";
import suggest from "@/server/api/suggest";

const MIN_CHARS = 3;
const MAX_CHARS = 100;
const LOOKUPS_PER_MINUTE = 40;

export default async function (req, res) {
  if (req.method !== "GET") return methodNotAllowed(res, ["GET"]);

  try {
    // Only signed in users can write reports, so only they get to use the lookup.
    const session = await requireSession(req, res);
    if (!session) return;

    const query = (new URLSearchParams(req.url.split("?")[1]).get("q") ?? "")
      .trim()
      .slice(0, MAX_CHARS);
    if (query.length < MIN_CHARS) return reply(res, 200, []);

    const allowed =
      !sandboxEnabled ||
      allow(`places:${clientIp(req)}`, LOOKUPS_PER_MINUTE, 60 * 1000);
    if (!allowed) return reply(res, 429, { error: "Too many lookups." });

    reply(res, 200, await suggest(query));
  } catch (error) {
    console.error("Error suggesting places:", error);
    reply(res, 500, { error: "Internal Server Error" });
  }
}
