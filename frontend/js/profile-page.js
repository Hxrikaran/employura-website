/**
 * Employura Candidate Profile Page Controller (profile.html)
 * Backed by /api/profile endpoints.
 */
(function () {
  'use strict';

  const S = window.EMPLOYURA_SHARED;
  if (!S) return;

  let profile = null;
  let completion = null;

  const DOM = {
    authGate: document.getElementById('profile-auth-gate'),
    loading: document.getElementById('profile-loading-skeleton'),
    errorBox: document.getElementById('profile-error-state'),
    errorMsg: document.getElementById('profile-error-message'),
    retryBtn: document.getElementById('btn-profile-retry'),
    workspace: document.getElementById('profile-workspace')
  };

  async function init() {
    bindEvents();
    await S.initSharedHeader({
      onAuthChange: () => loadProfile()
    });
    await loadProfile();
  }

  function setFieldError(inputId, errId, msg) {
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

  async function setButtonSaving(btn, isSaving, savingLabel, defaultLabel) {
    if (!btn) return;
    btn.disabled = isSaving;
    btn.textContent = isSaving ? savingLabel : defaultLabel;
  }

  async function loadProfile() {
    if (!S.isAuthenticated()) {
      if (DOM.loading) DOM.loading.style.display = 'none';
      if (DOM.errorBox) DOM.errorBox.style.display = 'none';
      if (DOM.authGate) DOM.authGate.style.display = 'block';
      if (DOM.workspace) DOM.workspace.style.display = 'none';
      return;
    }

    if (DOM.authGate) DOM.authGate.style.display = 'none';
    if (DOM.errorBox) DOM.errorBox.style.display = 'none';
    if (DOM.workspace) DOM.workspace.style.display = 'none';
    if (DOM.loading) DOM.loading.style.display = 'grid';

    try {
      const res = await S.apiRequest('/api/profile');
      profile = res.profile;
      completion = res.completion;
      if (DOM.loading) DOM.loading.style.display = 'none';
      if (DOM.workspace) DOM.workspace.style.display = 'grid';
      populatePersonalForm();
      renderAll();
    } catch (err) {
      if (DOM.loading) DOM.loading.style.display = 'none';
      if (err.status === 401) {
        if (DOM.authGate) DOM.authGate.style.display = 'block';
        if (DOM.workspace) DOM.workspace.style.display = 'none';
      } else {
        if (DOM.errorBox) DOM.errorBox.style.display = 'block';
        if (DOM.errorMsg) DOM.errorMsg.textContent = err.message || 'Unable to load profile details.';
      }
    }
  }

  async function saveProfileToServer(successMsg) {
    const res = await S.apiRequest('/api/profile', {
      method: 'PUT',
      body: JSON.stringify(profile)
    });
    profile = res.profile;
    completion = res.completion;
    await S.hydrateAuthenticatedState();
    renderAll();
    if (successMsg) S.showToast(successMsg, 'success');
  }

  function populatePersonalForm() {
    if (!profile) return;
    document.getElementById('prof-fullname').value = profile.fullName || '';
    document.getElementById('prof-headline').value = profile.headline || '';
    document.getElementById('prof-email').value = profile.email || '';
    document.getElementById('prof-location').value = profile.location || '';
    document.getElementById('prof-portfolio').value = profile.portfolioUrl || '';
    document.getElementById('prof-summary').value = profile.summary || '';
    document.getElementById('prof-resume-url').value = (profile.resume && profile.resume.url) || '';
  }

  function renderAll() {
    renderCompletion();
    renderSkills();
    renderExperience();
    renderEducation();
    renderResume();
  }

  function renderCompletion() {
    if (!completion) return;
    const pctEl = document.getElementById('completion-percent');
    const fillEl = document.getElementById('completion-fill');
    const barEl = document.getElementById('completion-progressbar');
    const listEl = document.getElementById('completion-checklist');
    const toggleBtn = document.getElementById('btn-completion-toggle');
    const toggleLabel = document.getElementById('completion-toggle-label');

    if (pctEl) pctEl.textContent = `${completion.percent}%`;
    if (fillEl) fillEl.style.width = `${completion.percent}%`;
    if (barEl) barEl.setAttribute('aria-valuenow', String(completion.percent));
    if (toggleLabel && listEl) {
      const isOpen = listEl.classList.contains('is-open');
      toggleLabel.textContent = isOpen
        ? `Hide checklist (${completion.completed}/${completion.total} complete)`
        : `Show checklist (${completion.completed}/${completion.total} complete)`;
      if (toggleBtn) toggleBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    }

    if (listEl) {
      listEl.innerHTML = completion.checks.map(c => `
        <li class="${c.done ? 'done' : ''}">
          <span aria-hidden="true">${c.done ? '&#10003;' : '&#9675;'}</span>
          <span>${S.escapeHtml(c.label)}</span>
        </li>
      `).join('');
    }
  }

  function renderSkills() {
    const list = document.getElementById('profile-skills-list');
    if (!list || !profile) return;
    if (!profile.skills || profile.skills.length === 0) {
      list.innerHTML = '<p class="profile-empty-hint">No skills added yet. Add skills to receive personalized job recommendations.</p>';
      return;
    }
    list.innerHTML = profile.skills.map((skill, idx) => `
      <span class="profile-skill-pill">
        <span>${S.escapeHtml(skill)}</span>
        <button type="button" data-idx="${idx}" aria-label="Remove ${S.escapeHtml(skill)}">&times;</button>
      </span>
    `).join('');
  }

  function renderExperience() {
    const list = document.getElementById('profile-experience-list');
    if (!list || !profile) return;
    if (!profile.experience || profile.experience.length === 0) {
      list.innerHTML = '<p class="profile-empty-hint">No work experience added yet.</p>';
      return;
    }
    list.innerHTML = profile.experience.map((item, idx) => `
      <div class="profile-entry-row">
        <div class="profile-entry-main">
          <div class="profile-entry-title">${S.escapeHtml(item.role)}</div>
          <div class="profile-entry-meta">${S.escapeHtml(item.company)}${item.period ? ` &bull; ${S.escapeHtml(item.period)}` : ''}</div>
          ${item.summary ? `<div class="profile-entry-summary">${S.escapeHtml(item.summary)}</div>` : ''}
        </div>
        <button type="button" class="btn-card-details" data-remove-exp="${idx}">Remove</button>
      </div>
    `).join('');
  }

  function renderEducation() {
    const list = document.getElementById('profile-education-list');
    if (!list || !profile) return;
    if (!profile.education || profile.education.length === 0) {
      list.innerHTML = '<p class="profile-empty-hint">No education entries added yet.</p>';
      return;
    }
    list.innerHTML = profile.education.map((item, idx) => `
      <div class="profile-entry-row">
        <div class="profile-entry-main">
          <div class="profile-entry-title">${S.escapeHtml(item.degree)}</div>
          <div class="profile-entry-meta">${S.escapeHtml(item.institution)}${item.year ? ` &bull; Class of ${S.escapeHtml(item.year)}` : ''}</div>
        </div>
        <button type="button" class="btn-card-details" data-remove-edu="${idx}">Remove</button>
      </div>
    `).join('');
  }

  function renderResume() {
    const box = document.getElementById('resume-current-box');
    if (!box || !profile) return;
    const r = profile.resume || {};
    if (!r.fileName && !r.url) {
      box.innerHTML = '<p class="profile-empty-hint">No resume attached yet.</p>';
      return;
    }
    box.innerHTML = `
      <div class="profile-entry-row">
        <div class="profile-entry-main">
          ${r.fileName ? `<div class="profile-entry-title">${S.escapeHtml(r.fileName)}</div>` : ''}
          <div class="profile-entry-meta">
            ${r.fileSize ? `${S.escapeHtml(r.fileSize)} &bull; ` : ''}${r.updatedAt ? `Updated ${S.escapeHtml(r.updatedAt)}` : ''}
          </div>
          ${r.url ? `<div class="profile-entry-link"><a href="${S.escapeHtml(r.url)}" class="inline-text-link" target="_blank" rel="noopener noreferrer">${S.escapeHtml(r.url)}</a></div>` : ''}
        </div>
        <button type="button" class="btn-card-details" id="btn-clear-resume">Remove</button>
      </div>
    `;
    document.getElementById('btn-clear-resume')?.addEventListener('click', async (e) => {
      const clearBtn = e.currentTarget;
      if (clearBtn.disabled) return;
      clearBtn.disabled = true;
      clearBtn.textContent = 'Removing...';
      try {
        profile.resume = { fileName: '', fileSize: '', updatedAt: '', url: '' };
        document.getElementById('prof-resume-url').value = '';
        await saveProfileToServer('Resume removed');
      } catch (err) {
        clearBtn.disabled = false;
        clearBtn.textContent = 'Remove';
        S.showToast(err.message, 'info');
      }
    });
  }

  function bindEvents() {
    DOM.retryBtn?.addEventListener('click', loadProfile);

    const jumpLinks = Array.from(document.querySelectorAll('.profile-jump-link'));
    const setActiveJumpTab = (targetHash) => {
      jumpLinks.forEach((link) => {
        const isMatch = link.getAttribute('href') === targetHash;
        link.classList.toggle('active', isMatch);
      });
    };
    jumpLinks.forEach((link) => {
      link.addEventListener('click', () => {
        setActiveJumpTab(link.getAttribute('href'));
      });
    });

    if (typeof window !== 'undefined' && typeof window.IntersectionObserver === 'function' && jumpLinks.length > 0) {
      const sectionObserver = new window.IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const heading = entry.target.querySelector('.profile-panel-title[id]');
            if (heading) setActiveJumpTab(`#${heading.id}`);
          }
        });
      }, { rootMargin: '-22% 0px -65% 0px', threshold: 0 });
      document.querySelectorAll('.profile-panel').forEach((panel) => sectionObserver.observe(panel));
    }

    document.getElementById('btn-completion-toggle')?.addEventListener('click', () => {
      const listEl = document.getElementById('completion-checklist');
      const toggleBtn = document.getElementById('btn-completion-toggle');
      const toggleLabel = document.getElementById('completion-toggle-label');
      if (!listEl || !toggleBtn) return;
      const isOpen = listEl.classList.toggle('is-open');
      toggleBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
      if (toggleLabel && completion) {
        toggleLabel.textContent = isOpen
          ? `Hide checklist (${completion.completed}/${completion.total} complete)`
          : `Show checklist (${completion.completed}/${completion.total} complete)`;
      }
    });

    [
      ['prof-fullname', 'prof-fullname-err'],
      ['prof-email', 'prof-email-err'],
      ['prof-portfolio', 'prof-portfolio-err'],
      ['prof-new-skill', 'prof-skill-err'],
      ['exp-role', 'exp-role-err'],
      ['exp-company', 'exp-company-err'],
      ['edu-degree', 'edu-degree-err'],
      ['edu-school', 'edu-school-err'],
      ['prof-resume-url', 'prof-resume-url-err']
    ].forEach(([inputId, errId]) => {
      document.getElementById(inputId)?.addEventListener('input', () => setFieldError(inputId, errId, ''));
    });

    document.getElementById('profile-personal-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!profile) return;
      const fullNameEl = document.getElementById('prof-fullname');
      const emailEl = document.getElementById('prof-email');
      const portfolioEl = document.getElementById('prof-portfolio');
      const submitBtn = document.getElementById('btn-save-personal');

      const fullName = fullNameEl.value.trim();
      const headline = document.getElementById('prof-headline').value.trim();
      const email = emailEl.value.trim();
      const location = document.getElementById('prof-location').value.trim();
      const portfolioUrl = portfolioEl.value.trim();
      const summary = document.getElementById('prof-summary').value.trim();

      let firstInvalid = null;

      if (fullName.length < 2) {
        setFieldError('prof-fullname', 'prof-fullname-err', 'Please enter your full name (at least 2 characters).');
        firstInvalid = firstInvalid || fullNameEl;
      }

      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        setFieldError('prof-email', 'prof-email-err', 'Please enter a valid email address.');
        firstInvalid = firstInvalid || emailEl;
      }

      if (portfolioUrl && !/^https?:\/\/.+\..+/i.test(portfolioUrl)) {
        setFieldError('prof-portfolio', 'prof-portfolio-err', 'Enter a valid URL starting with http:// or https://.');
        firstInvalid = firstInvalid || portfolioEl;
      }

      if (firstInvalid) {
        firstInvalid.focus();
        return;
      }

      profile.fullName = fullName;
      profile.headline = headline;
      profile.email = email;
      profile.location = location;
      profile.portfolioUrl = portfolioUrl;
      profile.summary = summary;

      setButtonSaving(submitBtn, true, 'Saving...', 'Save Personal Details');
      try {
        await saveProfileToServer('Personal details saved');
      } catch (err) {
        S.showToast(err.message, 'info');
      } finally {
        setButtonSaving(submitBtn, false, 'Saving...', 'Save Personal Details');
      }
    });

    document.getElementById('profile-skill-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!profile) return;
      const input = document.getElementById('prof-new-skill');
      const submitBtn = document.getElementById('btn-add-skill');
      const val = input.value.trim();

      if (!val) {
        setFieldError('prof-new-skill', 'prof-skill-err', 'Enter a skill name before adding.');
        input.focus();
        return;
      }

      if (profile.skills.some(s => s.toLowerCase() === val.toLowerCase())) {
        setFieldError('prof-new-skill', 'prof-skill-err', `"${val}" is already in your skills list.`);
        input.focus();
        return;
      }

      profile.skills.push(val);
      setButtonSaving(submitBtn, true, 'Adding...', 'Add Skill');
      try {
        await saveProfileToServer(`Added skill: ${S.escapeHtml(val)}`);
        input.value = '';
      } catch (err) {
        profile.skills.pop();
        S.showToast(err.message, 'info');
      } finally {
        setButtonSaving(submitBtn, false, 'Adding...', 'Add Skill');
      }
    });

    document.getElementById('profile-skills-list')?.addEventListener('click', async (e) => {
      const btn = e.target.closest('button[data-idx]');
      if (!btn || !profile || btn.disabled) return;
      btn.disabled = true;
      profile.skills.splice(Number(btn.dataset.idx), 1);
      try {
        await saveProfileToServer('Skill removed');
      } catch (err) {
        btn.disabled = false;
        S.showToast(err.message, 'info');
      }
    });

    document.getElementById('profile-experience-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!profile) return;
      const roleEl = document.getElementById('exp-role');
      const companyEl = document.getElementById('exp-company');
      const submitBtn = document.getElementById('btn-add-experience');

      const role = roleEl.value.trim();
      const company = companyEl.value.trim();
      const period = document.getElementById('exp-period').value.trim();
      const summary = document.getElementById('exp-summary').value.trim();

      let firstInvalid = null;
      if (!role) {
        setFieldError('exp-role', 'exp-role-err', 'Role title is required.');
        firstInvalid = firstInvalid || roleEl;
      }
      if (!company) {
        setFieldError('exp-company', 'exp-company-err', 'Company name is required.');
        firstInvalid = firstInvalid || companyEl;
      }
      if (firstInvalid) {
        firstInvalid.focus();
        return;
      }

      profile.experience.unshift({ role, company, period, summary });
      setButtonSaving(submitBtn, true, 'Adding...', 'Add Experience');
      try {
        await saveProfileToServer('Experience added');
        e.target.reset();
      } catch (err) {
        profile.experience.shift();
        S.showToast(err.message, 'info');
      } finally {
        setButtonSaving(submitBtn, false, 'Adding...', 'Add Experience');
      }
    });

    document.getElementById('profile-experience-list')?.addEventListener('click', async (e) => {
      const btn = e.target.closest('button[data-remove-exp]');
      if (!btn || !profile || btn.disabled) return;
      btn.disabled = true;
      btn.textContent = 'Removing...';
      profile.experience.splice(Number(btn.dataset.removeExp), 1);
      try {
        await saveProfileToServer('Experience entry removed');
      } catch (err) {
        btn.disabled = false;
        btn.textContent = 'Remove';
        S.showToast(err.message, 'info');
      }
    });

    document.getElementById('profile-education-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!profile) return;
      const degreeEl = document.getElementById('edu-degree');
      const schoolEl = document.getElementById('edu-school');
      const submitBtn = document.getElementById('btn-add-education');

      const degree = degreeEl.value.trim();
      const institution = schoolEl.value.trim();
      const year = document.getElementById('edu-year').value.trim();

      let firstInvalid = null;
      if (!degree) {
        setFieldError('edu-degree', 'edu-degree-err', 'Degree or program name is required.');
        firstInvalid = firstInvalid || degreeEl;
      }
      if (!institution) {
        setFieldError('edu-school', 'edu-school-err', 'Institution name is required.');
        firstInvalid = firstInvalid || schoolEl;
      }
      if (firstInvalid) {
        firstInvalid.focus();
        return;
      }

      profile.education.unshift({ degree, institution, year });
      setButtonSaving(submitBtn, true, 'Adding...', 'Add Education');
      try {
        await saveProfileToServer('Education added');
        e.target.reset();
      } catch (err) {
        profile.education.shift();
        S.showToast(err.message, 'info');
      } finally {
        setButtonSaving(submitBtn, false, 'Adding...', 'Add Education');
      }
    });

    document.getElementById('profile-education-list')?.addEventListener('click', async (e) => {
      const btn = e.target.closest('button[data-remove-edu]');
      if (!btn || !profile || btn.disabled) return;
      btn.disabled = true;
      btn.textContent = 'Removing...';
      profile.education.splice(Number(btn.dataset.removeEdu), 1);
      try {
        await saveProfileToServer('Education entry removed');
      } catch (err) {
        btn.disabled = false;
        btn.textContent = 'Remove';
        S.showToast(err.message, 'info');
      }
    });

    document.getElementById('prof-resume-file')?.addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file || !profile) return;
      profile.resume = {
        ...(profile.resume || {}),
        fileName: file.name,
        fileSize: `${Math.max(1, Math.round(file.size / 1024))} KB`,
        updatedAt: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
      };
      try {
        await saveProfileToServer(`Attached ${S.escapeHtml(file.name)}`);
      } catch (err) {
        S.showToast(err.message, 'info');
      }
    });

    document.getElementById('btn-save-resume-url')?.addEventListener('click', async () => {
      if (!profile) return;
      const urlEl = document.getElementById('prof-resume-url');
      const saveBtn = document.getElementById('btn-save-resume-url');
      const url = urlEl.value.trim();

      if (url && !/^https?:\/\/.+\..+/i.test(url)) {
        setFieldError('prof-resume-url', 'prof-resume-url-err', 'Enter a valid URL starting with http:// or https://.');
        urlEl.focus();
        return;
      }

      profile.resume = {
        ...(profile.resume || {}),
        url,
        updatedAt: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
      };
      setButtonSaving(saveBtn, true, 'Saving...', 'Save Link');
      try {
        await saveProfileToServer('Resume link saved');
      } catch (err) {
        S.showToast(err.message, 'info');
      } finally {
        setButtonSaving(saveBtn, false, 'Saving...', 'Save Link');
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
