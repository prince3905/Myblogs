import { lazy, Suspense, useEffect } from 'react';
import { Navigate, Route, Routes, useParams, useLocation } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { Box, Typography } from '@mui/material';
import ToastProvider from '../components/Toast';
import AdminRoute from '../features/auth/components/AdminRoute';
import { useVisitorCountry } from '../shared/lib/geo';

import HomePage from '../features/blog/pages/HomePage';

// Lazy load secondary/heavy public pages
const BlogListPage = lazy(() => import('../features/blog/pages/BlogListPage'));
const PostPage = lazy(() => import('../features/blog/pages/PostPage'));
const BlogRedirectPage = lazy(() => import('../features/blog/pages/BlogRedirectPage'));
const TagPage = lazy(() => import('../features/blog/pages/TagPage'));
const CategoryPage = lazy(() => import('../features/blog/pages/CategoryPage'));
const AboutPage = lazy(() => import('../features/blog/pages/AboutPage'));
const ContactPage = lazy(() => import('../features/blog/pages/ContactPage'));
const PrivacyPage = lazy(() => import('../features/blog/pages/PrivacyPage'));
const TermsPage = lazy(() => import('../features/blog/pages/TermsPage'));
const ArchivePage = lazy(() => import('../features/blog/pages/ArchivePage'));
const SearchPage = lazy(() => import('../features/blog/pages/SearchPage'));
const ToolsPage = lazy(() => import('../features/tools/pages/ToolsPage'));
const GamesPage = lazy(() => import('../features/games/pages/GamesPage'));
const PublicLiveAlertsPage = lazy(() => import('../features/blog/pages/PublicLiveAlertsPage'));
const GlobalGovJobsPage = lazy(() => import('../features/blog/pages/GlobalGovJobsPage'));
const GlobalNewsPage = lazy(() => import('../features/blog/pages/GlobalNewsPage'));
const CurrentAffairsListPage = lazy(() => import('../features/currentAffairs/pages/CurrentAffairsListPage'));
const CurrentAffairsDetailPage = lazy(() => import('../features/currentAffairs/pages/CurrentAffairsDetailPage'));
const DailyQuizPage = lazy(() => import('../features/currentAffairs/pages/DailyQuizPage'));
const NotFoundPage = lazy(() => import('../features/blog/pages/NotFoundPage'));

// Lazy load admin features
const AdminLayout = lazy(() => import('../features/admin/components/AdminLayout'));
const AdminLoginPage = lazy(() => import('../features/auth/pages/AdminLoginPage'));
const AdminDashboardPage = lazy(() => import('../features/admin/pages/AdminDashboardPage'));
const AdminCommentsPage = lazy(() => import('../features/admin/pages/AdminCommentsPage'));
const AdminAdsPage = lazy(() => import('../features/admin/pages/AdminAdsPage'));
const KeywordResearchPage = lazy(() => import('../features/admin/pages/KeywordResearchPage'));
const PostEditorPage = lazy(() => import('../features/admin/pages/PostEditorPage'));
const LiveAlertsPage = lazy(() => import('../features/admin/pages/LiveAlertsPage'));
const AdminSettingsPage = lazy(() => import('../features/admin/pages/AdminSettingsPage'));
const GlobalSeoSettingsPage = lazy(() => import('../features/admin/pages/GlobalSeoSettingsPage'));
const AdminWebStoriesPage = lazy(() => import('../features/admin/pages/AdminWebStoriesPage'));
const AdminAutomationLogsPage = lazy(() => import('../features/admin/pages/AdminAutomationLogsPage'));

const AdminLoading = () => (
  <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '100vh', fontFamily: 'sans-serif', color: '#666' }}>
    <div style={{ border: '4px solid #f3f3f3', borderTop: '4px solid #3498db', borderRadius: '50%', width: '40px', height: '40px', animation: 'spin 1s linear infinite', marginRight: '12px' }} />
    <style>{`
      @keyframes spin {
        0% { transform: rotate(0deg); }
        100% { transform: rotate(360deg); }
      }
    `}</style>
    Loading Admin Panel...
  </div>
);

