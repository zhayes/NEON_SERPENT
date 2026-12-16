import {
  DARKNESS_ALPHA,
  DARKNESS_EDGE_FEATHER_CELLS,
  DARKNESS_RADIUS_CELLS,
  POWERUPS,
  POWERUP_FADE_SEC,
  type PowerUpShape,
} from '../core/config';
import type {
  BoardSize,
  Food,
  GameEvent,
  GameSnapshot,
  HazardSnapshot,
  LaserHazard,
  MovingBlockState,
  PowerUpPickup,
  Vec,
} from '../core/types';
import { isMovingBlockWarning, laserCycleAt, movingBlockCells } from '../systems/hazard-system';

/**
 * The renderer only reads snapshots and owns purely visual state (FX pool and
 * interpolation cursors). It never mutates gameplay state and does not touch
 * window/document; the app layer owns the canvas element and palette tokens.
 */

export interface RenderPalette {
  readonly background: string;
  readonly grid: string;
  readonly border: string;
  readonly snakeHead: string;
  readonly snakeBody: string;
  readonly snakeTail: string;
  readonly eye: string;
  readonly apple: string;
  readonly leaf: string;
  readonly golden: string;
  readonly prism: string;
  readonly fragment: string;
  readonly energy: string;
  readonly danger: string;
  readonly white: string;
}

interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

interface BoardMetrics {
  readonly cell: number;
  readonly offsetX: number;
  readonly offsetY: number;
}

const TAU = Math.PI * 2;
const MAX_PARTICLES = 300;
const FOOD_PARTICLE_COUNT = 10;
const DAMAGE_PARTICLE_COUNT = 20;
const PARTICLE_LIFE_SEC = 0.42;
const DAMAGE_PARTICLE_LIFE_SEC = 0.55;

function clamp01(value: number): number {
  return Math.min(Math.max(value, 0), 1);
}

function lerp(from: number, to: number, alpha: number): number {
  return from + (to - from) * alpha;
}

function isJump(previous: Vec, current: Vec): boolean {
  return Math.abs(previous.x - current.x) > 1 || Math.abs(previous.y - current.y) > 1;
}

function roundedRect(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.min(radius, width / 2, height / 2);

  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + width, y, x + width, y + height, r);
  context.arcTo(x + width, y + height, x, y + height, r);
  context.arcTo(x, y + height, x, y, r);
  context.arcTo(x, y, x + width, y, r);
  context.closePath();
}

function particleColor(kind: Food['kind'], palette: RenderPalette): string {
  switch (kind) {
    case 'apple':
      return palette.apple;
    case 'golden':
      return palette.golden;
    case 'prism':
      return palette.prism;
    case 'fragment':
      return palette.fragment;
    case 'energy':
      return palette.energy;
  }
}

export class GameRenderer {
  private readonly context: CanvasRenderingContext2D;
  private readonly palette: RenderPalette;
  private readonly particles: Particle[] = [];
  private particleCursor = 0;
  private burstSequence = 0;
  private width = 0;
  private height = 0;
  private lastTick = -1;
  private previousCells: Vec[] = [];
  private currentCells: Vec[] = [];
  private currentSnapshot: GameSnapshot | null = null;
  private reducedMotion = false;

