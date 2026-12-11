import type { ReactNode } from 'react';
import './app-shell.css';

interface AppShellProps {
  children: ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  return (
    <div className="app-shell" data-testid="app-shell">
      <header className="app-shell__bar">
        <span className="app-shell__brand">NEON SERPENT</span>
        <span className="app-shell__build">M0 / SCAFFOLD</span>
      </header>
      <main className="app-shell__content">{children}</main>
    </div>
  );
}
