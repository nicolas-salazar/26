import "./lib/firebase.js"; // initialize Firebase Admin before anything else
import { Hono } from "hono";
import { getRequestListener } from "@hono/node-server";
import { onRequest } from "firebase-functions/v2/https";
import { app } from "./app.js";

// Wrap under /api to match the Firebase Hosting rewrite: { source: "/api/**", function: "api" }
const root = new Hono();
root.route("/api", app);

export const api = onRequest(getRequestListener(root.fetch));
//# sourceMappingURL=functions.js.map