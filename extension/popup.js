(function initPopup() {
  const cfg = window.BD_EXTENSION_CONFIG || {};
  const dashboardUrl = cfg.DASHBOARD_URL || 'http://localhost:3000';

  const versionEl = document.getElementById('version-label');
  const statusDot = document.getElementById('status-dot');
  const statusText = document.getElementById('status-text');
  const bookmarkCountEl = document.getElementById('bookmark-count');
  const folderCountEl = document.getElementById('folder-count');
  const lastReadEl = document.getElementById('last-read');
  const errorBox = document.getElementById('error-box');
  const refreshBtn = document.getElementById('refresh-btn');
  const openBtn = document.getElementById('open-dashboard-btn');

  function formatTime(ms) {
    if (!ms || typeof ms !== 'number') return 'Never';
    try {
      return new Date(ms).toLocaleString([], {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      });
    } catch {
      return 'Recently';
    }
  }

  function showError(msg) {
    if (!msg) {
      errorBox.textContent = '';
      errorBox.classList.add('hidden');
      return;
    }
    errorBox.textContent = msg;
    errorBox.classList.remove('hidden');
  }

  function render(status, version) {
    versionEl.textContent = 'v' + (version || chrome.runtime.getManifest().version || '1.0');

    const bookmarks = typeof status.bookmarkCount === 'number' ? status.bookmarkCount : 0;
    const folders = typeof status.folderCount === 'number' ? status.folderCount : 0;
    bookmarkCountEl.textContent = bookmarks.toLocaleString();
    folderCountEl.textContent = folders.toLocaleString();
    lastReadEl.textContent = formatTime(status.lastReadAt);

    // Connected if dashboard pinged within the last 10 minutes
    const connectedRecently =
      typeof status.lastConnectedAt === 'number' &&
      Date.now() - status.lastConnectedAt < 10 * 60 * 1000;

    if (connectedRecently) {
      statusDot.className = 'dot dot-connected';
      statusText.textContent = 'Connected to dashboard';
    } else if (typeof status.lastConnectedAt === 'number') {
      statusDot.className = 'dot dot-idle';
      statusText.textContent = 'Ready · Open dashboard to sync';
    } else {
      statusDot.className = 'dot dot-idle';
      statusText.textContent = 'Ready · Waiting for dashboard tab';
    }
  }

  function loadStatus(type) {
    showError('');
    refreshBtn.disabled = true;
    chrome.runtime.sendMessage({ type }, (response) => {
      refreshBtn.disabled = false;
      const err = chrome.runtime.lastError;
      if (err || !response || !response.ok) {
        statusDot.className = 'dot dot-idle';
        statusText.textContent = 'Unable to read status';
        showError(
          (err && err.message) || (response && response.error) || 'Failed to read bookmarks.',
        );
        return;
      }
      render(response.status || {}, response.version);
    });
  }

  refreshBtn.addEventListener('click', () => loadStatus('BD_POPUP_REFRESH'));

  openBtn.addEventListener('click', () => {
    chrome.tabs.create({ url: dashboardUrl });
  });

  loadStatus('BD_POPUP_STATUS');
})();
