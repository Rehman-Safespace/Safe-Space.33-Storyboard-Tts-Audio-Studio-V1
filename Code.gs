const STUDIO_VERSION = "3.0.0";
const PIN_PROPERTY = "MONAD_STUDIO_PIN";
const ROOT_ID_PROPERTY = "MONAD_STUDIO_ROOT_ID";
const FLOW_ID_PROPERTY = "MONAD_STUDIO_FLOW_ID";
const DRIVE_FOLDER_MIME = "application/vnd.google-apps.folder";
const DRIVE_SHORTCUT_MIME = "application/vnd.google-apps.shortcut";
const MAX_INLINE_BYTES = 18 * 1024 * 1024;
const MAX_UPLOAD_BYTES = 35 * 1024 * 1024;
const MAX_UPLOAD_CHUNKS = 18;
const MAX_TEXT_BYTES = 2 * 1024 * 1024;

/**
 * Run this once from the Apps Script editor as the owner.
 * The generated PIN is shown only in this execution's log; save it privately.
 */
function setupStudioBackend() {
  const props = PropertiesService.getScriptProperties();
  const root = getOrCreateFolder_(DriveApp.getRootFolder(), "MONAD_TTS_Shared_Hub");
  getOrCreateFolder_(root, "Episodes");
  getOrCreateFolder_(root, "Flow");
  getOrCreateFolder_(root, "Shorts");
  getOrCreateFolder_(root, "Renders");
  getOrCreateFolder_(root, ".upload_staging");

  props.setProperty(ROOT_ID_PROPERTY, root.getId());
  if (!props.getProperty(FLOW_ID_PROPERTY)) {
    props.setProperty(FLOW_ID_PROPERTY, getOrCreateFolder_(root, "Flow").getId());
  }
  let pin = props.getProperty(PIN_PROPERTY);
  if (!pin) {
    pin = Array.from({ length: 4 }, () => Utilities.getUuid().replace(/-/g, "")).join("");
    props.setProperty(PIN_PROPERTY, pin);
    Logger.log("Copy this one-time Studio PIN into the app's PIN field: " + pin);
  } else {
    Logger.log("Studio backend is already configured. Existing PIN was not displayed or changed.");
  }
  Logger.log("Studio Drive hub: " + root.getName() + " (" + root.getId() + ")");
}

function resetStudioPin() {
  const pin = Array.from({ length: 4 }, () => Utilities.getUuid().replace(/-/g, "")).join("");
  PropertiesService.getScriptProperties().setProperty(PIN_PROPERTY, pin);
  Logger.log("Copy this one-time replacement Studio PIN into the app's PIN field: " + pin);
}

function doGet() {
  return HtmlService.createHtmlOutputFromFile("index")
    .setTitle("MONAD Unified Studio")
    .addMetaTag("viewport", "width=device-width, initial-scale=1");
}

function doPost(e) {
  try {
    const body = e && e.postData && e.postData.contents;
    if (!body) throw new Error("Missing JSON request body.");
    const request = JSON.parse(body);
    return jsonOutput_(handleStudioRequest(request));
  } catch (error) {
    return jsonOutput_({ ok: false, message: safeError_(error) });
  }
}

/**
 * Apps Script HTML Service entry point and JSON web-app dispatcher.
 * The browser sends the same authenticated action payload through either path.
 */
function handleStudioRequest(request) {
  if (!request || typeof request !== "object" || Array.isArray(request)) {
    throw new Error("Invalid request.");
  }
  authorize_(request.pin);

  const action = String(request.action || "");
  let result;
  switch (action) {
    case "ping":
      result = actionPing_();
      break;
    case "listEpisodes":
      result = actionListEpisodes_();
      break;
    case "listEpisodeFiles":
      result = actionListEpisodeFiles_(request);
      break;
    case "loadDriveFileById":
      result = actionLoadFileById_(request.fileId, request.episodeSlug);
      break;
    case "listFlowImages":
      result = actionListFlowImages_(request);
      break;
    case "fetchFlowImages":
      result = actionFetchFlowImages_(request);
      break;
    case "browseFolders":
      result = actionBrowseFolders_(request);
      break;
    case "setRootFolder":
      result = actionSetRootFolder_(request.rootFolderId);
      break;
    case "setFlowFolder":
      result = actionSetFlowFolder_(request.folderId);
      break;
    case "saveFile":
      result = actionSaveFile_(request);
      break;
    case "loadFile":
      result = actionLoadFile_(request);
      break;
    case "saveShortClip":
      result = actionSaveShortClip_(request);
      break;
    case "saveMediaChunk":
      result = actionSaveMediaChunk_(request);
      break;
    case "finalizeMediaUpload":
      result = actionFinalizeMediaUpload_(request);
      break;
    case "saveTtsBundle":
      result = actionSaveTtsBundle_(request);
      break;
    case "saveFlowPackage":
      result = actionSaveFlowPackage_(request);
      break;
    case "saveRenderJob":
      result = actionSaveRenderJob_(request);
      break;
    case "setPin":
      result = actionSetPin_(request);
      break;
    default:
      throw new Error("Unsupported Drive action.");
  }
  return Object.assign({ ok: true }, result || {});
}

