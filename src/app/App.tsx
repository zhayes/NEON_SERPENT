import './screens/screens.css';
import { MenuScreen } from './screens/MenuScreen';
import { PlaceholderScreen } from './screens/PlaceholderScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { AppShell, useScreenNavigation } from './shell/AppShell';

function ScreenRouter() {
  const { screen } = useScreenNavigation();

  switch (screen) {
    case 'menu':
      return <MenuScreen />;
    case 'campaign':
      return <PlaceholderScreen screen="campaign" />;
    case 'game':
      return <PlaceholderScreen screen="game" />;
    case 'result':
      return <PlaceholderScreen screen="result" />;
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
