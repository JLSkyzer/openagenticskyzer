import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { ThemeProvider } from './theme/ThemeProvider';
import App from './App';
import { ToastProvider } from './state/ToastProvider';
import { ActionRegistryProvider } from './state/ActionRegistry';
import { BackendStoppedBanner } from './components/BackendStoppedBanner';
import { loadLanguage } from './i18n/useT';

void loadLanguage();
const container = document.getElementById('root');
if (!container) throw new Error('Élément racine #root introuvable');

createRoot(container).render(
  <StrictMode>
    <ThemeProvider>
      <ToastProvider>
        <ActionRegistryProvider>
          <App />
          <BackendStoppedBanner />
        </ActionRegistryProvider>
      </ToastProvider>
    </ThemeProvider>
  </StrictMode>,
);
