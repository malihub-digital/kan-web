import type { APIRoute } from 'astro';
import { setSessionCookie, verifyPassword } from '../../../lib/auth';

export const POST: APIRoute = async ({ request, cookies, url }) => {
  try {
    const contentType = request.headers.get('content-type') || '';
    let password = '';

    if (contentType.includes('application/json')) {
      const body = await request.json();
      password = String(body.password ?? '');
    } else {
      const form = await request.formData();
      password = String(form.get('password') ?? '');
    }

    if (!verifyPassword(password)) {
      return new Response(
        JSON.stringify({ ok: false, error: 'Mot de passe incorrect.' }),
        { status: 401, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const isHttps =
      url.protocol === 'https:' ||
      request.headers.get('x-forwarded-proto') === 'https';

    setSessionCookie(cookies, 'traducteur', isHttps);

    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch {
    return new Response(
      JSON.stringify({ ok: false, error: 'Requête invalide.' }),
      { status: 400, headers: { 'Content-Type': 'application/json' } }
    );
  }
};
