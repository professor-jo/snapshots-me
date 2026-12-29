// Scroll-driven motion. One requestAnimationFrame loop reads the scroll position and
// writes styles straight onto elements, so React never re-renders while scrolling.
import { useEffect, useRef, useState } from 'react';

export const clamp = (v, min = 0, max = 1) => Math.min(max, Math.max(min, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const range = (v, a, b) => clamp((v - a) / (b - a));
export const smoothstep = (t) => t * t * (3 - 2 * t);
export const easeOutCubic = (t) => 1 - (1 - t) ** 3;

// The page scrolls inside #root (see index.css), not the window.
export const getRoot = () => document.getElementById('root') || document.documentElement;

/** Scroll position at which the hero's data points have finished forming the About photo. */
export const photoLanding = (root, photo) => {
    const box = photo.getBoundingClientRect();
    const middle = box.top + box.height / 2 + root.scrollTop;
    const about = document.getElementById('about');
    // Never later than where the "about" link stops, so the link always shows a finished photo
    const link = about ? about.getBoundingClientRect().top + root.scrollTop - 100 : Infinity;
    return Math.max(1, Math.min(middle - root.clientHeight * 0.62, link));
};

export const prefersReducedMotion = () =>
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

const subscribers = new Set();
let raf = 0;
const loop = (time) => {
    subscribers.forEach((fn) => fn(time));
    raf = subscribers.size ? requestAnimationFrame(loop) : 0;
};

export const onFrame = (fn) => {
    subscribers.add(fn);
    if (!raf) raf = requestAnimationFrame(loop);
    return () => subscribers.delete(fn);
};

/**
 * Calls render(p) as the ref's element travels up the screen: p is 0 when its top edge is at
 * `from` and 1 when it reaches `to` (fractions of the screen height, 1 = bottom edge).
 * The value eases towards the scroll position, so wheel steps read as one movement.
 * With reduced motion render is never called and the element keeps its normal styles.
 */
export const useRise = (render, from = 1, to = 0.45) => {
    const ref = useRef(null);
    const draw = useRef(render);

    useEffect(() => {
        const el = ref.current;
        if (!el || prefersReducedMotion()) return undefined;
        const root = getRoot();
        let shown = null;
        let stop = null;
        const frame = () => {
            const vh = root.clientHeight;
            // offsetTop ignores transforms, so moving the element doesn't feed back into p
            let top = -root.scrollTop;
            for (let node = el; node && node !== root; node = node.offsetParent) top += node.offsetTop;
            const target = range(top, vh * from, vh * to);
            if (shown === target) return;
            shown = shown === null || Math.abs(target - shown) < 0.001 ? target : lerp(shown, target, 0.14);
            draw.current(el, shown);
        };
        // Only runs while the element is on screen or close to it
        const observer = new IntersectionObserver(
            ([entry]) => {
                if (entry.isIntersecting) stop = stop || onFrame(frame);
                else if (stop) { stop(); stop = null; }
            },
            { root: document.getElementById('root'), rootMargin: '40% 0px 40% 0px' }
        );
        observer.observe(el);
        return () => {
            observer.disconnect();
            if (stop) stop();
        };
    }, [from, to]);

    return ref;
};

/** A project card starts tipped back, like a laptop lid, and lies flat as it rises. */
export const tiltFlat = (el, p) => {
    const k = 1 - easeOutCubic(p);
    el.style.transformOrigin = '50% 0';
    el.style.transform = k === 0 ? '' : `perspective(1400px) rotateX(${-k * 16}deg) scale(${1 - k * 0.07})`;
    el.style.opacity = k === 0 ? '' : String(1 - k * 0.6);
};

/** True once the element has come into view. Always true with reduced motion. */
export const useSeen = (margin = '0px 0px -15% 0px') => {
    const ref = useRef(null);
    const [seen, setSeen] = useState(prefersReducedMotion);

    useEffect(() => {
        if (seen || !ref.current) return undefined;
        const observer = new IntersectionObserver(
            (entries) => {
                if (!entries.some((entry) => entry.isIntersecting)) return;
                setSeen(true);
                observer.disconnect();
            },
            { root: document.getElementById('root'), rootMargin: margin }
        );
        observer.observe(ref.current);
        return () => observer.disconnect();
    }, [seen, margin]);

    return [ref, seen];
};
