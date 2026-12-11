import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { NeonBackdrop } from './NeonBackdrop';
import './app-shell.css';

export const SCREEN_IDS = ['menu', 'campaign', 'game', 'result', 'settings', 'stats'] as const;

export type ScreenId = (typeof SCREEN_IDS)[number];

interface ScreenNavigation {
  readonly screen: ScreenId;
  navigate(screen: ScreenId): void;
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
 * Owns the top-level screen state machine. Screens never mutate each other;
 * they request a transition through the navigation context.
 */
export function AppShell({ initialScreen = 'menu', children }: AppShellProps) {
  const [screen, setScreen] = useState<ScreenId>(initialScreen);
  const navigate = useCallback((next: ScreenId) => setScreen(next), []);
  const navigation = useMemo(() => ({ screen, navigate }), [screen, navigate]);

  return (
    <ScreenNavigationContext.Provider value={navigation}>
      <div className="app-shell" data-testid="app-shell" data-screen={screen}>
        <NeonBackdrop />
        <header className="app-shell__bar">
          <span className="app-shell__brand">NEON SERPENT</span>
          <span className="app-shell__build">
            {screen === 'menu' ? 'M0 / DESIGN SYSTEM' : `SCREEN / ${screen.toUpperCase()}`}
          </span>
        </header>
        <main className="app-shell__content" data-testid="app-screen" data-screen={screen}>
          {children}
        </main>
      </div>
    </ScreenNavigationContext.Provider>
  );
}
