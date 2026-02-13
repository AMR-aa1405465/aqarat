import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import { X, Plus, Trash2, MapPin, Building } from 'lucide-react';
import { COUNTRY_PHONE_OPTIONS, DEFAULT_COUNTRY_CODE } from '../utils/countryPhone';

interface AddPinModalProps {
  location: any;
  position: [number, number] | { x: number, y: number };
  onClose: () => void;
  onSuccess: () => void;
}

const AddPinModal = ({ location, position, onClose, onSuccess }: AddPinModalProps) => {
  const { t } = useTranslation();
  const [activePropertyIdx, setActivePropertyIdx] = useState(0);
  const ownerPhone = (typeof window !== 'undefined' ? localStorage.getItem('aqarat_owner_phone') : null) || '';
  const ownerPin = (typeof window !== 'undefined' ? sessionStorage.getItem('aqarat_owner_pin_session') : null) || '';

  const [formData, setFormData] = useState(() => {
    const e164 = ownerPhone || '';
    const digitsOnly = e164.replace(/[^\d]/g, '');

    // Try to split E.164 into country code + local number using our known options.
    let whatsapp_country = DEFAULT_COUNTRY_CODE;
    let whatsapp_number = '';
    const sortedCodes = [...COUNTRY_PHONE_OPTIONS].sort((a, b) => b.code.length - a.code.length);
    const match = sortedCodes.find((o) => e164.startsWith(o.code));
    if (match) {
      whatsapp_country = match.code;
      whatsapp_number = e164.slice(match.code.length).replace(/[^\d]/g, '');
    } else if (digitsOnly) {
      whatsapp_number = digitsOnly;
    }

    return {
      title: '',
      developer_name: '',
      whatsapp_country,
      // Prefill from auth phone, but user can edit.
      whatsapp_number,
      properties: [
        {
          property_type: '',
          price: undefined as unknown as number,
          price_on_ask: false,
          size_sqm: undefined as unknown as number,
          level: '',
          bedrooms: undefined as unknown as number,
          bathrooms: undefined as unknown as number,
          finished_status: '',
          installment_available: false,
          notes: '',
        },
      ],
    };
  });

  useEffect(() => {
    setActivePropertyIdx((prev) => {
      const max = Math.max(0, formData.properties.length - 1);
      return Math.min(prev, max);
    });
  }, [formData.properties.length]);

  const handlePropertyChange = (index: number, field: string, value: any) => {
    setFormData((prev) => {
      const updated = [...prev.properties];
      updated[index] = { ...updated[index], [field]: value };
      return { ...prev, properties: updated };
    });
  };

  const addProperty = () => {
    const newIndex = formData.properties.length;
    setFormData((prev) => {
      const next = {
        ...prev,
        properties: [
          ...prev.properties,
          {
            property_type: '',
            price: undefined as unknown as number,
            price_on_ask: false,
            size_sqm: undefined as unknown as number,
            level: '',
            bedrooms: undefined as unknown as number,
            bathrooms: undefined as unknown as number,
            finished_status: '',
            installment_available: false,
            notes: '',
          },
        ],
      };
      return next;
    });
    setActivePropertyIdx(newIndex);
  };

  const removeProperty = (index: number) => {
    setFormData((prev) => {
      if (prev.properties.length === 1) return prev;
      return {
        ...prev,
        properties: prev.properties.filter((_, i) => i !== index),
      };
    });
    setActivePropertyIdx((prev) => {
      if (index < prev) return prev - 1;
      if (index === prev) return Math.max(0, prev - 1);
      return prev;
    });
  };

  const handleSubmit = async () => {
    try {
      if (!formData.title.trim()) {
        alert(t('building_title_required'));
        return;
      }
      if (!ownerPhone || !ownerPin) {
        alert(t('auth_required'));
        return;
      }

      const whatsappE164 = formData.whatsapp_number.trim()
        ? `${formData.whatsapp_country}${formData.whatsapp_number.replace(/\D/g, '')}`
        : undefined;
      const { whatsapp_country, whatsapp_number, ...rest } = formData;
      const properties = rest.properties.map((p: any) => {
        const { price_on_ask, ...prop } = p;
        return {
          ...prop,
          price: price_on_ask ? 0 : p.price,
          price_on_ask: !!price_on_ask,
        };
      });
      const payload = {
        ...rest,
        properties,
        ...(whatsappE164 ? { whatsapp_phone_e164: whatsappE164 } : {}),
        phone: ownerPhone,
        pin: ownerPin,
        location_id: location.id,
        mode: location.type,
        ...(location.type === 'map' 
          ? { lat: (position as [number, number])[0], lng: (position as [number, number])[1] }
          : { x_norm: (position as {x: number, y: number}).x, y_norm: (position as {x: number, y: number}).y }
        )
      };
      const res = await axios.post('/api/pins', payload);
      const status = res?.data?.status;
      if (status === 'active') alert(t('pin_created_active'));
      else if (status === 'pending') alert(t('pin_created_pending'));
      else alert(t('pin_created_pending'));
      onSuccess();
    } catch (err: any) {
      alert(err.response?.data?.error || 'Error creating pin');
    }
  };

  const hasValidTitle = formData.title.trim().length > 0;
  const arePropertiesValid = hasValidTitle && formData.properties.every(p => {
    const priceOk = p.price_on_ask || (typeof p.price === 'number' && Number.isFinite(p.price) && p.price >= 0);
    const sizeOk = typeof p.size_sqm === 'number' && Number.isFinite(p.size_sqm) && p.size_sqm > 0;
    const levelOk = typeof p.level === 'string' && p.level.trim().length > 0;
    const bedroomsOk = typeof p.bedrooms === 'number' && Number.isFinite(p.bedrooms) && p.bedrooms >= 0;
    const finishedOk = typeof p.finished_status === 'string' && p.finished_status.trim().length > 0;
    return Boolean(p.property_type) && priceOk && sizeOk && levelOk && bedroomsOk && finishedOk;
  });

  return (
    <div className="fixed inset-0 z-[3000] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-brutal-black/60 backdrop-blur-sm" onClick={onClose} />
      
      <div className="relative bg-brutal-white border-2 border-brutal-black shadow-brutal-lg w-full max-w-2xl max-h-[90vh] flex flex-col">
        <div className="p-6 border-b-2 border-brutal-black bg-brutal-green flex justify-between items-center">
          <h2 className="text-xl font-black uppercase tracking-tight flex items-center gap-2">
            <MapPin /> {t('add_pin')}
          </h2>
          <button onClick={onClose} className="p-1 border-2 border-brutal-black bg-brutal-white shadow-brutal-sm">
            <X size={24} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-8">
          <div className="space-y-8">
            <h3 className="text-xl font-black border-b-2 border-brutal-black pb-2 flex items-center gap-2">
              <Building size={20} /> {t('properties')}
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="block font-bold mb-1">{t('developer_name')} ({t('optional')})</label>
                <input
                  type="text"
                  className="brutal-input w-full"
                  placeholder={t('developer_name')}
                  value={formData.developer_name}
                  onChange={e => setFormData({...formData, developer_name: e.target.value})}
                />
              </div>
              <div>
                <label className="block font-bold mb-1">{t('building_title')} *</label>
                <input
                  type="text"
                  className="brutal-input w-full"
                  placeholder={t('building_title')}
                  value={formData.title}
                  onChange={e => setFormData({...formData, title: e.target.value})}
                  required
                />
              </div>
            </div>
            <div>
              <label className="block font-bold mb-1">{t('whatsapp_number_optional')}</label>
              {/* Force LTR so country dropdown stays on the left even in Arabic/RTL */}
              <div className="flex gap-2" dir="ltr">
                <select
                  className="brutal-input flex-shrink-0 w-[120px] bg-brutal-white"
                  value={formData.whatsapp_country}
                  onChange={e => setFormData({ ...formData, whatsapp_country: e.target.value })}
                >
                  {COUNTRY_PHONE_OPTIONS.map((o) => (
                    <option key={o.code} value={o.code}>{o.flag} {o.code}</option>
                  ))}
                </select>
                <input
                  type="tel"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  dir="ltr"
                  className="brutal-input flex-1 min-w-0"
                  placeholder={t('whatsapp_placeholder')}
                  value={formData.whatsapp_number}
                  onChange={e =>
                    setFormData({
                      ...formData,
                      // Keep only ASCII digits (English numbers)
                      whatsapp_number: e.target.value.replace(/[^0-9]/g, '').slice(0, 15),
                    })
                  }
                />
              </div>
            </div>

            <div className="flex justify-between items-center border-b-2 border-brutal-black pb-2">
              <span className="text-sm font-bold uppercase text-brutal-black/70">{t('available_properties')}</span>
              <button onClick={addProperty} className="brutal-btn bg-brutal-blue text-xs flex items-center gap-1">
                <Plus size={16} /> Add Property
              </button>
            </div>

            {!ownerPhone || !ownerPin ? (
                <div className="brutal-card bg-brutal-yellow">
                  <p className="font-black">{t('auth_required')}</p>
                  <p className="font-bold text-sm text-brutal-black/70">Close this modal and click “Add Pin” again to authenticate.</p>
                </div>
              ) : null}

              {formData.properties.length > 1 && (
                <div className="flex gap-2 overflow-x-auto pb-3 -mb-1">
                  {formData.properties.map((p, idx) => {
                    const selected = idx === activePropertyIdx;
                    const label = p.property_type ? t(p.property_type) : `${t('unit')} ${idx + 1}`;
                    return (
                      <div key={idx} className="flex items-stretch flex-shrink-0">
                        <button
                          type="button"
                          onClick={() => setActivePropertyIdx(idx)}
                          className={`px-3 py-2 text-xs font-black uppercase border-2 border-brutal-black shadow-brutal-sm whitespace-nowrap ${
                            selected ? 'bg-brutal-yellow' : 'bg-brutal-white hover:bg-brutal-cream'
                          }`}
                        >
                          {label}
                        </button>
                        <button
                          type="button"
                          onClick={() => removeProperty(idx)}
                          className="ml-2 px-2 py-2 border-2 border-brutal-black bg-red-500 text-brutal-white shadow-brutal-sm hover:opacity-90"
                          aria-label="Remove property"
                          title="Remove property"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {formData.properties.map((prop, idx) => (
                idx !== activePropertyIdx ? null : (
                <div key={idx} className="p-6 border-2 border-brutal-black bg-brutal-cream relative shadow-brutal-sm">
                  {formData.properties.length > 1 && (
                    <div className="absolute -top-3 -right-3 bg-brutal-black text-brutal-white px-2 py-1 border-2 border-brutal-black shadow-brutal-sm text-xs font-black">
                      {t('unit')} {idx + 1}
                    </div>
                  )}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-bold mb-1">{t('property_type')}</label>
                      <select
                        className="brutal-input w-full text-sm bg-brutal-white"
                        value={prop.property_type}
                        onChange={e => handlePropertyChange(idx, 'property_type', e.target.value as typeof prop.property_type)}
                      >
                        <option value="" disabled>{t('select')}</option>
                        {(['land', 'apartment', 'duplex', 'villa', 'penthouse', 'other'] as const).map(type => (
                          <option key={type} value={type}>{t(type)}</option>
                        ))}
                      </select>
                    </div>
                    {Boolean(prop.property_type) && (
                      <div>
                        <label className="block text-xs font-bold mb-1">{t('price')}</label>
                        {prop.price_on_ask ? (
                          <div className="text-sm font-bold text-brutal-black/80 py-2 border-2 border-brutal-black bg-brutal-white px-3 py-2 rounded-none">
                            {t('price_on_ask')}
                          </div>
                        ) : (
                          <input
                            type="number"
                            min={0}
                            required={!prop.price_on_ask}
                            className="brutal-input w-full text-sm"
                            placeholder={t('price')}
                            value={Number.isFinite(prop.price) ? prop.price : ''}
                            onChange={e => handlePropertyChange(idx, 'price', e.target.value === '' ? undefined : parseInt(e.target.value, 10))}
                          />
                        )}
                        <div className="flex items-center gap-2 mt-2">
                          <input
                            type="checkbox"
                            id={`price-on-ask-${idx}`}
                            checked={!!prop.price_on_ask}
                            onChange={e => {
                              const onAsk = e.target.checked;
                              handlePropertyChange(idx, 'price_on_ask', onAsk);
                              if (onAsk) handlePropertyChange(idx, 'price', undefined);
                            }}
                            className="w-5 h-5 border-2 border-black appearance-none checked:bg-brutal-green relative after:content-['✓'] after:absolute after:hidden checked:after:block after:left-1 after:top-0 after:text-xs after:font-bold cursor-pointer"
                          />
                          <label htmlFor={`price-on-ask-${idx}`} className="text-xs font-bold cursor-pointer select-none">{t('price_on_ask')}</label>
                        </div>
                      </div>
                    )}

                    {(prop.price_on_ask || (typeof prop.price === 'number' && Number.isFinite(prop.price) && prop.price >= 0)) && (
                      <div>
                        <label className="block text-xs font-bold mb-1">{t('size')}</label>
                        <input
                          type="number"
                          min={1}
                          required
                          className="brutal-input w-full text-sm"
                          value={Number.isFinite(prop.size_sqm) ? prop.size_sqm : ''}
                          onChange={e => handlePropertyChange(idx, 'size_sqm', e.target.value === '' ? undefined : parseFloat(e.target.value))}
                        />
                      </div>
                    )}

                    {(typeof prop.size_sqm === 'number' && Number.isFinite(prop.size_sqm) && prop.size_sqm > 0) && (
                      <div>
                        <label className="block text-xs font-bold mb-1">{t('level')}</label>
                        <select
                          className="brutal-input w-full text-sm bg-brutal-white"
                          value={prop.level}
                          onChange={e => handlePropertyChange(idx, 'level', e.target.value)}
                          required
                        >
                          <option value="" disabled>{t('select')}</option>
                          {[0, 1, 2, 3, 4, 5].map(n => (
                            <option key={n} value={String(n)}>{t(`level_${n}`)}</option>
                          ))}
                        </select>
                      </div>
                    )}

                    {(typeof prop.level === 'string' && prop.level.trim().length > 0) && (
                      <div>
                        <label className="block text-xs font-bold mb-1">{t('bedrooms')}</label>
                        <select
                          className="brutal-input w-full text-sm bg-brutal-white"
                          value={Number.isFinite(prop.bedrooms) ? String(prop.bedrooms) : ''}
                          onChange={e => handlePropertyChange(idx, 'bedrooms', e.target.value === '' ? undefined : parseInt(e.target.value, 10))}
                          required
                        >
                          <option value="" disabled>{t('select')}</option>
                          {Array.from({ length: 11 }, (_, n) => (
                            <option key={n} value={String(n)}>{n}</option>
                          ))}
                        </select>
                      </div>
                    )}

                    {(typeof prop.bedrooms === 'number' && Number.isFinite(prop.bedrooms) && prop.bedrooms >= 0) && (
                      <div>
                        <label className="block text-xs font-bold mb-1">{t('finished_status')}</label>
                        <select
                          className="brutal-input w-full text-sm bg-brutal-white"
                          value={prop.finished_status}
                          onChange={e => handlePropertyChange(idx, 'finished_status', e.target.value)}
                          required
                        >
                          <option value="" disabled>{t('select')}</option>
                          <option value="not_finished">{t('not_finished')}</option>
                          <option value="half_finished">{t('half_finished')}</option>
                          <option value="three_quarter_finished">{t('three_quarter_finished')}</option>
                          <option value="super_lux">{t('super_lux')}</option>
                          <option value="ultra_super_lux">{t('ultra_super_lux')}</option>
                        </select>
                      </div>
                    )}
                  </div>
                  <div className="mt-4 flex items-center gap-3">
                    <input
                      type="checkbox"
                      id={`inst-${idx}`}
                      checked={prop.installment_available}
                      onChange={e => handlePropertyChange(idx, 'installment_available', e.target.checked)}
                      className="w-5 h-5 border-2 border-black appearance-none checked:bg-brutal-green relative after:content-['✓'] after:absolute after:hidden checked:after:block after:left-1 after:top-0 after:text-xs after:font-bold"
                    />
                    <label htmlFor={`inst-${idx}`} className="text-sm font-bold">{t('installment')}</label>
                  </div>
                  <div className="mt-4">
                    <label className="block text-xs font-bold mb-1">{t('offers_and_features')}</label>
                    <textarea
                      className="brutal-input w-full text-sm min-h-[4rem]"
                      placeholder={t('offers_and_features')}
                      value={prop.notes || ''}
                      onChange={e => handlePropertyChange(idx, 'notes', e.target.value)}
                    />
                  </div>
                </div>
                )
              ))}
          </div>
        </div>

        <div className="p-6 border-t-2 border-brutal-black bg-brutal-cream flex justify-end">
          <button onClick={handleSubmit} disabled={!arePropertiesValid} className="brutal-btn bg-brutal-green disabled:opacity-50">
            {t('save')}
          </button>
        </div>
      </div>
    </div>
  );
};

export default AddPinModal;
