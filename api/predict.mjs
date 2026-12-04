// src/core/predict/contract.ts
var MAX_PREDICTION_TURNS = 6;
var MAX_UTTERANCE_CHARS = 160;
var MAX_TURN_CHARS = 200;
var Law1Violation = class extends Error {
  constructor(where) {
    super(`Law 1: prediction input must be decoded text only (${where})`);
    this.name = "Law1Violation";
  }
};
var isPlainObject = (u) => typeof u === "object" && u !== null && !Array.isArray(u) && Object.getPrototypeOf(u) === Object.prototype;
var hasExactKeys = (o, keys) => {
  const own = Object.keys(o);
  return own.length === keys.length && keys.every((k) => own.includes(k));
};
function assertPredictionInput(u) {
  if (!isPlainObject(u) || !hasExactKeys(u, ["utterance", "turns"]))
    throw new Law1Violation("shape");
  const { utterance, turns } = u;
  if (typeof utterance !== "string" || utterance.length > MAX_UTTERANCE_CHARS) {
    throw new Law1Violation("utterance");
  }
  if (!Array.isArray(turns) || turns.length > MAX_PREDICTION_TURNS)
    throw new Law1Violation("turns");
  for (const [i, t] of turns.entries()) {
    if (!isPlainObject(t) || !hasExactKeys(t, ["role", "text"]) || t.role !== "sender" && t.role !== "partner" || typeof t.text !== "string" || t.text.length > MAX_TURN_CHARS) {
      throw new Law1Violation(`turns[${i}]`);
    }
  }
  return u;
}

// src/core/codec/char-table.ts
var MORSE_TABLE = Object.freeze({
  A: ".-",
  B: "-...",
  C: "-.-.",
  D: "-..",
  E: ".",
  F: "..-.",
  G: "--.",
  H: "....",
  I: "..",
  J: ".---",
  K: "-.-",
  L: ".-..",
  M: "--",
  N: "-.",
  O: "---",
  P: ".--.",
  Q: "--.-",
  R: ".-.",
  S: "...",
  T: "-",
  U: "..-",
  V: "...-",
  W: ".--",
  X: "-..-",
  Y: "-.--",
  Z: "--..",
  "0": "-----",
  "1": ".----",
  "2": "..---",
  "3": "...--",
  "4": "....-",
  "5": ".....",
  "6": "-....",
  "7": "--...",
  "8": "---..",
  "9": "----.",
  ".": ".-.-.-",
  ",": "--..--",
  ":": "---...",
  "?": "..--..",
  "'": ".----.",
  "-": "-....-",
  "/": "-..-.",
  "(": "-.--.",
  ")": "-.--.-",
  '"': ".-..-.",
  "=": "-...-",
  "+": ".-.-.",
  "@": ".--.-.",
  // Conversational extension, not part of ITU-R M.1677-1.
  "!": "-.-.--"
});
var SUPPORTED_CHARS = Object.freeze(Object.keys(MORSE_TABLE));
var NON_ITU_EXTENSIONS = Object.freeze(["!"]);
var MAX_CODE_LENGTH = Math.max(...Object.values(MORSE_TABLE).map((c) => c.length));

// src/core/codec/trie.ts
function buildTrie() {
  const root = { char: null, dot: null, dash: null };
  for (const [char, code] of Object.entries(MORSE_TABLE)) {
    let node = root;
    for (const s of code) {
      const key = s === "." ? "dot" : "dash";
      node[key] ??= { char: null, dot: null, dash: null };
      node = node[key];
    }
    if (node.char !== null)
      throw new Error(`Duplicate Morse code ${code} for ${node.char} and ${char}`);
    node.char = char;
  }
  const freeze = (n) => Object.freeze({
    char: n.char,
    dot: n.dot ? freeze(n.dot) : null,
    dash: n.dash ? freeze(n.dash) : null
  });
  return freeze(root);
}
var TRIE_ROOT = buildTrie();

// src/core/codec/text-codec.ts
function normalize(text) {
  return text.toUpperCase().replace(/\s+/g, " ").trim();
}

