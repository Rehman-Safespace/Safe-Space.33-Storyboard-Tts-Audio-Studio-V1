/**
 * ====================================================================================================
 * MONAD TTS Studio Web App v4.0.1 (2026-12-24 22:51 EET / 20:51 UTC) — FINAL COMPLETE Code.gs
 * ====================================================================================================
 * Platform: Google Apps Script (V8 Runtime) + Drive API v3 Advanced Service
 * Compatible Hosts:
 *   1. Native Google Apps Script Web App (google.script.run + ALLOWALL)
 *   2. GitHub Pages Frontend + Google Sites HTTPS Embed (Zero-CORS POST text/plain + APP_SECRET)
 * Tracked Enhancements:
 *   - GAS-001..GAS-006: Serial GAS-safe chunks, PropertiesService keys, Dual-Host, Zero-CORS, Drive v3 Shortcuts, LRU/TTL Cache
 *   - GAS-007: normalizeDriveFolderHint_() transparently strips Colab mount prefixes (/content/drive/MyDrive/ & My Drive/)
 *   - GAS-008: LockService.getScriptLock() guard on config saves preventing concurrent overwrite races
 * ====================================================================================================
 */

const STUDIO_VERSION = 'v4.0.1';
const STUDIO_BUILD_TS = '2026-12-24 22:51 EET (20:51 UTC)';
const DEFAULT_HUB_FOLDER = 'MONAD_TTS_Shared_Hub';
const DEFAULT_SKILLS_FOLDER = 'Gemini Skills/Gemini Skills';
const EPISODES_DIR_NAME = 'Episodes';
const SAVED_SESSIONS_DIR_NAME = 'saved_sessions';
const CHUNK_CACHE_DIR_NAME = 'chunk_cache';
const DEFAULT_RIGHTS_TAG = 'Safe Space Audio Creation original';

const MODEL_THINKING_SUPPORT = {
  'gemini-helium':         { default: 'high',    uiDefault: 'minimal', supported: ['minimal', 'low', 'medium', 'high', 'xhigh'], tier: 'FREE' },
  'gemini-4-hydrogen':     { default: 'high',    uiDefault: 'low',     supported: ['low', 'medium', 'high', 'xhigh'],            tier: 'FREE' },
  'gemini-3.8-flash':      { default: 'medium',  uiDefault: 'low',     supported: ['low', 'medium', 'high'],                     tier: 'FREE' },
  'gemini-3.6-flash':      { default: 'medium',  uiDefault: 'minimal', supported: ['minimal', 'low', 'medium', 'high'],          tier: 'FREE' },
  'gemini-3.5-flash-lite': { default: 'minimal', uiDefault: 'minimal', supported: ['minimal', 'low', 'medium', 'high'],          tier: 'FREE' },
  'gemini-3.1-flash-lite': { default: 'minimal', uiDefault: 'minimal', supported: ['minimal', 'low', 'medium', 'high'],          tier: 'FREE' },
  'gemini-4-neon':         { default: 'high',    uiDefault: 'medium',  supported: ['low', 'medium', 'high', 'xhigh'],            tier: 'PAID' },
  'gemini-4-carbon':       { default: 'medium',  uiDefault: 'medium',  supported: ['low', 'medium', 'high', 'xhigh'],            tier: 'PAID' }
};

const PREFERRED_LLM_CASCADE = [
  ['gemini-helium', 'minimal'], ['gemini-helium', 'low'],
  ['gemini-4-hydrogen', 'low'], ['gemini-3.8-flash', 'low'],
  ['gemini-3.6-flash', 'minimal'], ['gemini-3.5-flash-lite', 'minimal'],
  ['gemini-3.1-flash-lite', 'minimal'], ['gemini-4-neon', 'low']
];

const TTS_MODELS = ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts'];

const ALLOWED_VOCAL_TAGS = [
  '<short pause>', '<long pause>', '<breath>', '<heavy breath>', '<exhales>', '<sigh>', '<sighs>',
  '<gasp>', '<pant>', '<phew>', '<yawn>', '<laugh>', '<laughter>', '<chuckle>', '<chuckles>',
  '<giggle>', '<snicker>', '<cackle>', '<cheer>', '<throat-clearing>', '<cough>', '<sneeze>',
  '<snort>', '<tsk>', '<pff>', '<cry>', '<sob>', '<whimper>', '<groan>', '<grunt>', '<moan>',
  '<scream>', '<shout>', '<shriek>', '<growl>', '<hiss>'
];

const INLINE_SCRIPT_JSON_SCHEMA = {
  type: 'object',
  properties: {
    turns: {
      type: 'array',
      items: {
        type: 'object',
        properties: { speaker: { type: 'string' }, style: { type: 'string' }, text: { type: 'string' } },
        required: ['speaker', 'style', 'text']
      }
    }
  },
  required: ['turns']
};

const FLOW_PROMPTS_JSON_SCHEMA = {
  type: 'object',
  properties: {
    visual_bible: { type: 'string' },
    scenes: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          index: { type: 'integer' }, visual_prompt: { type: 'string' },
          camera_motion: { type: 'string' }, mood_palette: { type: 'string' }, negative_prompt: { type: 'string' }
        },
        required: ['index', 'visual_prompt']
      }
    }
  },
  required: ['scenes']
};

const FLOW_THEME_STYLES = {
  cartoon: {
    label: 'Cartoon (Warm Expressive 2D/3D Animation)', defaultSecPerImg: 7.5,
    visualDirective: 'Warm expressive hand-crafted 2D/3D animated film style (Studio Ghibli & Pixar inspired), soft painterly textures, harmonious warm color palette, cinematic depth of field, zero text or watermarks.'
  },
  comic_book: {
    label: 'Comic Book (Graphic Novel Ink & Dynamic Framing)', defaultSecPerImg: 7.0,
    visualDirective: 'High-craft modern graphic novel / comic book illustration, crisp hand-inked linework, dramatic chiaroscuro ink shadows, subtle halftone shading, bold cinematic panel composition, zero speech bubbles or written text.'
  },
  storyboard: {
    label: 'Storyboard (Cinematic Film Pre-Vis Concept Art)', defaultSecPerImg: 8.0,
    visualDirective: 'Professional cinema director storyboard concept frame, tonal charcoal and soft gouache wash, clear camera angle framing, strong light-and-shadow blocking, zero labels or arrows.'
  },
  dramatic_narrator: {
    label: 'Dramatic Narrator (Moody 35mm Cinema Still)', defaultSecPerImg: 10.0,
    visualDirective: 'Ultra-cinematic 35mm film still, dramatic Rembrandt chiaroscuro lighting, volumetric dust rays, rich amber-and-teal movie color grading, anamorphic bokeh, zero text or logos.'
  },
  sacred_safe_space: {
    label: 'Sacred Emotional Safe Space (Energy Healing Sanctuary)', defaultSecPerImg: 12.0,
    visualDirective: 'Sacred emotional safe space and energy healing spiritual sanctuary, soft luminous golden-amber and serene twilight-indigo light, gentle breathing bioluminescent particles, tranquil meditative horizon, healing aura, zero text or symbols.'
  }
};

const DEFAULT_STUDIO_CONFIG = {
  driveFolder: DEFAULT_HUB_FOLDER, skillsFolder: DEFAULT_SKILLS_FOLDER, useDriveSkillsInLlm: true,
  sessionName: 'New_Session', selectedEpisodeFolder: '', saveTarget: 'episode', prefixTagged: true,
  episodeNumber: '', rightsTag: DEFAULT_RIGHTS_TAG, embedMetadataCaptions: true, exportSidecarSrt: true,
  keyRotationMode: 'failover', chunkPacingSec: 2, resumeChunkCache: true, autoPurgeCache: true,
  driveCacheMaxMb: 200, cacheTtlHours: 24, scriptModel: 'gemini-helium', thinkingLevel: 'minimal',
  skillMode: 'raw_verbatim', ttsModel: 'gemini-3.8-flash-tts', textNormalization: 'omit',
  batchPacking: 'gas_safe', maxSwapsPerChunk: 0, autoShiftModels: true, includePaidModels: false,
  autoRetry429: true, autoShiftTts: true, allowMidEpisodeTtsShift: false,
  dialogueType: 'dual', lang: 'Egyptian Arabic', mood: 'calm',
  s1Name: 'الشيخ جيمناي', s1Voice: 'Charon', s2Name: 'الشيخة جومانة المانجاية', s2Voice: 'Sulafat',
  enableIntroTag: true, bumperPosition: 'dual_50_75', bumperCustomPct: 50, bumperCustomPct2: 75,
  brandGapMs: 350, enableTempo: true, tempoPct: -15, warmthGuard: true, reverbMixPct: 0,
  reverbRoom: 'warm_room', loudnormPreset: 'podcast_16',
  flowTheme: 'sacred_safe_space', flowAspectRatio: '16:9', flowTempoDecrease: 0.5, flowSecPerImage: 0
};

// ---------------------------------------------------------------------
// 1. Secure PropertiesService Secret & Config Store (Keys NEVER saved to Drive)
// ---------------------------------------------------------------------
function getSecretStore_() { return PropertiesService.getScriptProperties(); }

