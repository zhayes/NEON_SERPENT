import { useEffect, useRef } from 'react';

const GRID_SIZE = 40;
const MAJOR_GRID_EVERY = 5;
const SNAKE_SEGMENTS = 14;
const SNAKE_PHASE_SPEED = 0.52;
const SNAKE_PHASE_STEP = 0.15;
const SNAKE_RADIUS_MAX = 460;
const SNAKE_WAVE_MAX = 46;
const MAX_DPR = 2;

interface Palette {
  readonly grid: string;
  readonly snakeHead: string;
  readonly snakeTail: string;
  readonly voidColor: string;
}

function readPalette(): Palette {
  const style = getComputedStyle(document.documentElement);

  return {
    grid: style.getPropertyValue('--grid-line').trim(),
    snakeHead: style.getPropertyValue('--cyan').trim(),
    snakeTail: style.getPropertyValue('--violet').trim(),
    voidColor: style.getPropertyValue('--bg-void').trim(),
  };
}

function roundRectPath(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  radius: number,
): void {
  const r = Math.min(radius, size / 2);

  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + size, y, x + size, y + size, r);
  context.arcTo(x + size, y + size, x, y + size, r);
  context.arcTo(x, y + size, x, y, r);
  context.arcTo(x, y, x + size, y, r);
  context.closePath();
}

function drawGrid(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  color: string,
): void {
  if (!color) {
    return;
  }

  context.save();
  context.strokeStyle = color;
  context.lineWidth = 1;

  for (let column = 0; column * GRID_SIZE <= width; column += 1) {
    const x = Math.round(column * GRID_SIZE) + 0.5;
    context.globalAlpha = column % MAJOR_GRID_EVERY === 0 ? 0.5 : 0.28;
    context.beginPath();
    context.moveTo(x, 0);
    context.lineTo(x, height);
    context.stroke();
  }

  for (let row = 0; row * GRID_SIZE <= height; row += 1) {
    const y = Math.round(row * GRID_SIZE) + 0.5;
    context.globalAlpha = row % MAJOR_GRID_EVERY === 0 ? 0.5 : 0.28;
    context.beginPath();
    context.moveTo(0, y);
    context.lineTo(width, y);
    context.stroke();
  }

  context.restore();
}

function drawSnake(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  elapsedSeconds: number,
  palette: Palette,
): void {
  if (!palette.snakeHead) {
    return;
  }

  const radiusX = Math.min(width * 0.38, SNAKE_RADIUS_MAX);
  const wave = Math.min(height * 0.09, SNAKE_WAVE_MAX);
  const headPhase = elapsedSeconds * SNAKE_PHASE_SPEED;
  const headX = width * 0.5 + Math.sin(headPhase) * radiusX;
  const headY = height * 0.7 + Math.sin(headPhase * 2 + 0.6) * wave;

  context.save();
  context.shadowColor = palette.snakeHead;
  context.shadowBlur = 18;

  for (let index = SNAKE_SEGMENTS - 1; index >= 0; index -= 1) {
    const phase = headPhase - index * SNAKE_PHASE_STEP;
    const x = width * 0.5 + Math.sin(phase) * radiusX;
    const y = height * 0.7 + Math.sin(phase * 2 + 0.6) * wave;
    const size = 20 - index * 0.72;
    const alpha = Math.max(0.12, 1 - index / (SNAKE_SEGMENTS + 2));

    context.globalAlpha = alpha;
    context.fillStyle = index === 0 ? palette.snakeHead : palette.snakeTail;
    roundRectPath(context, x - size / 2, y - size / 2, size, 6);
    context.fill();
  }

  // Eyes are punched out with the background token so the snake reads as a head.
  if (palette.voidColor) {
    const nextX = width * 0.5 + Math.sin(headPhase + 0.05) * radiusX;
    const nextY = height * 0.7 + Math.sin((headPhase + 0.05) * 2 + 0.6) * wave;
    const length = Math.hypot(nextX - headX, nextY - headY) || 1;
    const forwardX = ((nextX - headX) / length) * 3;
    const forwardY = ((nextY - headY) / length) * 3;
    const sideX = -forwardY * 0.9;
    const sideY = forwardX * 0.9;

    context.globalAlpha = 0.9;
    context.shadowBlur = 0;
    context.fillStyle = palette.voidColor;
    context.fillRect(headX + forwardX + sideX, headY + forwardY + sideY, 3, 3);
    context.fillRect(headX + forwardX - sideX, headY + forwardY - sideY, 3, 3);
  }

  context.restore();
}

/**
 * Decorative menu backdrop: a slow grid and an autonomous snake. It renders only
 * and never talks to the game engine; reduced-motion users get a frozen frame.
 */
export function NeonBackdrop() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;

    if (!canvas) {
      return;
    }

    const context = canvas.getContext('2d');

    if (!context) {
      return;
    }

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frameId = 0;
    let startedAt = performance.now();
    let width = 0;
    let height = 0;
    let palette = readPalette();

    const draw = (now: number): void => {
      if (width === 0 || height === 0) {
        return;
      }

      const elapsedSeconds = motionQuery.matches ? 0 : (now - startedAt) / 1000;

      context.clearRect(0, 0, width, height);
      drawGrid(context, width, height, palette.grid);
      drawSnake(context, width, height, elapsedSeconds, palette);
    };

    const resize = (): void => {
      const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      palette = readPalette();
      draw(startedAt);
    };

    const loop = (now: number): void => {
      draw(now);
      frameId = window.requestAnimationFrame(loop);
    };

    const syncMotion = (): void => {
      window.cancelAnimationFrame(frameId);
      startedAt = performance.now();

      if (motionQuery.matches) {
        draw(startedAt);
      } else {
        frameId = window.requestAnimationFrame(loop);
      }
    };

    resize();
    syncMotion();
    window.addEventListener('resize', resize);
    motionQuery.addEventListener('change', syncMotion);

    return () => {
      window.cancelAnimationFrame(frameId);
      window.removeEventListener('resize', resize);
      motionQuery.removeEventListener('change', syncMotion);
    };
  }, []);

  return <canvas ref={canvasRef} className="neon-backdrop" aria-hidden="true" />;
}
