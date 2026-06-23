const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = Number(process.env.PORT || 4173);
const HOST = process.env.HOST || "127.0.0.1";
const PUBLIC_DIR = path.join(__dirname, "public");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
};

function sendJson(res, status, payload) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload));
}

function serveStatic(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const pathname = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
  const filePath = path.normalize(path.join(PUBLIC_DIR, pathname));

  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }
    res.writeHead(200, {
      "Content-Type": MIME_TYPES[path.extname(filePath)] || "application/octet-stream",
      "Cache-Control": "no-store",
    });
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    res.end(data);
  });
}

async function parseMultipart(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = Buffer.concat(chunks);
  const contentType = req.headers["content-type"] || "";
  const boundaryMatch = contentType.match(/boundary=(?:"([^"]+)"|([^;]+))/i);

  if (!boundaryMatch) {
    throw new Error("缺少上传边界，请选择一个音频文件。");
  }

  const boundary = Buffer.from(`--${boundaryMatch[1] || boundaryMatch[2]}`);
  const parts = [];
  let cursor = body.indexOf(boundary);

  while (cursor !== -1) {
    const next = body.indexOf(boundary, cursor + boundary.length);
    if (next === -1) break;
    const part = body.subarray(cursor + boundary.length + 2, next - 2);
    const headerEnd = part.indexOf(Buffer.from("\r\n\r\n"));
    if (headerEnd > -1) {
      const rawHeaders = part.subarray(0, headerEnd).toString("utf8");
      const content = part.subarray(headerEnd + 4);
      parts.push({ rawHeaders, content });
    }
    cursor = next;
  }

  const filePart = parts.find((part) => /name="audio"/.test(part.rawHeaders));
  if (!filePart || filePart.content.length === 0) {
    throw new Error("没有收到音频文件。");
  }

  const filename = (filePart.rawHeaders.match(/filename="([^"]*)"/) || [])[1] || "interview-audio.webm";
  const mimeType = (filePart.rawHeaders.match(/Content-Type:\s*([^\r\n]+)/i) || [])[1] || "application/octet-stream";

  return { filename, mimeType, content: filePart.content };
}

async function transcribeAudio(req, res) {
  let upload;
  try {
    upload = await parseMultipart(req);
  } catch (error) {
    sendJson(res, 400, { ok: false, message: error.message });
    return;
  }

  if (!process.env.OPENAI_API_KEY) {
    sendJson(res, 200, {
      ok: false,
      needsKey: true,
      message: "本地服务已收到音频，但还没有配置 OPENAI_API_KEY。你可以先粘贴转写文字继续复盘。",
      file: { name: upload.filename, type: upload.mimeType, bytes: upload.content.length },
    });
    return;
  }

  try {
    const form = new FormData();
    const blob = new Blob([upload.content], { type: upload.mimeType });
    form.append("file", blob, upload.filename);
    form.append("model", process.env.OPENAI_TRANSCRIBE_MODEL || "gpt-4o-mini-transcribe");
    form.append("language", "zh");
    form.append("response_format", "json");

    const response = await fetch("https://api.openai.com/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      body: form,
    });

    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      sendJson(res, response.status, {
        ok: false,
        message: payload.error?.message || "转写服务返回失败。",
      });
      return;
    }

    sendJson(res, 200, { ok: true, text: payload.text || "" });
  } catch (error) {
    sendJson(res, 500, { ok: false, message: `转写失败：${error.message}` });
  }
}

const server = http.createServer((req, res) => {
  if (req.method === "POST" && req.url === "/api/transcribe") {
    transcribeAudio(req, res);
    return;
  }
  if (req.method === "GET" || req.method === "HEAD") {
    serveStatic(req, res);
    return;
  }
  res.writeHead(405);
  res.end("Method not allowed");
});

server.listen(PORT, HOST, () => {
  console.log(`Interview review app running at http://${HOST}:${PORT}`);
});
