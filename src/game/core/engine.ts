import {
  CAMPAIGN_HEARTS,
  DEFAULT_SPEED_TPS,
  ENDLESS_APPLE_COUNT,
  ENDLESS_FOODS_PER_STEP,
  ENDLESS_GOLDEN_EVERY_FOODS,
  ENDLESS_HEARTS,
  ENDLESS_SPEED_CAP,
  ENDLESS_SPEED_STEP,
  FRAGMENT_DROP_MAX,
  GOLDEN_EVERY_FOODS,
  INPUT_BUFFER_SIZE,
  INVULN_AFTER_RESPAWN_SEC,
  MAX_LENGTH,
  MAX_SPEED_TPS,
  MAX_TICKS_PER_ADVANCE,
  MIN_SPEED_TPS,
  RESPAWN_DELAY_SEC,
  RESPAWN_LENGTH,
  START_LENGTH,
  BOARD_COLS,
  BOARD_ROWS,
} from './config';
import { collidesWithSelf } from './collision';
import { isInside, sameCell } from './grid';
import { InputBuffer } from './input-buffer';
import { createRng, type Rng } from './rng';
import { createSnake, findRespawnHead, nextHead, resolveDirection } from './snake';
import type {
  BoardSize,
  DamageCause,
  Direction,
  FailReason,
  Food,
  FoodKind,
  GameEvent,
  GameMode,
  GamePhase,
  GameSnapshot,
  GameState,
  Vec,
} from './types';
import { createCombo, registerFood, resetCombo, tickCombo } from '../systems/combo-system';
import {
  createFood,
  findFoodAt,
  findFoodCell,
  foodGrowth,
  isFoodExpired,
  minDistanceFor,
} from '../systems/food-system';
import { applyDamagePenalty, foodScore } from '../systems/scoring';

export interface GameEngineOptions {
  readonly mode?: GameMode;
  readonly seed?: string;
  readonly cols?: number;
  readonly rows?: number;
  readonly hearts?: number;
  readonly baseSpeedTps?: number;
  readonly goldenEveryFoods?: number;
}

const DEFAULT_SEED = 'neon-serpent';

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function isFoodKind(value: FoodKind): boolean {
  return value !== 'fragment' && value !== 'energy';
}

export class GameEngine {
  private readonly mode: GameMode;
  private readonly board: BoardSize;
  private readonly baseSpeedTps: number;
  private readonly goldenEveryFoods: number;
  private readonly appleTarget: number;
  private readonly configuredHearts?: number;
  private seed: string;
  private rng: Rng;
  private input = new InputBuffer(INPUT_BUFFER_SIZE);
  private accumulatorMs = 0;
  private foodId = 0;
  private pendingAppleSpawns = 0;
  private pendingGoldenSpawn = false;
  private current: GameState;

  constructor(options: GameEngineOptions = {}) {
    this.mode = options.mode ?? 'endless';
    this.seed = options.seed ?? DEFAULT_SEED;
    this.board = {
      cols: Math.max(START_LENGTH, Math.floor(options.cols ?? BOARD_COLS)),
      rows: Math.max(1, Math.floor(options.rows ?? BOARD_ROWS)),
    };
    this.baseSpeedTps = clamp(
      options.baseSpeedTps ?? DEFAULT_SPEED_TPS,
      MIN_SPEED_TPS,
      MAX_SPEED_TPS,
    );
    this.goldenEveryFoods =
      options.goldenEveryFoods ??
      (this.mode === 'endless' ? ENDLESS_GOLDEN_EVERY_FOODS : GOLDEN_EVERY_FOODS);
    this.appleTarget = this.mode === 'endless' ? ENDLESS_APPLE_COUNT : 1;
    this.configuredHearts = options.hearts;
    this.rng = createRng(this.seed);
    this.current = this.createInitialState(options.hearts);
  }

  get state(): GameState {
    return this.current;
  }

  get tickMs(): number {
    return 1000 / this.current.speedTps;
  }

  get pendingInputs(): readonly Direction[] {
    return this.input.pending;
  }

  start(): boolean {
    if (this.current.phase !== 'intro') {
      return false;
    }

    this.current.phase = 'playing';
    this.spawnInitialFoods();
    this.syncRng();
    return true;
  }

  pause(): boolean {
    if (this.current.phase !== 'playing') {
      return false;
    }

    this.current.phase = 'paused';
    return true;
  }

  resume(): boolean {
    if (this.current.phase !== 'paused') {
      return false;
    }

    this.current.phase = 'playing';
    this.input.clear();
    return true;
  }

  togglePause(): boolean {
    return this.current.phase === 'paused' ? this.resume() : this.pause();
  }

