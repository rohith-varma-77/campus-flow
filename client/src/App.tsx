import { useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth, roleHome } from './context/AuthContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import { StudentShell } from './components/StudentShell';
import { DashboardShell } from './components/DashboardShell';
import { Landing } from './pages/Landing';
import { Login } from './pages/Login';
import { Register } from './pages/Register';
import { NotFound } from './pages/NotFound';
import { StudentHome } from './pages/student/Home';
import { Explore } from './pages/student/Explore';
import { CanteenShop } from './pages/student/CanteenShop';
import { PrintShop } from './pages/student/PrintShop';
import { StudentOrders } from './pages/student/Orders';
import { StudentOrderDetail } from './pages/student/OrderDetail';
import { Notifications } from './pages/student/Notifications';
import { Profile } from './pages/student/Profile';
import { GroupHub } from './pages/student/GroupHub';
import { GroupOrderPage } from './pages/student/GroupOrder';
import { MerchantOverview } from './pages/merchant/Overview';
import { MerchantOrders } from './pages/merchant/Orders';
import { MerchantProducts } from './pages/merchant/Products';
import { MerchantQrVerify } from './pages/merchant/QrVerify';
import { MerchantSettings } from './pages/merchant/Settings';
import { AdminOverview } from './pages/admin/Overview';
import { AdminUsers } from './pages/admin/Users';
import { AdminMerchants } from './pages/admin/Merchants';
import { AdminShops } from './pages/admin/Shops';
import { AdminOrders } from './pages/admin/Orders';
import { AdminReports } from './pages/admin/Reports';

function ScrollToTop() {
  const location = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
  }, [location.pathname]);
  return null;
}

function HomeRedirect() {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (user) return <Navigate to={roleHome(user.role)} replace />;
  return <Landing />;
}

export default function App() {
  return (
    <>
      <ScrollToTop />
      <Routes>
        <Route path="/" element={<HomeRedirect />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />

        <Route
          path="/app"
          element={
            <ProtectedRoute roles={['student']}>
              <StudentShell />
            </ProtectedRoute>
          }
        >
          <Route index element={<StudentHome />} />
          <Route path="explore" element={<Explore />} />
          <Route path="canteen/:slug" element={<CanteenShop />} />
          <Route path="print/:slug" element={<PrintShop />} />
          <Route path="orders" element={<StudentOrders />} />
          <Route path="orders/:id" element={<StudentOrderDetail />} />
          <Route path="notifications" element={<Notifications />} />
          <Route path="profile" element={<Profile />} />
          <Route path="group" element={<GroupHub />} />
          <Route path="group/:code" element={<GroupOrderPage />} />
        </Route>

        <Route
          path="/merchant"
          element={
            <ProtectedRoute roles={['merchant']}>
              <DashboardShell role="merchant" />
            </ProtectedRoute>
          }
        >
          <Route index element={<MerchantOverview />} />
          <Route path="orders" element={<MerchantOrders />} />
          <Route path="products" element={<MerchantProducts />} />
          <Route path="qr" element={<MerchantQrVerify />} />
          <Route path="settings" element={<MerchantSettings />} />
        </Route>

        <Route
          path="/admin"
          element={
            <ProtectedRoute roles={['admin']}>
              <DashboardShell role="admin" />
            </ProtectedRoute>
          }
        >
          <Route index element={<AdminOverview />} />
          <Route path="users" element={<AdminUsers />} />
          <Route path="merchants" element={<AdminMerchants />} />
          <Route path="shops" element={<AdminShops />} />
          <Route path="orders" element={<AdminOrders />} />
          <Route path="reports" element={<AdminReports />} />
        </Route>

        <Route path="*" element={<NotFound />} />
      </Routes>
    </>
  );
}
