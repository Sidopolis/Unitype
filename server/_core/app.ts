import "./env";
import express from "express";
import { toNodeHandler } from "better-auth/node";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { auth } from "./auth";
import { appRouter } from "../routers";
import { createContext } from "./context";

/** Shared Express application for the local server and Vercel Functions. */
export const app = express();

app.disable("x-powered-by");
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-Frame-Options", "DENY");
  next();
});

// Better Auth must be mounted before the JSON body parser.
app.all("/api/auth/*", toNodeHandler(auth));
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ limit: "1mb", extended: true }));
app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
app.use(
  "/api/trpc",
  createExpressMiddleware({ router: appRouter, createContext }),
);
