import { createAdminSupabase } from '@/lib/supabase/admin';
import { readBearerToken, verifyAccessToken } from '@/lib/auth/server';

export async function POST(request: Request) {
  const userId = await verifyAccessToken(readBearerToken(request));
  if (!userId) return Response.json({ error: 'Sign in to contact the seller.' }, { status: 401 });

  let itemId = '';
  try {
    const body = await request.json() as { itemId?: unknown };
    itemId = typeof body.itemId === 'string' ? body.itemId : '';
  } catch {
    return Response.json({ error: 'Invalid listing request.' }, { status: 400 });
  }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(itemId)) {
    return Response.json({ error: 'Invalid listing.' }, { status: 400 });
  }

  try {
    const admin = createAdminSupabase();
    const { data: listing, error: listingError } = await admin
      .from('marketplace_public_listings')
      .select('seller_id')
      .eq('item_id', itemId)
      .eq('status', 'active')
      .maybeSingle();
    if (listingError || !listing) {
      return Response.json({ error: 'This listing is no longer available.' }, { status: 404 });
    }
    if (listing.seller_id === userId) {
      return Response.json({ error: 'You cannot contact yourself about your own listing.' }, { status: 400 });
    }

    const { data: seller, error: sellerError } = await admin.auth.admin.getUserById(listing.seller_id);
    const email = seller?.user?.email?.trim();
    if (sellerError || !email) {
      return Response.json({ error: 'The seller does not have a contact email available.' }, { status: 404 });
    }
    return Response.json({ email });
  } catch (error) {
    console.error('[marketplace] seller contact lookup failed', error);
    return Response.json({ error: 'Could not load seller contact information.' }, { status: 500 });
  }
}
