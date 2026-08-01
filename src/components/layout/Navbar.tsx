'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { SITE_NAME } from '@/brand';
import { logout } from '@/lib/auth/client';
import { useAuth } from '@/contexts/AuthContext';
import { useInventory } from '@/contexts/InventoryContext';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { BrandWordmark } from '@/components/ui/BrandWordmark';
import { WORKFLOW_STATUS } from '@/types';
import { isItemPending } from '@/utils/items';

function formatBadgeCount(n: number): string {
  if (n > 999) return '999+';
  return String(n);
}

export function Navbar() {
  const { user } = useAuth();
  const { items } = useInventory();
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);

  const draftCount = items.filter(i => i.workflowStatus === WORKFLOW_STATUS.Draft).length;
  const pendingLookupCount = items.filter(isItemPending).length;
  // Always show draft volume — never replace it with the small "lookups in flight" count.
  const badgeCount = draftCount;
  const badgeLabel =
    pendingLookupCount > 0
      ? `${draftCount} draft${draftCount !== 1 ? 's' : ''} · ${pendingLookupCount} lookup${
          pendingLookupCount !== 1 ? 's' : ''
        } running`
      : `${draftCount} draft${draftCount !== 1 ? 's' : ''}`;
  const badgePendingLookups = pendingLookupCount > 0;

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

  const closeMenu = () => setMenuOpen(false);

  return (
    <nav className="navbar">
      <Link href="/" className="navbar-brand" aria-label={SITE_NAME}>
        <BrandLogo variant="nav" decorative />
        <BrandWordmark />
      </Link>

      {user && (
        <>
          <button
            type="button"
            className="navbar-menu-btn"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={menuOpen}
            aria-controls="navbar-links"
            onClick={() => setMenuOpen(open => !open)}
          >
            <span className="navbar-menu-icon" aria-hidden="true">
              <span />
              <span />
              <span />
            </span>
          </button>

          <div
            id="navbar-links"
            className={`navbar-links${menuOpen ? ' navbar-links--open' : ''}`}
          >
            <Link
              href="/manage"
              className={`nav-link${pathname === '/manage' ? ' active' : ''}`}
              onClick={closeMenu}
            >
              Manage
              {badgeCount > 0 && (
                <span
                  className={`nav-badge ${badgePendingLookups ? 'nav-badge--pending' : 'nav-badge--ready'}`}
                  title={badgeLabel}
                  aria-label={badgeLabel}
                  data-digits={String(formatBadgeCount(badgeCount)).length}
                >
                  {formatBadgeCount(badgeCount)}
                </span>
              )}
            </Link>
            <Link
              href="/upload"
              className={`nav-link${pathname === '/upload' ? ' active' : ''}`}
              onClick={closeMenu}
            >
              Upload
            </Link>
            <Link
              href="/settings"
              className={`nav-link${pathname === '/settings' ? ' active' : ''}`}
              onClick={closeMenu}
            >
              Settings
            </Link>
          </div>
        </>
      )}

      {user ? (
        <div className="navbar-user">
          <span className="navbar-user-name">{user.name}</span>
          <button className="btn-ghost btn-sm" onClick={logout}>Sign out</button>
        </div>
      ) : (
        <div className="navbar-user">
          <Link href="/login" className="btn-ghost btn-sm">Sign in</Link>
          <Link href="/register" className="btn-primary btn-sm">Register</Link>
        </div>
      )}
    </nav>
  );
}
