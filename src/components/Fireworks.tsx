import { useEffect, useRef } from 'react';

import styles from './Fireworks.module.css';

const COLOURS = ['#f093fb', '#667eea', '#4facfe', '#43e97b', '#fee140'];
const GRAVITY = 26; // px/s², gentle so the sparks drift rather than drop
const DRAG = 1.4; // share of speed lost each second
const LIFE = 2.2; // seconds a spark lasts

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  colour: string;
}

/** One burst: sparks leaving a point in every direction */
function burst(
  x: number,
  y: number,
  size: number,
  random: () => number,
  colour = COLOURS[Math.floor(random() * COLOURS.length)],
): Spark[] {
  const count = 26 + Math.floor(random() * 14);
  return Array.from({ length: count }, (_, index) => {
    const angle = (index / count) * Math.PI * 2 + random() * 0.2;
    const speed = size * (0.55 + random() * 0.45);
    return { x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, age: 0, colour };
  });
}

function step(sparks: Spark[], seconds: number): Spark[] {
  const slow = Math.max(0, 1 - DRAG * seconds);
  sparks.forEach(spark => {
    spark.x += spark.vx * seconds;
    spark.y += spark.vy * seconds;
    spark.vx *= slow;
    spark.vy = spark.vy * slow + GRAVITY * seconds;
    spark.age += seconds;
  });
  return sparks.filter(spark => spark.age < LIFE);
}

function draw(context: CanvasRenderingContext2D, sparks: Spark[]) {
  context.lineCap = 'round';
  context.lineWidth = 2.5;
  sparks.forEach(spark => {
    context.globalAlpha = Math.max(0, 1 - spark.age / LIFE) ** 1.5;
    context.strokeStyle = spark.colour;
    context.beginPath();
    // A short tail pointing back the way the spark came
    context.moveTo(spark.x - spark.vx * 0.14, spark.y - spark.vy * 0.14);
    context.lineTo(spark.x, spark.y);
    context.stroke();
  });
  context.globalAlpha = 1;
}

/**
 * New year fireworks behind the pages. Decorative only: hidden from assistive technology,
 * never in the way of clicks, paused while the tab is hidden, and a single still frame for
 * anyone who asks for reduced motion.
 */
export function Fireworks() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    // Test environments have no canvas to draw on
    const context =
      typeof CanvasRenderingContext2D === 'undefined' ? null : canvas?.getContext('2d');
    if (!canvas || !context) {
      return;
    }

    let width = 0;
    let height = 0;
    const resize = () => {
      const scale = window.devicePixelRatio || 1;
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = width * scale;
      canvas.height = height * scale;
      context.setTransform(scale, 0, 0, scale, 0, 0);
    };
    resize();

    const newBurst = () =>
      burst(
        width * (0.08 + Math.random() * 0.84),
        height * (0.08 + Math.random() * 0.5),
        Math.min(width, height) * (0.22 + Math.random() * 0.2),
        Math.random,
      );

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) {
      // Three bursts caught part-way open, redrawn only when the window changes size
      const still = () => {
        resize();
        context.clearRect(0, 0, width, height);
        const size = Math.min(width, height) * 0.3;
        [
          [0.18, 0.24],
          [0.8, 0.18],
          [0.9, 0.62],
        ].forEach(([x, y], index) => {
          // A fixed sequence, so the picture does not change between redraws
          let seed = (index + 1) * 7919;
          const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
          const sparks = burst(width * x, height * y, size, random, COLOURS[index]);
          draw(context, step(sparks, 0.5));
        });
      };
      still();
      window.addEventListener('resize', still);
      return () => window.removeEventListener('resize', still);
    }

    let sparks: Spark[] = [];
    let frame = 0;
    let last = performance.now();
    let untilNext = 0.4;
    const tick = (now: number) => {
      // A long gap means the tab was in the background; do not leap ahead
      const seconds = Math.min(0.05, (now - last) / 1000);
      last = now;
      untilNext -= seconds;
      if (untilNext <= 0) {
        sparks.push(...newBurst());
        untilNext = 1.1 + Math.random() * 1.6;
      }
      sparks = step(sparks, seconds);
      context.clearRect(0, 0, width, height);
      draw(context, sparks);
      frame = requestAnimationFrame(tick);
    };
    const start = () => {
      last = performance.now();
      frame = requestAnimationFrame(tick);
    };
    const onVisibility = () => {
      cancelAnimationFrame(frame);
      if (!document.hidden) {
        start();
      }
    };
    start();
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  return <canvas ref={canvasRef} className={styles.fireworks} aria-hidden="true" />;
}
