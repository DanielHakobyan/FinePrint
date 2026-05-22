# 🔍 FinePrint — AI Privacy Analyzer Chrome Extension

FinePrint is a Chrome Extension (Manifest V3) that automatically detects Terms of Service pages, cookie consent banners, and browser permission requests on any website you visit. It sends the relevant legal text to the Groq API (powered by LLaMA 3.3 70B) and shows you a clear, instant verdict — **Safe**, **Warning**, or **Danger** — directly on the page in a non-intrusive overlay, without ever slowing down your browsing.

The extension is designed to be lightweight, private-first, and fully transparent. It only analyzes pages where legal text is actually detected, deduplicates results per domain (re-analyzing only after 1 hour), and stores your history locally in Chrome storage — nothing is sent anywhere except the legal text snippet to the Groq API for analysis.

---

## How It Works

1. **Detection** — The content script runs silently on every page. It checks if the URL or page headings indicate a Terms of Service / Privacy Policy page, scans the DOM for cookie consent banners, and watches for permission request text (camera, mic, location, notifications).
2. **Extraction** — When a legal text is found, it extracts up to 3,000 characters of relevant content to keep API calls fast and within token limits.
3. **Deduplication** — Before sending anything, it checks `chrome.storage.local` for a timestamp for that domain. If analyzed less than 1 hour ago, it skips.
4. **Overlay** — A minimal fixed overlay appears in the top-right corner: *"FinePrint is analyzing…"* with a spinner.
5. **Analysis** — The background service worker calls the Groq API with a strict JSON-response prompt using LLaMA 3.3 70B.
6. **Verdict** — The result is sent back to the content script: the overlay updates to show the verdict (🟢 Safe / 🟡 Warning / 🔴 Danger), a risk score out of 100, and the top detected flags.
7. **History** — The result is saved to `chrome.storage.local` for review in the Dashboard.

---

## Try It Out / Source Code

You can view the full source code and download the project from this [repository](.).

> **Privacy Note**: Since this tool runs locally for zero-knowledge privacy, you must provide your own free Groq API key to activate the LLaMA 3.3 analysis pipeline.

### Installation and Quick Start

1. **Download the source** or clone this repository to your local machine.
2. Open Google Chrome and navigate to `chrome://extensions/`.
3. Toggle **Developer mode** in the top-right corner.
4. Click the **Load unpacked** button and select the `fineprint-extension` directory.
5. Open the extension popup configuration interface from your Chrome toolbar, enter your custom Groq API key, and click **Save**.

---

## Getting a Free Groq API Key

1. Go to **[console.groq.com](https://console.groq.com)**
2. Sign up for a free account (no credit card required)
3. Navigate to **API Keys** in the sidebar
4. Click **"Create API Key"** — copy the key starting with `gsk_`
5. Paste it into the FinePrint popup and click **Save**

Groq's free tier includes generous daily limits — more than enough for privacy analysis.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Extension | Chrome Manifest V3 |
| Content Detection | Vanilla JavaScript (content script) |
| AI Analysis | Groq API — LLaMA 3.3 70B Versatile |
| Storage | `chrome.storage.local` (on-device) |
| Styling | Vanilla CSS (dark theme, Inter font) |
| Build Tools | None — zero dependencies |
| External Requests | Groq API only (on analysis trigger) |

---

## File Structure

```
fineprint-extension/
├── manifest.json      # Chrome Extension Manifest V3
├── background.js      # Service worker: Groq API, storage, history
├── content.js         # Page detection, overlay UI
├── popup.html         # Extension popup
├── popup.js           # Popup logic: API key, stats, recent sites
├── dashboard.html     # Full history dashboard
├── dashboard.js       # Dashboard logic: table, filters, export
├── style.css          # Shared dark-theme styles
├── icons/
│   ├── icon16.png
│   ├── icon48.png
│   └── icon128.png
└── README.md
```

---

## Privacy

- **No tracking**: FinePrint never tracks your browsing history or sends URLs to any server other than Groq for analysis.
- **Local storage only**: All analysis history is stored locally on your device.
- **On-demand only**: Analysis is triggered only when legal text is actually detected, and never more than once per domain per hour.
- **Open source**: Every line of code is visible and auditable.

---

## License

MIT License

Copyright (c) 2024 FinePrint Contributors

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
