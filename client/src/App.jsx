import { BrowserRouter, Routes, Route, Navigate } from 'react-router';
import Layout, { ProtectedRoute } from '@/components/Layout';
import Login from '@/pages/Login';
import Courts from '@/pages/Courts';
import Customers from '@/pages/Customers';
import Settings from '@/pages/Settings';
import Schedule from '@/pages/Schedule';
import Reservations from '@/pages/Reservations';
import ReservationDetails from '@/pages/ReservationDetails';
import CustomerDetails from '@/pages/CustomerDetails';
import Addons from '@/pages/Addons';
import Dashboard from '@/pages/Dashboard';
import Reports from '@/pages/Reports';
import Users from '@/pages/Users';
import Receipt from '@/pages/Receipt';
import { PageTitle } from '@/lib/pageTitle';

export default function App() {
  return (
    <BrowserRouter>
      <PageTitle />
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
    </BrowserRouter>
  );
}
