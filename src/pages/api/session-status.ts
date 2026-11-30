import type { APIRoute } from 'astro';
import { env, json } from '../../lib/server';

export const prerender = false;

export const GET: APIRoute = async ({ url }) => {
  const id = url.searchParams.get('session_id') ?? '';
  if (!/^(cs_(test|live)_|mock_)[A-Za-z0-9_-]{8,200}$/.test(id)) return json({ status: 'unknown' }, 400);
  const row = await env.DB.prepare(
    `SELECT t.token, p.lang FROM access_tokens t JOIN purchases p ON p.id = t.purchase_id
     WHERE p.external_id = ? AND t.revoked = 0 ORDER BY t.created_at LIMIT 1`,
  ).bind(id).first<{ token: string; lang: string }>();
  return json(row ? { status: 'ready', url: `/watch/${row.token}`, lang: row.lang } : { status: 'pending' });
};
