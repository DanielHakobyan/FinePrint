/**
 * FinePrint — Dashboard Script
 */
'use strict';

const $ = id => document.getElementById(id);

let allHistory = [];
let currentFilter = 'all';
let expandedId = null;

// ─── Init ──────────────────────────────────────────────────────────────────

async function init() {
  try {
    const data = await chrome.storage.local.get(['fp_history']);
    allHistory = Array.isArray(data.fp_history) ? data.fp_history : [];
  } catch (e) {
    allHistory = [];
  }
  renderStats();
  renderTable();
}

// ─── Stats ─────────────────────────────────────────────────────────────────

function renderStats() {
  $('sTotal').textContent   = allHistory.length;
  $('sSafe').textContent    = allHistory.filter(h => h.verdict === 'safe').length;
  $('sWarning').textContent = allHistory.filter(h => h.verdict === 'warning').length;
  $('sDanger').textContent  = allHistory.filter(h => h.verdict === 'danger').length;
}

// ─── Table ─────────────────────────────────────────────────────────────────

function getFiltered() {
  if (currentFilter === 'all') return allHistory;
  return allHistory.filter(h => h.verdict === currentFilter);
}

function renderTable() {
  const tbody = $('historyBody');
  const items = getFiltered();

  if (items.length === 0) {
    tbody.innerHTML = `
      <tr><td colspan="6">
        <div class="table-placeholder">
          <span>${currentFilter === 'all' ? '📋' : '🔍'}</span>
          ${currentFilter === 'all'
            ? 'No analysis history yet. Browse a website with a Terms of Service or cookie banner.'
            : `No ${currentFilter} results found.`}
        </div>
      </td></tr>`;
    return;
  }

  tbody.innerHTML = items.map((item, idx) => {
    const scoreColor = item.verdict === 'safe' ? '#22c55e'
                     : item.verdict === 'warning' ? '#f59e0b'
                     : '#ef4444';
    const topFlag = item.flags && item.flags[0] ? escapeHtml(item.flags[0]) : '—';
    const triggerLabel = {
      tos: 'Terms of Service',
      cookie_banner: 'Cookie Banner',
      permission: 'Permission'
    }[item.triggerType] || item.triggerType || '—';

    return `
      <tr data-id="${item.id}" data-idx="${idx}" class="data-row${expandedId === item.id ? ' expanded' : ''}">
        <td class="td-domain">
          <a href="${escapeHtml(item.url)}" target="_blank" title="${escapeHtml(item.url)}"
             onclick="event.stopPropagation()">
            ${escapeHtml(item.domain)}
          </a>
        </td>
        <td style="white-space:nowrap;color:var(--muted2)">${formatDate(item.date)}</td>
        <td style="color:var(--muted)">${escapeHtml(triggerLabel)}</td>
        <td><span class="verdict-badge verdict-${item.verdict}">${item.verdict.toUpperCase()}</span></td>
        <td>
          <div class="score-bar-wrap">
            <div class="score-bar">
              <div class="score-fill"
                   style="width:${item.score}%;background:${scoreColor}"></div>
            </div>
            <span class="score-num" style="color:${scoreColor}">${item.score}</span>
          </div>
        </td>
        <td style="color:var(--muted);max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"
            title="${topFlag}">${topFlag}</td>
      </tr>
      ${expandedId === item.id ? renderExpandedRow(item) : ''}
    `;
  }).join('');

  // Row click handlers
  tbody.querySelectorAll('.data-row').forEach(row => {
    row.addEventListener('click', () => toggleExpand(Number(row.dataset.id)));
  });
}

function renderExpandedRow(item) {
  const flagChips = (item.flags || []).map(f =>
    `<span class="flag-chip">${escapeHtml(f)}</span>`
  ).join('');

  return `
    <tr class="expand-row">
      <td colspan="6">
        <div class="expand-inner">
          <div class="expand-title">${escapeHtml(item.title || 'Analysis Details')}</div>
          <div class="expand-summary">${escapeHtml(item.summary || 'No summary available.')}</div>
          ${item.flags && item.flags.length
            ? `<div><div style="font-size:11px;color:var(--muted);margin-bottom:6px;font-weight:600;text-transform:uppercase;letter-spacing:.06em">Flags Detected</div>
               <div class="expand-flags">${flagChips}</div></div>`
            : ''}
          <div class="expand-meta">
            Analyzed: ${formatDateFull(item.date)} &nbsp;·&nbsp;
            Trigger: ${escapeHtml(item.triggerType || '—')} &nbsp;·&nbsp;
            Score: ${item.score}/100
          </div>
          <a href="${escapeHtml(item.url)}" target="_blank" class="expand-link">↗ Visit page</a>
        </div>
      </td>
    </tr>
  `;
}

function toggleExpand(id) {
  expandedId = expandedId === id ? null : id;
  renderTable();
}

// ─── Filters ───────────────────────────────────────────────────────────────

$('filterBar').addEventListener('click', e => {
  const btn = e.target.closest('.filter-btn');
  if (!btn) return;

  currentFilter = btn.dataset.filter;
  expandedId = null;

  document.querySelectorAll('.filter-btn').forEach(b => {
    b.className = 'filter-btn';
  });

  if (currentFilter === 'all') btn.classList.add('active');
  else btn.classList.add(`active-${currentFilter}`);

  renderTable();
});

// ─── Export ────────────────────────────────────────────────────────────────

$('exportBtn').addEventListener('click', () => {
  try {
    const json = JSON.stringify(allHistory, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href     = url;
    a.download = `fineprint-history-${new Date().toISOString().slice(0,10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  } catch (e) {
    alert('Export failed: ' + e.message);
  }
});

// ─── Clear ─────────────────────────────────────────────────────────────────

$('clearBtn').addEventListener('click', async () => {
  if (!confirm('Clear all analysis history? This cannot be undone.')) return;
  try {
    // Clear history and all dedup keys
    const all = await chrome.storage.local.get(null);
    const keysToRemove = Object.keys(all).filter(k => k.startsWith('fp_') && k !== 'fp_api_key' && k !== 'fp_enabled');
    await chrome.storage.local.remove(['fp_history', ...keysToRemove]);
    allHistory = [];
    renderStats();
    renderTable();
  } catch (e) {
    alert('Failed to clear history: ' + e.message);
  }
});

// ─── Helpers ───────────────────────────────────────────────────────────────

function escapeHtml(str) {
  return String(str || '').replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );
}

function formatDate(iso) {
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      month: 'short', day: 'numeric',
      hour: '2-digit', minute: '2-digit'
    });
  } catch { return iso; }
}

function formatDateFull(iso) {
  try {
    return new Date(iso).toLocaleString(undefined, {
      year: 'numeric', month: 'long', day: 'numeric',
      hour: '2-digit', minute: '2-digit'
    });
  } catch { return iso; }
}

// ─── Run ───────────────────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', init);
