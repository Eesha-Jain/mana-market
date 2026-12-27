'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { ScanBarcode, Layers2, Zap } from 'lucide-react';
import './DragonHeroScene.css';

export function DragonHeroScene() {
  const router = useRouter();
  const [upc, setUpc] = useState('');

  const submitUpc = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = upc.trim();
    if (!value) return;
    router.push(`/register?upc=${encodeURIComponent(value)}`);
  };

  return (
    <main className="mystic-landing">
      <Image
        src="/mystic-heroes.png"
        alt=""
        fill
        priority
        sizes="100vw"
        className="mystic-backdrop-image"
      />
      <svg className="mystic-fog-defs" aria-hidden="true" focusable="false">
        <filter id="mystic-edge-mist" x="-15%" y="-15%" width="130%" height="130%" colorInterpolationFilters="sRGB">
          <feTurbulence type="fractalNoise" baseFrequency="0.011 0.04" numOctaves="3" seed="11" result="mist-noise" />
          <feColorMatrix
            in="mist-noise"
            type="matrix"
            values="0 0 0 0 .64 0 0 0 0 .7 0 0 0 0 .76 1 1 1 0 -1.24"
          />
          <feGaussianBlur stdDeviation="5" />
        </filter>
      </svg>
      <div className="mystic-edge-fog" aria-hidden="true" />
      <div className="mystic-vignette" aria-hidden="true" />

      <section className="mystic-title-area" aria-labelledby="mystic-title">
        <h1 id="mystic-title">
          <span className="mystic-title-first">
            <span className="mystic-title-swash mystic-title-swash--left">M</span>AN
            <span className="mystic-title-swash mystic-title-swash--right">A</span>
          </span>
          <span className="mystic-title-second">MARKET</span>
        </h1>
        <p className="mystic-subtitle" id="about">
          Turn your Magic collection into listings.
          <br />
          Without the friction.
        </p>

        <div className="mystic-benefits" id="how-it-works">
          <article className="mystic-benefit">
            <ScanBarcode aria-hidden="true" />
            <div>
              <h2>Sell in Seconds</h2>
              <p>Just enter a UPC code</p>
            </div>
          </article>
          <article className="mystic-benefit">
            <Layers2 aria-hidden="true" />
            <div>
              <h2>Pre-Filled Listings</h2>
              <p>Details, images, and prices loaded automatically</p>
            </div>
          </article>
          <article className="mystic-benefit">
            <Zap aria-hidden="true" />
            <div>
              <h2>Reach More Buyers</h2>
              <p>List across marketplaces from one workspace</p>
            </div>
          </article>
        </div>

        <form className="mystic-upc-form" onSubmit={submitUpc}>
          <label className="mystic-upc-input-wrap">
            <ScanBarcode aria-hidden="true" />
            <span className="sr-only">UPC code</span>
            <input
              inputMode="numeric"
              autoComplete="off"
              name="upc"
              placeholder="Enter UPC code (e.g. 195166211906)"
              value={upc}
              onChange={event => setUpc(event.target.value)}
              required
            />
          </label>
          <button className="mystic-upc-submit" type="submit">
            List It <span aria-hidden="true">→</span>
          </button>
        </form>

        <p className="mystic-browse-prompt">
          <span aria-hidden="true" />
          <Link href="/browse">Or browse our marketplace</Link>
          <span aria-hidden="true" />
        </p>
      </section>

    </main>
  );
}
