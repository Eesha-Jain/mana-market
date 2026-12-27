'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import './PackagingHero.css';

const products = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const clamp = (value: number) => Math.max(0, Math.min(1, value));
const smooth = (value: number) => value * value * (3 - 2 * value);
const columns = 8;
const rows = 3;

function FeatureIcon({ type }: { type: 'price' | 'upc' | 'export' }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {type === 'price' && <><path d="m3 17 6-6 4 4 8-10" /><path d="M15 5h6v6" /></>}
      {type === 'upc' && <><path d="M3 5v14M7 5v14M10 5v14M14 5v14M18 5v14M21 5v14" /></>}
      {type === 'export' && <><path d="M6 3h8l4 4v6M14 3v5h4M4 17h12M12 13l4 4-4 4" /></>}
    </svg>
  );
}

type Box = {
  id: number;
  product: number;
  column: number;
  row: number;
  width: number;
  height: number;
  shipping?: boolean;
  arriving?: boolean;
};

function findSpace(boxes: Box[], product: number) {
  const width = product % 3 === 0 ? 2 : 1;
  const height = product % 3 === 1 ? 2 : 1;
  for (let column = columns - width; column >= 0; column--) {
    const row = boxes.reduce((top, box) =>
      column < box.column + box.width && column + width > box.column
        ? Math.max(top, box.row + box.height) : top, 0);
    if (row + height <= rows) return { column, row, width, height };
  }
  return null;
}

function landingAtEdge(boxes: Box[], product: number) {
  const width = product % 3 === 0 ? 2 : 1;
  const height = product % 3 === 1 ? 2 : 1;
  const column = columns - width;
  for (let shift = 0; shift <= column; shift++) {
    if (boxes.some(box => box.column < shift)) break;
    const row = boxes.reduce((top, box) => {
      const shifted = box.column - shift;
      return shifted < column + width && shifted + box.width > column
        ? Math.max(top, box.row + box.height) : top;
    }, 0);
    if (row + height <= rows) return { column, row, width, height, shift };
  }
  return null;
}

function settleBoxes(boxes: Box[]) {
  const settled: Box[] = [];
  for (const box of boxes.filter(item => !item.arriving).sort((a, b) => a.row - b.row)) {
    let row = box.row;
    while (row > 0 && !settled.some(other =>
      box.column < other.column + other.width && box.column + box.width > other.column &&
      row - 1 < other.row + other.height && row - 1 + box.height > other.row
    )) row--;
    settled.push({ ...box, row });
  }
  return [...settled, ...boxes.filter(item => item.arriving)];
}

function playSwoosh(context: AudioContext) {
  const duration = .42;
  const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * duration), context.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  const source = context.createBufferSource();
  const filter = context.createBiquadFilter();
  const gain = context.createGain();
  const now = context.currentTime;
  source.buffer = buffer;
  filter.type = 'bandpass';
  filter.Q.value = .8;
  filter.frequency.setValueAtTime(350, now);
  filter.frequency.exponentialRampToValueAtTime(2600, now + .23);
  filter.frequency.exponentialRampToValueAtTime(700, now + duration);
  gain.gain.setValueAtTime(.001, now);
  gain.gain.exponentialRampToValueAtTime(.13, now + .09);
  gain.gain.exponentialRampToValueAtTime(.001, now + duration);
  source.connect(filter).connect(gain).connect(context.destination);
  source.start(now);
  source.stop(now + duration);
}

