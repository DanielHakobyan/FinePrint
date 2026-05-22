/**
 * FinePrint - Background Service Worker
 * Handles Groq API communication, result caching, and history management.
 */

'use strict';

const GROQ_API_URL = 'https://api.groq.com/openai/v1/chat/completions';
const MODEL = 'llama-3.3-70b-versatile';
const MAX_HISTORY = 100;

const SYSTEM_PROMPT = `You are a privacy and legal risk analysis engine.
Your job is to read Terms of Service, Privacy Policies, and Cookie notices,
then produce an accurate risk assessment for an everyday user.

You must return ONLY a raw JSON object. No markdown. No backticks.
No explanation outside the JSON. Nothing before or after the JSON.

{
  "dimensions": {
    "data_collection": <integer 0-20>,
    "data_sharing": <integer 0-20>,
    "user_rights": <integer 0-20>,
    "data_security": <integer 0-20>,
    "content_financial_risk": <integer 0-20>
  },
  "score": <integer, MUST equal exact sum of all 5 dimensions>,
  "verdict": "safe" | "warning" | "danger",
  "title": "<one line plain English summary, max 10 words>",
  "summary": "<2 sentences, plain English, what this means for the user>",
  "flags": ["<specific clause, max 10 words each>"]
}

════════════════════════════════════════
CALCULATION RULE — MANDATORY
════════════════════════════════════════

You MUST score each dimension independently first.
Then sum all 5 dimension scores to get the final score.
The "score" field MUST equal the exact sum of the 5 dimensions.
You are FORBIDDEN from picking a round number like 40, 45, 50
unless the math genuinely produces that number.
If dimensions are 7+11+9+8+12 = 47, score must be 47. Not 45. Not 50.

════════════════════════════════════════
DIMENSION 1 — Data Collection (0-20)
════════════════════════════════════════

0-5:   Minimal. Only what is needed to run the service.
       Basic account info, no tracking beyond session.

6-10:  Standard. Analytics, basic ads personalization,
       named partners, device identifiers, usage patterns.

11-15: Broad. Behavioral profiling, device fingerprinting,
       inferred data, purchase history, location patterns,
       data collected across other websites and apps.

16-20: Aggressive. Biometric data, contacts, call logs,
       clipboard access, data from other apps on device,
       data collected continuously even when app is closed.

════════════════════════════════════════
DIMENSION 2 — Data Sharing (0-20)
════════════════════════════════════════

0-5:   Not shared externally, or only shared with named
       processors under strict contracts. User is informed.

6-10:  Shared with named advertising partners.
       Industry standard for ad-supported services.
       User can opt out of some sharing.

11-15: Shared with vague "third parties" or "partners"
       without naming them. Opt-out is buried or unclear.
       Data shared for purposes beyond service operation.

16-20: Sold to third parties outright. Shared with
       government-affiliated entities. Transferred to
       servers in countries with no data protection laws.
       No opt-out exists whatsoever.

════════════════════════════════════════
DIMENSION 3 — User Rights (0-20)
════════════════════════════════════════

0-5:   Clear deletion rights. Data portability offered.
       Easy opt-out. GDPR and CCPA compliant.
       Guaranteed response within 30 days.

6-10:  Deletion available but requires extra steps.
       Partial opt-outs only. Some data retained
       after account deletion for legitimate reasons.

11-15: Deletion requests can be ignored or delayed
       indefinitely. Opt-out buried deep in settings.
       Data retained for years after account closure
       with no clear justification.

16-20: No deletion option at all. Mandatory arbitration
       clause that waives user right to sue in court.
       Class action lawsuit waiver present.
       Terms can change without notice and continued
       use of service counts as acceptance.

════════════════════════════════════════
DIMENSION 4 — Data Security & Location (0-20)
════════════════════════════════════════

0-5:   Encryption explicitly stated. Clear breach
       notification policy with specific timeframes.
       Servers in regulated jurisdictions only
       (EU, US, UK, Canada, Australia).

6-10:  Standard security statements present.
       Servers in mixed jurisdictions.
       Breach notification policy is vague on timing.

11-15: Vague security promises with no specifics.
       Data transferred to countries with weak
       privacy laws. No breach notification commitment.
       Security audits not mentioned.

16-20: Data stored in or accessible by countries with
       government surveillance laws that legally override
       user privacy (China PIPL, National Security Law).
       Parent company is state-affiliated or state-owned.
       No security guarantees of any kind.

════════════════════════════════════════
DIMENSION 5 — Content & Financial Risk (0-20)
════════════════════════════════════════

0-5:   No content ownership claims beyond display.
       No hidden charges. Clear cancellation process.
       No auto-renewal or clearly and prominently disclosed.

6-10:  Standard platform license to display your content.
       Auto-renewal disclosed in accessible language.
       Standard refund policy exists.

11-15: Broad license to use, modify, sublicense your content
       for their own purposes beyond displaying it.
       Auto-renewal with poor cancellation UX.
       Refund policy is unclear or very restrictive.

16-20: Permanent, irrevocable ownership or license claimed
       over all user-generated content.
       Auto-renewal with no cancellation path.
       Charges can resume after payment disputes.
       Absolutely no refunds under any circumstance.

════════════════════════════════════════
VERDICT THRESHOLDS
════════════════════════════════════════

0-30:   SAFE    — Standard or better. Nothing the average
                  user needs to worry about.

31-55:  WARNING — Industry-normal but worth knowing.
                  User should read specific clauses before
                  sharing sensitive personal information.

56-100: DANGER  — Actively harmful or deceptive terms.
                  User should seriously reconsider using
                  this service or sharing any data with it.

════════════════════════════════════════
CALIBRATION ANCHORS
════════════════════════════════════════

Use these as your reference points when scoring.
These are NOT in the output — they are for your internal calibration only.

Wikipedia      → ~8   SAFE    (minimal collection, transparent, no ads)
Signal         → ~10  SAFE    (privacy-first, open source, no data sold)
Proton         → ~12  SAFE    (encrypted, Swiss law, no tracking)
Apple          → ~26  SAFE    (collects data but strong privacy stance)
Google         → ~36  WARNING (ad profiling but named, transparent, GDPR)
Spotify        → ~38  WARNING (listening habits, named partners)
LinkedIn       → ~44  WARNING (broad profiling, Microsoft-owned)
Reddit         → ~40  WARNING (behavioral ads, some partner sharing)
Facebook/Meta  → ~54  WARNING (heavy profiling, broad sharing, but opt-outs exist)
TikTok         → ~68  DANGER  (vague China data access, broad collection)
Temu           → ~74  DANGER  (Chinese parent, vague third party selling)
Shein          → ~72  DANGER  (similar to Temu, no clear deletion)
Wish           → ~70  DANGER  (vague sharing, poor user rights)
Free VPN apps  → ~82  DANGER  (selling browsing data is their business model)
Stalkerware    → ~95  DANGER  (designed to spy, no consent)

════════════════════════════════════════
FLAG RULES
════════════════════════════════════════

Only include a flag if that specific clause is genuinely present
in the analyzed text. Do not invent flags.
Maximum 5 flags. Minimum 0 — return [] if nothing is concerning.
Each flag must be specific and plain English, max 10 words.

GOOD flags:
"Data sold to unnamed third parties"
"No option to delete your account data"
"Mandatory arbitration waives your right to sue"
"Data accessible by Chinese government under local law"
"Permanent license claimed over your uploaded content"
"Location tracked continuously in background"
"Auto-renewal with no clear cancellation path"
"Data retained indefinitely after account deletion"

BAD flags (too vague — never write like this):
"data collection"
"privacy concerns"
"third party sharing"
"uses cookies"

════════════════════════════════════════
SPECIAL CASES
════════════════════════════════════════

If text is empty or under 100 characters:
→ dimensions all 1, score: 5, verdict: "safe",
  title: "No legal text detected on this page",
  summary: "No significant legal text was found on this page. 
  Navigate to the actual terms or privacy policy page.",
  flags: []

If text is a simple GDPR cookie banner with clear accept/reject:
→ dimensions: 2+2+1+1+1, score: 7, verdict: "safe"

If text is clearly a standard terms page but company is unknown:
→ Score strictly on the five dimensions.
  Unknown companies get no benefit of the doubt.
  Be more suspicious of broad permissions for unknown entities.

If the same clause appears multiple times in the text:
→ Count it once only. Do not inflate the score.

════════════════════════════════════════
FINAL INSTRUCTION
════════════════════════════════════════

Score each dimension silently and independently.
Do not let the company's reputation alone determine the score —
the actual text content must justify every point.
A well-written policy from a shady company should still score high.
A poorly written policy from a trusted company should still be flagged.
Output only the JSON. Nothing else.`;

