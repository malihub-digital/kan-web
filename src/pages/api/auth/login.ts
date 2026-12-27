import type { APIRoute } from 'astro';
import { setSessionCookie, verifyCredentials } from '../../../lib/auth';

export const POST: APIRoute = async ({ request, cookies, url }) => {
  try {
    const contentType = request.headers.get('content-type') || '';
    let username = '';
    let password = '';

    if (contentType.includes('application/json')) {
      const body = await request.json();
      username = String(body.username ?? '');
      password = String(body.password ?? '');
    } else {
      const form = await request.formData();
      username = String(form.get('username') ?? '');
      password = String(form.get('password') ?? '');
    }

    if (!verifyCredentials(username, password)) {
      return new Response(
        JSON.stringify({ ok: false, error: 'Identifiant ou mot de passe incorrect.' }),
        { status: 401, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const isHttps =
      url.protocol === 'https:' ||
      request.headers.get('x-forwarded-proto') === 'https';

    setSessionCookie(cookies, username.trim(), isHttps);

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
