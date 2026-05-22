/**
 * FinePrint - Content Script
 * Detects ToS pages, cookie banners, and permission requests.
 */

(function () {
  'use strict';

  // Prevent double-injection
  if (window.__finePrintInjected) return;
  window.__finePrintInjected = true;

  const domain = location.hostname.replace(/^www\./, '');
  let overlayEl = null;
  let cookieCardEl = null;
  let analysisInProgress = false;

  // ─── Overlay ─────────────────────────────────────────────────────────────

  const SVG_ICONS = {
    safe: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg>',
    warning: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>',
    danger: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m14.5 9-5 5"/><path d="m9.5 9 5 5"/></svg>',
    close: '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>'
  };

  const VERDICT_COLORS = { safe: '#00d97e', warning: '#ffaa00', danger: '#ff3366' };

  function injectStyles() {
    if (document.getElementById('__fpStyles')) return;
    const style = document.createElement('style');
    style.id = '__fpStyles';
    style.textContent = `
      @import url('https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;600;700&display=swap');
      @keyframes fpFadeUp { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
      @keyframes fpShimmer { 0% { background-position: -200% center; } 100% { background-position: 200% center; } }
      @keyframes fpProgress { from { stroke-dashoffset: 100; } to { stroke-dashoffset: var(--fp-dashoffset); } }
      #__finePrintOverlay * { box-sizing: border-box; }
      #__fpCloseBtn:hover { transform: rotate(90deg); color: #f0f0ff !important; }
    `;
    document.head && document.head.appendChild(style);
  }

  function createOverlay() {
    if (overlayEl) return;
    injectStyles();

    overlayEl = document.createElement('div');
    overlayEl.id = '__finePrintOverlay';
    Object.assign(overlayEl.style, {
      position: 'fixed',
      top: '16px',
      right: '16px',
      zIndex: '2147483647',
      width: '300px',
      background: 'rgba(8, 8, 16, 0.92)',
      backdropFilter: 'blur(12px)',
      webkitBackdropFilter: 'blur(12px)',
      border: '1px solid #1a1a2e',
      borderRadius: '14px',
      boxShadow: '0 24px 48px rgba(0,0,0,0.5)',
      fontFamily: 'system-ui, -apple-system, sans-serif',
      color: '#f0f0ff',
      overflow: 'hidden',
      transition: 'opacity 0.3s cubic-bezier(0.16, 1, 0.3, 1)',
      opacity: '0',
      display: 'flex',
      flexDirection: 'column'
    });

    // Strip container (empty in analyzing state, filled in result)
    const topStrip = document.createElement('div');
    topStrip.id = '__fpTopStrip';
    topStrip.style.height = '0px';
    topStrip.style.transition = 'height 0.3s ease';
    overlayEl.appendChild(topStrip);

    // Inner Container
    const inner = document.createElement('div');
    inner.id = '__fpInner';
    Object.assign(inner.style, { padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px' });

    // Header
    const header = document.createElement('div');
    Object.assign(header.style, { display: 'flex', alignItems: 'center', justifyContent: 'space-between' });

    const titleDiv = document.createElement('div');
    titleDiv.id = '__fpTitle';
    Object.assign(titleDiv.style, {
      fontFamily: '"Space Grotesk", sans-serif',
      fontSize: '13px',
      fontWeight: '600',
      color: '#8888aa'
    });
    titleDiv.textContent = 'Analyzing privacy policy...';

    const closeBtn = document.createElement('button');
    closeBtn.id = '__fpCloseBtn';
    closeBtn.innerHTML = SVG_ICONS.close;
    Object.assign(closeBtn.style, {
      background: 'none', border: 'none', color: '#8888aa', cursor: 'pointer',
      padding: '0', display: 'flex', alignItems: 'center', justifyContent: 'center',
      transition: 'transform 0.2s ease, color 0.2s ease'
    });
    closeBtn.addEventListener('click', removeOverlay);

    header.appendChild(titleDiv);
    header.appendChild(closeBtn);
    inner.appendChild(header);

    // Scanning Bar
    const scanBar = document.createElement('div');
    scanBar.id = '__fpScanBar';
    Object.assign(scanBar.style, {
      height: '4px',
      borderRadius: '99px',
      background: 'linear-gradient(90deg, #1a1a2e 25%, #2a2a4e 50%, #1a1a2e 75%)',
      backgroundSize: '200% auto',
      animation: 'fpShimmer 1.5s infinite linear'
    });
    inner.appendChild(scanBar);

    overlayEl.appendChild(inner);
    document.body && document.body.appendChild(overlayEl);
    requestAnimationFrame(() => {
      try {
        // Re-check: user may have dismissed the overlay before this frame fired
        if (overlayEl) overlayEl.style.opacity = '1';
      } catch (_) { /* overlay was removed before frame fired — safe to ignore */ }
    });
  }

  function removeOverlay() {
    if (!overlayEl) return;
    overlayEl.style.opacity = '0';
    setTimeout(() => {
      if (overlayEl && overlayEl.parentNode) overlayEl.remove();
      overlayEl = null;
    }, 300);
  }

  // ─── Smart Cookie Manager ────────────────────────────────────────────────────

  function getUniqueSelector(el) {
    if (!el) return null;
    try {
      if (el.id) return '#' + CSS.escape(el.id);
      if (el.className && typeof el.className === 'string') {
        const cls = el.className.trim().split(/\s+/)
          .map(c => '.' + CSS.escape(c)).join('');
        if (cls && document.querySelectorAll(cls).length === 1) return cls;
      }
      // fallback: build path
      const parts = [];
      let cur = el;
      while (cur && cur !== document.body) {
        let seg = cur.tagName.toLowerCase();
        if (cur.id) { seg = '#' + CSS.escape(cur.id); parts.unshift(seg); break; }
        const siblings = Array.from(cur.parentNode?.children || [])
          .filter(c => c.tagName === cur.tagName);
        if (siblings.length > 1)
          seg += ':nth-of-type(' + (siblings.indexOf(cur) + 1) + ')';
        parts.unshift(seg);
        cur = cur.parentNode;
      }
      return parts.join(' > ');
    } catch (_) { return null; }
  }

  function findToggleLabel(toggle) {
    try {
      if (toggle.getAttribute('aria-label'))
        return toggle.getAttribute('aria-label');
      if (toggle.id) {
        const label = document.querySelector(`label[for="${CSS.escape(toggle.id)}"]`);
        if (label) return label.textContent.trim();
      }
      const parent = toggle.closest('[class*="category"],[class*="option"],[class*="item"]');
      if (parent) return parent.textContent.trim().slice(0, 80);
      return toggle.name || '';
    } catch (_) { return ''; }
  }

  function scanCookieBanner() {
    try {
      // Specific CMP selectors — checked first for accuracy
      const specificSelectors = [
        '#onetrust-consent-sdk',
        '#CybotCookiebotDialog',
        '#qc-cmp2-container',           // Quantcast Choice
        '#qc-cmp2-ui',
        '.qcCmpButtons',
        '#didomi-host',                 // Didomi
        '.didomi-popup-container',
        '#usercentrics-root',           // Usercentrics
        '#sp-cc',                       // Sourcepoint
        '[id*="sourcepoint"]',
        '[class*="sp-message"]',
        '#truste-consent-track',        // TrustArc
        '#truste-show-consent',
        '[class*="truste"]',
        '[class*="cookie-banner"]',
        '[class*="cookie-consent"]',
        '[class*="cookie-notice"]',
        '[class*="cookie-popup"]',
        '[id*="cookie-banner"]',
        '[id*="cookie-consent"]',
        '[id*="cookie-notice"]',
        '[class*="consent-banner"]',
        '[class*="consent-popup"]',
        '[class*="consent-modal"]',
        '[id*="consent-banner"]',
        '[class*="gdpr"]',
        '[id*="gdpr"]',
        '[class*="cmp-container"]',
        '[class*="cmpBox"]',
        '[id*="cmp-"]',
        '.cc-window',
        '#cookieConsent',
        '[aria-label*="cookie" i]',
        '[aria-label*="consent" i]'
      ];

      // Cookie-related keywords for dialog verification
      const cookieCheckTerms = ['cookie', 'consent', 'gdpr', 'privacy', 'essential', 'tracking'];

      let bannerEl = null;

      // Try specific selectors first
      for (const sel of specificSelectors) {
        const candidate = document.querySelector(sel);
        if (candidate) { bannerEl = candidate; break; }
      }

      // Fallback 1: role=dialog that contains cookie-related text
      if (!bannerEl) {
        const dialogs = document.querySelectorAll('[role="dialog"], [role="alertdialog"]');
        for (const d of dialogs) {
          const t = (d.textContent || '').toLowerCase();
          if (cookieCheckTerms.some(k => t.includes(k)) && t.length < 8000) {
            bannerEl = d; break;
          }
        }
      }

      // Fallback 2: fixed/sticky positioned div that mentions cookies/consent
      if (!bannerEl) {
        const allDivs = document.querySelectorAll('div[class], div[id], section[class]');
        for (const el of allDivs) {
          const t = (el.textContent || '').toLowerCase();
          if ((t.includes('accept all') || t.includes('essential only') || t.includes('cookie consent'))
            && t.length > 80 && t.length < 8000) {
            const style = window.getComputedStyle(el);
            if (style.position === 'fixed' || style.position === 'sticky') {
              bannerEl = el; break;
            }
          }
        }
      }

      if (!bannerEl) return null;

      const allButtons = Array.from(
        bannerEl.querySelectorAll('button, a[role="button"], [class*="btn"]')
      );
      const allToggles = Array.from(
        bannerEl.querySelectorAll('input[type="checkbox"], [role="switch"]')
      );

      const buttonMap = {
        acceptAll: null,
        rejectAll: null,
        savePreferences: null,
        managePreferences: null,
        buttons: []
      };

      const acceptKeywords = ['accept all', 'allow all', 'agree all', 'accept cookies', 'allow cookies', 'i agree', 'got it', 'ok'];
      const rejectKeywords = ['reject all', 'decline all', 'refuse all', 'reject cookies', 'deny all', 'necessary only', 'essential only'];
      const saveKeywords = ['save', 'confirm', 'apply', 'save preferences', 'save settings', 'save my choices'];
      const manageKeywords = ['manage', 'preferences', 'customize', 'settings', 'options', 'learn more'];

      allButtons.forEach(btn => {
        const text = (btn.textContent || '').toLowerCase().trim();
        const sel = getUniqueSelector(btn);
        if (sel) buttonMap.buttons.push({ text: btn.textContent.trim(), selector: sel });
        if (acceptKeywords.some(k => text.includes(k)))
          buttonMap.acceptAll = sel;
        else if (rejectKeywords.some(k => text.includes(k)))
          buttonMap.rejectAll = sel;
        else if (saveKeywords.some(k => text.includes(k)))
          buttonMap.savePreferences = sel;
        else if (manageKeywords.some(k => text.includes(k)))
          buttonMap.managePreferences = sel;
      });

      const toggleMap = [];
      allToggles.forEach(toggle => {
        const label = findToggleLabel(toggle);
        const labelText = label ? label.toLowerCase() : '';
        let category = 'unknown';
        if (labelText.match(/necessary|essential|required|strictly/))
          category = 'necessary';
        else if (labelText.match(/functional|preference|comfort/))
          category = 'functional';
        else if (labelText.match(/analytic|statistic|performance|measure/))
          category = 'analytics';
        else if (labelText.match(/market|advertis|target|social|personali/))
          category = 'marketing';
        else if (labelText.match(/third.?party|partner/))
          category = 'thirdparty';

        const sel = getUniqueSelector(toggle);
        if (sel) {
          toggleMap.push({
            label: label || 'Unknown',
            category,
            selector: sel,
            currentlyChecked: toggle.checked || toggle.getAttribute('aria-checked') === 'true',
            disabled: toggle.disabled || toggle.getAttribute('aria-disabled') === 'true'
          });
        }
      });

      return {
        hasRejectAll: !!buttonMap.rejectAll,
        hasManagePreferences: !!buttonMap.managePreferences,
        buttonMap,
        toggleMap,
        bannerText: bannerEl.innerText.slice(0, 1500)
      };
    } catch (_) { return null; }
  }

  function delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  async function applyCookieSettings(recommendation) {
    const actions = recommendation.actions || [];

    // Set initial loading state — query fresh, card may not exist yet in DOM
    const applyBtnInitial = document.getElementById('__fpCookieApplyBtn');
    if (applyBtnInitial) {
      applyBtnInitial.disabled = true;
      applyBtnInitial.textContent = 'Applying settings...';
      applyBtnInitial.style.opacity = '0.7';
    }

    for (const action of actions) {
      try {
        await delay(300);
        // Card may have been dismissed during the delay — skip remaining actions
        if (!cookieCardEl) break;
        if (!action.selector) continue;
        const el = document.querySelector(action.selector);
        if (!el) continue;

        if (action.type === 'click') {
          el.click();
          el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        } else if (action.type === 'set_toggle') {
          const shouldBeChecked = action.value === true;
          const isChecked = el.checked || el.getAttribute('aria-checked') === 'true';
          if (shouldBeChecked !== isChecked) {
            el.click();
            el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
          }
        }
      } catch (_) { continue; }
    }

    // Re-query after all awaits — cached refs are stale if card was dismissed
    const applyBtn = document.getElementById('__fpCookieApplyBtn');
    const statusEl = document.getElementById('__fpCookieStatus');

    if (applyBtn) {
      applyBtn.textContent = '\u2705 Done \u2014 cookies configured safely';
      applyBtn.style.background = '#00d97e';
      applyBtn.style.opacity = '1';
    }
    if (statusEl) statusEl.style.display = 'none';

    // Auto-dismiss card after 3 seconds
    setTimeout(() => removeCookieCard(), 3000);
  }

  function removeCookieCard() {
    if (!cookieCardEl) return;
    cookieCardEl.style.opacity = '0';
    setTimeout(() => {
      if (cookieCardEl && cookieCardEl.parentNode) cookieCardEl.remove();
      cookieCardEl = null;
    }, 300);
  }

  function createCookieCard(cookieRec) {
    if (!cookieRec || cookieCardEl) return;

    const SVG_CHECK = `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`;
    const SVG_X = `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`;
    const SVG_COOKIE_CLOSE = `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>`;

    const CATEGORY_META = {
      necessary: { label: 'Necessary', desc: 'Always required' },
      functional: { label: 'Functional', desc: 'Safe to accept' },
      analytics: { label: 'Analytics', desc: 'Tracks behavior' },
      marketing: { label: 'Marketing', desc: 'Rejected' },
      thirdparty: { label: 'Third Party', desc: 'Rejected' }
    };

    cookieCardEl = document.createElement('div');
    cookieCardEl.id = '__fpCookieCard';
    Object.assign(cookieCardEl.style, {
      position: 'fixed',
      top: '16px',
      right: '16px',
      zIndex: '2147483646',
      width: '300px',
      background: 'rgba(8, 8, 16, 0.95)',
      backdropFilter: 'blur(12px)',
      webkitBackdropFilter: 'blur(12px)',
      border: '1px solid rgba(26,26,46,1)',
      borderRadius: '14px',
      boxShadow: '0 24px 48px rgba(0,0,0,0.5)',
      fontFamily: 'system-ui, -apple-system, sans-serif',
      color: '#f0f0ff',
      overflow: 'hidden',
      transition: 'opacity 0.3s cubic-bezier(0.16, 1, 0.3, 1), top 0.3s cubic-bezier(0.16, 1, 0.3, 1)',
      opacity: '0'
    });

    // Top accent bar
    const topBar = document.createElement('div');
    Object.assign(topBar.style, { height: '4px', background: '#6c63ff' });
    cookieCardEl.appendChild(topBar);

    const inner = document.createElement('div');
    Object.assign(inner.style, { padding: '14px 16px 16px', display: 'flex', flexDirection: 'column', gap: '10px' });

    // Header row
    const headerRow = document.createElement('div');
    Object.assign(headerRow.style, { display: 'flex', alignItems: 'center', justifyContent: 'space-between' });

    const titleBlock = document.createElement('div');
    Object.assign(titleBlock.style, { display: 'flex', alignItems: 'center', gap: '7px' });
    titleBlock.innerHTML = `<span style="font-size:16px;">&#x1F36A;</span><span style="font-family:'Space Grotesk',sans-serif;font-size:13px;font-weight:700;color:#f0f0ff;">Smart Cookie Manager</span>`;

    const closeBtn = document.createElement('button');
    closeBtn.innerHTML = SVG_COOKIE_CLOSE;
    Object.assign(closeBtn.style, {
      background: 'none', border: 'none', color: '#8888aa', cursor: 'pointer',
      padding: '0', display: 'flex', alignItems: 'center', justifyContent: 'center',
      transition: 'color 0.2s ease'
    });
    closeBtn.addEventListener('mouseenter', () => { closeBtn.style.color = '#f0f0ff'; });
    closeBtn.addEventListener('mouseleave', () => { closeBtn.style.color = '#8888aa'; });
    closeBtn.addEventListener('click', removeCookieCard);

    headerRow.appendChild(titleBlock);
    headerRow.appendChild(closeBtn);
    inner.appendChild(headerRow);

    // Subtitle
    const subtitle = document.createElement('div');
    Object.assign(subtitle.style, { fontSize: '11px', color: '#8888aa', marginTop: '-4px' });
    subtitle.textContent = 'AI recommends the safest settings';
    inner.appendChild(subtitle);

    // Divider
    const divider = document.createElement('div');
    Object.assign(divider.style, { height: '1px', background: 'rgba(255,255,255,0.06)', margin: '0 -2px' });
    inner.appendChild(divider);

    // Category rows
    const cats = cookieRec.categories || {};
    const catOrder = ['necessary', 'functional', 'analytics', 'marketing', 'thirdparty'];
    const catsWrap = document.createElement('div');
    Object.assign(catsWrap.style, { display: 'flex', flexDirection: 'column', gap: '6px' });

    catOrder.forEach(key => {
      const info = cats[key];
      const meta = CATEGORY_META[key];
      if (!meta) return;
      const accepted = info ? info.accept : (key === 'necessary' || key === 'functional');
      const reason = info ? info.reason : (accepted ? 'Safe for users' : 'Protects your privacy');

      const row = document.createElement('div');
      Object.assign(row.style, {
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '5px 8px', borderRadius: '8px',
        background: accepted ? 'rgba(0,217,126,0.07)' : 'rgba(255,51,102,0.07)'
      });

      const left = document.createElement('div');
      Object.assign(left.style, { display: 'flex', alignItems: 'center', gap: '8px' });

      const iconWrap = document.createElement('div');
      Object.assign(iconWrap.style, {
        width: '20px', height: '20px', borderRadius: '50%', display: 'flex',
        alignItems: 'center', justifyContent: 'center',
        background: accepted ? 'rgba(0,217,126,0.15)' : 'rgba(255,51,102,0.15)',
        color: accepted ? '#00d97e' : '#ff3366', flexShrink: '0'
      });
      iconWrap.innerHTML = accepted ? SVG_CHECK : SVG_X;

      const labelBlock = document.createElement('div');
      const labelName = document.createElement('div');
      Object.assign(labelName.style, { fontSize: '12px', fontWeight: '600', color: '#f0f0ff' });
      labelName.textContent = meta.label;
      const labelDesc = document.createElement('div');
      Object.assign(labelDesc.style, { fontSize: '10px', color: '#8888aa', marginTop: '1px' });
      labelDesc.textContent = reason.length > 40 ? reason.slice(0, 40) + '...' : reason;
      labelBlock.appendChild(labelName);
      labelBlock.appendChild(labelDesc);

      left.appendChild(iconWrap);
      left.appendChild(labelBlock);

      const badge = document.createElement('div');
      Object.assign(badge.style, {
        fontSize: '10px', fontWeight: '700', padding: '2px 7px', borderRadius: '99px',
        background: accepted ? 'rgba(0,217,126,0.15)' : 'rgba(255,51,102,0.15)',
        color: accepted ? '#00d97e' : '#ff3366', whiteSpace: 'nowrap'
      });
      badge.textContent = accepted ? 'Accept' : 'Reject';

      row.appendChild(left);
      row.appendChild(badge);
      catsWrap.appendChild(row);
    });
    inner.appendChild(catsWrap);

    // Apply button
    const isManual = cookieRec.strategy === 'accept_necessary';
    const applyBtn = document.createElement('button');
    applyBtn.id = '__fpCookieApplyBtn';
    Object.assign(applyBtn.style, {
      width: '100%', padding: '10px', borderRadius: '10px', border: 'none',
      background: isManual ? '#2a2a4e' : '#6c63ff',
      color: isManual ? '#8888aa' : '#ffffff',
      fontFamily: '"Space Grotesk", system-ui, sans-serif',
      fontSize: '13px', fontWeight: '700', cursor: isManual ? 'not-allowed' : 'pointer',
      transition: 'background 0.2s ease, transform 0.1s ease, opacity 0.2s ease',
      marginTop: '2px'
    });
    applyBtn.disabled = isManual;
    applyBtn.textContent = isManual ? 'Manual management required' : 'Apply Recommended Settings';

    if (!isManual) {
      applyBtn.addEventListener('mouseenter', () => {
        if (!applyBtn.disabled) applyBtn.style.background = '#5a52e8';
      });
      applyBtn.addEventListener('mouseleave', () => {
        if (!applyBtn.disabled || applyBtn.textContent.includes('Done')) return;
        applyBtn.style.background = '#6c63ff';
      });
      applyBtn.addEventListener('mousedown', () => { applyBtn.style.transform = 'scale(0.98)'; });
      applyBtn.addEventListener('mouseup', () => { applyBtn.style.transform = 'scale(1)'; });
      applyBtn.addEventListener('click', () => applyCookieSettings(cookieRec));
    }
    inner.appendChild(applyBtn);

    // Summary text
    const statusEl = document.createElement('div');
    statusEl.id = '__fpCookieStatus';
    Object.assign(statusEl.style, {
      fontSize: '11px', color: '#8888aa', lineHeight: '1.4',
      padding: '6px 8px', background: 'rgba(255,255,255,0.04)',
      borderRadius: '8px', fontStyle: 'italic'
    });
    statusEl.textContent = '\u201C' + (cookieRec.summary || cookieRec.reason || 'Applies privacy-safe cookie settings.') + '\u201D';
    inner.appendChild(statusEl);

    cookieCardEl.appendChild(inner);
    document.body && document.body.appendChild(cookieCardEl);

    // Position below the main overlay after it's measured
    requestAnimationFrame(() => {
      // Re-query — cookieCardEl may have been nulled before this frame fired
      const card = document.getElementById('__fpCookieCard');
      if (!card) return;
      const mainOverlay = document.getElementById('__finePrintOverlay');
      if (mainOverlay) {
        const mainRect = mainOverlay.getBoundingClientRect();
        card.style.top = (mainRect.bottom + 10) + 'px';
      }
      card.style.opacity = '1';
    });
  }

  function updateOverlayWithResult(result) {
    if (!overlayEl) return;
    const inner = document.getElementById('__fpInner');
    const scanBar = document.getElementById('__fpScanBar');
    const topStrip = document.getElementById('__fpTopStrip');
    const titleDiv = document.getElementById('__fpTitle');

    if (scanBar) scanBar.remove();

    const color = VERDICT_COLORS[result.verdict] || '#8888aa';

    if (topStrip) {
      topStrip.style.height = '4px';
      topStrip.style.background = color;
    }

    if (titleDiv) {
      titleDiv.style.color = '#f0f0ff';
      titleDiv.textContent = result.title || `Analyzed: ${domain}`;
    }

    // Result Body (animates in)
    const resultBody = document.createElement('div');
    Object.assign(resultBody.style, {
      display: 'flex',
      flexDirection: 'column',
      gap: '12px',
      animation: 'fpFadeUp 0.3s cubic-bezier(0.16, 1, 0.3, 1) forwards'
    });

    // Verdict Row
    const verdictRow = document.createElement('div');
    Object.assign(verdictRow.style, {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: '4px'
    });

    const vLeft = document.createElement('div');
    Object.assign(vLeft.style, { display: 'flex', alignItems: 'center', gap: '8px', color: color });
    vLeft.innerHTML = `${SVG_ICONS[result.verdict] || SVG_ICONS.safe} <span style="font-family:'Space Grotesk',sans-serif;font-size:18px;font-weight:700;letter-spacing:0.02em;">${result.verdict.toUpperCase()}</span>`;

    // Circular Score Ring
    const radius = 16;
    const circ = 2 * Math.PI * radius;
    const scoreVal = result.score || 0;
    const offset = circ - (scoreVal / 100) * circ;

    const scoreRing = document.createElement('div');
    Object.assign(scoreRing.style, { position: 'relative', width: '40px', height: '40px', display: 'flex', alignItems: 'center', justifyContent: 'center' });
    scoreRing.innerHTML = `
      <svg width="40" height="40" viewBox="0 0 40 40" style="transform: rotate(-90deg); position: absolute; top: 0; left: 0;">
        <circle cx="20" cy="20" r="${radius}" fill="none" stroke="#1a1a2e" stroke-width="4"></circle>
        <circle cx="20" cy="20" r="${radius}" fill="none" stroke="${color}" stroke-width="4" stroke-dasharray="${circ}" stroke-dashoffset="100" style="transition: stroke-dashoffset 0.8s ease; --fp-dashoffset: ${offset}; animation: fpProgress 0.8s ease forwards;"></circle>
      </svg>
      <span style="font-family:'Space Grotesk',sans-serif;font-size:12px;font-weight:700;color:${color};z-index:1;">${scoreVal}</span>
    `;

    verdictRow.appendChild(vLeft);
    verdictRow.appendChild(scoreRing);
    resultBody.appendChild(verdictRow);

    // Flags
    if (result.flags && result.flags.length > 0) {
      const flagsWrap = document.createElement('div');
      Object.assign(flagsWrap.style, { display: 'flex', flexWrap: 'wrap', gap: '6px' });
      result.flags.slice(0, 2).forEach(flag => {
        const pill = document.createElement('div');
        pill.textContent = flag;
        Object.assign(pill.style, {
          background: '#0f0f1a', border: '1px solid #1a1a2e', borderRadius: '99px',
          padding: '4px 10px', fontSize: '11px', color: '#8888aa',
          whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '100%'
        });
        flagsWrap.appendChild(pill);
      });
      resultBody.appendChild(flagsWrap);
    }

    if (inner) inner.appendChild(resultBody);

    if (result.verdict === 'safe') {
      setTimeout(removeOverlay, 8000);
    }
  }

  function showNoKeyOverlay() {
    if (!overlayEl) return;
    const inner = document.getElementById('__fpInner');
    const scanBar = document.getElementById('__fpScanBar');
    const titleDiv = document.getElementById('__fpTitle');

    if (scanBar) scanBar.remove();

    if (titleDiv) {
      titleDiv.style.color = '#ffaa00';
      titleDiv.textContent = 'API Key Required';
    }

    const msg = document.createElement('div');
    Object.assign(msg.style, { fontSize: '12px', color: '#8888aa', lineHeight: '1.5' });
    msg.textContent = 'Add your Groq API key in the FinePrint popup to enable analysis.';

    if (inner) inner.appendChild(msg);

    setTimeout(removeOverlay, 6000);
  }

  // ─── Detection Logic ──────────────────────────────────────────────────────

  // Legal co-terms that should appear in a real policy page body
  const LEGAL_CO_TERMS = [
    'personal data', 'data controller', 'data processor', 'lawful basis',
    'legitimate interest', 'third party', 'data subject', 'right to erasure',
    'right to access', 'data retention', 'privacy rights', 'opt-out',
    'information we collect', 'how we use', 'your rights', 'contact us',
    'effective date', 'last updated', 'these terms', 'this agreement',
    'arbitration', 'governing law', 'intellectual property', 'liability',
    'indemnif', 'warranty', 'termination', 'prohibited'
  ];

  function isToSPage() {
    const bodyText = (document.body && document.body.innerText) ? document.body.innerText : '';

    // Must have substantial body text to be a real policy page
    if (bodyText.trim().length < 800) return false;

    const bodyLower = bodyText.toLowerCase();
    const legalTermCount = LEGAL_CO_TERMS.filter(t => bodyLower.includes(t)).length;

    // URL pattern match still requires at least 2 legal co-terms in the body
    const url = location.href.toLowerCase();
    const tosPatterns = ['/terms', '/privacy', '/tos', '/legal', '/eula', '/cookie-policy'];
    if (tosPatterns.some(p => url.includes(p)) && legalTermCount >= 2) return true;

    // Heading keyword match — requires heading + 3 legal co-terms
    const headings = document.querySelectorAll('h1, h2, h3');
    const headingKeywords = [
      'terms of service', 'privacy policy', 'cookie policy',
      'user agreement', 'terms and conditions', 'terms of use'
    ];
    for (const h of headings) {
      const text = (h.textContent || '').toLowerCase().trim();
      if (!text) continue; // skip empty headings
      if (headingKeywords.some(k => text.includes(k)) && legalTermCount >= 3) return true;
    }
    return false;
  }

  function extractToSText() {
    return (document.body.innerText || '').trim().slice(0, 3000);
  }

  // Precise cookie action keywords — a real banner almost always has one of these
  const COOKIE_ACTION_KEYWORDS = [
    'accept all', 'accept cookies', 'allow all', 'allow cookies',
    'reject all', 'reject cookies', 'decline all', 'essential only',
    'necessary only', 'manage preferences', 'manage cookies',
    'save preferences', 'cookie settings', 'i agree', 'got it'
  ];

  function isElementVisible(el) {
    try {
      if (!el.offsetWidth && !el.offsetHeight) return false;
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') return false;
      if (parseFloat(style.opacity) === 0) return false;
      return true;
    } catch (_) { return false; }
  }

  function hasCookieActionButton(el) {
    const btns = el.querySelectorAll('button, [role="button"], a[href="#"], input[type="button"], input[type="submit"]');
    for (const btn of btns) {
      const t = (btn.textContent || btn.value || '').toLowerCase().trim();
      if (COOKIE_ACTION_KEYWORDS.some(k => t.includes(k))) return true;
    }
    return false;
  }

  function findCookieBanner() {
    const cookieKeywords = [
      'we use cookies', 'this website uses cookies', 'this site uses cookies',
      'accept all', 'reject all', 'cookie consent', 'gdpr consent',
      'essential only', 'essential only cookies',
      'your choices regarding cookies', 'choices regarding cookies',
      'necessary cookies', 'functional cookies', 'we and our partners use cookies',
      'cookie preferences', 'manage cookie'
    ];

    // Tier 1 — named CMPs (highest confidence, no extra checks needed)
    const cmpSelectors = [
      '#onetrust-consent-sdk', '#CybotCookiebotDialog',
      '#qc-cmp2-container', '#qc-cmp2-ui',
      '#didomi-host', '.didomi-popup-container',
      '#usercentrics-root',
      '#sp-cc', '[id*="sourcepoint"]', '[class*="sp-message"]',
      '#truste-consent-track', '#truste-show-consent',
      '[class*="truste-consent"]'
    ];
    for (const sel of cmpSelectors) {
      const el = document.querySelector(sel);
      if (el && isElementVisible(el)) {
        const text = (el.textContent || '').toLowerCase();
        if (text.length > 100) return el.textContent.trim().slice(0, 1500);
      }
    }

    // Tier 2 — specific cookie/consent class/id selectors with action-button check
    const specificSelectors = [
      '[class*="cookie-banner"]', '[class*="cookie-consent"]',
      '[class*="cookie-notice"]', '[class*="cookie-popup"]',
      '[id*="cookie-banner"]', '[id*="cookie-consent"]',
      '[id*="cookie-notice"]', '[class*="consent-banner"]',
      '[class*="consent-popup"]', '[class*="consent-modal"]',
      '[class*="gdpr-banner"]', '[class*="gdpr-notice"]',
      '[id*="gdpr-banner"]',
      '.cc-window', '#cookieConsent',
      '[aria-label*="cookie" i]', '[aria-label*="consent" i]'
    ];
    for (const sel of specificSelectors) {
      const el = document.querySelector(sel);
      if (!el || !isElementVisible(el)) continue;
      const text = (el.textContent || '').toLowerCase();
      if (text.length < 300 || text.length > 10000) continue;
      if (cookieKeywords.some(k => text.includes(k)) && hasCookieActionButton(el)) {
        return el.textContent.trim().slice(0, 1500);
      }
    }

    // Tier 3 — role=dialog that visually looks like a cookie banner
    const dialogs = document.querySelectorAll('[role="dialog"], [role="alertdialog"]');
    for (const d of dialogs) {
      if (!isElementVisible(d)) continue;
      const text = (d.textContent || '').toLowerCase();
      if (text.length < 300 || text.length > 8000) continue;
      if (cookieKeywords.some(k => text.includes(k)) && hasCookieActionButton(d)) {
        return d.textContent.trim().slice(0, 1500);
      }
    }

    // Tier 4 — fixed/sticky positioned element with cookie keywords + action button
    // (catches custom CMP implementations not covered above)
    const candidates = document.querySelectorAll('div[class], div[id], section[class], aside');
    for (const el of candidates) {
      if (!isElementVisible(el)) continue;
      if (el.children.length > 30) continue; // skip large layout containers
      const text = (el.textContent || '').toLowerCase();
      if (text.length < 300 || text.length > 6000) continue;
      if (!cookieKeywords.some(k => text.includes(k))) continue;
      if (!hasCookieActionButton(el)) continue;
      try {
        const pos = window.getComputedStyle(el).position;
        if (pos === 'fixed' || pos === 'sticky') {
          return el.textContent.trim().slice(0, 1500);
        }
      } catch (_) { }
    }
    return null;
  }

  function checkPermissionText() {
    const permPatterns = [
      { pattern: 'wants to access your camera', type: 'camera' },
      { pattern: 'wants to use your microphone', type: 'microphone' },
      { pattern: 'wants to know your location', type: 'location' },
      { pattern: 'wants to send notifications', type: 'notifications' },
      { pattern: 'access your camera', type: 'camera' },
      { pattern: 'use your microphone', type: 'microphone' },
      { pattern: 'know your location', type: 'location' },
      { pattern: 'send you notifications', type: 'notifications' }
    ];
    const bodyText = (document.body.innerText || '').toLowerCase();
    for (const { pattern, type } of permPatterns) {
      if (bodyText.includes(pattern)) {
        const idx = bodyText.indexOf(pattern);
        const context = document.body.innerText.slice(Math.max(0, idx - 100), idx + 300);
        return { type, text: `Permission request: ${type}. Context: ${context}` };
      }
    }
    return null;
  }

  // ─── Dedup Check ─────────────────────────────────────────────────────────

  async function shouldSkip() {
    try {
      const key = `fp_${domain}`;
      const data = await chrome.storage.local.get([key, 'fp_enabled']);
      // Check if extension is enabled (default: true)
      if (data.fp_enabled === false) return true;
      const ts = data[key];
      if (!ts) return false;
      const age = Date.now() - ts;
      return age < 60 * 60 * 1000; // 1 hour
    } catch {
      return false;
    }
  }

  // ─── Main Trigger ─────────────────────────────────────────────────────────

  async function analyze(text, triggerType) {
    if (analysisInProgress || !text || text.length < 50) return;
    const skip = await shouldSkip();
    if (skip) return;

    analysisInProgress = true;
    createOverlay();

    try {
      // For cookie banners, also scan the banner DOM structure for Smart Cookie Manager
      const bannerData = (triggerType === 'cookie_banner') ? scanCookieBanner() : null;

      chrome.runtime.sendMessage({
        type: 'ANALYZE',
        text,
        url: location.href,
        domain,
        triggerType,
        bannerData: bannerData || undefined
      });
    } catch (e) {
      // Extension context may be invalidated
      removeOverlay();
      analysisInProgress = false;
    }
  }

  // ─── Run Detection ────────────────────────────────────────────────────────

  function runDetection() {
    // 1. ToS Page
    if (isToSPage()) {
      const text = extractToSText();
      if (text) {
        analyze(text, 'tos');
        return;
      }
    }

    // 2. Cookie Banner
    const cookieText = findCookieBanner();
    if (cookieText) {
      analyze(cookieText, 'cookie_banner');
      return;
    }

    // 3. Permission Request
    const perm = checkPermissionText();
    if (perm) {
      analyze(perm.text, 'permission');
      return;
    }
  }

  // Run after DOM is ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', runDetection);
  } else {
    runDetection();
  }

  // Also observe dynamic content (SPAs, cookie banners that load late)
  let observerTimeout = null;
  const observer = new MutationObserver(() => {
    if (analysisInProgress) {
      observer.disconnect();
      return;
    }
    clearTimeout(observerTimeout);
    observerTimeout = setTimeout(() => {
      const cookieText = findCookieBanner();
      if (cookieText) {
        analyze(cookieText, 'cookie_banner');
        observer.disconnect();
      }
    }, 1000);
  });

  observer.observe(document.body || document.documentElement, {
    childList: true,
    subtree: true
  });

  // Stop observing after 30 seconds (SPAs like formula1.com load banners late)
  setTimeout(() => observer.disconnect(), 30000);

  // Extra one-shot retries for slow-loading SPA consent banners (formula1.com etc.)
  // These run independently of the MutationObserver and catch banners that appear
  // after the initial page load but before any DOM mutations we'd observe.
  [5000, 10000, 18000].forEach(delay => {
    setTimeout(() => {
      if (analysisInProgress) return;
      // Skip if tab is backgrounded — avoids false positives on hidden tabs
      if (document.visibilityState === 'hidden') return;
      const cookieText = findCookieBanner();
      if (cookieText) {
        analyze(cookieText, 'cookie_banner');
        observer.disconnect();
      }
    }, delay);
  });

  // ─── Message Listener ─────────────────────────────────────────────────────

  chrome.runtime.onMessage.addListener((message) => {
    if (message.type === 'RESULT') {
      analysisInProgress = false;
      updateOverlayWithResult(message.result);
      // Show Smart Cookie Manager card if a recommendation is available
      if (message.result && message.result.cookieRecommendation) {
        // Wait for main overlay to finish rendering before positioning the card
        setTimeout(() => createCookieCard(message.result.cookieRecommendation), 350);
      }
    } else if (message.type === 'NO_KEY') {
      analysisInProgress = false;
      showNoKeyOverlay();
    } else if (message.type === 'ANALYZE_ERROR') {
      analysisInProgress = false;
      removeOverlay();
    }
  });

})();
