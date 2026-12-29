import { useEffect, useRef } from 'react';
import { clamp, easeOutCubic, getRoot, lerp, onFrame, photoLanding, prefersReducedMotion, range, smoothstep } from '../scrollMotion';

// Data points sit as a scatter plot in the hero. Scrolling to About gathers them, one per
// pixel, into the photo in fig. 1; then the real photo takes over.
// Elements are found by attribute: [data-points-start] (hero) and [data-points-photo] (img).
const COLS = 50;
const PLOTTED = 170; // points visible in the hero; the rest split off from these in flight
const TAU = Math.PI * 2;

// Repeatable random numbers, so the plot looks the same on every visit
const seeded = (seed) => () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
};

// Least-squares fit of the plotted points, so the line, band, r and bars all describe real values.
// p.y runs down the screen; the value a reader sees on the axis is 1 - p.y.
const BINS = 14;
const fitLine = (plot) => {
    const n = plot.length;
    const mean = (f) => plot.reduce((sum, p) => sum + f(p), 0) / n;
    const mx = mean((p) => p.x);
    const my = mean((p) => 1 - p.y);
    const sxx = mean((p) => (p.x - mx) ** 2);
    const syy = mean((p) => (1 - p.y - my) ** 2);
    const slope = mean((p) => (p.x - mx) * (1 - p.y - my)) / sxx;
    const at = (x) => my + slope * (x - mx);
    const sigma = Math.sqrt((mean((p) => (1 - p.y - at(p.x)) ** 2) * n) / (n - 2));
    plot.forEach((p) => { if (Math.abs(1 - p.y - at(p.x)) > sigma) p.ink = 'hl'; });
    const count = (f) => {
        const bins = Array(BINS).fill(0);
        plot.forEach((p) => { bins[Math.min(BINS - 1, Math.floor(f(p) * BINS))]++; });
        return bins.map((b) => b / Math.max(...bins));
    };
    return {
        at,
        slope,
        r: slope * Math.sqrt(sxx / syy),
        band: (x) => 1.96 * sigma * Math.sqrt(1 / n + (x - mx) ** 2 / (n * sxx)), // 95% interval of the mean
        xBins: count((p) => p.x),
        yBins: count((p) => 1 - p.y),
    };
};

