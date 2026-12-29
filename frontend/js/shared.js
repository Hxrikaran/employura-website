/**
 * Employura Shared Platform Utilities
 * Connects frontend UI to the Express + MongoDB API while preserving
 * currency conversion, accessible drawer/modals, notifications, and navigation.
 */
(function (window) {
  'use strict';

  const CURRENCY_CONFIG = {
    US: { code: 'USD', symbol: '$', name: 'USA', rate: 1.0, locale: 'en-US' },
    IN: { code: 'INR', symbol: '₹', name: 'India', rate: 86.8, locale: 'en-IN' },
    GB: { code: 'GBP', symbol: '£', name: 'UK', rate: 0.79, locale: 'en-GB' },
    AE: { code: 'AED', symbol: 'AED', name: 'UAE', rate: 3.67, locale: 'en-AE' },
    CA: { code: 'CAD', symbol: 'CA$', name: 'Canada', rate: 1.39, locale: 'en-CA' },
    AU: { code: 'AUD', symbol: 'A$', name: 'Australia', rate: 1.54, locale: 'en-AU' },
    DE: { code: 'EUR', symbol: '€', name: 'Germany', rate: 0.93, locale: 'de-DE' },
    FR: { code: 'EUR', symbol: '€', name: 'France', rate: 0.93, locale: 'fr-FR' },
    JP: { code: 'JPY', symbol: '¥', name: 'Japan', rate: 153.5, locale: 'ja-JP' },
    SG: { code: 'SGD', symbol: 'S$', name: 'Singapore', rate: 1.34, locale: 'en-SG' },
    BR: { code: 'BRL', symbol: 'R$', name: 'Brazil', rate: 5.72, locale: 'pt-BR' }
  };

  const STORAGE_KEYS = {
    TOKEN: 'employura_auth_token',
    USER: 'employura_current_user',
    LOCATION: 'employura_user_location',
    RECENT_SEARCHES: 'employura_recent_searches',
    RECENTLY_VIEWED: 'employura_recently_viewed'
  };

  // In-memory hydrated user state from API
  const userState = {
    savedJobIds: new Set(),
    appliedJobIds: new Set(),
    profile: null,
    notifications: [],
    notificationPrefs: { jobAlerts: true, applicationUpdates: true }
  };

  let lastFocusedBeforeOverlay = null;
  let activeFocusTrapContainer = null;

  function getApiUrl(path) {
    const base = (window.EMPLOYURA_CONFIG && window.EMPLOYURA_CONFIG.API_BASE_URL) || '';
    return `${base}${path}`;
  }

  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeParseJSON(raw, fallback) {
    if (!raw) return fallback;
    try {
      return JSON.parse(raw);
    } catch (_e) {
      return fallback;
    }
  }

  /**
   * Computes a WCAG AA compliant inline style for company avatar badges.
   * Bright brand colors (e.g. gold/amber) keep their subtle tint & border while
   * darkening foreground text so initials remain high-contrast.
   */
  function getCompanyAvatarStyle(rawHex) {
    const hex = /^#[0-9a-f]{6}$/i.test(String(rawHex || '').trim()) ? String(rawHex).trim() : '#122C51';
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);

    const toLinear = (c) => {
      const s = c / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    const lum = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);

    let fg = hex;
    if (lum > 0.16) {
      const factor = lum > 0.32 ? 0.42 : 0.62;
      const dr = Math.round(r * factor);
      const dg = Math.round(g * factor);
      const db = Math.round(b * factor);
      fg = `rgb(${dr}, ${dg}, ${db})`;
    }

    return `background:rgba(${r}, ${g}, ${b}, 0.11); color:${fg}; border-color:rgba(${r}, ${g}, ${b}, 0.28);`;
  }

  // ── HTTP CLIENT & AUTH STORAGE ──
  function getLoginPageUrl(query = '') {
    const isFile = window.location.protocol === 'file:';
    const base = isFile ? 'login.html' : '/login';
    return query ? `${base}?${query}` : base;
  }

  function readFromStorage(key) {
    try {
      return localStorage.getItem(key) || sessionStorage.getItem(key) || '';
    } catch (_err) {
      return '';
    }
  }

  function getActiveAuthStore() {
    try {
      if (localStorage.getItem(STORAGE_KEYS.TOKEN)) return localStorage;
      if (sessionStorage.getItem(STORAGE_KEYS.TOKEN)) return sessionStorage;
    } catch (_err) {}
    return localStorage;
  }

  function getAuthToken() {
    return readFromStorage(STORAGE_KEYS.TOKEN);
  }

  function setAuthSession(token, user) {
    const store = getActiveAuthStore();
    if (token) store.setItem(STORAGE_KEYS.TOKEN, token);
    if (user) store.setItem(STORAGE_KEYS.USER, JSON.stringify(user));
    syncAuthNavState();
  }

  function clearAuthSession() {
    try {
      localStorage.removeItem(STORAGE_KEYS.TOKEN);
      localStorage.removeItem(STORAGE_KEYS.USER);
      sessionStorage.removeItem(STORAGE_KEYS.TOKEN);
      sessionStorage.removeItem(STORAGE_KEYS.USER);
    } catch (_err) {}
    userState.savedJobIds.clear();
    userState.appliedJobIds.clear();
    userState.profile = null;
    userState.notifications = [];
    updateSavedBadges();
    syncAuthNavState();
  }

  function getCurrentUser() {
    if (!getAuthToken()) return null;
    return safeParseJSON(readFromStorage(STORAGE_KEYS.USER), null);
  }

  function isAuthenticated() {
    return Boolean(getAuthToken());
  }

  function redirectToLogin(reason = '') {
    const currentFile = window.location.pathname.split('/').pop() || 'index.html';
    if (currentFile === 'login' || currentFile === 'login.html' || currentFile === 'signin') return;

    const params = new URLSearchParams();
    if (reason) params.set('reason', reason);
    const isDefaultHome =
      window.location.pathname === '/' ||
      currentFile === '' ||
      currentFile === 'index' ||
      currentFile === 'index.html' ||
      currentFile === 'jobs';
    if (!isDefaultHome || window.location.search) {
      params.set('next', `${window.location.pathname}${window.location.search}`);
    }
    const qs = params.toString();
    window.location.replace(getLoginPageUrl(qs));
  }

  async function apiRequest(path, options = {}) {
    const token = getAuthToken();
    const headers = { ...(options.headers || {}) };
    if (options.body && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const response = await fetch(getApiUrl(path), {
      ...options,
      headers
    });

    let data = null;
    try {
      data = await response.json();
    } catch (_err) {
      data = null;
    }

    if (response.status === 401 && token && !options.skipAuthReset) {
      clearAuthSession();
      redirectToLogin('expired');
    }

    if (!response.ok) {
      const err = new Error((data && data.error) || `Request failed (${response.status})`);
      err.status = response.status;
      err.data = data;
      throw err;
    }

    return data;
  }

  // ── CURRENCY HELPERS ──
  function getUserLocation() {
    const stored = localStorage.getItem(STORAGE_KEYS.LOCATION) || 'US';
    return CURRENCY_CONFIG[stored] ? stored : 'US';
  }

  function setUserLocation(countryCode) {
    if (!CURRENCY_CONFIG[countryCode]) return getUserLocation();
    localStorage.setItem(STORAGE_KEYS.LOCATION, countryCode);
    syncCurrencySelects(countryCode);
    return countryCode;
  }

  function getActiveCurrency() {
    return CURRENCY_CONFIG[getUserLocation()] || CURRENCY_CONFIG.US;
  }

  function convertFromUSD(amountUSD) {
    const curr = getActiveCurrency();
    return Math.round((Number(amountUSD) || 0) * curr.rate);
  }

  function formatSingleSalary(amountUSD) {
    const curr = getActiveCurrency();
    const converted = convertFromUSD(amountUSD);
    try {
      return new Intl.NumberFormat(curr.locale, {
        style: 'currency',
        currency: curr.code,
        maximumFractionDigits: 0
      }).format(converted);
    } catch (_e) {
      return `${curr.symbol}${converted.toLocaleString()}`;
    }
  }

  function formatSalaryBand(minUSD, maxUSD) {
    if (!minUSD && !maxUSD) return 'Salary not disclosed';
    if (minUSD && !maxUSD) return `${formatSingleSalary(minUSD)}+ / yr`;
    if (!minUSD && maxUSD) return `Up to ${formatSingleSalary(maxUSD)} / yr`;
    return `${formatSingleSalary(minUSD)} – ${formatSingleSalary(maxUSD)} / yr`;
  }

  function syncCurrencySelects(code) {
    const desktop = document.getElementById('nav-location-select');
    const mobile = document.getElementById('mobile-location-select');
    if (desktop && desktop.value !== code) desktop.value = code;
    if (mobile && mobile.value !== code) mobile.value = code;
  }

  // ── JOB QUALITY, TRUST & FRESHNESS HELPERS ──
  function isJobExpired(job) {
    if (!job) return false;
    if (job.expired === true) return true;
    const status = String(job.status || '').toLowerCase();
    if (status === 'expired' || status === 'closed' || status === 'filled') return true;
    if (job.expiresAt) {
      const expTime = new Date(job.expiresAt).getTime();
      if (!Number.isNaN(expTime) && Date.now() > expTime) return true;
    }
    return false;
  }

  function isCompanyVerified(job) {
    return Boolean(job && job.verifiedCompany === true);
  }

  function getJobAgeHours(job) {
    if (!job) return 48;
    const label = String(job.postedTime || '').toLowerCase().trim();
    if (label.includes('just now') || label.includes('minute') || label.includes('min')) return 0.1;
    const hourMatch = label.match(/(\d+)\s*hour/);
    if (hourMatch) return Number(hourMatch[1]);
    const dayMatch = label.match(/(\d+)\s*day/);
    if (dayMatch) return Number(dayMatch[1]) * 24;
    const weekMatch = label.match(/(\d+)\s*week/);
    if (weekMatch) return Number(weekMatch[1]) * 168;

    if (job.postedTimestamp) {
      const diffHours = (Date.now() - Number(job.postedTimestamp)) / 3600000;
      if (diffHours >= 0 && diffHours < 24 * 365) return diffHours;
    }
    return 48;
  }

  function getJobFreshness(job) {
    if (isJobExpired(job)) {
      return { label: 'Expired', tier: 'expired', isFresh: false };
    }
    const hours = getJobAgeHours(job);
    const postedLabel = job.postedTime ? `Posted ${job.postedTime}` : 'Recently posted';
    if (hours <= 6) {
      return { label: postedLabel, badge: 'New today', tier: 'fresh', isFresh: true };
    }
    if (hours <= 24) {
      return { label: postedLabel, badge: 'Within 24h', tier: 'recent', isFresh: true };
    }
    return { label: postedLabel, badge: '', tier: 'standard', isFresh: false };
  }

  function getCompanyProfileUrl(companyName) {
    return `company.html?name=${encodeURIComponent(companyName || '')}`;
  }

  // ── HYDRATE USER DATA FROM BACKEND ──
  async function hydrateAuthenticatedState() {
    if (!isAuthenticated()) {
      clearAuthSession();
      return;
    }

    try {
      const [meRes, savedRes, appsRes, profRes, notifRes] = await Promise.allSettled([
        apiRequest('/api/auth/me'),
        apiRequest('/api/saved-jobs'),
        apiRequest('/api/applications'),
        apiRequest('/api/profile'),
        apiRequest('/api/notifications')
      ]);

      if (meRes.status === 'fulfilled' && meRes.value.user) {
        getActiveAuthStore().setItem(STORAGE_KEYS.USER, JSON.stringify(meRes.value.user));
      }
      if (savedRes.status === 'fulfilled') {
        userState.savedJobIds = new Set(savedRes.value.savedJobIds || []);
      }
      if (appsRes.status === 'fulfilled') {
        userState.appliedJobIds = new Set((appsRes.value.applications || []).map(a => a.jobId).filter(Boolean));
      }
      if (profRes.status === 'fulfilled') {
        userState.profile = profRes.value.profile || null;
      }
      if (notifRes.status === 'fulfilled') {
        userState.notifications = notifRes.value.notifications || [];
        userState.notificationPrefs = notifRes.value.preferences || { jobAlerts: true, applicationUpdates: true };
      }

      updateSavedBadges();
      syncAuthNavState();
      renderNotificationsPanel();
    } catch (_err) {
      // Handled by apiRequest 401 cleanup if invalid
    }
  }

  // ── SAVED JOBS HELPERS ──
  function getSavedJobIds() {
    return new Set(userState.savedJobIds);
  }

  function getAppliedJobIds() {
    return new Set(userState.appliedJobIds);
  }

  async function toggleSavedJob(jobId) {
    if (!isAuthenticated()) {
      showToast('Please <a href="/login">sign in</a> to save jobs to your account.', 'info');
      return null;
    }

    const res = await apiRequest(`/api/saved-jobs/${encodeURIComponent(jobId)}/toggle`, {
      method: 'POST'
    });
    userState.savedJobIds = new Set(res.savedJobIds || []);
    updateSavedBadges();
    return Boolean(res.saved);
  }

  function updateSavedBadges() {
    const count = userState.savedJobIds.size;
    const badges = document.querySelectorAll('#saved-count-badge, #mobile-saved-count-badge, #bottom-saved-count-badge');
    badges.forEach(badge => {
      badge.textContent = String(count);
      badge.style.display = count > 0 ? 'inline-flex' : 'none';
    });
  }

  // ── RECENT SEARCHES & RECENTLY VIEWED (UI CONVENIENCE STATE) ──
  function getRecentSearches() {
    const list = safeParseJSON(localStorage.getItem(STORAGE_KEYS.RECENT_SEARCHES), []);
    return Array.isArray(list) ? list : [];
  }

  function addRecentSearch(keyword, location) {
    const kw = (keyword || '').trim();
    const loc = (location || '').trim();
    if (!kw && !loc) return;
    const existing = getRecentSearches().filter(item =>
      !(item.keyword.toLowerCase() === kw.toLowerCase() && item.location.toLowerCase() === loc.toLowerCase())
    );
    existing.unshift({ keyword: kw, location: loc, searchedAt: Date.now() });
    localStorage.setItem(STORAGE_KEYS.RECENT_SEARCHES, JSON.stringify(existing.slice(0, 5)));
  }

  function clearRecentSearches() {
    localStorage.removeItem(STORAGE_KEYS.RECENT_SEARCHES);
  }

  function getRecentlyViewedIds() {
    const list = safeParseJSON(localStorage.getItem(STORAGE_KEYS.RECENTLY_VIEWED), []);
    return Array.isArray(list) ? list : [];
  }

  function addRecentlyViewed(jobId) {
    if (!jobId) return;
    const existing = getRecentlyViewedIds().filter(id => id !== jobId);
    existing.unshift(jobId);
    localStorage.setItem(STORAGE_KEYS.RECENTLY_VIEWED, JSON.stringify(existing.slice(0, 6)));
  }

  function clearRecentlyViewed() {
    localStorage.removeItem(STORAGE_KEYS.RECENTLY_VIEWED);
  }

  // ── RECOMMENDATIONS & SIMILAR JOBS (REAL DATA) ──
  function getRecommendedJobs(jobs, limit = 3) {
    if (!Array.isArray(jobs) || jobs.length === 0) return { items: [], userSkills: [] };
    const profileSkills = userState.profile && Array.isArray(userState.profile.skills)
      ? userState.profile.skills
      : [];
    const skillLowerSet = new Set(profileSkills.map(s => s.toLowerCase()));
    if (skillLowerSet.size === 0) return { items: [], userSkills: [] };

    const appliedIds = getAppliedJobIds();
    const scored = jobs
      .filter(j => !isJobExpired(j) && !appliedIds.has(j.id))
      .map(job => {
        const jobSkills = Array.isArray(job.skills) ? job.skills : [];
        const matchedSkills = jobSkills.filter(s => skillLowerSet.has(s.toLowerCase()));
        return { job, matchedSkills };
      })
      .filter(entry => entry.matchedSkills.length > 0)
      .sort((a, b) =>
        b.matchedSkills.length - a.matchedSkills.length ||
        (b.job.postedTimestamp || 0) - (a.job.postedTimestamp || 0)
      )
      .slice(0, limit);

    return { items: scored, userSkills: profileSkills };
  }

  function getSimilarJobs(targetJob, allJobs, limit = 3) {
    if (!targetJob || !Array.isArray(allJobs)) return [];
    const targetSkills = new Set((targetJob.skills || []).map(s => s.toLowerCase()));
    return allJobs
      .filter(j => j.id !== targetJob.id && !isJobExpired(j))
      .map(job => {
        const sharedSkills = (job.skills || []).filter(s => targetSkills.has(s.toLowerCase()));
        const sameDept = job.department && targetJob.department && job.department === targetJob.department ? 1 : 0;
        const score = sharedSkills.length * 2 + sameDept;
        return { job, sharedSkills, sameDept, score };
      })
      .filter(entry => entry.score > 0)
      .sort((a, b) => b.score - a.score || (b.job.postedTimestamp || 0) - (a.job.postedTimestamp || 0))
      .slice(0, limit);
  }

  // ── NOTIFICATIONS ──
  function getNotificationPrefs() {
    return userState.notificationPrefs;
  }

  function addSessionNotification({ title, body, type = 'info', link = '' }) {
    userState.notifications.unshift({
      id: `sess-${Date.now().toString(36)}`,
      title,
      body,
      type,
      link,
      createdAtMs: Date.now()
    });
    userState.notifications = userState.notifications.slice(0, 20);
    renderNotificationsPanel();
  }

  function renderNotificationsPanel() {
    const panel = document.getElementById('notifications-panel');
    const badge = document.getElementById('notifications-count-badge');
    const items = userState.notifications || [];
    const prefs = userState.notificationPrefs || { jobAlerts: true, applicationUpdates: true };

    if (badge) {
      badge.textContent = String(items.length);
      badge.style.display = items.length > 0 ? 'inline-flex' : 'none';
    }

    if (!panel) return;
    const listWrap = panel.querySelector('#notifications-feed-list');
    const clearBtn = panel.querySelector('#btn-clear-notifications');
    const prefJob = panel.querySelector('#pref-job-alerts');
    const prefApp = panel.querySelector('#pref-app-updates');
    const noteEl = panel.querySelector('.notif-prefs-note');

    if (prefJob) prefJob.checked = Boolean(prefs.jobAlerts);
    if (prefApp) prefApp.checked = Boolean(prefs.applicationUpdates);
    if (clearBtn) clearBtn.style.display = items.length > 0 ? 'inline-flex' : 'none';
    if (noteEl) {
      noteEl.textContent = isAuthenticated()
        ? 'Alert preferences and activity are synced with your account.'
        : 'Sign in to save alert preferences and receive application updates.';
    }

    if (!listWrap) return;
    if (items.length === 0) {
      listWrap.innerHTML = `
        <div class="notif-empty-state">
          No notifications yet. Live job arrivals and your application updates will appear here.
        </div>
      `;
      return;
    }

    listWrap.innerHTML = items.map(item => {
      const ts = item.createdAtMs || (item.createdAt ? new Date(item.createdAt).getTime() : Date.now());
      const timeDiffSec = Math.max(0, Math.round((Date.now() - ts) / 1000));
      const timeText = timeDiffSec < 60 ? 'Just now' : `${Math.round(timeDiffSec / 60)}m ago`;
      return `
        <div class="notif-item">
          <div class="notif-item-top">
            <strong>${escapeHtml(item.title)}</strong>
            <span class="notif-time">${escapeHtml(timeText)}</span>
          </div>
          <p class="notif-item-body">${escapeHtml(item.body)}</p>
          ${item.link ? `<a href="${escapeHtml(item.link)}" class="notif-item-link">View</a>` : ''}
        </div>
      `;
    }).join('');
  }

  function closeNotificationsPanel() {
    const panel = document.getElementById('notifications-panel');
    const btn = document.getElementById('btn-nav-notifications');
    if (panel && panel.classList.contains('open')) {
      panel.classList.remove('open');
      if (btn) btn.setAttribute('aria-expanded', 'false');
    }
  }

  function initNotificationsUI() {
    const btn = document.getElementById('btn-nav-notifications');
    const panel = document.getElementById('notifications-panel');
    if (!btn || !panel) return;

    renderNotificationsPanel();

    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const open = panel.classList.toggle('open');
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) renderNotificationsPanel();
    });

    panel.querySelector('#btn-clear-notifications')?.addEventListener('click', async () => {
      if (isAuthenticated()) {
        try {
          await apiRequest('/api/notifications', { method: 'DELETE' });
        } catch (_err) {}
      }
      userState.notifications = [];
      renderNotificationsPanel();
    });

    const handlePrefChange = async () => {
      const prefs = {
        jobAlerts: Boolean(panel.querySelector('#pref-job-alerts')?.checked),
        applicationUpdates: Boolean(panel.querySelector('#pref-app-updates')?.checked)
      };
      userState.notificationPrefs = prefs;
      if (isAuthenticated()) {
        try {
          await apiRequest('/api/notifications/preferences', {
            method: 'PATCH',
            body: JSON.stringify(prefs)
          });
          showToast('Alert preferences updated', 'success');
        } catch (err) {
          showToast(err.message, 'info');
        }
      } else {
        showToast('Sign in to persist alert preferences to your account', 'info');
      }
    };
    panel.querySelector('#pref-job-alerts')?.addEventListener('change', handlePrefChange);
    panel.querySelector('#pref-app-updates')?.addEventListener('change', handlePrefChange);

    document.addEventListener('click', (e) => {
      if (panel.classList.contains('open') && !panel.contains(e.target) && !btn.contains(e.target)) {
        panel.classList.remove('open');
        btn.setAttribute('aria-expanded', 'false');
      }
    });
  }

  // ── AUTH SESSION NAV SYNC ──
  async function signOutUser() {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST', skipAuthReset: true });
    } catch (_err) {}
    clearAuthSession();
    window.location.replace(getLoginPageUrl('signedOut=1'));
  }

  function syncAuthNavState() {
    const user = getCurrentUser();
    const signInBtn = document.getElementById('btn-nav-signin');
    const userChip = document.getElementById('nav-user-chip');
    const userName = document.getElementById('nav-user-name');
    const mobileSignIn = document.getElementById('mobile-btn-signin');
    const mobileSignOut = document.getElementById('mobile-btn-signout');
    const mobileUserBanner = document.getElementById('mobile-user-banner');
    const mobileUserName = document.getElementById('mobile-user-name');
    const mobileLocationRow = document.getElementById('mobile-location-row');
    const mobilePostBtn = document.getElementById('mobile-btn-nav-post');
    const mobileNavActions = document.getElementById('mobile-nav-actions');

    if (user) {
      const accountRole = String(user.role || user.accountType || '').trim().toLowerCase();
      const isCandidateOnly = accountRole === 'candidate' || accountRole === 'job_seeker' || accountRole === 'jobseeker';
      const canPostRole = !isCandidateOnly;

      if (signInBtn) signInBtn.style.display = 'none';
      if (userChip) {
        userChip.style.display = 'inline-flex';
        if (userName) userName.textContent = user.name || 'Account';
      }
      if (mobileLocationRow) mobileLocationRow.style.display = 'flex';
      if (mobileUserBanner) mobileUserBanner.style.display = 'flex';
      if (mobileUserName) mobileUserName.textContent = user.name || user.email || 'Account';
      if (mobileSignIn) mobileSignIn.style.display = 'none';
      if (mobileSignOut) mobileSignOut.style.display = 'inline-flex';
      if (mobilePostBtn) mobilePostBtn.style.display = canPostRole ? 'inline-flex' : 'none';
      if (mobileNavActions) mobileNavActions.style.display = canPostRole ? 'flex' : 'none';
    } else {
      if (signInBtn) signInBtn.style.display = 'inline-flex';
      if (userChip) userChip.style.display = 'none';
      if (mobileLocationRow) mobileLocationRow.style.display = 'none';
      if (mobileUserBanner) mobileUserBanner.style.display = 'none';
      if (mobileSignIn) mobileSignIn.style.display = 'inline-flex';
      if (mobileSignOut) mobileSignOut.style.display = 'none';
      if (mobilePostBtn) mobilePostBtn.style.display = 'none';
      if (mobileNavActions) mobileNavActions.style.display = 'flex';
    }
  }

  // ── FETCH JOBS FROM API ──
  async function fetchJobs(params = {}) {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([key, val]) => {
      if (val !== undefined && val !== null && String(val).trim() !== '' && String(val) !== '0') {
        qs.set(key, String(val));
      }
    });
    const queryStr = qs.toString();
    const data = await apiRequest(`/api/jobs${queryStr ? `?${queryStr}` : ''}`);
    return data;
  }

  async function fetchJobById(id) {
    const data = await apiRequest(`/api/jobs/${encodeURIComponent(id)}`);
    return data.job;
  }

  // ── TOASTS ──
  function showToast(message, type = 'info') {
    const container = document.getElementById('live-toast-container');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = `live-toast-item ${type === 'success' ? 'toast-success' : ''}`;
    toast.setAttribute('role', 'status');

    const iconSvg = type === 'success'
      ? '<svg class="ui-icon ui-icon-md" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"></path></svg>'
      : '<svg class="ui-icon ui-icon-md" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>';

    toast.innerHTML = `
      <span class="live-toast-icon">${iconSvg}</span>
      <div class="live-toast-text">${message}</div>
    `;

    container.appendChild(toast);
    requestAnimationFrame(() => toast.classList.add('show'));

    setTimeout(() => {
      toast.classList.remove('show');
      setTimeout(() => toast.remove(), 220);
    }, 4000);
  }

  // ── FOCUS TRAP & OVERLAY HELPERS ──
  function getFocusableElements(container) {
    if (!container) return [];
    return Array.from(
      container.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')
    ).filter(el => el.offsetParent !== null || el === document.activeElement);
  }

  function handleOverlayKeydown(e) {
    if (e.key === 'Escape') {
      const notifPanel = document.getElementById('notifications-panel');
      const notifBtn = document.getElementById('btn-nav-notifications');
      if (notifPanel && notifPanel.classList.contains('open')) {
        notifPanel.classList.remove('open');
        if (notifBtn) {
          notifBtn.setAttribute('aria-expanded', 'false');
          notifBtn.focus();
        }
        return;
      }

      const modalBackdrop = document.getElementById('modal-backdrop');
      const drawer = document.getElementById('job-detail-drawer');
      if (modalBackdrop && modalBackdrop.classList.contains('open')) {
        closeModal();
        return;
      }
      if (drawer && drawer.classList.contains('open')) {
        closeJobDrawer();
        return;
      }
      const mobilePanel = document.getElementById('mobile-nav-panel');
      const mobileToggle = document.getElementById('btn-mobile-nav-toggle');
      if (mobilePanel && mobilePanel.classList.contains('open')) {
        mobilePanel.classList.remove('open');
        if (mobileToggle) {
          mobileToggle.setAttribute('aria-expanded', 'false');
          mobileToggle.focus();
        }
      }
      return;
    }

    if (e.key === 'Tab' && activeFocusTrapContainer) {
      const focusable = getFocusableElements(activeFocusTrapContainer);
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  }

  function activateOverlayFocus(container) {
    if (!lastFocusedBeforeOverlay) {
      lastFocusedBeforeOverlay = document.activeElement;
    }
    activeFocusTrapContainer = container;
    requestAnimationFrame(() => {
      const focusable = getFocusableElements(container);
      if (focusable.length > 0) focusable[0].focus();
    });
  }

  function restoreOverlayFocus() {
    activeFocusTrapContainer = null;
    if (lastFocusedBeforeOverlay && typeof lastFocusedBeforeOverlay.focus === 'function') {
      lastFocusedBeforeOverlay.focus();
    }
    lastFocusedBeforeOverlay = null;
  }

  // ── REPORT JOB MODAL (REAL API) ──
  const sessionReportedJobIds = new Set();

  function openReportJobModal(job, onReported) {
    const container = document.getElementById('modal-container');
    if (!job || !container) return;

    container.innerHTML = `
      <div class="modal-box-card" role="document">
        <div class="modal-header-row">
          <div>
            <h2 class="modal-title" id="report-modal-title">Report Job Listing</h2>
            <p class="modal-subtitle">${escapeHtml(job.title)} at ${escapeHtml(job.company)}</p>
          </div>
          <button type="button" class="btn-modal-close" id="btn-modal-close-report" aria-label="Close report modal">&times;</button>
        </div>

        <form id="report-job-form" novalidate>
          <div class="modal-form-group">
            <label class="modal-form-label" for="report-reason">Reason for reporting *</label>
            <select id="report-reason" class="modal-form-select" required>
              <option value="">Select a reason...</option>
              <option value="Expired or filled position">Expired or already filled position</option>
              <option value="Inaccurate salary information">Inaccurate salary range or compensation</option>
              <option value="Misleading job description">Misleading job title, location, or requirements</option>
              <option value="Suspected spam or scam">Suspected spam, duplicate, or fraudulent listing</option>
              <option value="Other">Other issue</option>
            </select>
            <span class="field-error-text" id="report-reason-err" role="alert"></span>
          </div>

          <div class="modal-form-group">
            <label class="modal-form-label" for="report-details">Additional details (optional)</label>
            <textarea id="report-details" class="modal-form-textarea" placeholder="Share context that helps review this listing..."></textarea>
          </div>

          <button type="submit" class="modal-form-submit" id="btn-report-submit">Submit Report</button>
        </form>
      </div>
    `;

    document.getElementById('btn-modal-close-report').addEventListener('click', closeModal);
    document.getElementById('report-reason').addEventListener('change', (e) => {
      e.target.classList.remove('input-invalid');
      e.target.removeAttribute('aria-invalid');
      document.getElementById('report-reason-err')?.classList.remove('visible');
    });

    document.getElementById('report-job-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const reasonEl = document.getElementById('report-reason');
      const detailsEl = document.getElementById('report-details');
      const errEl = document.getElementById('report-reason-err');
      const submitBtn = document.getElementById('btn-report-submit');
      const reason = reasonEl.value.trim();

      if (!reason) {
        reasonEl.classList.add('input-invalid');
        reasonEl.setAttribute('aria-invalid', 'true');
        if (errEl) {
          errEl.textContent = 'Please choose a reason for reporting this job.';
          errEl.classList.add('visible');
        }
        reasonEl.focus();
        return;
      }

      submitBtn.disabled = true;
      submitBtn.textContent = 'Submitting...';
      try {
        await apiRequest(`/api/jobs/${encodeURIComponent(job.id)}/report`, {
          method: 'POST',
          body: JSON.stringify({ reason, details: detailsEl.value.trim() })
        });
        sessionReportedJobIds.add(job.id);
        closeModal();
        showToast(`Listing reported (${escapeHtml(reason)})`, 'success');
        if (typeof onReported === 'function') onReported(job.id);
      } catch (err) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Submit Report';
        if (errEl) {
          errEl.textContent = err.message;
          errEl.classList.add('visible');
        }
      }
    });

    openModal('report-modal-title');
  }

  // ── SHARED CONFIRMATION MODAL ──
  function openConfirmModal({ title, message, confirmLabel = 'Confirm', cancelLabel = 'Cancel', destructive = true, onConfirm }) {
    const container = document.getElementById('modal-container');
    if (!container) return;

    container.innerHTML = `
      <div class="modal-box-card modal-box-card--compact" role="document">
        <div class="modal-header-row">
          <div>
            <h2 class="modal-title" id="confirm-modal-title">${escapeHtml(title)}</h2>
            <p class="modal-subtitle">${escapeHtml(message)}</p>
          </div>
          <button type="button" class="btn-modal-close" id="btn-modal-close-confirm" aria-label="Close confirmation dialog">&times;</button>
        </div>

        <div class="modal-info-footer">
          <button type="button" class="btn-secondary-action" id="btn-confirm-cancel">${escapeHtml(cancelLabel)}</button>
          <button type="button" class="${destructive ? 'btn-danger-solid' : 'btn-primary-action'}" id="btn-confirm-proceed">${escapeHtml(confirmLabel)}</button>
        </div>
      </div>
    `;

    const proceedBtn = document.getElementById('btn-confirm-proceed');
    document.getElementById('btn-modal-close-confirm').addEventListener('click', closeModal);
    document.getElementById('btn-confirm-cancel').addEventListener('click', closeModal);
    proceedBtn.addEventListener('click', async () => {
      proceedBtn.disabled = true;
      proceedBtn.textContent = 'Processing...';
      try {
        if (typeof onConfirm === 'function') {
          await onConfirm();
        }
        closeModal();
      } catch (err) {
        proceedBtn.disabled = false;
        proceedBtn.textContent = confirmLabel;
        showToast(err.message || 'Action could not be completed', 'info');
      }
    });

    openModal('confirm-modal-title');
  }

  // ── SHARED JOB DETAIL DRAWER ──
  function openJobDrawer(job, callbacks = {}) {
    const backdrop = document.getElementById('drawer-backdrop');
    const drawer = document.getElementById('job-detail-drawer');
    const body = document.getElementById('drawer-scroll-body');
    const applyBtn = document.getElementById('btn-drawer-apply');
    const saveBtn = document.getElementById('btn-drawer-save');
    if (!job || !backdrop || !drawer || !body) return;
    closeNotificationsPanel();

    addRecentlyViewed(job.id);
    if (typeof callbacks.onViewed === 'function') callbacks.onViewed(job.id);

    const isSaved = getSavedJobIds().has(job.id);
    const isApplied = getAppliedJobIds().has(job.id);
    const expired = isJobExpired(job);
    const verifiedCompany = isCompanyVerified(job);
    const reported = sessionReportedJobIds.has(job.id);
    const freshness = getJobFreshness(job);
    const salaryText = formatSalaryBand(job.salaryMin, job.salaryMax);

    const responsibilitiesHtml = (job.responsibilities || []).map(r => `<li>${escapeHtml(r)}</li>`).join('');
    const qualificationsList = Array.isArray(job.qualifications) && job.qualifications.length > 0
      ? job.qualifications
      : [
          job.experience ? `Experience level: ${job.experience}` : 'Proven track record shipping production work in a collaborative team.',
          ...(job.skills && job.skills.length > 0 ? [`Hands-on proficiency with ${job.skills.slice(0, 4).join(', ')}`] : [])
        ];
    const qualificationsHtml = qualificationsList.map(q => `<li>${escapeHtml(q)}</li>`).join('');
    const perksList = job.perks || job.benefits || [];
    const perksHtml = perksList.map(p => `<li>${escapeHtml(p)}</li>`).join('');
    const skillsHtml = (job.skills || []).map(s => `<span class="skill-tag">${escapeHtml(s)}</span>`).join('');

    const allJobs = Array.isArray(callbacks.allJobs) ? callbacks.allJobs : [];
    const similarList = getSimilarJobs(job, allJobs, 3);

    body.innerHTML = `
      <div class="drawer-role-header">
        <div class="drawer-badges-row">
          ${expired ? '<span class="badge-inline-status expired">Position Closed / Expired</span>' : ''}
          ${verifiedCompany ? '<span class="badge-inline-status verified">Verified Company</span>' : ''}
          ${!expired && freshness.isFresh ? `<span class="badge-inline-status new-role">${escapeHtml(freshness.badge)}</span>` : ''}
          ${isApplied ? '<span class="badge-inline-status applied">Applied</span>' : ''}
        </div>
        <h2 class="drawer-title" id="drawer-job-title">${escapeHtml(job.title)}</h2>
        <div class="drawer-company-lead">
          <a href="${getCompanyProfileUrl(job.company)}" class="drawer-company-link">${escapeHtml(job.company)}</a>
          <span aria-hidden="true">&bull;</span>
          <span>${escapeHtml(job.location)}</span>
          <span aria-hidden="true">&bull;</span>
          <span>${escapeHtml(freshness.label)}</span>
        </div>
        <div class="drawer-report-row">
          <button type="button" class="btn-report-inline" id="btn-drawer-report" ${reported ? 'disabled' : ''}>
            <svg class="ui-icon ui-icon-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"></path>
              <line x1="4" y1="22" x2="4" y2="15"></line>
            </svg>
            <span>${reported ? 'Reported' : 'Report listing'}</span>
          </button>
        </div>
      </div>

      ${expired ? `
        <div class="form-alert-error" role="status">
          <span>This job posting has expired or been marked closed. Applications are disabled.</span>
        </div>
      ` : ''}

      <div class="drawer-meta-grid">
        <div class="drawer-meta-box">
          <span class="drawer-meta-label">Salary Range</span>
          <span class="drawer-meta-value">${escapeHtml(salaryText)}</span>
        </div>
        <div class="drawer-meta-box">
          <span class="drawer-meta-label">Work Model</span>
          <span class="drawer-meta-value">${escapeHtml(job.workModel || 'Flexible')}</span>
        </div>
        <div class="drawer-meta-box">
          <span class="drawer-meta-label">Employment Type</span>
          <span class="drawer-meta-value">${escapeHtml(job.jobType || 'Full-Time')}</span>
        </div>
        <div class="drawer-meta-box">
          <span class="drawer-meta-label">Experience</span>
          <span class="drawer-meta-value">${escapeHtml(job.experience || 'Not specified')}</span>
        </div>
        <div class="drawer-meta-box">
          <span class="drawer-meta-label">Category</span>
          <span class="drawer-meta-value">${escapeHtml(job.department || 'General')}</span>
        </div>
        ${(job.equity || job.bonus) ? `
          <div class="drawer-meta-box">
            <span class="drawer-meta-label">Equity / Bonus</span>
            <span class="drawer-meta-value">${escapeHtml([job.equity, job.bonus].filter(Boolean).join(' • '))}</span>
          </div>
        ` : ''}
      </div>

      <h3 class="drawer-section-title">About the Role</h3>
      <p class="drawer-body-text">${escapeHtml(job.description || 'No description provided.')}</p>

      ${responsibilitiesHtml ? `
        <h3 class="drawer-section-title">Responsibilities</h3>
        <ul class="drawer-bullets-list">${responsibilitiesHtml}</ul>
      ` : ''}

      ${qualificationsHtml ? `
        <h3 class="drawer-section-title">Qualifications</h3>
        <ul class="drawer-bullets-list">${qualificationsHtml}</ul>
      ` : ''}

      ${skillsHtml ? `
        <h3 class="drawer-section-title">Required Skills</h3>
        <div class="card-skills-row">${skillsHtml}</div>
      ` : ''}

      ${perksHtml ? `
        <h3 class="drawer-section-title">Benefits &amp; Perks</h3>
        <ul class="drawer-bullets-list">${perksHtml}</ul>
      ` : ''}

      ${job.hiringManager && job.hiringManager.name ? `
        <div class="drawer-manager-card">
          <div>
            <div class="drawer-manager-name">${escapeHtml(job.hiringManager.name)}</div>
            <div class="drawer-manager-title">${escapeHtml(job.hiringManager.title)}</div>
            <p class="drawer-manager-quote">"${escapeHtml(job.hiringManager.quote || 'Direct application review without automated resume filtering.')}"</p>
          </div>
        </div>
      ` : ''}

      ${similarList.length > 0 ? `
        <h3 class="drawer-section-title">Similar Roles</h3>
        <div class="similar-jobs-list">
          ${similarList.map(({ job: sim, sharedSkills }) => `
            <button type="button" class="similar-job-item" data-sim-id="${escapeHtml(sim.id)}">
              <div class="similar-job-top">
                <strong>${escapeHtml(sim.title)}</strong>
                <span>${escapeHtml(formatSalaryBand(sim.salaryMin, sim.salaryMax))}</span>
              </div>
              <div class="similar-job-meta">
                ${escapeHtml(sim.company)} &bull; ${escapeHtml(sim.location)}
                ${sharedSkills.length > 0 ? ` &bull; Shared: ${escapeHtml(sharedSkills.slice(0, 3).join(', '))}` : ''}
              </div>
            </button>
          `).join('')}
        </div>
      ` : ''}
    `;

    body.scrollTop = 0;

    body.querySelectorAll('[data-sim-id]').forEach(btn => {
      btn.addEventListener('click', () => {
        const nextJob = allJobs.find(j => j.id === btn.dataset.simId);
        if (nextJob) openJobDrawer(nextJob, callbacks);
      });
    });

    body.querySelector('#btn-drawer-report')?.addEventListener('click', () => {
      closeJobDrawer(true);
      openReportJobModal(job, () => openJobDrawer(job, callbacks));
    });

    function renderDrawerSaveBtn(savedNow) {
      if (!saveBtn) return;
      saveBtn.setAttribute('aria-pressed', savedNow ? 'true' : 'false');
      saveBtn.innerHTML = savedNow
        ? '<svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"></path></svg><span>Saved</span>'
        : '<svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"></path></svg><span>Save Role</span>';
    }

    renderDrawerSaveBtn(isSaved);
    if (saveBtn) {
      saveBtn.onclick = async () => {
        try {
          const nowSaved = await toggleSavedJob(job.id);
          if (nowSaved === null) return;
          renderDrawerSaveBtn(nowSaved);
          showToast(nowSaved ? 'Saved to your saved jobs' : 'Removed from saved jobs', nowSaved ? 'success' : 'info');
          if (typeof callbacks.onSaveToggle === 'function') callbacks.onSaveToggle(job.id, nowSaved);
        } catch (err) {
          showToast(err.message, 'info');
        }
      };
    }

    if (applyBtn) {
      applyBtn.disabled = isApplied || expired;
      if (expired) {
        applyBtn.innerHTML = '<span>Position Closed</span>';
      } else if (isApplied) {
        applyBtn.innerHTML = '<svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg><span>Application Submitted</span>';
      } else {
        applyBtn.innerHTML = '<span>Apply for this Role</span><svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>';
      }
      applyBtn.onclick = () => {
        if (expired || isApplied) return;
        closeJobDrawer(true);
        openApplyModal(job, callbacks.onApplied);
      };
    }

    backdrop.classList.add('active');
    drawer.classList.add('open');
    document.body.style.overflow = 'hidden';
    activateOverlayFocus(drawer);
  }

  function closeJobDrawer(skipFocusRestore = false) {
    const backdrop = document.getElementById('drawer-backdrop');
    const drawer = document.getElementById('job-detail-drawer');
    if (backdrop) backdrop.classList.remove('active');
    if (drawer) drawer.classList.remove('open');
    document.body.style.overflow = '';
    if (!skipFocusRestore) restoreOverlayFocus();
  }

  // ── SHARED MODAL OPEN/CLOSE ──
  function openModal(labelledById = '') {
    const backdrop = document.getElementById('modal-backdrop');
    if (!backdrop) return;
    closeNotificationsPanel();
    if (labelledById) {
      backdrop.setAttribute('aria-labelledby', labelledById);
    } else {
      backdrop.removeAttribute('aria-labelledby');
    }
    backdrop.classList.add('open');
    document.body.style.overflow = 'hidden';
    activateOverlayFocus(backdrop);
  }

  function closeModal() {
    const backdrop = document.getElementById('modal-backdrop');
    if (backdrop) {
      backdrop.classList.remove('open');
      backdrop.removeAttribute('aria-labelledby');
    }
    document.body.style.overflow = '';
    restoreOverlayFocus();
  }

  // ── SHARED APPLICATION MODAL (REAL API) ──
  function openApplyModal(job, onApplied) {
    const container = document.getElementById('modal-container');
    if (!job || !container || isJobExpired(job)) return;

    const profile = userState.profile || {};
    const user = getCurrentUser();
    const prefillName = (user && user.name) || profile.fullName || '';
    const prefillEmail = (user && user.email) || profile.email || '';
    const prefillPortfolio = profile.portfolioUrl || '';

    container.innerHTML = `
      <div class="modal-box-card" role="document">
        <div class="modal-header-row">
          <div>
            <h2 class="modal-title" id="apply-modal-title">Apply for ${escapeHtml(job.title)}</h2>
            <p class="modal-subtitle">${escapeHtml(job.company)} &bull; ${escapeHtml(job.location)}</p>
          </div>
          <button type="button" class="btn-modal-close" id="btn-modal-close-apply" aria-label="Close application modal">&times;</button>
        </div>

        <div id="apply-server-error" class="form-alert-error" style="display:none;" role="alert"></div>

        <form id="apply-submit-form" novalidate>
          <div class="modal-form-group">
            <label class="modal-form-label" for="apply-fullname">Full Name <span aria-hidden="true">*</span></label>
            <input type="text" id="apply-fullname" class="modal-form-input" value="${escapeHtml(prefillName)}" placeholder="Your full name" autocomplete="name" aria-describedby="apply-fullname-err" required />
            <span class="field-error-text" id="apply-fullname-err" role="alert"></span>
          </div>

          <div class="modal-form-group">
            <label class="modal-form-label" for="apply-email">Email Address <span aria-hidden="true">*</span></label>
            <input type="email" id="apply-email" class="modal-form-input" value="${escapeHtml(prefillEmail)}" placeholder="you@example.com" autocomplete="email" inputmode="email" autocapitalize="none" aria-describedby="apply-email-err" required />
            <span class="field-error-text" id="apply-email-err" role="alert"></span>
          </div>

          <div class="modal-form-group">
            <label class="modal-form-label" for="apply-portfolio">Portfolio or LinkedIn URL (optional)</label>
            <input type="url" id="apply-portfolio" class="modal-form-input" value="${escapeHtml(prefillPortfolio)}" placeholder="https://linkedin.com/in/your-profile" inputmode="url" aria-describedby="apply-portfolio-err" />
            <span class="field-error-text" id="apply-portfolio-err" role="alert"></span>
          </div>

          <div class="modal-form-group">
            <label class="modal-form-label" for="apply-resume">Resume / CV File (optional)</label>
            <input type="file" id="apply-resume" class="modal-form-input" accept=".pdf,.doc,.docx" />
            <p class="modal-form-hint">Attaches the filename to your application submission.</p>
          </div>

          <div class="modal-form-group">
            <label class="modal-form-label" for="apply-note">Note to Hiring Team (optional)</label>
            <textarea id="apply-note" class="modal-form-textarea" placeholder="Briefly share relevant experience or links for this role..."></textarea>
          </div>

          <button type="submit" class="modal-form-submit" id="btn-apply-submit">
            <span>Submit Application</span>
          </button>
        </form>
      </div>
    `;

    document.getElementById('btn-modal-close-apply').addEventListener('click', closeModal);

    const form = document.getElementById('apply-submit-form');
    const nameInput = document.getElementById('apply-fullname');
    const emailInput = document.getElementById('apply-email');
    const portfolioInput = document.getElementById('apply-portfolio');
    const resumeInput = document.getElementById('apply-resume');
    const noteInput = document.getElementById('apply-note');
    const submitBtn = document.getElementById('btn-apply-submit');
    const serverErrEl = document.getElementById('apply-server-error');

    function setFieldError(input, errId, msg) {
      const errEl = document.getElementById(errId);
      if (msg) {
        input.classList.add('input-invalid');
        input.setAttribute('aria-invalid', 'true');
        if (errEl) {
          errEl.textContent = msg;
          errEl.classList.add('visible');
        }
      } else {
        input.classList.remove('input-invalid');
        input.removeAttribute('aria-invalid');
        if (errEl) {
          errEl.textContent = '';
          errEl.classList.remove('visible');
        }
      }
    }

    [
      [nameInput, 'apply-fullname-err'],
      [emailInput, 'apply-email-err'],
      [portfolioInput, 'apply-portfolio-err']
    ].forEach(([el, errId]) => {
      el.addEventListener('input', () => setFieldError(el, errId, ''));
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (serverErrEl) serverErrEl.style.display = 'none';

      const applicantName = nameInput.value.trim();
      const applicantEmail = emailInput.value.trim();
      const portfolioUrl = portfolioInput.value.trim();
      const note = noteInput.value.trim();
      const resumeName = resumeInput.files && resumeInput.files[0] ? resumeInput.files[0].name : '';

      let firstInvalid = null;

      if (applicantName.length < 2) {
        setFieldError(nameInput, 'apply-fullname-err', 'Please enter your full name (at least 2 characters).');
        firstInvalid = firstInvalid || nameInput;
      }

      if (!applicantEmail) {
        setFieldError(emailInput, 'apply-email-err', 'Please enter your email address.');
        firstInvalid = firstInvalid || emailInput;
      } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(applicantEmail)) {
        setFieldError(emailInput, 'apply-email-err', 'Please enter a valid email address.');
        firstInvalid = firstInvalid || emailInput;
      }

      if (portfolioUrl && !/^https?:\/\/.+\..+/i.test(portfolioUrl)) {
        setFieldError(portfolioInput, 'apply-portfolio-err', 'Enter a valid URL starting with http:// or https://.');
        firstInvalid = firstInvalid || portfolioInput;
      }

      if (firstInvalid) {
        firstInvalid.focus();
        return;
      }

      submitBtn.disabled = true;
      submitBtn.innerHTML = '<span>Submitting application...</span>';

      try {
        await apiRequest('/api/applications', {
          method: 'POST',
          body: JSON.stringify({
            jobId: job.id,
            applicantName,
            applicantEmail,
            portfolioUrl,
            resumeName,
            note
          })
        });

        userState.appliedJobIds.add(job.id);
        if (isAuthenticated()) {
          await hydrateAuthenticatedState();
        }

        container.innerHTML = `
          <div class="modal-box-card modal-success-state" role="document">
            <div class="success-check-orb">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <polyline points="20 6 9 17 4 12"></polyline>
              </svg>
            </div>
            <h2 class="modal-title" id="apply-modal-title">Application Submitted</h2>
            <p class="modal-subtitle">
              Your application for <strong>${escapeHtml(job.title)}</strong> at <strong>${escapeHtml(job.company)}</strong> has been saved.
            </p>
            <div class="modal-success-actions">
              <a href="applications.html" class="btn-card-details">View My Applications</a>
              <button type="button" class="btn-primary-search" id="btn-success-done">Done</button>
            </div>
          </div>
        `;

        const doneBtn = document.getElementById('btn-success-done');
        doneBtn.addEventListener('click', closeModal);
        doneBtn.focus();

        if (typeof onApplied === 'function') onApplied(job.id);
        showToast(`Application submitted for ${escapeHtml(job.company)}`, 'success');
      } catch (err) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = '<span>Submit Application</span>';
        if (serverErrEl) {
          serverErrEl.textContent = err.message;
          serverErrEl.style.display = 'flex';
        }
      }
    });

    openModal('apply-modal-title');
  }

  // ── SHARED POST A JOB MODAL (REAL API) ──
  function openPostJobModal(onPosted) {
    const container = document.getElementById('modal-container');
    if (!container) return;

    container.innerHTML = `
      <div class="modal-box-card" role="document">
        <div class="modal-header-row">
          <div>
            <h2 class="modal-title" id="post-modal-title">Post an Open Role</h2>
            <p class="modal-subtitle">Publish a role with transparent compensation to the live board.</p>
          </div>
          <button type="button" class="btn-modal-close" id="btn-modal-close-post" aria-label="Close post job modal">&times;</button>
        </div>

        <div id="post-server-error" class="form-alert-error" style="display:none;" role="alert"></div>

        <form id="post-job-form" novalidate>
          <div class="modal-form-group">
            <label class="modal-form-label" for="post-job-title">Job Title *</label>
            <input type="text" id="post-job-title" class="modal-form-input" placeholder="e.g. Senior Frontend Engineer" aria-describedby="post-title-err" required />
            <span class="field-error-text" id="post-title-err" role="alert"></span>
          </div>

          <div class="modal-form-grid-2col">
            <div class="modal-form-group">
              <label class="modal-form-label" for="post-company">Company *</label>
              <input type="text" id="post-company" class="modal-form-input" placeholder="e.g. Kestrel Studio" aria-describedby="post-company-err" required />
              <span class="field-error-text" id="post-company-err" role="alert"></span>
            </div>
            <div class="modal-form-group">
              <label class="modal-form-label" for="post-location">Location *</label>
              <input type="text" id="post-location" class="modal-form-input" placeholder="e.g. Remote or New York, NY" aria-describedby="post-location-err" required />
              <span class="field-error-text" id="post-location-err" role="alert"></span>
            </div>
          </div>

          <div class="modal-form-grid-2col">
            <div class="modal-form-group">
              <label class="modal-form-label" for="post-dept">Category</label>
              <select id="post-dept" class="modal-form-select">
                <option value="Engineering">Engineering</option>
                <option value="Design & Creative">Design &amp; Creative</option>
                <option value="Product">Product</option>
                <option value="AI & Data">AI &amp; Data</option>
                <option value="Operations">Operations</option>
                <option value="Growth">Growth</option>
              </select>
            </div>
            <div class="modal-form-group">
              <label class="modal-form-label" for="post-workmodel">Work Model</label>
              <select id="post-workmodel" class="modal-form-select">
                <option value="Remote">Remote</option>
                <option value="Hybrid">Hybrid</option>
                <option value="On-site">On-site</option>
              </select>
            </div>
          </div>

          <div class="modal-form-grid-2col">
            <div class="modal-form-group">
              <label class="modal-form-label" for="post-sal-min">Min Base Pay (USD) *</label>
              <input type="number" id="post-sal-min" class="modal-form-input" placeholder="e.g. 160000" min="0" inputmode="numeric" aria-describedby="post-sal-min-err" required />
              <span class="field-error-text" id="post-sal-min-err" role="alert"></span>
            </div>
            <div class="modal-form-group">
              <label class="modal-form-label" for="post-sal-max">Max Base Pay (USD) *</label>
              <input type="number" id="post-sal-max" class="modal-form-input" placeholder="e.g. 210000" min="0" inputmode="numeric" aria-describedby="post-salary-err" required />
              <span class="field-error-text" id="post-salary-err" role="alert"></span>
            </div>
          </div>

          <div class="modal-form-group">
            <label class="modal-form-label" for="post-skills">Skills (comma separated)</label>
            <input type="text" id="post-skills" class="modal-form-input" placeholder="e.g. React, TypeScript, Node.js" />
          </div>

          <div class="modal-form-group">
            <label class="modal-form-label" for="post-desc">Role Description *</label>
            <textarea id="post-desc" class="modal-form-textarea" placeholder="Describe core responsibilities and team context (10+ characters)..." aria-describedby="post-desc-err" required></textarea>
            <span class="field-error-text" id="post-desc-err" role="alert"></span>
          </div>

          <button type="submit" class="modal-form-submit" id="btn-post-submit">
            <span>Publish Role</span>
          </button>
        </form>
      </div>
    `;

    document.getElementById('btn-modal-close-post').addEventListener('click', closeModal);

    const fields = [
      ['post-job-title', 'post-title-err'],
      ['post-company', 'post-company-err'],
      ['post-location', 'post-location-err'],
      ['post-sal-min', 'post-sal-min-err'],
      ['post-sal-max', 'post-salary-err'],
      ['post-desc', 'post-desc-err']
    ];

    function setPostFieldError(inputId, errId, msg) {
      const inputEl = document.getElementById(inputId);
      const errEl = document.getElementById(errId);
      if (inputEl) {
        inputEl.classList.toggle('input-invalid', Boolean(msg));
        if (msg) inputEl.setAttribute('aria-invalid', 'true');
        else inputEl.removeAttribute('aria-invalid');
      }
      if (errEl) {
        errEl.textContent = msg;
        errEl.classList.toggle('visible', Boolean(msg));
      }
    }

    fields.forEach(([inputId, errId]) => {
      document.getElementById(inputId)?.addEventListener('input', () => setPostFieldError(inputId, errId, ''));
    });

    document.getElementById('post-job-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const titleEl = document.getElementById('post-job-title');
      const companyEl = document.getElementById('post-company');
      const locationEl = document.getElementById('post-location');
      const salMinEl = document.getElementById('post-sal-min');
      const salMaxEl = document.getElementById('post-sal-max');
      const descEl = document.getElementById('post-desc');

      const title = titleEl.value.trim();
      const company = companyEl.value.trim();
      const location = locationEl.value.trim();
      const rawSalMin = salMinEl.value.trim();
      const rawSalMax = salMaxEl.value.trim();
      const salaryMin = rawSalMin === '' ? NaN : Number(rawSalMin);
      const salaryMax = rawSalMax === '' ? NaN : Number(rawSalMax);
      const description = descEl.value.trim();
      const submitBtn = document.getElementById('btn-post-submit');
      const serverErrEl = document.getElementById('post-server-error');
      if (serverErrEl) serverErrEl.style.display = 'none';

      let firstInvalid = null;

      if (!title) {
        setPostFieldError('post-job-title', 'post-title-err', 'Job title is required.');
        firstInvalid = firstInvalid || titleEl;
      }
      if (!company) {
        setPostFieldError('post-company', 'post-company-err', 'Company name is required.');
        firstInvalid = firstInvalid || companyEl;
      }
      if (!location) {
        setPostFieldError('post-location', 'post-location-err', 'Location is required.');
        firstInvalid = firstInvalid || locationEl;
      }
      if (Number.isNaN(salaryMin) || salaryMin < 0) {
        setPostFieldError('post-sal-min', 'post-sal-min-err', 'Enter a minimum salary (0 or higher).');
        firstInvalid = firstInvalid || salMinEl;
      }
      if (Number.isNaN(salaryMax) || (!Number.isNaN(salaryMin) && salaryMax < salaryMin)) {
        setPostFieldError('post-sal-max', 'post-salary-err', 'Max salary must be greater than or equal to min salary.');
        firstInvalid = firstInvalid || salMaxEl;
      }
      if (description.length < 10) {
        setPostFieldError('post-desc', 'post-desc-err', 'Please enter a brief role description (at least 10 characters).');
        firstInvalid = firstInvalid || descEl;
      }

      if (firstInvalid) {
        firstInvalid.focus();
        return;
      }

      submitBtn.disabled = true;
      submitBtn.textContent = 'Publishing...';

      try {
        const res = await apiRequest('/api/jobs', {
          method: 'POST',
          body: JSON.stringify({
            title,
            company,
            location,
            department: document.getElementById('post-dept').value,
            workModel: document.getElementById('post-workmodel').value,
            jobType: 'Full-Time',
            experience: 'Senior (4+ yrs)',
            salaryMin,
            salaryMax,
            skills: document.getElementById('post-skills').value.split(',').map(s => s.trim()).filter(Boolean),
            description
          })
        });

        closeModal();
        if (typeof onPosted === 'function' && res.job) onPosted(res.job);
        showToast(`Published: <strong>${escapeHtml(title)}</strong> at ${escapeHtml(company)}`, 'success');
      } catch (err) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Publish Role';
        if (serverErrEl) {
          serverErrEl.textContent = err.message;
          serverErrEl.style.display = 'flex';
        }
      }
    });

    openModal('post-modal-title');
  }

  // ── FOOTER INFO MODALS ──
  function openInfoModal({ badge, title, subtitle, contentHtml }) {
    const container = document.getElementById('modal-container');
    if (!container) return;

    container.innerHTML = `
      <div class="modal-box-card" role="document">
        <div class="modal-header-row">
          <div>
            ${badge ? `<span class="badge-inline-status verified" style="margin-bottom:6px;">${escapeHtml(badge)}</span>` : ''}
            <h2 class="modal-title" id="info-modal-title">${escapeHtml(title)}</h2>
            ${subtitle ? `<p class="modal-subtitle">${escapeHtml(subtitle)}</p>` : ''}
          </div>
          <button type="button" class="btn-modal-close" id="btn-modal-close-info" aria-label="Close dialog">&times;</button>
        </div>
        <div class="modal-info-body">
          ${contentHtml}
        </div>
        <div class="modal-info-footer">
          <button type="button" class="btn-primary-search" id="btn-modal-close-info-action">Close</button>
        </div>
      </div>
    `;

    document.getElementById('btn-modal-close-info').addEventListener('click', closeModal);
    document.getElementById('btn-modal-close-info-action').addEventListener('click', closeModal);
    openModal('info-modal-title');
  }

  function bindFooterInfoModals() {
    document.getElementById('footer-btn-charter')?.addEventListener('click', () => {
      openInfoModal({
        badge: 'Hiring Standards',
        title: 'Employura Hiring Charter',
        subtitle: 'Clear expectations for employers and candidates.',
        contentHtml: `
          <p><strong>1. Upfront Compensation:</strong> Listings include base salary ranges before you apply.</p>
          <p><strong>2. Timely Human Review:</strong> Hiring teams aim to respond to direct applications within 48 business hours.</p>
          <p><strong>3. Active Headcount Only:</strong> Filled or paused positions are marked closed so candidates do not waste time on stale listings.</p>
        `
      });
    });

    document.getElementById('footer-btn-confidentiality')?.addEventListener('click', () => {
      openInfoModal({
        badge: 'Privacy',
        title: 'Candidate Confidentiality',
        subtitle: 'Control how your profile and activity are shared.',
        contentHtml: `
          <p><strong>Direct Hiring Teams Only:</strong> Candidate details are stored in your account and submitted only to roles you apply for.</p>
        `
      });
    });

    document.getElementById('footer-btn-escrow')?.addEventListener('click', () => {
      openInfoModal({
        badge: 'Compensation',
        title: 'Salary Transparency Standards',
        subtitle: 'How compensation bands are structured across the board.',
        contentHtml: `
          <p>Base salary bands represent compensation ranges in USD and automatically convert to your selected display currency using configured reference rates.</p>
        `
      });
    });

    document.getElementById('footer-btn-help')?.addEventListener('click', () => {
      openInfoModal({
        badge: 'Support',
        title: 'Help & Contact',
        subtitle: 'Get assistance with listings or your candidate profile.',
        contentHtml: `
          <p>Email support: <strong>support@employura.com</strong></p>
        `
      });
    });

    document.getElementById('footer-btn-terms')?.addEventListener('click', () => {
      openInfoModal({
        badge: 'Legal',
        title: 'Terms of Platform',
        subtitle: 'Guidelines for using Employura.',
        contentHtml: `
          <p>Employers agree to post active, accurately compensated roles. Candidates agree to provide truthful profile and application information.</p>
        `
      });
    });

    document.getElementById('footer-btn-privacy')?.addEventListener('click', () => {
      openInfoModal({
        badge: 'Legal',
        title: 'Privacy Policy',
        subtitle: 'How account and application data are handled.',
        contentHtml: `
          <p>Your account credentials are encrypted and applications, saved roles, and profile records are stored in MongoDB.</p>
        `
      });
    });

    document.getElementById('btn-back-to-top')?.addEventListener('click', () => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  // ── SHARED HEADER INITIALIZATION ──
  async function initSharedHeader(options = {}) {
    if (!isAuthenticated()) {
      redirectToLogin();
      return;
    }

    const location = getUserLocation();
    syncCurrencySelects(location);
    updateSavedBadges();
    syncAuthNavState();
    initNotificationsUI();

    const header = document.getElementById('platform-navbar');
    if (header) {
      const onScroll = () => header.classList.toggle('scrolled', window.scrollY > 8);
      window.addEventListener('scroll', onScroll, { passive: true });
      onScroll();
    }

    const handleCurrencyChange = (e) => {
      const code = setUserLocation(e.target.value);
      const curr = CURRENCY_CONFIG[code];
      if (typeof options.onCurrencyChange === 'function') {
        options.onCurrencyChange(code, curr);
      }
      showToast(`Currency set to ${curr.name} (${curr.code})`, 'info');
    };

    document.getElementById('nav-location-select')?.addEventListener('change', handleCurrencyChange);
    document.getElementById('mobile-location-select')?.addEventListener('change', handleCurrencyChange);

    const handleSignOut = async () => {
      await signOutUser();
    };
    document.getElementById('btn-nav-signout')?.addEventListener('click', handleSignOut);
    document.getElementById('mobile-btn-signout')?.addEventListener('click', handleSignOut);
    document.getElementById('footer-btn-signout')?.addEventListener('click', handleSignOut);

    const mobileToggle = document.getElementById('btn-mobile-nav-toggle');
    const mobilePanel = document.getElementById('mobile-nav-panel');
    if (mobileToggle && mobilePanel) {
      mobileToggle.addEventListener('click', (e) => {
        e.stopPropagation();
        const isOpen = mobilePanel.classList.toggle('open');
        mobileToggle.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
        if (isOpen) {
          const first = mobilePanel.querySelector('a, button, select');
          if (first) first.focus();
        }
      });

      mobilePanel.querySelectorAll('.mobile-nav-link').forEach((link) => {
        link.addEventListener('click', () => {
          mobilePanel.classList.remove('open');
          mobileToggle.setAttribute('aria-expanded', 'false');
        });
      });

      document.addEventListener('click', (e) => {
        if (mobilePanel.classList.contains('open') && !mobilePanel.contains(e.target) && !mobileToggle.contains(e.target)) {
          mobilePanel.classList.remove('open');
          mobileToggle.setAttribute('aria-expanded', 'false');
        }
      });

      window.addEventListener('resize', () => {
        if (window.innerWidth >= 768 && mobilePanel.classList.contains('open')) {
          mobilePanel.classList.remove('open');
          mobileToggle.setAttribute('aria-expanded', 'false');
        }
      });
    }

    const triggerPost = () => {
      if (mobilePanel && mobilePanel.classList.contains('open')) {
        mobilePanel.classList.remove('open');
        if (mobileToggle) mobileToggle.setAttribute('aria-expanded', 'false');
      }
      openPostJobModal(options.onJobPosted);
    };
    document.getElementById('btn-nav-post')?.addEventListener('click', triggerPost);
    document.getElementById('mobile-btn-nav-post')?.addEventListener('click', triggerPost);
    document.getElementById('footer-btn-post-job')?.addEventListener('click', triggerPost);

    document.getElementById('btn-close-drawer')?.addEventListener('click', () => closeJobDrawer(false));
    document.getElementById('drawer-backdrop')?.addEventListener('click', () => closeJobDrawer(false));
    document.getElementById('modal-backdrop')?.addEventListener('click', (e) => {
      if (e.target.id === 'modal-backdrop') closeModal();
    });

    window.addEventListener('keydown', handleOverlayKeydown);
    bindFooterInfoModals();

    if (isAuthenticated()) {
      await hydrateAuthenticatedState();
    }
  }

  window.EMPLOYURA_SHARED = {
    CURRENCY_CONFIG,
    STORAGE_KEYS,
    getApiUrl,
    apiRequest,
    escapeHtml,
    getCompanyAvatarStyle,
    getAuthToken,
    setAuthSession,
    clearAuthSession,
    isAuthenticated,
    getCurrentUser,
    signOutUser,
    syncAuthNavState,
    hydrateAuthenticatedState,
    getUserLocation,
    setUserLocation,
    getActiveCurrency,
    formatSingleSalary,
    formatSalaryBand,
    isJobExpired,
    isCompanyVerified,
    getJobAgeHours,
    getJobFreshness,
    getCompanyProfileUrl,
    getSavedJobIds,
    getAppliedJobIds,
    toggleSavedJob,
    updateSavedBadges,
    getRecentSearches,
    addRecentSearch,
    clearRecentSearches,
    getRecentlyViewedIds,
    addRecentlyViewed,
    clearRecentlyViewed,
    getRecommendedJobs,
    getSimilarJobs,
    getNotificationPrefs,
    addSessionNotification,
    renderNotificationsPanel,
    fetchJobs,
    fetchJobById,
    showToast,
    openReportJobModal,
    openConfirmModal,
    openJobDrawer,
    closeJobDrawer,
    openApplyModal,
    openPostJobModal,
    openInfoModal,
    openModal,
    closeModal,
    initSharedHeader
  };
})(window);
