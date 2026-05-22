/**
 * FinePrint — Dashboard Visual Bridge (PERFORMANCE FIXED)
 */
(function () {
  'use strict';

  const VERDICT_ICONS = {
    safe: 'shield-check',
    warning: 'alert-triangle',
    danger: 'shield-x',
  };
  const TYPE_ICONS = {
    tos: 'file-text',
    cookie_banner: 'cookie',
    permission: 'lock',
  };
  const TYPE_LABELS = {
    tos: 'ToS',
    cookie_banner: 'Cookie',
    permission: 'Permission',
  };

  function scoreColor(verdict) {
    return verdict === 'safe' ? 'var(--safe)'
      : verdict === 'warning' ? 'var(--warning)'
        : 'var(--danger)';
  }

  function safeGetFiltered() {
    try {
      if (typeof getFiltered === 'function') return getFiltered();
    } catch (_) { }
    return [];
  }

  function activeFilter() {
    const btn = document.querySelector(
      '.filter-btn.active,.filter-btn.active-safe,.filter-btn.active-warning,.filter-btn.active-danger'
    );
    return btn ? (btn.dataset.filter || 'all') : 'all';
  }

  // ── Render lock — prevents observer re-entry ──────────────────────────
  let isRendering = false;
  let bodyObserver = null;

  function renderCards(items) {
    const container = document.getElementById('cardsContainer');
    if (!container) return;

    if (!items || items.length === 0) {
      const filter = activeFilter();
      const isEmpty = filter === 'all';
      container.innerHTML = `
        <div class="table-placeholder">
          <i data-lucide="shield" class="placeholder-icon"></i>
          <div class="placeholder-title">${isEmpty ? 'No sites analyzed yet' : 'No results'}</div>
          <div class="placeholder-sub">${isEmpty
          ? 'Browse the web and FinePrint will get to work.'
          : `No ${filter} results found.`}</div>
        </div>`;
      lucide.createIcons({ context: container });
      return;
    }

    // Build HTML — NO animation-delay on re-renders, only on first load
    const isFirstLoad = container.children.length === 0;

    container.innerHTML = items.map((item, i) => {
      const verdict = item.verdict || 'safe';
      const score = item.score || 0;
      const domain = esc(item.domain || '');
      const url = esc(item.url || '#');
      const topFlag = item.flags && item.flags[0] ? esc(item.flags[0]) : '—';
      const typeKey = item.triggerType || '';
      const typeIcon = TYPE_ICONS[typeKey] || 'file-text';
      const typeLabel = TYPE_LABELS[typeKey] || typeKey || '—';
      const vIcon = VERDICT_ICONS[verdict] || 'shield';
      const col = scoreColor(verdict);
      const favDomain = encodeURIComponent(item.domain || '');
      const delay = isFirstLoad ? Math.min(i * 40, 320) : 0;

      return `
        <div class="history-card" data-domain="${domain}" data-id="${item.id != null ? item.id : i}"
             style="animation-delay:${delay}ms">
          <div class="hc-domain">
            <img class="hc-favicon"
                 src="https://www.google.com/s2/favicons?domain=${favDomain}&sz=32"
                 alt="" loading="lazy" onerror="this.style.display='none'">
            <div class="hc-domain-text">
              <a href="${url}" target="_blank" class="hc-domain-link" title="${url}">${domain}</a>
            </div>
          </div>
          <div class="hc-date">${fmtDate(item.date)}</div>
          <div class="hc-type">
            <i data-lucide="${typeIcon}" style="width:13px;height:13px;color:var(--text-muted)"></i>
            <span>${typeLabel}</span>
          </div>
          <div class="hc-verdict">
            <span class="verdict-badge verdict-${verdict}">
              <i data-lucide="${vIcon}" style="width:10px;height:10px"></i>
              ${verdict.toUpperCase()}
            </span>
          </div>
          <div class="hc-score">
            <div class="score-bar-wrap">
              <div class="score-bar">
                <div class="score-fill" data-target="${score}"
                     style="background:${col};width:0%"></div>
              </div>
              <span class="score-num" style="color:${col}">${score}</span>
            </div>
          </div>
          <div class="hc-flag" title="${topFlag}">${topFlag}</div>
          <div class="hc-arrow">
            <i data-lucide="chevron-right" class="hc-arrow-icon"></i>
          </div>
        </div>`;
    }).join('');

    // Replace [data-lucide] with actual SVGs
    lucide.createIcons({ context: container });

    // Animate score bars
    requestAnimationFrame(() => {
      container.querySelectorAll('.score-fill[data-target]').forEach(el => {
        el.style.width = (parseFloat(el.dataset.target) || 0) + '%';
      });
    });

    // Event listeners
    container.querySelectorAll('.history-card').forEach((card, i) => {
      card.addEventListener('click', () => openPanel(items[i]));
    });
    container.querySelectorAll('.hc-domain-link').forEach(link => {
      link.addEventListener('click', e => e.stopPropagation());
    });
  }

  // ── Detail side panel ─────────────────────────────────────────────────
  function openPanel(item) {
    const panel = document.getElementById('detailPanel');
    const overlay = document.getElementById('panelOverlay');
    const title = document.getElementById('panelTitle');
    const body = document.getElementById('panelBody');
    if (!panel || !body) return;

    const verdict = item.verdict || 'safe';
    const col = scoreColor(verdict);
    const vIcon = VERDICT_ICONS[verdict] || 'shield';

    const flagHTML = (item.flags || [])
      .map(f => `<span class="flag-chip">${esc(f)}</span>`).join('');

    const dims = item.dimensions;
    let dimHTML = '';
    if (dims && typeof dims === 'object') {
      const rows = [
        ['Data Collection', dims.data_collection, 20],
        ['Data Sharing', dims.data_sharing, 20],
        ['User Rights', dims.user_rights, 20],
        ['Data Security', dims.data_security, 20],
        ['Content & Finance', dims.content_financial_risk, 20],
      ];
      dimHTML = `
        <div>
          <div class="panel-section-title">Score Breakdown</div>
          ${rows.map(([label, val, max], di) => {
        const v = val || 0;
        const pct = Math.round((v / max) * 100);
        return `
              <div class="dim-row" style="animation:fadeUp .3s ease ${di * 60}ms both">
                <div class="dim-label-row">
                  <span class="dim-label">${label}</span>
                  <span class="dim-score">${v}/${max}</span>
                </div>
                <div class="dim-bar">
                  <div class="dim-fill" data-pct="${pct}"
                       style="background:${col};width:0%"></div>
                </div>
              </div>`;
      }).join('')}
          <div class="dim-total">
            <span>Total Score</span>
            <span>${item.score || 0}/100</span>
          </div>
        </div>`;
    }

    title.textContent = item.title || item.domain || 'Analysis Details';
    body.innerHTML = `
      <div style="height:4px;background:${col};margin:-20px -24px 14px;flex-shrink:0;border-radius:0"></div>
      <div class="panel-verdict-row">
        <i data-lucide="${vIcon}" class="panel-verdict-icon" style="color:${col}"></i>
        <span class="panel-verdict-text" style="color:${col}">
          ${verdict.charAt(0).toUpperCase() + verdict.slice(1)}
        </span>
        <span style="margin-left:auto;font-family:'Space Grotesk',sans-serif;
              font-size:32px;font-weight:700;color:${col};line-height:1">
          ${item.score || 0}
        </span>
      </div>
      ${item.summary ? `
      <div>
        <div class="panel-section-title">Summary</div>
        <div class="panel-summary">${esc(item.summary)}</div>
      </div>` : ''}
      ${item.flags && item.flags.length ? `
      <div>
        <div class="panel-section-title">Flags Detected</div>
        <div class="panel-flags">${flagHTML}</div>
      </div>` : ''}
      ${dimHTML}
      <div>
        <div class="panel-section-title">Metadata</div>
        <div class="panel-meta">
          Analyzed: ${fmtDateFull(item.date)}<br>
          Trigger: ${esc(item.triggerType || '—')}<br>
          Score: ${item.score || 0}/100
        </div>
      </div>
      <a href="${esc(item.url || '#')}" target="_blank" class="panel-link">
        <i data-lucide="external-link"></i> Visit page
      </a>`;

    lucide.createIcons({ context: body });

    setTimeout(() => {
      body.querySelectorAll('.dim-fill[data-pct]').forEach(el => {
        el.style.width = (parseFloat(el.dataset.pct) || 0) + '%';
      });
    }, 60);

    panel.classList.add('panel-open');
    if (overlay) {
      overlay.style.display = 'block';
      requestAnimationFrame(() => overlay.classList.add('overlay-visible'));
    }
  }

  // ── Observer — FIXED: disconnect before render, reconnect after ───────
  function syncCards() {
    if (isRendering) return; // block re-entry
    isRendering = true;

    // Disconnect observer BEFORE touching the DOM
    if (bodyObserver) bodyObserver.disconnect();

    renderCards(safeGetFiltered());

    // Reconnect AFTER render is done
    const tbody = document.getElementById('historyBody');
    if (tbody && bodyObserver) {
      bodyObserver.observe(tbody, { childList: true });
    }

    isRendering = false;
  }

  function attachObserver() {
    const tbody = document.getElementById('historyBody');
    if (!tbody) { setTimeout(attachObserver, 100); return; }

    // childList ONLY — no subtree, no characterData (those caused the loop)
    bodyObserver = new MutationObserver(syncCards);
    bodyObserver.observe(tbody, { childList: true });

    syncCards();
  }

  document.addEventListener('DOMContentLoaded', () => {
    setTimeout(attachObserver, 80);
    if (window.lucide) lucide.createIcons();

    // ── Search ──────────────────────────────────────────────────────────
    const dashSearch = document.getElementById('dashSearch');
    if (dashSearch) {
      dashSearch.addEventListener('input', () => {
        const q = dashSearch.value.toLowerCase();
        document.querySelectorAll('.history-card').forEach(card => {
          card.style.display =
            (card.dataset.domain || '').toLowerCase().includes(q) ? '' : 'none';
        });
      });
    }

    // ── Panel close ─────────────────────────────────────────────────────
    const panelOverlay = document.getElementById('panelOverlay');
    const detailPanel = document.getElementById('detailPanel');
    const panelClose = document.getElementById('panelClose');

    function closePanel() {
      if (detailPanel) detailPanel.classList.remove('panel-open');
      if (panelOverlay) panelOverlay.classList.remove('overlay-visible');
    }
    if (panelOverlay) panelOverlay.addEventListener('click', closePanel);
    if (panelClose) panelClose.addEventListener('click', closePanel);
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') closePanel();
    });

    // ── Stat count-up — runs ONCE, no observer loop ─────────────────────
    function animateCount(el, target) {
      const duration = 650;
      const start = performance.now();
      function step(now) {
        const t = Math.min((now - start) / duration, 1);
        const ease = 1 - Math.pow(1 - t, 3);
        el.textContent = Math.round(ease * target);
        if (t < 1) requestAnimationFrame(step);
      }
      requestAnimationFrame(step);
    }

    // Watch stats ONCE — use a flag so animation never fires twice
    const statIds = ['sTotal', 'sSafe', 'sWarning', 'sDanger'];
    const statObserver = new MutationObserver(() => {
      statObserver.disconnect(); // disconnect immediately — run once only
      statIds.forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        const val = parseInt(el.textContent, 10);
        if (!isNaN(val) && val > 0) animateCount(el, val);
      });
    });

    statIds.forEach(id => {
      const el = document.getElementById(id);
      if (el) statObserver.observe(el, { childList: true, subtree: true });
    });
  });

  // ── Helpers ───────────────────────────────────────────────────────────
  function esc(str) {
    return String(str || '').replace(/[&<>"']/g, c =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function fmtDate(iso) {
    try {
      return new Date(iso).toLocaleDateString(undefined,
        { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    }
    catch (_) { return iso || ''; }
  }
  function fmtDateFull(iso) {
    try {
      return new Date(iso).toLocaleString(undefined,
        {
          year: 'numeric', month: 'long', day: 'numeric',
          hour: '2-digit', minute: '2-digit'
        });
    }
    catch (_) { return iso || ''; }
  }

})();