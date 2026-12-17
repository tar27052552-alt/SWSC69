import { useEffect, Suspense, lazy } from 'react';
import { HashRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import Layout from './components/Layout';
import PageTracker from './components/PageTracker';
import { ErrorBoundary } from './components/ErrorBoundary';
import { canManageDepartment } from './lib/councilPermissions';

// Lazy load pages for code-splitting
const LoginPage = lazy(() => import('./pages/LoginPage'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const SchedulesPage = lazy(() => import('./pages/SchedulesPage'));
const CalendarPage = lazy(() => import('./pages/CalendarPage'));
const ProfileHubPage = lazy(() => import('./pages/ProfileHubPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const CheckInPage = lazy(() => import('./pages/CheckInPage'));
const DutiesPage = lazy(() => import('./pages/DutiesPage'));
const AdminPage = lazy(() => import('./pages/AdminPage'));
const DisciplinePage = lazy(() => import('./pages/DisciplinePage'));
const MyFinesPage = lazy(() => import('./pages/MyFinesPage'));
const FinancePage = lazy(() => import('./pages/FinancePage'));
const PRPage = lazy(() => import('./pages/PRPage'));
const AnnouncementsPage = lazy(() => import('./pages/AnnouncementsPage'));
const AVPage = lazy(() => import('./pages/AVPage'));
const SecretaryPage = lazy(() => import('./pages/SecretaryPage'));
const AcademicPage = lazy(() => import('./pages/AcademicPage'));
const OfficePage = lazy(() => import('./pages/OfficePage'));
const RecreationPage = lazy(() => import('./pages/RecreationPage'));
const FacilitiesPage = lazy(() => import('./pages/FacilitiesPage'));
const ReceptionPage = lazy(() => import('./pages/ReceptionPage'));
const SuggestionsPage = lazy(() => import('./pages/SuggestionsPage'));
const RequestsHubPage = lazy(() => import('./pages/RequestsHubPage'));
const ManageVideosPage = lazy(() => import('./pages/ManageVideosPage'));
const ManagePoliciesPage = lazy(() => import('./pages/ManagePoliciesPage'));
const LearningAdminPage = lazy(() => import('./pages/LearningAdminPage'));
const ManagePortfoliosPage = lazy(() => import('./pages/ManagePortfoliosPage'));
const RecruitmentAdminPage = lazy(() => import('./pages/RecruitmentAdminPage'));

const PageLoader = () => (
  <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh', background: 'var(--bg, #f6f4fb)' }}>
    <div style={{ width: 40, height: 40, border: '4px solid #ede9fe', borderTop: '4px solid var(--primary, #6d28d9)', borderRadius: '50%', animation: 'spin 1s linear infinite' }} />
    <style>{`@keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }`}</style>
  </div>
);

function PrivateRoute({ children, allowed }) {
  const { user, authReady } = useAuth();
  if (!authReady) return <PageLoader />;
  if (!user) return <Navigate to="/login" replace />;
  if (allowed && !allowed(user)) return <Navigate to="/dashboard" replace />;
  return <Layout>{children}</Layout>;
}

function PublicRoute({ children }) {
  const { user, authReady } = useAuth();
  if (!authReady) return <PageLoader />;
  if (user) return <Navigate to="/dashboard" replace />;
  return children;
}

function AppRoutes() {
  return (
    <ErrorBoundary>
      <Suspense fallback={<PageLoader />}>
        <Routes>
          <Route path="/login" element={<PublicRoute><LoginPage /></PublicRoute>} />
          <Route path="/dashboard" element={<PrivateRoute><Dashboard /></PrivateRoute>} />
          <Route path="/checkin" element={<PrivateRoute><CheckInPage /></PrivateRoute>} />
          <Route path="/duties" element={<PrivateRoute><DutiesPage /></PrivateRoute>} />
          <Route path="/clean-duty" element={<Navigate to="/duties?tab=clean" replace />} />
          <Route path="/greeting-duty" element={<Navigate to="/duties?tab=greeting" replace />} />
          <Route path="/profile" element={<PrivateRoute><ProfileHubPage /></PrivateRoute>} />
          <Route path="/my-attendance" element={<Navigate to="/profile?tab=attendance" replace />} />
          <Route path="/my-fines" element={<PrivateRoute><MyFinesPage /></PrivateRoute>} />
          <Route path="/schedules" element={<PrivateRoute><SchedulesPage /></PrivateRoute>} />
          <Route path="/calendar" element={<PrivateRoute><CalendarPage /></PrivateRoute>} />
          <Route path="/requests" element={<PrivateRoute><RequestsHubPage /></PrivateRoute>} />
          <Route path="/suggestions" element={<PrivateRoute><SuggestionsPage /></PrivateRoute>} />
          <Route path="/settings" element={<PrivateRoute><SettingsPage /></PrivateRoute>} />
          <Route path="/submit-news" element={<Navigate to="/requests?tab=pr" replace />} />
          <Route path="/admin" element={<PrivateRoute><AdminPage /></PrivateRoute>} />
          <Route path="/admin-announcements" element={<PrivateRoute allowed={(u) => canManageDepartment(u, 5)}><AnnouncementsPage /></PrivateRoute>} />
          <Route path="/admin-videos" element={<PrivateRoute allowed={(u) => canManageDepartment(u, 9)}><ManageVideosPage /></PrivateRoute>} />
          <Route path="/admin-policies" element={<PrivateRoute allowed={(u) => ['admin', 'president'].includes(u.role)}><ManagePoliciesPage /></PrivateRoute>} />
          <Route path="/admin-learning" element={<PrivateRoute><LearningAdminPage /></PrivateRoute>} />
          <Route path="/admin-portfolios" element={<PrivateRoute><ManagePortfoliosPage /></PrivateRoute>} />
          <Route path="/admin-recruitment" element={<PrivateRoute><RecruitmentAdminPage /></PrivateRoute>} />
          <Route path="/discipline" element={<PrivateRoute><DisciplinePage /></PrivateRoute>} />
          <Route path="/finance" element={<PrivateRoute><FinancePage /></PrivateRoute>} />
          <Route path="/pr" element={<PrivateRoute><PRPage /></PrivateRoute>} />
          <Route path="/av" element={<PrivateRoute><AVPage /></PrivateRoute>} />
          <Route path="/secretary" element={<PrivateRoute><SecretaryPage /></PrivateRoute>} />
          <Route path="/academic" element={<PrivateRoute><AcademicPage /></PrivateRoute>} />
          <Route path="/office" element={<PrivateRoute><OfficePage /></PrivateRoute>} />
          <Route path="/recreation" element={<PrivateRoute><RecreationPage /></PrivateRoute>} />
          <Route path="/facilities" element={<PrivateRoute><FacilitiesPage /></PrivateRoute>} />
          <Route path="/reception" element={<PrivateRoute><ReceptionPage /></PrivateRoute>} />
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </Suspense>
    </ErrorBoundary>
  );
}

export default function App() {
  useEffect(() => {
    let localHash = '';
    const scripts = Array.from(document.querySelectorAll('script'));
    const currentScript = scripts.find(s => s.src && s.src.includes('/assets/admin-'));
    if (currentScript) {
      const match = currentScript.src.match(/\/assets\/admin-([^.]+)\.js/);
      if (match) localHash = match[1];
    }

    const checkForUpdate = async () => {
      if (!localHash) return;
      try {
        const res = await fetch(`${import.meta.env.BASE_URL}admin/index.html?t=${Date.now()}`, { cache: 'no-store' });
        if (!res.ok) return;
        const text = await res.text();
        const match = text.match(/src="[^"]*\/assets\/admin-([^.]+)\.js"/);
        if (match && match[1] && match[1] !== localHash) {
          window.location.reload();
        }
      } catch (err) {
        console.error('Auto-update check failed:', err);
      }
    };

    checkForUpdate();
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') checkForUpdate();
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', checkForUpdate);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', checkForUpdate);
    };
  }, []);

  return (
    <HashRouter>
      <AuthProvider>
        <PageTracker />
        <AppRoutes />
      </AuthProvider>
    </HashRouter>
  );
}
