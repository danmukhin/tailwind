import { useEffect, useState } from 'react';
import { useDarkTheme } from './theme.ts';

/**
 * Minigames in the dark theme (2026-12-16, the user: "dark mode minigame thing doesnt look good").
 * The twenty games draw with fixed light colours (white sky, pale blues, navy ink). Turning the
 * whole game over with a CSS invert made it muddy and a different dark from the rest of the app,
 * so instead every colour a game draws goes through `darkColor`:
 *  - whites, pale blues and greys, and navy ink (anything near grey) swap ends onto the app's own
 *    graphite ramp: white sky becomes the dark panel, navy lines become light lines, keeping a
 *    little of their tint;
 *  - real colours (rarity, gold, red, orange) stay as they are, and dark ones (jade, maroon) are
 *    lifted so they show on a dark panel;
 *  - see-through dark (shadows) stays a shadow.
 * SVG and HTML games are remapped in the DOM (`useDarkGame`), canvas games as they draw
 * (`darkenCanvas`). Nothing changes in the light theme.
 */

const cache = new Map<string, string>();

function parse(c: string): [number, number, number, number] | null {
  const s = c.trim().toLowerCase();
  if (s === 'white') return [255, 255, 255, 1];
  if (s === 'black') return [0, 0, 0, 1];
  let m = /^#([0-9a-f]{3,8})$/.exec(s);
  if (m) {
    let h = m[1]!;
    if (h.length === 3 || h.length === 4) h = [...h].map((x) => x + x).join('');
    if (h.length !== 6 && h.length !== 8) return null;
    const n = (i: number) => parseInt(h.slice(i, i + 2), 16);
    return [n(0), n(2), n(4), h.length === 8 ? n(6) / 255 : 1];
  }
  m = /^rgba?\(([^)]+)\)$/.exec(s);
  if (m) {
    const p = m[1]!.split(/[\s,/]+/).filter(Boolean);
    if (p.length < 3) return null;
    const ch = (v: string) => (v.endsWith('%') ? (parseFloat(v) * 255) / 100 : parseFloat(v));
    const a = p[3] == null ? 1 : p[3].endsWith('%') ? parseFloat(p[3]) / 100 : parseFloat(p[3]);
    return [ch(p[0]!), ch(p[1]!), ch(p[2]!), a];
  }
  return null;
}

const clamp255 = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
const out = (r: number, g: number, b: number, a: number) =>
  a >= 1 ? `rgb(${clamp255(r)}, ${clamp255(g)}, ${clamp255(b)})` : `rgba(${clamp255(r)}, ${clamp255(g)}, ${clamp255(b)}, ${Math.round(a * 1000) / 1000})`;

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0) * 255, f(8) * 255, f(4) * 255];
}

/** One colour, light theme to dark theme. Anything it can't read (none, url(#…), currentColor) passes through. */
export function darkColor(c: string): string {
  const hit = cache.get(c);
  if (hit != null) return hit;
  const p = parse(c);
  let res = c;
  if (p) {
    const [r, g, b, a] = p;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const chroma = max - min;
    const l = (max + min) / 2 / 255;
    if (chroma < 64) {
      if (a < 0.65 && l < 0.35) {
        // A shadow: still a shadow, a touch stronger on a dark panel.
        res = out(0, 0, 0, Math.min(1, a * 1.3));
      } else {
        // Near grey: swap ends onto graphite (white → 29, navy ink → ~230), keeping some tint.
        const t = Math.max(0, Math.min(1, (l - 0.13) / 0.87));
        const grey = (0.9 - t * 0.785) * 255;
        const mean = (r + g + b) / 3;
        res = out(grey + (r - mean) * 0.55 - 1, grey + (g - mean) * 0.55, grey + (b - mean) * 0.55 + 4, a);
      }
    } else if (l < 0.4) {
      // A real colour that's too dark for a dark panel (jade, maroon): lift it, a little softer.
      const rn = r / 255;
      const gn = g / 255;
      const bn = b / 255;
      const d = (max - min) / 255;
      const h =
        max === r ? 60 * (((gn - bn) / d) % 6) : max === g ? 60 * ((bn - rn) / d + 2) : 60 * ((rn - gn) / d + 4);
      const s = d / (1 - Math.abs(2 * l - 1));
      const [R, G, B] = hslToRgb((h + 360) % 360, Math.min(1, s * 0.7), 0.56);
      res = out(R, G, B, a);
    }
  }
  cache.set(c, res);
  return res;
}

