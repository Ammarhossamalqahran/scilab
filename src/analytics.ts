// Cloudflare Web Analytics: cookie-free page-view counts, no personal data, no ad tracking.
// Token from Cloudflare dashboard > Web Analytics > scilab.amarhossam0000.workers.dev (public value, it sits in the page HTML).
const CF_BEACON_TOKEN = '018633a6d16541fabbf1fd94ef57c5ba';
// The beacon only runs on the deployed site, never on a local dev server.
const isLocal = () => /^(localhost|127\.)/.test(window.location.hostname);

export function startAnalytics() {
  if (!CF_BEACON_TOKEN || !import.meta.env.PROD) return;
  if (isLocal()) return;
  const script = document.createElement('script');
  script.defer = true;
  script.src = 'https://static.cloudflareinsights.com/beacon.min.js';
  script.setAttribute('data-cf-beacon', JSON.stringify({ token: CF_BEACON_TOKEN }));
  document.head.appendChild(script);
}