function authorize_(providedPin) {
  const expected = PropertiesService.getScriptProperties().getProperty(PIN_PROPERTY);
  if (!expected) throw new Error("Run setupStudioBackend() in the Apps Script editor first.");
  if (!constantTimeEqual_(String(providedPin || ""), expected)) {
    throw new Error("Invalid Studio PIN.");
  }
}

function actionPing_() {
  const root = getRootFolder_();
  const flow = getFlowFolder_();
  return {
    version: STUDIO_VERSION,
    rootFolder: root.getName(),
    rootFolderId: root.getId(),
    pinnedFlowFolder: { folderId: flow.getId(), folderName: flow.getName() }
  };
}

function actionListEpisodes_() {
  const folder = getOrCreateFolder_(getRootFolder_(), "Episodes");
  const it = folder.getFolders();
  const episodes = [];
  while (it.hasNext() && episodes.length < 500) {
    const item = it.next();
    episodes.push({ id: item.getId(), name: item.getName(), location: "Episodes" });
  }
  episodes.sort((a, b) => a.name.localeCompare(b.name));
  return { episodes: episodes };
}

function actionListEpisodeFiles_(request) {
  const episode = getEpisodeFolder_(request.episodeSlug, false);
  const folders = [
    { folder: episode, location: "Episode" },
    { folder: getFlowFolder_(), location: "Flow" },
    { folder: getOrCreateFolder_(getRootFolder_(), "Shorts"), location: "Shorts" },
    { folder: getOrCreateFolder_(getRootFolder_(), "Renders"), location: "Renders" }
  ];
  const files = [];
  folders.forEach((entry) => {
    if (!entry.folder) return;
    const it = entry.folder.getFiles();
    while (it.hasNext() && files.length < 500) {
      const file = it.next();
      files.push({
        id: file.getId(),
        name: file.getName(),
        mimeType: file.getMimeType(),
        location: entry.location,
        modifiedTime: file.getLastUpdated().toISOString()
      });
    }
  });
  files.sort((a, b) => b.modifiedTime.localeCompare(a.modifiedTime));
  return { files: files };
}

function actionLoadFileById_(fileId, episodeSlug) {
  const file = getDriveFile_(fileId);
  if (!isAllowedFile_(file, episodeSlug)) throw new Error("That file is outside the configured Studio folders.");
  const mimeType = file.mimeType || "application/octet-stream";
  const size = Number(file.size || 0);
  if (size > MAX_INLINE_BYTES) {
    return { tooLargeForInline: true, url: file.webViewLink || DriveApp.getFileById(file.id).getUrl() };
  }

  if (mimeType === "application/vnd.google-apps.document") {
    const exported = Drive.Files.export(file.id, "text/plain");
    return { name: file.name + ".txt", mimeType: "text/plain", isText: true, content: exported.getDataAsString("UTF-8") };
  }
  if (isTextFile_(file.name, mimeType)) {
    return {
      name: file.name,
      mimeType: mimeType,
      isText: true,
      content: DriveApp.getFileById(file.id).getBlob().getDataAsString("UTF-8")
    };
  }
  const bytes = DriveApp.getFileById(file.id).getBlob().getBytes();
  return { name: file.name, mimeType: mimeType, base64: Utilities.base64Encode(bytes) };
}

function actionListFlowImages_(request) {
  const folder = requestedFlowFolder_(request.folderId);
  const it = folder.getFiles();
  const images = [];
  while (it.hasNext() && images.length < 500) {
    const file = it.next();
    if (!String(file.getMimeType()).startsWith("image/")) continue;
    images.push({
      id: file.getId(),
      name: file.getName(),
      cleanName: file.getName().replace(/\.[^.]+$/, ""),
      mimeType: file.getMimeType(),
      modifiedTime: file.getLastUpdated().toISOString()
    });
  }
  images.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  return { images: images };
}

