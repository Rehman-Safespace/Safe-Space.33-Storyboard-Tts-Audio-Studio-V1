/**
 * MONAD TTS Studio Web v3.8.0 (2026-12-26 02:46 EET / 00:46 UTC) — Google Apps Script Backend
 * =================================================================================================
 * Official Baseline Verified (Dec 26, 2026):
 *   - Gemini Developer API v1beta Interactions (`POST /v1beta/interactions`, `steps` + `outputs`)
 *   - LLM Default: `gemini-helium` (fallback cascade: `gemini-4-hydrogen`, `gemini-3.8-flash`, ...)
 *   - TTS Flagships: `gemini-3.8-flash-tts`, `gemini-3.8-flash-lite-tts` (`audio/wav` 24kHz)
 *   - Video-Prep Aux Models: `gemini-transcribe-1`, `gemini-embedding-2` (0-RPD GET probe)
 *   - Flow Matrix v2.0 (Nano Banana 3 / 2.1): <=10 imgs/34s, Bottom-Left Slate `S001`, N×M fields
 *   - Dual-Mode Web App: Google Apps Script / Google Sites iframe (ALLOWALL) + GitHub Pages (CORS-free POST)
 *   - Zero-Secret Hygiene: API keys stored ONLY in `PropertiesService.getScriptProperties()`
 */

const STUDIO_VERSION = "v3.8.0";
const STUDIO_BUILD_TS = "2026-12-26 02:46 EET";
const SCHEMA_VERSION = "2.0";
const DEFAULT_HUB_FOLDER = "MONAD_TTS_Shared_Hub";
const EPISODES_SUBDIR = "Episodes";
const SESSIONS_SUBDIR = "saved_sessions";
const DEFAULT_RIGHTS_TAG = "Safe Space Audio Creation original";
const INTERACTIONS_URL = "https://generativelanguage.googleapis.com/v1beta/interactions";
const MODELS_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models/";

const PROP_PRIMARY_KEY = "MONAD_GEMINI_PRIMARY_KEY";
const PROP_BACKUP_KEYS = "MONAD_GEMINI_BACKUP_KEYS";
const PROP_HUB_NAME = "MONAD_DRIVE_HUB_FOLDER";
const PROP_SKILLS_NAME = "MONAD_SKILLS_FOLDER";

const FREE_LLM_CASCADE = [
  { model: "gemini-helium", level: "minimal" },
  { model: "gemini-4-hydrogen", level: "low" },
  { model: "gemini-3.8-flash", level: "low" },
  { model: "gemini-3.6-flash", level: "minimal" },
  { model: "gemini-3.5-flash-lite", level: "minimal" },
];
const PAID_LLM_EXTRA = [{ model: "gemini-4-neon", level: "low" }];
const TTS_CASCADE = ["gemini-3.8-flash-tts", "gemini-3.8-flash-lite-tts"];
const VIDEO_AUX_MODELS = ["gemini-transcribe-1", "gemini-embedding-2"];

const ALLOWED_VOCAL_TAGS = [
  "<short pause>", "<long pause>", "<breath>", "<heavy breath>", "<exhales>", "<sigh>", "<sighs>",
  "<gasp>", "<pant>", "<phew>", "<yawn>", "<laugh>", "<laughter>", "<chuckle>", "<chuckles>",
  "<giggle>", "<snicker>", "<cackle>", "<cheer>", "<throat-clearing>", "<cough>", "<sneeze>",
  "<snort>", "<tsk>", "<pff>", "<cry>", "<sob>", "<whimper>", "<groan>", "<grunt>", "<moan>",
  "<scream>", "<shout>", "<shriek>", "<growl>", "<hiss>"
];

const FLOW_THEME_DIRECTIVES = {
  sacred_safe_space: "Sacred emotional safe space and energy healing spiritual sanctuary, soft luminous golden-amber and serene twilight-indigo light, gentle breathing bioluminescent dust motes, subtle sacred geometric harmony, tranquil enveloping warmth, peaceful meditative horizon, ethereal clarity.",
  comic_book: "High-craft modern graphic novel illustration, crisp hand-inked linework, dramatic chiaroscuro ink shadows, subtle halftone texture, bold cinematic panel composition, rich saturated colors, completely free of speech bubbles or comic narration boxes.",
  cartoon: "Warm expressive hand-crafted 2D/3D animated film frame (Studio Ghibli and Pixar inspired), soft painterly textures, expressive character silhouettes, harmonious warm palette, cinematic depth of field, clean visual storytelling.",
  storyboard: "Professional cinema director storyboard concept frame, tonal charcoal and soft gouache wash, clear camera angle and lens framing, strong light-and-shadow blocking, atmospheric film composition.",
  dramatic_narrator: "Ultra-cinematic 35mm film still, dramatic Rembrandt chiaroscuro lighting, volumetric dust rays, deep atmospheric shadows, rich amber-and-teal movie color grading, profound emotional stillness, anamorphic bokeh."
};

const INLINE_SCRIPT_SCHEMA = {
  type: "object",
  properties: {
    turns: {
      type: "array",
      items: {
        type: "object",
        properties: {
          speaker: { type: "string" },
          style: { type: "string" },
          text: { type: "string" }
        },
        required: ["speaker", "style", "text"]
      }
    }
  },
  required: ["turns"]
};

