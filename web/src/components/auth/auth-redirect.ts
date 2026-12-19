const REDIRECT_KEY = "drift_auth_redirect";
const AUTH_ORIGIN = "https://auth.drift.invalid";

export function authRedirect(raw: string | null): string {
  const path = raw?.trim();
  if (!path?.startsWith("/")) return "/account";

  try {
    const url = new URL(path, AUTH_ORIGIN);
    if (url.origin === AUTH_ORIGIN && !url.pathname.startsWith("//")) {
      return url.pathname + url.search + url.hash;
    }
  } catch {
    // Invalid destinations fall back to the account page.
  }
  return "/account";
}

export function authHref(path: string, destination: string): string {
  if (destination === "/account") return path;
  const query = new URLSearchParams({ redirect_url: destination });
  return `${path}?${query}`;
}

export function rememberAuthRedirect(destination: string): void {
  try {
    window.sessionStorage.setItem(REDIRECT_KEY, destination);
  } catch {
    // The callback URL also carries the destination.
  }
}

export function storedAuthRedirect(): string | null {
  try {
    return window.sessionStorage.getItem(REDIRECT_KEY);
  } catch {
    return null;
  }
}

export function clearAuthRedirect(): void {
  try {
    window.sessionStorage.removeItem(REDIRECT_KEY);
  } catch {
    // Storage can be unavailable.
  }
}