const PublicLoading = () => (
  <div style={{ minHeight: '100vh', background: '#ffffff', fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif", paddingTop: '16px' }}>
    <div style={{ width: 'min(920px, calc(100% - 20px))', margin: '0 auto 24px', padding: '8px 20px', borderRadius: '9999px', background: 'rgba(255,255,255,0.9)', border: '1px solid #e2e8f0', boxShadow: '0 8px 30px rgba(0,0,0,0.05)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '16px' }}>
      <img src="/logo.webp" alt="Digital Home" width="66" height="34" style={{ height: '30px', width: 'auto', display: 'block' }} />
      <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
        <div className="dh-shimmer" style={{ width: '78px', height: '14px', borderRadius: '999px' }} />
        <div className="dh-shimmer" style={{ width: '72px', height: '14px', borderRadius: '999px' }} />
        <div className="dh-shimmer" style={{ width: '68px', height: '14px', borderRadius: '999px' }} />
      </div>
    </div>
    <div style={{ maxWidth: '1200px', margin: '0 auto', padding: '0 16px' }}>
      <div style={{ background: '#0f172a', borderRadius: '16px', padding: '24px', marginBottom: '24px', border: '1px solid #1e293b' }}>
        <div className="dh-shimmer-dark" style={{ width: '62%', maxWidth: '480px', height: '24px', borderRadius: '8px', marginBottom: '12px' }} />
        <div className="dh-shimmer-dark" style={{ width: '85%', maxWidth: '640px', height: '14px', borderRadius: '6px', marginBottom: '16px' }} />
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          {[1, 2, 3, 4, 5].map((n) => (
            <div key={n} className="dh-shimmer-dark" style={{ width: '110px', height: '30px', borderRadius: '999px' }} />
          ))}
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(270px, 1fr))', gap: '14px' }}>
        {[1, 2, 3, 4, 5, 6].map((n) => (
          <div key={n} style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '14px', padding: '16px' }}>
            <div className="dh-shimmer" style={{ width: '38%', height: '12px', borderRadius: '6px', marginBottom: '10px' }} />
            <div className="dh-shimmer" style={{ width: '92%', height: '16px', borderRadius: '6px', marginBottom: '8px' }} />
            <div className="dh-shimmer" style={{ width: '70%', height: '14px', borderRadius: '6px' }} />
          </div>
        ))}
      </div>
    </div>
  </div>
);

const withAdminSuspense = (Component) => (props) => (
  <Suspense fallback={<AdminLoading />}>
    <Component {...props} />
  </Suspense>
);

const withPublicSuspense = (Component) => (props) => (
  <Suspense fallback={<PublicLoading />}>
    <Component {...props} />
  </Suspense>
);

const AdminLayoutSuspense = withAdminSuspense(AdminLayout);
const AdminLoginPageSuspense = withAdminSuspense(AdminLoginPage);
const AdminDashboardPageSuspense = withAdminSuspense(AdminDashboardPage);
const AdminCommentsPageSuspense = withAdminSuspense(AdminCommentsPage);
const AdminAdsPageSuspense = withAdminSuspense(AdminAdsPage);
const KeywordResearchPageSuspense = withAdminSuspense(KeywordResearchPage);
const PostEditorPageSuspense = withAdminSuspense(PostEditorPage);
const LiveAlertsPageSuspense = withAdminSuspense(LiveAlertsPage);
const AdminSettingsPageSuspense = withAdminSuspense(AdminSettingsPage);
const GlobalSeoSettingsPageSuspense = withAdminSuspense(GlobalSeoSettingsPage);
const AdminWebStoriesPageSuspense = withAdminSuspense(AdminWebStoriesPage);
const AdminAutomationLogsPageSuspense = withAdminSuspense(AdminAutomationLogsPage);

const BlogListPageSuspense = withPublicSuspense(BlogListPage);
const PostPageSuspense = withPublicSuspense(PostPage);
const BlogRedirectPageSuspense = withPublicSuspense(BlogRedirectPage);
const TagPageSuspense = withPublicSuspense(TagPage);
const CategoryPageSuspense = withPublicSuspense(CategoryPage);
const AboutPageSuspense = withPublicSuspense(AboutPage);
const ContactPageSuspense = withPublicSuspense(ContactPage);
const PrivacyPageSuspense = withPublicSuspense(PrivacyPage);
const TermsPageSuspense = withPublicSuspense(TermsPage);
const ArchivePageSuspense = withPublicSuspense(ArchivePage);
const SearchPageSuspense = withPublicSuspense(SearchPage);
const ToolsPageSuspense = withPublicSuspense(ToolsPage);
const GamesPageSuspense = withPublicSuspense(GamesPage);
const PublicLiveAlertsPageSuspense = withPublicSuspense(PublicLiveAlertsPage);
const GlobalGovJobsPageSuspense = withPublicSuspense(GlobalGovJobsPage);
const GlobalNewsPageSuspense = withPublicSuspense(GlobalNewsPage);
const CurrentAffairsListPageSuspense = withPublicSuspense(CurrentAffairsListPage);
const CurrentAffairsDetailPageSuspense = withPublicSuspense(CurrentAffairsDetailPage);
const DailyQuizPageSuspense = withPublicSuspense(DailyQuizPage);
const NotFoundPageSuspense = withPublicSuspense(NotFoundPage);

function WebStoryRedirect() {
  const { slug } = useParams();
  const location = useLocation();
  useEffect(() => {
    window.location.href = `/web-stories/${slug}${location.search}`;
  }, [slug, location.search]);
  return (
    <Box sx={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', bgcolor: '#0f172a', color: 'white' }}>
      <Typography variant="h6" sx={{ fontWeight: 700 }}>Opening Web Story...</Typography>
    </Box>
  );
}

export default function App() {
  const location = useLocation();
  const isAdminOrAuthRoute = 
    location.pathname.startsWith('/admin') || 
    location.pathname.startsWith('/auth') || 
    location.pathname === '/login' || 
    location.pathname === '/logout';

  return (
    <ToastProvider>
      {isAdminOrAuthRoute && (
        <Helmet>
          <meta name="robots" content="noindex, nofollow, noarchive" />
        </Helmet>
      )}
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/web-stories/:slug" element={<WebStoryRedirect />} />
        <Route path="/blog" element={<BlogListPageSuspense />} />
        <Route path="/blog/:category/:slug" element={<PostPageSuspense />} />
        <Route path="/blog/:slug" element={<BlogRedirectPageSuspense />} />
        <Route path="/tags/:tag" element={<TagPageSuspense />} />
        <Route path="/category/:category" element={<CategoryPageSuspense />} />
        {/* Dedicated India-Specific Routes */}
        <Route path="/india/current-affairs" element={<CurrentAffairsListPageSuspense />} />
        <Route path="/india/current-affairs/:slug" element={<CurrentAffairsDetailPageSuspense />} />
        <Route path="/india/daily-quiz" element={<DailyQuizPageSuspense />} />
        <Route path="/india/daily-quiz/:date" element={<DailyQuizPageSuspense />} />
        <Route path="/india/sarkari-jobs" element={<PublicLiveAlertsPageSuspense />} />
        <Route path="/india/sarkari-jobs/:id" element={<PublicLiveAlertsPageSuspense />} />
        {/* Legacy / Direct Aliases for Existing SEO & Bookmarks */}
        <Route path="/current-affairs" element={<CurrentAffairsListPageSuspense />} />
        <Route path="/current-affairs/:slug" element={<CurrentAffairsDetailPageSuspense />} />
        <Route path="/daily-quiz" element={<DailyQuizPageSuspense />} />
        <Route path="/daily-quiz/:date" element={<DailyQuizPageSuspense />} />
        <Route path="/job-alerts" element={<PublicLiveAlertsPageSuspense />} />
        <Route path="/job-alerts/:id" element={<PublicLiveAlertsPageSuspense />} />
        <Route path="/live-alerts" element={<PublicLiveAlertsPageSuspense />} />
        <Route path="/live-alerts/:id" element={<PublicLiveAlertsPageSuspense />} />
        {/* Global Portals & Individual Crawlable Job URLs */}
        <Route path="/global-jobs" element={<GlobalGovJobsPageSuspense />} />
        <Route path="/global-jobs/view/:id" element={<GlobalGovJobsPageSuspense />} />
        <Route path="/global-jobs/:country" element={<GlobalGovJobsPageSuspense />} />
        <Route path="/global-jobs/:country/:id" element={<GlobalGovJobsPageSuspense />} />
        <Route path="/global-news" element={<GlobalNewsPageSuspense />} />
        <Route path="/about" element={<AboutPageSuspense />} />
        <Route path="/contact" element={<ContactPageSuspense />} />
        <Route path="/privacy" element={<PrivacyPageSuspense />} />
        <Route path="/terms" element={<TermsPageSuspense />} />
        <Route path="/archive" element={<ArchivePageSuspense />} />
        <Route path="/search" element={<SearchPageSuspense />} />
        <Route path="/tools" element={<ToolsPageSuspense />} />
        <Route path="/games" element={<GamesPageSuspense />} />
        <Route path="/admin/login" element={<AdminLoginPageSuspense />} />
        <Route path="/admin" element={<AdminRoute><AdminLayoutSuspense /></AdminRoute>}>
          <Route index element={<AdminDashboardPageSuspense />} />
          <Route path="posts" element={<AdminDashboardPageSuspense />} />
          <Route path="comments" element={<AdminCommentsPageSuspense />} />
          <Route path="ads" element={<AdminAdsPageSuspense />} />
          <Route path="keywords" element={<KeywordResearchPageSuspense />} />
          <Route path="live-alerts" element={<LiveAlertsPageSuspense />} />
          <Route path="web-stories" element={<AdminWebStoriesPageSuspense />} />
          <Route path="automation-logs" element={<AdminAutomationLogsPageSuspense />} />
          <Route path="posts/new" element={<PostEditorPageSuspense />} />
          <Route path="posts/:id/edit" element={<PostEditorPageSuspense />} />
          <Route path="settings" element={<AdminSettingsPageSuspense />} />
          <Route path="seo-settings" element={<GlobalSeoSettingsPageSuspense />} />
        </Route>
        <Route path="*" element={<NotFoundPageSuspense />} />
      </Routes>
    </ToastProvider>
  );
}
