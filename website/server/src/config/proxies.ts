/**
 * Which hops in X-Forwarded-For the API believes when it works out a visitor's IP address.
 *
 * Trusting every hop (`trust proxy = true`) lets a visitor forge their address by sending their own
 * X-Forwarded-For header, which defeats the login and form rate limits and falsifies audit records.
 * Only the local Nginx and Cloudflare's edge servers are trusted, so the visitor's address is the first
 * one in the chain that neither of them added. A request that skips Cloudflare and reaches the server
 * directly is judged by its own connecting address.
 *
 * Cloudflare publishes these ranges at https://www.cloudflare.com/ips/ (checked 2026-11-30).
 */
export const cloudflareRanges = [
  '173.245.48.0/20', '103.21.244.0/22', '103.22.200.0/22', '103.31.4.0/22', '141.101.64.0/18',
  '108.162.192.0/18', '190.93.240.0/20', '188.114.96.0/20', '197.234.240.0/22', '198.41.128.0/17',
  '162.158.0.0/15', '104.16.0.0/13', '104.24.0.0/14', '172.64.0.0/13', '131.0.72.0/22',
  '2400:cb00::/32', '2606:4700::/32', '2803:f800::/32', '2405:b500::/32', '2405:8100::/32',
  '2a06:98c0::/29', '2c0f:f248::/32',
];

/** The value for Express's `trust proxy` setting. */
export function trustedProxies(behindProxy: boolean): string[] | false {
  return behindProxy ? ['loopback', ...cloudflareRanges] : false;
}