function actionFetchFlowImages_(request) {
  const folder = requestedFlowFolder_(request.folderId);
  const requested = Array.isArray(request.fileIds) ? request.fileIds.slice(0, 4) : [];
  const images = [];
  requested.forEach((id) => {
    try {
      const file = getDriveFile_(id);
      if (!file.parents || file.parents.indexOf(folder.getId()) === -1 ||
          !String(file.mimeType || "").startsWith("image/") ||
          Number(file.size || 0) > MAX_INLINE_BYTES) {
        return;
      }
      const bytes = DriveApp.getFileById(file.id).getBlob().getBytes();
      images.push({
        id: file.id,
        name: file.name,
        cleanName: file.name.replace(/\.[^.]+$/, ""),
        mimeType: file.mimeType,
        base64: Utilities.base64Encode(bytes)
      });
    } catch (error) {
      Logger.log("Skipped Flow image " + String(id) + ": " + safeError_(error));
    }
  });
  return { images: images };
}

function actionBrowseFolders_(request) {
  const sharedOnly = Boolean(request.sharedWithMe);
  const folderId = String(request.folderId || "");
  const currentId = folderId || DriveApp.getRootFolder().getId();
  const current = folderId ? resolveFolder_(folderId) : null;
  const currentName = current ? current.name : (sharedOnly ? "Shared with me" : "My Drive");
  const escapedSearch = String(request.search || "").trim().replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  const clauses = ["trashed = false", "(mimeType = '" + DRIVE_FOLDER_MIME + "' or mimeType = '" + DRIVE_SHORTCUT_MIME + "')"];
  if (folderId) clauses.push("'" + folderId + "' in parents");
  else if (sharedOnly) clauses.push("sharedWithMe = true");
  else clauses.push("'" + currentId + "' in parents");
  if (escapedSearch) clauses.push("name contains '" + escapedSearch + "'");

  const response = Drive.Files.list({
    q: clauses.join(" and "),
    pageSize: 100,
    orderBy: "name",
    fields: "files(id,name,mimeType,parents,shortcutDetails(targetId,targetMimeType)),nextPageToken",
    includeItemsFromAllDrives: true,
    supportsAllDrives: true
  });
  const folders = (response.files || []).map((file) => {
    const isShortcut = file.mimeType === DRIVE_SHORTCUT_MIME;
    const target = isShortcut ? file.shortcutDetails : null;
    return {
      id: target && target.targetMimeType === DRIVE_FOLDER_MIME ? target.targetId : file.id,
      name: file.name,
      isShortcut: isShortcut && target && target.targetMimeType === DRIVE_FOLDER_MIME
    };
  }).filter((folder, index) => {
    const source = response.files[index];
    return source.mimeType === DRIVE_FOLDER_MIME ||
      (source.mimeType === DRIVE_SHORTCUT_MIME && source.shortcutDetails &&
       source.shortcutDetails.targetMimeType === DRIVE_FOLDER_MIME);
  });

  let parentId = "";
  if (folderId) {
    const meta = Drive.Files.get(folderId, { fields: "parents", supportsAllDrives: true });
    parentId = meta.parents && meta.parents.length ? meta.parents[0] : "";
  }
  return {
    current: { id: currentId, name: currentName },
    parentId: parentId,
    folders: folders
  };
}

function actionSetRootFolder_(folderId) {
  const folder = resolveFolder_(folderId);
  PropertiesService.getScriptProperties().setProperty(ROOT_ID_PROPERTY, folder.id);
  return { folderId: folder.id, folderName: folder.name };
}

function actionSetFlowFolder_(folderId) {
  const folder = resolveFolder_(folderId);
  PropertiesService.getScriptProperties().setProperty(FLOW_ID_PROPERTY, folder.id);
  return { folderId: folder.id, folderName: folder.name };
}

function actionSaveFile_(request) {
  const name = safeFileName_(request.fileName);
  const content = String(request.content == null ? "" : request.content);
  if (Utilities.newBlob(content).getBytes().length > MAX_TEXT_BYTES) throw new Error("Text file exceeds the 2 MB limit.");
  const folder = scopeFolder_(request.scope, request.episodeSlug);
  const file = writeTextFile_(folder, name, content, String(request.mimeType || "text/plain"), request.overwrite !== false);
  return { fileId: file.getId(), fileName: file.getName(), folderName: folder.getName() };
}

