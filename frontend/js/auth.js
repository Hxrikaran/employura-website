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
    cardTitle: document.getElementById('auth-card-title'),
    cardSubhead: document.getElementById('auth-card-subhead'),
    nameGroup: document.getElementById('register-name-group'),
    nameInput: document.getElementById('login-fullname'),
    nameError: document.getElementById('name-error'),
    submitLabel: document.getElementById('auth-submit-label'),

    loginForm: document.getElementById('auth-login-form'),
    emailInput: document.getElementById('login-email'),
    passwordInput: document.getElementById('login-password'),
    rememberMeInput: document.getElementById('remember-me'),
    emailError: document.getElementById('email-error'),
    passwordError: document.getElementById('password-error'),
    alertBanner: document.getElementById('auth-alert-banner'),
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
    handleQueryNotices();
    await redirectIfAuthenticated();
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

  function setMode(nextMode) {
    mode = nextMode;
    clearErrors();
    const isReg = mode === 'register';

    DOM.tabSignIn?.classList.toggle('active', !isReg);
    DOM.tabSignIn?.setAttribute('aria-selected', !isReg ? 'true' : 'false');
    DOM.tabRegister?.classList.toggle('active', isReg);
    DOM.tabRegister?.setAttribute('aria-selected', isReg ? 'true' : 'false');

    if (DOM.nameGroup) DOM.nameGroup.style.display = isReg ? 'flex' : 'none';
    if (DOM.cardTitle) DOM.cardTitle.textContent = isReg ? 'Create your account' : 'Welcome back';
    if (DOM.cardSubhead) {
      DOM.cardSubhead.textContent = isReg
        ? 'Create an Employura account to browse jobs, save roles, and track applications.'
        : 'Sign in to access the job board, saved roles, and your candidate profile.';
    }
    if (DOM.submitLabel) DOM.submitLabel.textContent = isReg ? 'Create account' : 'Sign in';
    if (DOM.passwordInput) {
      DOM.passwordInput.setAttribute('autocomplete', isReg ? 'new-password' : 'current-password');
    }
    if (DOM.forgotLink) DOM.forgotLink.style.display = isReg ? 'none' : 'inline-flex';
  }

  function validateEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email).toLowerCase());
  }

  function clearErrors() {
    DOM.alertBanner?.classList.remove('show', 'is-info');
    [DOM.nameInput, DOM.emailInput, DOM.passwordInput].forEach(el => {
      if (el) {
        el.classList.remove('has-error');
        el.removeAttribute('aria-invalid');
      }
    });
    [DOM.nameError, DOM.emailError, DOM.passwordError].forEach(el => {
      if (el) el.classList.remove('show');
    });
  }

  function showBanner(title, desc, tone = 'error') {
    if (!DOM.alertBanner || !DOM.alertContent) return;
    DOM.alertBanner.classList.toggle('is-info', tone === 'info');
    DOM.alertContent.innerHTML = `<strong>${escapeHtml(title)}</strong><span>${escapeHtml(desc)}</span>`;
    DOM.alertBanner.classList.add('show');
  }

  function mapAuthErrorMessage(status, serverMsg, isRegister) {
    if (status === 401) {
      return 'Incorrect email or password. Double-check your credentials and try again.';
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
      DOM.nameInput.classList.add('has-error');
      DOM.nameInput.setAttribute('aria-invalid', 'true');
      DOM.nameError.textContent = 'Please enter your full name (at least 2 characters).';
      DOM.nameError.classList.add('show');
      firstInvalid = firstInvalid || DOM.nameInput;
    }

    if (!email || !validateEmail(email)) {
      DOM.emailInput.classList.add('has-error');
      DOM.emailInput.setAttribute('aria-invalid', 'true');
      DOM.emailError.textContent = email ? 'Please enter a valid email address.' : 'Please enter your email address.';
      DOM.emailError.classList.add('show');
      firstInvalid = firstInvalid || DOM.emailInput;
    }

    if (!password || password.length < 6) {
      DOM.passwordInput.classList.add('has-error');
      DOM.passwordInput.setAttribute('aria-invalid', 'true');
      DOM.passwordError.textContent = password ? 'Password must be at least 6 characters.' : 'Please enter your password.';
      DOM.passwordError.classList.add('show');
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

      if (DOM.submitLabel) DOM.submitLabel.textContent = 'Signed in — Redirecting...';
      DOM.submitBtn.style.background = 'var(--color-teal)';

      window.location.replace(getSafeRedirectTarget());
    } catch (err) {
      DOM.submitBtn.classList.remove('loading');
      DOM.submitBtn.disabled = false;
      DOM.submitBtn.style.background = '';
      if (DOM.submitLabel) DOM.submitLabel.textContent = mode === 'register' ? 'Create account' : 'Sign in';

      const isNetworkError = err instanceof TypeError;
      const description = isNetworkError
        ? 'Could not reach the Employura API server. Confirm the backend server is running and try again.'
        : err.message;
      showBanner(mode === 'register' ? 'Registration failed' : 'Sign-in failed', description, 'error');
    }
  }

  function openForgotModal() {
    if (!DOM.forgotModal) return;
    lastFocused = document.activeElement;
    if (DOM.forgotAlert) DOM.forgotAlert.style.display = 'none';
    if (DOM.forgotEmailError) DOM.forgotEmailError.classList.remove('show');
    if (DOM.forgotEmailInput) {
      DOM.forgotEmailInput.classList.remove('has-error');
      DOM.forgotEmailInput.value = DOM.emailInput ? DOM.emailInput.value : '';
    }
    DOM.forgotModal.classList.add('open');
    document.body.style.overflow = 'hidden';
    DOM.forgotEmailInput?.focus();
  }

  function closeForgotModal() {
    DOM.forgotModal?.classList.remove('open');
    document.body.style.overflow = '';
    if (lastFocused && typeof lastFocused.focus === 'function') lastFocused.focus();
  }

  async function handleForgotSubmit(e) {
    e.preventDefault();
    const email = DOM.forgotEmailInput.value.trim();
    if (!validateEmail(email)) {
      DOM.forgotEmailInput.classList.add('has-error');
      if (DOM.forgotEmailError) {
        DOM.forgotEmailError.textContent = 'Please enter a valid email address.';
        DOM.forgotEmailError.classList.add('show');
      }
      DOM.forgotEmailInput.focus();
      return;
    }

    DOM.forgotEmailInput.classList.remove('has-error');
    if (DOM.forgotEmailError) DOM.forgotEmailError.classList.remove('show');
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
            <strong>${resp.status === 501 ? 'Setup required for email reset' : 'Unable to process request'}</strong>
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
          <strong>Request Received</strong>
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
      document.body.appendChild(modal);
    }
    modal.innerHTML = `
      <div class="forgot-modal-card">
        <div class="modal-header-row">
          <h2 class="modal-title">${escapeHtml(title)}</h2>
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
    document.body.style.overflow = 'hidden';

    const close = () => {
      modal.classList.remove('open');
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
          document.body.style.overflow = '';
          if (lastFocused && typeof lastFocused.focus === 'function') lastFocused.focus();
        }
      }
    });

    [
      [DOM.nameInput, DOM.nameError],
      [DOM.emailInput, DOM.emailError],
      [DOM.passwordInput, DOM.passwordError]
    ].forEach(([input, err]) => {
      input?.addEventListener('input', () => {
        input.classList.remove('has-error');
        input.removeAttribute('aria-invalid');
        err?.classList.remove('show');
      });
    });

    document.getElementById('auth-footer-btn-charter')?.addEventListener('click', () => {
      showInfoModal('Employura Hiring Charter', '<p>Roles include upfront salary ranges, active headcount verification, and direct hiring team visibility.</p>');
    });
    document.getElementById('auth-footer-btn-confidentiality')?.addEventListener('click', () => {
      showInfoModal('Candidate Confidentiality', '<p>Your profile is never brokered to third-party lead lists.</p>');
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
