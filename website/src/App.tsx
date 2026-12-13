import { lazy, Suspense, useEffect, useState } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { api } from './api';
import { AboutPage, ArticlePage, CareersPage, CommoditiesPage, ContactPage, GalleryPage, HomePage, JobPage, LegalPage, NewsPage, NotFoundPage, ProductPage, StoryPage } from './pages';
import { SiteFrame } from './Site';
import type { Bootstrap } from './types';

// The admin is loaded only when someone opens /admin, so visitors never download it.
const AdminApp = lazy(() => import('./admin/AdminApp').then((module) => ({ default: module.AdminApp })));

export function App() {
  const location = useLocation();
  if (location.pathname === '/admin' || location.pathname.startsWith('/admin/')) {
    return (
      <Suspense fallback={<p className="grid min-h-screen place-items-center text-sm text-ink/60">Loading…</p>}>
        <Routes><Route path="/admin/*" element={<AdminApp />} /></Routes>
      </Suspense>
    );
  }
  return <PublicSite />;
}

function PublicSite() {
  const [boot, setBoot] = useState<Bootstrap | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api<{ data: Bootstrap }>('/v1/public/website/bootstrap')
      .then((payload) => setBoot(payload.data))
      .catch(() => setError('The website could not reach its server. Refresh this page in a moment.'));
  }, []);
  if (error) return <p className="grid min-h-screen place-items-center px-6 text-center text-sm">{error}</p>;
  if (!boot) return <p className="grid min-h-screen place-items-center text-sm text-ink/60">Loading BAJOGO ENTERPRISE…</p>;
  return (
    <SiteFrame boot={boot}>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="/commodities" element={<CommoditiesPage />} />
        <Route path="/commodities/:slug" element={<ProductPage />} />
        <Route path="/gold-buying" element={<StoryPage pageKey="gold.page" pathEnquiry="gold" />} />
        <Route path="/haulage" element={<StoryPage pageKey="haulage.page" pathEnquiry="haulage" />} />
        <Route path="/news" element={<NewsPage />} />
        <Route path="/news/:slug" element={<ArticlePage />} />
        <Route path="/gallery" element={<GalleryPage />} />
        <Route path="/careers" element={<CareersPage />} />
        <Route path="/careers/:slug" element={<JobPage />} />
        <Route path="/contact" element={<ContactPage />} />
        <Route path="/privacy" element={<LegalPage pageKey="legal.privacy" />} />
        <Route path="/terms" element={<LegalPage pageKey="legal.terms" />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </SiteFrame>
  );
}
