import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import { useEffect, type RefObject } from 'react';

gsap.registerPlugin(ScrollTrigger);

/**
 * Smooth, weighted scrolling for a page's scroll container (`ref`, whose first child is the
 * content), plus a soft fade-up for anything marked `data-reveal` as it comes into view.
 * Wheel and trackpad glide to a stop instead of stepping; touch scrolling stays native. Off
 * entirely under prefers-reduced-motion.
 */
export function useSmoothScroll(ref: RefObject<HTMLElement | null>, active = true, deps: unknown[] = []) {
  useEffect(() => {
    const wrapper = ref.current;
    const content = wrapper?.firstElementChild as HTMLElement | null;
    if (!active || !wrapper || !content || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const lenis = new Lenis({ wrapper, content, lerp: 0.2, wheelMultiplier: 1.15, smoothWheel: true });
    lenis.on('scroll', ScrollTrigger.update);
    const tick = (time: number) => lenis.raf(time * 1000);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);

    return () => {
      gsap.ticker.remove(tick);
      lenis.destroy();
    };
  }, [ref, active]);

  // Reveals: re-scanned when `deps` change (e.g. the list filled in).
  useEffect(() => {
    const wrapper = ref.current;
    if (!active || !wrapper || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const fresh = [...wrapper.querySelectorAll<HTMLElement>('[data-reveal]:not([data-revealed])')];
    if (!fresh.length) return;
    fresh.forEach((el) => (el.dataset.revealed = '1'));
    const triggers = ScrollTrigger.batch(fresh, {
      scroller: wrapper,
      start: 'top 94%',
      once: true,
      onEnter: (batch) =>
        gsap.from(batch, { opacity: 0, y: 14, duration: 0.55, ease: 'power3.out', stagger: 0.045, overwrite: true, clearProps: 'opacity,transform' }),
    });
    return () => triggers.forEach((t) => t.kill());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref, active, ...deps]);
}
