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

## Google Drive sync

GitHub Pages only hosts the static browser app; it cannot access or write to Google Drive by itself. **Drive sync and Drive file operations require a separately deployed Google Apps Script web app** that implements the actions expected by this frontend. This repository does not include that Apps Script backend.

To connect one, deploy the compatible Apps Script project as a web app, copy its `/exec` URL into **Step 0B → Apps Script Web App URL**, enter the matching PIN, and connect. Without that backend, use the app's local/browser features; Google Drive sync will remain unavailable.

The frontend currently contains a fallback PIN (`336699`), which is public in this repository and is not secure authentication. Do not rely on it to protect Drive access. Change the PIN in both the frontend and backend, and ensure the backend validates every request and only grants the Drive permissions it needs. Never put Google API credentials or other secrets in this public repository.

## About the Colab TTS notebook

The Python/ipywidgets TTS Studio code is intended to run in Google Colab, not directly on GitHub Pages. Pages hosts this browser-based `index.html`; it does not run the Colab notebook's Python audio pipeline.
