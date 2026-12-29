/**
 * Employura My Applications Page Controller (applications.html)
 * Backed by /api/applications endpoints with tracking timeline.
 */
(function () {
  'use strict';

  const S = window.EMPLOYURA_SHARED;
  if (!S) return;

  let applications = [];
  let activeStatus = 'All';
  let isLoading = true;
  let loadError = '';

  const STATUS_CLASSES = {
    'Applied': 'app-status-applied',
    'In Review': 'app-status-review',
    'Interview': 'app-status-interview',
    'Offer': 'app-status-offer',
    'Rejected': 'app-status-rejected'
  };

  const PIPELINE_STAGES = ['Applied', 'In Review', 'Interview', 'Offer'];

  const DOM = {
    tabsBar: document.getElementById('status-tabs-bar'),
    list: document.getElementById('applications-list'),
    empty: document.getElementById('applications-empty-state'),
    authGate: document.getElementById('applications-auth-gate'),
    errorBox: document.getElementById('applications-error-state'),
    errorMsg: document.getElementById('applications-error-message'),
    retryBtn: document.getElementById('btn-applications-retry')
  };

  async function init() {
    renderSkeletons();
    bindEvents();

    await S.initSharedHeader({
      onCurrencyChange: () => render(),
      onAuthChange: () => loadApplications()
    });

    await loadApplications();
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
        <div class="skeleton-line w-75"></div>
      </div>
    `).join('');
  }

  function selectTab(btn) {
    if (!btn || !DOM.tabsBar) return;
    activeStatus = btn.dataset.status || 'All';
    DOM.tabsBar.querySelectorAll('.status-tab-btn').forEach(tab => {
      const isAct = tab === btn;
      tab.classList.toggle('active', isAct);
      tab.setAttribute('aria-selected', isAct ? 'true' : 'false');
      tab.setAttribute('tabindex', isAct ? '0' : '-1');
    });
    render();
  }

  function bindEvents() {
    DOM.tabsBar?.addEventListener('click', (e) => {
      const btn = e.target.closest('.status-tab-btn');
      if (btn) selectTab(btn);
    });

    DOM.tabsBar?.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const tabs = [...DOM.tabsBar.querySelectorAll('.status-tab-btn')];
      const currentIdx = tabs.indexOf(document.activeElement);
      if (currentIdx === -1 || tabs.length === 0) return;
      e.preventDefault();
      const nextIdx = e.key === 'ArrowRight'
        ? (currentIdx + 1) % tabs.length
        : (currentIdx - 1 + tabs.length) % tabs.length;
      selectTab(tabs[nextIdx]);
      tabs[nextIdx].focus();
    });

    DOM.retryBtn?.addEventListener('click', loadApplications);
  }

  async function loadApplications() {
    if (!S.isAuthenticated()) {
      isLoading = false;
      applications = [];
      render();
      return;
    }

    isLoading = true;
    loadError = '';
    renderSkeletons();

    try {
      const res = await S.apiRequest('/api/applications');
      applications = Array.isArray(res.applications) ? res.applications : [];
      isLoading = false;
      render();
    } catch (err) {
      isLoading = false;
      if (err.status === 401) {
        applications = [];
        render();
      } else {
        loadError = err.message || 'Could not load applications right now.';
        render();
      }
    }
  }

  function buildTimelineHtml(status) {
    if (status === 'Rejected') {
      return `
        <div class="app-timeline" aria-label="Application status timeline">
          <span class="timeline-step completed"><span class="timeline-step-dot">&#10003;</span> Applied</span>
          <span class="timeline-connector done" aria-hidden="true"></span>
          <span class="timeline-step rejected"><span class="timeline-step-dot">&times;</span> Not Selected</span>
        </div>
      `;
    }

    const currentIdx = PIPELINE_STAGES.indexOf(status);
    return `
      <div class="app-timeline" aria-label="Application status timeline">
        ${PIPELINE_STAGES.map((stage, idx) => {
          const isDone = idx < currentIdx || (status === 'Offer' && idx === currentIdx);
          const isCurrent = idx === currentIdx && status !== 'Offer';
          const cls = isDone ? 'completed' : (isCurrent ? 'current' : '');
          const connector = idx < PIPELINE_STAGES.length - 1
            ? `<span class="timeline-connector ${idx < currentIdx ? 'done' : ''}" aria-hidden="true"></span>`
            : '';
          return `
            <span class="timeline-step ${cls}">
              <span class="timeline-step-dot">${isDone ? '&#10003;' : (idx + 1)}</span>
              ${S.escapeHtml(stage)}
            </span>
            ${connector}
          `;
        }).join('')}
      </div>
    `;
  }

  function render() {
    if (!S.isAuthenticated()) {
      if (DOM.tabsBar) DOM.tabsBar.style.display = 'none';
      if (DOM.list) DOM.list.style.display = 'none';
      if (DOM.empty) DOM.empty.style.display = 'none';
      if (DOM.errorBox) DOM.errorBox.style.display = 'none';
      if (DOM.authGate) DOM.authGate.style.display = 'block';
      return;
    }

    if (DOM.authGate) DOM.authGate.style.display = 'none';
    if (DOM.tabsBar) DOM.tabsBar.style.display = 'flex';

    if (isLoading) {
      renderSkeletons();
      return;
    }

    if (loadError) {
      if (DOM.list) DOM.list.style.display = 'none';
      if (DOM.empty) DOM.empty.style.display = 'none';
      if (DOM.errorBox) DOM.errorBox.style.display = 'block';
      if (DOM.errorMsg) DOM.errorMsg.textContent = loadError;
      return;
    }

    if (DOM.errorBox) DOM.errorBox.style.display = 'none';

    const counts = {
      All: applications.length,
      Applied: applications.filter(a => a.status === 'Applied').length,
      'In Review': applications.filter(a => a.status === 'In Review').length,
      Interview: applications.filter(a => a.status === 'Interview').length,
      Offer: applications.filter(a => a.status === 'Offer').length,
      Rejected: applications.filter(a => a.status === 'Rejected').length
    };

    const mapIds = {
      All: 'count-all',
      Applied: 'count-applied',
      'In Review': 'count-review',
      Interview: 'count-interview',
      Offer: 'count-offer',
      Rejected: 'count-rejected'
    };

    Object.entries(mapIds).forEach(([status, elId]) => {
      const el = document.getElementById(elId);
      if (el) el.textContent = String(counts[status] || 0);
    });

    const filtered = activeStatus === 'All'
      ? applications
      : applications.filter(a => a.status === activeStatus);

    if (filtered.length === 0) {
      if (DOM.list) DOM.list.style.display = 'none';
      if (DOM.empty) {
        DOM.empty.style.display = 'block';
        const emptyTitle = DOM.empty.querySelector('.empty-title');
        const emptyDesc = DOM.empty.querySelector('.empty-desc');
        if (applications.length === 0) {
          if (emptyTitle) emptyTitle.textContent = 'No applications yet';
          if (emptyDesc) emptyDesc.textContent = 'When you apply for roles on Employura, your submissions and hiring stage progress will appear here.';
        } else {
          if (emptyTitle) emptyTitle.textContent = `No applications in "${activeStatus}"`;
          if (emptyDesc) emptyDesc.textContent = 'Try switching to another status tab above or browse open roles to apply.';
        }
      }
      return;
    }

    if (DOM.empty) DOM.empty.style.display = 'none';
    if (!DOM.list) return;

    DOM.list.style.display = 'flex';
    DOM.list.innerHTML = '';

    filtered.forEach(app => {
      const badgeClass = STATUS_CLASSES[app.status] || 'app-status-applied';
      const card = document.createElement('article');
      card.className = 'application-card';

      const salaryHtml = (app.salaryMin || app.salaryMax)
        ? `<span>${S.escapeHtml(S.formatSalaryBand(app.salaryMin, app.salaryMax))}</span>`
        : '';

      card.innerHTML = `
        <div class="application-main">
          <div class="application-header-row">
            <h2 class="application-role">${S.escapeHtml(app.role)}</h2>
            <span class="app-status-badge ${badgeClass}">${S.escapeHtml(app.status)}</span>
          </div>
          <div class="application-meta">
            <a href="${S.getCompanyProfileUrl(app.company)}" class="card-company-link">${S.escapeHtml(app.company)}</a>
            ${app.location ? `<span>${S.escapeHtml(app.location)}</span>` : ''}
            ${salaryHtml}
            <span>Applied: ${S.escapeHtml(app.date || 'Recently')}</span>
          </div>
          ${app.statusDetail ? `<div class="application-detail-note">Note: ${S.escapeHtml(app.statusDetail)}</div>` : ''}
          ${app.interviewer ? `<div class="application-detail-note">Hiring Contact: ${S.escapeHtml(app.interviewer)}</div>` : ''}
        </div>

        <div class="application-actions">
          ${app.jobId ? `<button type="button" class="btn-card-details" data-action="view-job">View Role</button>` : ''}
          <button type="button" class="btn-danger-outline" data-action="withdraw">Withdraw</button>
        </div>

        ${buildTimelineHtml(app.status)}
      `;

      card.querySelector('[data-action="view-job"]')?.addEventListener('click', async (e) => {
        const viewBtn = e.currentTarget;
        if (viewBtn.disabled) return;
        viewBtn.disabled = true;
        viewBtn.textContent = 'Opening...';
        try {
          const job = await S.fetchJobById(app.jobId);
          S.openJobDrawer(job, { onApplied: () => loadApplications() });
        } catch (err) {
          S.showToast(err.message || 'Job listing is no longer available', 'info');
        } finally {
          viewBtn.disabled = false;
          viewBtn.textContent = 'View Role';
        }
      });

      card.querySelector('[data-action="withdraw"]')?.addEventListener('click', () => {
        S.openConfirmModal({
          title: 'Withdraw application?',
          message: `Withdraw your application for ${app.role} at ${app.company}? This action cannot be undone.`,
          confirmLabel: 'Withdraw Application',
          cancelLabel: 'Keep Application',
          destructive: true,
          onConfirm: async () => {
            await S.apiRequest(`/api/applications/${encodeURIComponent(app.id)}`, { method: 'DELETE' });
            await S.hydrateAuthenticatedState();
            applications = applications.filter(a => a.id !== app.id);
            render();
            S.showToast(`Withdrew application for ${S.escapeHtml(app.role)}`, 'info');
          }
        });
      });

      DOM.list.appendChild(card);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
