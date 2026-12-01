"use strict";

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const config = require("./env");
const { setSecurityHeaders, sendJson, getAuthenticatedUser } = require("./http-helpers");
const { handleAuthRoutes } = require("./routes/auth");
const { handleWorkspaceRoutes } = require("./routes/workspace");
const { handleLearningRoutes } = require("./routes/learning");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".pdf": "application/pdf",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".ico": "image/x-icon"
};

function serveStaticFile(res, filePath, cacheControl = "public, max-age=300") {
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) return false;
  const ext = path.extname(filePath).toLowerCase();
  const mime = MIME_TYPES[ext] || "application/octet-stream";
  setSecurityHeaders(res);
  res.writeHead(200, { "Content-Type": mime, "Cache-Control": cacheControl });
  fs.createReadStream(filePath).pipe(res);
  return true;
}

const server = http.createServer(async (req, res) => {
  try {
    const urlObj = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    const pathname = decodeURIComponent(urlObj.pathname);

    // Protected student file downloads (only the authenticated owner can access their files)
    const fileMatch = pathname.match(/^\/api\/files\/([^/]+)\/([^/]+)$/);
    if (fileMatch && req.method === "GET") {
      const auth = getAuthenticatedUser(req);
      if (!auth || auth.user.id !== fileMatch[1]) {
        return sendJson(res, 403, { error: "Access denied to this file." });
      }
      const safeName = path.basename(fileMatch[2]);
      const fullPath = path.join(config.UPLOADS_DIR, auth.user.id, safeName);
      if (!serveStaticFile(res, fullPath, "private, no-store")) {
        return sendJson(res, 404, { error: "File not found." });
      }
      return;
    }

    // API Routes
    if (pathname.startsWith("/api/")) {
      const handledAuth = await handleAuthRoutes(req, res, pathname);
      if (handledAuth !== false) return;

      const handledWork = await handleWorkspaceRoutes(req, res, pathname);
      if (handledWork !== false) return;

      const handledLearn = await handleLearningRoutes(req, res, pathname, urlObj);
      if (handledLearn !== false) return;

      const auth = getAuthenticatedUser(req);
      if (!auth) return sendJson(res, 401, { error: "Authentication required." });
      return sendJson(res, 404, { error: "API endpoint not found." });
    }

    // Static public files
    const relPath = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
    const resolved = path.resolve(config.PUBLIC_DIR, relPath);
    if (!resolved.startsWith(config.PUBLIC_DIR)) {
      return sendJson(res, 403, { error: "Forbidden." });
    }
    const cache = relPath === "sw.js" ? "no-cache" : "public, max-age=300";
    if (serveStaticFile(res, resolved, cache)) return;

    // SPA fallback to index.html
    serveStaticFile(res, path.join(config.PUBLIC_DIR, "index.html"), "no-cache");
  } catch (err) {
    const status = err.status || 500;
    console.error("[StudyFlow Server Error]", err.message);
    if (!res.headersSent) {
      sendJson(res, status, { error: err.message || "Internal server error." });
    }
  }
});

server.listen(config.PORT, config.HOST, () => {
  console.log(`StudyFlow server running at http://${config.HOST}:${config.PORT}`);
  console.log("External integrations:", JSON.stringify(config.capabilities));
});
