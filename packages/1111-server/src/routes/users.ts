import { Hono } from "hono";
import { db } from "../lib/firebase.js";
import { requireAuth, type AuthVariables } from "../middleware/auth.js";

export const usersRouter = new Hono<{ Variables: AuthVariables }>();

usersRouter.use("*", requireAuth);

/** PUT /users/me — set a custom alias for the authenticated user. */
usersRouter.put("/me", async (c) => {
	const userId = c.get("userId");
	const body = await c.req.json<{ alias?: unknown }>();
	const alias = body.alias;

	if (typeof alias !== "string" || alias.trim().length === 0) {
		return c.json({ error: "alias must be a non-empty string" }, 400);
	}

	const trimmed = alias.trim().slice(0, 50);
	await db.collection("users").doc(userId).update({ alias: trimmed });

	return c.json({ ok: true });
});
