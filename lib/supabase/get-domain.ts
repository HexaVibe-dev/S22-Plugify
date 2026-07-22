/**
 * Helper to clean and normalize a raw domain / URL string.
 * Preserves subfolder paths (e.g., "s22demo.com.au/meticulous" or "localhost/s22-plugify")
 * while stripping protocol, www, trailing slashes, and WordPress administrative suffixes.
 */
export function extractCleanDomain(rawUrl: string): string {
  if (!rawUrl || typeof rawUrl !== 'string') return '';

  let trimmed = rawUrl.trim();
  if (!trimmed) return '';

  // Ensure scheme for URL parsing if not present
  let parseableUrl = trimmed;
  if (!/^https?:\/\//i.test(parseableUrl)) {
    parseableUrl = 'http://' + parseableUrl;
  }

  try {
    const parsed = new URL(parseableUrl);
    let host = parsed.host; // e.g. "s22demo.com.au", "localhost:3000", "localhost"
    let pathname = parsed.pathname; // e.g. "/meticulous/wp-admin/admin.php", "/s22-plugify", "/"

    // Strip WordPress administrative/system paths (/wp-admin, /wp-content, /wp-json, /wp-includes)
    pathname = pathname.replace(/\/(wp-admin|wp-content|wp-json|wp-includes)(\/.*)?$/i, '');

    // Strip trailing script/file extensions (e.g. index.php, admin.php, etc.)
    pathname = pathname.replace(/\/+[^\/]*\.(php|html?|asp|aspx)$/i, '');

    // Strip trailing slashes
    pathname = pathname.replace(/\/+$/, '');

    // Combine host and cleaned pathname
    const full = (host + pathname).toLowerCase();

    // Remove leading www.
    return full.replace(/^www\./i, '');
  } catch {
    // Fallback if URL parsing fails
    return trimmed
      .toLowerCase()
      .replace(/^(https?:\/\/)?(www\.)?/i, '')
      .replace(/\/+$/, '');
  }
}

/**
 * Helper to robustly parse incoming request bodies regardless of content-type:
 * JSON, application/x-www-form-urlencoded, or multipart/form-data.
 */
export async function parseRequestBody(request: Request): Promise<Record<string, any>> {
  const contentType = request.headers.get('content-type') || '';

  if (contentType.includes('application/x-www-form-urlencoded')) {
    try {
      const text = await request.text();
      const params = new URLSearchParams(text);
      const result: Record<string, any> = {};
      for (const [key, value] of params.entries()) {
        result[key] = value;
      }
      return result;
    } catch {
      return {};
    }
  }

  if (contentType.includes('multipart/form-data')) {
    try {
      const formData = await request.formData();
      const result: Record<string, any> = {};
      formData.forEach((value, key) => {
        result[key] = typeof value === 'string' ? value : value.name;
      });
      return result;
    } catch {
      return {};
    }
  }

  // Attempt JSON parsing first, with URLSearchParams fallback
  try {
    const text = await request.text();
    if (!text || !text.trim()) return {};
    try {
      return JSON.parse(text);
    } catch {
      const params = new URLSearchParams(text);
      const result: Record<string, any> = {};
      for (const [key, value] of params.entries()) {
        result[key] = value;
      }
      if (Object.keys(result).length > 0) return result;
    }
  } catch {}

  return {};
}

/**
 * Centralized utility to extract domain/host name (including subpaths if present)
 * from HTTP request headers or optional body/query fallback.
 */
