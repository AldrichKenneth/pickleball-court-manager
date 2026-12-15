import { BrowserRouter, Routes, Route, Navigate } from 'react-router';
import Layout, { ProtectedRoute } from '@/components/Layout';
import Login from '@/pages/Login';
import Courts from '@/pages/Courts';
import Customers from '@/pages/Customers';
import Settings from '@/pages/Settings';
import Placeholder from '@/pages/Placeholder';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />

        {/* Any logged-in user */}
        <Route element={<ProtectedRoute />}>
          <Route element={<Layout />}>
            <Route index element={<Placeholder title="Dashboard" day={4} note="Mockup is in the project plan." />} />
            <Route path="schedule" element={<Placeholder title="Schedule" day={2} note="The hour-by-court grid." />} />
            <Route path="reservations" element={<Placeholder title="Reservations" day={3} />} />
            <Route path="reservations/:id" element={<Placeholder title="Reservation details" day={3} />} />
            <Route path="customers" element={<Customers />} />
            <Route path="customers/:id" element={<Placeholder title="Customer details" day={3} />} />
            <Route path="reports" element={<Placeholder title="Reports" day={4} />} />
          </Route>
        </Route>

        {/* Admin only */}
        <Route element={<ProtectedRoute adminOnly />}>
          <Route element={<Layout />}>
            <Route path="courts" element={<Courts />} />
            <Route path="addons" element={<Placeholder title="Add-ons" day={3} />} />
            <Route path="settings" element={<Settings />} />
            <Route path="users" element={<Placeholder title="Users" day={5} />} />
          </Route>
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