function parseApiKeysText_(raw) {
  if (!raw) return [];
  const seen = new Set(), out = [];
  String(raw).trim().split(/[\r\n,;|\s]+/).forEach(tok => {
    const clean = tok.trim().replace(/^["']|["']$/g, '');
    if (clean && !seen.has(clean)) { seen.add(clean); out.push(clean); }
  });
  return out;
}

function maskApiKey_(key, idx) {
  const k = String(key || '').trim();
  const masked = k.length < 16 ? '***' : (k.slice(0, 4) + '...' + k.slice(-4));
  return (typeof idx === 'number') ? ('Key #' + (idx + 1) + ' (' + masked + ')') : masked;
}

function getAllApiKeys_() {
  const props = getSecretStore_();
  return parseApiKeysText_((props.getProperty('MONAD_PRIMARY_API_KEY') || '') + '\n' + (props.getProperty('MONAD_BACKUP_API_KEYS') || ''));
}

function saveApiKeysSecure_(primaryKey, backupKeysText) {
  const props = getSecretStore_();
  const pClean = String(primaryKey || '').trim();
  const bClean = parseApiKeysText_(backupKeysText || '').filter(k => k !== pClean).join(', ');
  if (pClean) props.setProperty('MONAD_PRIMARY_API_KEY', pClean); else props.deleteProperty('MONAD_PRIMARY_API_KEY');
  if (bClean) props.setProperty('MONAD_BACKUP_API_KEYS', bClean); else props.deleteProperty('MONAD_BACKUP_API_KEYS');
  const all = getAllApiKeys_();
  return { ok: true, count: all.length, masked: all.map((k, i) => maskApiKey_(k, i)) };
}

function clearApiKeysSecure_() {
  const props = getSecretStore_();
  props.deleteProperty('MONAD_PRIMARY_API_KEY');
  props.deleteProperty('MONAD_BACKUP_API_KEYS');
  resetKeyHealthCache_();
  return { ok: true, count: 0, masked: [] };
}

function setAppPasscode_(newPasscode) {
  const props = getSecretStore_();
  const clean = String(newPasscode || '').trim();
  if (clean) props.setProperty('MONAD_APP_SECRET', clean); else props.deleteProperty('MONAD_APP_SECRET');
  return { ok: true, protected: Boolean(clean) };
}

function verifyRequestToken_(token) {
  const expected = getSecretStore_().getProperty('MONAD_APP_SECRET') || '';
  return !expected || String(token || '').trim() === expected;
}

function loadStudioConfig_() {
  const raw = getSecretStore_().getProperty('MONAD_STUDIO_CFG');
  const merged = Object.assign({}, DEFAULT_STUDIO_CONFIG);
  if (raw) { try { const p = JSON.parse(raw); if (p && typeof p === 'object') Object.assign(merged, p); } catch (e) {} }
  return merged;
}

function saveStudioConfig_(patch) {
  const lock = LockService.getScriptLock();
  const locked = lock.tryLock(5000);
  try {
    const next = Object.assign({}, loadStudioConfig_(), patch || {});
    delete next.primaryApiKey; delete next.backupApiKeys;
    const s = JSON.stringify(next);
    if (s.length < 8500) getSecretStore_().setProperty('MONAD_STUDIO_CFG', s);
    return next;
  } finally {
    if (locked) { try { lock.releaseLock(); } catch (e) {} }
  }
}

// ---------------------------------------------------------------------
// 2. Drive API v3 Shortcut, Shared Folder & Shared Drive Resolver (GAS-005 / GAS-007)
// ---------------------------------------------------------------------
function sanitizeFsName_(name, fallback) {
  return String(name || '').trim().replace(/[\x00-\x1f\x7f\s/\\:*?"<>|]+/g, '_').replace(/^[_.]+|[_.]+$/g, '').slice(0, 140) || (fallback || 'Untitled');
}

function escapeDriveQuery_(str) { return String(str || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'"); }

function normalizeDriveFolderHint_(folderHint) {
  let s = String(folderHint || '').trim().replace(/^["']|["']$/g, '').replace(/\\/g, '/');
  s = s.replace(/^\/?(?:content\/drive|gdrive)\/(?:MyDrive|My Drive|Shareddrives|Shared drives)\/?/i, '');
  s = s.replace(/^\/?(?:MyDrive|My Drive)\/?/i, '');
  return s.replace(/^\/+|\/+$/g, '');
}

function resolveDriveItemTarget_(fileObj) {
  if (!fileObj) return null;
  if (fileObj.mimeType === 'application/vnd.google-apps.shortcut' && fileObj.shortcutDetails && fileObj.shortcutDetails.targetId) {
    return { id: fileObj.shortcutDetails.targetId, name: fileObj.name, mimeType: fileObj.shortcutDetails.targetMimeType || fileObj.mimeType, isShortcut: true, shortcutId: fileObj.id };
  }
  return { id: fileObj.id, name: fileObj.name, mimeType: fileObj.mimeType, isShortcut: false, shortcutId: null };
}

function findOrCreateChildFolder_(parentId, folderName, createIfMissing) {
  const safeName = String(folderName || '').trim();
  if (!safeName) throw new Error('Folder name cannot be empty.');
  const qParts = [
    "name = '" + escapeDriveQuery_(safeName) + "'", 'trashed = false',
    "(mimeType = 'application/vnd.google-apps.folder' or (mimeType = 'application/vnd.google-apps.shortcut' and shortcutDetails.targetMimeType = 'application/vnd.google-apps.folder'))"
  ];
  if (parentId) qParts.push("'" + escapeDriveQuery_(parentId) + "' in parents");
  const res = Drive.Files.list({ q: qParts.join(' and '), fields: 'files(id, name, mimeType, driveId, shortcutDetails)', pageSize: 10, supportsAllDrives: true, includeItemsFromAllDrives: true });
  const hits = (res && res.files) ? res.files : [];
  if (hits.length > 0) { const resolved = resolveDriveItemTarget_(hits[0]); if (resolved && resolved.id) return resolved; }
  if (!createIfMissing) return null;
  const meta = { name: safeName, mimeType: 'application/vnd.google-apps.folder' };
  if (parentId) meta.parents = [parentId];
  const created = Drive.Files.create(meta, null, { fields: 'id, name, mimeType', supportsAllDrives: true });
  return { id: created.id, name: created.name, mimeType: created.mimeType, isShortcut: false };
}

function resolveDriveFolderPath_(folderHint, createIfMissing) {
  const raw = normalizeDriveFolderHint_(folderHint || DEFAULT_HUB_FOLDER) || DEFAULT_HUB_FOLDER;
  if (/^[a-zA-Z0-9_-]{24,}$/.test(raw) && raw.indexOf('/') === -1) {
    try {
      const f = Drive.Files.get(raw, { fields: 'id, name, mimeType, shortcutDetails', supportsAllDrives: true });
      const resolved = resolveDriveItemTarget_(f);
      if (resolved && resolved.mimeType === 'application/vnd.google-apps.folder') return resolved;
    } catch (e) {}
  }
  const segments = raw.split('/').map(s => s.trim()).filter(Boolean);
  if (!segments.length) segments.push(DEFAULT_HUB_FOLDER);
  let cur = findOrCreateChildFolder_('root', segments[0], false) || findOrCreateChildFolder_(null, segments[0], false);
  if (!cur && createIfMissing) cur = findOrCreateChildFolder_('root', segments[0], true);
  if (!cur) return null;
  for (let i = 1; i < segments.length; i++) {
    cur = findOrCreateChildFolder_(cur.id, segments[i], Boolean(createIfMissing));
    if (!cur) return null;
  }
  return cur;
}

function getActiveHubAndEpisodeFolder_(cfg, createIfMissing) {
  const c = cfg || loadStudioConfig_();
  const hub = resolveDriveFolderPath_(c.driveFolder || DEFAULT_HUB_FOLDER, Boolean(createIfMissing));
  if (!hub) return { hub: null, target: null, episodeName: '' };
  if (c.saveTarget === 'root') return { hub: hub, target: hub, episodeName: hub.name };
  const epRoot = findOrCreateChildFolder_(hub.id, EPISODES_DIR_NAME, Boolean(createIfMissing));
  const epName = sanitizeFsName_(c.selectedEpisodeFolder || c.sessionName || 'Episode_01', 'Episode_01');
  const epFolder = epRoot ? findOrCreateChildFolder_(epRoot.id, epName, Boolean(createIfMissing)) : hub;
  return { hub: hub, epRoot: epRoot, target: epFolder || hub, episodeName: epName };
}

function listFilesInFolderV3_(folderId, mimeFilterFn, limit) {
  if (!folderId) return [];
  const res = Drive.Files.list({
    q: "'" + escapeDriveQuery_(folderId) + "' in parents and trashed = false",
    fields: 'files(id, name, mimeType, size, modifiedTime, webViewLink, shortcutDetails)',
    orderBy: 'modifiedTime desc', pageSize: Math.min(200, limit || 100), supportsAllDrives: true, includeItemsFromAllDrives: true
  });
  const out = [];
  ((res && res.files) || []).forEach(f => {
    const t = resolveDriveItemTarget_(f);
    if (!t) return;
    const item = { id: t.id, name: f.name, mimeType: t.mimeType, size: Number(f.size || 0), modifiedTime: f.modifiedTime || '', webViewLink: f.webViewLink || ('https://drive.google.com/file/d/' + t.id + '/view'), isShortcut: t.isShortcut };
    if (!mimeFilterFn || mimeFilterFn(item)) out.push(item);
  });
  return out;
}

function readDriveTextFileById_(fileId) {
  const resp = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(fileId) + '?alt=media&supportsAllDrives=true', { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
  if (resp.getResponseCode() !== 200) throw new Error('Drive read failed (' + resp.getResponseCode() + '): ' + resp.getContentText().slice(0, 160));
  return resp.getContentText('UTF-8');
}

function exportGoogleDocTextById_(docId) {
  const resp = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(docId) + '/export?mimeType=text%2Fplain&supportsAllDrives=true', { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
  if (resp.getResponseCode() !== 200) throw new Error('Google Doc export failed (' + resp.getResponseCode() + '): ' + resp.getContentText().slice(0, 160));
  return resp.getContentText('UTF-8');
}

function saveBlobToDriveFolder_(folderId, fileName, blob, overwriteExisting) {
  if (overwriteExisting) {
    const existing = Drive.Files.list({ q: "'" + escapeDriveQuery_(folderId) + "' in parents and name = '" + escapeDriveQuery_(fileName) + "' and trashed = false", fields: 'files(id, name)', pageSize: 3, supportsAllDrives: true, includeItemsFromAllDrives: true });
    if (existing && existing.files && existing.files.length > 0) {
      const upd = Drive.Files.update({}, existing.files[0].id, blob, { fields: 'id, name, size, webViewLink', supportsAllDrives: true });
      return { id: upd.id, name: upd.name, size: Number(upd.size || 0), webViewLink: upd.webViewLink || ('https://drive.google.com/file/d/' + upd.id + '/view') };
    }
  }
  const created = Drive.Files.create({ name: fileName, parents: [folderId] }, blob, { fields: 'id, name, size, webViewLink', supportsAllDrives: true });
  return { id: created.id, name: created.name, size: Number(created.size || 0), webViewLink: created.webViewLink || ('https://drive.google.com/file/d/' + created.id + '/view') };
}

// ---------------------------------------------------------------------
// 3. Read-Only 3-Doc Gemini Skills Drive Bridge + LRU/TTL Drive Cache
// ---------------------------------------------------------------------
function parseSemverTuple_(name) {
  const matches = String(name || '').match(/(?:^|[^A-Za-z0-9])v(\d+(?:[._-]\d+){0,2})(?=$|[^0-9._-])/gi);
  if (!matches || !matches.length) return [0, 0, 0];
  const parts = matches[matches.length - 1].replace(/^[^vV]*[vV]/, '').split(/[._-]/).map(x => parseInt(x, 10) || 0).slice(0, 3);
  while (parts.length < 3) parts.push(0);
  return parts;
}
function compareSemver_(a, b) { for (let i = 0; i < 3; i++) { if (a[i] !== b[i]) return a[i] - b[i]; } return 0; }
function classifySkillDocRole_(filename) {
  const low = String(filename || '').toLowerCase();
  if (low.indexOf('monad-tts-studio') === -1 || low.indexOf('legacy') !== -1 || low.indexOf('docscopy') !== -1) return null;
  if (low.indexOf('schemas_and_tags') !== -1 || low.indexOf('schema') !== -1) return 'schemas_and_tags';
  if (low.indexOf('voices_and_qa') !== -1 || low.indexOf('voices') !== -1) return 'voices_and_qa';
  return low.indexOf('skill') !== -1 ? 'skill_md' : null;
}

function loadLatestThreeSkillDocs_(folderHint, forceRefresh) {
  const cache = CacheService.getScriptCache();
  if (!forceRefresh) { const cm = cache.get('MONAD_SKILLS_META'); if (cm) { try { return JSON.parse(cm); } catch (e) {} } }
  const byRole = { skill_md: [], schemas_and_tags: [], voices_and_qa: [] };
  const folder = resolveDriveFolderPath_(folderHint || DEFAULT_SKILLS_FOLDER, false);
  let files = (folder && folder.id) ? listFilesInFolderV3_(folder.id, f => f.mimeType !== 'application/vnd.google-apps.folder', 100) : [];
  if (files.length < 3) {
    const q = "(mimeType='application/vnd.google-apps.document' or (mimeType='application/vnd.google-apps.shortcut' and shortcutDetails.targetMimeType='application/vnd.google-apps.document')) and name contains 'monad-tts-studio' and trashed=false";
    const res = Drive.Files.list({ q: q, fields: 'files(id, name, mimeType, modifiedTime, shortcutDetails)', pageSize: 50, supportsAllDrives: true, includeItemsFromAllDrives: true });
    ((res && res.files) || []).forEach(f => { const t = resolveDriveItemTarget_(f); if (t) files.push({ id: t.id, name: f.name, mimeType: t.mimeType, modifiedTime: f.modifiedTime || '', isShortcut: t.isShortcut }); });
  }
  files.forEach(f => {
    const role = classifySkillDocRole_(f.name);
    if (!role) return;
    const isGdoc = (f.mimeType === 'application/vnd.google-apps.document'), isMd = /\.(md|txt)$/i.test(f.name);
    if (isGdoc || isMd) byRole[role].push({ ver: parseSemverTuple_(f.name), rank: isMd ? 2 : 1, file: f });
  });
  const docsOut = {}, errors = [];
  let topVer = [0, 0, 0];
  Object.keys(byRole).forEach(role => {
    const cands = byRole[role];
    if (!cands.length) { errors.push("Missing skill doc role '" + role + "'"); return; }
    cands.sort((a, b) => compareSemver_(b.ver, a.ver) || (b.rank - a.rank));
    const pick = cands[0];
    try {
      const txt = (pick.file.mimeType === 'application/vnd.google-apps.document') ? exportGoogleDocTextById_(pick.file.id) : readDriveTextFileById_(pick.file.id);
      if (txt && txt.trim()) {
        if (compareSemver_(pick.ver, topVer) > 0) topVer = pick.ver;
        const clean = txt.trim().replace(/\n{3,}/g, '\n\n');
        cache.put('MONAD_SKILL_DOC_' + role, clean.slice(0, 12000), 14400);
        docsOut[role] = { title: pick.file.name, version: 'v' + pick.ver.join('.'), chars: clean.length, isShortcut: Boolean(pick.file.isShortcut) };
      }
    } catch (ex) { errors.push("Failed reading '" + pick.file.name + "': " + ex.message); }
  });
  const summary = {
    loaded: Object.keys(docsOut).length > 0, docCount: Object.keys(docsOut).length,
    version: Object.keys(docsOut).length ? ('v' + topVer.join('.')) : 'unloaded',
    totalChars: Object.values(docsOut).reduce((s, d) => s + d.chars, 0),
    docs: docsOut, errors: errors, loadedAt: Utilities.formatDate(new Date(), 'Africa/Cairo', 'yyyy-MM-dd HH:mm')
  };
  cache.put('MONAD_SKILLS_META', JSON.stringify(summary), 14400);
  return summary;
}

function getLiveSkillPolicyPack_(maxChars) {
  const cache = CacheService.getScriptCache();
  const metaRaw = cache.get('MONAD_SKILLS_META');
  if (!metaRaw) return '';
  let meta; try { meta = JSON.parse(metaRaw); } catch (e) { return ''; }
  if (!meta || !meta.loaded) return '';
  const tot = maxChars || 11000;
  const sections = ['=== LIVE GEMINI SKILLS DRIVE REFERENCE (' + meta.version + ', Read-Only) ==='];
  [['skill_md', 'SKILL.md', Math.floor(tot * 0.36)], ['schemas_and_tags', 'schemas_and_tags.md', Math.floor(tot * 0.40)], ['voices_and_qa', 'voices_and_qa.md', Math.floor(tot * 0.24)]].forEach(([role, lbl, budget]) => {
    const body = cache.get('MONAD_SKILL_DOC_' + role);
    if (body) sections.push('--- [' + lbl + '] ---\n' + (body.length > budget ? body.slice(0, budget) + '\n...[trimmed]...' : body));
  });
  return sections.join('\n\n');
}

function getDriveChunkCacheFolder_(cfg, createIfMissing) {
  const hub = resolveDriveFolderPath_((cfg || loadStudioConfig_()).driveFolder || DEFAULT_HUB_FOLDER, Boolean(createIfMissing));
  return hub ? findOrCreateChildFolder_(hub.id, CHUNK_CACHE_DIR_NAME, Boolean(createIfMissing)) : null;
}

function enforceDriveCacheBudget_(cfg, protectIds) {
  const c = cfg || loadStudioConfig_(), cFolder = getDriveChunkCacheFolder_(c, false);
  if (!cFolder) return { removed: 0, freedMb: 0, remainingFiles: 0, remainingMb: 0 };
  const capBytes = Math.max(16, Number(c.driveCacheMaxMb || 200)) * 1024 * 1024;
  const ttlMs = Math.max(1, Number(c.cacheTtlHours || 24)) * 3600 * 1000, nowMs = Date.now();
  const prot = new Set(protectIds || []);
  const files = listFilesInFolderV3_(cFolder.id, f => /\.(wav|pcm|tmp|part)$/i.test(f.name), 200);
  files.sort((a, b) => new Date(a.modifiedTime).getTime() - new Date(b.modifiedTime).getTime());
  let removed = 0, freedBytes = 0;
  const kept = [];
  files.forEach(f => {
    if (prot.has(f.id)) { kept.push(f); return; }
    if (f.size <= 44 || /\.(tmp|part)$/i.test(f.name) || (nowMs - new Date(f.modifiedTime).getTime()) > ttlMs) {
      try { Drive.Files.remove(f.id, { supportsAllDrives: true }); removed++; freedBytes += f.size; } catch (e) { kept.push(f); }
    } else kept.push(f);
  });
  let totBytes = kept.reduce((s, f) => s + f.size, 0);
  const finalKept = [];
  kept.forEach(f => {
    if (totBytes > capBytes && !prot.has(f.id)) {
      try { Drive.Files.remove(f.id, { supportsAllDrives: true }); totBytes -= f.size; removed++; freedBytes += f.size; return; } catch (e) {}
    }
    finalKept.push(f);
  });
  return { removed: removed, freedMb: Math.round((freedBytes / 1048576) * 100) / 100, remainingFiles: finalKept.length, remainingMb: Math.round((totBytes / 1048576) * 100) / 100 };
}

function clearDriveChunkCache_(cfg, onlyFileIds) {
  const cFolder = getDriveChunkCacheFolder_(cfg || loadStudioConfig_(), false);
  if (!cFolder) return { removed: 0, freedMb: 0 };
  const targetSet = (onlyFileIds && onlyFileIds.length) ? new Set(onlyFileIds) : null;
  let removed = 0, freedBytes = 0;
  listFilesInFolderV3_(cFolder.id, f => /\.(wav|pcm|tmp|part)$/i.test(f.name), 200).forEach(f => {
    if (targetSet && !targetSet.has(f.id)) return;
    try { Drive.Files.remove(f.id, { supportsAllDrives: true }); removed++; freedBytes += f.size; } catch (e) {}
  });
  return { removed: removed, freedMb: Math.round((freedBytes / 1048576) * 100) / 100 };
}

// ---------------------------------------------------------------------
// 4. Multi-API Key Pool (CacheService Cooldowns & Failover/Round-Robin)
// ---------------------------------------------------------------------
function keyHealthCacheId_(key, modelId) {
  const b = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, key + '|' + modelId);
  return 'KH_' + b.slice(0, 10).map(x => ('0' + (x & 0xff).toString(16)).slice(-2)).join('');
}

function resetKeyHealthCache_() {
  const cache = CacheService.getScriptCache(), keys = getAllApiKeys_(), models = Object.keys(MODEL_THINKING_SUPPORT).concat(TTS_MODELS, ['_global']), toDrop = [];
  keys.forEach(k => models.forEach(m => toDrop.push(keyHealthCacheId_(k, m))));
  for (let i = 0; i < toDrop.length; i += 90) { try { cache.removeAll(toDrop.slice(i, i + 90)); } catch (e) {} }
  return { ok: true };
}

function markKeyFailure_(key, modelId, kind, waitSec) {
  const cache = CacheService.getScriptCache(), ttl = Math.max(15, Math.min(21600, Number(waitSec || 60)));
  if (kind === 'invalid') cache.put(keyHealthCacheId_(key, '_global'), 'invalid', 21600);
  else if (kind === 'exhausted') cache.put(keyHealthCacheId_(key, modelId), 'exhausted', Math.max(1800, ttl));
  else if (kind === 'cooldown') cache.put(keyHealthCacheId_(key, modelId), 'cooldown', Math.min(300, ttl));
}
function clearKeyFailure_(key, modelId) { try { CacheService.getScriptCache().remove(keyHealthCacheId_(key, modelId)); } catch (e) {} }

function classifyApiErrorGas_(statusCode, errText) {
  const low = String(errText || '').toLowerCase();
  if (statusCode === 401 || /api_key_invalid|api key not valid|unauthenticated|consumer_suspended/.test(low)) return { kind: 'invalid', waitSec: 0 };
  if (statusCode === 403 || low.indexOf('permission_denied') !== -1) return { kind: 'exhausted', waitSec: 1800 };
  if (statusCode === 429 || /resource_exhausted|too_many_requests/.test(low) || (low.indexOf('quota') !== -1 && low.indexOf('exceeded') !== -1)) {
    const mDelay = low.match(/"retrydelay"\s*:\s*"(\d+(?:\.\d+)?)s"/);
    const waitS = mDelay ? Math.ceil(parseFloat(mDelay[1])) + 2 : 30;
    const isDaily = /free_tier_requests_per_day|per_day|per day|requestsperday|\brpd\b|limit:\s*0\b/.test(low) && !/per_minute|per minute/.test(low);
    return isDaily ? { kind: 'exhausted', waitSec: Math.max(waitS, 1800) } : { kind: 'cooldown', waitSec: Math.min(180, waitS) };
  }
  if ([408, 500, 502, 503, 504, 529].indexOf(statusCode) !== -1 || /unavailable|overloaded|deadline_exceeded|timed out/.test(low)) return { kind: 'cooldown', waitSec: 15 };
  return { kind: 'fatal', waitSec: 0 };
}

function getOrderedCandidateKeys_(modelId, rotationMode) {
  const all = getAllApiKeys_();
  if (!all.length) throw new Error('No Gemini API keys configured. Open Pipeline 0 (Setup) and add a key.');
  const cache = CacheService.getScriptCache();
  let startIdx = 0;
  if (rotationMode === 'round_robin' && all.length > 1) {
    startIdx = (parseInt(cache.get('MONAD_RR_CURSOR') || '0', 10) || 0) % all.length;
    cache.put('MONAD_RR_CURSOR', String((startIdx + 1) % all.length), 3600);
  }
  const ordered = [];
  for (let i = 0; i < all.length; i++) {
    const idx = (startIdx + i) % all.length, k = all[idx];
    if (cache.get(keyHealthCacheId_(k, '_global')) === 'invalid') continue;
    const ms = cache.get(keyHealthCacheId_(k, modelId));
    if (ms === 'exhausted' || ms === 'cooldown') continue;
    ordered.push({ key: k, label: maskApiKey_(k, idx) });
  }
  if (!ordered.length) all.forEach((k, idx) => { if (cache.get(keyHealthCacheId_(k, '_global')) !== 'invalid') ordered.push({ key: k, label: maskApiKey_(k, idx) }); });
  if (!ordered.length) throw new Error('All API keys are INVALID for ' + modelId + '. Click Reset Cooldowns or check keys.');
  return ordered;
}

function getKeyPoolSummary_(modelId) {
  const all = getAllApiKeys_();
  if (!all.length) return { count: 0, summary: 'No API keys configured' };
  const cache = CacheService.getScriptCache(), mid = modelId || 'gemini-3.8-flash-tts';
  return {
    count: all.length,
    summary: all.map((k, i) => {
      const lbl = maskApiKey_(k, i);
      if (cache.get(keyHealthCacheId_(k, '_global')) === 'invalid') return lbl + ': INVALID';
      const ms = cache.get(keyHealthCacheId_(k, mid));
      return lbl + (ms === 'exhausted' ? ': QUOTA' : (ms === 'cooldown' ? ': COOLDOWN' : ': READY'));
    }).join(' | ')
  };
}

// ---------------------------------------------------------------------
// 5. Verified v1beta/interactions P1 LLM Engine + Google Flow Generator
// ---------------------------------------------------------------------
function resolveValidThinkingLevel_(modelId, reqLevel) {
  const spec = MODEL_THINKING_SUPPORT[modelId] || { default: 'high', uiDefault: 'low', supported: ['low', 'medium', 'high'] };
  const req = String(reqLevel || '').toLowerCase().trim();
  if (!req || req === 'auto') return spec.uiDefault || spec.default;
  if (spec.supported.indexOf(req) !== -1) return req;
  if (req === 'minimal' && spec.supported.indexOf('low') !== -1) return 'low';
  if (req === 'xhigh' && spec.supported.indexOf('high') !== -1) return 'high';
  return spec.default;
}

function extractTextFromInteraction_(obj) {
  if (!obj || typeof obj !== 'object') return '';
  const status = String(obj.status || '').toLowerCase();
  if (status === 'incomplete') throw new Error('Interaction stopped incomplete — lower Thinking level.');
  if (status === 'failed' || status === 'cancelled' || status === 'canceled') throw new Error('Interaction status=' + status);
  if (Array.isArray(obj.steps)) {
    const parts = [];
    obj.steps.forEach(s => { if (s && (!s.type || s.type === 'model_output')) (s.content || []).forEach(cb => { if (cb && !cb.thought && cb.type === 'text' && typeof cb.text === 'string') parts.push(cb.text); }); });
    if (parts.length) return parts.join('').trim();
  }
  if (Array.isArray(obj.outputs)) {
    const parts = obj.outputs.filter(o => o && !o.thought && o.type === 'text' && typeof o.text === 'string').map(o => o.text);
    if (parts.length) return parts.join('').trim();
  }
  return (typeof obj.output_text === 'string') ? obj.output_text.trim() : '';
}

function buildP1SystemPromptGas_(opts) {
  const isDual = (opts.dialogueType !== 'single');
  const s1 = String(opts.s1Name || 'الشيخ جيمناي').trim(), s2 = String(opts.s2Name || 'الشيخة جومانة المانجاية').trim();
  const op = opts.opMode || 'raw_to_json', mode = opts.skillMode || 'raw_verbatim';
  const opMap = {
    raw_to_json: mode === 'dialogue_camouflage' ? 'OPERATION RAW->JSON (DIALOGUE CAMOUFLAGE): Frame source material into natural dialogue keeping 100% of core substance.'
      : (mode === 'full_scenario' ? 'OPERATION RAW->JSON (FULL SCENARIO): Author a complete structured audio scenario with pacing arcs and approved vocal tags.'
        : 'OPERATION RAW->JSON (RAW VERBATIM): Preserve every single user word & dialect verbatim. Split into ~250-450 char turns with sparse inline vocal tags and concise English style cues.'),
    edit_json: 'OPERATION EDIT/ADD JSON: Apply the user requested edits/additions/deletions to the supplied TTS JSON, keeping untouched turns verbatim, and return the COMPLETE updated turns array.',
    tag_only: 'OPERATION AUTO-TAG ONLY (STRICT VERBATIM): Do NOT rewrite or drop ANY spoken words! Only insert approved English <...> vocal tags and short 3-10 word English style cues.',
    convert_speakers: isDual ? 'OPERATION CONVERT TO DUAL-SPEAKER: Convert into a natural 2-speaker exchange with balanced turns and optional 1-3 word |backchannel| pipes.'
      : 'OPERATION CONVERT TO SINGLE-SPEAKER: Unify all turns seamlessly into Speaker 1. Remove ALL |backchannel| pipes.'
  };
  const lines = [
    'You are an expert Gemini 3.8 TTS vocal director & JSON engineer (' + (opts.lang || 'Egyptian Arabic') + ').',
    opMap[op] || opMap.raw_to_json,
    'Cast: Speaker 1=' + JSON.stringify(s1) + ' (' + (opts.s1Voice || 'Charon') + ')' + (isDual ? (' | Speaker 2=' + JSON.stringify(s2) + ' (' + (opts.s2Voice || 'Sulafat') + ')') : ''),
    'Mood: ' + (opts.mood || 'calm'),
    'Rules:',
    '1. Return strictly valid JSON: {"turns":[{"speaker":' + JSON.stringify(s1) + ',"style":"","text":"..."}]}.',
    '2. Sustained delivery ONLY in short English "style" (3-10 words, "" neutral). Never put age/gender/meta/"ultra-slow" in style.',
    '3. Allowed point-in-time inline vocal tags ONLY: ' + ALLOWED_VOCAL_TAGS.join(', ') + '.',
    '4. Never use [...], Markdown, speaker prefixes inside text, <whisper>, or non-vocal SFX (<music>, <applause>).',
    isDual ? '5. Dual mode: max 2 speakers matching exact cast names above.' : ('5. Single mode: EVERY turn MUST use speaker=' + JSON.stringify(s1) + ' and ZERO |...| pipes.')
  ];
  if (opts.extraNote && String(opts.extraNote).trim()) lines.push('6. User Direction: ' + String(opts.extraNote).trim().slice(0, 1200));
  if (opts.useDriveSkills !== false) { const pack = getLiveSkillPolicyPack_(10500); if (pack) lines.push('\n' + pack); }
  return lines.join('\n');
}

function invokeP1ModelOnce_(modelId, thinkingLevel, sysPrompt, usrPrompt, jsonSchema, rotationMode) {
  const url = 'https://generativelanguage.googleapis.com/v1beta/interactions';
  const effLvl = resolveValidThinkingLevel_(modelId, thinkingLevel);
  const body = {
    model: modelId, system_instruction: sysPrompt,
    input: [{ type: 'user_input', content: [{ type: 'text', text: usrPrompt }] }],
    response_format: { type: 'text', mime_type: 'application/json', schema: jsonSchema || INLINE_SCRIPT_JSON_SCHEMA },
    generation_config: { thinking_level: effLvl, thinking_summaries: 'none', max_output_tokens: 65536 }
  };
  const keys = getOrderedCandidateKeys_(modelId, rotationMode);
  let lastErr = '';
  for (let i = 0; i < keys.length; i++) {
    const { key, label } = keys[i];
    let strippedSum = false, strippedRf = false;
    for (let compat = 0; compat < 3; compat++) {
      const resp = UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', headers: { 'x-goog-api-key': key }, payload: JSON.stringify(body), muteHttpExceptions: true });
      const code = resp.getResponseCode(), txt = resp.getContentText('UTF-8') || '';
      if (code === 200) {
        const out = extractTextFromInteraction_(JSON.parse(txt));
        if (!out) { lastErr = 'Empty response from ' + modelId; break; }
        clearKeyFailure_(key, modelId);
        return { text: out, model: modelId, thinkingLevel: effLvl, keyLabel: label };
      }
      const low = txt.toLowerCase();
      if (code === 400 && !strippedSum && low.indexOf('thinking_summaries') !== -1) { strippedSum = true; delete body.generation_config.thinking_summaries; continue; }
      if (code === 400 && !strippedRf && (low.indexOf('response_format') !== -1 || low.indexOf('schema') !== -1)) { strippedRf = true; delete body.response_format; continue; }
      const cls = classifyApiErrorGas_(code, txt);
      lastErr = 'REST ' + code + ' (' + label + '): ' + txt.slice(0, 180);
      if (cls.kind === 'fatal') throw new Error(lastErr);
      markKeyFailure_(key, modelId, cls.kind, cls.waitSec);
      break;
    }
  }
  throw new Error(lastErr || ('P1 failed on ' + modelId));
}

function runP1CascadeGas_(payload) {
  const cfg = loadStudioConfig_();
  const selModel = payload.scriptModel || cfg.scriptModel || 'gemini-helium', selLvl = payload.thinkingLevel || cfg.thinkingLevel || 'minimal';
  const allowShift = (payload.autoShiftModels !== undefined) ? Boolean(payload.autoShiftModels) : Boolean(cfg.autoShiftModels);
  const incPaid = (payload.includePaidModels !== undefined) ? Boolean(payload.includePaidModels) : Boolean(cfg.includePaidModels);
  const sysPrompt = payload.systemPromptOverride || buildP1SystemPromptGas_(payload);
  const usrPrompt = String(payload.userPrompt || '').trim();
  if (!usrPrompt) throw new Error('Empty prompt text.');
  const cands = [], seen = new Set();
  const addCand = (m, l) => { const sp = MODEL_THINKING_SUPPORT[m]; if (sp && !seen.has(m) && (incPaid || sp.tier !== 'PAID')) { seen.add(m); cands.push([m, resolveValidThinkingLevel_(m, l)]); } };
  addCand(selModel, selLvl);
  if (allowShift) PREFERRED_LLM_CASCADE.forEach(([m, l]) => { if (cands.length < 4) addCand(m, l); });
  if (!cands.length) throw new Error('No eligible LLM models (check Allow Paid Models).');
  let lastErr = '';
  for (let i = 0; i < cands.length; i++) {
    try { return invokeP1ModelOnce_(cands[i][0], cands[i][1], sysPrompt, usrPrompt, payload.jsonSchema, cfg.keyRotationMode); }
    catch (e) { lastErr = e.message; if (/REST 401|API_KEY_INVALID/i.test(lastErr)) throw e; }
  }
  throw new Error('All P1 candidates failed: ' + lastErr);
}

function generateAndSaveFlowPromptsGas_(payload) {
  const cfg = loadStudioConfig_(), plan = payload.plan;
  if (!plan || !Array.isArray(plan.slots) || !plan.slots.length) throw new Error('Flow plan has 0 slots.');
  const sysPrompt = [
    'You are an elite Visual Director creating sequential image prompts for Google Flow (Imagen 4 / Flow Agent).',
    'Theme: ' + plan.themeLabel, 'Art Direction: ' + plan.visualDirective,
    'Aspect Ratio: ' + plan.aspectRatio + ' | Total Scenes: ' + plan.promptCount,
    '1. Return strictly valid JSON with visual_bible and scenes containing EXACTLY ' + plan.promptCount + ' items in ascending index 1..' + plan.promptCount + '.',
    '2. Write rich vivid English visual_prompt aligned to the spoken excerpt at each timestamp. NEVER include text, captions, logos, or watermarks.',
    payload.extraNote ? ('3. User Visual Motif: ' + String(payload.extraNote).slice(0, 700)) : ''
  ].filter(Boolean).join('\n');
  const usrPrompt = 'Episode: ' + plan.episodeName + '\nGenerate EXACTLY ' + plan.promptCount + ' sequential prompts:\n' +
    JSON.stringify(plan.slots.map(s => ({ index: s.index, timestamp: s.startSrt + ' --> ' + s.endSrt, image_filename: s.imageFilename, spoken_excerpt: s.spokenExcerpt })));
  const llmRes = runP1CascadeGas_({ scriptModel: cfg.scriptModel, thinkingLevel: cfg.thinkingLevel, autoShiftModels: cfg.autoShiftModels, includePaidModels: cfg.includePaidModels, systemPromptOverride: sysPrompt, userPrompt: usrPrompt, jsonSchema: FLOW_PROMPTS_JSON_SCHEMA });
  let parsed = {};
  try { parsed = JSON.parse(llmRes.text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim()); }
  catch (e) { const m = llmRes.text.match(/\{[\s\S]*\}/); if (m) parsed = JSON.parse(m[0]); }
  const scenesArr = Array.isArray(parsed.scenes) ? parsed.scenes : [], byIdx = {};
  scenesArr.forEach(s => { if (s && s.index) byIdx[Number(s.index)] = s; });
  const merged = plan.slots.map((slot, pos) => {
    const ai = byIdx[slot.index] || scenesArr[pos] || {};
    return Object.assign({}, slot, {
      visualPrompt: String(ai.visual_prompt || '').trim() || (plan.visualDirective + ' Scene illustrating: ' + slot.spokenExcerpt.slice(0, 140)),
      cameraMotion: String(ai.camera_motion || 'gentle slow push-in').trim(),
      moodPalette: String(ai.mood_palette || '').trim(),
      negativePrompt: String(ai.negative_prompt || 'text, subtitles, watermark, logo, distorted anatomy').trim()
    });
  });
  const manifest = {
    studioVersion: STUDIO_VERSION, episodeName: plan.episodeName, producedDate: Utilities.formatDate(new Date(), 'Africa/Cairo', 'yyyy-MM-dd'),
    rights: cfg.rightsTag || DEFAULT_RIGHTS_TAG, modelUsed: llmRes.model, themeKey: plan.themeKey, aspectRatio: plan.aspectRatio,
    rawDurationSec: plan.rawDurSec, tempoDecrease: plan.tempoDecrease, adjustedDurationSec: plan.adjustedDurSec,
    promptCount: merged.length, visualBible: String(parsed.visual_bible || '').trim(), prompts: merged
  };
  const txtLines = ['================================================================================', 'GOOGLE FLOW IMAGE GENERATION PACK — ' + plan.episodeName, 'Date: ' + manifest.producedDate + ' | Rights: ' + manifest.rights, 'Theme: ' + plan.themeLabel + ' | Aspect: ' + plan.aspectRatio + ' | Prompts: ' + merged.length, '================================================================================', manifest.visualBible ? ('\nVISUAL CONTINUITY BIBLE:\n' + manifest.visualBible + '\n') : ''];
  merged.forEach(sc => { txtLines.push('--- [IMAGE #' + String(sc.index).padStart(3, '0') + ' / ' + String(merged.length).padStart(3, '0') + '] ---', 'FILE_NAME : ' + sc.imageFilename, 'TIMESTAMP : ' + sc.startSrt + ' --> ' + sc.endSrt + ' (' + sc.timestampTag + ')', 'EXCERPT   : ' + sc.spokenExcerpt, 'FLOW_PROMPT (' + plan.aspectRatio + '):\n' + sc.visualPrompt, 'CAMERA    : ' + sc.cameraMotion + (sc.moodPalette ? (' | PALETTE: ' + sc.moodPalette) : ''), 'NEGATIVE  : ' + sc.negativePrompt, ''); });
  const txtBody = txtLines.join('\n'), loc = getActiveHubAndEpisodeFolder_(cfg, true);
  const jsonFile = saveBlobToDriveFolder_(loc.target.id, plan.episodeName + '_Flow_Prompts.json', Utilities.newBlob(JSON.stringify(manifest, null, 2), 'application/json', plan.episodeName + '_Flow_Prompts.json'), true);
  const txtFile = saveBlobToDriveFolder_(loc.target.id, plan.episodeName + '_Flow_Prompts.txt', Utilities.newBlob(txtBody, 'text/plain', plan.episodeName + '_Flow_Prompts.txt'), true);
  return { ok: true, model: llmRes.model, promptCount: merged.length, txtPreview: txtBody, jsonFile: jsonFile, txtFile: txtFile };
}

// ---------------------------------------------------------------------
// 6. GAS-Safe Single-Chunk TTS Synthesizer (3-Step Fallback + Drive Cache)
// ---------------------------------------------------------------------
function buildSpeechConfigGas_(isDual, s1, v1, s2, v2, textNorm, singleSpeakerLabel, forceOmit) {
  const tn = (!forceOmit && (textNorm === 'enabled' || textNorm === 'disabled')) ? textNorm : 'omit';
  if (isDual) {
    const s1c = String(s1 || 'Speaker 1').trim();
    let s2c = String(s2 || 'Speaker 2').trim();
    if (s1c.toLowerCase() === s2c.toLowerCase()) s2c += ' 2';
    const cfg = { speakers: [{ speaker: s1c, voice: String(v1 || 'Charon').trim() }, { speaker: s2c, voice: String(v2 || 'Sulafat').trim() }] };
    if (tn !== 'omit') cfg.text_normalization = tn;
    return cfg;
  }
  if (tn !== 'omit') {
    const item = { voice: String(v1 || 'Charon').trim() };
    if (singleSpeakerLabel) item.speaker = String(singleSpeakerLabel).trim();
    return { speakers: [item], text_normalization: tn };
  }
  return [{ voice: String(v1 || 'Charon').trim() }];
}

function buildTtsContentArrayGas_(turns, s1, s2, isDual, singleSpeakerLabel, emitSingleAnnot) {
  const s1c = String(s1 || 'Speaker 1').trim();
  let s2c = String(s2 || 'Speaker 2').trim();
  if (isDual && s1c.toLowerCase() === s2c.toLowerCase()) s2c += ' 2';
  const spkMap = {}; spkMap[s1c.toLowerCase()] = s1c; spkMap[s2c.toLowerCase()] = s2c;
  const out = [];
  (turns || []).forEach(t => {
    if (!t || !String(t.text || '').trim()) return;
    const annot = { type: 'speech_metadata' };
    if (String(t.style || '').trim()) annot.style = String(t.style).trim();
    if (isDual) annot.speaker = spkMap[String(t.speaker || s1c).trim().toLowerCase()] || s1c;
    else if (emitSingleAnnot && singleSpeakerLabel) annot.speaker = String(singleSpeakerLabel).trim();
    const item = { type: 'text', text: String(t.text).trim() };
    if (Object.keys(annot).length > 1) item.annotations = [annot];
    out.push(item);
  });
  return out;
}

function buildWavHeaderBytes_(pcmByteLength, sampleRate) {
  const sr = sampleRate || 24000, buf = new ArrayBuffer(44), dv = new DataView(buf);
  const wStr = (off, str) => { for (let i = 0; i < str.length; i++) dv.setUint8(off + i, str.charCodeAt(i)); };
  wStr(0, 'RIFF'); dv.setUint32(4, 36 + pcmByteLength, true); wStr(8, 'WAVE'); wStr(12, 'fmt ');
  dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
  dv.setUint32(24, sr, true); dv.setUint32(28, sr * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
  wStr(36, 'data'); dv.setUint32(40, pcmByteLength, true);
  return Array.from(new Uint8Array(buf)).map(b => b > 127 ? b - 256 : b);
}

function stripRiffHeaderBytes_(bytes) {
  if (bytes.length >= 44 && bytes[0] === 82 && bytes[1] === 73 && bytes[2] === 70 && bytes[3] === 70) {
    for (let i = 12; i < Math.min(bytes.length - 8, 512); i++) {
      if (bytes[i] === 100 && bytes[i + 1] === 97 && bytes[i + 2] === 116 && bytes[i + 3] === 97) return bytes.slice(i + 8);
    }
    return bytes.slice(44);
  }
  return bytes;
}

function extractWavBytesFromInteraction_(respObj) {
  const blocks = [];
  const collect = cb => { if (cb && typeof cb === 'object' && (cb.type === 'audio' || String(cb.mime_type || '').toLowerCase().indexOf('audio/') === 0) && cb.data) blocks.push({ data: String(cb.data), mime: String(cb.mime_type || '') }); };
  if (respObj.output_audio && respObj.output_audio.data) blocks.push({ data: String(respObj.output_audio.data), mime: String(respObj.output_audio.mime_type || '') });
  if (!blocks.length && Array.isArray(respObj.steps)) respObj.steps.forEach(s => { if (s && Array.isArray(s.content)) s.content.forEach(collect); });
  if (!blocks.length && Array.isArray(respObj.outputs)) respObj.outputs.forEach(collect);
  if (!blocks.length) return null;
  if (blocks.length === 1) {
    const dec = Utilities.base64Decode(blocks[0].data.replace(/^data:audio\/[^;]+;base64,/i, '').replace(/\s+/g, ''));
    if (dec.length >= 12 && dec[0] === 82 && dec[1] === 73 && dec[2] === 70 && dec[3] === 70) return dec;
    const mRate = blocks[0].mime.match(/rate=(\d+)/i);
    return buildWavHeaderBytes_(dec.length, mRate ? parseInt(mRate[1], 10) : 24000).concat(dec);
  }
  const mRate = blocks[0].mime.match(/rate=(\d+)/i), sr = mRate ? parseInt(mRate[1], 10) : 24000;
  let pcmAll = [];
  blocks.forEach(blk => { pcmAll = pcmAll.concat(stripRiffHeaderBytes_(Utilities.base64Decode(blk.data.replace(/^data:audio\/[^;]+;base64,/i, '').replace(/\s+/g, '')))); });
  return buildWavHeaderBytes_(pcmAll.length, sr).concat(pcmAll);
}

function computeChunkCacheName_(ttsModel, speechCfg, contentItems) {
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, JSON.stringify({ v: 4, sr: 24000, m: ttsModel, sc: speechCfg, c: contentItems }), Utilities.Charset.UTF_8);
  return digest.slice(0, 12).map(b => ('0' + (b & 0xff).toString(16)).slice(-2)).join('') + '.wav';
}

function callTtsRestOnceGas_(ttsModel, contentItems, speechCfg, rotationMode) {
  const url = 'https://generativelanguage.googleapis.com/v1beta/interactions';
  const body = { model: ttsModel, input: [{ type: 'user_input', content: contentItems }], response_format: { type: 'audio', mime_type: 'audio/wav', sample_rate: 24000 }, generation_config: { speech_config: speechCfg } };
  const keys = getOrderedCandidateKeys_(ttsModel, rotationMode);
  let lastErr = '';
  for (let i = 0; i < keys.length; i++) {
    const { key, label } = keys[i];
    const resp = UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', headers: { 'x-goog-api-key': key }, payload: JSON.stringify(body), muteHttpExceptions: true });
    const code = resp.getResponseCode(), txt = resp.getContentText('UTF-8') || '';
    if (code === 200) {
      const wavBytes = extractWavBytesFromInteraction_(JSON.parse(txt));
      if (!wavBytes || wavBytes.length <= 44) { lastErr = 'Empty audio payload on ' + ttsModel + ' (' + label + ')'; continue; }
      clearKeyFailure_(key, ttsModel);
      return { wavBytes: wavBytes, keyLabel: label, model: ttsModel };
    }
    const cls = classifyApiErrorGas_(code, txt);
    lastErr = 'REST ' + code + ' (' + label + '): ' + txt.slice(0, 180);
    if (cls.kind === 'fatal') throw new Error(lastErr);
    markKeyFailure_(key, ttsModel, cls.kind, cls.waitSec);
  }
  throw new Error(lastErr || ('TTS failed on ' + ttsModel));
}

function synthesizeSingleChunkGas_(payload) {
  const cfg = loadStudioConfig_(), turns = payload.turns || [];
  if (!turns.length) throw new Error('Chunk has 0 turns.');
  const isDual = (payload.dialogueType || cfg.dialogueType) !== 'single';
  const s1 = payload.s1Name || cfg.s1Name, v1 = payload.s1Voice || cfg.s1Voice;
  const s2 = payload.s2Name || cfg.s2Name, v2 = payload.s2Voice || cfg.s2Voice;
  const ttsModel = payload.ttsModel || cfg.ttsModel || 'gemini-3.8-flash-tts', textNorm = payload.textNormalization || cfg.textNormalization || 'omit';
  const resumeCache = (payload.resumeChunkCache !== undefined) ? Boolean(payload.resumeChunkCache) : Boolean(cfg.resumeChunkCache);
  const allowShift = (payload.autoShiftTts !== undefined) ? Boolean(payload.autoShiftTts) : Boolean(cfg.autoShiftTts);
  const chunkIndex = Number(payload.chunkIndex || 1);
  const sc1 = buildSpeechConfigGas_(isDual, s1, v1, s2, v2, textNorm, null, false);
  const ci1 = buildTtsContentArrayGas_(turns, s1, s2, isDual, null, false);
  const cacheName = computeChunkCacheName_(ttsModel, sc1, ci1);
  const cFolder = getDriveChunkCacheFolder_(cfg, resumeCache);

  if (resumeCache && cFolder) {
    const hits = Drive.Files.list({ q: "'" + escapeDriveQuery_(cFolder.id) + "' in parents and name = '" + escapeDriveQuery_(cacheName) + "' and trashed = false", fields: 'files(id, name, size)', pageSize: 2, supportsAllDrives: true, includeItemsFromAllDrives: true });
    if (hits && hits.files && hits.files.length > 0 && Number(hits.files[0].size || 0) > 44) {
      const fId = hits.files[0].id;
      const dlResp = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(fId) + '?alt=media&supportsAllDrives=true', { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
      if (dlResp.getResponseCode() === 200) {
        const bytes = dlResp.getContent();
        return { ok: true, cacheHit: true, cacheFileId: fId, modelUsed: ttsModel, keyLabel: 'Drive Cache', wavBase64: Utilities.base64Encode(bytes), byteLength: bytes.length };
      }
    }
  }

  let result;
  try { result = callTtsRestOnceGas_(ttsModel, ci1, sc1, cfg.keyRotationMode); }
  catch (err1) {
    const msg = String(err1.message || '');
    if (!isDual && msg.indexOf('REST 400') !== -1 && (textNorm === 'enabled' || textNorm === 'disabled')) {
      try {
        const sc2 = buildSpeechConfigGas_(false, s1, v1, s2, v2, textNorm, 'narrator', false);
        const ci2 = buildTtsContentArrayGas_(turns, s1, s2, false, 'narrator', true);
        result = callTtsRestOnceGas_(ttsModel, ci2, sc2, cfg.keyRotationMode);
      } catch (err2) {
        result = callTtsRestOnceGas_(ttsModel, ci1, buildSpeechConfigGas_(false, s1, v1, s2, v2, 'omit', null, true), cfg.keyRotationMode);
      }
    } else if (allowShift && ttsModel === 'gemini-3.8-flash-tts' && !/REST 40[013]/.test(msg) && (chunkIndex === 1 || cfg.allowMidEpisodeTtsShift)) {
      result = callTtsRestOnceGas_('gemini-3.8-flash-lite-tts', ci1, sc1, cfg.keyRotationMode);
    } else throw err1;
  }

  let cacheFileId = '';
  if (resumeCache && cFolder) {
    try { cacheFileId = saveBlobToDriveFolder_(cFolder.id, cacheName, Utilities.newBlob(result.wavBytes, 'audio/wav', cacheName), true).id; } catch (e) {}
  }
  return { ok: true, cacheHit: false, cacheFileId: cacheFileId, modelUsed: result.model, keyLabel: result.keyLabel, wavBase64: Utilities.base64Encode(result.wavBytes), byteLength: result.wavBytes.length };
}

// ---------------------------------------------------------------------
// 7. Validator, Drive Export, Dual-Host Router & 0-API Backend Self-Test
// ---------------------------------------------------------------------
function runStartupValidatorGas_(opts) {
  const cfg = loadStudioConfig_(), keys = getAllApiKeys_(), loc = getActiveHubAndEpisodeFolder_(cfg, true);
  let driveOk = false, driveNote = '';
  if (loc && loc.hub) {
    try {
      const probe = saveBlobToDriveFolder_(loc.hub.id, '.monad_gas_probe.tmp', Utilities.newBlob('ok', 'text/plain'), true);
      Drive.Files.remove(probe.id, { supportsAllDrives: true });
      driveOk = true; driveNote = (loc.hub.isShortcut ? 'Drive Shortcut' : 'Drive Hub') + ' writable: ' + loc.hub.name;
    } catch (e) { driveNote = 'Drive write failed (check Edit access): ' + e.message; }
  } else driveNote = 'Could not resolve Hub folder: ' + cfg.driveFolder;
  const modelsToCheck = Object.keys(MODEL_THINKING_SUPPORT).filter(m => opts.includePaid || MODEL_THINKING_SUPPORT[m].tier === 'FREE').concat(TTS_MODELS);
  const modelStatus = {}; let validKeys = 0;
  if (keys.length) {
    modelsToCheck.forEach(mid => {
      let okCnt = 0;
      keys.forEach(k => {
        const r = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models/' + mid, { headers: { 'x-goog-api-key': k }, muteHttpExceptions: true });
        if (r.getResponseCode() === 200) { okCnt++; if (mid === modelsToCheck[0]) validKeys++; }
        else if (r.getResponseCode() === 401) markKeyFailure_(k, mid, 'invalid', 0);
      });
      modelStatus[mid] = okCnt > 0 ? ('REACHABLE (' + okCnt + '/' + keys.length + ')') : 'BLOCKED';
    });
  }
  return { ok: true, driveOk: driveOk, driveNote: driveNote, keysTotal: keys.length, keysValid: validKeys, models: modelStatus };
}

function saveFinalExportToDriveGas_(payload) {
  const cfg = loadStudioConfig_(), loc = getActiveHubAndEpisodeFolder_(cfg, true);
  const bytes = Utilities.base64Decode(String(payload.audioBase64 || ''));
  const fileName = sanitizeFsName_(payload.fileName || 'Tagged_Episode.wav', 'Tagged_Episode.wav');
  const savedAudio = saveBlobToDriveFolder_(loc.target.id, fileName, Utilities.newBlob(bytes, payload.mimeType || 'audio/wav', fileName), false);
  let savedSrt = null;
  if (payload.srtText && String(payload.srtText).trim()) {
    const srtName = fileName.replace(/\.[^.]+$/, '') + '.srt';
    savedSrt = saveBlobToDriveFolder_(loc.target.id, srtName, Utilities.newBlob('\uFEFF' + String(payload.srtText), 'text/plain', srtName), true);
  }
  const purged = (cfg.autoPurgeCache && Array.isArray(payload.usedCacheIds) && payload.usedCacheIds.length)
    ? clearDriveChunkCache_(cfg, payload.usedCacheIds)
    : (enforceDriveCacheBudget_(cfg), { removed: 0, freedMb: 0 });
  return { ok: true, audioFile: savedAudio, srtFile: savedSrt, episodeFolder: loc.episodeName, cachePurged: purged };
}

function dispatchApi_(action, payload, token) {
  if (!verifyRequestToken_(token)) throw new Error('Unauthorized: invalid APP_SECRET passcode.');
  const p = payload || {}, cfg = loadStudioConfig_();
  switch (action) {
    case 'bootstrap': {
      const loc = getActiveHubAndEpisodeFolder_(cfg, false);
      const episodes = (loc && loc.epRoot) ? listFilesInFolderV3_(loc.epRoot.id, f => f.mimeType === 'application/vnd.google-apps.folder', 60).map(f => f.name) : [];
      return { ok: true, version: STUDIO_VERSION, buildTs: STUDIO_BUILD_TS, config: cfg, keyPool: getKeyPoolSummary_(cfg.ttsModel), passcodeProtected: Boolean(getSecretStore_().getProperty('MONAD_APP_SECRET')), hub: loc.hub, episodes: episodes, skills: loadLatestThreeSkillDocs_(cfg.skillsFolder, false), models: MODEL_THINKING_SUPPORT, flowThemes: FLOW_THEME_STYLES };
    }
    case 'saveConfig': return { ok: true, config: saveStudioConfig_(p) };
    case 'saveKeys': return saveApiKeysSecure_(p.primaryKey, p.backupKeys);
    case 'clearKeys': return clearApiKeysSecure_();
    case 'resetCooldowns': return resetKeyHealthCache_();
    case 'setPasscode': return setAppPasscode_(p.passcode);
    case 'syncSkills': return { ok: true, skills: loadLatestThreeSkillDocs_(p.skillsFolder || cfg.skillsFolder, true) };
    case 'getSkillPack': return { ok: true, text: getLiveSkillPolicyPack_(12000) };
    case 'validate': return runStartupValidatorGas_(p);
    case 'createEpisode': {
      const loc = getActiveHubAndEpisodeFolder_(cfg, true), epRoot = loc.epRoot || findOrCreateChildFolder_(loc.hub.id, EPISODES_DIR_NAME, true);
      const sub = findOrCreateChildFolder_(epRoot.id, sanitizeFsName_(p.name, 'Episode_New'), true);
      saveStudioConfig_({ selectedEpisodeFolder: sub.name });
      return { ok: true, folder: sub };
    }
    case 'listDriveFiles': {
      const loc = getActiveHubAndEpisodeFolder_(cfg, false);
      const targetId = p.scope === 'sessions' ? (findOrCreateChildFolder_(loc.hub.id, SAVED_SESSIONS_DIR_NAME, false) || {}).id : (p.scope === 'hub' ? (loc.hub || {}).id : (loc.target || {}).id);
      const extRe = p.kind === 'audio' ? /\.(mp3|wav|m4a|ogg|opus|flac|aac|mp4|webm)$/i : /\.json$/i;
      return { ok: true, files: listFilesInFolderV3_(targetId, f => extRe.test(f.name), 100) };
    }
    case 'readDriveText': return { ok: true, text: readDriveTextFileById_(p.fileId) };
    case 'readDriveBinary': {
      const dl = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(p.fileId) + '?alt=media&supportsAllDrives=true', { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
      if (dl.getResponseCode() !== 200) throw new Error('Drive binary read failed (' + dl.getResponseCode() + ')');
      return { ok: true, base64: Utilities.base64Encode(dl.getContent()) };
    }
    case 'saveJsonToDrive': {
      const loc = getActiveHubAndEpisodeFolder_(cfg, true), dir = (p.scope === 'sessions') ? findOrCreateChildFolder_(loc.hub.id, SAVED_SESSIONS_DIR_NAME, true) : loc.target;
      const fn = sanitizeFsName_(p.fileName || 'script.json', 'script.json');
      return { ok: true, file: saveBlobToDriveFolder_(dir.id, fn, Utilities.newBlob(String(p.content || '[]'), 'application/json', fn), true) };
    }
    case 'p1Llm': return Object.assign({ ok: true }, runP1CascadeGas_(p));
    case 'generateFlow': return generateAndSaveFlowPromptsGas_(p);
    case 'ttsChunk': return synthesizeSingleChunkGas_(p);
    case 'saveMasterAudio': return saveFinalExportToDriveGas_(p);
    case 'purgeCache': return Object.assign({ ok: true }, clearDriveChunkCache_(cfg));
    case 'sweepCache': return Object.assign({ ok: true }, enforceDriveCacheBudget_(cfg));
    case 'selfTest': return runGasBackendSelfTest();
    default: throw new Error('Unknown action: ' + action);
  }
}

function doGet() {
  return HtmlService.createHtmlOutputFromFile('index').setTitle('MONAD TTS Studio ' + STUDIO_VERSION).setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function doPost(e) {
  let out;
  try {
    const req = JSON.parse((e && e.postData && e.postData.contents) ? e.postData.contents : '{}');
    out = dispatchApi_(req.action, req.payload, req.token);
  } catch (err) { out = { ok: false, error: String(err && err.message ? err.message : err) }; }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function gasInvoke(action, payload, token) {
  try { return dispatchApi_(action, payload, token); }
  catch (err) { return { ok: false, error: String(err && err.message ? err.message : err) }; }
}

function runGasBackendSelfTest() {
  const checks = [], rec = (name, ok, detail) => checks.push({ test: name, status: ok ? 'PASS' : 'FAIL', detail: detail });
  const cfg = loadStudioConfig_();
  rec('1. PropertiesService Config', Boolean(cfg && cfg.ttsModel), 'model=' + cfg.ttsModel + ' | cap=' + cfg.driveCacheMaxMb + 'MB');
  const hdr = buildWavHeaderBytes_(48000, 24000);
  rec('2. 44-Byte RIFF WAV Header Builder', hdr.length === 44 && hdr[0] === 82, 'len=' + hdr.length);
  const scD = buildSpeechConfigGas_(true, 'S1', 'Charon', 'S2', 'Sulafat', 'omit', null, false);
  const scS = buildSpeechConfigGas_(false, 'S1', 'Sulafat', '', '', 'omit', null, false);
  rec('3. Gemini 3.8 Speech Config Builder', Array.isArray(scS) && Array.isArray(scD.speakers), 'Single=Array | Dual=SpeakersObj');
  const hName = computeChunkCacheName_('gemini-3.8-flash-tts', scD, [{ type: 'text', text: 'test' }]);
  rec('4. SHA-256 Chunk Cache Key', /^[0-9a-f]{24}\.wav$/.test(hName), hName);
  const norm = normalizeDriveFolderHint_('/content/drive/My Drive/MONAD_TTS_Shared_Hub');
  rec('5. Colab Drive Path Alias Normalizer (GAS-007)', norm === 'MONAD_TTS_Shared_Hub', norm);
  try {
    const loc = getActiveHubAndEpisodeFolder_(cfg, true);
    rec('6. Drive API v3 Hub & Shortcut Resolver', Boolean(loc && loc.hub && loc.hub.id), 'Hub=' + loc.hub.name + ' | Shortcut=' + loc.hub.isShortcut);
  } catch (e) { rec('6. Drive API v3 Hub & Shortcut Resolver', false, e.message); }
  return { ok: checks.every(c => c.status === 'PASS'), version: STUDIO_VERSION, buildTs: STUDIO_BUILD_TS, checks: checks };
}
// === VERIFIED COMPLETE Code.gs (v4.0.1 — 2026-12-24 22:51 EET) ===
