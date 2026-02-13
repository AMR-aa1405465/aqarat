import React from 'react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { MapPin, Globe, User, Filter } from 'lucide-react';
import { useLocations } from '../context/LocationsContext';
import { useFilterSidebar } from '../context/FilterSidebarContext';

const Header = () => {
  const { t, i18n } = useTranslation();
  const { locations, loading } = useLocations();
  const location = useLocation();
  const filterSidebar = useFilterSidebar();
  const isManagerRoute = location.pathname.startsWith('/manager');
  const isLocationPage = location.pathname.startsWith('/location/');
  const isPropertiesMain = location.pathname === '/' || location.pathname.startsWith('/location/');
  const isLawyersMain = location.pathname.startsWith('/lawyers');
  const isContactMain = location.pathname === '/contact';

  const toggleLanguage = () => {
    const newLang = i18n.language === 'en' ? 'ar' : 'en';
    i18n.changeLanguage(newLang);
  };

  return (
    <header className="brutal-header sticky top-0 z-50">
      <div className="brutal-header-inner">
        <Link to="/" className="brutal-logo flex items-center gap-2">
          <div className="brutal-logo-icon">
            <MapPin size={22} strokeWidth={2.5} />
          </div>
          <span className="font-black tracking-tight">{t('app_name')}</span>
        </Link>

        {/* Main tabs (Properties | Lawyers) */}
        {!isManagerRoute && (
          <nav className="brutal-nav-tabs flex-1 flex min-w-0">
            <div className="aqarat-tabs flex-1 justify-center">
              <NavLink
                to="/"
                end
                className={({ isActive }) => {
                  const active = isActive || isPropertiesMain;
                  return `aqarat-tab aqarat-tab--primary${active ? ' aqarat-tab--active' : ''}`;
                }}
              >
                {t('tab_properties')}
              </NavLink>
              <NavLink
                to="/lawyers"
                className={({ isActive }) =>
                  `aqarat-tab aqarat-tab--primary${(isActive || isLawyersMain) ? ' aqarat-tab--active' : ''}`
                }
              >
                {t('tab_lawyers')}
              </NavLink>
              <NavLink
                to="/contact"
                className={({ isActive }) =>
                  `aqarat-tab aqarat-tab--primary${(isActive || isContactMain) ? ' aqarat-tab--active' : ''}`
                }
              >
                {t('tab_contact')}
              </NavLink>
            </div>
          </nav>
        )}

        <div className="brutal-header-actions">
          {isLocationPage && filterSidebar && (
            <button
              onClick={filterSidebar.toggleFilterSidebar}
              className={`brutal-btn-icon ${filterSidebar.filterSidebarOpen ? 'bg-brutal-yellow' : ''}`}
              aria-label={t('filters')}
              title={t('filters')}
            >
              <Filter size={18} strokeWidth={2.5} />
              <span className="text-xs font-bold hidden sm:inline">{t('filters')}</span>
            </button>
          )}
          <button
            onClick={toggleLanguage}
            className="brutal-btn-icon"
            aria-label="Toggle language"
          >
            <Globe size={18} strokeWidth={2.5} />
            <span className="text-xs font-bold">{i18n.language === 'en' ? 'العربية' : 'EN'}</span>
          </button>
          <Link to="/manager/login" className="brutal-btn-icon brutal-btn-icon-alt">
            <User size={18} strokeWidth={2.5} />
          </Link>
        </div>
      </div>

      {/* Properties sub-tabs (Locations) */}
      {!isManagerRoute && isPropertiesMain && (
        <div className="brutal-header-subnav">
          <div className="brutal-header-subnav-inner">
            <nav className="brutal-nav-tabs flex min-w-0">
              <div className="aqarat-tabs aqarat-tabs-scroll justify-center">
                {!loading && locations.length > 0 && locations.map(loc => (
                  <NavLink
                    key={loc.id}
                    to={`/location/${loc.id}`}
                    className={({ isActive }) =>
                      `aqarat-tab aqarat-tab--secondary${isActive ? ' aqarat-tab--active' : ''}`
                    }
                  >
                    {i18n.language === 'ar' ? loc.name_ar : loc.name_en}
                  </NavLink>
                ))}
              </div>
            </nav>
          </div>
        </div>
      )}
    </header>
  );
};

export default Header;