function actionLoadFile_(request) {
  const name = safeFileName_(request.fileName);
  const folder = scopeFolder_(request.scope, request.episodeSlug, false);
  const file = findFileByName_(folder, name);
  if (!file) return { found: false };
  if (file.getSize() > MAX_TEXT_BYTES) throw new Error("Text file exceeds the 2 MB read limit.");
  return { found: true, fileName: file.getName(), content: file.getBlob().getDataAsString("UTF-8") };
}

function actionSaveShortClip_(request) {
  const bytes = decodeBase64_(request.mediaBase64, 2 * 1024 * 1024);
  const file = writeBinaryFile_(
    getOrCreateFolder_(getRootFolder_(), "Shorts"),
    safeFileName_(request.fileName),
    String(request.mimeType || "application/octet-stream"),
    bytes,
    true
  );
  if (request.srtText) {
    writeTextFile_(getOrCreateFolder_(getRootFolder_(), "Shorts"), replaceExtension_(file.getName(), ".srt"),
      String(request.srtText), "text/plain", true);
  }
  return { fileId: file.getId(), fileName: file.getName() };
}

function actionSaveMediaChunk_(request) {
  const uploadId = String(request.uploadId || "");
  if (!/^up_[a-z0-9_-]{1,80}$/i.test(uploadId)) throw new Error("Invalid upload ID.");
  const index = Number(request.chunkIndex);
  if (!Number.isInteger(index) || index < 0 || index >= MAX_UPLOAD_CHUNKS) throw new Error("Invalid upload chunk number.");
  const bytes = decodeBase64_(request.chunkBase64, 2 * 1024 * 1024);
  const folder = getOrCreateFolder_(getRootFolder_(), ".upload_staging");
  const chunkName = uploadId + "_" + index + ".chunk";
  const file = writeBinaryFile_(folder, chunkName, "application/octet-stream", bytes, true);
  return { chunkIndex: index, fileId: file.getId() };
}

function actionFinalizeMediaUpload_(request) {
  const uploadId = String(request.uploadId || "");
  if (!/^up_[a-z0-9_-]{1,80}$/i.test(uploadId)) throw new Error("Invalid upload ID.");
  const totalChunks = Number(request.totalChunks);
  if (!Number.isInteger(totalChunks) || totalChunks < 1 || totalChunks > MAX_UPLOAD_CHUNKS) {
    throw new Error("Invalid number of upload chunks.");
  }
  const staging = getOrCreateFolder_(getRootFolder_(), ".upload_staging");
  const chunks = [];
  let totalBytes = 0;
  for (let index = 0; index < totalChunks; index++) {
    const chunk = findFileByName_(staging, uploadId + "_" + index + ".chunk");
    if (!chunk) throw new Error("Upload is missing chunk " + (index + 1) + ".");
    const bytes = chunk.getBlob().getBytes();
    totalBytes += bytes.length;
    if (totalBytes > MAX_UPLOAD_BYTES) throw new Error("Upload exceeds the 35 MB limit.");
    chunks.push({ file: chunk, bytes: bytes });
  }
  const joined = new Uint8Array(totalBytes);
  let offset = 0;
  chunks.forEach((chunk) => {
    joined.set(chunk.bytes, offset);
    offset += chunk.bytes.length;
  });

  const folder = scopeFolder_(request.scope, request.episodeSlug);
  const file = writeBinaryFile_(
    folder,
    safeFileName_(request.fileName),
    String(request.mimeType || "application/octet-stream"),
    Array.from(joined),
    true
  );
  chunks.forEach((chunk) => chunk.file.setTrashed(true));
  return { fileId: file.getId(), fileName: file.getName(), folderName: folder.getName(), size: totalBytes };
}

function actionSaveTtsBundle_(request) {
  const folder = getEpisodeFolder_(request.episodeSlug, true);
  const audioName = safeFileName_(request.audioFileName);
  const audio = decodeBase64_(request.audioBase64, 14 * 1024 * 1024);
  const audioFile = writeBinaryFile_(folder, audioName, String(request.audioMimeType || "audio/mpeg"), audio, true);
  writeTextFile_(folder, replaceExtension_(audioName, "_script.txt"), String(request.scriptText || ""), "text/plain", true);
  writeTextFile_(folder, replaceExtension_(audioName, "_turns.json"), JSON.stringify(request.turnsJson || [], null, 2), "application/json", true);
  writeTextFile_(folder, replaceExtension_(audioName, "_creation.json"), JSON.stringify(request.creationJson || {}, null, 2), "application/json", true);
  return { fileId: audioFile.getId(), fileName: audioFile.getName(), folderName: folder.getName() };
}

