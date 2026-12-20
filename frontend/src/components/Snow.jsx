import { useEffect, useRef } from "react";

/**
 * Slow snowfall of snowflake shapes mixed with round snowballs, on one fixed canvas.
 * - pointer-events: none, so it never blocks clicks
 * - flakes are drawn once as small sprites, then reused, so it stays smooth
 * - turned off for people who prefer reduced motion
 */

// draws one six-armed snowflake sprite (variant 0, 1 or 2) on a 96x96 canvas
function makeSprite(variant) {
  const size = 96;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const g = c.getContext("2d");
  g.translate(size / 2, size / 2);
  g.lineCap = "round";
  g.lineJoin = "round";
  g.lineWidth = 3.6;
  g.strokeStyle = "#ffffff";
  g.fillStyle = "#ffffff";
  g.shadowColor = "rgba(100, 130, 190, 0.8)"; // soft blue edge so it shows on light bg
  g.shadowBlur = 5;

  const L = 36; // arm length
  g.beginPath();
  for (let i = 0; i < 6; i++) {
    g.save();
    g.rotate((i * Math.PI) / 3);
    g.moveTo(0, 0);
    g.lineTo(0, -L);
    if (variant === 0) {
      // classic fern-like arms
      g.moveTo(0, -14); g.lineTo(-6.5, -20.5);
      g.moveTo(0, -14); g.lineTo(6.5, -20.5);
      g.moveTo(0, -24); g.lineTo(-4.5, -28.5);
      g.moveTo(0, -24); g.lineTo(4.5, -28.5);
    } else if (variant === 1) {
      // longer single branch + notch at the tip
      g.moveTo(0, -20); g.lineTo(-9, -29);
      g.moveTo(0, -20); g.lineTo(9, -29);
      g.moveTo(0, -L); g.lineTo(-3.5, -L - 4);
      g.moveTo(0, -L); g.lineTo(3.5, -L - 4);
    } else {
      // crossbar style
      g.moveTo(-6, -17); g.lineTo(6, -17);
      g.moveTo(-3.5, -27); g.lineTo(3.5, -27);
    }
    g.restore();
  }
  g.stroke();
  g.beginPath();
  g.arc(0, 0, 3.2, 0, Math.PI * 2);
  g.fill();
  return c;
}

// soft round snowball sprite (the plain dots), 64x64
function makeSphere() {
  const size = 64;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const g = c.getContext("2d");
  g.shadowColor = "rgba(100, 130, 190, 0.8)";
  g.shadowBlur = 6;
  const grad = g.createRadialGradient(25, 25, 2, 32, 32, 24);
  grad.addColorStop(0, "#ffffff");
  grad.addColorStop(1, "rgba(255, 255, 255, 0.92)");
  g.fillStyle = grad;
  g.beginPath();
  g.arc(32, 32, 23, 0, Math.PI * 2);
  g.fill();
  return c;
}

export default function Snow({
  density = 13000, // bigger number = fewer flakes (one per this many px²)
  maxFlakes = 140,
  speed = 1, // 1 = default slow fall, 0.5 = even slower
  ballShare = 0.45, // share of round snowballs mixed in with the snowflakes
}) {
  const canvasRef = useRef(null);

  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    const flakeSprites = [makeSprite(0), makeSprite(1), makeSprite(2)];
    const ballSprite = makeSphere();
    let w = 0;
    let h = 0;
    let flakes = [];
    let raf = 0;
    let last = performance.now();

    // each flake owns one vertical strip of the screen (slot / count), so the snow
    // is spread evenly across the whole width, including the centre
    const makeFlake = (slot, count, anywhere) => {
      const ball = Math.random() < ballShare;
      const d = ball ? 8 + Math.random() * 9 : 10 + Math.random() * 12; // px across (balls 8 to 17)
      const depth = ball ? Math.random() : (d - 10) / 12; // 0 = far, 1 = near
      return {
        slot,
        ball,
        x: ((slot + Math.random()) / count) * w,
        y: anywhere ? Math.random() * h : -d,
        d,
        sprite: ball ? ballSprite : flakeSprites[Math.floor(Math.random() * flakeSprites.length)],
        v: (14 + depth * 16 + Math.random() * 8) * speed, // px per second
        sway: 8 + Math.random() * 18,
        freq: 0.25 + Math.random() * 0.4,
        phase: Math.random() * Math.PI * 2,
        rot: Math.random() * Math.PI * 2,
        spin: ball ? 0 : (Math.random() - 0.5) * 0.5,
        a: ball ? 0.6 + depth * 0.35 : 0.55 + depth * 0.4,
      };
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const target = Math.min(maxFlakes, Math.max(40, Math.round((w * h) / density)));
      flakes = Array.from({ length: target }, (_, i) => makeFlake(i, target, true));
    };

    const tick = (now) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      ctx.clearRect(0, 0, w, h);
      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i];
        f.y += f.v * dt;
        f.phase += f.freq * dt;
        f.rot += f.spin * dt;
        if (f.y > h + f.d) {
          flakes[i] = makeFlake(f.slot, flakes.length, false);
          continue;
        }
        const x = f.x + Math.sin(f.phase) * f.sway;
        ctx.save();
        ctx.globalAlpha = f.a;
        ctx.translate(x, f.y);
        ctx.rotate(f.rot);
        ctx.drawImage(f.sprite, -f.d / 2, -f.d / 2, f.d, f.d);
        ctx.restore();
      }
      raf = requestAnimationFrame(tick);
    };

    resize();
    window.addEventListener("resize", resize);
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, [density, maxFlakes, speed, ballShare]);

  return <canvas ref={canvasRef} className="sg-snow" aria-hidden="true" />;
}