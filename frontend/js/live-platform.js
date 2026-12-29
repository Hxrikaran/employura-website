/**
 * Employura Job Discovery Engine (index.html)
 * Connects to Express + MongoDB /api/jobs, /api/jobs/stream (SSE),
 * /api/jobs/recommended, and /api/jobs/simulate.
 */
(function () {
  'use strict';

  const S = window.EMPLOYURA_SHARED;
  if (!S) return;

  const state = {
    catalogJobs: [],
    filteredJobs: [],
    isLoading: true,
    selectedJobId: null,
    lastRefreshed: Date.now(),
    isLiveConnected: false,
    sortBy: 'recent',
    highlightedSuggestion: -1,
    activeFilters: {
      keyword: '',
      location: '',
      workModel: '',
      jobType: '',
      department: '',
      experience: '',
      minSalary: 0,
      datePosted: '',
      skill: '',
      savedOnly: false,
      includeExpired: false
    }
  };

  const DOM = {
    jobsList: document.getElementById('live-jobs-list'),
    jobCountBadge: document.getElementById('job-count-badge'),
    lastUpdatedText: document.getElementById('last-updated-text'),
    liveConnPill: document.getElementById('live-connection-pill'),
    liveConnText: document.getElementById('live-connection-text'),
    footerLiveText: document.getElementById('footer-live-text'),
    noticeBanner: document.getElementById('feed-notice-banner'),
    noticeText: document.getElementById('feed-notice-text'),
    retryFetchBtn: document.getElementById('btn-retry-fetch'),

    searchForm: document.getElementById('live-search-form'),
    keywordInput: document.getElementById('search-keyword'),
    suggestionsDropdown: document.getElementById('keyword-suggestions-list'),
    clearKeywordBtn: document.getElementById('btn-clear-keyword'),
    locationInput: document.getElementById('search-location'),
    locationDatalist: document.getElementById('location-suggestions'),
    clearLocationBtn: document.getElementById('btn-clear-location'),
    recentSearchesRow: document.getElementById('recent-searches-row'),

    workModelSelect: document.getElementById('search-job-type'),
    employmentTypeSelect: document.getElementById('filter-employment-type'),
    departmentSelect: document.getElementById('filter-department'),
    experienceSelect: document.getElementById('filter-experience'),
    salarySelect: document.getElementById('search-salary'),
    datePostedSelect: document.getElementById('filter-date-posted'),
    skillsCloud: document.getElementById('skills-filter-cloud'),
    savedOnlyCheckbox: document.getElementById('filter-saved-only'),
    includeExpiredCheckbox: document.getElementById('filter-include-expired'),

    sortSelect: document.getElementById('sort-select'),
    mobileSortMirror: document.getElementById('mobile-sort-mirror'),
    quickPillsWrap: document.getElementById('quick-pills-row'),
    activeFiltersWrap: document.getElementById('active-filters-wrap'),
    emptyResultsState: document.getElementById('empty-results-state'),

    recommendedShelf: document.getElementById('recommended-jobs-shelf'),
    recentlyViewedShelf: document.getElementById('recently-viewed-shelf'),

    filtersSidebar: document.getElementById('filters-sidebar'),
    filtersBackdrop: document.getElementById('filters-backdrop'),
    mobileFiltersBtn: document.getElementById('btn-mobile-filters'),
    closeFiltersMobileBtn: document.getElementById('btn-close-filters-mobile'),
    applyFiltersMobileBtn: document.getElementById('btn-apply-filters-mobile'),
    mobileFilterCount: document.getElementById('mobile-filter-count'),

    refreshFeedBtn: document.getElementById('btn-refresh-feed'),
    simulateJobBtn: document.getElementById('btn-simulate-job')
  };

  async function init() {
    updateSalaryLabels();
    renderRecentSearches();
    bindEvents();
    startHeartbeat();

    await Promise.all([
      S.initSharedHeader({
        onCurrencyChange: () => {
          updateSalaryLabels();
          renderJobsList();
          renderActiveFilters();
          renderRecommendedShelf();
          renderRecentlyViewedShelf();
          if (state.selectedJobId && document.getElementById('job-detail-drawer')?.classList.contains('open')) {
            const currentJob = state.catalogJobs.find(j => j.id === state.selectedJobId);
            if (currentJob) openJobDetails(currentJob);
          }
        },
        onAuthChange: () => {
          applyFiltersFromAPI();
        },
        onJobPosted: (newJob) => {
          if (!state.catalogJobs.some(j => j.id === newJob.id)) {
            state.catalogJobs.unshift(newJob);
            rebuildDynamicFilterOptions();
            applyFiltersFromAPI();
          }
        }
      }),
      loadCatalogAndFilter()
    ]);

    renderJobsList();
    renderRecommendedShelf();
    initSSEConnection();

    setInterval(fetchJobsQuietly, 30000);
  }

  function updateSalaryLabels() {
    if (DOM.salarySelect) {
      DOM.salarySelect.querySelectorAll('option').forEach(opt => {
        const val = Number(opt.value);
        opt.textContent = val === 0 ? 'Any salary' : `${S.formatSingleSalary(val)}+ / yr`;
      });
    }
    const pillLabel = document.getElementById('pill-salary-label');
    if (pillLabel) {
      pillLabel.textContent = `${S.formatSingleSalary(180000)}+`;
    }
  }

  async function loadCatalogAndFilter() {
    state.isLoading = true;
    renderSkeletons();
    try {
      const res = await S.fetchJobs({ includeExpired: 'true', sort: state.sortBy });
      state.catalogJobs = Array.isArray(res.jobs) ? res.jobs : [];
      state.lastRefreshed = Date.now();
      hideErrorBanner();
      rebuildDynamicFilterOptions();
      await applyFiltersFromAPI();
    } catch (err) {
      state.isLoading = false;
      showErrorBanner(err.message || 'Unable to connect to the job API.');
      if (DOM.jobsList) DOM.jobsList.innerHTML = '';
      updateCounters(0, 0);
    }
    updateRefreshTimeDisplay();
  }

  async function applyFiltersFromAPI() {
    const f = state.activeFilters;
    updateQuickPillsUI();
    updateSkillChipsUI();
    updateClearInputButtons();
    renderActiveFilters();

    if (DOM.jobsList && !state.isLoading) {
      DOM.jobsList.classList.add('is-loading');
      DOM.jobsList.setAttribute('aria-busy', 'true');
    }
    if (DOM.jobCountBadge) {
      DOM.jobCountBadge.textContent = 'Updating open roles...';
    }

    try {
      const data = await S.fetchJobs({
        keyword: f.keyword.trim(),
        location: f.location.trim(),
        workModel: f.workModel,
        jobType: f.jobType,
        department: f.department,
        experience: f.experience,
        minSalary: f.minSalary,
        datePosted: f.datePosted,
        skill: f.skill,
        includeExpired: f.includeExpired ? 'true' : 'false',
        sort: state.sortBy
      });

      let jobs = Array.isArray(data.jobs) ? data.jobs : [];
      if (f.savedOnly) {
        const savedIds = S.getSavedJobIds();
        jobs = jobs.filter(j => savedIds.has(j.id));
      }

      state.filteredJobs = jobs;
      state.isLoading = false;
      if (DOM.jobsList) {
        DOM.jobsList.classList.remove('is-loading');
        DOM.jobsList.removeAttribute('aria-busy');
      }
      hideErrorBanner();
      renderJobsList();
      updateCounters(jobs.length, state.catalogJobs.filter(j => f.includeExpired || !S.isJobExpired(j)).length);
      renderRecommendedShelf();
      renderRecentlyViewedShelf();
    } catch (err) {
      state.isLoading = false;
      if (DOM.jobsList) {
        DOM.jobsList.classList.remove('is-loading');
        DOM.jobsList.removeAttribute('aria-busy');
      }
      showErrorBanner(err.message || 'Failed to load job listings from server.');
    }
  }

  function showErrorBanner(message) {
    if (!DOM.noticeBanner || !DOM.noticeText) return;
    DOM.noticeText.textContent = message;
    DOM.noticeBanner.style.display = 'flex';
  }

  function hideErrorBanner() {
    if (DOM.noticeBanner) DOM.noticeBanner.style.display = 'none';
  }

  function renderSkeletons() {
    if (!DOM.jobsList) return;
    DOM.jobsList.style.display = 'flex';
    if (DOM.emptyResultsState) DOM.emptyResultsState.style.display = 'none';
    DOM.jobsList.innerHTML = Array.from({ length: 3 }).map(() => `
      <div class="skeleton-card" aria-hidden="true">
        <div class="skeleton-line w-60"></div>
        <div class="skeleton-line w-40"></div>
        <div class="skeleton-line w-90"></div>
        <div class="skeleton-line w-75"></div>
      </div>
    `).join('');
  }

  async function fetchJobsQuietly() {
    try {
      const data = await S.fetchJobs({ includeExpired: 'true', sort: state.sortBy });
      if (!Array.isArray(data.jobs)) return;

      const existingIds = new Set(state.catalogJobs.map(j => j.id));
      const incoming = data.jobs.filter(j => !existingIds.has(j.id));
      if (incoming.length > 0) {
        state.catalogJobs = data.jobs;
        state.lastRefreshed = Date.now();
        rebuildDynamicFilterOptions();
        await applyFiltersFromAPI();
        if (S.getNotificationPrefs().jobAlerts) {
          S.addSessionNotification({
            title: `${incoming.length} new role${incoming.length > 1 ? 's' : ''} added`,
            body: `${incoming[0].title} at ${incoming[0].company}`,
            type: 'success'
          });
        }
        S.showToast(`${incoming.length} new role${incoming.length > 1 ? 's' : ''} added`, 'success');
      }
      updateRefreshTimeDisplay();
    } catch (_e) {}
  }

  // ── SSE LIVE CONNECTION ──
  function initSSEConnection() {
    if (!window.EventSource) {
      updateLiveIndicator(false);
      return;
    }

    try {
      const es = new EventSource(S.getApiUrl('/api/jobs/stream'));

      es.addEventListener('init', () => {
        state.isLiveConnected = true;
        updateLiveIndicator(true);
      });

      es.addEventListener('job_added', (e) => {
        try {
          const newJob = JSON.parse(e.data);
          newJob.isNew = true;
          if (!state.catalogJobs.some(j => j.id === newJob.id)) {
            state.catalogJobs.unshift(newJob);
            state.lastRefreshed = Date.now();
            rebuildDynamicFilterOptions();
            applyFiltersFromAPI();
            if (S.getNotificationPrefs().jobAlerts) {
              S.addSessionNotification({
                title: 'New live job posted',
                body: `${newJob.title} at ${newJob.company}`,
                type: 'success'
              });
            }
            S.showToast(`New role posted: <strong>${S.escapeHtml(newJob.title)}</strong> at ${S.escapeHtml(newJob.company)}`, 'success');
          }
        } catch (_err) {}
      });

      es.addEventListener('job_removed', (e) => {
        try {
          const data = JSON.parse(e.data);
          state.catalogJobs = state.catalogJobs.filter(j => j.id !== data.id);
          state.lastRefreshed = Date.now();
          rebuildDynamicFilterOptions();
          applyFiltersFromAPI();
        } catch (_err) {}
      });

      es.onopen = () => {
        state.isLiveConnected = true;
        updateLiveIndicator(true);
      };

      es.onerror = () => {
        state.isLiveConnected = false;
        updateLiveIndicator(false);
      };
    } catch (_e) {
      updateLiveIndicator(false);
    }
  }

  function updateLiveIndicator(connected) {
    if (DOM.liveConnPill) DOM.liveConnPill.classList.toggle('reconnecting', !connected);
    if (DOM.liveConnText) DOM.liveConnText.textContent = connected ? 'Live updates active' : 'Periodic refresh mode';
    if (DOM.footerLiveText) DOM.footerLiveText.textContent = connected ? 'Live updates connected' : 'Periodic refresh active';
  }

  // ── DYNAMIC OPTIONS FROM CATALOG ──
  function rebuildDynamicFilterOptions() {
    if (DOM.employmentTypeSelect) {
      const currentVal = state.activeFilters.jobType;
      const types = [...new Set(state.catalogJobs.map(j => j.jobType).filter(Boolean))];
      DOM.employmentTypeSelect.innerHTML = '<option value="">All job types</option>' +
        types.map(t => `<option value="${S.escapeHtml(t)}">${S.escapeHtml(t)}</option>`).join('');
      if (currentVal && types.includes(currentVal)) DOM.employmentTypeSelect.value = currentVal;
    }

    if (DOM.locationDatalist) {
      const locs = new Set(['Remote']);
      state.catalogJobs.forEach(j => {
        if (j.location) locs.add(j.location.split('(')[0].trim());
      });
      DOM.locationDatalist.innerHTML = [...locs].map(l => `<option value="${S.escapeHtml(l)}"></option>`).join('');
    }

    if (DOM.skillsCloud) {
      const counts = new Map();
      state.catalogJobs.forEach(j => {
        (j.skills || []).forEach(skill => {
          counts.set(skill, (counts.get(skill) || 0) + 1);
        });
      });
      const topSkills = [...counts.entries()]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, 12)
        .map(([skill]) => skill);

      DOM.skillsCloud.innerHTML = topSkills.map(skill => {
        const isActive = state.activeFilters.skill.toLowerCase() === skill.toLowerCase();
        return `<button type="button" class="skill-filter-chip ${isActive ? 'active' : ''}" data-skill="${S.escapeHtml(skill)}" aria-pressed="${isActive}">${S.escapeHtml(skill)}</button>`;
      }).join('');
    }
  }

  // ── AUTOCOMPLETE SUGGESTIONS & RECENT SEARCHES ──
  function getKeywordSuggestions(query) {
    const q = (query || '').trim().toLowerCase();
    const candidates = [];
    const seen = new Set();

    const addItem = (text, kind) => {
      const key = `${kind}:${text.toLowerCase()}`;
      if (!text || seen.has(key)) return;
      seen.add(key);
      candidates.push({ text, kind });
    };

    if (!q) {
      S.getRecentSearches().forEach(r => {
        if (r.keyword) addItem(r.keyword, 'Recent');
      });
      const topSkills = [...new Set(state.catalogJobs.flatMap(j => j.skills || []))].slice(0, 4);
      topSkills.forEach(s => addItem(s, 'Skill'));
      return candidates.slice(0, 7);
    }

    state.catalogJobs.forEach(j => {
      if ((j.title || '').toLowerCase().includes(q)) addItem(j.title, 'Role');
      if ((j.company || '').toLowerCase().includes(q)) addItem(j.company, 'Company');
      (j.skills || []).forEach(s => {
        if (s.toLowerCase().includes(q)) addItem(s, 'Skill');
      });
      if ((j.department || '').toLowerCase().includes(q)) addItem(j.department, 'Category');
    });

    return candidates.slice(0, 8);
  }

  function openSuggestionsDropdown() {
    if (!DOM.suggestionsDropdown || !DOM.keywordInput) return;
    const items = getKeywordSuggestions(DOM.keywordInput.value);
    if (items.length === 0) {
      closeSuggestionsDropdown();
      return;
    }

    state.highlightedSuggestion = -1;
    const isEmptyQuery = !DOM.keywordInput.value.trim();
    DOM.suggestionsDropdown.innerHTML = `
      <div class="suggestion-section-label">${isEmptyQuery ? 'Recent &amp; Popular' : 'Suggestions'}</div>
      ${items.map((item, idx) => `
        <button type="button" class="suggestion-option" role="option" id="kw-sug-${idx}" data-val="${S.escapeHtml(item.text)}">
          <span>${S.escapeHtml(item.text)}</span>
          <span class="suggestion-kind">${S.escapeHtml(item.kind)}</span>
        </button>
      `).join('')}
    `;
    DOM.suggestionsDropdown.classList.add('open');
    DOM.keywordInput.setAttribute('aria-expanded', 'true');
  }

  function closeSuggestionsDropdown() {
    if (!DOM.suggestionsDropdown || !DOM.keywordInput) return;
    DOM.suggestionsDropdown.classList.remove('open');
    DOM.keywordInput.setAttribute('aria-expanded', 'false');
    state.highlightedSuggestion = -1;
  }

  function renderRecentSearches() {
    if (!DOM.recentSearchesRow) return;
    const items = S.getRecentSearches();
    if (items.length === 0) {
      DOM.recentSearchesRow.style.display = 'none';
      DOM.recentSearchesRow.innerHTML = '';
      return;
    }

    DOM.recentSearchesRow.style.display = 'flex';
    DOM.recentSearchesRow.innerHTML = `
      <span class="quick-pills-label">Recent searches:</span>
      ${items.map((item, idx) => {
        const label = [item.keyword, item.location].filter(Boolean).join(' • ');
        return `<button type="button" class="recent-search-chip" data-recent-idx="${idx}">${S.escapeHtml(label)}</button>`;
      }).join('')}
      <button type="button" class="btn-reset-text" id="btn-clear-recent-searches">Clear history</button>
    `;

    DOM.recentSearchesRow.querySelectorAll('[data-recent-idx]').forEach(btn => {
      btn.addEventListener('click', () => {
        const chosen = items[Number(btn.dataset.recentIdx)];
        if (!chosen) return;
        state.activeFilters.keyword = chosen.keyword || '';
        state.activeFilters.location = chosen.location || '';
        if (DOM.keywordInput) DOM.keywordInput.value = state.activeFilters.keyword;
        if (DOM.locationInput) DOM.locationInput.value = state.activeFilters.location;
        applyFiltersFromAPI();
      });
    });

    DOM.recentSearchesRow.querySelector('#btn-clear-recent-searches')?.addEventListener('click', () => {
      S.clearRecentSearches();
      renderRecentSearches();
    });
  }

  function renderJobsList() {
    if (!DOM.jobsList) return;

    if (state.filteredJobs.length === 0) {
      DOM.jobsList.style.display = 'none';
      if (DOM.emptyResultsState) {
        DOM.emptyResultsState.style.display = 'block';
        const querySpan = document.getElementById('empty-query-text');
        if (querySpan) {
          const f = state.activeFilters;
          const desc = f.keyword || f.location || f.skill || f.department || f.workModel || 'your selected filters';
          querySpan.textContent = desc;
        }
      }
      return;
    }

    if (DOM.emptyResultsState) DOM.emptyResultsState.style.display = 'none';
    DOM.jobsList.style.display = 'flex';
    DOM.jobsList.innerHTML = '';

    const savedIds = S.getSavedJobIds();
    const appliedIds = S.getAppliedJobIds();
    const frag = document.createDocumentFragment();

    state.filteredJobs.forEach(job => {
      const isSaved = savedIds.has(job.id);
      const isApplied = appliedIds.has(job.id);
      const expired = S.isJobExpired(job);
      const verifiedCompany = S.isCompanyVerified(job);
      const freshness = S.getJobFreshness(job);
      const salaryText = S.formatSalaryBand(job.salaryMin, job.salaryMax);
      const workModel = job.workModel || 'Flexible';
      const workModelClass = workModel.toLowerCase().includes('remote')
        ? 'remote'
        : (workModel.toLowerCase().includes('hybrid') ? 'hybrid' : '');

      const skills = Array.isArray(job.skills) ? job.skills : [];
      const shownSkills = skills.slice(0, 4);
      const extraSkills = Math.max(0, skills.length - 4);

      const card = document.createElement('article');
      card.className = `live-job-card ${job.isNew ? 'is-fresh-arrival' : ''} ${expired ? 'is-expired' : ''}`;
      card.dataset.id = job.id;

      card.innerHTML = `
        <div class="card-top-row">
          <div class="card-identity">
            <div class="company-avatar-box" style="${S.getCompanyAvatarStyle(job.companyColor)}" aria-hidden="true">
              ${S.escapeHtml(job.companyLogoText || (job.company || 'CO').substring(0, 2).toUpperCase())}
            </div>
            <div class="card-heading-block">
              <h2 class="card-job-title-heading">
                <button type="button" class="card-title-btn" data-action="details" data-id="${S.escapeHtml(job.id)}">
                  ${S.escapeHtml(job.title)}
                </button>
              </h2>
              <div class="card-company-line">
                <a href="${S.getCompanyProfileUrl(job.company)}" class="card-company-link" data-action="company-link">${S.escapeHtml(job.company)}</a>
                ${verifiedCompany ? '<span class="badge-inline-status verified">Verified Company</span>' : ''}
                ${expired ? '<span class="badge-inline-status expired">Expired</span>' : ''}
                ${!expired && freshness.isFresh ? `<span class="badge-inline-status new-role">${S.escapeHtml(freshness.badge)}</span>` : ''}
                ${isApplied ? '<span class="badge-inline-status applied">Applied</span>' : ''}
              </div>
            </div>
          </div>

          <div class="card-right-cluster">
            <span class="card-salary-value">${S.escapeHtml(salaryText)}</span>
            <button type="button"
              class="btn-card-bookmark ${isSaved ? 'bookmarked' : ''}"
              data-action="save"
              data-id="${S.escapeHtml(job.id)}"
              aria-pressed="${isSaved ? 'true' : 'false'}"
              aria-label="${isSaved ? `Remove ${job.title} from saved jobs` : `Save ${job.title}`}"
              title="${isSaved ? 'Remove from saved' : 'Save job'}">
              <svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" fill="${isSaved ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"></path>
              </svg>
            </button>
          </div>
        </div>

        <div class="card-meta-strip">
          <span class="card-meta-item">
            <svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"></path><circle cx="12" cy="10" r="3"></circle></svg>
            ${S.escapeHtml(job.location)}
          </span>
          <span class="work-model-badge ${workModelClass}">${S.escapeHtml(workModel)}</span>
          <span class="card-meta-item">${S.escapeHtml(job.jobType || 'Full-Time')}</span>
          ${job.experience ? `<span class="card-meta-item">${S.escapeHtml(job.experience)}</span>` : ''}
          <span class="card-meta-item">${S.escapeHtml(freshness.label)}</span>
        </div>

        <p class="card-role-snippet">${S.escapeHtml(job.description || '')}</p>

        <div class="card-footer-row">
          <div class="card-skills-row">
            ${shownSkills.map(skill => `<button type="button" class="skill-tag" data-action="skill" data-skill="${S.escapeHtml(skill)}" title="Filter by ${S.escapeHtml(skill)}">${S.escapeHtml(skill)}</button>`).join('')}
            ${extraSkills > 0 ? `<span class="skill-tag skill-tag-count">+${extraSkills}</span>` : ''}
          </div>
          <div class="card-action-btns">
            <button type="button" class="btn-card-details" data-action="details" data-id="${S.escapeHtml(job.id)}">View details</button>
            <button type="button" class="btn-card-apply ${isApplied ? 'applied' : ''}" data-action="apply" data-id="${S.escapeHtml(job.id)}" ${expired ? 'disabled' : ''}>
              ${expired ? 'Closed' : (isApplied ? 'Applied' : 'Apply')}
            </button>
          </div>
        </div>
      `;

      card.addEventListener('click', async (e) => {
        if (e.target.closest('a[data-action="company-link"]')) return;
        const btn = e.target.closest('button');
        if (btn) {
          const action = btn.dataset.action;
          if (action === 'save') {
            e.stopPropagation();
            try {
              const savedNow = await S.toggleSavedJob(job.id);
              if (savedNow === null) return;
              S.showToast(savedNow ? 'Saved to your saved jobs' : 'Removed from saved jobs', savedNow ? 'success' : 'info');
              applyFiltersFromAPI();
            } catch (err) {
              S.showToast(err.message, 'info');
            }
            return;
          }
          if (action === 'apply') {
            e.stopPropagation();
            if (!expired) S.openApplyModal(job, () => applyFiltersFromAPI());
            return;
          }
          if (action === 'skill') {
            e.stopPropagation();
            const clickedSkill = btn.dataset.skill || '';
            state.activeFilters.skill = state.activeFilters.skill.toLowerCase() === clickedSkill.toLowerCase() ? '' : clickedSkill;
            applyFiltersFromAPI();
            return;
          }
          if (action === 'details') {
            e.stopPropagation();
            openJobDetails(job);
            return;
          }
        }
        if (window.getSelection && window.getSelection().toString()) return;
        openJobDetails(job);
      });

      frag.appendChild(card);
    });

    DOM.jobsList.appendChild(frag);
  }

  function openJobDetails(job) {
    state.selectedJobId = job.id;
    S.openJobDrawer(job, {
      allJobs: state.catalogJobs,
      onViewed: () => renderRecentlyViewedShelf(),
      onSaveToggle: () => applyFiltersFromAPI(),
      onApplied: () => applyFiltersFromAPI()
    });
  }

  // ── RECOMMENDED & RECENTLY VIEWED SHELVES ──
  function renderRecommendedShelf() {
    if (!DOM.recommendedShelf || state.catalogJobs.length === 0) return;
    const { items } = S.getRecommendedJobs(state.catalogJobs, 3);

    if (items.length === 0) {
      DOM.recommendedShelf.innerHTML = `
        <div class="shelf-header">
          <div>
            <h2 class="shelf-title">Recommended for your skills</h2>
            <p class="shelf-subtitle">${S.isAuthenticated()
              ? 'Add skills to your <a href="profile.html" class="inline-text-link">candidate profile</a> to see skill-based matches here.'
              : '<a href="/login" class="inline-text-link">Sign in</a> and add skills to your profile to see personalized job matches.'}</p>
          </div>
        </div>
      `;
      return;
    }

    DOM.recommendedShelf.innerHTML = `
      <div class="shelf-header">
        <div>
          <h2 class="shelf-title">Recommended for your skills</h2>
          <p class="shelf-subtitle">Matched directly against your saved profile skills.</p>
        </div>
        <a href="profile.html" class="btn-reset-text">Edit profile skills</a>
      </div>
      <div class="shelf-grid">
        ${items.map(({ job, matchedSkills }) => `
          <article class="shelf-card">
            <h3 class="shelf-card-title">
              <button type="button" class="card-title-btn" data-rec-id="${S.escapeHtml(job.id)}">${S.escapeHtml(job.title)}</button>
            </h3>
            <div class="shelf-card-meta">
              <a href="${S.getCompanyProfileUrl(job.company)}" class="card-company-link">${S.escapeHtml(job.company)}</a> &bull; ${S.escapeHtml(job.location)}
            </div>
            <div class="shelf-card-meta"><strong>${S.escapeHtml(S.formatSalaryBand(job.salaryMin, job.salaryMax))}</strong></div>
            <div class="shelf-match-reason">Matches: ${S.escapeHtml(matchedSkills.slice(0, 3).join(', '))}</div>
          </article>
        `).join('')}
      </div>
    `;

    DOM.recommendedShelf.querySelectorAll('[data-rec-id]').forEach(btn => {
      btn.addEventListener('click', () => {
        const job = state.catalogJobs.find(j => j.id === btn.dataset.recId);
        if (job) openJobDetails(job);
      });
    });
  }

  function renderRecentlyViewedShelf() {
    if (!DOM.recentlyViewedShelf || state.catalogJobs.length === 0) return;
    const viewedIds = S.getRecentlyViewedIds();
    const viewedJobs = viewedIds
      .map(id => state.catalogJobs.find(j => j.id === id))
      .filter(Boolean)
      .slice(0, 3);

    if (viewedJobs.length === 0) {
      DOM.recentlyViewedShelf.style.display = 'none';
      DOM.recentlyViewedShelf.innerHTML = '';
      return;
    }

    DOM.recentlyViewedShelf.style.display = 'block';
    DOM.recentlyViewedShelf.innerHTML = `
      <div class="shelf-header">
        <div>
          <h2 class="shelf-title">Recently Viewed</h2>
          <p class="shelf-subtitle">Roles you opened in this browser.</p>
        </div>
        <button type="button" class="btn-reset-text" id="btn-clear-recently-viewed">Clear history</button>
      </div>
      <div class="shelf-grid">
        ${viewedJobs.map(job => `
          <article class="shelf-card">
            <h3 class="shelf-card-title">
              <button type="button" class="card-title-btn" data-rv-id="${S.escapeHtml(job.id)}">${S.escapeHtml(job.title)}</button>
            </h3>
            <div class="shelf-card-meta">
              <a href="${S.getCompanyProfileUrl(job.company)}" class="card-company-link">${S.escapeHtml(job.company)}</a> &bull; ${S.escapeHtml(job.location)}
            </div>
            <div class="shelf-card-meta">${S.escapeHtml(S.formatSalaryBand(job.salaryMin, job.salaryMax))}</div>
          </article>
        `).join('')}
      </div>
    `;

    DOM.recentlyViewedShelf.querySelectorAll('[data-rv-id]').forEach(btn => {
      btn.addEventListener('click', () => {
        const job = state.catalogJobs.find(j => j.id === btn.dataset.rvId);
        if (job) openJobDetails(job);
      });
    });

    DOM.recentlyViewedShelf.querySelector('#btn-clear-recently-viewed')?.addEventListener('click', () => {
      S.clearRecentlyViewed();
      renderRecentlyViewedShelf();
    });
  }

  // ── ACTIVE FILTERS STRIP ──
  function renderActiveFilters() {
    if (!DOM.activeFiltersWrap) return;
    DOM.activeFiltersWrap.innerHTML = '';

    const f = state.activeFilters;
    const chips = [];

    if (f.keyword.trim()) chips.push({ label: `Keyword: "${f.keyword.trim()}"`, clear: () => { f.keyword = ''; if (DOM.keywordInput) DOM.keywordInput.value = ''; } });
    if (f.location.trim()) chips.push({ label: `Location: ${f.location.trim()}`, clear: () => { f.location = ''; if (DOM.locationInput) DOM.locationInput.value = ''; } });
    if (f.workModel) chips.push({ label: `Work model: ${f.workModel}`, clear: () => { f.workModel = ''; if (DOM.workModelSelect) DOM.workModelSelect.value = ''; } });
    if (f.jobType) chips.push({ label: `Job type: ${f.jobType}`, clear: () => { f.jobType = ''; if (DOM.employmentTypeSelect) DOM.employmentTypeSelect.value = ''; } });
    if (f.department) chips.push({ label: `Category: ${f.department}`, clear: () => { f.department = ''; if (DOM.departmentSelect) DOM.departmentSelect.value = ''; } });
    if (f.experience) chips.push({ label: `Experience: ${f.experience}`, clear: () => { f.experience = ''; if (DOM.experienceSelect) DOM.experienceSelect.value = ''; } });
    if (f.minSalary > 0) chips.push({ label: `Salary: ${S.formatSingleSalary(f.minSalary)}+`, clear: () => { f.minSalary = 0; if (DOM.salarySelect) DOM.salarySelect.value = '0'; } });
    if (f.datePosted) {
      const dateLabels = { '24h': 'Last 24 hours', '3d': 'Last 3 days', '7d': 'Last 7 days' };
      chips.push({ label: `Posted: ${dateLabels[f.datePosted] || f.datePosted}`, clear: () => { f.datePosted = ''; if (DOM.datePostedSelect) DOM.datePostedSelect.value = ''; } });
    }
    if (f.skill) chips.push({ label: `Skill: ${f.skill}`, clear: () => { f.skill = ''; } });
    if (f.savedOnly) chips.push({ label: 'Saved jobs only', clear: () => { f.savedOnly = false; if (DOM.savedOnlyCheckbox) DOM.savedOnlyCheckbox.checked = false; } });
    if (f.includeExpired) chips.push({ label: 'Including expired', clear: () => { f.includeExpired = false; if (DOM.includeExpiredCheckbox) DOM.includeExpiredCheckbox.checked = false; } });

    if (DOM.mobileFilterCount) {
      DOM.mobileFilterCount.textContent = String(chips.length);
      DOM.mobileFilterCount.style.display = chips.length > 0 ? 'inline-flex' : 'none';
    }

    if (chips.length === 0) {
      DOM.activeFiltersWrap.style.display = 'none';
      return;
    }

    DOM.activeFiltersWrap.style.display = 'flex';
    chips.forEach(c => {
      const tag = document.createElement('span');
      tag.className = 'active-filter-tag';
      tag.innerHTML = `
        <span>${S.escapeHtml(c.label)}</span>
        <button type="button" class="tag-remove" aria-label="Remove ${S.escapeHtml(c.label)}">&times;</button>
      `;
      tag.querySelector('.tag-remove').addEventListener('click', () => {
        c.clear();
        applyFiltersFromAPI();
      });
      DOM.activeFiltersWrap.appendChild(tag);
    });

    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'btn-clear-all';
    clearBtn.textContent = 'Clear all';
    clearBtn.addEventListener('click', resetAllFilters);
    DOM.activeFiltersWrap.appendChild(clearBtn);
  }

  function resetAllFilters() {
    state.activeFilters = {
      keyword: '',
      location: '',
      workModel: '',
      jobType: '',
      department: '',
      experience: '',
      minSalary: 0,
      datePosted: '',
      skill: '',
      savedOnly: false,
      includeExpired: false
    };

    if (DOM.keywordInput) DOM.keywordInput.value = '';
    if (DOM.locationInput) DOM.locationInput.value = '';
    if (DOM.workModelSelect) DOM.workModelSelect.value = '';
    if (DOM.employmentTypeSelect) DOM.employmentTypeSelect.value = '';
    if (DOM.departmentSelect) DOM.departmentSelect.value = '';
    if (DOM.experienceSelect) DOM.experienceSelect.value = '';
    if (DOM.salarySelect) DOM.salarySelect.value = '0';
    if (DOM.datePostedSelect) DOM.datePostedSelect.value = '';
    if (DOM.savedOnlyCheckbox) DOM.savedOnlyCheckbox.checked = false;
    if (DOM.includeExpiredCheckbox) DOM.includeExpiredCheckbox.checked = false;

    applyFiltersFromAPI();
  }

  function updateQuickPillsUI() {
    const f = state.activeFilters;
    document.querySelectorAll('.pill-btn').forEach(p => {
      const mode = p.dataset.pill;
      if (mode === 'all') {
        const hasAny = Boolean(f.workModel || f.department || f.minSalary > 0 || f.savedOnly || f.skill || f.experience || f.datePosted);
        p.classList.toggle('active', !hasAny);
      } else if (mode === 'remote') {
        p.classList.toggle('active', f.workModel === 'Remote');
      } else if (mode === 'saved') {
        p.classList.toggle('active', Boolean(f.savedOnly));
      } else if (mode === 'salary180') {
        p.classList.toggle('active', f.minSalary >= 180000);
      } else {
        p.classList.toggle('active', f.department.toLowerCase() === mode.toLowerCase());
      }
    });
  }

  function updateSkillChipsUI() {
    if (!DOM.skillsCloud) return;
    DOM.skillsCloud.querySelectorAll('.skill-filter-chip').forEach(chip => {
      const active = (chip.dataset.skill || '').toLowerCase() === state.activeFilters.skill.toLowerCase() && state.activeFilters.skill !== '';
      chip.classList.toggle('active', active);
      chip.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  function updateCounters(shown, totalActive) {
    if (DOM.applyFiltersMobileBtn) {
      DOM.applyFiltersMobileBtn.textContent = `Show ${shown} matching role${shown === 1 ? '' : 's'}`;
    }
    if (!DOM.jobCountBadge) return;
    if (shown === totalActive) {
      DOM.jobCountBadge.textContent = `${totalActive} open role${totalActive === 1 ? '' : 's'}`;
    } else {
      DOM.jobCountBadge.textContent = `Showing ${shown} of ${totalActive} open role${totalActive === 1 ? '' : 's'}`;
    }
  }

  function updateClearInputButtons() {
    if (DOM.clearKeywordBtn && DOM.keywordInput) {
      DOM.clearKeywordBtn.classList.toggle('visible', DOM.keywordInput.value.trim().length > 0);
    }
    if (DOM.clearLocationBtn && DOM.locationInput) {
      DOM.clearLocationBtn.classList.toggle('visible', DOM.locationInput.value.trim().length > 0);
    }
  }

  function updateRefreshTimeDisplay() {
    if (!DOM.lastUpdatedText) return;
    const sec = Math.max(0, Math.round((Date.now() - state.lastRefreshed) / 1000));
    if (sec < 5) DOM.lastUpdatedText.textContent = 'Updated just now';
    else if (sec < 60) DOM.lastUpdatedText.textContent = `Updated ${sec}s ago`;
    else DOM.lastUpdatedText.textContent = `Updated ${Math.round(sec / 60)}m ago`;
  }

  function startHeartbeat() {
    setInterval(updateRefreshTimeDisplay, 5000);
  }

  async function triggerSimulatedLiveJob() {
    if (DOM.simulateJobBtn) DOM.simulateJobBtn.disabled = true;
    try {
      const res = await S.apiRequest('/api/jobs/simulate', { method: 'POST' });
      if (res.job && !state.catalogJobs.some(j => j.id === res.job.id)) {
        state.catalogJobs.unshift(res.job);
        rebuildDynamicFilterOptions();
        await applyFiltersFromAPI();
        if (S.getNotificationPrefs().jobAlerts) {
          S.addSessionNotification({
            title: 'Simulated live job received',
            body: `${res.job.title} at ${res.job.company}`,
            type: 'success'
          });
        }
      }
    } catch (err) {
      S.showToast(err.message || 'Unable to simulate job', 'info');
    } finally {
      if (DOM.simulateJobBtn) DOM.simulateJobBtn.disabled = false;
    }
  }

  // ── EVENTS ──
  function bindEvents() {
    let debounceTimer;

    if (DOM.keywordInput) {
      DOM.keywordInput.addEventListener('focus', openSuggestionsDropdown);
      DOM.keywordInput.addEventListener('input', (e) => {
        updateClearInputButtons();
        openSuggestionsDropdown();
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
          state.activeFilters.keyword = e.target.value;
          applyFiltersFromAPI();
        }, 200);
      });

      DOM.keywordInput.addEventListener('keydown', (e) => {
        if (!DOM.suggestionsDropdown?.classList.contains('open')) return;
        const options = [...DOM.suggestionsDropdown.querySelectorAll('.suggestion-option')];
        if (options.length === 0) return;

        if (e.key === 'ArrowDown') {
          e.preventDefault();
          state.highlightedSuggestion = (state.highlightedSuggestion + 1) % options.length;
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          state.highlightedSuggestion = state.highlightedSuggestion <= 0 ? options.length - 1 : state.highlightedSuggestion - 1;
        } else if (e.key === 'Enter' && state.highlightedSuggestion >= 0) {
          e.preventDefault();
          options[state.highlightedSuggestion].click();
          return;
        } else if (e.key === 'Escape') {
          closeSuggestionsDropdown();
          return;
        } else {
          return;
        }

        options.forEach((opt, i) => opt.classList.toggle('highlighted', i === state.highlightedSuggestion));
      });
    }

    DOM.suggestionsDropdown?.addEventListener('click', (e) => {
      const opt = e.target.closest('.suggestion-option');
      if (!opt) return;
      const val = opt.dataset.val || '';
      if (DOM.keywordInput) DOM.keywordInput.value = val;
      state.activeFilters.keyword = val;
      S.addRecentSearch(val, DOM.locationInput ? DOM.locationInput.value : '');
      renderRecentSearches();
      closeSuggestionsDropdown();
      applyFiltersFromAPI();
    });

    document.addEventListener('click', (e) => {
      if (!e.target.closest('.search-autocomplete-wrap')) {
        closeSuggestionsDropdown();
      }
    });

    if (DOM.locationInput) {
      DOM.locationInput.addEventListener('input', (e) => {
        updateClearInputButtons();
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
          state.activeFilters.location = e.target.value;
          applyFiltersFromAPI();
        }, 200);
      });
    }

    DOM.clearKeywordBtn?.addEventListener('click', () => {
      if (DOM.keywordInput) {
        DOM.keywordInput.value = '';
        DOM.keywordInput.focus();
      }
      state.activeFilters.keyword = '';
      closeSuggestionsDropdown();
      applyFiltersFromAPI();
    });

    DOM.clearLocationBtn?.addEventListener('click', () => {
      if (DOM.locationInput) {
        DOM.locationInput.value = '';
        DOM.locationInput.focus();
      }
      state.activeFilters.location = '';
      applyFiltersFromAPI();
    });

    DOM.searchForm?.addEventListener('submit', (e) => {
      e.preventDefault();
      state.activeFilters.keyword = DOM.keywordInput ? DOM.keywordInput.value : '';
      state.activeFilters.location = DOM.locationInput ? DOM.locationInput.value : '';
      S.addRecentSearch(state.activeFilters.keyword, state.activeFilters.location);
      renderRecentSearches();
      closeSuggestionsDropdown();
      applyFiltersFromAPI();
    });

    DOM.workModelSelect?.addEventListener('change', (e) => {
      state.activeFilters.workModel = e.target.value;
      applyFiltersFromAPI();
    });

    DOM.employmentTypeSelect?.addEventListener('change', (e) => {
      state.activeFilters.jobType = e.target.value;
      applyFiltersFromAPI();
    });

    DOM.departmentSelect?.addEventListener('change', (e) => {
      state.activeFilters.department = e.target.value;
      applyFiltersFromAPI();
    });

    DOM.experienceSelect?.addEventListener('change', (e) => {
      state.activeFilters.experience = e.target.value;
      applyFiltersFromAPI();
    });

    DOM.salarySelect?.addEventListener('change', (e) => {
      state.activeFilters.minSalary = Number(e.target.value);
      applyFiltersFromAPI();
    });

    DOM.datePostedSelect?.addEventListener('change', (e) => {
      state.activeFilters.datePosted = e.target.value;
      applyFiltersFromAPI();
    });

    DOM.savedOnlyCheckbox?.addEventListener('change', (e) => {
      state.activeFilters.savedOnly = e.target.checked;
      applyFiltersFromAPI();
    });

    DOM.includeExpiredCheckbox?.addEventListener('change', (e) => {
      state.activeFilters.includeExpired = e.target.checked;
      applyFiltersFromAPI();
    });

    DOM.skillsCloud?.addEventListener('click', (e) => {
      const chip = e.target.closest('.skill-filter-chip');
      if (!chip) return;
      const skill = chip.dataset.skill || '';
      state.activeFilters.skill = state.activeFilters.skill.toLowerCase() === skill.toLowerCase() ? '' : skill;
      applyFiltersFromAPI();
    });

    const handleSortChange = (e) => {
      state.sortBy = e.target.value;
      if (DOM.sortSelect && DOM.sortSelect.value !== state.sortBy) DOM.sortSelect.value = state.sortBy;
      if (DOM.mobileSortMirror && DOM.mobileSortMirror.value !== state.sortBy) DOM.mobileSortMirror.value = state.sortBy;
      applyFiltersFromAPI();
    };
    DOM.sortSelect?.addEventListener('change', handleSortChange);
    DOM.mobileSortMirror?.addEventListener('change', handleSortChange);

    DOM.quickPillsWrap?.addEventListener('click', (e) => {
      const btn = e.target.closest('.pill-btn');
      if (!btn) return;
      const mode = btn.dataset.pill;
      if (mode === 'all') {
        resetAllFilters();
        return;
      }
      if (mode === 'remote') {
        state.activeFilters.workModel = state.activeFilters.workModel === 'Remote' ? '' : 'Remote';
        if (DOM.workModelSelect) DOM.workModelSelect.value = state.activeFilters.workModel;
      } else if (mode === 'saved') {
        state.activeFilters.savedOnly = !state.activeFilters.savedOnly;
        if (DOM.savedOnlyCheckbox) DOM.savedOnlyCheckbox.checked = state.activeFilters.savedOnly;
      } else if (mode === 'salary180') {
        state.activeFilters.minSalary = state.activeFilters.minSalary === 180000 ? 0 : 180000;
        if (DOM.salarySelect) DOM.salarySelect.value = String(state.activeFilters.minSalary);
      } else {
        state.activeFilters.department = state.activeFilters.department.toLowerCase() === mode.toLowerCase() ? '' : mode;
        if (DOM.departmentSelect) DOM.departmentSelect.value = state.activeFilters.department;
      }
      applyFiltersFromAPI();
    });

    function openMobileFilters() {
      if (!DOM.filtersSidebar) return;
      DOM.filtersSidebar.classList.add('mobile-open');
      DOM.filtersBackdrop?.classList.add('active');
      DOM.mobileFiltersBtn?.setAttribute('aria-expanded', 'true');
      const labelEl = document.getElementById('mobile-filters-btn-label');
      if (labelEl) labelEl.textContent = 'Hide Filters';
      document.body.style.overflow = 'hidden';
      DOM.closeFiltersMobileBtn?.focus();
    }

    function closeMobileFilters(restoreFocus = true) {
      if (!DOM.filtersSidebar || !DOM.filtersSidebar.classList.contains('mobile-open')) return;
      DOM.filtersSidebar.classList.remove('mobile-open');
      DOM.filtersBackdrop?.classList.remove('active');
      DOM.mobileFiltersBtn?.setAttribute('aria-expanded', 'false');
      const labelEl = document.getElementById('mobile-filters-btn-label');
      if (labelEl) labelEl.textContent = 'Filters';
      document.body.style.overflow = '';
      if (restoreFocus) DOM.mobileFiltersBtn?.focus();
    }

    DOM.mobileFiltersBtn?.addEventListener('click', () => {
      if (DOM.filtersSidebar?.classList.contains('mobile-open')) {
        closeMobileFilters(true);
      } else {
        openMobileFilters();
      }
    });
    DOM.closeFiltersMobileBtn?.addEventListener('click', () => closeMobileFilters(true));
    DOM.applyFiltersMobileBtn?.addEventListener('click', () => closeMobileFilters(true));
    DOM.filtersBackdrop?.addEventListener('click', () => closeMobileFilters(true));

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && DOM.filtersSidebar?.classList.contains('mobile-open')) {
        closeMobileFilters(true);
      }
    });

    window.addEventListener('resize', () => {
      if (window.innerWidth > 1024 && DOM.filtersSidebar?.classList.contains('mobile-open')) {
        closeMobileFilters(false);
      }
    });

    document.getElementById('btn-sidebar-reset')?.addEventListener('click', resetAllFilters);
    document.getElementById('empty-state-reset-btn')?.addEventListener('click', resetAllFilters);
    DOM.retryFetchBtn?.addEventListener('click', loadCatalogAndFilter);

    DOM.refreshFeedBtn?.addEventListener('click', async () => {
      DOM.refreshFeedBtn.classList.add('spinning');
      await loadCatalogAndFilter();
      setTimeout(() => {
        DOM.refreshFeedBtn.classList.remove('spinning');
        S.showToast(`Feed refreshed (${state.catalogJobs.length} roles)`, 'success');
      }, 250);
    });

    DOM.simulateJobBtn?.addEventListener('click', triggerSimulatedLiveJob);
  }

  window.EMPLOYURA_LIVE = {
    resetAllFilters,
    triggerSimulatedLiveJob
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