// Grid, axes, marginal bars, fitted line and labels. `grow` draws it in; `keep` retracts it.
const drawFigure = (ctx, { box, fit, colours, grow, keep, full }) => {
    const X = (v) => box.x + v * box.w;
    const Y = (v) => box.y + (1 - v) * box.h;
    const path = (...pts) => {
        ctx.beginPath();
        pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    };
    const reach = Math.min(grow, keep);
    ctx.lineWidth = 1;
    ctx.strokeStyle = colours.axis;
    ctx.fillStyle = colours.axis;
    ctx.font = '11px "IBM Plex Mono", monospace';

    if (full) {
        [0, 0.25, 0.5, 0.75, 1].forEach((v) => {
            ctx.globalAlpha = keep * 0.16;
            path([X(v), Y(0) + 10], [X(v), Y(1)]);
            ctx.stroke();
            path([X(0) - 10, Y(v)], [X(1), Y(v)]);
            ctx.stroke();
            if (v % 0.5) return;
            ctx.globalAlpha = keep * 0.9;
            ctx.textAlign = 'center';
            ctx.fillText(v.toFixed(1), X(v), Y(0) + 27);
            ctx.textAlign = 'right';
            ctx.fillText(v.toFixed(1), X(0) - 16, Y(v) + 4);
        });
        // How the points are spread along each axis
        ctx.fillStyle = colours.blue;
        ctx.globalAlpha = keep * 0.38;
        const bw = box.w / BINS;
        const bh = box.h / BINS;
        fit.xBins.forEach((b, i) => ctx.fillRect(X(0) + i * bw + 1, Y(1) - 8 - b * 26 * reach, bw - 2, b * 26 * reach));
        fit.yBins.forEach((b, i) => ctx.fillRect(X(1) + 8, Y(0) - (i + 1) * bh + 1, b * 26 * reach, bh - 2));

        ctx.textAlign = 'left';
        ctx.globalAlpha = keep * 0.9;
        ctx.fillStyle = colours.blue;
        ctx.fillText('fig. 0', X(0) - 10, Y(1) - 48);
        ctx.fillStyle = colours.axis;
        ctx.fillText(`· simulated, n = ${PLOTTED}`, X(0) + 37, Y(1) - 48);
        ctx.fillText(`r = ${fit.r.toFixed(2)}`, X(0) + 8, Y(1) + 16);
        // Key to the yellow points
        ctx.fillStyle = colours.mark;
        ctx.beginPath();
        ctx.arc(X(0) - 6, Y(0) + 62, 3, 0, TAU);
        ctx.fill();
        ctx.fillStyle = colours.axis;
        ctx.fillText('more than 1σ from the fit', X(0) + 4, Y(0) + 66);

        // 95% band around the fitted line
        const steps = Array.from({ length: 21 }, (_, i) => (i / 20) * reach);
        ctx.fillStyle = colours.blue;
        ctx.globalAlpha = keep * 0.2;
        path(...steps.map((x) => [X(x), Y(fit.at(x) + fit.band(x))]), ...steps.reverse().map((x) => [X(x), Y(fit.at(x) - fit.band(x))]));
        ctx.fill();
    }

    // Axis names
    ctx.fillStyle = full ? colours.ink : colours.axis;
    ctx.globalAlpha = keep;
    ctx.textAlign = 'center';
    if (full) {
        ctx.font = '13px "IBM Plex Mono", monospace';
        ctx.fillText('x', X(0.5), Y(0) + 44);
        ctx.fillText('y', X(0) - 48, Y(0.5) + 4);
    } else {
        ctx.fillText('x', X(1) + 8, Y(0) + 13);
        ctx.fillText('y', X(0) - 20, Y(1) + 2);
        ctx.textAlign = 'left';
        ctx.fillText('simulated data', X(0), Y(1) + 2);
    }

    ctx.globalAlpha = keep * 0.6;
    path([X(0) - 10, Y(1) - 6], [X(0) - 10, Y(0) + 10], [X(1), Y(0) + 10]);
    ctx.stroke();
    ctx.globalAlpha = keep;
    ctx.strokeStyle = full ? colours.blue : colours.axis;
    ctx.lineWidth = full ? 2 : 1;
    path([X(0), Y(fit.at(0))], [X(reach), Y(fit.at(reach))]);
    ctx.stroke();
};

// Dashed lines from the point under the pointer to both axes, with its values
const drawReadout = (ctx, { box, point, colours, keep }) => {
    ctx.globalAlpha = keep;
    ctx.strokeStyle = colours.axis;
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(box.x - 10, point.py);
    ctx.lineTo(point.px, point.py);
    ctx.lineTo(point.px, box.y + box.h + 10);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(point.px, point.py, 8, 0, TAU);
    ctx.stroke();
    const text = `(${point.x.toFixed(2)}, ${(1 - point.y).toFixed(2)})`;
    ctx.font = '12px "IBM Plex Mono", monospace';
    const w = ctx.measureText(text).width + 14;
    const x = point.px + 14 + w > box.x + box.w + 30 ? point.px - 14 - w : point.px + 14;
    ctx.fillStyle = colours.ink;
    ctx.fillRect(x, point.py - 30, w, 22);
    ctx.fillStyle = colours.paper;
    ctx.textAlign = 'left';
    ctx.fillText(text, x + 7, point.py - 15);
};

