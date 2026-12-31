'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowDownUp, ArrowRight, Check, ChevronDown, CircleHelp, Heart, Search, ShieldAlert, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useInventoryActions } from '@/contexts/InventoryContext';
import { useToast } from '@/contexts/ToastContext';
import { getAccessToken, getSupabase } from '@/lib/supabase/client';
import { markManaMarketListingSoldAction } from '@/lib/marketplaces/actions';
import type { UserItem } from '@/types';
import './page.css';

interface PublicListing {
  item_id: string;
  seller_id: string;
  seller_name: string;
  title: string;
  description: string;
  category: string | null;
  condition: string | null;
  quantity: number;
  price: number;
  market_price: number | null;
  image_urls: string[];
  published_at: string;
}

const money = (n: number) => `$${n.toFixed(2)}`;

export default function BrowsePage() {
  const { user } = useAuth();
  const { updateItem } = useInventoryActions();
  const toast = useToast();
  const router = useRouter();
  const [listings, setListings] = useState<PublicListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [condition, setCondition] = useState('Any condition');
  const [priceOnly, setPriceOnly] = useState(false);
  const [sort, setSort] = useState('Newest');
  const [selected, setSelected] = useState<PublicListing | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void (async () => {
      try {
        const { data, error } = await getSupabase()
          .from('marketplace_public_listings')
          .select('item_id,seller_id,seller_name,title,description,category,condition,quantity,price,market_price,image_urls,published_at')
          .eq('status', 'active')
          .order('published_at', { ascending: false });
        if (!active) return;
        if (error) throw error;
        setListings((data ?? []) as PublicListing[]);
        setLoadError('');
      } catch (error) {
        if (!active) return;
        console.error('[marketplace] fetch public listings', error);
        setLoadError('Marketplace listings could not be loaded. Please try again.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, []);

  const filtered = useMemo(() => {
    const text = query.trim().toLowerCase();
    let result = listings.filter(item =>
      (!text || `${item.title} ${item.category ?? ''} ${item.seller_name}`.toLowerCase().includes(text)) &&
      (condition === 'Any condition' || (item.condition ?? '').toLowerCase().includes(condition.toLowerCase())) &&
      (!priceOnly || (item.market_price != null && item.price < item.market_price)),
    );
    if (sort === 'Price: low to high') result = [...result].sort((a, b) => a.price - b.price);
    if (sort === 'Price: high to low') result = [...result].sort((a, b) => b.price - a.price);
    return result;
  }, [listings, query, condition, priceOnly, sort]);

  async function contactSeller(item: PublicListing) {
    if (!user) {
      router.push(`/login?next=${encodeURIComponent('/browse')}`);
      return;
    }
    try {
      const token = await getAccessToken();
      if (!token) throw new Error('Please sign in again to contact the seller.');
      const response = await fetch('/api/marketplace/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ itemId: item.item_id }),
      });
      const result = await response.json() as { email?: string; error?: string };
      if (!response.ok || !result.email) throw new Error(result.error || 'Could not open seller contact.');
      const subject = encodeURIComponent(`Interested in ${item.title}`);
      const body = encodeURIComponent(`Hi ${item.seller_name},\n\nI’m interested in your ${item.title} listing at ${money(item.price)}. Is it still available?\n\nI understand that payment and shipping are arranged directly between us.\n\nThanks!`);
      window.location.href = `mailto:${result.email}?subject=${subject}&body=${body}`;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not contact the seller.');
    }
  }

  async function markSold(item: PublicListing) {
    try {
      setBusyId(item.item_id);
      const token = await getAccessToken();
      if (!token) throw new Error('Please sign in again.');
      const updated = await markManaMarketListingSoldAction(token, item.item_id);
      updateItem(item.item_id, updated as Partial<UserItem>);
      setListings(current => current.filter(listing => listing.item_id !== item.item_id));
      if (selected?.item_id === item.item_id) setSelected(null);
      toast.success('Marked sold and removed from Mana Market.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not update this listing.');
    } finally {
      setBusyId(null);
    }
  }

  return <main className="market-page">
    <header className="market-hero">
      <div className="market-hero-top"><span className="market-kicker"><Sparkles size={13}/> THE GATHERING PLACE</span><span className="market-live"><i/> COMMUNITY MARKETPLACE</span></div>
      <h1>Find your next <em>favorite.</em></h1>
      <p>Great cards, good people, and trades waiting to happen.</p>
      <label className="market-search"><Search size={20}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search cards, categories, sellers…"/><kbd>⌘ K</kbd></label>
      <div className="market-quick"><span>Browse by:</span><button onClick={() => {setQuery('');setCondition('Any condition');setPriceOnly(false)}}>All listings</button><button onClick={() => setQuery('Commander')}>Commander</button><button onClick={() => setPriceOnly(value => !value)}>Below market</button></div>
    </header>
    <section className="market-content">
      <div className="market-title-row"><div><span className="market-overline">FROM THE COMMUNITY</span><h2>Cards worth a closer look</h2></div><span className="market-count">{loading ? 'Loading…' : `${filtered.length} listings`}</span></div>
      <div className="market-controls"><label className="market-filter-search"><Search size={15}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search listings"/></label><label className="market-select"><SlidersHorizontal size={15}/><select value={condition} onChange={e => setCondition(e.target.value)}><option>Any condition</option><option>New</option><option>Like New</option><option>Very Good</option><option>Good</option><option>Acceptable</option><option>For Parts or Not Working</option></select><ChevronDown size={14}/></label><label className="market-select"><ArrowDownUp size={15}/><select value={sort} onChange={e => setSort(e.target.value)}><option>Newest</option><option>Price: low to high</option><option>Price: high to low</option></select><ChevronDown size={14}/></label><label className={`market-toggle ${priceOnly ? 'is-on' : ''}`}><input type="checkbox" checked={priceOnly} onChange={e => setPriceOnly(e.target.checked)}/><span className="market-check">{priceOnly && <Check size={12}/>}</span> Below market</label></div>
      {loading && <div className="market-empty"><span className="spinner"/><p>Loading community listings…</p></div>}
      {!loading && loadError && <div className="market-empty"><h3>Couldn’t load listings</h3><p>{loadError}</p><button onClick={() => window.location.reload()}>Try again</button></div>}
      {!loading && !loadError && <div className="market-grid">{filtered.map(item => {const below = item.market_price != null && item.market_price > 0 && item.price < item.market_price; const discount = below ? Math.round((1 - item.price / item.market_price!) * 100) : 0; const image = item.image_urls[0]; const mine = user?.id === item.seller_id; return <article className="market-card" key={item.item_id}><button className="market-card-image" onClick={() => setSelected(item)} aria-label={`View ${item.title}`}>{image ? <img src={image} alt={item.title}/> : <span className="market-image-placeholder" aria-hidden="true"/>}{below && <span className="market-deal">{discount}% below market</span>}<span className="market-heart"><Heart size={15}/></span></button><div className="market-card-body"><div className="market-card-set">{item.category || 'Trading card'}</div><button className="market-card-title" onClick={() => setSelected(item)}>{item.title}</button><div className="market-card-condition"><span>{item.condition || 'Condition not specified'}</span><span>·</span><span>{item.quantity} available</span></div><div className="market-price-row"><strong>{money(item.price)}</strong><span>{item.market_price != null ? `Market ${money(item.market_price)}` : 'Market price unavailable'}</span></div><button className="market-seller" onClick={() => setSelected(item)}><span className="market-avatar">{item.seller_name[0]?.toUpperCase() ?? 'M'}</span><span><b>{item.seller_name}</b><small>View seller’s other listings</small></span><ArrowRight size={14}/></button>{mine ? <button className="market-details-btn" disabled={busyId === item.item_id} onClick={() => void markSold(item)}>{busyId === item.item_id ? 'Updating…' : 'Mark sold & remove'}</button> : <button className="market-details-btn" onClick={() => setSelected(item)}>View details <ArrowRight size={14}/></button>}</div></article>})}</div>}
      {!loading && !loadError && filtered.length === 0 && <div className="market-empty"><Search size={24}/><h3>{listings.length ? 'No cards found' : 'No marketplace listings yet'}</h3><p>{listings.length ? 'Try a different search or clear a filter.' : 'When sellers list cards on Mana Market, they’ll appear here.'}</p>{listings.length > 0 && <button onClick={() => {setQuery('');setCondition('Any condition');setPriceOnly(false)}}>Clear filters</button>}</div>}
      <aside className="market-note"><span className="market-note-icon"><CircleHelp size={18}/></span><p><strong>A note about buying and selling</strong><br/>Mana Market is a place to discover cards and connect with each other. The website does not handle payments, shipping, or transactions. Buyers and sellers arrange everything directly over email. Once an item sells, the seller can mark it sold and remove it from the marketplace.</p></aside>
    </section>
    {selected && <div className="market-modal-backdrop" onMouseDown={e => {if(e.target===e.currentTarget)setSelected(null)}}><section className="market-modal" role="dialog" aria-modal="true" aria-label={`${selected.title} details`}><button className="market-modal-close" onClick={() => setSelected(null)} aria-label="Close"><X size={19}/></button><div className="market-modal-image">{selected.image_urls[0] ? <img src={selected.image_urls[0]} alt={selected.title}/> : <span className="market-image-placeholder" aria-hidden="true"/>}</div><div className="market-modal-info"><span className="market-overline">COMMUNITY LISTING</span><h2>{selected.title}</h2><p className="market-modal-set">{selected.category || 'Trading card'}</p><div className="market-modal-prices"><strong>{money(selected.price)}</strong><span>{selected.market_price != null ? `Market price ${money(selected.market_price)}` : 'Market price unavailable'}</span></div><div className="market-modal-facts"><span>Condition</span><b>{selected.condition || 'Not specified'}</b><span>Quantity</span><b>{selected.quantity}</b><span>Seller</span><b>{selected.seller_name}</b></div><p className="market-modal-description">{selected.description || 'No additional description provided.'}</p><section className="market-seller-more"><strong>More from {selected.seller_name}</strong>{listings.filter(item => item.seller_id === selected.seller_id && item.item_id !== selected.item_id).slice(0, 4).map(item => <button key={item.item_id} onClick={() => setSelected(item)}><span>{item.title}</span><b>{money(item.price)}</b></button>)}{listings.filter(item => item.seller_id === selected.seller_id && item.item_id !== selected.item_id).length === 0 && <p>No other active listings from this seller.</p>}</section>{user?.id === selected.seller_id ? <button className="market-contact" disabled={busyId === selected.item_id} onClick={() => void markSold(selected)}>{busyId === selected.item_id ? 'Updating…' : 'Mark sold & remove'} <ArrowRight size={16}/></button> : <button className="market-contact" onClick={() => void contactSeller(selected)}>{user ? 'Contact seller by email' : 'Sign in to contact seller'} <ArrowRight size={16}/></button>}<p className="market-modal-disclaimer"><ShieldAlert size={15}/> Payment and shipping are arranged directly between buyer and seller by email.</p>{!user && <Link href={`/login?next=${encodeURIComponent('/browse')}`} className="market-login-link">Already have an account? Sign in</Link>}</div></section></div>}
  </main>;
}
