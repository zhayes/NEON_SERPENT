import {
  BLAST_RADIUS,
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
  INVULN_AFTER_SHIELD_SEC,
  MAX_LENGTH,
  MAX_SPEED_TPS,
  MAX_TICKS_PER_ADVANCE,
  MIN_SPEED_TPS,
  RESPAWN_DELAY_SEC,
  RESPAWN_LENGTH,
  START_LENGTH,
  BOARD_COLS,
  BOARD_ROWS,
  PHASE_DURATION_SEC,
  SHIELD_DURATION_SEC,
} from './config';
import { collidesWithSelf } from './collision';
import { addCell, isInside, sameCell, wrapCell } from './grid';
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
  HazardState,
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
import {
  createObjectiveState,
  updateObjectives,
  type ObjectiveContext,
} from '../systems/objective-system';
import { applyDamagePenalty, foodScore } from '../systems/scoring';
import { calculateStars } from '../systems/star-rating';
import {
  advanceMovingBlocks,
  blastHazards,
  cloneHazardState,
  contactAt,
  conveyorAt,
  createEmptyHazardState,
  createHazardState,
  hazardBlockedCells,
  resolvePortalStep,
  type HazardRemoval,
} from '../systems/hazard-system';
import { parseLevel } from '../levels/parse';
import {
  resolveLevelModifiers,
  type LevelDef,
  type ModifierId,
  type Objective,
} from '../levels/schema';

export interface GameEngineOptions {
  readonly mode?: GameMode;
  readonly seed?: string;
  readonly cols?: number;
  readonly rows?: number;
  readonly hearts?: number;
  readonly baseSpeedTps?: number;
  readonly goldenEveryFoods?: number;
  /** Campaign level data; objectives, timers and basic tuning are derived from it. */
  readonly level?: LevelDef;
  /** Explicit objective override for tests and non-level modes. */
  readonly objectives?: readonly Objective[];
  readonly timeLimitSec?: number;
  readonly parTimeSec?: number;
  readonly secondaryTarget?: number;
}

