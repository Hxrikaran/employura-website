/**
 * Frontend runtime configuration.
 * Set window.EMPLOYURA_CONFIG.API_BASE_URL or <meta name="employura-api-url" content="...">
 * when hosting the frontend separately from the Express API.
 */
(function (window) {
  'use strict';

  const metaTag = document.querySelector('meta[name="employura-api-url"]');
  const metaUrl = metaTag ? metaTag.getAttribute('content') : '';
  const storedUrl = localStorage.getItem('employura_api_base_url') || '';

  const rawBase = (window.EMPLOYURA_CONFIG && window.EMPLOYURA_CONFIG.API_BASE_URL) || metaUrl || storedUrl || '';
  const API_BASE_URL = rawBase.replace(/\/+$/, '');

  window.EMPLOYURA_CONFIG = {
    API_BASE_URL
  };
})(window);
