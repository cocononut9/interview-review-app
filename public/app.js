const els = {
  file: document.querySelector("#audioFile"),
  fileMeta: document.querySelector("#fileMeta"),
  externalTranscript: document.querySelector("#externalTranscript"),
  importTranscriptBtn: document.querySelector("#importTranscriptBtn"),
  transcribeBtn: document.querySelector("#transcribeBtn"),
  uploadStatus: document.querySelector("#uploadStatus"),
  raw: document.querySelector("#rawTranscript"),
  clean: document.querySelector("#cleanTranscript"),
  cleanBtn: document.querySelector("#cleanBtn"),
  extractBtn: document.querySelector("#extractBtn"),
  demoBtn: document.querySelector("#demoBtn"),
  exportBtn: document.querySelector("#exportBtn"),
  list: document.querySelector("#questionList"),
  questionCount: document.querySelector("#questionCount"),
  avgScore: document.querySelector("#avgScore"),
  weakCount: document.querySelector("#weakCount"),
  tabs: [...document.querySelectorAll(".tab")],
  pageTabs: [...document.querySelectorAll(".page-tab")],
  pages: {
    input: document.querySelector("#inputPage"),
    questions: document.querySelector("#questionsPage"),
  },
  backToInputBtn: document.querySelector("#backToInputBtn"),
};

const fillerPatterns = [
  /嗯+/g,
  /呃+/g,
  /啊+/g,
  /那个/g,
  /就是/g,
  /然后然后/g,
  /对吧/g,
  /其实其实/g,
  /我觉得我觉得/g,
  /\s+/g,
];

const demoTranscript = `面试官：请你先介绍一下你最近做过的一个项目？
我：嗯，我最近负责了一个候选人面试复盘工具，主要是把录音转写成文字，然后识别里面的问题。我负责从需求拆解到前端流程设计，也做了一个评分模型。

面试官：这个项目里最大的技术难点是什么？
我：那个，最大的难点其实是怎么从一大段对话里稳定提取问题，并且把回答和问题对应起来。我一开始只用关键词匹配，后来加了说话人识别和问句边界判断。

面试官：如果让你重新做一次，你会怎么优化？
我：我觉得会先定义评估标准，比如结构完整度、例子是否具体、结果是否量化。然后在用户编辑答案时给出更明确的建议。

面试官：你如何衡量这个功能是否成功？
我：可以看复盘完成率、用户二次编辑次数、下次模拟面试评分提升，以及用户是否持续上传新的面试记录。`;

let state = {
  questions: [],
  filter: "all",
  page: "input",
};

function setStatus(message, tone = "neutral") {
  els.uploadStatus.textContent = message;
  els.uploadStatus.style.color =
    tone === "bad" ? "var(--bad)" : tone === "good" ? "var(--good)" : "var(--muted)";
}

function switchPage(pageName) {
  state.page = pageName;
  Object.entries(els.pages).forEach(([name, page]) => {
    page.classList.toggle("active", name === pageName);
  });
  els.pageTabs.forEach((tab) => {
    const active = tab.dataset.page === pageName;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-current", active ? "page" : "false");
  });
}

function cleanTranscript(text) {
  let cleaned = text.trim();
  fillerPatterns.forEach((pattern) => {
    cleaned = cleaned.replace(pattern, pattern.source === "\\s+" ? " " : "");
  });

  cleaned = cleaned
    .replace(/([。？！])\s*/g, "$1\n")
    .replace(/(面试官[:：])/g, "\n$1")
    .replace(/(我[:：])/g, "\n$1")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return cleaned;
}

function splitQuestions(text) {
  const lines = text
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);

  const questionBlocks = [];
  let current = null;

  lines.forEach((line) => {
    const isQuestion =
      /面试官[:：]/.test(line) ||
      /[？?]$/.test(line) ||
      /请你|介绍一下|为什么|怎么|如何|是什么|说说|举例/.test(line);

    if (isQuestion) {
      if (current) questionBlocks.push(current);
      current = {
        question: line.replace(/^面试官[:：]\s*/, ""),
        answer: "",
      };
    } else if (current) {
      current.answer += `${current.answer ? "\n" : ""}${line.replace(/^我[:：]\s*/, "")}`;
    }
  });

  if (current) questionBlocks.push(current);
  return questionBlocks.filter((item) => item.question.length > 4);
}

