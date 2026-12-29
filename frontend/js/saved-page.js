/**
 * Employura Saved Jobs Page Controller (saved.html)
 * Backed by /api/saved-jobs endpoints.
 */
(function () {
  'use strict';

  const S = window.EMPLOYURA_SHARED;
  if (!S) return;

  let savedJobs = [];
  let isLoading = true;
  let loadError = '';
  let currentDrawerJobId = null;

  const DOM = {
    list: document.getElementById('saved-jobs-list'),
    empty: document.getElementById('saved-empty-state'),
    authGate: document.getElementById('saved-auth-gate'),
    errorBox: document.getElementById('saved-error-state'),
    errorMsg: document.getElementById('saved-error-message'),
    retryBtn: document.getElementById('btn-saved-retry'),
    summary: document.getElementById('saved-summary-text'),
    clearAllBtn: document.getElementById('btn-clear-all-saved')
  };

  async function init() {
    renderSkeletons();
    await S.initSharedHeader({
      onCurrencyChange: () => {
        render();
        if (currentDrawerJobId && document.getElementById('job-detail-drawer')?.classList.contains('open')) {
          const job = savedJobs.find(j => j.id === currentDrawerJobId);
          if (job) openDrawer(job);
        }
      },
      onAuthChange: () => loadSavedJobs()
    });

    DOM.clearAllBtn?.addEventListener('click', () => {
      if (savedJobs.length === 0) return;
      S.openConfirmModal({
        title: 'Clear all saved jobs?',
        message: `Remove all ${savedJobs.length} bookmarked opening${savedJobs.length === 1 ? '' : 's'} from your saved list?`,
        confirmLabel: 'Clear All Saved',
        cancelLabel: 'Keep Saved',
        destructive: true,
        onConfirm: async () => {
          await S.apiRequest('/api/saved-jobs', { method: 'DELETE' });
          await S.hydrateAuthenticatedState();
          savedJobs = [];
          render();
          S.showToast('Cleared all saved jobs', 'info');
        }
      });
    });

    DOM.retryBtn?.addEventListener('click', loadSavedJobs);

    await loadSavedJobs();
  }

  function renderSkeletons() {
    if (!DOM.list) return;
    DOM.list.style.display = 'flex';
    if (DOM.empty) DOM.empty.style.display = 'none';
    if (DOM.errorBox) DOM.errorBox.style.display = 'none';
    DOM.list.innerHTML = Array.from({ length: 2 }).map(() => `
      <div class="skeleton-card" aria-hidden="true">
        <div class="skeleton-line w-60"></div>
        <div class="skeleton-line w-40"></div>
        <div class="skeleton-line w-90"></div>
      </div>
    `).join('');
  }

  async function loadSavedJobs() {
    if (!S.isAuthenticated()) {
      isLoading = false;
      savedJobs = [];
      render();
      return;
    }

    isLoading = true;
    loadError = '';
    renderSkeletons();

    try {
      const res = await S.apiRequest('/api/saved-jobs');
      savedJobs = Array.isArray(res.jobs) ? res.jobs : [];
      isLoading = false;
      render();
    } catch (err) {
      isLoading = false;
      if (err.status === 401) {
        savedJobs = [];
        render();
      } else {
        loadError = err.message || 'Could not load saved jobs right now.';
        render();
      }
    }
  }

  function render() {
    if (!S.isAuthenticated()) {
      if (DOM.list) DOM.list.style.display = 'none';
      if (DOM.empty) DOM.empty.style.display = 'none';
      if (DOM.errorBox) DOM.errorBox.style.display = 'none';
      if (DOM.clearAllBtn) DOM.clearAllBtn.style.display = 'none';
      if (DOM.authGate) DOM.authGate.style.display = 'block';
      if (DOM.summary) DOM.summary.textContent = 'Sign in to access your saved job openings.';
      return;
    }

    if (DOM.authGate) DOM.authGate.style.display = 'none';

    if (isLoading) {
      renderSkeletons();
      return;
    }

    if (loadError) {
      if (DOM.list) DOM.list.style.display = 'none';
      if (DOM.empty) DOM.empty.style.display = 'none';
      if (DOM.clearAllBtn) DOM.clearAllBtn.style.display = 'none';
      if (DOM.errorBox) DOM.errorBox.style.display = 'block';
      if (DOM.errorMsg) DOM.errorMsg.textContent = loadError;
      if (DOM.summary) DOM.summary.textContent = 'Unable to load your saved jobs.';
      return;
    }

    if (DOM.errorBox) DOM.errorBox.style.display = 'none';
    const appliedIds = S.getAppliedJobIds();

    if (DOM.summary) {
      DOM.summary.textContent = savedJobs.length === 0
        ? 'You have no saved openings right now.'
        : `${savedJobs.length} saved role${savedJobs.length === 1 ? '' : 's'} ready for review.`;
    }
    if (DOM.clearAllBtn) {
      DOM.clearAllBtn.style.display = savedJobs.length > 0 ? 'inline-flex' : 'none';
    }

    if (savedJobs.length === 0) {
      if (DOM.list) DOM.list.style.display = 'none';
      if (DOM.empty) DOM.empty.style.display = 'block';
      return;
    }

    if (DOM.empty) DOM.empty.style.display = 'none';
    if (!DOM.list) return;

    DOM.list.style.display = 'flex';
    DOM.list.innerHTML = '';
    const frag = document.createDocumentFragment();

    savedJobs.forEach(job => {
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
      card.className = `live-job-card saved-job-card ${expired ? 'is-expired' : ''}`;
      card.innerHTML = `
        <div class="card-top-row">
          <div class="card-identity">
            <div class="company-avatar-box" style="${S.getCompanyAvatarStyle(job.companyColor)}" aria-hidden="true">
              ${S.escapeHtml(job.companyLogoText || (job.company || 'CO').substring(0, 2).toUpperCase())}
            </div>
            <div class="card-heading-block">
              <h2 class="card-job-title-heading">
                <button type="button" class="card-title-btn" data-action="details">${S.escapeHtml(job.title)}</button>
              </h2>
              <div class="card-company-line">
                <a href="${S.getCompanyProfileUrl(job.company)}" class="card-company-link">${S.escapeHtml(job.company)}</a>
                ${verifiedCompany ? '<span class="badge-inline-status verified">Verified Company</span>' : ''}
                ${expired ? '<span class="badge-inline-status expired">Expired</span>' : ''}
                ${!expired && freshness.isFresh ? `<span class="badge-inline-status new-role">${S.escapeHtml(freshness.badge)}</span>` : ''}
                ${isApplied ? '<span class="badge-inline-status applied">Applied</span>' : ''}
              </div>
            </div>
          </div>
          <div class="card-right-cluster">
            <span class="card-salary-value">${S.escapeHtml(salaryText)}</span>
            <button type="button" class="btn-card-details" data-action="remove" aria-label="Remove ${S.escapeHtml(job.title)} from saved jobs">
              Remove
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
            ${shownSkills.map(s => `<span class="skill-tag">${S.escapeHtml(s)}</span>`).join('')}
            ${extraSkills > 0 ? `<span class="skill-tag skill-tag-count">+${extraSkills}</span>` : ''}
          </div>
          <div class="card-action-btns">
            <button type="button" class="btn-card-details" data-action="details">View details</button>
            <button type="button" class="btn-card-apply ${isApplied ? 'applied' : ''}" data-action="apply" ${expired ? 'disabled' : ''}>
              ${expired ? 'Closed' : (isApplied ? 'Applied' : 'Apply')}
            </button>
          </div>
        </div>
      `;

      card.addEventListener('click', async (e) => {
        if (e.target.closest('a.card-company-link')) return;
        const btn = e.target.closest('button');
        const action = btn ? btn.dataset.action : 'details';
        if (action === 'remove') {
          e.stopPropagation();
          if (btn.disabled) return;
          btn.disabled = true;
          btn.textContent = 'Removing...';
          try {
            await S.apiRequest(`/api/saved-jobs/${encodeURIComponent(job.id)}`, { method: 'DELETE' });
            await S.hydrateAuthenticatedState();
            savedJobs = savedJobs.filter(j => j.id !== job.id);
            render();
            S.showToast(`Removed ${S.escapeHtml(job.title)} from saved jobs`, 'info');
          } catch (err) {
            btn.disabled = false;
            btn.textContent = 'Remove';
            S.showToast(err.message, 'info');
          }
          return;
        }
        if (action === 'apply') {
          e.stopPropagation();
          if (!expired) S.openApplyModal(job, () => render());
          return;
        }
        openDrawer(job);
      });

      frag.appendChild(card);
    });

    DOM.list.appendChild(frag);
  }

  function openDrawer(job) {
    currentDrawerJobId = job.id;
    S.openJobDrawer(job, {
      allJobs: savedJobs,
      onSaveToggle: () => loadSavedJobs(),
      onApplied: () => render()
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
