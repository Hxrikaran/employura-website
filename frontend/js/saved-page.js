/**
 * Employura Saved Jobs Page Controller (saved.html)
 * Backed by /api/saved-jobs endpoints.
 */
(function () {
  'use strict';

  const S = window.EMPLOYURA_SHARED;
  if (!S) return;

  let savedJobs = [];
  let currentDrawerJobId = null;

  const DOM = {
    list: document.getElementById('saved-jobs-list'),
    empty: document.getElementById('saved-empty-state'),
    authGate: document.getElementById('saved-auth-gate'),
    summary: document.getElementById('saved-summary-text'),
    clearAllBtn: document.getElementById('btn-clear-all-saved')
  };

  async function init() {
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

    DOM.clearAllBtn?.addEventListener('click', async () => {
      try {
        await S.apiRequest('/api/saved-jobs', { method: 'DELETE' });
        await S.hydrateAuthenticatedState();
        savedJobs = [];
        render();
        S.showToast('Cleared all saved jobs', 'info');
      } catch (err) {
        S.showToast(err.message, 'info');
      }
    });

    await loadSavedJobs();
  }

  async function loadSavedJobs() {
    if (!S.isAuthenticated()) {
      savedJobs = [];
      render();
      return;
    }

    try {
      const res = await S.apiRequest('/api/saved-jobs');
      savedJobs = Array.isArray(res.jobs) ? res.jobs : [];
      render();
    } catch (err) {
      if (err.status === 401) {
        savedJobs = [];
        render();
      } else {
        S.showToast(err.message || 'Could not load saved jobs', 'info');
      }
    }
  }

  function render() {
    if (!S.isAuthenticated()) {
      if (DOM.list) DOM.list.style.display = 'none';
      if (DOM.empty) DOM.empty.style.display = 'none';
      if (DOM.clearAllBtn) DOM.clearAllBtn.style.display = 'none';
      if (DOM.authGate) DOM.authGate.style.display = 'block';
      if (DOM.summary) DOM.summary.textContent = 'Sign in to access your saved job openings.';
      return;
    }

    if (DOM.authGate) DOM.authGate.style.display = 'none';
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
      const salaryText = S.formatSalaryBand(job.salaryMin, job.salaryMax);
      const workModel = job.workModel || 'Flexible';
      const workModelClass = workModel.toLowerCase().includes('remote')
        ? 'remote'
        : (workModel.toLowerCase().includes('hybrid') ? 'hybrid' : '');

      const card = document.createElement('article');
      card.className = `live-job-card ${expired ? 'is-expired' : ''}`;
      card.innerHTML = `
        <div class="card-top-row">
          <div class="card-identity">
            <div class="company-avatar-box" style="background:${S.escapeHtml(job.companyColor || '#122C51')}14; color:${S.escapeHtml(job.companyColor || '#122C51')}; border-color:${S.escapeHtml(job.companyColor || '#122C51')}30;" aria-hidden="true">
              ${S.escapeHtml(job.companyLogoText || (job.company || 'CO').substring(0, 2).toUpperCase())}
            </div>
            <div class="card-heading-block">
              <h2 class="card-job-title-heading">
                <button type="button" class="card-title-btn" data-action="details">${S.escapeHtml(job.title)}</button>
              </h2>
              <div class="card-company-line">
                <a href="${S.getCompanyProfileUrl(job.company)}" class="card-company-link">${S.escapeHtml(job.company)}</a>
                ${expired ? '<span class="badge-inline-status expired">Expired</span>' : ''}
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
          <span class="card-meta-item">${S.escapeHtml(job.location)}</span>
          <span class="work-model-badge ${workModelClass}">${S.escapeHtml(workModel)}</span>
          <span class="card-meta-item">${S.escapeHtml(job.jobType || 'Full-Time')}</span>
          ${job.experience ? `<span class="card-meta-item">${S.escapeHtml(job.experience)}</span>` : ''}
          <span class="card-meta-item">${S.escapeHtml(job.postedTime || 'Recently')}</span>
        </div>

        <p class="card-role-snippet">${S.escapeHtml(job.description || '')}</p>

        <div class="card-footer-row">
          <div class="card-skills-row">
            ${(job.skills || []).slice(0, 4).map(s => `<span class="skill-tag">${S.escapeHtml(s)}</span>`).join('')}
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
          try {
            await S.apiRequest(`/api/saved-jobs/${encodeURIComponent(job.id)}`, { method: 'DELETE' });
            await S.hydrateAuthenticatedState();
            savedJobs = savedJobs.filter(j => j.id !== job.id);
            render();
            S.showToast(`Removed ${S.escapeHtml(job.title)} from saved jobs`, 'info');
          } catch (err) {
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
