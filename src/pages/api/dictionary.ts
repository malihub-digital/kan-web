import type { APIRoute } from 'astro';
import { searchDictionary } from '../../lib/dictionary-db';

export const GET: APIRoute = async ({ url }) => {
  const q = url.searchParams.get('q') || '';
  const langParam = url.searchParams.get('lang') || 'all';
  const nkoParam = url.searchParams.get('nko') || 'all';
  const limit = Number(url.searchParams.get('limit') || '30');
  const offset = Number(url.searchParams.get('offset') || '0');

  const lang = (['all', 'fr', 'bm', 'nko'].includes(langParam) ? langParam : 'all') as
    | 'all'
    | 'fr'
    | 'bm'
    | 'nko';
  const nkoFilter = (['all', 'attested', 'has_nko'].includes(nkoParam) ? nkoParam : 'all') as
    | 'all'
    | 'attested'
    | 'has_nko';

  const result = searchDictionary({
    q,
    lang,
    nkoFilter,
    limit: Number.isFinite(limit) ? limit : 30,
    offset: Number.isFinite(offset) ? offset : 0,
  });

  return new Response(JSON.stringify(result), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=60',
    },
  });
};
