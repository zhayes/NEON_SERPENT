import './screens/screens.css';
import { CampaignScreen } from './screens/CampaignScreen';
import { GameScreen } from './screens/GameScreen';
import { MenuScreen } from './screens/MenuScreen';
import { PlaceholderScreen } from './screens/PlaceholderScreen';
import { ResultScreen } from './screens/ResultScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { AppShell, useScreenNavigation } from './shell/AppShell';

function ScreenRouter() {
  const { screen } = useScreenNavigation();

  switch (screen) {
    case 'menu':
      return <MenuScreen />;
    case 'campaign':
      return <CampaignScreen />;
    case 'game':
      return <GameScreen />;
    case 'result':
      return <ResultScreen />;
    case 'settings':
      return <SettingsScreen />;
    case 'stats':
      return <PlaceholderScreen screen="stats" />;
  }
}

export function App() {
  return (
    <AppShell>
      <ScreenRouter />
    </AppShell>
  );
}
