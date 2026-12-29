import { useEffect, useRef, useState } from 'react';
import PropTypes from '../utils/propTypes';
import { clamp, getRoot, lerp, onFrame, photoLanding, prefersReducedMotion, range } from '../scrollMotion';

// The first layer of a CNN, run on the About photo in the browser: 3×3 filter, then ReLU.
// Scrolling slides the filter down the photo; the buttons apply one filter to all of it.
// The filters are the classic hand-written ones (Sobel, Laplacian), not trained weights.
const FILTERS = [
    { id: 'photo', label: 'input' },
    { id: 'vertical', label: 'vertical', kernel: [-1, 0, 1, -2, 0, 2, -1, 0, 1], gain: 1.7 },
    { id: 'horizontal', label: 'horizontal', kernel: [-1, -2, -1, 0, 0, 0, 1, 2, 1], gain: 1.7 },
    { id: 'outline', label: 'outline', kernel: [-1, -1, -1, -1, 8, -1, -1, -1, -1], gain: 1.1 },
];
const SCAN_WITH = 'outline'; // used while scrolling and under the pointer
const WIDTH = 340; // the photo is convolved at this width
const SWEEP = 1300; // ms for a button's filter to cover the photo
const ROWS = 7; // passes the filter makes across the photo while scrolling

// Weak activations are navy, strong ones go through blue to highlighter yellow
const STOPS = [[14, 22, 41], [47, 111, 219], [255, 224, 102]];
const PALETTE = Array.from({ length: 256 }, (_, i) => {
    const t = (i / 255) * 2;
    const k = Math.min(1, Math.floor(t));
    return STOPS[k].map((c, n) => lerp(c, STOPS[k + 1][n], t - k));
});

const sumAt = ({ grey, w }, kernel, x, y) => {
    let sum = 0;
    for (let k = 0; k < 9; k++) sum += kernel[k] * grey[(y - 1 + ((k / 3) | 0)) * w + x - 1 + (k % 3)];
    return sum;
};

const convolve = (img) => {
    const w = WIDTH;
    const h = Math.round((w * img.naturalHeight) / img.naturalWidth);
    const make = () => Object.assign(document.createElement('canvas'), { width: w, height: h });
    const photo = make();
    const ctx = photo.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, w, h);
    const { data } = ctx.getImageData(0, 0, w, h);
    const input = { w, h, grey: new Uint8Array(w * h) };
    for (let i = 0; i < w * h; i++) input.grey[i] = Math.round(0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2]);

    const maps = { photo };
    FILTERS.filter((f) => f.kernel).forEach(({ id, kernel, gain }) => {
        const map = make();
        const mapCtx = map.getContext('2d');
        const out = mapCtx.createImageData(w, h);
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const inside = x > 0 && y > 0 && x < w - 1 && y < h - 1;
                const value = inside ? Math.max(0, sumAt(input, kernel, x, y)) : 0;
                const colour = PALETTE[Math.min(255, (value * gain) | 0)];
                const at = (y * w + x) * 4;
                out.data[at] = colour[0];
                out.data[at + 1] = colour[1];
                out.data[at + 2] = colour[2];
                out.data[at + 3] = 255;
            }
        }
        mapCtx.putImageData(out, 0, 0);
        maps[id] = map;
    });
    return { input, maps };
};

const Grid = ({ cells, className }) => (
    <span className={`grid grid-cols-3 rounded border text-center tabular-nums ${className}`}>
        {cells.map((value, i) => <span key={i} className="w-[2.7em] py-0.5">{value}</span>)}
    </span>
);

Grid.propTypes = {
    cells: PropTypes.node.isRequired,
    className: PropTypes.string.isRequired,
};