  restart(seedOrOptions: string | { readonly seed?: string } = this.seed): void {
    this.seed =
      typeof seedOrOptions === 'string' ? seedOrOptions : (seedOrOptions.seed ?? this.seed);
    this.rng = createRng(this.seed);
    this.input = new InputBuffer(INPUT_BUFFER_SIZE);
    this.accumulatorMs = 0;
    this.foodId = 0;
    this.pendingAppleSpawns = 0;
    this.pendingGoldenSpawn = false;
    this.current = this.createInitialState(this.configuredHearts);
    this.current.phase = 'playing';
    this.spawnInitialFoods();
    this.syncRng();
  }

  pushInput(direction: Direction): boolean {
    if (this.current.phase !== 'playing') {
      return false;
    }

    return this.input.push(direction, this.current.snake.direction);
  }

  tick(): boolean {
    if (this.current.phase !== 'playing') {
      return false;
    }

    const deltaSec = 1 / this.current.speedTps;
    this.current.tick += 1;
    this.current.timeSec += deltaSec;
    this.current.stats.elapsedSec = this.current.timeSec;

    this.current.combo = tickCombo(this.current.combo, deltaSec);

    if (this.current.respawn) {
      this.updateRespawn(deltaSec);
      this.finishTick();
      return true;
    }

    const requested = this.input.next(this.current.snake.direction);
    const direction = resolveDirection(
      this.current.snake,
      requested ?? this.current.snake.direction,
    );
    const head = nextHead(this.current.snake, direction);

    if (!isInside(this.board, head)) {
      this.applyDamage('wall');
      this.finishTick();
      return true;
    }

    if (collidesWithSelf(this.current.snake.cells, head, this.current.snake.growth > 0)) {
      this.applyDamage('self');
      this.finishTick();
      return true;
    }

    const foodAtHead = findFoodAt(this.current.foods, head);
    let growth = this.current.snake.growth;

    if (foodAtHead) {
      growth += foodGrowth(foodAtHead.kind);
      this.current.foods = this.current.foods.filter((food) => food.id !== foodAtHead.id);
    }

    this.moveSnake(head, direction, growth);

    if (foodAtHead) {
      this.consumeFood(foodAtHead);
    }

    this.expireFoods();
    this.spawnPendingFoods(foodAtHead?.kind === 'apple');
    this.updateSpeed();
    this.finishTick();
    return true;
  }

  /** Test/loop helper: advances simulated milliseconds through fixed ticks. */
  advance(deltaMs: number): number {
    if (this.current.phase !== 'playing' || deltaMs <= 0) {
      return 0;
    }

    this.accumulatorMs += deltaMs;
    let ticks = 0;

    while (
      this.accumulatorMs >= this.tickMs &&
      ticks < MAX_TICKS_PER_ADVANCE &&
      this.current.phase === 'playing'
    ) {
      const stepMs = this.tickMs;
      this.tick();
      this.accumulatorMs -= stepMs;
      ticks += 1;
    }

    return ticks;
  }

  drainEvents(): GameEvent[] {
    const events = this.current.events;
    this.current.events = [];
    return events;
  }

  snapshot(): GameSnapshot {
    return {
      tick: this.current.tick,
      timeSec: this.current.timeSec,
      phase: this.current.phase,
      mode: this.current.mode,
      board: { ...this.current.board },
      score: this.current.score,
      hearts: this.current.hearts,
      speedTps: this.current.speedTps,
      snake: {
        cells: this.current.snake.cells.map((cell) => ({ ...cell })),
        direction: this.current.snake.direction,
        growth: this.current.snake.growth,
        alive: this.current.snake.alive,
        invulnUntilSec: this.current.snake.invulnUntilSec,
      },
      foods: this.current.foods.map((food) => ({ ...food, cell: { ...food.cell } })),
      combo: { ...this.current.combo },
      stats: { ...this.current.stats },
      rng: this.rng.snapshot(),
    };
  }

  /** Debug helper used by headless tests; not a gameplay entry point. */
  placeFood(kind: FoodKind, cell: Vec): Food {
    this.current.foods = this.current.foods.filter((food) => !sameCell(food.cell, cell));
    const food = createFood(this.nextFoodId(), kind, cell, this.current.timeSec);
    this.current.foods.push(food);
    return food;
  }

  readonly debug = {
    placeFood: (kind: FoodKind, cell: Vec): Food => this.placeFood(kind, cell),
    step: (ticks = 1): void => {
      for (let index = 0; index < ticks; index += 1) {
        this.tick();
      }
    },
    damage: (cause: DamageCause = 'wall'): void => {
      this.applyDamage(cause);
    },
    setPhase: (phase: GamePhase): void => {
      this.current.phase = phase;
    },
    snapshot: (): GameSnapshot => this.snapshot(),
  };

