const http = require("http");
const fs = require("fs");
const path = require("path");
const { loadReconciled } = require("./server/reconcile");

const ROOT = __dirname;

function sendJson(response, payload) {
  const body = JSON.stringify(payload);
  response.writeHead(200, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
  });
  response.end(body);
}

function sendFile(response, filePath) {
  fs.readFile(filePath, (error, body) => {
    if (error) {
      response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("Not found");
      return;
    }
    const contentTypes = {
      ".html": "text/html; charset=utf-8",
      ".css": "text/css; charset=utf-8",
      ".js": "text/javascript; charset=utf-8",
    };
    response.writeHead(200, {
      "Content-Type": contentTypes[path.extname(filePath)] || "application/octet-stream",
    });
    response.end(body);
  });
}

const server = http.createServer((request, response) => {
  const requestUrl = new URL(request.url, "http://127.0.0.1");
  if (requestUrl.pathname === "/api/health") {
    sendJson(response, { status: "ok" });
    return;
  }
  if (requestUrl.pathname === "/api/meetings") {
    const meetings = loadReconciled(ROOT);
    sendJson(response, { meetings, count: meetings.length });
    return;
  }

  const safePath = requestUrl.pathname === "/" ? "/static/index.html" : requestUrl.pathname;
  const filePath = path.resolve(ROOT, `.${safePath}`);
  if (filePath.startsWith(ROOT + path.sep)) {
    sendFile(response, filePath);
  } else {
    response.writeHead(403);
    response.end("Forbidden");
  }
});

const port = 8000;
server.listen(port, "127.0.0.1", () => {
  console.log(`Event Sync Service running at http://127.0.0.1:${port}`);
});
