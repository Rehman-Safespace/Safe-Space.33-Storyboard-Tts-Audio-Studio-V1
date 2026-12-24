# MONAD Unified Studio

A browser-based, mobile-friendly studio for TTS scripting, storyboard prompts, audio work, and project management. The GitHub Pages site serves the root `index.html`; it works on desktop and mobile browsers.

## Open the site

https://rehman-safespace.github.io/Safe-Space.33-Storyboard-Tts-Audio-Studio-V1/

## Deploy with GitHub Pages

Pages is configured to publish from the repository's **`main` branch**, **`/ (root)`** folder. To enable or check it:

1. Open the repository's **Settings → Pages**.
2. Under **Build and deployment**, choose **Deploy from a branch**.
3. Select **`main`** and **`/ (root)`**, then save.
4. Wait for the Pages deployment to finish and open the URL above. Updates to `index.html` on `main` are published automatically.

Keep `index.html` at the repository root. No build step or web server is required.

## Google Drive sync (Apps Script)

GitHub Pages is static hosting; it cannot access Google Drive directly. `Code.gs` is the companion Apps Script backend. It accepts the authenticated actions used by the app and saves files under `MONAD_TTS_Shared_Hub` in the Google account that deploys it. The script runs with that account's Drive permissions.

1. In [Google Apps Script](https://script.google.com/), create a standalone project and paste the contents of `Code.gs` into its script file.
2. In the Apps Script editor, open **Services (+)** and add **Drive API** (Advanced Google service). Enable the Google Drive API in the linked Google Cloud project if prompted.
3. If you want the app itself hosted by Google, add an Apps Script **HTML** file named `index` and copy the repository's `index.html` into it. This same-origin option is recommended for Drive sync and uses `google.script.run`, avoiding cross-origin browser requests.
4. Select and run `setupStudioBackend` once. Approve the Drive permissions. In the execution log, copy the one-time generated PIN somewhere private; it is not saved in this repository and cannot be displayed again after setup.
5. Choose **Deploy → New deployment → Web app**. Set **Execute as** to your account. For the Google-hosted app, choose the most restrictive access option that lets you use it. Connecting from GitHub Pages generally requires setting access to **Anyone**; only do that if your account policy allows it.
6. For the Google-hosted app, open the deployed URL on mobile or desktop; `google.script.run` connects directly to the backend. To keep using GitHub Pages, paste the `/exec` URL and PIN into **Step 0B → Apps Script Web App URL** and connect. Cross-origin calls can be blocked by browser/App Script CORS behavior; use the Google-hosted app if that happens. If you allow public access or share the app with others, only share the generated PIN with trusted intended users; anyone holding it can perform Drive actions as your account. If you change `Code.gs`, update the deployment to a new version.

The app no longer has a hard-coded fallback PIN. The backend requires a 32–128 character PIN using only letters, digits, underscores, or hyphens, and validates each action. If you lose the PIN, run `resetStudioPin` manually in the Apps Script editor and copy its one-time log value. Avoid using the app on public/shared devices or granting Apps Script editor access to anyone you do not trust. The browser stores the entered PIN and API keys in local storage; clear site data to remove them. Never put the PIN, API keys, or other credentials in this public repository.

## About the Colab TTS notebook

The attached Python/ipywidgets TTS Studio code is intended to run in Google Colab, not directly on GitHub Pages. Pages hosts this browser-based `index.html`; it does not run the Colab notebook's Python audio pipeline.

## Connecting Apps Script

I cannot sign in to or be granted access to your Google account from this session. Keep the Apps Script project and its generated PIN in your account; use the setup steps above rather than sending credentials or granting editor access. The public `Code.gs` source contains no Drive credentials.