function actionSaveFlowPackage_(request) {
  const folder = getFlowFolder_();
  const slug = safeFileName_(request.episodeSlug || "Episode");
  writeTextFile_(folder, slug + "_flow_prompts.txt", String(request.promptsText || ""), "text/plain", true);
  writeTextFile_(folder, slug + "_flow_manifest.json", JSON.stringify(request.manifestJson || {}, null, 2), "application/json", true);
  writeTextFile_(folder, slug + "_captions.srt", String(request.srtText || ""), "text/plain", true);
  return { folderName: folder.getName() };
}

function actionSaveRenderJob_(request) {
  const folder = getEpisodeFolder_(request.episodeSlug, true);
  const name = safeFileName_(request.episodeSlug || "Episode") + "_render_job.json";
  writeTextFile_(folder, name, JSON.stringify(request.job || {}, null, 2), "application/json", true);
  return { folderName: folder.getName(), fileName: name };
}

function actionSetPin_(request) {
  const nextPin = String(request.newPin || "");
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(nextPin)) {
    throw new Error("New PIN must be 32–128 letters, digits, underscores, or hyphens.");
  }
  PropertiesService.getScriptProperties().setProperty(PIN_PROPERTY, nextPin);
  return { message: "Studio PIN updated." };
}

function scopeFolder_(scope, episodeSlug, create) {
  const root = getRootFolder_();
  switch (String(scope || "episode")) {
    case "episode":
      return getEpisodeFolder_(episodeSlug, create !== false);
    case "flow":
      return getFlowFolder_();
    case "shorts":
      return create === false ? findChildFolder_(root, "Shorts") : getOrCreateFolder_(root, "Shorts");
    case "renders":
      return create === false ? findChildFolder_(root, "Renders") : getOrCreateFolder_(root, "Renders");
    default:
      throw new Error("Unsupported Drive folder scope.");
  }
}

function getEpisodeFolder_(slug, create) {
  const episodes = create ? getOrCreateFolder_(getRootFolder_(), "Episodes") : findChildFolder_(getRootFolder_(), "Episodes");
  if (!episodes) return null;
  const name = safeFolderName_(slug || "Episode_01");
  return create ? getOrCreateFolder_(episodes, name) : findChildFolder_(episodes, name);
}

function requestedFlowFolder_(folderId) {
  const chosen = String(folderId || "");
  const configured = PropertiesService.getScriptProperties().getProperty(FLOW_ID_PROPERTY) || "";
  if (chosen && chosen !== configured) {
    const folder = resolveFolder_(chosen);
    return folder;
  }
  return getFlowFolder_();
}

function getRootFolder_() {
  const id = PropertiesService.getScriptProperties().getProperty(ROOT_ID_PROPERTY);
  if (!id) throw new Error("Run setupStudioBackend() in the Apps Script editor first.");
  return DriveApp.getFolderById(id);
}

function getFlowFolder_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty(FLOW_ID_PROPERTY);
  if (id) return DriveApp.getFolderById(id);
  const folder = getOrCreateFolder_(getRootFolder_(), "Flow");
  props.setProperty(FLOW_ID_PROPERTY, folder.getId());
  return folder;
}

function resolveFolder_(id) {
  const cleanId = String(id || "").trim();
  if (!/^[a-zA-Z0-9_-]{10,}$/.test(cleanId)) throw new Error("Invalid Drive folder ID.");
  const item = Drive.Files.get(cleanId, {
  fields: "id,name,mimeType,shortcutDetails(targetId,targetMimeType)",
  supportsAllDrives: true
  });
  if (item.mimeType === DRIVE_SHORTCUT_MIME && item.shortcutDetails &&
      item.shortcutDetails.targetMimeType === DRIVE_FOLDER_MIME) {
    return resolveFolder_(item.shortcutDetails.targetId);
  }
  if (item.mimeType !== DRIVE_FOLDER_MIME) throw new Error("Selected Drive item is not a folder.");
  return { id: item.id, name: item.name };
}