const samplePhoto = (img) => {
    const rows = Math.round((COLS * img.naturalHeight) / img.naturalWidth);
    const canvas = document.createElement('canvas');
    canvas.width = COLS;
    canvas.height = rows;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, COLS, rows);
    const { data } = ctx.getImageData(0, 0, COLS, rows);

    const random = seeded(2025);
    const plot = Array.from({ length: PLOTTED }, () => {
        const x = random();
        const noise = random() + random() + random() - 1.5;
        return { x, y: clamp(0.88 - 0.72 * x + noise * 0.24), ink: 'blue', phase: random() * TAU, px: 0, py: 0 };
    });
    const fit = fitLine(plot);
    const points = Array.from({ length: COLS * rows }, (_, i) => ({
        col: i % COLS,
        row: Math.floor(i / COLS),
        rgb: [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]],
        delay: random(),
        bend: random() - 0.5,
        from: null,
        lead: false,
    }));
    // Deal the plotted points out at random, so each region of the photo comes from all over the plot
    points.map((p) => [random(), p]).sort((a, b) => a[0] - b[0]).forEach(([, p], i) => {
        p.from = plot[i % PLOTTED];
        p.lead = i < PLOTTED;
    });
    return { points, plot, rows, fit };
};

const readColours = () => {
    const css = getComputedStyle(document.documentElement);
    const rgb = (name) => css.getPropertyValue(`--lab-${name}`).trim().split(/\s+/).map(Number);
    const flat = (name) => `rgb(${rgb(name).join(' ')})`;
    // Raw numbers for blending in flight, plus ready-made strings for the figure
    return { points: { hl: rgb('hl'), blue: rgb('blue') }, mark: flat('hl'), blue: flat('blue'), axis: flat('muted'), ink: flat('ink'), paper: flat('paper') };
};

