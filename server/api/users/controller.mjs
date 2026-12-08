import {
  reply,
  methodNotAllowed,
  toId,
  paginate,
} from "@/server/api/helpers";

export default async (req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    return methodNotAllowed(res, ["GET", "HEAD"]);
  }

  const { from, to, id } = Object.fromEntries(
    new URLSearchParams(req.url.split("?")[1]),
  );

  try {
    if (id !== undefined) {
      const userId = toId(id);
      const [details] =
        userId === null
          ? []
          : await req.db.selectWhere("userDetails", { id: userId });
      return details
        ? reply(res, 200, details)
        : reply(res, 404, { error: "User not found" });
    }

    const users = await req.db.selectAll("userDetails");
    reply(res, 200, paginate(users, from, to));
  } catch (error) {
    console.error("Error fetching users:", error);
    reply(res, 500, { error: "Internal Server Error" });
  }
};
