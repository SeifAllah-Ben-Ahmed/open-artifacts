import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { adoptSystemTextSize, Toaster, TooltipProvider } from '@openartifactsai/ui';
import { App } from './App.tsx';
import { guardComposingKeys } from './lib/composing-keys.ts';
import { holdShellCover } from './services/boot.ts';
import { prepareBoardLoad } from './services/load-recovery.ts';
import { boardIsEmbedded } from './services/session.ts';
import { dropLegacyKeys } from './services/storage-scope.ts';
import './styles.css';

adoptSystemTextSize(document);
holdShellCover();
if (boardIsEmbedded()) document.documentElement.dataset.wbInline = '';
guardComposingKeys(window, (target) => target instanceof Element && target.closest('.wb-edit') !== null);
dropLegacyKeys();
void prepareBoardLoad().then(() => createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <TooltipProvider>
      <App />
      <Toaster />
    </TooltipProvider>
  </StrictMode>,
));