  private createInitialState(hearts?: number): GameState {
    const head = {
      x: Math.max(START_LENGTH - 1, Math.floor(this.board.cols / 2)),
      y: Math.floor(this.board.rows / 2),
    };
    const snake = createSnake(head, 'right', START_LENGTH);
    const defaultHearts = this.mode === 'endless' ? ENDLESS_HEARTS : CAMPAIGN_HEARTS;

    return {
      tick: 0,
      timeSec: 0,
      phase: 'intro',
      mode: this.mode,
      board: this.board,
      snake,
      foods: [],
      combo: createCombo(),
      score: 0,
      hearts: Math.max(1, Math.floor(hearts ?? defaultHearts)),
      speedTps: this.baseSpeedTps,
      stats: {
        foodsEaten: 0,
        maxCombo: 0,
        elapsedSec: 0,
        deaths: 0,
      },
      respawn: null,
      rng: this.rng.snapshot(),
      events: [],
    };
  }

  private spawnInitialFoods(): void {
    for (let count = 0; count < this.appleTarget; count += 1) {
      this.trySpawnFood('apple');
    }
  }

  private nextFoodId(): number {
    this.foodId += 1;
    return this.foodId;
  }

  private occupiedCells(): Vec[] {
    return [...this.current.snake.cells, ...this.current.foods.map((food) => food.cell)];
  }

  private trySpawnFood(kind: FoodKind): Food | null {
    const head = this.current.snake.cells[0];

    if (!head) {
      return null;
    }

    const cell = findFoodCell({
      board: this.board,
      head,
      direction: this.current.snake.direction,
      occupied: this.occupiedCells(),
      rng: this.rng,
      minDistance: minDistanceFor(kind),
    });

    if (!cell) {
      return null;
    }

    const food = createFood(this.nextFoodId(), kind, cell, this.current.timeSec);
    this.current.foods.push(food);
    this.syncRng();
    return food;
  }

  private moveSnake(head: Vec, direction: Direction, growth: number): void {
    const cells = [head, ...this.current.snake.cells];
    let remainingGrowth = growth;

    if (remainingGrowth > 0 && cells.length <= MAX_LENGTH) {
      remainingGrowth -= 1;
    } else {
      cells.pop();
      remainingGrowth = 0;
    }

    this.current.snake = {
      ...this.current.snake,
      cells,
      direction,
      growth: remainingGrowth,
      alive: true,
    };
  }

  private consumeFood(food: Food): void {
    let awarded = 0;

    if (isFoodKind(food.kind)) {
      const previousMultiplier = this.current.combo.multiplier;
      this.current.combo = registerFood(this.current.combo);
      this.current.stats.foodsEaten += 1;
      awarded = foodScore(food.kind, this.current.combo.multiplier);

      if (this.current.combo.multiplier !== previousMultiplier) {
        this.current.events.push({
          type: 'combo:tier',
          combo: this.current.combo.combo,
          multiplier: this.current.combo.multiplier,
        });
      }
    } else {
      awarded = foodScore(food.kind, this.current.combo.multiplier);
    }

    this.current.score += awarded;
    this.current.stats.maxCombo = Math.max(this.current.stats.maxCombo, this.current.combo.combo);

    if (food.kind === 'apple') {
      this.pendingAppleSpawns += 1;
    }

    if (
      isFoodKind(food.kind) &&
      this.current.stats.foodsEaten > 0 &&
      this.current.stats.foodsEaten % this.goldenEveryFoods === 0
    ) {
      this.pendingGoldenSpawn = true;
    }

    this.current.events.push({
      type: 'food:eaten',
      kind: food.kind,
      cell: { ...food.cell },
      score: awarded,
      combo: this.current.combo.combo,
    });
  }

  private expireFoods(): void {
    this.current.foods = this.current.foods.filter(
      (food) => !isFoodExpired(food, this.current.timeSec),
    );
  }

  private spawnPendingFoods(skipApples = false): void {
    if (!skipApples) {
      const apples = this.current.foods.filter((food) => food.kind === 'apple').length;
      const missingApples = Math.max(0, this.appleTarget - apples);
      const spawns = Math.min(missingApples, this.pendingAppleSpawns);

      for (let count = 0; count < spawns; count += 1) {
        if (!this.trySpawnFood('apple')) {
          break;
        }

        this.pendingAppleSpawns = Math.max(0, this.pendingAppleSpawns - 1);
      }
    }

    if (this.pendingGoldenSpawn && !this.current.foods.some((food) => food.kind === 'golden')) {
      if (this.trySpawnFood('golden')) {
        this.pendingGoldenSpawn = false;
      }
    }

    if (!skipApples && this.pendingAppleSpawns > 0 && !this.findAnySpawnCell()) {
      this.finishBoardFull();
    }
  }

