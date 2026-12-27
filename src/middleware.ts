import { defineMiddleware } from 'astro:middleware';
import { SESSION_COOKIE_NAME, verifySessionToken } from './lib/auth';

function isProtectedPath(pathname: string): boolean {
  return (
    pathname === '/traducteur' ||
    pathname.startsWith('/traducteur/') ||
    pathname === '/api/translate' ||
    pathname.startsWith('/api/translate/')
  );
}

export const onRequest = defineMiddleware(async (context, next) => {
  const { pathname } = context.url;

  const token = context.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = verifySessionToken(token);
  if (session) {
    context.locals.user = session;
  }

  if (isProtectedPath(pathname) && !session) {
    if (pathname.startsWith('/api/')) {
      return new Response(JSON.stringify({ error: 'Accès au traducteur protégé par mot de passe.' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return context.redirect('/login');
  }

  return next();
});
