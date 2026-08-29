/**
 * Instagram DM Translator - Advanced Google Analytics 4 (GA4) Module
 * Standard Manifest V3 Measurement Protocol implementation for G-TH3PC746G9
 * Tracks rich custom events, user engagement, translation metrics, and error rates.
 */

const GA_MEASUREMENT_ID = 'G-TH3PC746G9';
const GA_ENDPOINT = 'https://www.google-analytics.com/g/collect';

let cachedClientId = null;
let cachedSessionId = null;

/**
 * Retrieves or generates an anonymous, privacy-friendly Client ID.
 */
async function getClientId() {
  if (cachedClientId) return cachedClientId;

  try {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      const stored = await chrome.storage.local.get(['analyticsClientId']);
      if (stored.analyticsClientId) {
        cachedClientId = stored.analyticsClientId;
        return cachedClientId;
      }
      
      const newClientId = `${Math.floor(Math.random() * 1e9)}.${Math.floor(Date.now() / 1000)}`;
      await chrome.storage.local.set({ analyticsClientId: newClientId });
      cachedClientId = newClientId;
      return cachedClientId;
    }
  } catch (e) {
    // Ignore storage restriction
  }

  cachedClientId = `${Math.floor(Math.random() * 1e9)}.${Math.floor(Date.now() / 1000)}`;
  return cachedClientId;
}

/**
 * Retrieves or creates a session identifier.
 */
async function getSessionId() {
  if (cachedSessionId) return cachedSessionId;

  try {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.session) {
      const stored = await chrome.storage.session.get(['analyticsSessionId']);
      if (stored.analyticsSessionId) {
        cachedSessionId = stored.analyticsSessionId;
        return cachedSessionId;
      }
      const newSessionId = Date.now();
      await chrome.storage.session.set({ analyticsSessionId: newSessionId });
      cachedSessionId = newSessionId;
      return cachedSessionId;
    }
  } catch (e) {
    // Fallback to local timestamp
  }

  cachedSessionId = Date.now();
  return cachedSessionId;
}

/**
 * Dispatches a custom GA4 event to Google Analytics.
 * 
 * @param {string} eventName - Custom event name (e.g. 'translate_incoming', 'master_toggle')
 * @param {Object} params - Key-value event parameters
 */
async function trackEvent(eventName, params = {}) {
  if (!eventName || typeof eventName !== 'string') return;

  try {
    const clientId = await getClientId();
    const sessionId = await getSessionId();

    const manifestVersion = (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getManifest) ? 
      chrome.runtime.getManifest().version : 
      '1.2.1';

    const url = new URL(GA_ENDPOINT);
    url.searchParams.set('v', '2');
    url.searchParams.set('tid', GA_MEASUREMENT_ID);
    url.searchParams.set('cid', clientId);
    url.searchParams.set('sid', sessionId.toString());
    url.searchParams.set('sct', '1');
    url.searchParams.set('seg', '1');
    url.searchParams.set('en', eventName);
    url.searchParams.set('_p', Math.floor(Math.random() * 1e9).toString());

    // Default global dimensions
    url.searchParams.set('ep.version', manifestVersion);
    url.searchParams.set('ep.platform', (typeof navigator !== 'undefined' && navigator.platform) ? navigator.platform : 'Chrome');

    // Attach custom parameters
    for (const [key, value] of Object.entries(params)) {
      if (value === undefined || value === null) continue;
      if (typeof value === 'number') {
        url.searchParams.set(`epn.${key}`, value.toString());
      } else if (typeof value === 'boolean') {
        url.searchParams.set(`ep.${key}`, value ? 'true' : 'false');
      } else {
        url.searchParams.set(`ep.${key}`, String(value));
      }
    }

    // Fire non-blocking beacon/fetch request
    fetch(url.toString(), {
      method: 'POST',
      mode: 'no-cors',
      cache: 'no-cache'
    }).catch(() => {});
  } catch (err) {
    // Non-critical logging only
  }
}

/**
 * Tracks a screen/page view event.
 */
async function trackPageView(pageTitle, pagePath) {
  return trackEvent('page_view', {
    page_title: pageTitle,
    page_location: pagePath
  });
}

const Analytics = {
  trackEvent,
  trackPageView,
  getClientId,
  getSessionId,
  GA_MEASUREMENT_ID
};

if (typeof window !== 'undefined') window.Analytics = Analytics;
if (typeof self !== 'undefined') self.Analytics = Analytics;
if (typeof globalThis !== 'undefined') globalThis.Analytics = Analytics;
if (typeof module !== 'undefined' && module.exports) module.exports = Analytics;