function scoreAnswer(answer) {
  const length = answer.replace(/\s/g, "").length;
  const hasExample = /例如|比如|项目|场景|当时|负责|用户|团队/.test(answer);
  const hasResult = /提升|降低|完成|上线|结果|指标|数据|%|百分|效率|评分/.test(answer);
  const hasReflection = /复盘|优化|改进|下一步|重新|后来|沉淀/.test(answer);
  const hasStructure = /首先|其次|最后|第一|第二|第三|背景|行动|结果/.test(answer);

  let score = 45;
  if (length > 60) score += 14;
  if (length > 130) score += 9;
  if (hasExample) score += 10;
  if (hasResult) score += 10;
  if (hasReflection) score += 7;
  if (hasStructure) score += 5;
  if (length < 30) score -= 12;

  return Math.max(20, Math.min(96, score));
}

function analyzeAnswer(question, answer) {
  const score = scoreAnswer(answer);
  const strengths = [];
  const risks = [];
  const suggestions = [];

  if (/项目|负责|上线|用户|团队/.test(answer)) strengths.push("有具体经历支撑，听起来不是泛泛而谈。");
  if (/提升|降低|指标|%|效率|评分|完成/.test(answer)) strengths.push("包含结果或指标，便于面试官判断影响力。");
  if (/后来|复盘|优化|改进|下一步|重新/.test(answer)) strengths.push("能体现反思和迭代能力。");

  if (answer.replace(/\s/g, "").length < 60) risks.push("回答偏短，可能还没讲清背景、行动和结果。");
  if (!/例如|比如|当时|场景|项目|负责/.test(answer)) risks.push("缺少具体场景，容易显得像概念回答。");
  if (!/提升|降低|指标|%|效率|评分|结果/.test(answer)) risks.push("结果没有量化，影响力不够直观。");
  if (!/首先|其次|最后|第一|第二|第三|背景|行动|结果/.test(answer)) risks.push("结构信号较弱，可以用三段式让表达更稳。");

  if (/难点|挑战|困难|问题/.test(question)) suggestions.push("按“难点是什么、为什么难、怎么解决、结果如何”整理。");
  if (/优化|重新|改进/.test(question)) suggestions.push("补充取舍和下一版方案，展示你能从经验里升级方法。");
  if (/衡量|指标|成功/.test(question)) suggestions.push("把指标分成行为指标、质量指标和长期结果。");
  if (!suggestions.length) suggestions.push("建议用 STAR：背景、任务、行动、结果，每段控制在一到两句。");

  return {
    score,
    strengths: strengths.length ? strengths : ["表达覆盖了题目核心，可以继续增加细节。"],
    risks: risks.length ? risks : ["主要风险较少，下一步可以压缩表达让重点更锋利。"],
    suggestions,
  };
}

function makeRewrite(question, answer) {
  const compact = answer.replace(/\n+/g, " ").trim();
  return `我的回答可以从三个层次展开。第一，背景是：${compact || "这里补充当时的项目或业务场景"}。第二，我的关键动作是：把问题拆清楚，说明我负责了哪些决策、推进了哪些协作。第三，结果是：补充一个可量化结果或明确影响。针对“${question}”，我会把重点放在具体场景、个人贡献和复盘收获上。`;
}

function buildLocalQuestions(source) {
  const blocks = splitQuestions(source);
  return blocks.map((block, index) => {
    const analysis = analyzeAnswer(block.question, block.answer);
    return {
      id: crypto.randomUUID(),
      index: index + 1,
      question: block.question,
      answer: block.answer,
      polished: makeRewrite(block.question, block.answer),
      ...analysis,
    };
  });
}

function normalizeRemoteQuestions(questions) {
  return questions.map((item, index) => {
    const answer = item.answer || "";
    return {
      id: crypto.randomUUID(),
      index: index + 1,
      question: item.question || `问题 ${index + 1}`,
      answer,
      score: Number(item.score || 60),
      strengths: item.strengths?.length ? item.strengths : ["回答覆盖了题目核心。"],
      risks: item.risks?.length ? item.risks : ["可以继续补充细节和结果。"],
      suggestions: item.suggestions?.length ? item.suggestions : ["建议按背景、行动、结果重新整理。"],
      polished: item.polished || makeRewrite(item.question || `问题 ${index + 1}`, answer),
    };
  });
}

