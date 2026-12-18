import React, { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';

const LandingPage = lazy(() => import('./pages/public/LandingPage').then((m) => ({ default: m.LandingPage })));
const FeaturesPage = lazy(() => import('./pages/public/FeaturesPage').then((m) => ({ default: m.FeaturesPage })));
const SolutionsPage = lazy(() => import('./pages/public/SolutionsPage').then((m) => ({ default: m.SolutionsPage })));
const AiIntelligencePage = lazy(() => import('./pages/public/AiIntelligencePage').then((m) => ({ default: m.AiIntelligencePage })));
const PricingPage = lazy(() => import('./pages/public/PricingPage').then((m) => ({ default: m.PricingPage })));
const ProductDemoPage = lazy(() => import('./pages/public/ProductDemoPage').then((m) => ({ default: m.ProductDemoPage })));
const SupportFaqPage = lazy(() => import('./pages/public/SupportFaqPage').then((m) => ({ default: m.SupportFaqPage })));
const LegalPage = lazy(() => import('./pages/public/LegalPage').then((m) => ({ default: m.LegalPage })));
const GuidedWalkthroughPage = lazy(() => import('./pages/public/GuidedWalkthroughPage').then((m) => ({ default: m.GuidedWalkthroughPage })));
const NotFoundPage = lazy(() => import('./pages/public/NotFoundPage').then((m) => ({ default: m.NotFoundPage })));
const AuthenticatedRoutes = lazy(() => import('./AuthenticatedRoutes'));

function ScrollManager() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (hash) {
      const target = document.getElementById(hash.slice(1));
      if (target) {
        target.scrollIntoView({ behavior: 'smooth' });
        return;
      }
    }
    window.scrollTo(0, 0);
  }, [pathname, hash]);
  return null;
}

function RouteFallback() {
  return (
    <div className="min-h-screen bg-white dark:bg-[#09090B] flex items-center justify-center text-xs font-medium text-neutral-500">
      Loading Bugichugi POS module...
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <ScrollManager />
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/features" element={<FeaturesPage />} />
            <Route path="/solutions" element={<SolutionsPage />} />
            <Route path="/ai-intelligence" element={<AiIntelligencePage />} />
            <Route path="/pricing" element={<PricingPage />} />
            <Route path="/demo" element={<ProductDemoPage />} />
            <Route path="/faq" element={<SupportFaqPage />} />
            <Route path="/support" element={<SupportFaqPage />} />
            <Route path="/privacy" element={<LegalPage mode="privacy" />} />
            <Route path="/terms" element={<LegalPage mode="terms" />} />
            <Route path="/data-protection" element={<LegalPage mode="data-protection" />} />
            <Route path="/walkthrough" element={<GuidedWalkthroughPage />} />
            <Route path="/auth/*" element={<AuthenticatedRoutes />} />
            <Route path="/workspaces" element={<AuthenticatedRoutes />} />
            <Route path="/pos/*" element={<AuthenticatedRoutes />} />
            <Route path="/admin/*" element={<AuthenticatedRoutes />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </ErrorBoundary>
  );
}