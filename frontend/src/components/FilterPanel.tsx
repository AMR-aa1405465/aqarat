import React from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';

interface FilterPanelProps {
  filters: any;
  setFilters: (filters: any) => void;
  developerOptions?: string[];
  filterBounds?: {
    price_min: number | null;
    price_max: number | null;
    bedrooms_min: number | null;
    bedrooms_max: number | null;
  };
  filterBoundsLoading?: boolean;
  onClose?: () => void;
}

const FilterPanel = ({ filters, setFilters, developerOptions = [], filterBounds, filterBoundsLoading = false, onClose }: FilterPanelProps) => {
  const { t } = useTranslation();

  const propertyTypes = ['land', 'apartment', 'duplex', 'villa', 'penthouse', 'other'];
  const finishedStatuses = ['not_finished', 'half_finished', 'three_quarter_finished', 'super_lux', 'ultra_super_lux'];
  const selectedPropertyTypes: string[] = Array.isArray(filters.property_type) ? filters.property_type : [];
  const isAllPropertyTypes = selectedPropertyTypes.length === 0;

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value, type } = e.target as HTMLInputElement;
    const val = type === 'checkbox' ? (e.target as HTMLInputElement).checked : value;
    setFilters({ ...filters, [name]: val });
  };

  const isFiniteNumber = (value: unknown): value is number => Number.isFinite(Number(value));
  const clampToBounds = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

  const handleMultiSelect = (name: string, value: string) => {
    const current = filters[name] || [];
    const updated = current.includes(value)
      ? current.filter((v: string) => v !== value)
      : [...current, value];
    setFilters({ ...filters, [name]: updated });
  };

  const getRangeValues = (
    minKey: 'price_min' | 'bedrooms_min',
    maxKey: 'price_max' | 'bedrooms_max',
    boundMin: number | null | undefined,
    boundMax: number | null | undefined,
  ) => {
    if (!isFiniteNumber(boundMin) || !isFiniteNumber(boundMax)) {
      return null;
    }

    const minBound = Number(boundMin);
    const maxBound = Number(boundMax);

    const rawMin = isFiniteNumber(filters[minKey]) ? Number(filters[minKey]) : minBound;
    const rawMax = isFiniteNumber(filters[maxKey]) ? Number(filters[maxKey]) : maxBound;

    const clampedMin = clampToBounds(Math.round(rawMin), minBound, maxBound);
    const clampedMax = clampToBounds(Math.round(rawMax), minBound, maxBound);

    return {
      minBound,
      maxBound,
      selectedMin: Math.min(clampedMin, clampedMax),
      selectedMax: Math.max(clampedMin, clampedMax),
    };
  };

  const renderRangeFilter = ({
    title,
    minKey,
    maxKey,
    boundMin,
    boundMax,
  }: {
    title: string;
    minKey: 'price_min' | 'bedrooms_min';
    maxKey: 'price_max' | 'bedrooms_max';
    boundMin: number | null | undefined;
    boundMax: number | null | undefined;
  }) => {
    const range = getRangeValues(minKey, maxKey, boundMin, boundMax);

    if (filterBoundsLoading) {
      return (
        <div>
          <label className="block font-bold mb-2">{title}</label>
          <div className="text-xs font-bold text-brutal-black/60 border-2 border-brutal-black bg-brutal-cream px-3 py-2">
            {t('loading')}
          </div>
        </div>
      );
    }

    if (!range) {
      return (
        <div>
          <label className="block font-bold mb-2">{title}</label>
          <div className="text-xs font-bold text-brutal-black/60 border-2 border-brutal-black bg-brutal-cream px-3 py-2">
            {t('no_range_data')}
          </div>
        </div>
      );
    }

    const span = range.maxBound - range.minBound;
    const safeSpan = span === 0 ? 1 : span;
    const leftPercent = ((range.selectedMin - range.minBound) / safeSpan) * 100;
    const rightPercent = ((range.selectedMax - range.minBound) / safeSpan) * 100;
    const isSingleValueRange = span === 0;

    return (
      <div>
        <label className="block font-bold mb-2">{title}</label>
        <div className="border-2 border-brutal-black bg-brutal-cream p-3">
          <div className="relative h-6 mb-3">
            <div className="absolute top-1/2 -translate-y-1/2 left-0 right-0 h-2 bg-brutal-white border-2 border-brutal-black" />
            <div
              className="absolute top-1/2 -translate-y-1/2 h-2 bg-brutal-yellow border-y-2 border-brutal-black"
              style={{ left: `${leftPercent}%`, width: `${Math.max(0, rightPercent - leftPercent)}%` }}
            />
            <input
              type="range"
              min={range.minBound}
              max={range.maxBound}
              value={range.selectedMin}
              disabled={isSingleValueRange}
              onChange={(e) => {
                const nextMin = Math.min(Number(e.target.value), range.selectedMax);
                setFilters({ ...filters, [minKey]: nextMin, [maxKey]: range.selectedMax });
              }}
              className="absolute inset-0 w-full accent-brutal-black bg-transparent"
            />
            <input
              type="range"
              min={range.minBound}
              max={range.maxBound}
              value={range.selectedMax}
              disabled={isSingleValueRange}
              onChange={(e) => {
                const nextMax = Math.max(Number(e.target.value), range.selectedMin);
                setFilters({ ...filters, [minKey]: range.selectedMin, [maxKey]: nextMax });
              }}
              className="absolute inset-0 w-full accent-brutal-black bg-transparent"
            />
          </div>
          <div className="flex items-center justify-between text-xs font-black">
            <span>{range.selectedMin}</span>
            <span>{range.selectedMax}</span>
          </div>
          <div className="flex items-center justify-between text-[10px] font-bold text-brutal-black/60 mt-1">
            <span>{range.minBound}</span>
            <span>{range.maxBound}</span>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="h-full flex flex-col bg-brutal-white border-r-2 border-brutal-black w-80 overflow-y-auto p-6">
      <div className="flex justify-between items-center mb-6">
        <h2 className="text-xl font-black uppercase tracking-tight">{t('filters')}</h2>
        {onClose && (
          <button onClick={onClose} className="p-1 border-2 border-brutal-black shadow-brutal-sm active:shadow-none active:translate-x-[1px] active:translate-y-[1px]">
            <X size={20} />
          </button>
        )}
      </div>

      <div className="space-y-6">
        {/* Property Type */}
        <div>
          <label className="block font-bold mb-2">{t('property_type')}</label>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => setFilters({ ...filters, property_type: [] })}
              className={`px-3 py-1 border-2 border-brutal-black text-sm font-bold transition-all ${
                isAllPropertyTypes
                  ? 'bg-brutal-yellow shadow-none translate-x-[1px] translate-y-[1px]'
                  : 'bg-brutal-white shadow-brutal-sm hover:bg-brutal-cream'
              }`}
            >
              {t('any')}
            </button>
            {propertyTypes.map(type => (
              <button
                key={type}
                onClick={() => handleMultiSelect('property_type', type)}
                className={`px-3 py-1 border-2 border-brutal-black text-sm font-bold transition-all ${
                  selectedPropertyTypes.includes(type)
                    ? 'bg-brutal-yellow shadow-none translate-x-[1px] translate-y-[1px]'
                    : 'bg-brutal-white shadow-brutal-sm hover:bg-brutal-cream'
                }`}
              >
                {t(type)}
              </button>
            ))}
          </div>
        </div>

        {/* Price Range */}
        {renderRangeFilter({
          title: t('price_range'),
          minKey: 'price_min',
          maxKey: 'price_max',
          boundMin: filterBounds?.price_min,
          boundMax: filterBounds?.price_max,
        })}

        {/* Bedrooms */}
        {renderRangeFilter({
          title: t('bedrooms'),
          minKey: 'bedrooms_min',
          maxKey: 'bedrooms_max',
          boundMin: filterBounds?.bedrooms_min,
          boundMax: filterBounds?.bedrooms_max,
        })}

        {/* Installment */}
        <div className="flex items-center gap-3">
          <input
            type="checkbox"
            id="installment"
            name="installment_available"
            checked={filters.installment_available || false}
            onChange={handleChange}
            className="w-6 h-6 border-2 border-brutal-black rounded-none appearance-none checked:bg-brutal-green cursor-pointer relative after:content-['✓'] after:absolute after:hidden checked:after:block after:left-1 after:top-0 after:font-bold"
          />
          <label htmlFor="installment" className="font-bold cursor-pointer">{t('installment')}</label>
        </div>

        {/* Finished Status */}
        <div>
          <label className="block font-bold mb-2">{t('finished_status')}</label>
          <select
            name="finished_status"
            value={filters.finished_status || ''}
            onChange={handleChange}
            className="brutal-input w-full text-sm bg-brutal-white"
          >
            <option value="">{t('any')}</option>
            {finishedStatuses.map(status => (
              <option key={status} value={status}>{t(status)}</option>
            ))}
          </select>
        </div>

        {/* Developer Search */}
        <div>
          <label className="block font-bold mb-2">{t('developer')}</label>
          <select
            name="developer_q"
            value={filters.developer_q || ''}
            onChange={handleChange}
            className="brutal-input w-full text-sm bg-brutal-white"
          >
            <option value="">{t('any')}</option>
            {developerOptions.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>

        <button
          onClick={() => setFilters({})}
          className="w-full brutal-btn bg-brutal-cream hover:bg-brutal-yellow mt-4"
        >
          {t('reset')}
        </button>
      </div>
    </div>
  );
};

export default FilterPanel;
