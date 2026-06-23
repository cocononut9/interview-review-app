const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = Number(process.env.PORT || 4173);
const HOST = process.env.HOST || "127.0.0.1";
const PUBLIC_DIR = path.join(__dirname, "public");
const ENV_FILE = path.join(__dirname, ".env");

function loadEnvFile() {
  if (!fs.existsSync(ENV_FILE)) return;
  const lines = fs.readFileSync(ENV_FILE, "utf8").split(/\r?\n/);
  lines.forEach((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) return;
    const equalsIndex = trimmed.indexOf("=");
    if (equalsIndex === -1) return;
    const key = trimmed.slice(0, equalsIndex).trim();
    let value = trimmed.slice(equalsIndex + 1).trim();
    if (!key || process.env[key] !== undefined) return;
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  });
}

loadEnvFile();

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

async function parseJson(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString("utf8");
  if (!raw.trim()) return {};
  return JSON.parse(raw);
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

function extractJsonObject(text) {
  const trimmed = String(text || "").trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) {
    throw new Error("模型没有返回可解析的 JSON。");
  }
  return JSON.parse(candidate.slice(start, end + 1));
}

function normalizeQuestions(payload) {
  const questions = Array.isArray(payload?.questions) ? payload.questions : [];
  return questions
    .map((item, index) => ({
      index: index + 1,
      question: String(item.question || "").trim(),
      answer: String(item.answer || item.transcript || "").trim(),
      score: Math.max(20, Math.min(100, Number(item.score || 60))),
      strengths: Array.isArray(item.strengths) && item.strengths.length ? item.strengths.map(String) : ["回答覆盖了题目核心。"],
      risks: Array.isArray(item.risks) && item.risks.length ? item.risks.map(String) : ["可以继续补充细节和结果。"],
      suggestions:
        Array.isArray(item.suggestions) && item.suggestions.length
          ? item.suggestions.map(String)
          : ["建议按背景、行动、结果重新整理。"],
      polished: String(item.polished || "").trim(),
    }))
    .filter((item) => item.question.length > 0);
}

async function analyzeTranscript(req, res) {
  let body;
  try {
    body = await parseJson(req);
  } catch (error) {
    sendJson(res, 400, { ok: false, message: "请求内容不是有效 JSON。" });
    return;
  }

  const transcript = String(body.transcript || "").trim();
  if (!transcript) {
    sendJson(res, 400, { ok: false, message: "请先导入或生成逐字稿。" });
    return;
  }

  if (!process.env.DEEPSEEK_API_KEY) {
    sendJson(res, 200, {
      ok: false,
      needsKey: true,
      message: "没有配置 DEEPSEEK_API_KEY，已回退到本地基础规则。",
    });
    return;
  }

  try {
    const response = await fetch("https://api.deepseek.com/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.DEEPSEEK_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: process.env.DEEPSEEK_MODEL || "deepseek-chat",
        temperature: 0.2,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              "你是中文面试复盘教练。请从逐字稿中提取面试问题，匹配每题回答片段，给出0-100评分、亮点、风险、建议，并生成更清晰的回答稿。只返回JSON。",
          },
          {
            role: "user",
            content: `请严格返回这个 JSON 结构：{"questions":[{"question":"问题","answer":"该题逐字稿片段","score":75,"strengths":["亮点"],"risks":["风险"],"suggestions":["建议"],"polished":"整理后的回答稿"}]}\n\n逐字稿：\n${transcript}`,
          },
        ],
      }),
    });

    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      sendJson(res, response.status, {
        ok: false,
        message: payload.error?.message || "DeepSeek 分析失败。",
      });
      return;
    }

    const content = payload.choices?.[0]?.message?.content || "";
    const parsed = extractJsonObject(content);
    const questions = normalizeQuestions(parsed);
    if (!questions.length) {
      sendJson(res, 502, { ok: false, message: "DeepSeek 没有识别到可用题目。" });
      return;
    }

    sendJson(res, 200, { ok: true, provider: "deepseek", questions });
  } catch (error) {
    sendJson(res, 500, { ok: false, message: `DeepSeek 分析失败：${error.message}` });
  }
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
  if (req.method === "POST" && req.url === "/api/analyze") {
    analyzeTranscript(req, res);
    return;
  }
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
