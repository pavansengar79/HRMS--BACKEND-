// modules/aiSettings/aiProviders.js
//
// Calls Gemini or OpenAI with a prompt (and optionally one file) and returns
// the parsed JSON answer. Used by AI settings (test connection) and by the
// CRM document reader. The API key is passed in per call — never logged.

const { GoogleGenerativeAI } = require("@google/generative-ai");

const DEFAULT_MODELS = {
  gemini: process.env.CRM_AI_GEMINI_MODEL || "gemini-2.5-flash",
  openai: process.env.CRM_AI_OPENAI_MODEL || "gpt-4o-mini",
};

const TIMEOUT_MS = 60000;

class AiProviderError extends Error {
  constructor(message, kind = "provider") {
    super(message);
    this.kind = kind; // "auth" | "quota" | "provider" | "parse" | "timeout"
  }
}

const parseJson = (text) => {
  const cleaned = String(text || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/```$/, "").trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try { return JSON.parse(cleaned.slice(start, end + 1)); } catch { /* fall through */ }
    }
    throw new AiProviderError("AI returned an answer that could not be read", "parse");
  }
};

const classify = (status, message = "") => {
  if (status === 401 || status === 403 || /api key|permission|unauthori[sz]ed/i.test(message)) return "auth";
  if (status === 429 || /quota|rate limit|resource.?exhausted/i.test(message)) return "quota";
  return "provider";
};

const withTimeout = (promise) =>
  Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new AiProviderError("AI took too long to answer", "timeout")), TIMEOUT_MS)),
  ]);

const callGemini = async ({ apiKey, model, prompt, file }) => {
  const genAI = new GoogleGenerativeAI(apiKey);
  const m = genAI.getGenerativeModel({
    model: model || DEFAULT_MODELS.gemini,
    generationConfig: { responseMimeType: "application/json", temperature: 0 },
  });
  const parts = [];
  if (file) parts.push({ inlineData: { mimeType: file.mimetype, data: file.buffer.toString("base64") } });
  parts.push({ text: prompt });
  try {
    const result = await withTimeout(m.generateContent(parts));
    return parseJson(result.response.text());
  } catch (err) {
    if (err instanceof AiProviderError) throw err;
    throw new AiProviderError(err.message || "Gemini request failed", classify(err.status, err.message));
  }
};

const callOpenAI = async ({ apiKey, model, prompt, file }) => {
  const content = [{ type: "text", text: prompt }];
  if (file) {
    const dataUrl = `data:${file.mimetype};base64,${file.buffer.toString("base64")}`;
    if (file.mimetype.startsWith("image/")) {
      content.push({ type: "image_url", image_url: { url: dataUrl } });
    } else {
      content.push({ type: "file", file: { filename: file.originalname || "document.pdf", file_data: dataUrl } });
    }
  }
  let res;
  try {
    res = await withTimeout(fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: model || DEFAULT_MODELS.openai,
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [{ role: "user", content }],
      }),
    }));
  } catch (err) {
    if (err instanceof AiProviderError) throw err;
    throw new AiProviderError("Could not reach OpenAI", "provider");
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = body?.error?.message || `OpenAI error ${res.status}`;
    throw new AiProviderError(msg, classify(res.status, msg));
  }
  return parseJson(body?.choices?.[0]?.message?.content);
};

const CALLERS = { gemini: callGemini, openai: callOpenAI };

// Tests can replace this to avoid real network calls: providers.__setMock(async (args) => ({...}))
let mock = null;

const runJson = async ({ provider, apiKey, model, prompt, file = null }) => {
  if (mock) return mock({ provider, model, prompt, file, apiKey });
  const caller = CALLERS[provider];
  if (!caller) throw new AiProviderError(`Unknown AI provider "${provider}"`, "provider");
  return caller({ apiKey, model, prompt, file });
};

const testConnection = async ({ provider, apiKey, model }) => {
  const answer = await runJson({ provider, apiKey, model, prompt: 'Reply with this JSON only: {"ok": true}' });
  return answer?.ok === true;
};

module.exports = {
  runJson,
  testConnection,
  AiProviderError,
  DEFAULT_MODELS,
  __setMock: (fn) => { mock = fn; },
};