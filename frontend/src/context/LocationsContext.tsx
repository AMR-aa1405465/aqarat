import React, { createContext, useContext, useState, useEffect } from 'react';
import axios from 'axios';

export interface Location {
  id: number;
  name_en: string;
  name_ar: string;
  type: 'map' | 'image';
  image_url?: string;
}

interface LocationsContextType {
  locations: Location[];
  loading: boolean;
  refetch: () => void;
}

const LocationsContext = createContext<LocationsContextType | null>(null);

export const LocationsProvider = ({ children }: { children: React.ReactNode }) => {
  const [locations, setLocations] = useState<Location[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchLocations = () => {
    setLoading(true);
    axios.get<Location[]>('/api/locations')
      .then(res => setLocations(res.data))
      .catch(() => setLocations([]))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchLocations();
  }, []);

  return (
    <LocationsContext.Provider value={{ locations, loading, refetch: fetchLocations }}>
      {children}
    </LocationsContext.Provider>
  );
};

export const useLocations = () => {
  const ctx = useContext(LocationsContext);
  if (!ctx) throw new Error('useLocations must be used within LocationsProvider');
  return ctx;
};
