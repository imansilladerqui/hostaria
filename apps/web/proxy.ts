import { type NextRequest, NextResponse } from "next/server";

/*
 * Only scripts carrying this page's nonce run, so markup injected by someone else cannot. Styles
 * stay inline: the toasts write their own at runtime.
 */
const policy = (nonce: string, isDev: boolean) =>
  [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    `connect-src 'self'${isDev ? " ws:" : ""}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");

export const proxy = (request: NextRequest) => {
  const nonce = btoa(crypto.randomUUID());
  const csp = policy(nonce, process.env.NODE_ENV !== "production");
  // Next reads the nonce from the request and puts it on its own scripts.
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("content-security-policy", csp);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
};

/** Screens only: what goes to the API is untouched. */
export const config = {
  matcher: ["/((?!api/|oauth/|mcp|\\.well-known/|_next/static|_next/image|icon.svg).*)"],
};
