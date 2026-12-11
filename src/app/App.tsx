import { AppShell } from './shell/AppShell';

export function App() {
  return (
    <AppShell>
      <section className="scaffold-card" aria-labelledby="scaffold-title">
        <p className="scaffold-card__eyebrow">LINK STABLE</p>
        <h1 className="scaffold-card__title" id="scaffold-title" data-testid="app-title">
          霓虹蛇行 / NEON SERPENT
        </h1>
        <p className="scaffold-card__body">
          工程骨架已就绪。设计系统、主菜单与游戏引擎将在后续里程碑接入。
        </p>
      </section>
    </AppShell>
  );
}
