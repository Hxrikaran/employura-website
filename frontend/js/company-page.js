/**
 * Employura Company Directory & Profile Page Controller (company.html)
 * Backed by /api/companies and /api/companies/:name.
 */
(function () {
  'use strict';

  const S = window.EMPLOYURA_SHARED;
  if (!S) return;

  const DOM = {
    title: document.getElementById('company-page-title'),
    subtitle: document.getElementById('company-page-subtitle'),
    backBtn: document.getElementById('btn-company-back'),
    root: document.getElementById('company-content-root')
  };

  let activeCompanyData = null;
  let activeDrawerJobId = null;

  async function init() {
    await Promise.all([
      S.initSharedHeader({
        onCurrencyChange: () => {
          if (activeCompanyData) renderCompanyProfile(activeCompanyData);
          if (activeDrawerJobId && document.getElementById('job-detail-drawer')?.classList.contains('open')) {
            const job = activeCompanyData?.jobs?.find(j => j.id === activeDrawerJobId);
            if (job) openDrawer(job);
          }
        },
        onAuthChange: () => loadView()
      }),
      loadView()
    ]);
    if (activeCompanyData) renderCompanyProfile(activeCompanyData);
  }

  async function loadView() {
    const params = new URLSearchParams(window.location.search);
    const companyName = (params.get('name') || '').trim();

    if (!companyName) {
      await loadDirectory();
    } else {
      await loadCompany(companyName);
    }
  }

  async function loadDirectory() {
    if (DOM.title) DOM.title.textContent = 'Hiring Companies';
    if (DOM.subtitle) DOM.subtitle.textContent = 'Select a company to view its open roles and hiring details.';
    if (DOM.backBtn) {
      DOM.backBtn.href = 'index.html';
      DOM.backBtn.textContent = 'All Open Jobs';
    }

    try {
      const res = await S.apiRequest('/api/companies');
      const companies = res.companies || [];
      if (companies.length === 0) {
        DOM.root.innerHTML = `
          <div class="empty-results-box">
            <h2 class="empty-title">No companies found</h2>
            <p class="empty-desc">There are currently no active company listings in the database.</p>
            <a href="index.html" class="btn-empty-reset">Browse Jobs</a>
          </div>
        `;
        return;
      }

      DOM.root.innerHTML = `
        <div class="company-directory-grid">
          ${companies.map(c => `
            <a href="${S.getCompanyProfileUrl(c.name)}" class="company-directory-card">
              <div style="display:flex; align-items:center; gap:12px;">
                <div class="company-avatar-box" style="background:${S.escapeHtml(c.color)}14; color:${S.escapeHtml(c.color)}; border-color:${S.escapeHtml(c.color)}30;">
                  ${S.escapeHtml(c.logoText)}
                </div>
                <div>
                  <div style="font-weight:700; font-size:1.02rem; color:var(--color-text-primary);">${S.escapeHtml(c.name)}</div>
                  <div style="font-size:0.84rem; color:var(--color-text-secondary);">${c.openRoles} open role${c.openRoles === 1 ? '' : 's'}</div>
                </div>
              </div>
              <div style="font-size:0.84rem; color:var(--color-text-secondary);">
                ${S.escapeHtml((c.departments || []).join(', '))}
              </div>
              <div style="font-size:0.82rem; color:var(--color-text-muted);">
                ${S.escapeHtml((c.locations || []).slice(0, 2).join(' • '))}
              </div>
            </a>
          `).join('')}
        </div>
      `;
    } catch (err) {
      DOM.root.innerHTML = `
        <div class="empty-results-box">
          <h2 class="empty-title">Unable to load companies</h2>
          <p class="empty-desc">${S.escapeHtml(err.message)}</p>
        </div>
      `;
    }
  }

  async function loadCompany(name) {
    if (DOM.backBtn) {
      DOM.backBtn.href = 'company.html';
      DOM.backBtn.textContent = 'All Companies';
    }

    try {
      const res = await S.apiRequest(`/api/companies/${encodeURIComponent(name)}`);
      activeCompanyData = res.company;
      renderCompanyProfile(activeCompanyData);
    } catch (err) {
      if (DOM.title) DOM.title.textContent = name;
      if (DOM.subtitle) DOM.subtitle.textContent = 'Company overview';
      DOM.root.innerHTML = `
        <div class="empty-results-box">
          <h2 class="empty-title">Company not found</h2>
          <p class="empty-desc">${S.escapeHtml(err.message)}</p>
          <a href="company.html" class="btn-empty-reset">View All Companies</a>
        </div>
      `;
    }
  }

  function renderCompanyProfile(company) {
    if (!company) return;
    if (DOM.title) DOM.title.textContent = company.name;
    if (DOM.subtitle) {
      DOM.subtitle.textContent = `${company.openRoles} active role${company.openRoles === 1 ? '' : 's'} derived from current job listings.`;
    }

    const savedIds = S.getSavedJobIds();
    const appliedIds = S.getAppliedJobIds();

    DOM.root.innerHTML = `
      <section class="profile-panel company-hero-card">
        <div class="company-identity-lg">
          <div class="company-avatar-lg" style="background:${S.escapeHtml(company.color)}14; color:${S.escapeHtml(company.color)}; border-color:${S.escapeHtml(company.color)}30;">
            ${S.escapeHtml(company.logoText)}
          </div>
          <div>
            <div style="display:flex; align-items:center; flex-wrap:wrap; gap:8px;">
              <h2 style="margin:0; font-size:1.35rem;">${S.escapeHtml(company.name)}</h2>
              ${company.verifiedCompany ? '<span class="badge-inline-status verified">Verified Company</span>' : ''}
            </div>
            <p style="margin:6px 0 0; font-size:0.92rem; color:var(--color-text-secondary);">
              Extended company bio is not stored separately in the job database; details below reflect active listings.
            </p>
          </div>
        </div>
      </section>

      <div class="company-facts-grid">
        <div class="company-fact-box">
          <div class="drawer-meta-label">Open Roles</div>
          <div class="drawer-meta-value">${company.openRoles}</div>
        </div>
        <div class="company-fact-box">
          <div class="drawer-meta-label">Locations</div>
          <div class="drawer-meta-value">${S.escapeHtml((company.locations || []).join(', ') || 'Not specified')}</div>
        </div>
        <div class="company-fact-box">
          <div class="drawer-meta-label">Work Models</div>
          <div class="drawer-meta-value">${S.escapeHtml((company.workModels || []).join(', ') || 'Flexible')}</div>
        </div>
        <div class="company-fact-box">
          <div class="drawer-meta-label">Departments</div>
          <div class="drawer-meta-value">${S.escapeHtml((company.departments || []).join(', ') || 'General')}</div>
        </div>
      </div>

      ${(company.perks && company.perks.length > 0) ? `
        <section class="profile-panel">
          <h3 class="profile-panel-title" style="margin-bottom:10px;">Benefits &amp; Perks Listed Across Roles</h3>
          <ul class="drawer-bullets-list" style="margin-bottom:0;">
            ${company.perks.slice(0, 8).map(p => `<li>${S.escapeHtml(p)}</li>`).join('')}
          </ul>
        </section>
      ` : ''}

      <h3 style="margin:0 0 12px;">Open Roles at ${S.escapeHtml(company.name)}</h3>
      <div class="live-jobs-list" id="company-jobs-list"></div>
    `;

    const jobsListEl = document.getElementById('company-jobs-list');
    (company.jobs || []).forEach(job => {
      const isSaved = savedIds.has(job.id);
      const isApplied = appliedIds.has(job.id);
      const expired = S.isJobExpired(job);
      const salaryText = S.formatSalaryBand(job.salaryMin, job.salaryMax);

      const card = document.createElement('article');
      card.className = `live-job-card ${expired ? 'is-expired' : ''}`;
      card.innerHTML = `
        <div class="card-top-row">
          <div class="card-heading-block">
            <h4 class="card-job-title-heading">
              <button type="button" class="card-title-btn" data-action="details">${S.escapeHtml(job.title)}</button>
            </h4>
            <div class="card-company-line">
              <span>${S.escapeHtml(job.location)}</span>
              <span class="work-model-badge">${S.escapeHtml(job.workModel || 'Flexible')}</span>
              ${expired ? '<span class="badge-inline-status expired">Expired</span>' : ''}
              ${isApplied ? '<span class="badge-inline-status applied">Applied</span>' : ''}
            </div>
          </div>
          <div class="card-right-cluster">
            <span class="card-salary-value">${S.escapeHtml(salaryText)}</span>
            <button type="button" class="btn-card-bookmark ${isSaved ? 'bookmarked' : ''}" data-action="save" aria-pressed="${isSaved}" aria-label="Save ${S.escapeHtml(job.title)}">
              <svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" fill="${isSaved ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2.1" aria-hidden="true">
                <path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"></path>
              </svg>
            </button>
          </div>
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
        const btn = e.target.closest('button');
        const action = btn ? btn.dataset.action : 'details';
        if (action === 'save') {
          e.stopPropagation();
          try {
            const savedNow = await S.toggleSavedJob(job.id);
            if (savedNow === null) return;
            renderCompanyProfile(activeCompanyData);
          } catch (err) {
            S.showToast(err.message, 'info');
          }
          return;
        }
        if (action === 'apply') {
          e.stopPropagation();
          if (!expired) S.openApplyModal(job, () => renderCompanyProfile(activeCompanyData));
          return;
        }
        openDrawer(job);
      });

      jobsListEl.appendChild(card);
    });
  }

  function openDrawer(job) {
    activeDrawerJobId = job.id;
    S.openJobDrawer(job, {
      allJobs: activeCompanyData?.jobs || [],
      onSaveToggle: () => renderCompanyProfile(activeCompanyData),
      onApplied: () => renderCompanyProfile(activeCompanyData)
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
