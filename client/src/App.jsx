import { Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router';
import Layout, { ProtectedRoute } from '@/components/Layout';
import Login from '@/pages/Login';
import { Loading } from '@/components/ui';
import { lazyPage } from '@/lib/lazyPage';
import { PageTitle } from '@/lib/pageTitle';

// Every page except the login screen loads when it is first opened (see lib/lazyPage.js).
const Courts = lazyPage(() => import('@/pages/Courts'));
const Customers = lazyPage(() => import('@/pages/Customers'));
const Settings = lazyPage(() => import('@/pages/Settings'));
const Schedule = lazyPage(() => import('@/pages/Schedule'));
const Reservations = lazyPage(() => import('@/pages/Reservations'));
const ReservationDetails = lazyPage(() => import('@/pages/ReservationDetails'));
const CustomerDetails = lazyPage(() => import('@/pages/CustomerDetails'));
const Addons = lazyPage(() => import('@/pages/Addons'));
const Dashboard = lazyPage(() => import('@/pages/Dashboard'));
const Reports = lazyPage(() => import('@/pages/Reports'));
const Users = lazyPage(() => import('@/pages/Users'));
const Receipt = lazyPage(() => import('@/pages/Receipt'));

export default function App() {
  return (
    <BrowserRouter>
      <PageTitle />
      {/* Pages inside the app shell show their own loading placeholder (see Layout.jsx); this one covers the pages outside it. */}
      <Suspense fallback={<div className="p-10"><Loading rows={2} /></div>}>
        <Routes>
          <Route path="/login" element={<Login />} />

          {/* Any logged-in user */}
          <Route element={<ProtectedRoute />}>
            {/* A printable page of its own: signed in, but outside the app's shell. */}
            <Route path="reservations/:id/receipt" element={<Receipt />} />
            <Route element={<Layout />}>
              <Route index element={<Dashboard />} />
              <Route path="schedule" element={<Schedule />} />
              <Route path="reservations" element={<Reservations />} />
              <Route path="reservations/:id" element={<ReservationDetails />} />
              <Route path="customers" element={<Customers />} />
              <Route path="customers/:id" element={<CustomerDetails />} />
              <Route path="reports" element={<Reports />} />
            </Route>
          </Route>

          {/* Admin only */}
          <Route element={<ProtectedRoute adminOnly />}>
            <Route element={<Layout />}>
              <Route path="courts" element={<Courts />} />
              <Route path="addons" element={<Addons />} />
              <Route path="settings" element={<Settings />} />
              <Route path="users" element={<Users />} />
            </Route>
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