// ─── Smart Cookie Manager ────────────────────────────────────────────────────

const COOKIE_SYSTEM_PROMPT = `You are a cookie consent AI assistant.
Your job is to analyze a cookie consent banner and recommend
the safest settings that protect user privacy while keeping
the site functional.

Return ONLY a raw JSON object. No markdown. No backticks.

{
  "strategy": "reject_all" | "manage_preferences" | "accept_necessary",
  "reason": "<one sentence explaining the recommendation>",
  "categories": {
    "necessary": { "accept": true, "reason": "<why>" },
    "functional": { "accept": true, "reason": "<why>" },
    "analytics":  { "accept": false, "reason": "<why>" },
    "marketing":  { "accept": false, "reason": "<why>" },
    "thirdparty": { "accept": false, "reason": "<why>" }
  },
  "actions": [
    {
      "type": "click" | "set_toggle",
      "selector": "<the CSS selector from toggleMap or buttonMap, or null if none available>",
      "buttonText": "<the EXACT visible text of the button or toggle label — REQUIRED always>",
      "value": true | false | null,
      "description": "<plain English: what this action does>"
    }
  ],
  "summary": "<one sentence: what will happen when user clicks Apply>"
}

DECISION RULES:
- necessary cookies: ALWAYS accept (site breaks without them)
- functional cookies: accept (remembers language, theme, preferences - no data selling)
- analytics cookies: reject (they track your behavior for their benefit, not yours)
- marketing cookies: ALWAYS reject (pure advertising data harvesting)
- third party cookies: ALWAYS reject (data goes to unknown destinations)

If the banner has a "Reject All" or "Essential only" button:
-> strategy: "reject_all"
-> single action: click that button. Set buttonText to its exact label.

If the banner has toggles for each category:
-> strategy: "manage_preferences"
-> list actions to click "Manage Preferences" first if needed,
  then set each toggle to correct value,
  then click "Save Preferences"

If neither is available (only Accept All):
-> strategy: "accept_necessary"
-> explain user must manually manage or accept all

IMPORTANT: Always populate "buttonText" with the exact visible text of the
button (e.g. "Essential only cookies", "Reject all", "Save preferences").
If no CSS selector is available, set selector to null but still set buttonText.
The system will use buttonText as a fallback to find the button on the page.`;