const FLOW_WAVE_SCHEMA = {
  type: "object",
  properties: {
    visual_bible: { type: "string" },
    scenes: {
      type: "array",
      items: {
        type: "object",
        properties: {
          index: { type: "integer" },
          visual_prompt_clean: { type: "string" },
          visual_slug_keywords: { type: "array", items: { type: "string" } },
          camera_motion: { type: "string" },
          mood_palette: { type: "string" },
          negative_prompt: { type: "string" }
        },
        required: ["index", "visual_prompt_clean", "visual_slug_keywords"]
      }
    }
  },
  required: ["scenes"]
};

// =================================================================================================
// 1. Dual-Mode Web App Entrypoints (Google Sites iframe ALLOWALL + CORS-Free GitHub Pages POST)
// =================================================================================================
function doGet(e) {
  const params = (e && e.parameter) ? e.parameter : {};
  if (params.api === "health") {
    return jsonResponse_({
      ok: true,
      version: STUDIO_VERSION,
      build: STUDIO_BUILD_TS,
      schema_version: SCHEMA_VERSION,
      keys: getKeyPoolSummary_()
    });
  }
  const tpl = HtmlService.createTemplateFromFile("Index");
  tpl.STUDIO_VERSION = STUDIO_VERSION;
  tpl.STUDIO_BUILD_TS = STUDIO_BUILD_TS;
  return tpl
    .evaluate()
    .setTitle("MONAD TTS Studio " + STUDIO_VERSION)
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .addMetaTag("viewport", "width=device-width, initial-scale=1");
}

function doPost(e) {
  try {
    const raw = (e && e.postData && e.postData.contents) ? String(e.postData.contents) : "{}";
    const req = JSON.parse(raw);
    const out = dispatchApiAction_(req.action || "", req.payload || {});
    return jsonResponse_(out);
  } catch (err) {
    return jsonResponse_({ ok: false, error: formatErr_(err) });
  }
}