const COLOUR_TOKEN = /#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)|\bwhite\b|\bblack\b/g;
/** Every colour inside a CSS value (a gradient, a box-shadow), remapped. */
export const darkCss = (v: string) => (COLOUR_TOKEN.test(v) ? ((COLOUR_TOKEN.lastIndex = 0), v.replace(COLOUR_TOKEN, darkColor)) : v);

/** A canvas game's drawing context, drawing in dark colours from now on. */
export function darkenCanvas(g: CanvasRenderingContext2D) {
  const proto = CanvasRenderingContext2D.prototype;
  for (const prop of ['fillStyle', 'strokeStyle', 'shadowColor'] as const) {
    const d = Object.getOwnPropertyDescriptor(proto, prop);
    if (!d?.get || !d.set) continue;
    const { get, set } = d;
    Object.defineProperty(g, prop, {
      configurable: true,
      get: () => get.call(g),
      set: (v: unknown) => set.call(g, typeof v === 'string' ? darkCss(v) : v),
    });
  }
  const wrap = <A extends unknown[]>(make: (...args: A) => CanvasGradient) => (...args: A) => {
    const grad = make(...args);
    const add = grad.addColorStop.bind(grad);
    grad.addColorStop = (offset, colour) => add(offset, darkCss(colour));
    return grad;
  };
  g.createLinearGradient = wrap(g.createLinearGradient.bind(g));
  g.createRadialGradient = wrap(g.createRadialGradient.bind(g));
}

const ATTRS = ['fill', 'stroke', 'stop-color', 'flood-color'];
const STYLES = ['fill', 'stroke', 'stop-color', 'color', 'background-color', 'background-image', 'border-color', 'box-shadow'];

/**
 * Remaps the colours a game sets on its elements (SVG fill and stroke attributes, inline styles),
 * now and as it changes them, while the dark theme is on. What it wrote is remembered per element,
 * so its own writes aren't remapped twice. Returns a callback ref for the game's container.
 */
export function useDarkGame(): (el: HTMLElement | null) => void {
  const dark = useDarkTheme();
  const [root, setRoot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (!dark || !root) return;
    const written = new WeakMap<Element, Map<string, string>>();
    const mine = (el: Element) => {
      let m = written.get(el);
      if (!m) written.set(el, (m = new Map()));
      return m;
    };
    const fixAttr = (el: Element, name: string) => {
      const v = el.getAttribute(name);
      if (!v || mine(el).get(name) === v) return;
      const next = darkCss(v);
      mine(el).set(name, next);
      if (next !== v) el.setAttribute(name, next);
    };
    const fixStyle = (el: Element) => {
      const st = (el as HTMLElement).style;
      if (!st || !st.length) return;
      const m = mine(el);
      for (const name of STYLES) {
        const v = st.getPropertyValue(name);
        if (!v || m.get(`s:${name}`) === v) continue;
        const next = darkCss(v);
        if (next !== v) st.setProperty(name, next, st.getPropertyPriority(name));
        m.set(`s:${name}`, st.getPropertyValue(name));
      }
    };
    const fixTree = (el: Element) => {
      for (const a of ATTRS) if (el.hasAttribute(a)) fixAttr(el, a);
      fixStyle(el);
      for (const child of el.querySelectorAll('*')) {
        for (const a of ATTRS) if (child.hasAttribute(a)) fixAttr(child, a);
        fixStyle(child);
      }
    };
    fixTree(root);
    const obs = new MutationObserver((records) => {
      for (const r of records) {
        if (r.type === 'childList') r.addedNodes.forEach((n) => n instanceof Element && fixTree(n));
        else if (r.target instanceof Element) {
          if (r.attributeName === 'style') fixStyle(r.target);
          else if (r.attributeName) fixAttr(r.target, r.attributeName);
        }
      }
    });
    obs.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: [...ATTRS, 'style'] });
    return () => obs.disconnect();
  }, [dark, root]);
  return setRoot;
}

/** For canvas games: whether to draw dark. */
export const isDarkTheme = () => document.documentElement.classList.contains('dark');
