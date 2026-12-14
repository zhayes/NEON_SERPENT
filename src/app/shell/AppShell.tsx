import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { EndlessRunSummary, FinishedRunStats } from '@/app/game/types';
import {
  EMPTY_CAMPAIGN_PROGRESS,
  levelProgress,
  type CampaignProgress,
} from '../campaign/campaign-catalog';
import { buildCampaignRunResult, type CampaignRunResult } from '../campaign/result-summary';
import { requireLevel } from '@/game/levels/registry';
import type { StarCount } from '@/game/systems/star-rating';
import { NeonBackdrop } from './NeonBackdrop';
import './app-shell.css';

export const SCREEN_IDS = ['menu', 'campaign', 'game', 'result', 'settings', 'stats'] as const;

export type ScreenId = (typeof SCREEN_IDS)[number];

interface ScreenNavigation {
  readonly screen: ScreenId;
  readonly lastResult: EndlessRunSummary | null;
  readonly lastCampaignResult: CampaignRunResult | null;
  readonly bestScore: number;
  /** Shared campaign source for the map, result screen and future save v1. */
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
  const [bestScore, setBestScore] = useState(0);
  const [campaignProgress, setCampaignProgress] =
    useState<CampaignProgress>(EMPTY_CAMPAIGN_PROGRESS);
  const [selectedLevelId, setSelectedLevelId] = useState<string | null>(null);
  const [systemReducedMotion, setSystemReducedMotion] = useState(readSystemReducedMotion);
  const [reducedMotionOverride, setReducedMotionOverrideState] = useState(false);
  const bestScoreRef = useRef(0);

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = (): void => setSystemReducedMotion(query.matches);

    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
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
    setLastResult(null);
    setLastCampaignResult(null);
    setSelectedLevelId(levelId);
    setScreen('game');
  }, []);

  const setReducedMotionOverride = useCallback((reduced: boolean) => {
    setReducedMotionOverrideState(reduced);
  }, []);

  const finishRun = useCallback(
    (stats: FinishedRunStats) => {
      if (selectedLevelId) {
        const level = requireLevel(selectedLevelId);
        const previous = levelProgress(campaignProgress, level.id);
        const result = buildCampaignRunResult(level, stats, previous.bestScore);

        if (result.outcome === 'complete') {
          setCampaignProgress({
            ...campaignProgress,
            [level.id]: {
              stars: Math.max(previous.stars, result.stars) as StarCount,
              bestScore: Math.max(previous.bestScore, result.breakdown.total),
            },
          });
        }

        setLastResult(null);
        setLastCampaignResult(result);
        setScreen('result');
        return;
      }

      const score = Math.max(0, Math.floor(stats.score));
      const previousBest = bestScoreRef.current;
      const best = Math.max(previousBest, score);

      bestScoreRef.current = best;
      setBestScore(best);
      setLastResult({ ...stats, score, best, isNewBest: score > previousBest });
      setLastCampaignResult(null);
      setScreen('result');
    },
    [campaignProgress, selectedLevelId],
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