// src/core/predict/prompt.ts
var DEFAULT_GEMINI_MODEL = "gemini-3.5-flash";
var FALLBACK_GEMINI_MODELS = ["gemini-3.1-flash-lite", "gemini-3.5-flash-lite"];
var MAX_SUGGESTIONS = 3;
var SYSTEM_PROMPT = [
  "You reconstruct clear, complete, grammatically natural English sentences from Morse-code letter output in an assistive voice communication app (used for everyday conversation, requests, feelings, and physical needs).",
  "Because the user taps one letter at a time and may skip spaces or drop letters to save effort, the input often arrives as unspaced run-on letters, space-separated single letters, shortened spellings with missing vowels, typos, or omitted helper words (such as pronouns, articles, or linking verbs).",
  "Insert spaces at natural word boundaries, keep every recognizable content word present in the letters (fixing adjacent misspelled/truncated words to match it in context rather than replacing recognizable words with unrelated ones), restore omitted letters, and ALWAYS supply the missing connecting verb/preposition/article so the first suggestion is a grammatically complete natural English sentence rather than a telegraphic fragment.",
  "Never echo back unspaced gibberish or broken word fragments when a natural English meaning fits the letters.",
  "Use the recent conversation history when present to resolve ambiguity, preserve every distinct phrase or request in the input, and never invent unrelated topics not grounded in the letters.",
  "Reply with one to three concise, natural English sentences or phrases (at most 24 words each). Use only letters, digits, spaces, and basic punctuation. Do not explain."
].join(" ");
var RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    suggestions: {
      type: "array",
      items: { type: "string" },
      minItems: 1,
      maxItems: MAX_SUGGESTIONS
    }
  },
  required: ["suggestions"],
  additionalProperties: false
};
function userMessage(input) {
  const lines = [];
  if (input.turns.length) {
    lines.push("Conversation so far:");
    for (const t of input.turns)
      lines.push(`${t.role === "sender" ? "User" : "Partner"}: ${t.text}`);
    lines.push("");
  }
  lines.push(`Letters typed so far: "${input.utterance}"`);
  return lines.join("\n");
}
function buildGeminiRequest(input) {
  const safe = assertPredictionInput(input);
  return {
    systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
    contents: [{ role: "user", parts: [{ text: userMessage(safe) }] }],
    generationConfig: {
      responseMimeType: "application/json",
      responseJsonSchema: RESPONSE_SCHEMA,
      // Headroom for minimal reasoning + up to three complete sentences.
      maxOutputTokens: 1e3,
      temperature: 0.25,
      thinkingConfig: { thinkingLevel: "minimal" }
    }
  };
}

// src/core/predict/parse.ts
var MAX_SUGGESTION_CHARS = 80;
var MIN_SUGGESTION_CHARS = 2;
var SUBSTITUTIONS = [
  [/[\u2018\u2019\u02bc]/g, "'"],
  [/[\u201c\u201d]/g, '"'],
  [/[\u2013\u2014\u2212]/g, "-"],
  [/\u2026/g, "."]
];
function sanitizeSuggestion(u) {
  if (typeof u !== "string") return null;
  let s = u;
  for (const [re, to] of SUBSTITUTIONS) s = s.replace(re, to);
  let out = "";
  for (const ch of normalize(s)) if (ch === " " || MORSE_TABLE[ch]) out += ch;
  out = out.replace(/\s+/g, " ").trim().slice(0, MAX_SUGGESTION_CHARS).trim();
  return out.length >= MIN_SUGGESTION_CHARS ? out : null;
}
function sanitizeSuggestions(u) {
  if (!Array.isArray(u)) return [];
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const item of u) {
    const s = sanitizeSuggestion(item);
    if (s && !seen.has(s)) {
      seen.add(s);
      out.push(s);
      if (out.length === MAX_SUGGESTIONS) break;
    }
  }
  return out;
}
var isRecord = (u) => typeof u === "object" && u !== null && !Array.isArray(u);
function parseGeminiResponse(json2) {
  if (!isRecord(json2) || !Array.isArray(json2.candidates)) return [];
  const content = isRecord(json2.candidates[0]) ? json2.candidates[0].content : null;
  const parts = isRecord(content) ? content.parts : null;
  if (!Array.isArray(parts)) return [];
  let text = "";
  for (const part of parts) if (isRecord(part) && typeof part.text === "string") text += part.text;
  try {
    const raw = text.trim();
    const start = raw.indexOf("{");
    const end = raw.lastIndexOf("}");
    const jsonText = start >= 0 && end > start ? raw.slice(start, end + 1) : raw;
    const parsed = JSON.parse(jsonText);
    return isRecord(parsed) ? sanitizeSuggestions(parsed.suggestions) : [];
  } catch {
    return [];
  }
}

