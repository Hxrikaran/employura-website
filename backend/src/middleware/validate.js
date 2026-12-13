function sanitizeString(value, maxLen = 2000) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());
}

function isValidHttpUrl(url) {
  if (!url) return true;
  return /^https?:\/\/.+\..+/i.test(String(url).trim());
}

function sanitizeStringArray(arr, maxItems = 30, maxItemLen = 200) {
  if (!Array.isArray(arr)) return [];
  return arr
    .map(item => sanitizeString(String(item || ''), maxItemLen))
    .filter(Boolean)
    .slice(0, maxItems);
}

module.exports = {
  sanitizeString,
  isValidEmail,
  isValidHttpUrl,
  sanitizeStringArray
};