function getDriveFile_(id) {
  const cleanId = String(id || "").trim();
  if (!/^[a-zA-Z0-9_-]{10,}$/.test(cleanId)) throw new Error("Invalid Drive file ID.");
  return Drive.Files.get(cleanId, {
    fields: "id,name,mimeType,size,parents,webViewLink,trashed",
    supportsAllDrives: true
  });
}

function isAllowedFile_(file, episodeSlug) {
  if (!file || file.trashed) return false;
  const allowed = {};
  const root = getRootFolder_();
  allowed[root.getId()] = true;
  [findChildFolder_(root, "Episodes"), findChildFolder_(root, "Shorts"), findChildFolder_(root, "Renders"),
    getFlowFolder_()].forEach((folder) => {
    if (folder) allowed[folder.getId()] = true;
  });
  if (episodeSlug) {
    const episode = getEpisodeFolder_(episodeSlug, false);
    if (episode) allowed[episode.getId()] = true;
  }
  return (file.parents || []).some((parent) => Boolean(allowed[parent]));
}

function getOrCreateFolder_(parent, name) {
  const existing = findChildFolder_(parent, name);
  return existing || parent.createFolder(name);
}

function findChildFolder_(parent, name) {
  const folders = parent.getFoldersByName(name);
  return folders.hasNext() ? folders.next() : null;
}

function findFileByName_(folder, name) {
  if (!folder) return null;
  const files = folder.getFilesByName(name);
  return files.hasNext() ? files.next() : null;
}

function writeTextFile_(folder, name, content, mimeType, overwrite) {
  if (!folder) throw new Error("Drive folder does not exist.");
  if (Utilities.newBlob(content).getBytes().length > MAX_TEXT_BYTES) throw new Error("Text file exceeds the 2 MB limit.");
  const existing = overwrite ? findFileByName_(folder, name) : null;
  if (existing) {
    existing.setContent(content);
    return existing;
  }
  return folder.createFile(name, content, mimeType);
}

function writeBinaryFile_(folder, name, mimeType, bytes, overwrite) {
  if (!folder) throw new Error("Drive folder does not exist.");
  const existing = overwrite ? findFileByName_(folder, name) : null;
  const blob = Utilities.newBlob(bytes, mimeType, name);
  if (existing) {
    Drive.Files.update({ name: name }, existing.getId(), blob, {
      fields: "id,name,mimeType",
      supportsAllDrives: true
    });
    return DriveApp.getFileById(existing.getId());
  }
  const created = Drive.Files.create(
    { name: name, mimeType: mimeType, parents: [folder.getId()] },
    blob,
    { fields: "id,name,mimeType", supportsAllDrives: true }
  );
  return DriveApp.getFileById(created.id);
}

function decodeBase64_(value, maxBytes) {
  const input = String(value || "");
  if (!input || input.length > Math.ceil(maxBytes * 4 / 3) + 8 || !/^[A-Za-z0-9+/]*={0,2}$/.test(input)) {
    throw new Error("Invalid or oversized base64 upload.");
  }
  const bytes = Utilities.base64Decode(input);
  if (bytes.length > maxBytes) throw new Error("Upload exceeds its size limit.");
  return bytes;
}

function isTextFile_(name, mimeType) {
  return String(mimeType || "").startsWith("text/") ||
    /(?:\.json|\.srt|\.vtt|\.txt|\.md)$/i.test(String(name || ""));
}

function safeFileName_(value) {
  const name = String(value || "").trim().replace(/[\/\\:*?"<>|\u0000-\u001f]/g, "_").replace(/^\.+/, "");
  if (!name || name.length > 180) throw new Error("Invalid file name.");
  return name;
}

function safeFolderName_(value) {
  const name = String(value || "Episode_01").trim().replace(/[\/\\:*?"<>|\u0000-\u001f]/g, "_").replace(/^\.+/, "");
  if (!name || name.length > 100) throw new Error("Invalid episode folder name.");
  return name;
}

function replaceExtension_(name, suffix) {
  return String(name).replace(/\.[^.]+$/, "") + suffix;
}

function constantTimeEqual_(left, right) {
  let mismatch = left.length ^ right.length;
  const max = Math.max(left.length, right.length);
  for (let i = 0; i < max; i++) {
    mismatch |= (left.charCodeAt(i % Math.max(1, left.length)) || 0) ^
      (right.charCodeAt(i % Math.max(1, right.length)) || 0);
  }
  return mismatch === 0;
}

function jsonOutput_(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}

function safeError_(error) {
  const message = error && error.message ? String(error.message) : "Request failed.";
  return message.slice(0, 240);
}
