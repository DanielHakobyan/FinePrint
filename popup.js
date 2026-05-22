/**
 * FinePrint - Popup Script
 */
'use strict';

const $ = id => document.getElementById(id);

// ─── Init ──────────────────────────────────────────────────────────────────

async function init() {
  try {
    const data = await chrome.storage.local.get(['fp_api_key', 'fp_enabled', 'fp_history']);

    // API key
    if (data.fp_api_key) {
      $('apiKeyInput').value = data.fp_api_key;
      setKeyStatus('saved', '✓ Key saved');
    }

    // Toggle
    const enabled = data.fp_enabled !== false;
    $('enableToggle').checked = enabled;

    // Stats & recent
    loadStats(data.fp_history || []);
    loadRecent(data.fp_history || []);
  } catch (e) {
    console.error('FinePrint popup init error:', e);
  }
}

// ─── Stats ─────────────────────────────────────────────────────────────────

function loadStats(history) {
  const today = new Date().toDateString();
  const todayItems = history.filter(h => new Date(h.date).toDateString() === today);
  $('statTotal').textContent = todayItems.length;
  $('statWarning').textContent = todayItems.filter(h => h.verdict === 'warning').length;
  $('statDanger').textContent = todayItems.filter(h => h.verdict === 'danger').length;
}

// ─── Recent List ───────────────────────────────────────────────────────────

function loadRecent(history) {
  const list = $('recentList');
  const recent = history.slice(0, 5);

  if (recent.length === 0) {
    list.innerHTML = '<div class="empty-state">No sites analyzed yet</div>';
    return;
  }

  list.innerHTML = recent.map(item => `
    <div class="recent-item">
      <div class="recent-info">
        <div class="recent-domain">${escapeHtml(item.domain)}</div>
        <div class="recent-date">${formatDate(item.date)}</div>
      </div>
      <span class="verdict-badge verdict-${item.verdict}">${item.verdict.toUpperCase()}</span>
    </div>
  `).join('');
}

// ─── API Key ───────────────────────────────────────────────────────────────

function setKeyStatus(type, msg) {
  const el = $('keyStatus');
  el.textContent = msg;
  el.className = `key-status key-status-${type}`;
}

$('saveKeyBtn').addEventListener('click', async () => {
  const key = $('apiKeyInput').value.trim();
  if (!key) {
    setKeyStatus('error', '✗ Please enter an API key');
    return;
  }
  if (!key.startsWith('gsk_') && !key.startsWith('gro')) {
    setKeyStatus('error', '✗ Key should start with gsk_');
    return;
  }
  try {
    await chrome.storage.local.set({ fp_api_key: key });
    setKeyStatus('saved', '✓ Key saved successfully');
  } catch (e) {
    setKeyStatus('error', '✗ Failed to save key');
  }
});

// ─── Toggle ────────────────────────────────────────────────────────────────

$('enableToggle').addEventListener('change', async (e) => {
  try {
    await chrome.storage.local.set({ fp_enabled: e.target.checked });
  } catch (_) {}
});

// ─── Dashboard ─────────────────────────────────────────────────────────────

$('openDashboard').addEventListener('click', () => {
  chrome.tabs.create({ url: chrome.runtime.getURL('dashboard.html') });
});

// ─── Helpers ───────────────────────────────────────────────────────────────

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );
}

function formatDate(iso) {
  try {
    const d = new Date(iso);
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch { return iso; }
}

// ─── Run ───────────────────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', init);
setTimeout(() => { if (window.lucide) lucide.createIcons(); }, 100);
