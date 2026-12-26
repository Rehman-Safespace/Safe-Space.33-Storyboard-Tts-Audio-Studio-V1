# 🎙️ MONAD TTS Studio v3.8.0 (2026-12-26 03:40 EET)

Unified **Google Colab + Google Apps Script + GitHub Pages + Google Sites** production suite for **Gemini 3.8 TTS**, **Gemini Helium 4-Mode Script Studio**, **Bumper-Synced BiDi Arabic SRT**, and **Google Flow Storyboard Matrix v2.0 (Nano Banana 3 / 2.1)**.

---

## ✨ Architecture & Verified Dec 26, 2026 Stack
- **API Standard:** Gemini Developer API `v1beta` Interactions (`POST /v1beta/interactions`, `steps` + `outputs`).
- **Flagship Models:**
  - **LLM P1:** `gemini-helium` (default) → `gemini-4-hydrogen` → `gemini-3.8-flash` → `gemini-3.6-flash` → `gemini-3.5-flash-lite`
  - **TTS:** `gemini-3.8-flash-tts` / `gemini-3.8-flash-lite-tts` (`audio/l16` SSE in Colab; `audio/wav` 24kHz chunks in Web App)
  - **Video-Prep Aux (0-RPD probe):** `gemini-transcribe-1` (verbatim word-level timestamps) & `gemini-embedding-2` (N×M alignment)
- **Shared Drive Contract (`Schema v2.0`):** Both Colab and Web App read/write seamlessly to `MyDrive/MONAD_TTS_Shared_Hub/Episodes/<Episode>/`:
  - `studio_config.json` (Zero-Secret — API keys are NEVER persisted to Drive or GitHub)
  - `turns.json` / `saved_sessions/*.json`
  - `*_Flow_Prompts.json` + `.txt` + `.csv` (≤10 imgs/34s `≥3.4s` verified, Bottom-Left Slate Micro-Badge `S001`, bottom `8%` safe margin, separate `visual_prompt_clean` + `visual_slug_keywords` for N×M alignment)
  - `Tagged_<Episode>.wav` / `.mp3` + BiDi RTL Arabic `.srt` (`\u202b...\u202c`)

---

## 🚀 Step 1 — Deploy Backend on Google Apps Script (5 Minutes)
1. Open [script.google.com](https://script.google.com) → **New Project** → Name it `MONAD TTS Studio v3.8.0`.
2. In **Project Settings (⚙️)** → check **"Show `appsscript.json` manifest file in editor"**.
3. Replace **`appsscript.json`** with the provided `appsscript.json` (`timeZone: Africa/Cairo`, `V8`, `USER_DEPLOYING`, `ANYONE_ANONYMOUS`).
4. Replace **`Code.gs`** with the provided `Code.gs`.
5. Click **`+` → HTML** → name it **`Index`** (case-sensitive! GAS saves it as `Index.html`) → paste `index.html` inside it.
6. **Deploy → New deployment → Type: Web app**:
   - **Description:** `MONAD TTS Studio v3.8.0 (2026-12-26)`
   - **Execute as:** `Me` *(CRITICAL: prevents `accounts.google.com refused to connect` in Google Sites iframes!)*
   - **Who has access:** `Anyone` *(required for GitHub Pages CORS-free POST bridge & public Google Sites)*
7. Authorize Drive/External Request permissions once and **copy the Web App URL ending in `/exec`**.
8. Open the Web App URL → **Tab 1 (Setup)** → paste your Gemini API Key(s) → click **💾 Save to GAS Vault** (stored exclusively inside encrypted `PropertiesService.getScriptProperties()`).

---

## 🐙 Step 2 — Deploy Frontend on GitHub Pages (2 Minutes)
1. Create a GitHub repository (e.g. `monad-tts-studio-web`).
2. Upload **`index.html`**, **`README.md`**, and **`google_sites_embed.html`** *(NEVER upload API keys!)* to the `main` branch root.
3. Go to **Repository Settings → Pages**:
   - **Source:** `Deploy from a branch` → **`main`** / **`/(root)`** → **Save**.
4. Open your GitHub Pages URL (`https://<username>.github.io/monad-tts-studio-web/`).
5. Paste your Apps Script **`/exec`** URL into the top amber bridge bar → click **Connect & Bootstrap**.
   - All requests use `Content-Type: text/plain;charset=utf-8` with `redirect: "follow"` (CORS Simple Request — zero `OPTIONS` preflight errors!).

---

## 🌍 Step 3 — Embed inside Google Sites (1 Minute)
Choose either method in Google Sites editor:
- **Option A (Direct URL — Simplest):** **Insert → Embed → By URL** → paste either your **Apps Script `/exec` URL** OR your **GitHub Pages URL** → choose **Whole page** → resize vertically.
- **Option B (Custom Responsive Wrapper):** **Insert → Embed → Embed code** → paste `google_sites_embed.html` after replacing `YOUR_WEB_APP_URL_HERE` with your `/exec` or GitHub Pages URL.

---

## 🔄 Colab ↔ Web App Master Workflow
1. **Draft & Plan Anywhere (Web App / Google Sites):** Manage Episodes, run 4-Mode LLM Script Studio, generate Flow Matrix v2.0 waves (40 scenes/wave — zero 6-minute GAS timeout), or synthesize 24kHz WAV + BiDi SRT straight to `MONAD_TTS_Shared_Hub/Episodes/<Episode>/`.
2. **48 kHz Broadcast Mastering (Colab v3.8.0):** Open `MONAD_TTS_Studio_v3.8.0_READY.ipynb` on Colab for 48 kHz Rubberband Tempo/Pitch, Parallel Reverb, Double Bumper (`50% & 75%`) with exact `MONAD_TIMELINE_BREAKS`, Two-Pass Linear `-16 LUFS` Loudnorm, 10-format export, and optional `gemini-transcribe-1` exact word-level SRT sync.

---

## 🛠️ Troubleshooting
| Issue | Cause | Fix |
|---|---|---|
| `accounts.google.com refused to connect` in Google Sites | Web App deployed as `Execute as: User accessing the web app` | Re-deploy GAS with **Execute as: Me** and **Who has access: Anyone** |
| CORS error from GitHub Pages | Sending `application/json` triggers unsupported `OPTIONS` preflight on GAS | Keep `Content-Type: text/plain;charset=utf-8` (already built into `index.html`) |
| GAS 6-minute execution limit | Trying to synthesize an entire 20m episode in one server call | Already solved: browser drives per-chunk TTS & 40-scene Flow waves automatically |
| `Flow_Prompts manifest` warning when loading JSON | Selected `*_Flow_Prompts.json` instead of episode turns `.json` | Pick the episode's `turns.json` or session `.json` |
<!-- === VERIFIED END OF WEB CP3 (README.md) === -->