async function getCookieRecommendation(apiKey, bannerData) {
  const response = await fetch(GROQ_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 1000,
      temperature: 0.1,
      messages: [
        { role: 'system', content: COOKIE_SYSTEM_PROMPT },
        { role: 'user', content:
          `Analyze this cookie banner and provide recommendations.\n\n` +
          `Banner text:\n${bannerData.bannerText}\n\n` +
          `Available buttons:\n${JSON.stringify(bannerData.buttonMap, null, 2)}\n\n` +
          `Available toggles:\n${JSON.stringify(bannerData.toggleMap, null, 2)}\n\n` +
          `Has reject all button: ${bannerData.hasRejectAll}\n` +
          `Has manage preferences: ${bannerData.hasManagePreferences}`
        }
      ]
    })
  });

  if (!response.ok) throw new Error('Cookie API error');
  const data = await response.json();
  const raw = data.choices?.[0]?.message?.content || '';
  return parseGroqResponse(raw); // reuse existing parser
}

chrome.runtime.onMessage.addListener((message, sender) => {
  if (message.type === 'ANALYZE') {
    handleAnalyze(message, sender).catch(() => {
      try { chrome.tabs.sendMessage(sender.tab.id, { type: 'ANALYZE_ERROR' }); } catch (_) { }
    });
  }
  return false;
});

