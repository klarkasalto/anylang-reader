const http = require("http");
const fs = require("fs");
const path = require("path");
const { URL } = require("url");

const root = path.join(__dirname, "www");
const port = Number(process.env.PORT || 4177);
const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon"
};

function send(res, code, body, type = "text/plain; charset=utf-8") {
  res.writeHead(code, {
    "Content-Type": type,
    "Access-Control-Allow-Origin": "*",
    "Cache-Control": "no-store"
  });
  res.end(body);
}

async function proxyAnyLang(req, res, url) {
  const requested = url.searchParams.get("path") || "/ru/books/es";
  if (!/^\/(?:ru|en|es)\/(?:books|book-summaries)(?:\/|\?|$)/.test(requested)) {
    return send(res, 400, "Invalid AnyLang path");
  }
  const upstream = "https://anylang.net" + requested;
  try {
    const response = await fetch(upstream, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 Chrome/124.0 Mobile Safari/537.36",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "ru-RU,ru;q=0.9,en;q=0.8",
        "Referer": "https://anylang.net/ru/books/es"
      }
    });
    const text = await response.text();
    send(res, response.status, text, response.headers.get("content-type") || "text/html; charset=utf-8");
  } catch (error) {
    send(res, 502, "AnyLang is unavailable: " + error.message);
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (url.pathname === "/api/anylang") return proxyAnyLang(req, res, url);

  let filePath = path.normalize(path.join(root, url.pathname === "/" ? "index.html" : url.pathname));
  if (!filePath.startsWith(root)) return send(res, 403, "Forbidden");
  try {
    const data = await fs.promises.readFile(filePath);
    send(res, 200, data, mime[path.extname(filePath).toLowerCase()] || "application/octet-stream");
  } catch {
    send(res, 404, "Not found");
  }
});

server.listen(port, () => {
  console.log("AnyLang Reader: http://localhost:" + port);
  console.log("Live AnyLang proxy: /api/anylang?path=/ru/books/es");
});