export function getDomainFromHeaders(request: Request, fallbackDomain?: string | null): string | null {
  const headers = request.headers;

  // 1. Direct custom headers (x-domain, domain, x-site-url, x-home-url, x-siteurl)
  const customDomain =
    headers.get('x-domain') ||
    headers.get('domain') ||
    headers.get('x-site-url') ||
    headers.get('x-home-url') ||
    headers.get('x-siteurl');

  if (customDomain) {
    const cleaned = extractCleanDomain(customDomain);
    if (cleaned) return cleaned;
  }

  // 2. Referer header (parse host and site subpath)
  const referer = headers.get('referer');
  if (referer) {
    const cleaned = extractCleanDomain(referer);
    if (cleaned) return cleaned;
  }

  // 3. Origin header (parse host and site path if present)
  const origin = headers.get('origin');
  if (origin) {
    const cleaned = extractCleanDomain(origin);
    if (cleaned) return cleaned;
  }

  // 4. Fallback domain provided via request body or query parameter
  if (fallbackDomain) {
    const cleaned = extractCleanDomain(fallbackDomain);
    if (cleaned) return cleaned;
  }

  // 5. User-Agent header (WordPress core embeds site URL in User-Agent: "WordPress/6.7; http://localhost/s22-plugify")
  const userAgent = headers.get('user-agent');
  if (userAgent && /WordPress/i.test(userAgent)) {
    const urlMatch = userAgent.match(/https?:\/\/[^\s;]+/i);
    if (urlMatch) {
      const cleaned = extractCleanDomain(urlMatch[0]);
      if (cleaned) return cleaned;
    }
  }

  // 6. Host / Forwarded-Host headers
  const host = headers.get('x-forwarded-host') || headers.get('host');
  if (host) {
    const cleaned = extractCleanDomain(host);
    if (cleaned) return cleaned;
  }

  return null;
}

/**
 * Helper to check if a raw domain/URL corresponds to localhost or local development environment.
 */
export function isLocalhostDomain(rawDomain: string): boolean {
  if (!rawDomain || typeof rawDomain !== 'string') return false;
  const trimmed = rawDomain.trim().toLowerCase();
  if (trimmed.includes('localhost') || trimmed.includes('127.0.0.1') || trimmed.includes('::1')) {
    return true;
  }
  const cleaned = extractCleanDomain(rawDomain);
  const hostOnly = cleaned.split('/')[0].split(':')[0].replace(/^\[|\]$/g, '');
  return hostOnly === 'localhost' || hostOnly === '127.0.0.1' || hostOnly === '::1';
}

/**
 * Checks if a candidate request domain matches an allowed registered domain slot.
 * Accounts for exact matches, port differences (e.g., localhost:3000 vs localhost),
 * localhost/127.0.0.1 local development flexibility, and live subdirectory scoping (e.g., s22demo.com.au/meticulous).
 */
export function isDomainMatching(allowedRaw: string, reqRaw: string): boolean {
  const allowed = extractCleanDomain(allowedRaw);
  const req = extractCleanDomain(reqRaw);

  if (!allowed || !req) return false;

  // 1. Exact match
  if (allowed === req) return true;

  // Helper to remove port from host portion for comparison
  const stripPort = (s: string) => s.replace(/^([^:\/]+)(?::\d+)?(\/.*)?$/, '$1$2');

  const allowedNoPort = stripPort(allowed);
  const reqNoPort = stripPort(req);

  // 2. Port-insensitive match (e.g. localhost:3000/s22-plugify vs localhost/s22-plugify)
  if (allowedNoPort === reqNoPort) return true;

  const allowedHost = allowedNoPort.split('/')[0];
  const reqHost = reqNoPort.split('/')[0];

  // 3. Localhost / 127.0.0.1 / ::1 flexibility for local development & Postman testing
  const isLocalHost = (h: string) => h === 'localhost' || h === '127.0.0.1' || h === '::1';
  if (isLocalHost(allowedHost) && isLocalHost(reqHost)) {
    return true;
  }

  // 4. Live Domains: If allowed domain specifies a subdirectory path (e.g. "s22demo.com.au/meticulous")
  if (allowedNoPort.includes('/')) {
    return reqNoPort === allowedNoPort || reqNoPort.startsWith(allowedNoPort + '/');
  }

  // 5. If allowed domain has no subdirectory path (e.g. "s22demo.com.au"), compare host portion
  return allowedHost === reqHost;
}