const ConvPhoto = ({ children, ...props }) => {
    const [mode, setMode] = useState('photo');
    const [ready, setReady] = useState(false);
    const live = useRef({ mode: 'photo', since: 0, pointer: null });
    const img = useRef(null);
    const overlay = useRef(null);
    const thumbs = useRef({});
    const pixels = useRef(null);
    const result = useRef(null);

    const choose = (id) => {
        live.current.mode = id;
        live.current.since = performance.now();
        setMode(id);
    };

    useEffect(() => {
        const photo = img.current;
        const canvas = overlay.current;
        const root = getRoot();
        const still = prefersReducedMotion();
        let stop = null;
        let observer = null;
        let drawn = '';

        const begin = () => {
            const ctx = canvas.getContext('2d');
            const done = ctx && convolve(photo);
            if (!done) return; // the plain photo stays
            const { input, maps } = done;
            FILTERS.forEach(({ id }) => {
                const thumb = thumbs.current[id];
                thumb.width = input.w / 2;
                thumb.height = input.h / 2;
                thumb.getContext('2d').drawImage(maps[id], 0, 0, thumb.width, thumb.height);
            });
            setReady(true);

            // The sum written out for the nine pixels at the window's centre
            let spot = { x: 0.5, y: 0.58 }; // as fractions of the photo
            const writeSum = (id) => {
                const { kernel } = FILTERS.find((f) => f.id === (id === 'photo' ? SCAN_WITH : id));
                const px = clamp(Math.round(spot.x * input.w), 1, input.w - 2);
                const py = clamp(Math.round(spot.y * input.h), 1, input.h - 2);
                [...pixels.current.firstChild.children].forEach((el, k) => {
                    el.textContent = input.grey[(py - 1 + ((k / 3) | 0)) * input.w + px - 1 + (k % 3)];
                });
                result.current.textContent = Math.max(0, sumAt(input, kernel, px, py));
            };

            const frame = (time) => {
                const { mode: id, since, pointer } = live.current;
                const w = photo.clientWidth;
                const h = photo.clientHeight;
                const landed = photo.style.opacity === '';
                const top = photo.getBoundingClientRect().top;
                const vh = root.clientHeight;

                // Scrolling carries the filter from the top of the photo to the bottom
                const from = photoLanding(root, photo) + vh * 0.03;
                const to = Math.max(from + vh * 0.3, top + h + root.scrollTop - vh * 0.6);
                const scroll = still ? 0 : range(root.scrollTop, from, to);
                const sweep = still ? 1 : clamp((time - since) / SWEEP);

                const state = [id, w, h, landed, scroll, id === 'photo' ? 1 : sweep, pointer?.x, pointer?.y].join();
                if (state === drawn) return;
                drawn = state;

                const dpr = Math.min(2, window.devicePixelRatio || 1);
                if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
                    canvas.width = Math.round(w * dpr);
                    canvas.height = Math.round(h * dpr);
                }
                ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
                ctx.clearRect(0, 0, w, h);
                if (!landed) return;

                const box = clamp(w * 0.17, 54, 96);
                const scale = input.w / w;
                const paint = (map, x, y, pw, ph) => {
                    if (pw > 0 && ph > 0) ctx.drawImage(map, x * scale, y * scale, pw * scale, ph * scale, x, y, pw, ph);
                };
                let at = null; // centre of the filter window

                // Position on a left-to-right, row-by-row path, the way a filter strides
                const stride = (p, rows) => {
                    const row = Math.min(rows - 1, Math.floor(p * rows));
                    const along = p * rows - row;
                    const rowH = h / rows;
                    return { row, rowH, x: along * w, y: (row + 0.5) * rowH };
                };

                if (id !== 'photo') {
                    if (sweep === 1) paint(maps[id], 0, 0, w, h);
                    else {
                        const s = stride(sweep, 5);
                        paint(maps[id], 0, 0, w, s.row * s.rowH);
                        paint(maps[id], 0, s.row * s.rowH, s.x, s.rowH);
                        at = s;
                    }
                } else if (scroll > 0 && scroll < 1) {
                    // The rows just covered stay as a feature map, then fade back to the photo
                    const s = stride(scroll, ROWS);
                    const map = maps[SCAN_WITH];
                    const along = s.x / w;
                    for (let back = 2; back >= 1; back--) {
                        if (s.row - back < 0) continue;
                        ctx.globalAlpha = clamp((3 - back - along) / 2);
                        paint(map, 0, (s.row - back) * s.rowH, w, s.rowH);
                    }
                    ctx.globalAlpha = 1;
                    paint(map, 0, s.row * s.rowH, s.x, s.rowH);
                    at = s;
                }
                if (pointer) at = pointer;
                if (!at) {
                    writeSum(id); // the filter may have changed since the window was last drawn
                    return;
                }

                const x = clamp(at.x, box / 2, w - box / 2);
                const y = clamp(at.y, box / 2, h - box / 2);
                const left = x - box / 2;
                const upper = y - box / 2;
                // Over a finished feature map the window shows the photo underneath instead
                paint(id === 'photo' ? maps[SCAN_WITH] : maps.photo, left, upper, box, box);
                ctx.strokeStyle = 'rgba(255,255,255,0.45)';
                ctx.lineWidth = 1;
                ctx.beginPath();
                [1, 2].forEach((n) => {
                    ctx.moveTo(left + (box * n) / 3, upper);
                    ctx.lineTo(left + (box * n) / 3, upper + box);
                    ctx.moveTo(left, upper + (box * n) / 3);
                    ctx.lineTo(left + box, upper + (box * n) / 3);
                });
                ctx.stroke();
                ctx.strokeStyle = 'rgb(255,224,102)';
                ctx.lineWidth = 2.5;
                ctx.strokeRect(left, upper, box, box);
                spot = { x: x / w, y: y / h };
                writeSum(id);
            };
            observer = new IntersectionObserver(([entry]) => {
                if (entry.isIntersecting) stop = stop || onFrame(frame);
                else if (stop) { stop(); stop = null; }
            }, { root: document.getElementById('root'), rootMargin: '20% 0px' });
            observer.observe(photo);
        };

        if (photo.complete && photo.naturalWidth) begin();
        else photo.addEventListener('load', begin, { once: true });
        return () => {
            photo.removeEventListener('load', begin);
            observer?.disconnect();
            if (stop) stop();
        };
    }, []);

    const onMove = (event) => {
        if (event.pointerType === 'touch') return;
        live.current.pointer = { x: event.nativeEvent.offsetX, y: event.nativeEvent.offsetY };
    };
    const shown = FILTERS.find((f) => f.id === (mode === 'photo' ? SCAN_WITH : mode));

    return (
        <>
            <div className="bg-lab-surface border border-lab-line rounded p-2 shadow-sm">
            <div className="relative" onPointerMove={onMove} onPointerLeave={() => { live.current.pointer = null; }}>
                <img ref={img} data-points-photo {...props} />
                <canvas ref={overlay} aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full rounded-sm" />
            </div>
            </div>
            {children}
            <div className={`relative z-20 mt-5 font-mono text-xs text-lab-muted transition-opacity duration-500 ${ready ? '' : 'opacity-0'}`}>
                <p className="mb-2"><span className="text-lab-purple">cnn</span>.conv1(<span className="text-lab-blue">fig_1</span>)</p>
                <div role="group" aria-label="Apply a CNN filter to the photo" className="grid grid-cols-4 gap-2 sm:gap-3">
                    {FILTERS.map(({ id, label }) => (
                        <button key={id} type="button" aria-pressed={mode === id} onClick={() => choose(id)} className="group/map min-w-0 text-left">
                            <canvas
                                ref={(el) => { if (el) thumbs.current[id] = el; }}
                                aria-hidden="true"
                                className={`aspect-square w-full rounded border-2 object-cover transition-transform duration-300 group-hover/map:-translate-y-1 ${mode === id ? 'border-lab-hl' : 'border-lab-line'}`}
                            />
                            <span className={`mt-1.5 block text-[11px] sm:text-xs ${mode === id ? 'text-lab-ink' : 'group-hover/map:text-lab-ink'}`}>{label}</span>
                        </button>
                    ))}
                </div>
                <div aria-hidden="true" className="mt-4 flex items-center gap-2 text-[10px] sm:gap-3 sm:text-xs">
                    <span ref={pixels}><Grid cells={Array(9).fill('·')} className="border-lab-line bg-lab-cell" /></span>
                    <span>∗</span>
                    <Grid cells={shown.kernel} className="border-lab-hl bg-lab-surface text-lab-ink" />
                    <span className="whitespace-nowrap">→ relu →</span>
                    <span ref={result} className="min-w-[2.5em] text-base font-semibold tabular-nums text-lab-ink">·</span>
                </div>
            </div>
        </>
    );
};

ConvPhoto.propTypes = {
    children: PropTypes.node.isRequired,
};

export default ConvPhoto;
