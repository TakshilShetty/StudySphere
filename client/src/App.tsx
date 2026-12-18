import { useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useSession } from '@/lib/store';
import { AppLayout } from '@/layouts/AppLayout';
import { StaffLayout } from '@/layouts/StaffLayout';
import { Spinner } from '@/components/ui';

import { LandingPage } from '@/pages/Landing';
import { LoginPage, RegisterPage, SeniorLoginPage } from '@/pages/Auth';
import { DashboardPage } from '@/pages/Dashboard';
import { SetupPage } from '@/pages/Setup';
import { BrowsePage } from '@/pages/Browse';
import { SubjectPage } from '@/pages/Subject';
import { UnitPage } from '@/pages/Unit';
import { SearchPage } from '@/pages/Search';
import { MaterialPage } from '@/pages/Material';
import { UploadPage } from '@/pages/Upload';
import { EditMaterialPage } from '@/pages/EditMaterial';
import { SavedPage } from '@/pages/Saved';
import { MyUploadsPage } from '@/pages/MyUploads';
import { ProfilePage } from '@/pages/Profile';
import { SettingsPage } from '@/pages/Settings';
import { NotificationsPage } from '@/pages/Notifications';
import { NotFoundPage, AccessDeniedPage } from '@/pages/Status';

import { SeniorDashboardPage } from '@/pages/senior/Dashboard';
import { SeniorQueuePage } from '@/pages/senior/Queue';
import { SeniorReviewPage } from '@/pages/senior/Review';
import { SeniorHistoryPage } from '@/pages/senior/History';

import { AdminOverviewPage } from '@/pages/admin/Overview';
import { AdminUsersPage } from '@/pages/admin/Users';
import { AdminCataloguePage } from '@/pages/admin/Catalogue';
import { AdminModerationPage } from '@/pages/admin/Moderation';
import { AdminReportsPage } from '@/pages/admin/Reports';

/** Blocks a route until the session is known, then checks the role. */
function Guard({ roles, children }: { roles?: ('student' | 'senior' | 'admin')[]; children: JSX.Element }) {
  const { user, status } = useSession();
  const location = useLocation();

  if (status !== 'ready') {
    return (
      <div className="flex min-h-[50vh] items-center justify-center" role="status" aria-label="Loading">
        <Spinner className="h-6 w-6 text-accent" />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  // The server enforces this too; this only avoids rendering a page that would fail.
  if (roles && !roles.includes(user.role)) return <AccessDeniedPage requiredRole={roles.join(' or ')} />;
  return children;
}

export function App() {
  const { refresh, status } = useSession();
  const location = useLocation();

  useEffect(() => { void refresh(); }, [refresh]);

  // Move focus to the top of the document on navigation, for screen readers.
  useEffect(() => { window.scrollTo(0, 0); }, [location.pathname]);

  if (status === 'idle') {
    return (
      <div className="flex min-h-screen items-center justify-center" role="status" aria-label="Starting">
        <Spinner className="h-6 w-6 text-accent" />
      </div>
    );
  }

  return (
    <Routes>
      {/* Public */}
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/senior/login" element={<SeniorLoginPage />} />

      {/* Student application */}
      <Route element={<Guard><AppLayout /></Guard>}>
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/setup" element={<SetupPage />} />
        <Route path="/browse" element={<BrowsePage />} />
        <Route path="/subjects/:subjectId" element={<SubjectPage />} />
        <Route path="/subjects/:subjectId/units/:unitId" element={<UnitPage />} />
        <Route path="/search" element={<SearchPage />} />
        <Route path="/materials/:materialId" element={<MaterialPage />} />
        <Route path="/materials/:materialId/edit" element={<EditMaterialPage />} />
        <Route path="/upload" element={<UploadPage />} />
        <Route path="/saved" element={<SavedPage />} />
        <Route path="/my-uploads" element={<MyUploadsPage />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/notifications" element={<NotificationsPage />} />
      </Route>

      {/* Senior portal */}
      <Route element={<Guard roles={['senior']}><StaffLayout kind="senior" /></Guard>}>
        <Route path="/senior" element={<SeniorDashboardPage />} />
        <Route path="/senior/queue" element={<SeniorQueuePage />} />
        <Route path="/senior/materials/:materialId" element={<SeniorReviewPage />} />
        <Route path="/senior/history" element={<SeniorHistoryPage />} />
      </Route>

      {/* Admin */}
      <Route element={<Guard roles={['admin']}><StaffLayout kind="admin" /></Guard>}>
        <Route path="/admin" element={<AdminOverviewPage />} />
        <Route path="/admin/users" element={<AdminUsersPage />} />
        <Route path="/admin/catalogue" element={<AdminCataloguePage />} />
        <Route path="/admin/moderation" element={<AdminModerationPage />} />
        <Route path="/admin/reports" element={<AdminReportsPage />} />
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
