/**
 * Pre-paint authentication guard for protected Employura pages.
 * Redirects unauthenticated visitors to the sign-in page before rendering content,
 * and marks authenticated sessions pre-paint to avoid header Sign-In flicker.
 */
(function (window, document) {
  'use strict';

  const TOKEN_KEY = 'employura_auth_token';

  function readToken() {
    try {
      return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY) || '';
    } catch (_err) {
      return '';
    }
  }

  function getLoginUrl() {
    const isFile = window.location.protocol === 'file:';
    const baseLogin = isFile ? 'login.html' : '/login';
    const currentFile = (window.location.pathname.split('/').pop() || 'index.html');
    const isDefaultHome =
      window.location.pathname === '/' ||
      currentFile === '' ||
      currentFile === 'index' ||
      currentFile === 'index.html' ||
      currentFile === 'jobs';

    if (isDefaultHome && !window.location.search) {
      return baseLogin;
    }

    const nextTarget = `${window.location.pathname}${window.location.search}`;
    return `${baseLogin}?next=${encodeURIComponent(nextTarget)}`;
  }

  if (!readToken()) {
    document.documentElement.classList.add('auth-redirecting');
    window.location.replace(getLoginUrl());
  } else {
    document.documentElement.classList.add('has-auth-session');
  }
})(window, document);
