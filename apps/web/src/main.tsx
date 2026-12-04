import '@fontsource/lato/400.css';
import '@fontsource/lato/700.css';
import '@fontsource-variable/manrope';
import '@halley/ui/tokens.css';
import '@halley/ui/base.css';
import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router-dom';
import { queryClient } from './app/queryClient';
import { router } from './app/router';

if (__HALLEY_TARGET__ === 'extension') document.body.classList.add('is-extension');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
