import "dotenv/config";
import "./env"; // loads .env.local before any module reads BETTER_AUTH_* or DATABASE_URL
import { createServer } from "http";
import { app } from "./app";
import { serveStatic, setupVite } from "./vite";

async function startServer() {
  const server = createServer(app);
  // Vite for local/dev; static files when NODE_ENV=production (e.g. Docker / pnpm start).
  if (process.env.NODE_ENV !== "production" && !process.argv.includes("--production")) {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  const port = Number(process.env.PORT || "3000");
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid PORT");
  server.on("error", error => { console.error("Server failed:", error.message); process.exit(1); });
  server.listen(port, "0.0.0.0", () => console.log(`Server listening on port ${port}`));
}

if (!process.env.VERCEL) {
  startServer().catch(error => { console.error(error); process.exit(1); });
}
