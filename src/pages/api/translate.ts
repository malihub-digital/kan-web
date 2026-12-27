import type { APIRoute } from 'astro';
import { LANGUAGES, translateText, type LangCode } from '../../lib/translator';

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = await request.json();
    const text = String(body.text ?? '').trim();
    const sourceLang = String(body.sourceLang ?? 'fr') as LangCode;
    const targetLang = String(body.targetLang ?? 'nqo') as LangCode;
    const useExplicitPivot = Boolean(body.useExplicitPivot ?? true);

    if (!LANGUAGES[sourceLang] || !LANGUAGES[targetLang]) {
      return new Response(
        JSON.stringify({ error: 'Langue source ou cible non supportée.' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (text.length > 4000) {
      return new Response(
        JSON.stringify({ error: 'Texte trop long (maximum 4000 caractères).' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const result = await translateText(text, sourceLang, targetLang, { useExplicitPivot });
    return new Response(JSON.stringify(result), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err: any) {
    console.error('[api/translate]', err);
    return new Response(
      JSON.stringify({ error: err?.message || 'Erreur interne lors de la traduction.' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
};
