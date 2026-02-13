import React, { useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, Outlet } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import './i18n/config';
import { LocationsProvider } from './context/LocationsContext';
import { FilterSidebarProvider } from './context/FilterSidebarContext';
import LandingPage from './pages/LandingPage';
import LocationPage from './pages/LocationPage';
import LawyersPage from './pages/LawyersPage';
import ContactPage from './pages/ContactPage';
import ManagerLoginPage from './pages/ManagerLoginPage';
import ManagerDashboard from './pages/ManagerDashboard';
import Header from './components/Header';

function PublicLayout() {
  return (
    <FilterSidebarProvider>
      <div className="h-screen min-h-0 flex flex-col font-sans">
        <Header />
        <main className="flex-1 min-h-0 overflow-hidden">
          <Outlet />
        </main>
      </div>
    </FilterSidebarProvider>
  );
}

function App() {
  const { i18n } = useTranslation();

  useEffect(() => {
    document.documentElement.dir = i18n.language === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.lang = i18n.language;
  }, [i18n.language]);

  return (
    <Router future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <div className="h-full">
      <LocationsProvider>
        <Routes>
          {/* Public app (with header + tabs) */}
          <Route element={<PublicLayout />}>
            <Route path="/" element={<LandingPage />} />
            <Route path="/location/:id" element={<LocationPage />} />
            <Route path="/lawyers" element={<LawyersPage />} />
            <Route path="/contact" element={<ContactPage />} />
          </Route>

          {/* Manager routes are standalone pages (no public header) */}
          <Route path="/manager/login" element={<ManagerLoginPage />} />
          <Route path="/manager/dashboard" element={<ManagerDashboard />} />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </LocationsProvider>
      </div>
    </Router>
  );
}

export default App;