/** Direct bridge invoked by google.script.run inside Apps Script / Google Sites */
function apiCall(action, payload) {
  try {
    return dispatchApiAction_(String(action || ""), payload || {});
  } catch (err) {
    return { ok: false, error: formatErr_(err) };
  }
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function formatErr_(err) {
  const msg = (err && err.message) ? String(err.message) : String(err || "Unknown error");
  return msg.replace(/(AIza[A-Za-z0-9_-]{10,}|AQ\.[A-Za-z0-9_-]{10,})/g, "***");
}

function dispatchApiAction_(action, p) {
  switch (action) {
    case "bootstrap":          return handleBootstrap_(p);
    case "saveKeys":           return handleSaveKeys_(p);
    case "clearKeys":          return handleClearKeys_();
    case "saveConfig":         return handleSaveConfig_(p);
    case "validateModels":     return handleValidateModels_(p);
    case "syncSkills":         return handleSyncSkills_(p);
    case "listDriveHub":       return handleListDriveHub_(p);
    case "createEpisode":      return handleCreateEpisode_(p);
    case "loadDriveJson":      return handleLoadDriveJson_(p);
    case "saveSessionJson":    return handleSaveSessionJson_(p);
    case "runLlmScript":       return handleRunLlmScript_(p);
    case "runFlowWave":        return handleRunFlowWave_(p);
    case "saveFlowPack":       return handleSaveFlowPack_(p);
    case "synthesizeTtsChunk": return handleSynthesizeTtsChunk_(p);
    case "saveEpisodeFile":    return handleSaveEpisodeFile_(p);
    default:
      return { ok: false, error: "Unknown action: " + action };
  }
}

// =================================================================================================
// 2. Secure API Key Vault (PropertiesService — NEVER Exposed as Plaintext to Client)
// =================================================================================================
function parseKeysList_(raw) {
  if (!raw) return [];
  const toks = String(raw).trim().split(/[\r\n,;|\s]+/);
  const out = [];
  toks.forEach(t => {
    const clean = t.trim().replace(/^["']|["']$/g, "");
    if (clean && out.indexOf(clean) === -1) out.push(clean);
  });
  return out;
}

function maskKey_(key, idx) {
  const k = String(key || "").trim();
  const m = k.length < 16 ? "***" : (k.slice(0, 4) + "..." + k.slice(-4));
  return "Key #" + (idx + 1) + " (" + m + ")";
}

function getAllStoredKeys_() {
  const sp = PropertiesService.getScriptProperties();
  const primary = sp.getProperty(PROP_PRIMARY_KEY) || sp.getProperty("GEMINI_API_KEY") || "";
  const backups = sp.getProperty(PROP_BACKUP_KEYS) || sp.getProperty("GEMINI_BACKUP_KEYS") || "";
  return parseKeysList_(primary + "\n" + backups);
}

function getKeyPoolSummary_() {
  const keys = getAllStoredKeys_();
  return {
    count: keys.length,
    masked: keys.map((k, i) => maskKey_(k, i))
  };
}

function handleSaveKeys_(p) {
  const sp = PropertiesService.getScriptProperties();
  if (typeof p.primaryKey === "string" && p.primaryKey.trim()) {
    sp.setProperty(PROP_PRIMARY_KEY, p.primaryKey.trim());
  }
  if (typeof p.backupKeys === "string") {
    sp.setProperty(PROP_BACKUP_KEYS, p.backupKeys.trim());
  }
  return { ok: true, keys: getKeyPoolSummary_() };
}

function handleClearKeys_() {
  const sp = PropertiesService.getScriptProperties();
  sp.deleteProperty(PROP_PRIMARY_KEY);
  sp.deleteProperty(PROP_BACKUP_KEYS);
  return { ok: true, keys: getKeyPoolSummary_() };
}

// =================================================================================================
// 3. Google Drive Hub Manager (100% Schema v2.0 Compatible with Colab v3.8.0!)
// =================================================================================================
function sanitizeName_(name, fallback) {
  const clean = String(name || "").trim().replace(/[\x00-\x1f\x7f\s\/\\:*?"<>|]+/g, "_").replace(/^[_.]+|[_.]+$/g, "");
  return clean ? clean.slice(0, 140) : (fallback || "Episode");
}

function getOrCreateSubfolder_(parent, name) {
  const it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}

function resolveHubFolder_(hubNameHint) {
  const sp = PropertiesService.getScriptProperties();
  const hubPath = String(hubNameHint || sp.getProperty(PROP_HUB_NAME) || DEFAULT_HUB_FOLDER).trim() || DEFAULT_HUB_FOLDER;
  const segments = hubPath.replace(/\\/g, "/").split("/").filter(s => s && s !== "." && s !== "..");
  let cur = DriveApp.getRootFolder();
  segments.forEach(seg => { cur = getOrCreateSubfolder_(cur, seg); });
  return cur;
}

function getActiveEpisodeFolder_(hubFolder, epName) {
  const epRoot = getOrCreateSubfolder_(hubFolder, EPISODES_SUBDIR);
  const safeEp = sanitizeName_(epName, "Episode_" + Utilities.formatDate(new Date(), "Africa/Cairo", "yyyyMMdd_HHmm"));
  return getOrCreateSubfolder_(epRoot, safeEp);
}

function uniqueDriveFileName_(folder, desiredName) {
  if (!folder.getFilesByName(desiredName).hasNext()) return desiredName;
  const dot = desiredName.lastIndexOf(".");
  const base = dot > 0 ? desiredName.slice(0, dot) : desiredName;
  const ext = dot > 0 ? desiredName.slice(dot) : "";
  for (let v = 2; v < 500; v++) {
    const cand = base + "_v" + v + ext;
    if (!folder.getFilesByName(cand).hasNext()) return cand;
  }
  return base + "_" + Date.now() + ext;
}

function writeTextFileDrive_(folder, filename, content, mimeType, overwrite) {
  const mime = mimeType || "application/json";
  if (overwrite) {
    const it = folder.getFilesByName(filename);
    if (it.hasNext()) {
      const existing = it.next();
      existing.setContent(content);
      return { id: existing.getId(), name: existing.getName(), url: existing.getUrl() };
    }
  }
  const finalName = overwrite ? filename : uniqueDriveFileName_(folder, filename);
  const blob = Utilities.newBlob(content, mime, finalName);
  const created = folder.createFile(blob);
  return { id: created.getId(), name: created.getName(), url: created.getUrl() };
}

function readConfigFromHub_(hubFolder) {
  const it = hubFolder.getFilesByName("studio_config.json");
  if (!it.hasNext()) return {};
  try {
    const obj = JSON.parse(it.next().getBlob().getDataAsString("UTF-8"));
    if (obj && typeof obj === "object") {
      delete obj.api_key;
      delete obj.backup_api_keys;
      delete obj.primary_api_key;
      return obj;
    }
  } catch (e) {}
  return {};
}

function handleBootstrap_(p) {
  const sp = PropertiesService.getScriptProperties();
  const hubName = String(p.hubFolder || sp.getProperty(PROP_HUB_NAME) || DEFAULT_HUB_FOLDER);
  const skillsFolder = String(p.skillsFolder || sp.getProperty(PROP_SKILLS_NAME) || "Gemini Skills");
  let hubInfo = { episodes: [], jsons: [], config: {}, hubUrl: "" };
  try {
    const hub = resolveHubFolder_(hubName);
    hubInfo = scanHubContents_(hub);
    hubInfo.config = readConfigFromHub_(hub);
    hubInfo.hubUrl = hub.getUrl();
  } catch (e) {
    hubInfo.driveWarn = formatErr_(e);
  }
  return {
    ok: true,
    version: STUDIO_VERSION,
    build: STUDIO_BUILD_TS,
    schema_version: SCHEMA_VERSION,
    hubFolder: hubName,
    skillsFolder: skillsFolder,
    keys: getKeyPoolSummary_(),
    hub: hubInfo
  };
}

function scanHubContents_(hub) {
  const episodes = [];
  const jsons = [];
  const epRoot = getOrCreateSubfolder_(hub, EPISODES_SUBDIR);
  const epIt = epRoot.getFolders();
  while (epIt.hasNext() && episodes.length < 100) {
    const f = epIt.next();
    episodes.push({ name: f.getName(), id: f.getId(), updated: f.getLastUpdated().toISOString() });
  }
  episodes.sort((a, b) => (b.updated > a.updated ? 1 : -1));

  const sessDir = getOrCreateSubfolder_(hub, SESSIONS_SUBDIR);
  const sIt = sessDir.getFiles();
  while (sIt.hasNext() && jsons.length < 80) {
    const fl = sIt.next();
    if (fl.getName().toLowerCase().endsWith(".json")) {
      jsons.push({ label: "[Session] " + fl.getName(), id: fl.getId(), name: fl.getName() });
    }
  }
  if (episodes.length > 0) {
    const topEp = DriveApp.getFolderById(episodes[0].id);
    const fIt = topEp.getFiles();
    while (fIt.hasNext() && jsons.length < 150) {
      const fl = fIt.next();
      const nm = fl.getName();
      if (nm.toLowerCase().endsWith(".json") && nm !== "studio_config.json") {
        jsons.push({ label: "[" + episodes[0].name + "] " + nm, id: fl.getId(), name: nm });
      }
    }
  }
  return { episodes: episodes, jsons: jsons };
}

function handleListDriveHub_(p) {
  const hub = resolveHubFolder_(p.hubFolder);
  const scan = scanHubContents_(hub);
  if (p.episodeFolder) {
    const epDir = getActiveEpisodeFolder_(hub, p.episodeFolder);
    const fIt = epDir.getFiles();
    while (fIt.hasNext()) {
      const fl = fIt.next();
      const nm = fl.getName();
      if (nm.toLowerCase().endsWith(".json") && !scan.jsons.some(x => x.id === fl.getId())) {
        scan.jsons.unshift({ label: "[" + epDir.getName() + "] " + nm, id: fl.getId(), name: nm });
      }
    }
  }
  return { ok: true, hubUrl: hub.getUrl(), episodes: scan.episodes, jsons: scan.jsons };
}

function handleCreateEpisode_(p) {
  const hub = resolveHubFolder_(p.hubFolder);
  const ep = getActiveEpisodeFolder_(hub, p.episodeName);
  return { ok: true, episode: { name: ep.getName(), id: ep.getId(), url: ep.getUrl() } };
}

function handleSaveConfig_(p) {
  const sp = PropertiesService.getScriptProperties();
  if (p.hubFolder) sp.setProperty(PROP_HUB_NAME, String(p.hubFolder).trim());
  if (p.skillsFolder) sp.setProperty(PROP_SKILLS_NAME, String(p.skillsFolder).trim());
  const hub = resolveHubFolder_(p.hubFolder);
  const cleanCfg = Object.assign({}, p.config || {}, {
    schema_version: SCHEMA_VERSION,
    api_key: "",
    backup_api_keys: ""
  });
  delete cleanCfg.primary_api_key;
  const saved = writeTextFileDrive_(hub, "studio_config.json", JSON.stringify(cleanCfg, null, 2), "application/json", true);
  return { ok: true, saved: saved };
}

function handleLoadDriveJson_(p) {
  if (!p.fileId) return { ok: false, error: "Missing fileId." };
  const fl = DriveApp.getFileById(String(p.fileId));
  const raw = fl.getBlob().getDataAsString("UTF-8").replace(/^\uFEFF/, "");
  const parsed = JSON.parse(raw);
  if (parsed && !Array.isArray(parsed) && Array.isArray(parsed.prompts) && !parsed.turns && !parsed.structured_script) {
    return { ok: false, error: "'" + fl.getName() + "' is a Flow_Prompts manifest, NOT a TTS script JSON." };
  }
  return { ok: true, name: fl.getName(), data: parsed, raw: raw };
}

function handleSaveSessionJson_(p) {
  const hub = resolveHubFolder_(p.hubFolder);
  const sessDir = getOrCreateSubfolder_(hub, SESSIONS_SUBDIR);
  const stem = sanitizeName_(p.sessionName || "Episode", "Episode");
  const body = JSON.stringify(Object.assign({ schema_version: SCHEMA_VERSION, saved_at: new Date().toISOString() }, p.session || {}), null, 2);
  const saved = writeTextFileDrive_(sessDir, stem + ".json", body, "application/json", false);
  return { ok: true, saved: saved };
}

function handleSaveEpisodeFile_(p) {
  const hub = resolveHubFolder_(p.hubFolder);
  const epDir = getActiveEpisodeFolder_(hub, p.episodeFolder || "Episode_01");
  const fname = uniqueDriveFileName_(epDir, sanitizeName_(p.baseName || "output", "output") + (p.ext || ".txt"));
  let blob;
  if (p.base64Data) {
    const bytes = Utilities.base64Decode(String(p.base64Data));
    blob = Utilities.newBlob(bytes, p.mimeType || "application/octet-stream", fname);
  } else {
    blob = Utilities.newBlob(String(p.textContent || ""), p.mimeType || "text/plain;charset=utf-8", fname);
  }
  const created = epDir.createFile(blob);
  return { ok: true, file: { id: created.getId(), name: created.getName(), url: created.getUrl() } };
}

// =================================================================================================
// 4. 3-Doc Gemini Skills Drive Bridge (Read-Only, Semver Newest)
// =================================================================================================
function parseSemverScore_(name) {
  const m = String(name || "").match(/v(\d+)(?:[._-](\d+))?(?:[._-](\d+))?/i);
  if (!m) return 0;
  return (parseInt(m[1] || "0", 10) * 10000) + (parseInt(m[2] || "0", 10) * 100) + parseInt(m[3] || "0", 10);
}

function loadThreeSkillDocs_() {
  const it = DriveApp.searchFiles("title contains 'monad-tts-studio' and trashed = false");
  const buckets = { skill_md: [], schemas_and_tags: [], voices_and_qa: [] };
  while (it.hasNext()) {
    const fl = it.next();
    const nm = fl.getName();
    const low = nm.toLowerCase();
    if (low.indexOf("legacy") !== -1 || low.indexOf("copy") !== -1) continue;
    let role = null;
    if (low.indexOf("schemas_and_tags") !== -1 || low.indexOf("schema") !== -1) role = "schemas_and_tags";
    else if (low.indexOf("voices_and_qa") !== -1 || low.indexOf("voices") !== -1) role = "voices_and_qa";
    else if (low.indexOf("skill") !== -1) role = "skill_md";
    if (role) buckets[role].push({ file: fl, name: nm, score: parseSemverScore_(nm), updated: fl.getLastUpdated().getTime() });
  }
  const docs = {};
  let totalChars = 0;
  Object.keys(buckets).forEach(role => {
    const arr = buckets[role];
    if (!arr.length) return;
    arr.sort((a, b) => (b.score - a.score) || (b.updated - a.updated));
    const pick = arr[0];
    let text = "";
    try {
      if (pick.file.getMimeType() === MimeType.GOOGLE_DOCS) {
        text = DocumentApp.openById(pick.file.getId()).getBody().getText();
      } else {
        text = pick.file.getBlob().getDataAsString("UTF-8");
      }
    } catch (e) {}
    text = String(text || "").trim();
    if (text) {
      docs[role] = { title: pick.name, chars: text.length, text: text };
      totalChars += text.length;
    }
  });
  return { docCount: Object.keys(docs).length, totalChars: totalChars, docs: docs };
}

function handleSyncSkills_() {
  const res = loadThreeSkillDocs_();
  const meta = {};
  Object.keys(res.docs).forEach(k => { meta[k] = { title: res.docs[k].title, chars: res.docs[k].chars }; });
  return { ok: true, docCount: res.docCount, totalChars: res.totalChars, docs: meta };
}

function buildSkillPolicyPack_(maxChars) {
  const res = loadThreeSkillDocs_();
  if (!res.docCount) return "";
  const cap = maxChars || 10000;
  const parts = ["=== LIVE GEMINI SKILLS DRIVE REFERENCE (Read-Only) ==="];
  [["skill_md", 0.36], ["schemas_and_tags", 0.40], ["voices_and_qa", 0.24]].forEach(([role, frac]) => {
    if (res.docs[role]) {
      const b = Math.floor(cap * frac);
      parts.push("--- [" + res.docs[role].title + "] ---\n" + res.docs[role].text.slice(0, b));
    }
  });
  return parts.join("\n\n");
}

// =================================================================================================
// 5. Gemini v1beta Interactions REST Engine (Multi-Key Rotation + Steps/Outputs Support)
// =================================================================================================
function extractInteractionText_(obj) {
  if (!obj || typeof obj !== "object") return "";
  const status = String(obj.status || "").toLowerCase();
  if (status === "incomplete") throw new Error("Interaction incomplete (lower Thinking level).");
  if (status === "failed" || status === "cancelled") throw new Error("Interaction status: " + status);
  const parts = [];
  if (Array.isArray(obj.steps)) {
    obj.steps.forEach(stp => {
      if (!stp || (stp.type && stp.type !== "model_output")) return;
      (stp.content || []).forEach(cb => {
        if (cb && !cb.thought && cb.type === "text" && typeof cb.text === "string") parts.push(cb.text);
      });
    });
  }
  if (!parts.length && Array.isArray(obj.outputs)) {
    obj.outputs.forEach(o => {
      if (o && !o.thought && o.type === "text" && typeof o.text === "string") parts.push(o.text);
    });
  }
  return parts.join("").trim();
}

function extractInteractionAudioB64_(obj) {
  const chunks = [];
  let mime = "audio/wav";
  const inspectList = list => {
    (list || []).forEach(item => {
      if (!item || typeof item !== "object") return;
      if ((item.type === "audio" || String(item.mime_type || "").toLowerCase().startsWith("audio/")) && item.data) {
        if (item.mime_type) mime = item.mime_type;
        let b64 = String(item.data).trim();
        if (b64.toLowerCase().startsWith("data:audio") && b64.indexOf(",") !== -1) b64 = b64.split(",")[1];
        chunks.push(b64);
      }
    });
  };
  if (Array.isArray(obj.steps)) obj.steps.forEach(s => inspectList(s && s.content));
  if (!chunks.length && Array.isArray(obj.outputs)) inspectList(obj.outputs);
  if (!chunks.length && obj.output_audio && obj.output_audio.data) chunks.push(String(obj.output_audio.data));
  return { chunks: chunks, mime: mime };
}

function callGeminiInteractionsWithPool_(body, rotationMode, startOffset) {
  const keys = getAllStoredKeys_();
  if (!keys.length) throw new Error("No Gemini API keys stored in Script Properties. Add a key in Tab 1 (Setup).");
  const n = keys.length;
  const start = (rotationMode === "round_robin" && typeof startOffset === "number") ? (startOffset % n) : 0;
  let lastErr = "";

  for (let i = 0; i < n; i++) {
    const idx = (start + i) % n;
    const apiKey = keys[idx];
    const klbl = maskKey_(apiKey, idx);
    const resp = UrlFetchApp.fetch(INTERACTIONS_URL, {
      method: "post",
      contentType: "application/json",
      headers: { "x-goog-api-key": apiKey },
      payload: JSON.stringify(body),
      muteHttpExceptions: true
    });
    const code = resp.getResponseCode();
    const txt = resp.getContentText() || "";
    if (code === 200) {
      return { data: JSON.parse(txt), keyLabel: klbl };
    }
    lastErr = "HTTP " + code + " (" + klbl + "): " + txt.slice(0, 220);
    if (code === 400) throw new Error(lastErr);
    if (code === 429 || code === 503 || code === 500 || code === 401 || code === 403) continue;
    throw new Error(lastErr);
  }
  throw new Error("All " + n + " key(s) failed for " + body.model + ". Last: " + lastErr);
}

function handleValidateModels_(p) {
  const keys = getAllStoredKeys_();
  if (!keys.length) return { ok: false, error: "Add at least 1 Gemini API key first." };
  const llms = FREE_LLM_CASCADE.map(x => x.model).concat(p.includePaid ? PAID_LLM_EXTRA.map(x => x.model) : []);
  const checkList = llms.concat(TTS_CASCADE, VIDEO_AUX_MODELS);
  const report = { llm: {}, tts: {}, aux: {}, keysTotal: keys.length };
  const probeKey = keys[0];

  checkList.forEach(mid => {
    const r = UrlFetchApp.fetch(MODELS_BASE_URL + encodeURIComponent(mid), {
      method: "get",
      headers: { "x-goog-api-key": probeKey },
      muteHttpExceptions: true
    });
    const ok = (r.getResponseCode() === 200);
    const bucket = TTS_CASCADE.indexOf(mid) !== -1 ? "tts" : (VIDEO_AUX_MODELS.indexOf(mid) !== -1 ? "aux" : "llm");
    report[bucket][mid] = ok ? "REACHABLE" : ("HTTP " + r.getResponseCode());
  });
  return { ok: true, report: report };
}

// =================================================================================================
// 6. 4-Mode LLM Script Studio + Google Flow Matrix v2.0 Wave Runner + BiDi SRT + TTS Chunk
// =================================================================================================
function handleRunLlmScript_(p) {
  const isDual = (p.dialogueType !== "single");
  const s1 = String(p.s1Name || "الشيخ جيمناي").trim();
  const s2 = String(p.s2Name || "الشيخة جومانة المانجاية").trim();
  const op = String(p.opMode || "raw_to_json");
  const sysLines = [
    "You are an expert Gemini 3.8 TTS vocal director & JSON engineer (" + (p.lang || "Egyptian Arabic") + ").",
    "Operation: " + op + " | Mode: " + (p.skillMode || "raw_verbatim") + " | Mood: " + (p.mood || "calm"),
    "Cast: Speaker 1=" + JSON.stringify(s1) + " (" + (p.s1Voice || "Charon") + ")" + (isDual ? ", Speaker 2=" + JSON.stringify(s2) + " (" + (p.s2Voice || "Sulafat") + ")" : " (SINGLE SPEAKER ONLY, zero |pipes|)"),
    '1. Return strictly valid JSON {"turns":[{"speaker":"...","style":"","text":"..."}]}.',
    "2. Keep 'style' short English (3-10 words or empty). Allowed point-in-time tags ONLY: " + ALLOWED_VOCAL_TAGS.join(", "),
    "3. Exclude Markdown, [...], non-vocal SFX (<music>, <applause>), and speaker prefixes inside text."
  ];
  if (p.instruction) sysLines.push("4. User Instruction: " + String(p.instruction).slice(0, 1000));
  if (p.includeDriveSkills) {
    const pack = buildSkillPolicyPack_(9000);
    if (pack) sysLines.push("\n" + pack);
  }

  const cands = [{ model: p.scriptModel || "gemini-helium", level: p.thinkingLevel || "minimal" }];
  if (p.autoShift !== false) {
    FREE_LLM_CASCADE.forEach(c => { if (!cands.some(x => x.model === c.model)) cands.push(c); });
  }
  let lastErr = "";
  for (let i = 0; i < Math.min(3, cands.length); i++) {
    try {
      const body = {
        model: cands[i].model,
        system_instruction: sysLines.join("\n"),
        input: [{ type: "user_input", content: [{ type: "text", text: String(p.userPrompt || "") }] }],
        generation_config: { thinking_level: cands[i].level, thinking_summaries: "none", max_output_tokens: 65536 },
        response_format: { type: "text", mime_type: "application/json", schema: INLINE_SCRIPT_SCHEMA }
      };
      const res = callGeminiInteractionsWithPool_(body, p.rotationMode || "failover", i);
      const rawTxt = extractInteractionText_(res.data);
      const parsed = JSON.parse(rawTxt);
      return { ok: true, turns: parsed.turns || [], modelUsed: cands[i].model, keyLabel: res.keyLabel };
    } catch (e) {
      lastErr = formatErr_(e);
    }
  }
  return { ok: false, error: "LLM Script Studio failed: " + lastErr };
}

function composeNanoBananaSlatePrompt_(cleanPrompt, slateCode, startSec, slateMode, safeBottomPct, baseNegative) {
  const cleanP = String(cleanPrompt || "").replace(/\s+/g, " ").trim();
  const safePct = Math.max(5, Math.min(15, parseInt(safeBottomPct || 8, 10) || 8));
  const neg = String(baseNegative || "speech bubbles, captions, subtitles, watermarks, logos, distorted anatomy").trim();
  if (slateMode === "off") {
    return {
      visual_prompt: cleanP + " Zero written text, zero subtitles, and zero watermarks anywhere in the image.",
      slate_text: "",
      negative_prompt: neg.toLowerCase().indexOf("text") !== -1 ? neg : ("text, letters, " + neg)
    };
  }
  const s = Math.max(0, Math.round(Number(startSec || 0)));
  const mm = String(Math.floor(s / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  const slateTxt = (slateMode === "code_time") ? (slateCode + " " + mm + ":" + ss) : slateCode;
  const filteredNeg = neg.split(",").map(x => x.trim()).filter(x => x && ["text", "any text", "letters", "numbers", "writing", "typography"].indexOf(x.toLowerCase()) === -1);
  const safeNeg = filteredNeg.length ? filteredNeg.join(", ") : "speech bubbles, dialogue boxes, captions, watermarks, logos";
  const clause =
    " Composition rule: keep all main subjects, faces, hands, and focal action strictly above the bottom " + safePct + "% safe margin. " +
    'In the extreme bottom-left corner (height no larger than 4% of the frame), place a tiny solid matte-black rectangular micro-badge displaying crisp bold white monospace text reading exactly "' + slateTxt + '". ' +
    "Render no other text, letters, speech bubbles, subtitles, or watermarks anywhere else in the image.";
  return { visual_prompt: cleanP + clause, slate_text: slateTxt, negative_prompt: safeNeg };
}

function handleRunFlowWave_(p) {
  const slots = Array.isArray(p.slots) ? p.slots : [];
  if (!slots.length) return { ok: false, error: "Wave has 0 slots." };
  const themeKey = p.themeKey || "sacred_safe_space";
  const directive = FLOW_THEME_DIRECTIVES[themeKey] || FLOW_THEME_DIRECTIVES.sacred_safe_space;
  const safePct = parseInt(p.safeBottomPct || 8, 10) || 8;
  const sysLines = [
    "You are an elite Visual Director creating sequential image prompts for Google Flow (Nano Banana 3 / Nano Banana 2.1).",
    "Mandatory Art Direction: " + directive,
    "Aspect Ratio: " + (p.aspectRatio || "16:9") + " | Wave " + (p.waveIdx || 1) + "/" + (p.totalWaves || 1),
    "1. Return strictly valid JSON matching schema with 'visual_bible' and 'scenes' for EVERY requested index.",
    "2. Write 'visual_prompt_clean' as 2-3 vivid English sentences framing all faces/subjects above the bottom " + safePct + "% margin.",
    "3. Do NOT mention any corner badge, code, or text inside 'visual_prompt_clean' (injected deterministically afterward).",
    "4. Provide 'visual_slug_keywords' (3-6 distinct English nouns/actions) for N×M filename & embedding alignment.",
    "5. Never include blanket 'text' in negative_prompt."
  ];
  if (p.lockedVisualBible) sysLines.push("6. LOCKED VISUAL BIBLE:\n" + String(p.lockedVisualBible).slice(0, 1200));
  if (p.prevSummary) sysLines.push("7. PREVIOUS SCENES:\n" + String(p.prevSummary).slice(0, 700));
  if (p.extraNote) sysLines.push("8. User Note: " + String(p.extraNote).slice(0, 600));

  const userPayload = slots.map(s => ({
    index: s.index, slate_code: s.slate_code,
    timestamp: s.start_srt + " --> " + s.end_srt, duration_sec: s.duration_sec,
    spoken_excerpt: s.spoken_excerpt
  }));
  const body = {
    model: p.scriptModel || "gemini-helium",
    system_instruction: sysLines.join("\n"),
    input: [{ type: "user_input", content: [{ type: "text", text: "Episode: " + (p.episodeName || "Episode") + "\nGenerate EXACTLY " + slots.length + " sequential scenes:\n" + JSON.stringify(userPayload, null, 2) }] }],
    generation_config: { thinking_level: p.thinkingLevel || "minimal", thinking_summaries: "none", max_output_tokens: 65536 },
    response_format: { type: "text", mime_type: "application/json", schema: FLOW_WAVE_SCHEMA }
  };
  const res = callGeminiInteractionsWithPool_(body, "round_robin", (p.waveIdx || 1) - 1);
  const parsed = JSON.parse(extractInteractionText_(res.data));
  const aiScenes = Array.isArray(parsed.scenes) ? parsed.scenes : [];
  const byIdx = {};
  aiScenes.forEach(sc => { if (sc && sc.index) byIdx[Number(sc.index)] = sc; });

  const merged = slots.map((slot, pos) => {
    const ai = byIdx[slot.index] || aiScenes[pos] || {};
    const cleanVp = String(ai.visual_prompt_clean || ai.visual_prompt || (directive + " Scene illustrating: " + String(slot.spoken_excerpt || "").slice(0, 140))).trim();
    const kws = Array.isArray(ai.visual_slug_keywords) && ai.visual_slug_keywords.length ? ai.visual_slug_keywords.slice(0, 6) : ["sanctuary", "atmospheric", "scene"];
    const composed = composeNanoBananaSlatePrompt_(cleanVp, slot.slate_code, slot.start_sec, p.slateMode || "code_only", safePct, ai.negative_prompt || "");
    return Object.assign({}, slot, {
      slate_mode: p.slateMode || "code_only",
      slate_text: composed.slate_text,
      safe_bottom_pct: safePct,
      visual_prompt: composed.visual_prompt,
      visual_prompt_clean: cleanVp,
      visual_slug_keywords: kws,
      camera_motion: String(ai.camera_motion || "gentle slow push-in").trim(),
      mood_palette: String(ai.mood_palette || "").trim(),
      negative_prompt: composed.negative_prompt
    });
  });

  return { ok: true, scenes: merged, visual_bible: String(parsed.visual_bible || ""), modelUsed: body.model, keyLabel: res.keyLabel };
}

function handleSaveFlowPack_(p) {
  const hub = resolveHubFolder_(p.hubFolder);
  const epDir = getActiveEpisodeFolder_(hub, p.episodeFolder || p.episodeName || "Episode_01");
  const base = sanitizeName_(p.episodeName || "Episode", "Episode");
  const jsonF = writeTextFileDrive_(epDir, base + "_Flow_Prompts.json", JSON.stringify(p.manifest, null, 2), "application/json", false);
  const txtF = writeTextFileDrive_(epDir, base + "_Flow_Prompts.txt", String(p.txtContent || ""), "text/plain;charset=utf-8", false);
  const csvF = writeTextFileDrive_(epDir, base + "_Flow_Prompts.csv", "\uFEFF" + String(p.csvContent || ""), "text/csv;charset=utf-8", false);
  return { ok: true, files: { json: jsonF, txt: txtF, csv: csvF } };
}

function handleSynthesizeTtsChunk_(p) {
  const isDual = (p.dialogueType !== "single");
  const s1 = String(p.s1Name || "الشيخ جيمناي").trim();
  const s2 = String(p.s2Name || "الشيخة جومانة المانجاية").trim();
  const v1 = String(p.s1Voice || "Charon").trim();
  const v2 = String(p.s2Voice || "Sulafat").trim();
  const tn = p.textNorm;
  const turns = Array.isArray(p.turns) ? p.turns : [];
  if (!turns.length) return { ok: false, error: "Chunk has 0 turns." };

  const speechCfg = isDual
    ? Object.assign({ speakers: [{ speaker: s1, voice: v1 }, { speaker: s2, voice: v2 }] }, (tn === "enabled" || tn === "disabled") ? { text_normalization: tn } : {})
    : ((tn === "enabled" || tn === "disabled") ? { speakers: [{ voice: v1 }], text_normalization: tn } : [{ voice: v1 }]);

  const contentItems = turns.map(t => {
    const annot = { type: "speech_metadata" };
    if (t.style && String(t.style).trim()) annot.style = String(t.style).trim();
    if (isDual) annot.speaker = (String(t.speaker || "").trim() === s2) ? s2 : s1;
    const item = { type: "text", text: String(t.text || "").trim() };
    if (Object.keys(annot).length > 1) item.annotations = [annot];
    return item;
  }).filter(x => x.text);

  const models = [p.ttsModel || "gemini-3.8-flash-tts"];
  if (p.autoShiftTts !== false && models[0] === "gemini-3.8-flash-tts") models.push("gemini-3.8-flash-lite-tts");
  let lastErr = "";

  for (let m = 0; m < models.length; m++) {
    try {
      const body = {
        model: models[m],
        input: [{ type: "user_input", content: contentItems }],
        response_format: { type: "audio", mime_type: "audio/wav", sample_rate: 24000 },
        generation_config: { speech_config: speechCfg }
      };
      const res = callGeminiInteractionsWithPool_(body, p.rotationMode || "failover", p.chunkIndex || 0);
      const aud = extractInteractionAudioB64_(res.data);
      if (!aud.chunks.length) throw new Error("Empty audio returned from " + models[m]);
      return {
        ok: true,
        wavChunksBase64: aud.chunks,
        mimeType: aud.mime,
        modelUsed: models[m],
        keyLabel: res.keyLabel
      };
    } catch (e) {
      lastErr = formatErr_(e);
    }
  }
  return { ok: false, error: "TTS chunk failed: " + lastErr };
}
// === VERIFIED END OF WEB CP1 (Code.gs) ===