type ObjectiveConfig = Omit<ObjectiveContext, 'metrics'>;
type DamageOutcome = 'ignored' | 'shielded' | 'damaged';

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
  private readonly speedRampPerFood: number;
  private readonly speedCap: number;
  private readonly goldenAtStart: boolean;
  private readonly objectiveConfig: ObjectiveConfig | null;
  private readonly hazardTemplate: HazardState;
  private readonly modifiers: readonly ModifierId[];
  private readonly wrapEnabled: boolean;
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
    const level = options.level;
    this.baseSpeedTps = clamp(
      options.baseSpeedTps ?? level?.speed.base ?? DEFAULT_SPEED_TPS,
      MIN_SPEED_TPS,
      MAX_SPEED_TPS,
    );
    this.goldenEveryFoods =
      options.goldenEveryFoods ??
      level?.food.goldenEvery ??
      (this.mode === 'endless' ? ENDLESS_GOLDEN_EVERY_FOODS : GOLDEN_EVERY_FOODS);
    this.appleTarget =
      level?.food.normalOnBoard ?? (this.mode === 'endless' ? ENDLESS_APPLE_COUNT : 1);
    this.configuredHearts = options.hearts ?? level?.hearts;
    this.speedRampPerFood = level?.speed.rampPerFood ?? 0;
    this.speedCap = level?.speed.cap ?? MAX_SPEED_TPS;
    this.goldenAtStart = level?.food.goldenAtStart ?? false;
    this.modifiers = level ? resolveLevelModifiers(level) : [];
    this.wrapEnabled = this.modifiers.includes('wrap');

    if (level) {
      const parsed = parseLevel(level.ascii);
      this.hazardTemplate = createHazardState(parsed, level.hazards);
    } else {
      this.hazardTemplate = createEmptyHazardState();
    }

    const objectives = options.objectives ?? level?.objectives ?? [];
    const timeLimitSec = options.timeLimitSec ?? level?.timeLimitSec;
    const parTimeSec = options.parTimeSec ?? level?.parTimeSec;
    const secondaryTarget = options.secondaryTarget ?? level?.food.secondaryTarget;

    this.objectiveConfig =
      objectives.length > 0 ? { objectives, timeLimitSec, parTimeSec, secondaryTarget } : null;

    this.rng = createRng(this.seed);
    this.current = this.createInitialState(this.configuredHearts);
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

  get activeModifiers(): readonly ModifierId[] {
    return this.modifiers;
  }

  start(): boolean {
    if (this.current.phase !== 'intro') {
      return false;
    }

    this.current.phase = 'playing';
    this.spawnInitialFoods();

    if (this.goldenAtStart) {
      this.trySpawnFood('golden');
    }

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

    if (this.goldenAtStart) {
      this.trySpawnFood('golden');
    }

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

    // Moving walls advance before the snake moves so a wall never crushes a
    // player that was already standing in the target cell (docs/06 §2.5).
    advanceMovingBlocks(this.current.hazards.movingBlocks, deltaSec, this.current.snake.cells);

    if (this.current.respawn) {
      this.updateRespawn(deltaSec);
      this.evaluateObjectives(deltaSec);
      this.finishTick();
      return true;
    }

    const snake = this.current.snake;
    const requested = this.input.next(snake.direction);
    let direction = resolveDirection(snake, requested ?? snake.direction);
    const currentHead = snake.cells[0];

    if (currentHead) {
      const conveyor = conveyorAt(this.current.hazards, currentHead);

      if (conveyor) {
        const forcedHead = addCell(currentHead, conveyor.direction);

        // Safety valve docs/06 §2.6: never force an instant neck collision.
        if (!collidesWithSelf(snake.cells, forcedHead, snake.growth > 0)) {
          direction = conveyor.direction;
        }
      }
    }

    let head = nextHead(snake, direction);

    if (!isInside(this.board, head)) {
      if (!this.wrapEnabled) {
        this.applyDamage('wall');
        this.finishTick();
        return true;
      }

      // Boundary first, then portals (docs/03 §2.1): a wrapped head that lands
      // on a portal endpoint teleports in the same tick, and the destination
      // still goes through the wall/self/hazard checks below.
      head = wrapCell(this.board, head);
    }

    if (collidesWithSelf(snake.cells, head, snake.growth > 0)) {
      const outcome = this.applyDamage('self', true);

      if (outcome !== 'ignored') {
        this.finishTick();
        return true;
      }
    }

    // Portals relocate the head before collision, so the exit cell is checked
    // against walls/hazards just like a normal step. No free exit = no jump.
    const portalStep = resolvePortalStep(
      this.current.hazards,
      this.board,
      head,
      snake.cells,
      this.current.timeSec,
    );

    if (portalStep) {
      head = portalStep.head;
    }

    const contact = contactAt(this.current.hazards, head, this.current.timeSec);

    if (contact) {
      const outcome = this.applyDamage(contact.cause, contact.phasePassable);

      if (outcome !== 'ignored') {
        this.finishTick();
        return true;
      }
    }

    const foodAtHead = findFoodAt(this.current.foods, head);
    let growth = snake.growth;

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
    this.evaluateObjectives(deltaSec);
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
      objective: {
        ...this.current.objective,
        progress: this.current.objective.progress.map((progress) => ({ ...progress })),
      },
      effects: { ...this.current.effects },
      hazards: cloneHazardState(this.current.hazards),
      modifiers: [...this.modifiers],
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

  /**
   * Timed phase state used by the phase power-up and hazard collision tests.
   * `activatePhase`/`activateShield` keep the power-up rules in one place; the
   * M3 power-up system calls these instead of duplicating timer handling.
   */
  activatePhase(durationSec: number = PHASE_DURATION_SEC): void {
    this.current.effects.phaseUntilSec = Math.max(
      this.current.effects.phaseUntilSec,
      this.current.timeSec + Math.max(0, durationSec),
    );
  }

  activateShield(durationSec: number = SHIELD_DURATION_SEC): void {
    this.current.effects.shieldUntilSec = Math.max(
      this.current.effects.shieldUntilSec,
      this.current.timeSec + Math.max(0, durationSec),
    );
  }

  /** Blast the current head (or an explicit centre); returns destroyed hazards. */
  blast(center?: Vec): HazardRemoval[] {
    const target = center ?? this.current.snake.cells[0];

    if (!target) {
      return [];
    }

    return blastHazards(this.current.hazards, target, BLAST_RADIUS);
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
    grantPhase: (seconds: number = PHASE_DURATION_SEC): void => {
      this.activatePhase(seconds);
    },
    grantShield: (seconds: number = SHIELD_DURATION_SEC): void => {
      this.activateShield(seconds);
    },
    blast: (center?: Vec): HazardRemoval[] => this.blast(center),
    setPhase: (phase: GamePhase): void => {
      this.current.phase = phase;
    },
    /** DEV/E2E helper: force the primary objective and emit level:complete. */
    completeLevel: (): void => {
      this.completeLevelForDebug();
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
        goldenFoodsEaten: 0,
        maxCombo: 0,
        elapsedSec: 0,
        deaths: 0,
        damageTaken: 0,
        baseScore: 0,
        comboScore: 0,
        damagePenalty: 0,
      },
      objective: createObjectiveState(this.objectiveConfig?.objectives ?? []),
      respawn: null,
      effects: { phaseUntilSec: 0, shieldUntilSec: 0 },
      hazards: cloneHazardState(this.hazardTemplate),
      modifiers: this.modifiers,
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
    return [
      ...this.current.snake.cells,
      ...this.current.foods.map((food) => food.cell),
      ...hazardBlockedCells(this.current.hazards),
    ];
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

      if (food.kind === 'golden') {
        this.current.stats.goldenFoodsEaten += 1;
      }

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

    const baseAwarded = foodScore(food.kind, 1);

    this.current.score += awarded;
    this.current.stats.baseScore += baseAwarded;
    this.current.stats.comboScore += awarded - baseAwarded;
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
    if (this.mode === 'endless') {
      const steps = Math.floor(this.current.stats.foodsEaten / ENDLESS_FOODS_PER_STEP);
      this.current.speedTps = clamp(
        this.baseSpeedTps + steps * ENDLESS_SPEED_STEP,
        MIN_SPEED_TPS,
        ENDLESS_SPEED_CAP,
      );
      return;
    }

    if (this.speedRampPerFood <= 0) {
      return;
    }

    this.current.speedTps = clamp(
      this.baseSpeedTps + this.speedRampPerFood * this.current.stats.foodsEaten,
      MIN_SPEED_TPS,
      this.speedCap,
    );
  }

  /**
   * Test-only completion path used by the DEV bridge. It latches the objective
   * and emits the same typed event gameplay does, so E2E tests exercise the
   * real result screen without reaching into React state.
   */
  private completeLevelForDebug(): void {
    const config = this.objectiveConfig;
    const primary = config?.objectives[0];
    const rating = calculateStars({
      completed: true,
      timeSec: this.current.timeSec,
      parTimeSec: config?.parTimeSec,
      damageTaken: this.current.stats.damageTaken,
      objectiveType: primary?.type,
      foodsEaten: this.current.stats.foodsEaten,
      secondaryTarget: config?.secondaryTarget,
    });

    this.current.objective = {
      progress: this.current.objective.progress.map((progress) => ({
        ...progress,
        current: Math.max(progress.current, progress.target),
        completed: true,
      })),
      elapsedSec: this.current.timeSec,
      completed: true,
      failed: false,
      failureReason: null,
    };
    this.current.phase = 'complete';
    this.current.snake.alive = false;
    this.current.respawn = null;
    this.current.events.push({
      type: 'level:complete',
      score: this.current.score,
      timeSec: this.current.timeSec,
      stars: rating.stars,
    });
  }

  /**
   * Runs objective evaluation after movement/scoring. Completing or failing
   * stops the run immediately; the objective system latches so this cannot
   * emit the same event twice.
   */
  private evaluateObjectives(deltaSec: number): void {
    const config = this.objectiveConfig;

    if (!config || this.current.phase !== 'playing') {
      return;
    }

    const state = this.current;
    const update = updateObjectives(
      state.objective,
      {
        ...config,
        metrics: {
          foodsEaten: state.stats.foodsEaten,
          goldenFoodsEaten: state.stats.goldenFoodsEaten,
          snakeLength: state.snake.cells.length,
          score: state.score,
          elapsedSec: state.timeSec,
          hearts: state.hearts,
          damageTaken: state.stats.damageTaken,
        },
      },
      deltaSec,
    );

    this.current.objective = update.state;

    if (update.events.length > 0) {
      this.current.events.push(...update.events);
    }

    if (update.state.completed) {
      this.current.phase = 'complete';
      this.current.snake.alive = false;
      this.current.respawn = null;
    } else if (update.state.failed) {
      this.current.phase = 'failed';
      this.current.snake.alive = false;
      this.current.respawn = null;
    }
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
    const occupied = [
      ...this.current.foods.map((food) => food.cell),
      ...hazardBlockedCells(this.current.hazards),
    ];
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
    const hazardCells = hazardBlockedCells(this.current.hazards);
    let dropped = 0;

    for (let index = 0; index < cells.length && dropped < FRAGMENT_DROP_MAX; index += stride) {
      const cell = cells[index];

      if (!cell) {
        continue;
      }

      if (
        this.current.foods.some((food) => sameCell(food.cell, cell)) ||
        this.current.snake.cells.some((entry) => sameCell(entry, cell)) ||
        hazardCells.some((entry) => sameCell(entry, cell))
      ) {
        continue;
      }

      this.current.foods.push(
        createFood(this.nextFoodId(), 'fragment', cell, this.current.timeSec),
      );
      dropped += 1;
    }
  }

  private applyDamage(cause: DamageCause, phasePassable = false): DamageOutcome {
    if (this.current.timeSec < this.current.snake.invulnUntilSec) {
      return 'ignored';
    }

    // docs/05 §6: phase ignores passable hazards before the shield is checked,
    // so a phase+shield player keeps the shield for a wall hit.
    if (phasePassable && this.current.timeSec < this.current.effects.phaseUntilSec) {
      return 'ignored';
    }

    if (this.current.timeSec < this.current.effects.shieldUntilSec) {
      this.current.effects.shieldUntilSec = 0;
      this.current.snake.invulnUntilSec = Math.max(
        this.current.snake.invulnUntilSec,
        this.current.timeSec + INVULN_AFTER_SHIELD_SEC,
      );
      this.current.events.push({
        type: 'snake:shielded',
        cause,
        heartsLeft: this.current.hearts,
      });
      return 'shielded';
    }

    this.current.snake.alive = false;
    this.current.combo = resetCombo(this.current.combo);
    const penalisedScore = applyDamagePenalty(this.current.score);
    this.current.stats.damagePenalty += this.current.score - penalisedScore;
    this.current.score = penalisedScore;
    this.current.hearts = Math.max(0, this.current.hearts - 1);
    this.current.stats.deaths += 1;
    this.current.stats.damageTaken += 1;

    this.current.events.push({
      type: 'snake:damaged',
      cause,
      heartsLeft: this.current.hearts,
    });

    if (this.current.hearts === 0) {
      this.current.events.push({ type: 'snake:died', cause });

      // Campaign failures go through the objective system so its state keeps a
      // typed failure reason; endless has no objective and fails directly.
      if (this.objectiveConfig) {
        this.evaluateObjectives(0);
      } else {
        this.fail('hearts');
      }

      return 'damaged';
    }

    this.current.respawn = { remainingSec: RESPAWN_DELAY_SEC };
    return 'damaged';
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
      stars: 0,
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
