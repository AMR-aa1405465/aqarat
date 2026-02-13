import React, { createContext, useContext, useState } from 'react';

interface FilterSidebarContextType {
  filterSidebarOpen: boolean;
  setFilterSidebarOpen: (open: boolean) => void;
  toggleFilterSidebar: () => void;
}

const FilterSidebarContext = createContext<FilterSidebarContextType | null>(null);

export function FilterSidebarProvider({ children }: { children: React.ReactNode }) {
  const [filterSidebarOpen, setFilterSidebarOpen] = useState(true);
  const toggleFilterSidebar = () => setFilterSidebarOpen((v) => !v);
  return (
    <FilterSidebarContext.Provider value={{ filterSidebarOpen, setFilterSidebarOpen, toggleFilterSidebar }}>
      {children}
    </FilterSidebarContext.Provider>
  );
}

export function useFilterSidebar() {
  const ctx = useContext(FilterSidebarContext);
  return ctx;
}
