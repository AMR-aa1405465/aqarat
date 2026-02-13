import React from 'react';
import { Navigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useLocations } from '../context/LocationsContext';

const LandingPage = () => {
  const { t } = useTranslation();
  const { locations, loading } = useLocations();

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center p-8">
        <div className="brutal-card bg-brutal-white inline-block">
          <p className="font-bold text-brutal-black">{t('loading')}</p>
        </div>
      </div>
    );
  }

  if (locations.length > 0) {
    return <Navigate to={`/location/${locations[0].id}`} replace />;
  }

  return (
    <div className="flex-1 flex items-center justify-center p-8">
      <div className="brutal-card max-w-md text-center">
        <h1 className="text-2xl font-black uppercase mb-4">{t('select_location')}</h1>
        <p className="text-brutal-black/70 font-medium">No locations available yet.</p>
      </div>
    </div>
  );
};

export default LandingPage;