  constructor(context: CanvasRenderingContext2D, palette: RenderPalette) {
    this.context = context;
    this.palette = palette;

    for (let index = 0; index < MAX_PARTICLES; index += 1) {
      this.particles.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        life: 0,
        maxLife: 1,
        size: 1,
        color: palette.white,
      });
    }
  }

  setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
  }

  resize(width: number, height: number, dpr: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.context.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  handleEvent(event: GameEvent): void {
    const head = this.currentSnapshot?.snake.cells[0] ?? { x: 0, y: 0 };

    switch (event.type) {
      case 'food:eaten':
        this.burst(event.cell, particleColor(event.kind, this.palette), FOOD_PARTICLE_COUNT);
        break;
      case 'snake:damaged':
        this.burst(head, this.palette.danger, DAMAGE_PARTICLE_COUNT, DAMAGE_PARTICLE_LIFE_SEC);
        break;
      case 'snake:died':
        this.burst(head, this.palette.danger, DAMAGE_PARTICLE_COUNT, DAMAGE_PARTICLE_LIFE_SEC);
        break;
      case 'snake:respawned':
        this.burst(event.cell, this.palette.snakeHead, FOOD_PARTICLE_COUNT);
        break;
      case 'snake:shielded':
        this.burst(head, this.palette.white, FOOD_PARTICLE_COUNT);
        break;
      case 'powerup:collected':
        this.burst(event.cell, POWERUPS[event.id].color, this.reducedMotion ? 4 : 12);
        break;
      case 'powerup:blast':
        this.burst(event.center, this.palette.white, DAMAGE_PARTICLE_COUNT);
        break;
      case 'powerup:lucky':
        for (const cell of event.cells) {
          this.burst(cell, POWERUPS.lucky.color, 4);
        }
        break;
      case 'powerup:spawned':
      case 'powerup:expired':
      case 'powerup:ended':
        break;
      case 'level:complete':
        this.burst(head, this.palette.golden, DAMAGE_PARTICLE_COUNT);
        break;
      case 'combo:tier':
      case 'level:failed':
        break;
    }
  }

  render(snapshot: GameSnapshot, alpha: number, deltaSec: number): void {
    this.currentSnapshot = snapshot;

    if (snapshot.tick !== this.lastTick) {
      if (this.lastTick < 0 || snapshot.tick < this.lastTick) {
        this.previousCells = snapshot.snake.cells.map((cell) => ({ ...cell }));
      } else {
        this.previousCells = this.currentCells;
      }

      this.currentCells = snapshot.snake.cells.map((cell) => ({ ...cell }));
      this.lastTick = snapshot.tick;
    }

    this.updateParticles(deltaSec);

    const context = this.context;
    const metrics = this.metricsFor(snapshot.board);

    context.clearRect(0, 0, this.width, this.height);
    context.fillStyle = this.palette.background;
    context.fillRect(0, 0, this.width, this.height);

    this.drawGrid(snapshot.board, metrics);
    this.drawHazards(snapshot.hazards, snapshot.timeSec, metrics);
    this.drawPowerUps(snapshot.powerUps, snapshot.timeSec, metrics);

    for (const food of snapshot.foods) {
      this.drawFood(food, metrics, snapshot.timeSec);
    }

    this.drawSnake(clamp01(alpha), metrics);
    this.drawParticles(metrics);
    this.drawBorder(metrics, snapshot.timeSec);

    // Darkness is a presentation-only modifier: gameplay still simulates the
    // whole board, the renderer just masks everything outside the head radius.
    if (snapshot.modifiers.includes('darkness')) {
      this.drawDarkness(metrics);
    }
  }

  private metricsFor(board: BoardSize): BoardMetrics {
    const cell = Math.min(this.width / board.cols, this.height / board.rows);
    const boardWidth = cell * board.cols;
    const boardHeight = cell * board.rows;

    return {
      cell,
      offsetX: (this.width - boardWidth) / 2,
      offsetY: (this.height - boardHeight) / 2,
    };
  }

  private drawGrid(board: BoardSize, metrics: BoardMetrics): void {
    const context = this.context;
    const boardWidth = metrics.cell * board.cols;
    const boardHeight = metrics.cell * board.rows;

    context.save();
    context.strokeStyle = this.palette.grid;
    context.lineWidth = 1;

    for (let column = 1; column < board.cols; column += 1) {
      const x = Math.round(metrics.offsetX + column * metrics.cell) + 0.5;
      context.globalAlpha = column % 5 === 0 ? 0.62 : 0.38;
      context.beginPath();
      context.moveTo(x, metrics.offsetY);
      context.lineTo(x, metrics.offsetY + boardHeight);
      context.stroke();
    }

    for (let row = 1; row < board.rows; row += 1) {
      const y = Math.round(metrics.offsetY + row * metrics.cell) + 0.5;
      context.globalAlpha = row % 5 === 0 ? 0.62 : 0.38;
      context.beginPath();
      context.moveTo(metrics.offsetX, y);
      context.lineTo(metrics.offsetX + boardWidth, y);
      context.stroke();
    }

    context.restore();
  }

  private drawBorder(metrics: BoardMetrics, timeSec: number): void {
    const context = this.context;
    const cell = metrics.cell;
    const wrap = this.currentSnapshot?.modifiers.includes('wrap') ?? false;

    context.save();
    context.lineWidth = Math.max(1, cell * 0.05);
    context.shadowColor = this.palette.snakeHead;
    context.shadowBlur = cell * 0.7;

    if (wrap) {
      // docs/06 §2.10: flowing light band marks an open, crossable boundary.
      context.strokeStyle = this.palette.snakeHead;
      context.globalAlpha = 0.8;
      context.setLineDash([cell * 0.55, cell * 0.35]);
      context.lineDashOffset = -((timeSec * cell * 0.8) % (cell * 0.9));
    } else {
      context.strokeStyle = this.palette.border;
      context.globalAlpha = 0.85;
    }

    context.strokeRect(
      metrics.offsetX + 0.5,
      metrics.offsetY + 0.5,
      cell * (this.currentSnapshot?.board.cols ?? 0) - 1,
      cell * (this.currentSnapshot?.board.rows ?? 0) - 1,
    );
    context.restore();
  }

  private drawDarkness(metrics: BoardMetrics): void {
    const snapshot = this.currentSnapshot;
    const head = snapshot?.snake.cells[0];

    if (!snapshot || !head) {
      return;
    }

    const context = this.context;
    const cell = metrics.cell;
    const centerX = metrics.offsetX + (head.x + 0.5) * cell;
    const centerY = metrics.offsetY + (head.y + 0.5) * cell;
    const radius = DARKNESS_RADIUS_CELLS * cell;
    const feather = Math.min(radius * 0.6, DARKNESS_EDGE_FEATHER_CELLS * cell);

    context.save();

    // Punch a hole in a black board-wide mask so only the head radius is lit.
    context.beginPath();
    context.rect(0, 0, this.width, this.height);
    context.moveTo(centerX + radius, centerY);
    context.arc(centerX, centerY, radius, 0, TAU);
    context.fillStyle = `rgba(2, 4, 12, ${DARKNESS_ALPHA})`;
    context.fill('evenodd');

    // Feather the edge so the cutoff feels like a light falloff, not a cutout.
    const gradient = context.createRadialGradient(
      centerX,
      centerY,
      Math.max(0, radius - feather),
      centerX,
      centerY,
      radius,
    );
    gradient.addColorStop(0, 'rgba(2, 4, 12, 0)');
    gradient.addColorStop(1, `rgba(2, 4, 12, ${DARKNESS_ALPHA})`);
    context.fillStyle = gradient;
    context.beginPath();
    context.arc(centerX, centerY, radius, 0, TAU);
    context.fill();

    context.globalAlpha = 0.34;
    context.strokeStyle = this.palette.snakeHead;
    context.lineWidth = Math.max(1, cell * 0.06);
    context.beginPath();
    context.arc(centerX, centerY, radius, 0, TAU);
    context.stroke();
    context.restore();
  }

  private drawSnake(alpha: number, metrics: BoardMetrics): void {
    const context = this.context;
    const cells = this.currentCells;

    if (cells.length === 0) {
      return;
    }

    context.save();

    for (let index = cells.length - 1; index >= 0; index -= 1) {
      const current = cells[index];

      if (!current) {
        continue;
      }

      const previous = this.previousCells[index] ?? current;
      // Wrapping (or a portal jump) produces a >1-cell delta; interpolating it
      // would smear the snake across the board, so snap to the new cell.
      const stepAlpha = isJump(previous, current) ? 1 : alpha;
      const x = metrics.offsetX + (lerp(previous.x, current.x, stepAlpha) + 0.5) * metrics.cell;
      const y = metrics.offsetY + (lerp(previous.y, current.y, stepAlpha) + 0.5) * metrics.cell;
      const size = metrics.cell * (index === 0 ? 0.82 : 0.78);
      const radius = size * 0.26;

      context.globalAlpha = index === 0 ? 1 : Math.max(0.38, 0.9 - index / cells.length / 1.8);
      context.fillStyle =
        index === 0
          ? this.palette.snakeHead
          : index > cells.length * 0.65
            ? this.palette.snakeTail
            : this.palette.snakeBody;

      if (index === 0) {
        context.shadowColor = this.palette.snakeHead;
        context.shadowBlur = metrics.cell * 0.65;
      } else {
        context.shadowBlur = 0;
      }

      roundedRect(context, x - size / 2, y - size / 2, size, size, radius);
      context.fill();
    }

    this.drawEyes(alpha, metrics);
    context.restore();
  }

  private drawEyes(alpha: number, metrics: BoardMetrics): void {
    const context = this.context;
    const current = this.currentCells[0];

    if (!current) {
      return;
    }

    const previous = this.previousCells[0] ?? current;
    const stepAlpha = isJump(previous, current) ? 1 : alpha;
    const x = metrics.offsetX + (lerp(previous.x, current.x, stepAlpha) + 0.5) * metrics.cell;
    const y = metrics.offsetY + (lerp(previous.y, current.y, stepAlpha) + 0.5) * metrics.cell;
    const direction = this.currentSnapshot?.snake.direction ?? 'right';
    const forwardX = direction === 'left' ? -1 : direction === 'right' ? 1 : 0;
    const forwardY = direction === 'up' ? -1 : direction === 'down' ? 1 : 0;
    const sideX = -forwardY;
    const sideY = forwardX;
    const eyeSize = Math.max(2, metrics.cell * 0.11);
    const forwardOffset = metrics.cell * 0.14;
    const sideOffset = metrics.cell * 0.15;

    context.globalAlpha = 1;
    context.fillStyle = this.palette.eye;
    context.shadowBlur = 0;
    context.fillRect(
      x + forwardX * forwardOffset + sideX * sideOffset - eyeSize / 2,
      y + forwardY * forwardOffset + sideY * sideOffset - eyeSize / 2,
      eyeSize,
      eyeSize,
    );
    context.fillRect(
      x + forwardX * forwardOffset - sideX * sideOffset - eyeSize / 2,
      y + forwardY * forwardOffset - sideY * sideOffset - eyeSize / 2,
      eyeSize,
      eyeSize,
    );
  }

  private drawHazards(hazards: HazardSnapshot, timeSec: number, metrics: BoardMetrics): void {
    this.drawWalls(hazards.walls, false, metrics);
    this.drawWalls(hazards.phaseWalls, true, metrics);
    this.drawConveyors(hazards, timeSec, metrics);
    this.drawPortals(hazards, timeSec, metrics);
    this.drawLasers(hazards.lasers, timeSec, metrics);
    this.drawMines(hazards.mines, timeSec, metrics);
    this.drawMovingBlocks(hazards.movingBlocks, timeSec, metrics);
  }

  private cellRect(cell: Vec, metrics: BoardMetrics): { x: number; y: number; size: number } {
    return {
      x: metrics.offsetX + cell.x * metrics.cell,
      y: metrics.offsetY + cell.y * metrics.cell,
      size: metrics.cell,
    };
  }

  private drawWalls(cells: readonly Vec[], phase: boolean, metrics: BoardMetrics): void {
    const context = this.context;
    const inset = metrics.cell * 0.06;

    context.save();

    for (const cell of cells) {
      const rect = this.cellRect(cell, metrics);
      context.fillStyle = phase ? this.palette.prism : this.palette.grid;
      context.globalAlpha = phase ? 0.24 : 0.9;
      context.fillRect(
        rect.x + inset,
        rect.y + inset,
        rect.size - inset * 2,
        rect.size - inset * 2,
      );
      context.globalAlpha = phase ? 0.8 : 0.85;
      context.strokeStyle = phase ? this.palette.prism : this.palette.border;
      context.lineWidth = Math.max(1, metrics.cell * 0.055);

      if (phase) {
        context.setLineDash([metrics.cell * 0.16, metrics.cell * 0.12]);
      } else {
        context.setLineDash([]);
      }

      context.strokeRect(
        rect.x + inset * 1.6,
        rect.y + inset * 1.6,
        rect.size - inset * 3.2,
        rect.size - inset * 3.2,
      );
      context.setLineDash([]);
    }

    context.restore();
  }

  private drawConveyors(hazards: HazardSnapshot, timeSec: number, metrics: BoardMetrics): void {
    const context = this.context;

    context.save();
    context.strokeStyle = this.palette.border;
    context.fillStyle = this.palette.border;
    context.lineWidth = Math.max(1, metrics.cell * 0.05);

    for (const conveyor of hazards.conveyors) {
      const rect = this.cellRect(conveyor.cell, metrics);
      const centreX = rect.x + rect.size / 2;
      const centreY = rect.y + rect.size / 2;
      const flow = Math.sin(timeSec * 6);
      const angles: Record<string, number> = {
        right: 0,
        down: Math.PI / 2,
        left: Math.PI,
        up: -Math.PI / 2,
      };

      context.globalAlpha = 0.26;
      context.fillRect(rect.x, rect.y, rect.size, rect.size);
      context.globalAlpha = 0.9;
      context.save();
      context.translate(centreX + flow * rect.size * 0.08, centreY);
      context.rotate(angles[conveyor.direction] ?? 0);
      context.beginPath();
      context.moveTo(-rect.size * 0.22, -rect.size * 0.14);
      context.lineTo(rect.size * 0.05, 0);
      context.lineTo(-rect.size * 0.22, rect.size * 0.14);
      context.stroke();
      context.restore();
    }

    context.restore();
  }

  private drawPortals(hazards: HazardSnapshot, timeSec: number, metrics: BoardMetrics): void {
    const context = this.context;
    const colours: Record<string, string> = {
      A: this.palette.border,
      B: this.palette.danger,
      C: this.palette.golden,
      D: this.palette.prism,
    };

    context.save();

    for (const pair of hazards.portals) {
      const colour = colours[pair.pair] ?? this.palette.border;

      for (const endpoint of [pair.a, pair.b]) {
        const rect = this.cellRect(endpoint, metrics);
        const x = rect.x + rect.size / 2;
        const y = rect.y + rect.size / 2;
        const radius = rect.size * 0.32;

        context.globalAlpha = 0.9;
        context.strokeStyle = colour;
        context.lineWidth = Math.max(1.5, rect.size * 0.075);
        context.setLineDash([rect.size * 0.18, rect.size * 0.1]);
        context.lineDashOffset = -timeSec * rect.size * 0.5;
        context.beginPath();
        context.arc(x, y, radius, 0, TAU);
        context.stroke();
        context.setLineDash([]);
        context.lineDashOffset = 0;
        context.fillStyle = colour;
        context.font = `${Math.round(rect.size * 0.34)}px 'JetBrains Mono', monospace`;
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.fillText(pair.pair, x, y);
      }
    }

    context.restore();
  }

  private drawLasers(lasers: readonly LaserHazard[], timeSec: number, metrics: BoardMetrics): void {
    const context = this.context;

    context.save();

    for (const laser of lasers) {
      const first = laser.cells[0];
      const last = laser.cells[laser.cells.length - 1];

      if (!first || !last) {
        continue;
      }

      const start = this.cellRect(first, metrics);
      const end = this.cellRect(last, metrics);
      const startX = start.x + start.size / 2;
      const startY = start.y + start.size / 2;
      const endX = end.x + end.size / 2;
      const endY = end.y + end.size / 2;
      const cycle = laserCycleAt(laser, timeSec);

      context.beginPath();
      context.moveTo(startX, startY);
      context.lineTo(endX, endY);

      if (cycle.mode === 'warn') {
        // docs/06 §5: 1px blinking red line for 0.75s before the beam.
        context.globalAlpha = 0.45 + Math.abs(Math.sin(timeSec * 12)) * 0.5;
        context.strokeStyle = this.palette.danger;
        context.lineWidth = 1;
        context.shadowBlur = 0;
        context.stroke();
      } else if (cycle.mode === 'active') {
        context.globalAlpha = 0.95;
        context.strokeStyle = this.palette.danger;
        context.lineWidth = metrics.cell * 0.42;
        context.shadowColor = this.palette.danger;
        context.shadowBlur = metrics.cell * 0.8;
        context.stroke();
        context.shadowBlur = 0;
        context.strokeStyle = this.palette.white;
        context.lineWidth = metrics.cell * 0.14;
        context.stroke();
      } else {
        context.globalAlpha = 0.22;
        context.strokeStyle = this.palette.danger;
        context.lineWidth = 2;
        context.shadowBlur = 0;
        context.stroke();
      }
    }

    context.restore();
  }

  private drawMines(mines: HazardSnapshot['mines'], timeSec: number, metrics: BoardMetrics): void {
    const context = this.context;

    context.save();

    for (const mine of mines) {
      const rect = this.cellRect(mine.cell, metrics);
      const x = rect.x + rect.size / 2;
      const y = rect.y + rect.size / 2;
      const pulse = 1 + Math.sin(timeSec * 5.2) * 0.14;
      const radius = rect.size * 0.26 * pulse;

      context.globalAlpha = 1;
      context.fillStyle = this.palette.background;
      context.strokeStyle = this.palette.danger;
      context.lineWidth = Math.max(1, rect.size * 0.06);
      context.beginPath();
      context.arc(x, y, radius, 0, TAU);
      context.fill();
      context.stroke();

      context.beginPath();

      for (let index = 0; index < 4; index += 1) {
        const angle = (index / 4) * TAU + timeSec * 0.4;
        context.moveTo(x + Math.cos(angle) * radius * 1.1, y + Math.sin(angle) * radius * 1.1);
        context.lineTo(x + Math.cos(angle) * radius * 1.5, y + Math.sin(angle) * radius * 1.5);
      }

      context.stroke();
      context.fillStyle = this.palette.danger;
      context.beginPath();
      context.arc(x, y, radius * 0.32, 0, TAU);
      context.fill();
    }

    context.restore();
  }

  private drawMovingBlocks(
    blocks: readonly MovingBlockState[],
    timeSec: number,
    metrics: BoardMetrics,
  ): void {
    const context = this.context;

    context.save();

    for (const block of blocks) {
      const warning = isMovingBlockWarning(block);
      const blink = warning ? 0.55 + Math.abs(Math.sin(timeSec * 14)) * 0.45 : 1;

      for (const cell of movingBlockCells(block)) {
        const rect = this.cellRect(cell, metrics);
        const inset = rect.size * 0.07;
        context.globalAlpha = 0.92;
        context.fillStyle = this.palette.snakeTail;
        context.fillRect(
          rect.x + inset,
          rect.y + inset,
          rect.size - inset * 2,
          rect.size - inset * 2,
        );
        context.globalAlpha = blink;
        context.strokeStyle = this.palette.danger;
        context.lineWidth = Math.max(1, rect.size * 0.07);
        context.strokeRect(
          rect.x + inset * 1.6,
          rect.y + inset * 1.6,
          rect.size - inset * 3.2,
          rect.size - inset * 3.2,
        );
      }
    }

    context.restore();
  }

  private drawPowerUps(
    pickups: readonly PowerUpPickup[],
    timeSec: number,
    metrics: BoardMetrics,
  ): void {
    const context = this.context;

    for (const pickup of pickups) {
      const config = POWERUPS[pickup.powerUpId];
      const remaining = pickup.expiresAtSec - timeSec;
      const blink =
        remaining <= POWERUP_FADE_SEC
          ? 0.32 + 0.68 * (0.5 + 0.5 * Math.sin(timeSec * 12 + pickup.id))
          : 1;
      const x = metrics.offsetX + (pickup.cell.x + 0.5) * metrics.cell;
      const y = metrics.offsetY + (pickup.cell.y + 0.5) * metrics.cell;
      const size = metrics.cell * 0.72;

      context.save();
      context.globalAlpha = blink;
      context.shadowColor = config.color;
      context.shadowBlur = metrics.cell * 0.42;
      roundedRect(context, x - size / 2, y - size / 2, size, size, metrics.cell * 0.16);
      context.fillStyle = this.palette.background;
      context.globalAlpha = blink * 0.72;
      context.fill();
      context.globalAlpha = blink;
      context.lineWidth = Math.max(1, metrics.cell * 0.035);
      context.strokeStyle = config.color;
      context.stroke();
      context.shadowBlur = 0;
      this.drawPowerUpShape(config.shape, x, y, size * 0.29, config.color);
      context.restore();
    }
  }

  private drawPowerUpShape(
    shape: PowerUpShape,
    x: number,
    y: number,
    radius: number,
    color: string,
  ): void {
    const context = this.context;
    const r = radius;

    context.save();
    context.strokeStyle = color;
    context.fillStyle = color;
    context.lineWidth = Math.max(1.5, r * 0.28);
    context.lineCap = 'round';
    context.lineJoin = 'round';

    switch (shape) {
      case 'chevrons':
        context.beginPath();
        context.moveTo(x - r * 0.7, y - r * 0.7);
        context.lineTo(x, y);
        context.lineTo(x - r * 0.7, y + r * 0.7);
        context.moveTo(x, y - r * 0.7);
        context.lineTo(x + r * 0.7, y);
        context.lineTo(x, y + r * 0.7);
        context.stroke();
        break;
      case 'hourglass':
        context.beginPath();
        context.moveTo(x - r * 0.75, y - r);
        context.lineTo(x + r * 0.75, y - r);
        context.lineTo(x - r * 0.75, y + r);
        context.lineTo(x + r * 0.75, y + r);
        context.closePath();
        context.stroke();
        context.beginPath();
        context.moveTo(x, y - r * 0.25);
        context.lineTo(x, y + r * 0.25);
        context.stroke();
        break;
      case 'magnet':
        context.beginPath();
        context.arc(x, y - r * 0.15, r * 0.62, Math.PI, 0, false);
        context.lineTo(x + r * 0.62, y + r * 0.75);
        context.moveTo(x - r * 0.62, y - r * 0.15);
        context.lineTo(x - r * 0.62, y + r * 0.75);
        context.stroke();
        context.fillRect(x - r * 0.82, y + r * 0.55, r * 0.4, r * 0.4);
        context.fillRect(x + r * 0.42, y + r * 0.55, r * 0.4, r * 0.4);
        break;
      case 'ghost':
        context.beginPath();
        context.arc(x, y - r * 0.15, r * 0.72, Math.PI, 0, false);
        context.lineTo(x + r * 0.72, y + r * 0.72);
        context.lineTo(x + r * 0.36, y + r * 0.42);
        context.lineTo(x, y + r * 0.72);
        context.lineTo(x - r * 0.36, y + r * 0.42);
        context.lineTo(x - r * 0.72, y + r * 0.72);
        context.closePath();
        context.stroke();
        break;
      case 'scissors':
        context.beginPath();
        context.arc(x - r * 0.55, y + r * 0.55, r * 0.28, 0, TAU);
        context.stroke();
        context.beginPath();
        context.arc(x + r * 0.55, y + r * 0.55, r * 0.28, 0, TAU);
        context.stroke();
        context.beginPath();
        context.moveTo(x - r * 0.35, y + r * 0.3);
        context.lineTo(x + r * 0.6, y - r * 0.8);
        context.moveTo(x + r * 0.35, y + r * 0.3);
        context.lineTo(x - r * 0.6, y - r * 0.8);
        context.stroke();
        break;
      case 'hexagon':
      case 'star':
      case 'burst': {
        const points = shape === 'hexagon' ? 6 : shape === 'star' ? 4 : 8;
        const inner = shape === 'hexagon' ? 1 : shape === 'star' ? 0.42 : 0.55;

        context.beginPath();

        for (let index = 0; index < points * 2; index += 1) {
          const angle = -Math.PI / 2 + (index / (points * 2)) * TAU;
          const scale = index % 2 === 0 ? 1 : inner;
          const px = x + Math.cos(angle) * r * scale;
          const py = y + Math.sin(angle) * r * scale;

          if (index === 0) {
            context.moveTo(px, py);
          } else {
            context.lineTo(px, py);
          }
        }

        context.closePath();
        context.stroke();
        break;
      }
      case 'clover':
        for (const offset of [
          { x: -0.42, y: -0.42 },
          { x: 0.42, y: -0.42 },
          { x: -0.42, y: 0.42 },
          { x: 0.42, y: 0.42 },
        ]) {
          context.beginPath();
          context.arc(x + r * offset.x, y + r * offset.y, r * 0.42, 0, TAU);
          context.fill();
        }
        context.beginPath();
        context.moveTo(x, y + r * 0.5);
        context.lineTo(x, y + r * 1.05);
        context.stroke();
        break;
    }

    context.restore();
  }

  private drawFood(food: Food, metrics: BoardMetrics, timeSec: number): void {
    const context = this.context;
    const x = metrics.offsetX + (food.cell.x + 0.5) * metrics.cell;
    const y = metrics.offsetY + (food.cell.y + 0.5) * metrics.cell;
    const pulse = 1 + Math.sin(timeSec * 5 + food.id * 1.7) * 0.08;
    const radius = metrics.cell * 0.31 * pulse;

    context.save();
    context.shadowColor = particleColor(food.kind, this.palette);
    context.shadowBlur = metrics.cell * 0.48;
    context.globalAlpha = 1;
    context.fillStyle = particleColor(food.kind, this.palette);

    switch (food.kind) {
      case 'apple':
        context.beginPath();
        context.arc(x, y, radius, 0, TAU);
        context.fill();
        context.shadowBlur = 0;
        context.fillStyle = this.palette.leaf;
        context.beginPath();
        context.ellipse(
          x + radius * 0.55,
          y - radius * 0.7,
          radius * 0.35,
          radius * 0.16,
          -0.6,
          0,
          TAU,
        );
        context.fill();
        break;
      case 'golden':
      case 'prism': {
        const points = food.kind === 'golden' ? 6 : 4;
        context.beginPath();

        for (let index = 0; index < points; index += 1) {
          const angle = -Math.PI / 2 + (index / points) * TAU;
          const px = x + Math.cos(angle) * radius * 1.15;
          const py = y + Math.sin(angle) * radius * 1.15;

          if (index === 0) {
            context.moveTo(px, py);
          } else {
            context.lineTo(px, py);
          }
        }

        context.closePath();
        context.fill();
        break;
      }
      case 'fragment':
        context.beginPath();
        context.moveTo(x, y - radius);
        context.lineTo(x + radius, y + radius * 0.8);
        context.lineTo(x - radius, y + radius * 0.8);
        context.closePath();
        context.fill();
        break;
      case 'energy':
        context.lineWidth = Math.max(2, metrics.cell * 0.12);
        context.strokeStyle = this.palette.energy;
        context.beginPath();
        context.arc(x, y, radius, 0, TAU);
        context.stroke();
        context.fillStyle = this.palette.energy;
        context.beginPath();
        context.arc(x, y, radius * 0.42, 0, TAU);
        context.fill();
        break;
    }

    context.restore();
  }

  private burst(cell: Vec, color: string, count: number, lifeSec = PARTICLE_LIFE_SEC): void {
    const total = this.reducedMotion ? Math.max(2, Math.ceil(count / 2)) : count;
    this.burstSequence += 1;

    for (let index = 0; index < total; index += 1) {
      const particle = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % this.particles.length;

      if (!particle) {
        continue;
      }

      const angle = (index / total) * TAU + this.burstSequence * 0.37;
      const speed = 2.2 + (index % 4) * 0.75;

      particle.active = true;
      particle.x = cell.x + 0.5;
      particle.y = cell.y + 0.5;
      particle.vx = Math.cos(angle) * speed;
      particle.vy = Math.sin(angle) * speed;
      particle.life = lifeSec;
      particle.maxLife = lifeSec;
      particle.size = 0.08 + (index % 3) * 0.035;
      particle.color = color;
    }
  }

  private updateParticles(deltaSec: number): void {
    if (deltaSec <= 0) {
      return;
    }

    for (const particle of this.particles) {
      if (!particle.active) {
        continue;
      }

      particle.life -= deltaSec;

      if (particle.life <= 0) {
        particle.active = false;
        continue;
      }

      particle.x += particle.vx * deltaSec;
      particle.y += particle.vy * deltaSec;
      particle.vx *= 0.94;
      particle.vy = particle.vy * 0.94 + 4.5 * deltaSec;
    }
  }

  private drawParticles(metrics: BoardMetrics): void {
    const context = this.context;
    context.save();

    for (const particle of this.particles) {
      if (!particle.active) {
        continue;
      }

      const alpha = clamp01(particle.life / particle.maxLife);
      const size = Math.max(1.5, particle.size * metrics.cell * (0.6 + alpha * 0.8));
      const x = metrics.offsetX + particle.x * metrics.cell;
      const y = metrics.offsetY + particle.y * metrics.cell;

      context.globalAlpha = alpha;
      context.fillStyle = particle.color;
      context.fillRect(x - size / 2, y - size / 2, size, size);
    }

    context.restore();
  }
}
