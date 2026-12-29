/**
 * Employura Authentication Logic (login.html)
 * Connects Sign In, Account Registration, and Password Recovery to the Express API.
 */
(function () {
  'use strict';

  const TOKEN_KEY = 'employura_auth_token';
  const USER_KEY = 'employura_current_user';

  let mode = 'signin'; // 'signin' | 'register'
  let lastFocused = null;
  let activeModalTrap = null;

  function getApiUrl(path) {
    const base = (window.EMPLOYURA_CONFIG && window.EMPLOYURA_CONFIG.API_BASE_URL) || '';
    return `${base}${path}`;
  }

  function readToken() {
    try {
      return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY) || '';
    } catch (_err) {
      return '';
    }
  }

  function clearStoredSession() {
    try {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
      sessionStorage.removeItem(TOKEN_KEY);
      sessionStorage.removeItem(USER_KEY);
    } catch (_err) {}
  }

  function persistSession(token, user, remember) {
    clearStoredSession();
    const store = remember ? localStorage : sessionStorage;
    store.setItem(TOKEN_KEY, token);
    store.setItem(USER_KEY, JSON.stringify(user));
  }

  function getSafeRedirectTarget() {
    const isFile = window.location.protocol === 'file:';
    const fallback = isFile ? 'index.html' : '/';
    const params = new URLSearchParams(window.location.search);
    const next = (params.get('next') || '').trim();
    if (!next) return fallback;
    // Prevent open-redirect or looping back to login
    if (!next.startsWith('/') || next.startsWith('//') || next.startsWith('/login') || next.startsWith('/signin')) {
      return fallback;
    }
    return next;
  }

  const DOM = {
    tabSignIn: document.getElementById('tab-signin'),
    tabRegister: document.getElementById('tab-register'),
    introKicker: document.getElementById('auth-intro-kicker'),
    introTitle: document.getElementById('auth-intro-title'),
    introCopy: document.getElementById('auth-intro-copy'),
    cardTitle: document.getElementById('auth-card-title'),
    cardSubhead: document.getElementById('auth-card-subhead'),
    nameGroup: document.getElementById('register-name-group'),
    nameInput: document.getElementById('login-fullname'),
    nameError: document.getElementById('name-error'),
    passwordHint: document.getElementById('password-hint'),
    submitLabel: document.getElementById('auth-submit-label'),
    switchPrompt: document.getElementById('auth-switch-prompt'),
    switchBtn: document.getElementById('btn-auth-mode-switch'),

    loginForm: document.getElementById('auth-login-form'),
    emailInput: document.getElementById('login-email'),
    passwordInput: document.getElementById('login-password'),
    rememberMeInput: document.getElementById('remember-me'),
    emailError: document.getElementById('email-error'),
    passwordError: document.getElementById('password-error'),
    alertBanner: document.getElementById('auth-alert-banner'),
    alertIcon: document.getElementById('auth-alert-icon'),
    alertContent: document.getElementById('auth-alert-content'),
    togglePasswordBtn: document.getElementById('btn-toggle-password'),
    submitBtn: document.getElementById('btn-auth-submit'),

    forgotLink: document.getElementById('link-forgot-password'),
    forgotModal: document.getElementById('forgot-modal-backdrop'),
    forgotForm: document.getElementById('forgot-password-form'),
    forgotCloseBtn: document.getElementById('btn-forgot-close'),
    forgotEmailInput: document.getElementById('forgot-email-input'),
    forgotEmailError: document.getElementById('forgot-email-error'),
    forgotAlert: document.getElementById('forgot-alert-box'),
    forgotSubmitBtn: document.getElementById('btn-forgot-submit')
  };

  async function init() {
    bindEvents();
    applyInitialModeFromUrl();
    handleQueryNotices();
    await redirectIfAuthenticated();
  }

  function applyInitialModeFromUrl() {
    const params = new URLSearchParams(window.location.search);
    const urlMode = (params.get('mode') || '').toLowerCase();
    const hash = window.location.hash.toLowerCase();
    if (urlMode === 'register' || urlMode === 'signup' || hash === '#register' || hash === '#signup') {
      setMode('register', { skipFocus: true });
    } else {
      setMode('signin', { skipFocus: true });
    }
  }

  function handleQueryNotices() {
    const params = new URLSearchParams(window.location.search);
    if (params.get('signedOut') === '1') {
      showBanner('Signed out', 'You have signed out of your Employura account.', 'info');
    } else if (params.get('reason') === 'expired') {
      showBanner('Session expired', 'Your session has expired or is no longer valid. Please sign in again.', 'error');
    }
  }

  async function redirectIfAuthenticated() {
    const token = readToken();
    if (!token) return;

    try {
      const resp = await fetch(getApiUrl('/api/auth/me'), {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (resp.ok) {
        window.location.replace(getSafeRedirectTarget());
        return;
      }
      if (resp.status === 401) {
        clearStoredSession();
      }
    } catch (_err) {
      // Backend temporarily unreachable; keep user on sign-in screen
    }
  }

  function updatePasswordHint() {
    if (!DOM.passwordHint || !DOM.passwordInput) return;
    const len = DOM.passwordInput.value.length;
    if (mode !== 'register') {
      DOM.passwordHint.style.display = 'none';
      DOM.passwordHint.classList.remove('is-valid');
      return;
    }

    DOM.passwordHint.style.display = 'flex';
    if (len === 0) {
      DOM.passwordHint.textContent = 'Use at least 6 characters for your account password.';
      DOM.passwordHint.classList.remove('is-valid');
    } else if (len < 6) {
      const remaining = 6 - len;
      DOM.passwordHint.textContent = `Add ${remaining} more character${remaining === 1 ? '' : 's'} (minimum 6).`;
      DOM.passwordHint.classList.remove('is-valid');
    } else {
      DOM.passwordHint.textContent = 'Password length meets the minimum requirement (6+ characters).';
      DOM.passwordHint.classList.add('is-valid');
    }
  }

  function setMode(nextMode, options = {}) {
    mode = nextMode;
    clearErrors();
    const isReg = mode === 'register';

    DOM.tabSignIn?.classList.toggle('active', !isReg);
    DOM.tabSignIn?.setAttribute('aria-selected', !isReg ? 'true' : 'false');
    DOM.tabSignIn?.setAttribute('tabindex', !isReg ? '0' : '-1');

    DOM.tabRegister?.classList.toggle('active', isReg);
    DOM.tabRegister?.setAttribute('aria-selected', isReg ? 'true' : 'false');
    DOM.tabRegister?.setAttribute('tabindex', isReg ? '0' : '-1');

    document.title = isReg ? 'Create Account — Employura' : 'Sign In — Employura';

    if (DOM.introKicker) {
      DOM.introKicker.textContent = isReg ? 'Get Started' : 'Employura for Job Seekers';
    }
    if (DOM.introTitle) {
      DOM.introTitle.textContent = isReg
        ? 'Create your profile and apply with clarity.'
        : 'Find open roles with clear pay from the start.';
    }
    if (DOM.introCopy) {
      DOM.introCopy.textContent = isReg
        ? 'Save roles you like, keep your skills ready, and track every stage from submission to offer.'
        : 'Search live openings, compare salaries in your currency, and follow every application in one place.';
    }
    if (DOM.nameGroup) DOM.nameGroup.style.display = isReg ? 'flex' : 'none';
    if (DOM.cardTitle) DOM.cardTitle.textContent = isReg ? 'Welcome to Employura' : 'Welcome back';
    if (DOM.cardSubhead) {
      DOM.cardSubhead.textContent = isReg
        ? 'Create a free account to search open roles with upfront salaries, save jobs, track applications, or post team openings.'
        : 'Sign in to access the job board, saved roles, and your candidate profile.';
    }
    if (DOM.submitLabel) DOM.submitLabel.textContent = isReg ? 'Create account' : 'Sign in';
    if (DOM.passwordInput) {
      DOM.passwordInput.setAttribute('autocomplete', isReg ? 'new-password' : 'current-password');
      DOM.passwordInput.placeholder = isReg ? 'Create a password (6+ characters)' : 'Enter your password';
    }
    if (DOM.forgotLink) DOM.forgotLink.style.display = isReg ? 'none' : 'inline-flex';
    if (DOM.switchPrompt) DOM.switchPrompt.textContent = isReg ? 'Already have an account?' : 'New to Employura?';
    if (DOM.switchBtn) DOM.switchBtn.textContent = isReg ? 'Sign in' : 'Create an account';

    updatePasswordHint();

    if (!options.skipFocus) {
      if (isReg && DOM.nameInput) DOM.nameInput.focus();
      else if (!isReg && DOM.emailInput) DOM.emailInput.focus();
    }
  }

  function validateEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email).toLowerCase());
  }

  function setFieldError(inputEl, errEl, msg, baseDescribedBy = '') {
    if (!inputEl || !errEl) return;
    const wrapper = typeof inputEl.closest === 'function' ? inputEl.closest('.auth-input-wrapper--password') : null;
    if (msg) {
      inputEl.classList.add('has-error');
      wrapper?.classList.add('has-error');
      inputEl.setAttribute('aria-invalid', 'true');
      errEl.textContent = msg;
      errEl.classList.add('show');
      const ids = [baseDescribedBy, errEl.id].filter(Boolean).join(' ');
      if (ids) inputEl.setAttribute('aria-describedby', ids);
    } else {
      inputEl.classList.remove('has-error');
      wrapper?.classList.remove('has-error');
      inputEl.removeAttribute('aria-invalid');
      errEl.textContent = '';
      errEl.classList.remove('show');
      if (baseDescribedBy) inputEl.setAttribute('aria-describedby', baseDescribedBy);
      else inputEl.removeAttribute('aria-describedby');
    }
  }

  function clearErrors() {
    DOM.alertBanner?.classList.remove('show', 'is-info');
    setFieldError(DOM.nameInput, DOM.nameError, '', 'name-hint');
    setFieldError(DOM.emailInput, DOM.emailError, '', '');
    setFieldError(DOM.passwordInput, DOM.passwordError, '', mode === 'register' ? 'password-hint' : '');
  }

  function showBanner(title, desc, tone = 'error') {
    if (!DOM.alertBanner || !DOM.alertContent) return;
    const isInfo = tone === 'info';
    DOM.alertBanner.classList.toggle('is-info', isInfo);
    DOM.alertBanner.setAttribute('role', isInfo ? 'status' : 'alert');
    DOM.alertBanner.setAttribute('aria-live', isInfo ? 'polite' : 'assertive');
    if (DOM.alertIcon) {
      DOM.alertIcon.innerHTML = isInfo
        ? `<svg class="ui-icon ui-icon-md" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><path d="m9 12 2 2 4-4"></path></svg>`
        : `<svg class="ui-icon ui-icon-md" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>`;
    }
    DOM.alertContent.innerHTML = `<strong>${escapeHtml(title)}</strong><span>${escapeHtml(desc)}</span>`;
    DOM.alertBanner.classList.add('show');
  }

  function mapAuthErrorMessage(status, serverMsg, isRegister) {
    if (status === 401) {
      return 'Incorrect email or password. Check your credentials or use "Forgot password?" if you need help signing in.';
    }
    if (status === 409) {
      return serverMsg || 'An account with this email already exists. Switch to Sign In instead.';
    }
    if (status === 500 || status === 503) {
      return serverMsg || 'The authentication server could not complete your request. Verify the backend and MongoDB connection.';
    }
    return serverMsg || (isRegister ? 'Unable to create your account.' : 'Unable to sign in.');
  }

  async function handleSubmit(e) {
    e.preventDefault();
    clearErrors();

    const fullName = DOM.nameInput ? DOM.nameInput.value.trim() : '';
    const email = DOM.emailInput.value.trim();
    const password = DOM.passwordInput.value;
    const remember = DOM.rememberMeInput ? DOM.rememberMeInput.checked : true;
    let firstInvalid = null;

    if (mode === 'register' && fullName.length < 2) {
      setFieldError(
        DOM.nameInput,
        DOM.nameError,
        fullName
          ? 'Full name must be at least 2 characters.'
          : 'Please enter your full name so employers know who is applying.',
        'name-hint'
      );
      firstInvalid = firstInvalid || DOM.nameInput;
    }

    if (!email || !validateEmail(email)) {
      setFieldError(
        DOM.emailInput,
        DOM.emailError,
        email
          ? 'Enter a valid email address (for example, name@domain.com).'
          : 'Please enter your email address.',
        ''
      );
      firstInvalid = firstInvalid || DOM.emailInput;
    }

    if (!password || password.length < 6) {
      setFieldError(
        DOM.passwordInput,
        DOM.passwordError,
        password
          ? 'Password must be at least 6 characters.'
          : 'Please enter your password.',
        mode === 'register' ? 'password-hint' : ''
      );
      firstInvalid = firstInvalid || DOM.passwordInput;
    }

    if (firstInvalid) {
      firstInvalid.focus();
      return;
    }

    DOM.submitBtn.classList.add('loading');
    DOM.submitBtn.disabled = true;
    if (DOM.submitLabel) DOM.submitLabel.textContent = mode === 'register' ? 'Creating account...' : 'Signing in...';

    try {
      const endpoint = mode === 'register' ? '/api/auth/register' : '/api/auth/login';
      const payload = mode === 'register' ? { name: fullName, email, password } : { email, password };

      const resp = await fetch(getApiUrl(endpoint), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      let data = null;
      try {
        data = await resp.json();
      } catch (_parseErr) {
        data = null;
      }

      if (!resp.ok || !data || !data.token) {
        const msg = mapAuthErrorMessage(resp.status, data && data.error, mode === 'register');
        throw new Error(msg);
      }

      persistSession(data.token, data.user, remember);

      if (DOM.submitLabel) {
        DOM.submitLabel.textContent = mode === 'register' ? 'Account created — Redirecting...' : 'Signed in — Redirecting...';
      }
      DOM.submitBtn.classList.remove('loading');
      DOM.submitBtn.classList.add('is-success');

      window.location.replace(getSafeRedirectTarget());
    } catch (err) {
      DOM.submitBtn.classList.remove('loading', 'is-success');
      DOM.submitBtn.disabled = false;
      if (DOM.submitLabel) DOM.submitLabel.textContent = mode === 'register' ? 'Create account' : 'Sign in';

      const isNetworkError = err instanceof TypeError;
      const description = isNetworkError
        ? 'Could not reach the Employura API server. Confirm the backend server is running and try again.'
        : err.message;
      showBanner(mode === 'register' ? 'Could not create account' : 'Could not sign in', description, 'error');
    }
  }

  function getFocusableElements(container) {
    if (!container) return [];
    return Array.from(
      container.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')
    ).filter(el => el.offsetParent !== null || el === document.activeElement);
  }

  function openForgotModal() {
    if (!DOM.forgotModal) return;
    lastFocused = document.activeElement;
    activeModalTrap = DOM.forgotModal;
    if (DOM.forgotAlert) DOM.forgotAlert.style.display = 'none';
    setFieldError(DOM.forgotEmailInput, DOM.forgotEmailError, '', '');
    if (DOM.forgotEmailInput) {
      const candidate = DOM.emailInput ? DOM.emailInput.value.trim() : '';
      DOM.forgotEmailInput.value = validateEmail(candidate) ? candidate : '';
    }
    DOM.forgotModal.classList.add('open');
    document.body.style.overflow = 'hidden';
    DOM.forgotEmailInput?.focus();
  }

  function closeForgotModal() {
    DOM.forgotModal?.classList.remove('open');
    activeModalTrap = null;
    document.body.style.overflow = '';
    if (lastFocused && typeof lastFocused.focus === 'function') lastFocused.focus();
  }

  async function handleForgotSubmit(e) {
    e.preventDefault();
    const email = DOM.forgotEmailInput.value.trim();
    if (!validateEmail(email)) {
      setFieldError(DOM.forgotEmailInput, DOM.forgotEmailError, 'Please enter a valid email address.', '');
      DOM.forgotEmailInput.focus();
      return;
    }

    setFieldError(DOM.forgotEmailInput, DOM.forgotEmailError, '', '');
    if (DOM.forgotAlert) DOM.forgotAlert.style.display = 'none';
    if (DOM.forgotSubmitBtn) DOM.forgotSubmitBtn.disabled = true;

    try {
      const resp = await fetch(getApiUrl('/api/auth/forgot-password'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email })
      });
      const data = await resp.json();
      if (!resp.ok) {
        if (DOM.forgotAlert) {
          DOM.forgotAlert.style.display = 'block';
          DOM.forgotAlert.classList.toggle('is-warning', resp.status === 501);
          DOM.forgotAlert.innerHTML = `
            <strong>${resp.status === 501 ? 'Email recovery is not configured on this server' : 'Unable to process request'}</strong>
            <span>${escapeHtml(data.error || 'Password recovery is unavailable right now.')}</span>
          `;
          return;
        }
        throw new Error(data.error || 'Request failed');
      }

      if (DOM.forgotAlert) {
        DOM.forgotAlert.style.display = 'block';
        DOM.forgotAlert.classList.remove('is-warning');
        DOM.forgotAlert.innerHTML = `
          <strong>Request received</strong>
          <span>${escapeHtml(data.message)}</span>
        `;
      }
    } catch (err) {
      if (DOM.forgotEmailError) {
        DOM.forgotEmailError.textContent = err instanceof TypeError
          ? 'Could not reach the API server. Confirm the backend is running.'
          : err.message;
        DOM.forgotEmailError.classList.add('show');
      }
    } finally {
      if (DOM.forgotSubmitBtn) DOM.forgotSubmitBtn.disabled = false;
    }
  }

  function showInfoModal(title, htmlContent) {
    lastFocused = document.activeElement;
    let modal = document.getElementById('auth-info-modal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'auth-info-modal';
      modal.className = 'forgot-modal-backdrop';
      modal.setAttribute('role', 'dialog');
      modal.setAttribute('aria-modal', 'true');
      modal.setAttribute('aria-labelledby', 'auth-info-modal-title');
      document.body.appendChild(modal);
    }
    modal.innerHTML = `
      <div class="forgot-modal-card">
        <div class="modal-header-row">
          <h2 class="modal-title" id="auth-info-modal-title">${escapeHtml(title)}</h2>
          <button type="button" class="btn-modal-close" id="btn-auth-info-close" aria-label="Close modal">&times;</button>
        </div>
        <div class="auth-info-body">
          ${htmlContent}
        </div>
        <div class="auth-info-actions">
          <button type="button" class="btn-auth-submit auth-info-close-btn" id="btn-auth-info-done">Close</button>
        </div>
      </div>
    `;
    modal.classList.add('open');
    activeModalTrap = modal;
    document.body.style.overflow = 'hidden';

    const close = () => {
      modal.classList.remove('open');
      activeModalTrap = null;
      document.body.style.overflow = '';
      if (lastFocused && typeof lastFocused.focus === 'function') lastFocused.focus();
    };
    document.getElementById('btn-auth-info-close')?.addEventListener('click', close);
    document.getElementById('btn-auth-info-done')?.addEventListener('click', close);
    modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
    document.getElementById('btn-auth-info-close')?.focus();
  }

  function escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function bindEvents() {
    DOM.tabSignIn?.addEventListener('click', () => setMode('signin'));
    DOM.tabRegister?.addEventListener('click', () => setMode('register'));
    DOM.switchBtn?.addEventListener('click', () => {
      setMode(mode === 'signin' ? 'register' : 'signin');
    });

    [DOM.tabSignIn, DOM.tabRegister].forEach(tab => {
      tab?.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault();
          const next = mode === 'signin' ? 'register' : 'signin';
          setMode(next, { skipFocus: true });
          (next === 'register' ? DOM.tabRegister : DOM.tabSignIn)?.focus();
        }
      });
    });

    DOM.loginForm?.addEventListener('submit', handleSubmit);

    DOM.togglePasswordBtn?.addEventListener('click', () => {
      const isPass = DOM.passwordInput.type === 'password';
      DOM.passwordInput.type = isPass ? 'text' : 'password';
      DOM.togglePasswordBtn.textContent = isPass ? 'Hide' : 'Show';
      DOM.togglePasswordBtn.setAttribute('aria-label', isPass ? 'Hide password' : 'Show password');
      DOM.togglePasswordBtn.setAttribute('aria-pressed', isPass ? 'true' : 'false');
    });

    DOM.forgotLink?.addEventListener('click', openForgotModal);
    DOM.forgotCloseBtn?.addEventListener('click', closeForgotModal);
    DOM.forgotForm?.addEventListener('submit', handleForgotSubmit);
    DOM.forgotModal?.addEventListener('click', (e) => {
      if (e.target === DOM.forgotModal) closeForgotModal();
    });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (DOM.forgotModal?.classList.contains('open')) closeForgotModal();
        const infoModal = document.getElementById('auth-info-modal');
        if (infoModal?.classList.contains('open')) {
          infoModal.classList.remove('open');
          activeModalTrap = null;
          document.body.style.overflow = '';
          if (lastFocused && typeof lastFocused.focus === 'function') lastFocused.focus();
        }
        return;
      }

      if (e.key === 'Tab' && activeModalTrap) {
        const focusable = getFocusableElements(activeModalTrap);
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
    });

    [
      [DOM.nameInput, DOM.nameError, 'name-hint'],
      [DOM.emailInput, DOM.emailError, ''],
      [DOM.passwordInput, DOM.passwordError, '']
    ].forEach(([input, err, baseHint]) => {
      input?.addEventListener('input', () => {
        const effectiveHint = input === DOM.passwordInput && mode === 'register' ? 'password-hint' : baseHint;
        setFieldError(input, err, '', effectiveHint);
        if (input === DOM.passwordInput) updatePasswordHint();
      });
    });

    DOM.forgotEmailInput?.addEventListener('input', () => {
      setFieldError(DOM.forgotEmailInput, DOM.forgotEmailError, '', '');
    });

    document.getElementById('auth-footer-btn-charter')?.addEventListener('click', () => {
      showInfoModal('Employura Hiring Charter', '<p>Roles include upfront salary ranges, active headcount verification, and direct hiring team visibility.</p>');
    });
    document.getElementById('auth-footer-btn-confidentiality')?.addEventListener('click', () => {
      showInfoModal('Candidate Confidentiality', '<p>Your profile is never brokered to third-party lead lists and is shared only with roles you apply to.</p>');
    });
    document.getElementById('auth-footer-btn-help')?.addEventListener('click', () => {
      showInfoModal('Help & Support', '<p>Contact support at <strong>support@employura.com</strong> for assistance with your account or applications.</p>');
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