export function PackagingHero() {
  const scene = useRef<HTMLDivElement>(null);
  const stack = useRef<HTMLDivElement>(null);
  const boxesRef = useRef<Box[]>([]);
  const nextId = useRef(0);
  const audio = useRef<AudioContext | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const [boxes, setBoxes] = useState<Box[]>([]);
  const [hasShipped, setHasShipped] = useState(false);

  const updateBoxes = (next: Box[]) => {
    boxesRef.current = next;
    setBoxes(next);
  };

  useEffect(() => {
    const root = scene.current;
    if (!root) return;
    const items = Array.from(root.querySelectorAll<HTMLElement>('.packaging-item'));
    const press = root.querySelector<HTMLElement>('.packaging-ground-press');
    const chute = root.querySelector<HTMLImageElement>('.packaging-chute img');
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const compact = window.matchMedia('(max-width: 1100px)');
    const preload = products.map(product => {
      const image = new window.Image();
      image.src = `/${product}.png`;
      return image;
    });
    let frame = 0;
    let previous: number | undefined;
    let progress = 0;
    let lastPress = -1;
    const flights = new Set<Animation>();
    const flyers = new Set<HTMLImageElement>();

    const landBox = (product: number, item: HTMLElement) => {
      const space = landingAtEdge(boxesRef.current, product);
      if (!space || !stack.current) return false;
      const id = nextId.current++;
      const { shift, ...placement } = space;
      updateBoxes([...boxesRef.current, { ...placement, product, id, arriving: true }]);
      const origin = item.getBoundingClientRect();
      const target = stack.current.getBoundingClientRect();
      const unit = target.width / columns;
      const rowHeight = target.height / rows;
      const left = target.left + space.column * unit;
      const top = target.bottom - (space.row + space.height) * rowHeight;
      const flyer = document.createElement('img');
      flyer.src = '/packed_package.png';
      flyer.alt = '';
      flyer.className = 'package-flyer';
      Object.assign(flyer.style, {
        left: `${origin.left}px`, top: `${origin.top}px`,
        width: `${origin.width}px`, height: `${origin.height}px`,
      });
      document.body.appendChild(flyer);
      flyers.add(flyer);
      const distance = Math.max(1, top - origin.top);
      const duration = Math.sqrt(2 * distance / 1800);
      const targetWidth = space.width * unit;
      const targetHeight = space.height * rowHeight;
      const keyframes = Array.from({ length: 17 }, (_, step) => {
        const t = step / 16;
        return {
          left: `${origin.left + (left - origin.left) * t}px`,
          top: `${origin.top + distance * t * t}px`,
          width: `${origin.width + (targetWidth - origin.width) * t}px`,
          height: `${origin.height + (targetHeight - origin.height) * t}px`,
          transform: `rotate(${Math.sin(t * Math.PI) * 9}deg)`,
        };
      });
      const animation = flyer.animate(keyframes, {
        duration: duration * 1000, easing: 'linear', fill: 'forwards',
      });
      flights.add(animation);
      animation.onfinish = () => {
        flyer.remove();
        flyers.delete(flyer);
        flights.delete(animation);
        updateBoxes(settleBoxes(boxesRef.current.map(box => box.id === id
          ? { ...box, arriving: false }
          : { ...box, column: box.column - shift })));
      };
      return true;
    };

    const draw = (time: number) => {
      const rootRect = root.getBoundingClientRect();
      const chuteRect = chute?.getBoundingClientRect();
      items.forEach((item, index) => {
        const position = time - index / items.length;
        if (position < 0) {
          item.style.opacity = '0';
          return;
        }
        const phase = position % 1;
        const product = (Math.floor(position) * items.length + index) % products.length;
        const image = item.querySelector<HTMLImageElement>('.packaging-product');
        if (image && image.getAttribute('src') !== `/${products[product]}.png`) image.src = `/${products[product]}.png`;
        const drop = clamp(phase / .12);
        const travel = compact.matches ? clamp(phase / .72) : clamp((phase - .12) / .60);
        const exit = clamp((phase - .80) / .14);
        const mouthX = compact.matches ? rootRect.width * .03 : chuteRect ? chuteRect.left - rootRect.left + chuteRect.width * .72 : rootRect.width * .18;
        const endX = rootRect.width * .7;
        const x = phase < .72 ? mouthX + (endX - mouthX) * travel : rootRect.width * (.7 + (compact.matches ? .34 : .24) * exit);
        item.style.left = `${x}px`;
        item.style.top = '';
        item.style.bottom = '';
        if (!compact.matches && phase < .12 && chuteRect) {
          const height = item.offsetHeight;
          const beltTop = rootRect.height - parseFloat(getComputedStyle(item).bottom) - height;
          const opening = chuteRect.bottom - rootRect.top - height * .8;
          item.style.top = `${opening + (beltTop - opening) * drop * drop}px`;
          item.style.bottom = 'auto';
        } else {
          item.style.top = '';
          item.style.bottom = '';
        }
        const growth = smooth(clamp((drop - .38) / .62));
        const scale = !compact.matches && phase < .12 ? .35 + .65 * growth : 1;
        item.style.transform = `translateX(-50%) scale(${scale})`;
        item.style.visibility = phase >= .94 ? 'hidden' : 'visible';
        item.style.opacity = phase >= .94 ? '0' : '1';
        item.classList.toggle('is-packed', phase >= .765);
      });
      if (press) {
        const cycle = ((time - .73) % .25 + .25) % .25;
        const shake = cycle < .07 ? Math.sin((cycle / .07) * Math.PI) : 0;
        press.style.transform = `translateX(${shake * Math.sin(time * 950) * .35}cqw)`;
        const cycleNumber = Math.floor((time - .8) / .25);
        if (cycleNumber > lastPress) {
          lastPress = cycleNumber;
          press.querySelector('.packager-smoke')?.classList.remove('is-puffing');
          const smoke = press.querySelector<HTMLElement>('.packager-smoke');
          if (smoke) {
            void smoke.offsetWidth;
            smoke.classList.add('is-puffing');
          }
        }
      }
    };

    const tick = (now: number) => {
      const delta = previous === undefined ? 0 : Math.min(now - previous, 50);
      previous = now;
      const next = progress + delta / 24000;
      let landing: number | undefined;
      for (let index = 0; index < items.length; index++) {
        const oldPosition = progress - index / items.length;
        const newPosition = next - index / items.length;
        if (newPosition >= .94 && Math.floor(newPosition - .94) > Math.floor(oldPosition - .94)) {
          landing = (Math.floor(newPosition) * items.length + index) % products.length;
          break;
        }
      }
      if (landing !== undefined && !compact.matches) {
        const index = items.findIndex((_, i) =>
          Math.floor(next - i / items.length - .94) > Math.floor(progress - i / items.length - .94)
        );
        const item = items[index];
        if (!item || !landBox(landing, item)) {
          frame = window.requestAnimationFrame(tick);
          return;
        }
      }
      progress = next;
      draw(progress);
      frame = window.requestAnimationFrame(tick);
    };
    const updateMotion = () => {
      window.cancelAnimationFrame(frame);
      previous = undefined;
      if (motion.matches) {
        draw(.6);
        if (!boxesRef.current.length) {
          const initial: Box[] = [];
          for (let product = 0; product < 3; product++) {
            const space = findSpace(initial, product);
            if (space) initial.push({ ...space, product, id: nextId.current++ });
          }
          updateBoxes(initial);
        }
      } else frame = window.requestAnimationFrame(tick);
    };
    updateMotion();
    motion.addEventListener('change', updateMotion);
    return () => {
      window.cancelAnimationFrame(frame);
      motion.removeEventListener('change', updateMotion);
      flights.forEach(animation => animation.cancel());
      flyers.forEach(flyer => flyer.remove());
      preload.length = 0;
    };
  }, []);

  useEffect(() => () => {
    timers.current.forEach(clearTimeout);
    void audio.current?.close();
    audio.current = null;
  }, []);

  const ship = (id: number) => {
    const box = boxesRef.current.find(item => item.id === id);
    if (!box || box.shipping) return;
    setHasShipped(true);
    try {
      audio.current ??= new AudioContext();
      void audio.current.resume().then(() => {
        if (audio.current) playSwoosh(audio.current);
      }).catch(() => {});
    } catch { /* Audio is optional. */ }
    updateBoxes(boxesRef.current.map(item => item.id === id ? { ...item, shipping: true } : item));
    timers.current.push(setTimeout(() => {
      updateBoxes(settleBoxes(boxesRef.current.filter(item => item.id !== id)));
    }, 650));
  };

  return (
    <main className="packaging-landing">
      <div className="packaging-wall-details" aria-hidden="true">
        <span className="wall-spark wall-spark--left">✦</span>
        <span className="wall-spark wall-spark--right">✦</span>
      </div>
      <section className="packaging-intro" aria-labelledby="packaging-title">
        <h1 id="packaging-title">
          <span className="packaging-title-mana"><span className="packaging-decorative-letter">M</span>AN<span className="packaging-decorative-letter">A</span></span>
          <span>MARKET</span>
        </h1>
        <p>Buy and sell your Magic: The Gathering collectibles.</p>
        <div className="packaging-actions">
          <Link href="/register" className="packaging-cta">Resell Items</Link>
          <Link href="/browse" className="packaging-cta packaging-cta--secondary">Browse Marketplace</Link>
        </div>
      </section>
      <ul className="packaging-features" aria-label="Platform features">
        <li className="packaging-feature packaging-feature--price">
          <FeatureIcon type="price" /> <span>View market price</span>
        </li>
        <li className="packaging-feature packaging-feature--upc">
          <FeatureIcon type="upc" /> <span>Auto-generated listing with UPC code</span>
        </li>
        <li className="packaging-feature packaging-feature--export">
          <FeatureIcon type="export" /> <span>Exports to eBay</span>
        </li>
      </ul>
      <div className="packaging-scene" ref={scene} aria-hidden="true">
        <div className="packaging-floor" />
        <div className="packaging-chute"><img src="/overhead_chute.png" alt="" /></div>
        <div className="packaging-belt"><img src="/conveyer_belt.png" alt="" /></div>
        {products.slice(0, 4).map(product => (
          <div className="packaging-item" key={product} style={{ visibility: 'hidden' }}>
            <img className="packaging-product" src={`/${product}.png`} alt="" />
            <img className="packaging-box" src="/packed_package.png" alt="" />
          </div>
        ))}
        <div className="packaging-ground-press">
          <img className="packager-smoke" src="/smoke.png" alt="" />
          <img src="/ground_packager.png" alt="" />
        </div>
      </div>
      <div className="shipping-stack" ref={stack} aria-label="Packages ready to ship">
          {!hasShipped && boxes.some(box => !box.arriving && !box.shipping) && (
            <span
              className="shipping-hint"
              aria-hidden="true"
              style={{ bottom: `calc(${Math.max(...boxes.filter(box => !box.arriving && !box.shipping).map(box => box.row + box.height))} * var(--stack-row) + 3px)` }}
            >Click to ship</span>
          )}
          {boxes.map(box => (
            <button
              type="button"
              key={box.id}
              className={`shipping-box${box.shipping ? ' is-shipping' : ''}${box.arriving ? ' is-arriving' : ''}`}
              style={{
                left: `calc(${box.column} * var(--stack-unit))`,
                bottom: `calc(${box.row} * var(--stack-row))`,
                width: `calc(${box.width} * var(--stack-unit))`,
                height: `calc(${box.height} * var(--stack-row))`,
              }}
              aria-label={`Ship package ${box.id + 1}`}
              disabled={box.shipping || box.arriving}
              onClick={() => ship(box.id)}
            >
              <img src="/packed_package.png" alt="" />
            </button>
          ))}
      </div>
    </main>
  );
}