async function analyzeWithDeepSeek(source) {
  const response = await fetch("/api/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ transcript: source }),
  });
  return response.json();
}

async function extractQuestions() {
  const source = els.clean.value.trim() || cleanTranscript(els.raw.value);
  els.clean.value = source;
  if (!source) {
    setStatus("请先导入逐字稿，或上传录音生成原稿。", "bad");
    switchPage("input");
    return;
  }

  els.extractBtn.disabled = true;
  els.extractBtn.textContent = "生成中...";
  setStatus("正在生成题目记录。");

  try {
    const payload = await analyzeWithDeepSeek(source);
    if (payload.ok) {
      state.questions = normalizeRemoteQuestions(payload.questions);
      setStatus("DeepSeek 已生成题目记录。", "good");
    } else {
      state.questions = buildLocalQuestions(source);
      setStatus(payload.message || "已回退到本地基础规则。", payload.needsKey ? "neutral" : "bad");
    }
  } catch (error) {
    state.questions = buildLocalQuestions(source);
    setStatus(`DeepSeek 暂不可用，已回退到本地基础规则：${error.message}`, "bad");
  } finally {
    els.extractBtn.disabled = false;
    els.extractBtn.textContent = "生成题目记录";
  }

  render();
  switchPage("questions");
}

function renderStats() {
  const total = state.questions.length;
  const avg = total
    ? Math.round(state.questions.reduce((sum, item) => sum + item.score, 0) / total)
    : null;
  const weak = state.questions.filter((item) => item.score < 75).length;

  els.questionCount.textContent = String(total);
  els.avgScore.textContent = avg ? String(avg) : "-";
  els.weakCount.textContent = String(weak);
}

function render() {
  renderStats();
  const filtered = state.questions.filter((item) => {
    if (state.filter === "weak") return item.score < 75;
    if (state.filter === "strong") return item.score >= 75;
    return true;
  });

  if (!filtered.length) {
    els.list.innerHTML = `<div class="empty-state"><strong>没有匹配题目</strong><span>换个筛选条件，或先识别问题。</span></div>`;
    return;
  }

  els.list.innerHTML = filtered
    .map(
      (item) => `
      <article class="question-card" data-id="${item.id}">
        <div class="question-main">
          <div class="question-title">
            <span class="badge">Q${item.index}</span>
            <h4>${escapeHtml(item.question)}</h4>
          </div>
          <label class="field-label" for="transcript-${item.id}">该题逐字稿片段</label>
          <textarea id="transcript-${item.id}" class="question-transcript" aria-label="该题逐字稿片段">${escapeHtml(item.answer || "还没有识别到回答内容，可以直接在这里补充。")}</textarea>
          <label class="field-label" for="polished-${item.id}">整理后的回答稿</label>
          <textarea id="polished-${item.id}" class="polished-answer" aria-label="整理后的回答稿">${escapeHtml(item.polished)}</textarea>
          <div class="question-tools">
            <button class="mini-btn" data-action="rescore" type="button">重新评分</button>
            <button class="mini-btn" data-action="tighten" type="button">整理成更清晰版本</button>
          </div>
        </div>
        <aside class="question-aside">
          <div class="score">${item.score}<small>/100</small></div>
          <ul class="analysis-list">
            <li><strong>亮点</strong><span>${escapeHtml(item.strengths[0])}</span></li>
            <li><strong>风险</strong><span>${escapeHtml(item.risks[0])}</span></li>
            <li><strong>建议</strong><span>${escapeHtml(item.suggestions[0])}</span></li>
          </ul>
        </aside>
      </article>
    `,
    )
    .join("");
}

