import {NextResponse} from 'next/server';
import type {NextRequest} from 'next/server';

// Same name as ACCOUNT_WEB_COOKIE in lib/account-web-session.server.ts, which
// is server-only and cannot be imported here.
const ACCOUNT_WEB_COOKIE = '__Host-services_account_web';
// Private account pages, except the sign-in page itself.
const PRIVATE_ACCOUNT_PATH = /^\/(?:kk|ru)\/account(?:\/(?!login(?:\/|$))[^?#]*)?\/?$/;

export function proxy(request: NextRequest) {
  const {pathname} = request.nextUrl;
  // Without a session cookie a private account page can only be a 404. Answer
  // it here: the page's own notFound() runs after the [locale] loading boundary
  // has streamed, so the browser would get 200 with the not-found UI. Pages
  // still verify the session themselves when the cookie is present.
  if (PRIVATE_ACCOUNT_PATH.test(pathname) && !request.cookies.has(ACCOUNT_WEB_COOKIE)) {
    const locale = pathname.startsWith('/ru') ? 'ru' : 'kk';
    const text = locale === 'ru' ? 'Страница не найдена' : 'Бет табылмады';
    const body = '<!DOCTYPE html><html lang="' + locale + '"><head><meta charset="utf-8">' +
      '<meta name="robots" content="noindex, nofollow"><title>404</title></head>' +
      '<body><main><h1>404</h1><p>' + text + '</p><p><a href="/' + locale + '">Services</a></p></main></body></html>';
    return new NextResponse(body, {
      status: 404,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'private, no-store, max-age=0',
        'X-Robots-Tag': 'noindex, nofollow',
      },
    });
  }
  const locale = pathname.split('/')[1];
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-services-locale', locale);
  return NextResponse.next({request: {headers: requestHeaders}});
}

export const config = {
  matcher: ['/kk/:path*', '/ru/:path*'],
};
