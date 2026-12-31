import { requireApiAuth } from '@/lib/auth/server';
import { searchItem } from '@/lib/search/itemSearch';
import { serverEnv } from '@/lib/env/server';

async function handleSearch(
  request: Request,
  input: { q?: string; upc?: string; sku?: string; refresh?: boolean; packType?: string },
) {
  const auth = await requireApiAuth(request);
  if (auth instanceof Response) return auth;

  const q = input.q?.trim() ?? '';
  const upc = input.upc?.trim() || undefined;
  const sku = input.sku?.trim() || undefined;
  const forceRefresh = input.refresh === true;
  const packType = input.packType?.trim() || undefined;

  if (!q && !upc && !sku) {
    return Response.json(
      { error: 'Provide at least ?q=, ?upc=, or ?sku=' },
      { status: 400 },
    );
  }

  try {
    const result = await searchItem(q, upc, sku, { forceRefresh, packType });
    const providerCooldownMs = upc
      ? serverEnv('UPCITEMDB_API_KEY')
        ? 2_000
        : 10_000
      : 150;
    return Response.json({ ...result, providerCooldownMs });
  } catch (err) {
    console.error('[search]', err);
    const message = err instanceof Error ? err.message : 'Search failed';
    return Response.json(
      { error: 'Search failed', detail: message },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Request body must be valid JSON' }, { status: 400 });
  }
  if (!body || typeof body !== 'object') {
    return Response.json({ error: 'Request body must be an object' }, { status: 400 });
  }
  const input = body as Record<string, unknown>;
  return handleSearch(request, {
    q: typeof input.q === 'string' ? input.q : '',
    upc: typeof input.upc === 'string' ? input.upc : undefined,
    sku: typeof input.sku === 'string' ? input.sku : undefined,
    refresh: input.refresh === true,
    packType: typeof input.packType === 'string' ? input.packType : undefined,
  });
}

/** Backwards-compatible query-string entry point for existing clients. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  return handleSearch(request, {
    q: url.searchParams.get('q') ?? '',
    upc: url.searchParams.get('upc') ?? undefined,
    sku: url.searchParams.get('sku') ?? undefined,
    refresh: url.searchParams.get('refresh') === '1',
    packType: url.searchParams.get('packType') ?? undefined,
  });
}
