import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { EndlessRunStats, EndlessRunSummary } from '@/app/game/types';
import { NeonBackdrop } from './NeonBackdrop';
import './app-shell.css';

export const SCREEN_IDS = ['menu', 'campaign', 'game', 'result', 'settings', 'stats'] as const;

export type ScreenId = (typeof SCREEN_IDS)[number];

interface ScreenNavigation {
  readonly screen: ScreenId;
  readonly lastResult: EndlessRunSummary | null;
  readonly bestScore: number;
  navigate(screen: ScreenId): void;
  finishRun(stats: EndlessRunStats): void;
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
  const [bestScore, setBestScore] = useState(0);
  const bestScoreRef = useRef(0);

  const navigate = useCallback((next: ScreenId) => setScreen(next), []);

  const finishRun = useCallback((stats: EndlessRunStats) => {
    const score = Math.max(0, Math.floor(stats.score));
    const previousBest = bestScoreRef.current;
    const best = Math.max(previousBest, score);

    bestScoreRef.current = best;
    setBestScore(best);
    setLastResult({ ...stats, score, best, isNewBest: score > previousBest });
    setScreen('result');
  }, []);

  const navigation = useMemo(
    () => ({ screen, navigate, finishRun, lastResult, bestScore }),
    [screen, navigate, finishRun, lastResult, bestScore],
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
