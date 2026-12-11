/* Optional cookieless web analytics configuration for learner-facing pages.
 * Set enabled: true and provide an endpoint (or Cloudflare token) to collect anonymous traffic and study milestones.
 * Supported providers: 'goatcounter' (default), 'cloudflare', 'beacon'.
 */
window.NETPSY_ANALYTICS_CONFIG = Object.freeze({
  enabled: false,
  provider: 'goatcounter',
  endpoint: '',
  scriptUrl: '',
  token: '',
  respectPrivacySignals: true
});
