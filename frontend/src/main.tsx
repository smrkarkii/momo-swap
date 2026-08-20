import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { WagmiProvider } from 'wagmi';
import { AppShell } from './components/layout/AppShell';
import { ToastProvider } from './components/layout/ToastProvider';
import { wagmiConfig } from './lib/wagmi';
import { SwapPage } from './pages/SwapPage';
import { LiquidityPage } from './pages/LiquidityPage';
import { TokensPage } from './pages/TokensPage';
import { HelpPage } from './pages/HelpPage';
import './index.css';

const queryClient = new QueryClient();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <BrowserRouter>
            <Routes>
              <Route element={<AppShell />}>
                <Route index element={<Navigate to="/swap" replace />} />
                <Route path="swap" element={<SwapPage />} />
                <Route path="liquidity" element={<LiquidityPage />} />
                <Route path="tokens" element={<TokensPage />} />
                <Route path="help" element={<HelpPage />} />
                <Route path="pools" element={<Navigate to="/liquidity" replace />} />
              </Route>
            </Routes>
          </BrowserRouter>
        </ToastProvider>
      </QueryClientProvider>
    </WagmiProvider>
  </StrictMode>,
);