function escapeHtml(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

async function transcribeSelectedFile() {
  const file = els.file.files?.[0];
  if (!file) {
    setStatus("请先选择一段录音。", "bad");
    return;
  }

  els.transcribeBtn.disabled = true;
  els.transcribeBtn.textContent = "转写中...";
  setStatus("正在上传到本地转写服务。");

  const form = new FormData();
  form.append("audio", file);

  try {
    const response = await fetch("/api/transcribe", { method: "POST", body: form });
    const payload = await response.json();
    if (payload.ok) {
      els.raw.value = payload.text;
      els.clean.value = cleanTranscript(payload.text);
      setStatus("转写完成，已生成修正后逐字稿初稿。", "good");
    } else {
      setStatus(payload.message || "暂时无法转写，请粘贴文字继续。", payload.needsKey ? "neutral" : "bad");
    }
  } catch (error) {
    setStatus(`无法连接本地服务：${error.message}`, "bad");
  } finally {
    els.transcribeBtn.disabled = false;
    els.transcribeBtn.textContent = "开始转文字";
  }
}

function exportMarkdown() {
  const lines = ["# 面试复盘", ""];
  state.questions.forEach((item) => {
    const card = document.querySelector(`[data-id="${item.id}"]`);
    const transcript = card?.querySelector(".question-transcript")?.value || item.answer;
    const polished = card?.querySelector(".polished-answer")?.value || item.polished;
    lines.push(`## Q${item.index}. ${item.question}`);
    lines.push("");
    lines.push(`评分：${item.score}/100`);
    lines.push("");
    lines.push("该题逐字稿：");
    lines.push("");
    lines.push(transcript);
    lines.push("");
    lines.push(`风险：${item.risks[0]}`);
    lines.push("");
    lines.push("整理后的回答：");
    lines.push("");
    lines.push(polished);
    lines.push("");
  });

  const blob = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "interview-review.md";
  link.click();
  URL.revokeObjectURL(url);
}

els.file.addEventListener("change", () => {
  const file = els.file.files?.[0];
  if (!file) return;
  const mb = (file.size / 1024 / 1024).toFixed(1);
  els.fileMeta.textContent = `${file.name} · ${mb} MB`;
  setStatus("录音已选择，可以开始转文字。");
});

els.transcribeBtn.addEventListener("click", transcribeSelectedFile);

els.importTranscriptBtn.addEventListener("click", () => {
  const transcript = els.externalTranscript.value.trim();
  if (!transcript) {
    setStatus("请先粘贴外部转写稿。", "bad");
    return;
  }
  els.raw.value = transcript;
  els.clean.value = cleanTranscript(transcript);
  els.externalTranscript.value = "";
  setStatus("已保存为原稿，并生成修正后逐字稿用于题目识别。", "good");
});

els.cleanBtn.addEventListener("click", () => {
  els.clean.value = cleanTranscript(els.raw.value);
});

els.extractBtn.addEventListener("click", extractQuestions);

els.demoBtn.addEventListener("click", () => {
  els.raw.value = demoTranscript;
  els.clean.value = cleanTranscript(demoTranscript);
  setStatus("已载入示例，并生成了可编辑的修正后逐字稿。", "good");
  switchPage("input");
});

els.exportBtn.addEventListener("click", exportMarkdown);

els.tabs.forEach((tab) => {
  tab.addEventListener("click", () => {
    els.tabs.forEach((item) => item.classList.remove("active"));
    tab.classList.add("active");
    state.filter = tab.dataset.filter;
    render();
  });
});

els.pageTabs.forEach((tab) => {
  tab.addEventListener("click", () => switchPage(tab.dataset.page));
});

els.backToInputBtn.addEventListener("click", () => switchPage("input"));

els.list.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  const card = button.closest(".question-card");
  const item = state.questions.find((question) => question.id === card.dataset.id);
  if (!item) return;

  const transcriptTextarea = card.querySelector(".question-transcript");
  const polishedTextarea = card.querySelector(".polished-answer");
  const transcript = transcriptTextarea.value.trim();
  const polished = polishedTextarea.value.trim();

  if (button.dataset.action === "rescore") {
    const analysis = analyzeAnswer(item.question, transcript || polished);
    Object.assign(item, analysis, {
      answer: transcript,
      polished,
    });
  }
  if (button.dataset.action === "tighten") {
    const rewritten = makeRewrite(item.question, transcript || polished);
    polishedTextarea.value = rewritten;
    Object.assign(item, analyzeAnswer(item.question, transcript || rewritten), {
      answer: transcript,
      polished: rewritten,
    });
  }
  render();
});