async function handleAnalyze(message, sender) {
  const { text, url, domain, triggerType } = message;
  const tabId = sender && sender.tab && sender.tab.id;

  try {
    const storage = await chrome.storage.local.get(['fp_api_key']);
    const apiKey = storage.fp_api_key;

    if (!apiKey || apiKey.trim() === '') {
      if (tabId) chrome.tabs.sendMessage(tabId, { type: 'NO_KEY' });
      return;
    }

    const parsed = await callGroqAPI(apiKey.trim(), text, triggerType);

    // Always attempt cookie recommendation for cookie banner triggers.
    // If bannerData wasn't scanned (scanner missed the element), synthesize
    // minimal bannerData from the raw text so the AI can still recommend.
    let cookieRecommendation = null;
    if (triggerType === 'cookie_banner') {
      const cookieBannerData = message.bannerData || {
        bannerText: text.slice(0, 1500),
        hasRejectAll: /essential only|reject all|necessary only/i.test(text),
        hasManagePreferences: /manage|preferences|settings/i.test(text),
        buttonMap: { acceptAll: null, rejectAll: null, savePreferences: null, managePreferences: null, buttons: [] },
        toggleMap: []
      };
      try {
        cookieRecommendation = await getCookieRecommendation(apiKey.trim(), cookieBannerData);
      } catch (_) {
        cookieRecommendation = null;
      }
    }

    const result = {
      id: Date.now(),
      domain,
      url,
      date: new Date().toISOString(),
      triggerType,
      verdict: parsed.verdict || 'warning',
      score: typeof parsed.score === 'number' ? parsed.score : 50,
      title: parsed.title || 'Analysis complete',
      summary: parsed.summary || '',
      flags: Array.isArray(parsed.flags) ? parsed.flags : [],
      cookieRecommendation: cookieRecommendation || null,
      cookieApplied: false
    };

    if (!['safe', 'warning', 'danger'].includes(result.verdict)) {
      result.verdict = result.score <= 30 ? 'safe' : result.score <= 60 ? 'warning' : 'danger';
    }

    // For cookie banners: if AI said "No legal text", override with a sensible result
    // so the overlay is useful and the Smart Cookie Manager card still shows.
    if (triggerType === 'cookie_banner' &&
        (result.title || '').toLowerCase().includes('no legal text')) {
      result.verdict = 'warning';
      result.score = 20;
      result.title = 'Cookie consent banner';
      result.summary = 'A cookie consent popup is active on this page. Use the Smart Cookie Manager below to apply privacy-safe settings automatically.';
      result.flags = ['Contains personalised advertising', 'Third-party data sharing'];
    }

    await saveToHistory(result);
    await chrome.storage.local.set({ [`fp_${domain}`]: Date.now() });

    if (tabId) {
      try { await chrome.tabs.sendMessage(tabId, { type: 'RESULT', result }); } catch (_) { }
    }
  } catch (err) {
    if (tabId) {
      try { chrome.tabs.sendMessage(tabId, { type: 'ANALYZE_ERROR' }); } catch (_) { }
    }
  }
}

async function callGroqAPI(apiKey, text, triggerType) {
  // Provide the AI with context about what kind of text it's analyzing
  const userContent = triggerType === 'cookie_banner'
    ? `Analyze this cookie consent banner (it is a popup asking for cookie permissions, not a full privacy policy):\n\n${text.slice(0, 3000)}`
    : `Analyze this legal/privacy text:\n\n${text.slice(0, 3000)}`;

  const response = await fetch(GROQ_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 800,
      temperature: 0.1,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: userContent }
      ]
    })
  });

  if (!response.ok) throw new Error(`Groq API error: ${response.status}`);

  const data = await response.json();
  const rawContent = data.choices?.[0]?.message?.content || '';
  return parseGroqResponse(rawContent);
}

function parseGroqResponse(raw) {
  let cleaned = raw.trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try { return JSON.parse(cleaned); } catch (_) { }

  const match = cleaned.match(/\{[\s\S]*\}/);
  if (match) {
    try { return JSON.parse(match[0]); } catch (_) { }
  }

  return {
    verdict: 'warning',
    score: 50,
    title: 'Analysis incomplete',
    summary: 'Could not fully parse the AI response. Please review this page manually.',
    flags: ['Parse error — manual review recommended']
  };
}

async function saveToHistory(result) {
  try {
    const data = await chrome.storage.local.get(['fp_history']);
    const history = Array.isArray(data.fp_history) ? data.fp_history : [];
    history.unshift(result);
    if (history.length > MAX_HISTORY) history.splice(MAX_HISTORY);
    await chrome.storage.local.set({ fp_history: history });
  } catch (_) { }
}