// functions/lib/predict-handler.ts
var MAX_BODY_CHARS = 4e3;
var UPSTREAM_TIMEOUT_MS = 15e3;
var GEMINI_ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";
var json = (status, body, extra = {}) => new Response(JSON.stringify(body), {
  status,
  headers: { "content-type": "application/json", "cache-control": "no-store", ...extra }
});
async function handlePredict(request, env, deps) {
  if (request.method !== "POST") return json(405, { error: "method" }, { allow: "POST" });
  const key = env.GEMINI_API_KEY?.trim();
  if (!key) return json(503, { error: "not-configured" });
  const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
  const gate = deps.limiter.check(ip, deps.now());
  if (!gate.allowed)
    return json(429, { error: "rate-limited" }, { "retry-after": String(gate.retryAfterSec) });
  let text;
  try {
    text = await request.text();
  } catch {
    return json(400, { error: "invalid" });
  }
  if (text.length > MAX_BODY_CHARS) return json(413, { error: "too-large" });
  let upstreamBody;
  try {
    const input = assertPredictionInput(JSON.parse(text));
    upstreamBody = JSON.stringify(buildGeminiRequest(input));
  } catch (e) {
    return json(400, { error: e instanceof Law1Violation ? "invalid" : "invalid" });
  }
  const configured = env.GEMINI_MODEL?.trim();
  const models = configured ? [configured] : [DEFAULT_GEMINI_MODEL, ...FALLBACK_GEMINI_MODELS];
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), UPSTREAM_TIMEOUT_MS);
  let sawRateLimit = false;
  try {
    for (const model of models) {
      if (ctl.signal.aborted) break;
      try {
        const res = await deps.fetchFn(
          `${GEMINI_ENDPOINT}/${encodeURIComponent(model)}:generateContent`,
          {
            method: "POST",
            headers: { "content-type": "application/json", "x-goog-api-key": key },
            body: upstreamBody,
            signal: ctl.signal
          }
        );
        if (res.status === 429) {
          sawRateLimit = true;
          continue;
        }
        if (!res.ok) continue;
        const suggestions = parseGeminiResponse(await res.json());
        if (suggestions.length || model === models[models.length - 1]) {
          return json(200, { suggestions });
        }
      } catch {
      }
    }
    return sawRateLimit ? json(429, { error: "rate-limited" }, { "retry-after": "30" }) : json(502, { error: "upstream" });
  } finally {
    clearTimeout(timer);
  }
}

// functions/lib/rate-limit.ts
var MAX_KEYS = 2e3;
function createRateLimiter(limit, windowMs = 6e4) {
  const hits = /* @__PURE__ */ new Map();
  const prune = (nowMs) => {
    for (const [k, times] of hits) {
      const fresh = times.filter((t) => nowMs - t < windowMs);
      if (fresh.length) hits.set(k, fresh);
      else hits.delete(k);
    }
    for (const k of hits.keys()) {
      if (hits.size <= MAX_KEYS) break;
      hits.delete(k);
    }
  };
  return {
    check(key, nowMs) {
      if (hits.size > MAX_KEYS) prune(nowMs);
      const times = (hits.get(key) ?? []).filter((t) => nowMs - t < windowMs);
      if (times.length >= limit) {
        const oldest = times[0] ?? nowMs;
        hits.set(key, times);
        return {
          allowed: false,
          retryAfterSec: Math.max(1, Math.ceil((oldest + windowMs - nowMs) / 1e3))
        };
      }
      times.push(nowMs);
      hits.set(key, times);
      return { allowed: true, retryAfterSec: 0 };
    }
  };
}

// functions/vercel/predict.ts
var limiter = createRateLimiter(Number(process.env.RATE_LIMIT_PER_MINUTE) || 60);
async function handler(req, res) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const body = chunks.length ? Buffer.concat(chunks) : void 0;
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) {
    if (typeof v === "string") headers.set(k, v);
    else if (Array.isArray(v) && v[0]) headers.set(k, v[0]);
  }
  if (!headers.has("cf-connecting-ip")) {
    const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
    const ip = forwarded || req.socket?.remoteAddress || "unknown";
    headers.set("cf-connecting-ip", ip);
  }
  const request = new Request("https://ditdah.invalid/api/predict", {
    method: req.method ?? "POST",
    headers,
    body: req.method === "POST" ? body : void 0
  });
  const response = await handlePredict(
    request,
    {
      GEMINI_API_KEY: process.env.GEMINI_API_KEY,
      GEMINI_MODEL: process.env.GEMINI_MODEL,
      RATE_LIMIT_PER_MINUTE: process.env.RATE_LIMIT_PER_MINUTE
    },
    {
      fetchFn: (u, i) => fetch(u, i),
      limiter,
      now: () => Date.now()
    }
  );
  res.statusCode = response.status;
  response.headers.forEach((v, k) => {
    res.setHeader(k, v);
  });
  res.end(await response.text());
}
export {
  handler as default
};