  private findAnySpawnCell(): Vec | null {
    const head = this.current.snake.cells[0];

    if (!head) {
      return null;
    }

    return findFoodCell({
      board: this.board,
      head,
      direction: this.current.snake.direction,
      occupied: this.occupiedCells(),
      rng: this.rng,
      minDistance: 1,
    });
  }

  private updateSpeed(): void {
    if (this.mode !== 'endless') {
      return;
    }

    const steps = Math.floor(this.current.stats.foodsEaten / ENDLESS_FOODS_PER_STEP);
    this.current.speedTps = clamp(
      this.baseSpeedTps + steps * ENDLESS_SPEED_STEP,
      MIN_SPEED_TPS,
      ENDLESS_SPEED_CAP,
    );
  }

  private updateRespawn(deltaSec: number): void {
    const respawn = this.current.respawn;

    if (!respawn) {
      return;
    }

    respawn.remainingSec = Math.max(0, respawn.remainingSec - deltaSec);

    if (respawn.remainingSec > 0) {
      return;
    }

    this.respawnSnake();
    this.current.respawn = null;
    this.input.clear();
  }

  private respawnSnake(): void {
    const oldCells = this.current.snake.cells;
    const occupied = this.current.foods.map((food) => food.cell);
    const head = findRespawnHead(this.board, occupied, RESPAWN_LENGTH);
    const spawnHead = head ?? this.findFallbackHead(occupied);

    if (!spawnHead) {
      this.finishBoardFull();
      return;
    }

    const snake = createSnake(spawnHead, 'right', head ? RESPAWN_LENGTH : 1);
    snake.invulnUntilSec = this.current.timeSec + INVULN_AFTER_RESPAWN_SEC;
    this.current.snake = snake;
    this.dropFragments(oldCells);
    this.current.events.push({
      type: 'snake:respawned',
      cell: { ...spawnHead },
      invulnUntilSec: snake.invulnUntilSec,
    });
  }

  private findFallbackHead(occupied: readonly Vec[]): Vec | null {
    for (let y = 0; y < this.board.rows; y += 1) {
      for (let x = 0; x < this.board.cols; x += 1) {
        const cell = { x, y };

        if (!occupied.some((entry) => sameCell(entry, cell))) {
          return cell;
        }
      }
    }

    return null;
  }

  private dropFragments(cells: readonly Vec[]): void {
    if (cells.length === 0) {
      return;
    }

    const stride = Math.max(1, Math.ceil(cells.length / FRAGMENT_DROP_MAX));
    let dropped = 0;

    for (let index = 0; index < cells.length && dropped < FRAGMENT_DROP_MAX; index += stride) {
      const cell = cells[index];

      if (!cell) {
        continue;
      }

      if (
        this.current.foods.some((food) => sameCell(food.cell, cell)) ||
        this.current.snake.cells.some((entry) => sameCell(entry, cell))
      ) {
        continue;
      }

      this.current.foods.push(
        createFood(this.nextFoodId(), 'fragment', cell, this.current.timeSec),
      );
      dropped += 1;
    }
  }

  private applyDamage(cause: DamageCause): void {
    if (this.current.timeSec < this.current.snake.invulnUntilSec) {
      return;
    }

    this.current.snake.alive = false;
    this.current.combo = resetCombo(this.current.combo);
    this.current.score = applyDamagePenalty(this.current.score);
    this.current.hearts = Math.max(0, this.current.hearts - 1);
    this.current.stats.deaths += 1;

    this.current.events.push({
      type: 'snake:damaged',
      cause,
      heartsLeft: this.current.hearts,
    });

    if (this.current.hearts === 0) {
      this.current.events.push({ type: 'snake:died', cause });
      this.fail('hearts');
      return;
    }

    this.current.respawn = { remainingSec: RESPAWN_DELAY_SEC };
  }

  private fail(reason: FailReason): void {
    this.current.phase = 'failed';
    this.current.snake.alive = false;
    this.current.respawn = null;
    this.current.events.push({ type: 'level:failed', reason });
  }

  private finishBoardFull(): void {
    this.current.phase = 'complete';
    this.current.snake.alive = false;
    this.current.respawn = null;
    this.current.events.push({
      type: 'level:complete',
      score: this.current.score,
      timeSec: this.current.timeSec,
    });
  }

  private finishTick(): void {
    this.current.stats.maxCombo = Math.max(this.current.stats.maxCombo, this.current.combo.combo);
    this.current.stats.elapsedSec = this.current.timeSec;
    this.syncRng();
  }

  private syncRng(): void {
    this.current.rng = this.rng.snapshot();
  }
}
