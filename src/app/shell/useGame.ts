import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { GameEngine } from '@/game/core/engine';
import { RollingStats } from '@/game/core/debug-stats';
import type { Direction, FailReason } from '@/game/core/types';
import { GameRenderer } from '@/game/render/renderer';
import { TouchSwipe } from '@/game/input/touch';
import { effectiveComboMultiplier } from '@/game/systems/powerup-system';
import { readRenderPalette } from '@/app/game/canvas-theme';
import { installDebugBridge, isDebugOverlayEnabled } from '@/app/game/debug';
import { getAudioEngine } from '@/app/audio/audio-engine';
import {
  LEVEL_INTRO_DONE,
  advanceLevelIntro,
  beginLevelIntro,
  createLevelIntroState,
  type LevelIntroStage,
  type LevelIntroState,
} from '@/app/campaign/level-intro';
import type { LevelDef } from '@/game/levels/schema';
import type { DebugStatsSnapshot, FinishedRunStats, GameHudState } from '@/app/game/types';

const HUD_REFRESH_MS = 100;
const MAX_FRAME_MS = 100;
const MAX_DPR = 2;
const DEBUG_WINDOW_SIZE = 120;
const KEY_DIRECTIONS: Readonly<Record<string, Direction | undefined>> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  w: 'up',
  a: 'left',
  s: 'down',
  d: 'right',
};

function createRunSeed(level: LevelDef | null): string {
  if (level) {
    return level.seed ?? `campaign-${level.id}`;
  }

  return `endless-${Date.now().toString(36)}`;
}

function readHud(engine: GameEngine): GameHudState {
  const state = engine.state;

  return {
    phase: state.phase,
    tick: state.tick,
    score: state.score,
    foodsEaten: state.stats.foodsEaten,
    maxCombo: state.stats.maxCombo,
    elapsedSec: state.stats.elapsedSec,
    speedTps: state.speedTps,
    combo: state.combo.combo,
    multiplier: effectiveComboMultiplier(state.combo.multiplier, state.effects, state.timeSec),
    comboRemainingSec: state.combo.remainingSec,
    hearts: state.hearts,
    powerUps: engine.activePowerUps,
  };
}

function readDebugStats(
  engine: GameEngine,
  seed: string,
  frameStats: RollingStats,
  tickStats: RollingStats,
): DebugStatsSnapshot {
  const state = engine.state;

  return {
    fps: frameStats.mean(),
    tickMeanMs: tickStats.mean(),
    tickPeakMs: tickStats.peak(),
    snakeLength: state.snake.cells.length,
    foodCount: state.foods.length,
    seed,
    phase: state.phase,
  };
}

const INITIAL_HUD: GameHudState = {
  phase: 'intro',
  tick: 0,
  score: 0,
  foodsEaten: 0,
  maxCombo: 0,
  elapsedSec: 0,
  speedTps: 0,
  combo: 0,
  multiplier: 1,
  comboRemainingSec: 0,
  hearts: 1,
  powerUps: [],
};

export interface LevelIntroView {
  readonly stage: LevelIntroStage;
  readonly value: number;
}

function introView(state: LevelIntroState): LevelIntroView {
  return { stage: state.stage, value: state.value };
}

function initialState(level: LevelDef | null): LevelIntroState {
  return level ? createLevelIntroState() : LEVEL_INTRO_DONE;
}

interface UseGameOptions {
  readonly onFinish: (stats: FinishedRunStats) => void;
  /** Campaign level; null runs endless and starts immediately. */
  readonly level?: LevelDef | null;
  readonly onCancelIntro?: () => void;
  /** In-game reduced-motion setting; system preference is tracked separately. */
  readonly reducedMotion?: boolean;
}

export interface GameControls {
  readonly canvasRef: RefObject<HTMLCanvasElement | null>;
  readonly hud: GameHudState;
  readonly paused: boolean;
  readonly intro: LevelIntroView;
  readonly debugStats: DebugStatsSnapshot | null;
  beginIntro(): void;
  cancelIntro(): void;
  togglePause(): void;
  restart(): void;
  /** Shared by the virtual D-pad and the keyboard path; never mutates directly. */
  pushDirection(direction: Direction): void;
}

