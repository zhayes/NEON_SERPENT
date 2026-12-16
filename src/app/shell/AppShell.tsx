import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { EndlessRunSummary, FinishedRunStats } from '@/app/game/types';
import { campaignProgressFromSave, getMetaStore } from '@/state/meta-store';
import {
  isLevelUnlocked,
  levelProgress,
  type CampaignProgress,
} from '../campaign/campaign-catalog';
import { buildCampaignRunResult, type CampaignRunResult } from '../campaign/result-summary';
import { useMetaStore } from '../state/use-meta-store';
import { useAudioLifecycle } from '../audio/use-audio';
import { getLevel, requireLevel } from '@/game/levels/registry';
import { NeonBackdrop } from './NeonBackdrop';
import './app-shell.css';

export const SCREEN_IDS = ['menu', 'campaign', 'game', 'result', 'settings', 'stats'] as const;

export type ScreenId = (typeof SCREEN_IDS)[number];

interface ScreenNavigation {
  readonly screen: ScreenId;
  readonly lastResult: EndlessRunSummary | null;
  readonly lastCampaignResult: CampaignRunResult | null;
  readonly bestScore: number;
  /** Persisted save projected for the map and result screen. */
  readonly campaignProgress: CampaignProgress;
  /** Set only when the campaign explicitly launches a level; endless runs use null. */
  readonly selectedLevelId: string | null;
  readonly reducedMotion: boolean;
  readonly systemReducedMotion: boolean;
  readonly reducedMotionOverride: boolean;
  navigate(screen: ScreenId): void;
  startLevel(levelId: string): void;
  finishRun(stats: FinishedRunStats): void;
  setReducedMotionOverride(reduced: boolean): void;
}

function readSystemReducedMotion(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }

  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

const ScreenNavigationContext = createContext<ScreenNavigation | null>(null);

export function useScreenNavigation(): ScreenNavigation {
  const navigation = useContext(ScreenNavigationContext);

  if (!navigation) {
    throw new Error('useScreenNavigation must be used inside AppShell');
  }

  return navigation;
}

interface AppShellProps {
  readonly initialScreen?: ScreenId;
  readonly children: ReactNode;
}

/**
 * Owns the top-level screen state machine and the in-memory endless record.
 * Screens never mutate each other; they request a transition through the
 * navigation context.
 */