const DataPoints = () => {
    const ref = useRef(null);

    useEffect(() => {
        const canvas = ref.current;
        const start = document.querySelector('[data-points-start]');
        const img = document.querySelector('[data-points-photo]');
        if (!start || !img || prefersReducedMotion()) return undefined;

        const root = getRoot();
        const pointer = { x: -999, y: -999 };
        let stop = () => {};
        let watcher = null;

        const begin = () => {
            const ctx = canvas.getContext('2d');
            const sample = ctx && samplePhoto(img);
            if (!sample) return; // the photo simply shows as normal
            const { points, plot, rows, fit } = sample;
            let colours = readColours();
            watcher = new MutationObserver(() => { colours = readColours(); });
            watcher.observe(document.documentElement, { attributeFilter: ['data-theme'] });

            let shown = null;
            let cleared = false;
            let born = null;

            stop = onFrame((time) => {
                const vw = root.clientWidth;
                const vh = root.clientHeight;
                const photo = img.getBoundingClientRect();

                // 0 at the top of the page, 1 when the photo is comfortably in view
                const target = clamp(root.scrollTop / photoLanding(root, img));
                if (shown === null || Math.abs(target - shown) < 0.0005) shown = target;
                else shown = lerp(shown, target, 0.12);

                if (shown === 1) {
                    if (!cleared) {
                        ctx.clearRect(0, 0, canvas.width, canvas.height);
                        img.style.opacity = '';
                        cleared = true;
                    }
                    return;
                }
                cleared = false;
                if (born === null) born = time;
                const age = time - born;
                img.style.opacity = String(range(shown, 0.93, 0.99));

                const dpr = Math.min(2, window.devicePixelRatio || 1);
                if (canvas.width !== Math.round(vw * dpr) || canvas.height !== Math.round(vh * dpr)) {
                    canvas.width = Math.round(vw * dpr);
                    canvas.height = Math.round(vh * dpr);
                }
                ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
                ctx.clearRect(0, 0, vw, vh);

                // The plot fills the empty side of the hero, or its lower corner on small screens
                const hero = start.getBoundingClientRect();
                const wide = hero.width >= 1000;
                const box = wide
                    ? { x: hero.left + 836, y: hero.top + 118, w: Math.min(vw - 28, hero.right + 60) - hero.left - 876, h: hero.height - 236 }
                    : { x: hero.left + hero.width * 0.3, y: hero.bottom - 82, w: hero.width * 0.66, h: 58 };

                const axis = 1 - range(shown, 0.02, 0.2);
                if (axis > 0) drawFigure(ctx, { box, fit, colours, full: wide, keep: axis, grow: easeOutCubic(range(age, 700, 1900)) });

                let near = null;
                plot.forEach((p) => {
                    p.px = box.x + p.x * box.w + Math.sin(time / 1700 + p.phase) * 3;
                    p.py = box.y + p.y * box.h + Math.cos(time / 2100 + p.phase) * 3;
                    const gap = Math.hypot(p.px - pointer.x, p.py - pointer.y);
                    if (wide && shown < 0.02 && gap < (near ? near.gap : 36)) near = { p, gap };
                });
                // The nearest point is read out; the others step aside
                plot.forEach((p) => {
                    if (near?.p === p) return;
                    const dx = p.px - pointer.x;
                    const dy = p.py - pointer.y;
                    const d = Math.hypot(dx, dy);
                    if (d < 90 && d > 0) {
                        const push = (1 - d / 90) ** 2 * 34;
                        p.px += (dx / d) * push;
                        p.py += (dy / d) * push;
                    }
                });

                const cell = photo.width / COLS;
                const cellH = photo.height / rows;
                const fade = 1 - range(shown, 0.97, 1);
                const dot = wide ? 6 : 4;
                points.forEach((p) => {
                    const t = smoothstep(range(shown, 0.04 + p.delay * 0.3, 0.6 + p.delay * 0.3));
                    if (!p.lead && t === 0) return;
                    const arc = Math.sin(t * Math.PI);
                    const x = lerp(p.from.px, photo.left + (p.col + 0.5) * cell, t) + arc * p.bend * 260;
                    const y = lerp(p.from.py, photo.top + (p.row + 0.5) * cellH, t) + arc * p.bend * 90;
                    if (y < -20 || y > vh + 20) return;
                    const own = colours.points[p.from.ink];
                    const mix = range(t, 0.25, 0.8);
                    ctx.globalAlpha = fade * (p.lead ? 0.9 : clamp(t * 5));
                    ctx.fillStyle = `rgb(${lerp(own[0], p.rgb[0], mix) | 0},${lerp(own[1], p.rgb[1], mix) | 0},${lerp(own[2], p.rgb[2], mix) | 0})`;
                    const settle = easeOutCubic(range(t, 0.6, 1));
                    const pop = p.lead ? dot * easeOutCubic(range(age, p.from.x * 900, p.from.x * 900 + 400)) : 3.5;
                    const w = lerp(pop, cell + 0.6, settle);
                    const h = lerp(pop, cellH + 0.6, settle);
                    // Round in the plot, square once it is a pixel
                    if (p.lead && t < 0.6) {
                        ctx.beginPath();
                        ctx.arc(x, y, w / 2, 0, TAU);
                        ctx.fill();
                    } else {
                        ctx.fillRect(x - w / 2, y - h / 2, w, h);
                    }
                });
                if (near) drawReadout(ctx, { box, point: near.p, colours, keep: axis });
                ctx.globalAlpha = 1;
            });
        };

        const onMove = (event) => {
            if (event.pointerType === 'touch') return;
            pointer.x = event.clientX;
            pointer.y = event.clientY;
        };
        window.addEventListener('pointermove', onMove, { passive: true });
        if (img.complete && img.naturalWidth) begin();
        else img.addEventListener('load', begin, { once: true });

        return () => {
            stop();
            watcher?.disconnect();
            window.removeEventListener('pointermove', onMove);
            img.removeEventListener('load', begin);
            img.style.opacity = '';
        };
    }, []);

    return <canvas ref={ref} aria-hidden="true" className="pointer-events-none fixed inset-0 z-10 h-full w-full" />;
};

export default DataPoints;