/**
 * Owns one run: fixed-step ticking, keyboard/blur handling, rendering and the
 * low-frequency HUD snapshot. Campaign runs are created in `intro` and are only
 * started after the rAF-driven countdown reports `done`; React never advances
 * the engine directly.
 */
export function useGame({
  onFinish,
  level = null,
  onCancelIntro,
  reducedMotion = false,
}: UseGameOptions): GameControls {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const rendererRef = useRef<GameRenderer | null>(null);
  const reducedMotionRef = useRef(reducedMotion);
  const introRef = useRef<LevelIntroState>(initialState(level));
  const [hud, setHud] = useState<GameHudState>(INITIAL_HUD);
  const [paused, setPaused] = useState(false);
  const [intro, setIntro] = useState<LevelIntroView>(() => introView(introRef.current));
  const [debugEnabled] = useState(isDebugOverlayEnabled);
  const [debugStats, setDebugStats] = useState<DebugStatsSnapshot | null>(null);
  const [sessionId, setSessionId] = useState(0);
  const onFinishRef = useRef(onFinish);
  const onCancelIntroRef = useRef(onCancelIntro);

  useEffect(() => {
    onFinishRef.current = onFinish;
  }, [onFinish]);

  useEffect(() => {
    onCancelIntroRef.current = onCancelIntro;
  }, [onCancelIntro]);

  useEffect(() => {
    reducedMotionRef.current = reducedMotion;
    rendererRef.current?.setReducedMotion(reducedMotion);
  }, [reducedMotion]);

  const pushHud = useCallback((engine: GameEngine) => {
    setHud(readHud(engine));
  }, []);

  const pushDirection = useCallback((direction: Direction) => {
    // `pushInput` already ignores intro/paused/terminal phases, so the D-pad,
    // swipe and keyboard all pass through the same two-slot buffer.
    engineRef.current?.pushInput(direction);
  }, []);

  const beginIntro = useCallback(() => {
    const current = introRef.current;
    const next = beginLevelIntro(current);

    if (next === current) {
      return;
    }

    introRef.current = next;
    setIntro(introView(next));
  }, []);

  const cancelIntro = useCallback(() => {
    if (introRef.current.stage !== 'done') {
      onCancelIntroRef.current?.();
    }
  }, []);

  const togglePause = useCallback(() => {
    const engine = engineRef.current;

    if (!engine) {
      return;
    }

    if (engine.togglePause()) {
      setPaused(engine.state.phase === 'paused');
      pushHud(engine);
    }
  }, [pushHud]);

  const restart = useCallback(() => {
    setPaused(false);
    setSessionId((value) => value + 1);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;

    if (!canvas) {
      return;
    }

    const context = canvas.getContext('2d');

    if (!context) {
      return;
    }

    const runSeed = createRunSeed(level);
    const audio = getAudioEngine();
    const engine = new GameEngine(
      level ? { mode: 'campaign', seed: runSeed, level } : { mode: 'endless', seed: runSeed },
    );
    const frameStats = debugEnabled ? new RollingStats(DEBUG_WINDOW_SIZE) : null;
    const tickStats = debugEnabled ? new RollingStats(DEBUG_WINDOW_SIZE) : null;
    const renderer = new GameRenderer(context, readRenderPalette());
    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const initialIntro = initialState(level);
    let disposed = false;
    let frameId = 0;
    let lastFrameAt = performance.now();
    let lastHudAt = 0;
    let accumulatorMs = 0;
    let resultSent = false;

    introRef.current = initialIntro;
    setIntro(introView(initialIntro));
    engineRef.current = engine;
    rendererRef.current = renderer;

    if (!level) {
      engine.start();
    }

    setPaused(false);
    pushHud(engine);

    if (frameStats && tickStats) {
      setDebugStats(readDebugStats(engine, runSeed, frameStats, tickStats));
    }

    const syncMotion = (): void => {
      renderer.setReducedMotion(reducedMotionRef.current || motionQuery.matches);
    };

    const resize = (): void => {
      const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;

      if (width === 0 || height === 0) {
        return;
      }

      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      renderer.resize(width, height, dpr);
    };

    const finishRun = (
      outcome: Extract<FinishedRunStats['phase'], 'complete' | 'failed'>,
      stars: number,
      failReason: FailReason | null,
    ): void => {
      if (resultSent) {
        return;
      }

      resultSent = true;
      const snapshot = engine.snapshot();
      onFinishRef.current({
        score: snapshot.score,
        foodsEaten: snapshot.stats.foodsEaten,
        maxCombo: snapshot.stats.maxCombo,
        elapsedSec: snapshot.stats.elapsedSec,
        speedTps: snapshot.speedTps,
        phase: outcome,
        stars,
        failReason,
        hearts: snapshot.hearts,
        damageTaken: snapshot.stats.damageTaken,
        baseScore: snapshot.stats.baseScore,
        comboScore: snapshot.stats.comboScore,
        damagePenalty: snapshot.stats.damagePenalty,
        goldenFoods: snapshot.stats.goldenFoodsEaten,
        deaths: snapshot.stats.deaths,
        longestSnake: snapshot.snake.cells.length,
      });
    };

    const uninstallDebugBridge = installDebugBridge({
      debug: {
        snapshot: () => engine.snapshot(),
        completeLevel: () => engine.debug.completeLevel(),
        damage: (cause) => engine.debug.damage(cause),
        grantPowerUp: (id) => engine.debug.grantPowerUp(id),
        spawnPowerUp: (id) => engine.debug.spawnPowerUp(id),
      },
    });

    const frame = (now: number): void => {
      const deltaMs = Math.min(Math.max(0, now - lastFrameAt), MAX_FRAME_MS);
      lastFrameAt = now;

      if (frameStats && deltaMs > 0) {
        frameStats.push(1000 / deltaMs);
      }

      const currentIntro = introRef.current;

      if (currentIntro.stage === 'countdown') {
        const nextIntro = advanceLevelIntro(currentIntro, deltaMs);

        if (nextIntro !== currentIntro) {
          introRef.current = nextIntro;
          setIntro(introView(nextIntro));

          // The engine is created in `intro`; only this transition starts it.
          if (nextIntro.stage === 'done') {
            engine.start();
            pushHud(engine);
          }
        }
      }

      if (engine.state.phase === 'playing') {
        accumulatorMs += deltaMs;
        let terminal: {
          readonly outcome: 'complete' | 'failed';
          readonly stars: number;
          readonly failReason: FailReason | null;
        } | null = null;

        while (accumulatorMs >= engine.tickMs && engine.state.phase === 'playing') {
          const stepMs = engine.tickMs;

          if (tickStats) {
            const tickStartedAt = performance.now();
            engine.tick();
            tickStats.push(performance.now() - tickStartedAt);
          } else {
            engine.tick();
          }

          accumulatorMs -= stepMs;

          for (const event of engine.drainEvents()) {
            renderer.handleEvent(event);
            audio.handleEvent(event);

            if (event.type === 'level:complete') {
              terminal = { outcome: 'complete', stars: event.stars, failReason: null };
            } else if (event.type === 'level:failed') {
              terminal = { outcome: 'failed', stars: 0, failReason: event.reason };
            }
          }
        }

        if (terminal) {
          finishRun(terminal.outcome, terminal.stars, terminal.failReason);
        }
      } else {
        accumulatorMs = 0;
      }

      // Debug hooks/E2E can move the engine to a terminal phase between frames.
      // Drain that event and settle the run instead of waiting for a tick.
      if (!resultSent && (engine.state.phase === 'complete' || engine.state.phase === 'failed')) {
        let stars = 0;
        let failReason =
          engine.state.phase === 'failed' ? engine.state.objective.failureReason : null;

        for (const event of engine.drainEvents()) {
          renderer.handleEvent(event);
          audio.handleEvent(event);

          if (event.type === 'level:complete') {
            stars = event.stars;
          } else if (event.type === 'level:failed') {
            failReason = event.reason;
          }
        }

        finishRun(engine.state.phase, stars, failReason);
      }

      const playing = engine.state.phase === 'playing';
      const alpha = playing ? Math.min(accumulatorMs / engine.tickMs, 1) : 1;
      const snapshot = engine.snapshot();

      renderer.render(snapshot, alpha, playing ? deltaMs / 1000 : 0);

      if (now - lastHudAt >= HUD_REFRESH_MS) {
        lastHudAt = now;
        setHud(readHud(engine));

        if (frameStats && tickStats) {
          setDebugStats(readDebugStats(engine, runSeed, frameStats, tickStats));
        }
      }

      if (!disposed) {
        frameId = window.requestAnimationFrame(frame);
      }
    };

    const autoPause = (): void => {
      if (engine.pause()) {
        setPaused(true);
        pushHud(engine);
      }
    };

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.altKey || event.ctrlKey || event.metaKey) {
        return;
      }

      const key = event.key;
      const normalized = key.toLowerCase();

      // Card/countdown ignore gameplay and pause keys; Escape is the only exit.
      if (introRef.current.stage !== 'done') {
        if (key === 'Escape') {
          event.preventDefault();

          if (!event.repeat) {
            cancelIntro();
          }
        }

        return;
      }

      if (normalized === 'p' || key === 'Escape') {
        event.preventDefault();

        if (!event.repeat) {
          togglePause();
        }

        return;
      }

      if (normalized === 'r') {
        event.preventDefault();

        if (!event.repeat) {
          restart();
        }

        return;
      }

      const direction = KEY_DIRECTIONS[key] ?? KEY_DIRECTIONS[normalized];

      if (direction) {
        event.preventDefault();
        pushDirection(direction);
      }
    };

    // The canvas owns the swipe gesture. Pointer moves/ups live on `window`
    // so a flick that starts on the board still completes outside it without
    // pointer capture (which synthetic Playwright events cannot acquire).
    const swipe = new TouchSwipe();
    let activePointerId: number | null = null;

    const onPointerDown = (event: PointerEvent): void => {
      if (!event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) {
        return;
      }

      // A second finger is ignored here; the app shell also blocks pinch-zoom.
      if (activePointerId !== null) {
        return;
      }

      activePointerId = event.pointerId;
      swipe.begin(event.clientX, event.clientY);
      event.preventDefault();
    };

    const onPointerMove = (event: PointerEvent): void => {
      if (event.pointerId !== activePointerId) {
        return;
      }

      const direction = swipe.move(event.clientX, event.clientY);

      if (direction) {
        pushDirection(direction);
      }

      if (event.cancelable) {
        event.preventDefault();
      }
    };

    const onPointerUp = (event: PointerEvent): void => {
      if (event.pointerId !== activePointerId) {
        return;
      }

      activePointerId = null;
      swipe.end();
    };

    const onVisibilityChange = (): void => {
      if (document.visibilityState === 'hidden') {
        autoPause();
      }
    };

    const onBlur = (): void => {
      autoPause();
    };

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(canvas);

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibilityChange);
    motionQuery.addEventListener('change', syncMotion);
    canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);

    syncMotion();
    resize();
    frameId = window.requestAnimationFrame(frame);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(frameId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      motionQuery.removeEventListener('change', syncMotion);
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      resizeObserver.disconnect();
      uninstallDebugBridge();
      engineRef.current = null;
      rendererRef.current = null;
    };
  }, [
    sessionId,
    debugEnabled,
    level,
    pushHud,
    pushDirection,
    restart,
    togglePause,
    beginIntro,
    cancelIntro,
  ]);

  return {
    canvasRef,
    hud,
    paused,
    intro,
    debugStats,
    beginIntro,
    cancelIntro,
    togglePause,
    restart,
    pushDirection,
  };
}