export function AppShell({ initialScreen = 'menu', children }: AppShellProps) {
  const [screen, setScreen] = useState<ScreenId>(initialScreen);
  const [lastResult, setLastResult] = useState<EndlessRunSummary | null>(null);
  const [lastCampaignResult, setLastCampaignResult] = useState<CampaignRunResult | null>(null);
  const [selectedLevelId, setSelectedLevelId] = useState<string | null>(null);
  const [systemReducedMotion, setSystemReducedMotion] = useState(readSystemReducedMotion);
  const meta = useMetaStore();
  useAudioLifecycle(meta.save.settings);
  const campaignProgress: CampaignProgress = useMemo(
    () => campaignProgressFromSave(meta.save),
    [meta.save],
  );
  const bestScore = meta.save.stats.endlessBest;
  const reducedMotionOverride = meta.save.settings.reducedMotion;

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = (): void => setSystemReducedMotion(query.matches);

    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, []);

  // docs/07 §4.3: gameplay needs a stable viewport. The viewport meta covers
  // Chrome/Android, gesture events cover iOS Safari, and multi-touch move is
  // stopped at the document so a pinch can never scroll or zoom the page.
  useEffect(() => {
    const preventGesture = (event: Event): void => event.preventDefault();
    const preventMultiTouch = (event: TouchEvent): void => {
      if (event.touches.length > 1) {
        event.preventDefault();
      }
    };

    document.addEventListener('gesturestart', preventGesture, { passive: false });
    document.addEventListener('gesturechange', preventGesture, { passive: false });
    document.addEventListener('touchmove', preventMultiTouch, { passive: false });

    return () => {
      document.removeEventListener('gesturestart', preventGesture);
      document.removeEventListener('gesturechange', preventGesture);
      document.removeEventListener('touchmove', preventMultiTouch);
    };
  }, []);

  const navigate = useCallback((next: ScreenId) => {
    // A plain navigation never carries a level; only startLevel does.
    setSelectedLevelId(null);

    if (next !== 'result') {
      setLastResult(null);
      setLastCampaignResult(null);
    }

    setScreen(next);
  }, []);

  const startLevel = useCallback((levelId: string) => {
    const level = getLevel(levelId);

    // Unregistered placeholders and still-locked nodes must never mount a game
    // screen, even if a caller bypasses the button's disabled state.
    if (!level) {
      return;
    }

    const progress = campaignProgressFromSave(getMetaStore().getState().save);

    if (!isLevelUnlocked(level, progress)) {
      return;
    }

    setLastResult(null);
    setLastCampaignResult(null);
    setSelectedLevelId(levelId);
    setScreen('game');
  }, []);

  const setReducedMotionOverride = useCallback((reduced: boolean) => {
    getMetaStore().updateSettings({ reducedMotion: reduced });
  }, []);

  const finishRun = useCallback(
    (stats: FinishedRunStats) => {
      const store = getMetaStore();
      const saved = store.getState().save;

      if (selectedLevelId) {
        const level = requireLevel(selectedLevelId);
        const previous = levelProgress(campaignProgressFromSave(saved), level.id);
        const result = buildCampaignRunResult(level, stats, previous.bestScore);
        const completed = result.outcome === 'complete';

        if (completed) {
          store.recordLevelResult({
            levelId: level.id,
            stars: result.stars,
            bestScore: result.breakdown.total,
            bestTimeSec: result.elapsedSec,
            flawless: stats.damageTaken === 0,
          });
        }

        store.recordRun({
          mode: 'campaign',
          score: stats.score,
          foodsEaten: stats.foodsEaten,
          goldenFoods: stats.goldenFoods,
          maxCombo: stats.maxCombo,
          elapsedSec: stats.elapsedSec,
          deaths: stats.deaths,
          longestSnake: stats.longestSnake,
        });

        setLastResult(null);
        setLastCampaignResult(result);
        setScreen('result');
        return;
      }

      const score = Math.max(0, Math.floor(stats.score));
      const previousBest = saved.stats.endlessBest;
      const best = Math.max(previousBest, score);

      store.recordRun({
        mode: 'endless',
        score,
        foodsEaten: stats.foodsEaten,
        goldenFoods: stats.goldenFoods,
        maxCombo: stats.maxCombo,
        elapsedSec: stats.elapsedSec,
        deaths: stats.deaths,
        longestSnake: stats.longestSnake,
      });

      setLastResult({ ...stats, score, best, isNewBest: score > previousBest });
      setLastCampaignResult(null);
      setScreen('result');
    },
    [selectedLevelId],
  );

  const reducedMotion = systemReducedMotion || reducedMotionOverride;
  const navigation = useMemo(
    () => ({
      screen,
      navigate,
      startLevel,
      finishRun,
      lastResult,
      lastCampaignResult,
      bestScore,
      campaignProgress,
      selectedLevelId,
      reducedMotion,
      systemReducedMotion,
      reducedMotionOverride,
      setReducedMotionOverride,
    }),
    [
      screen,
      navigate,
      startLevel,
      finishRun,
      lastResult,
      lastCampaignResult,
      bestScore,
      campaignProgress,
      selectedLevelId,
      reducedMotion,
      systemReducedMotion,
      reducedMotionOverride,
      setReducedMotionOverride,
    ],
  );

  return (
    <ScreenNavigationContext.Provider value={navigation}>
      <div className="app-shell" data-testid="app-shell" data-screen={screen}>
        <NeonBackdrop />
        <header className="app-shell__bar">
          <span className="app-shell__brand">NEON SERPENT</span>
          <span className="app-shell__build">
            {screen === 'menu' ? 'M1 / ENDLESS' : `SCREEN / ${screen.toUpperCase()}`}
          </span>
        </header>
        <main className="app-shell__content" data-testid="app-screen" data-screen={screen}>
          {children}
        </main>
      </div>
    </ScreenNavigationContext.Provider>
  );
}
