import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import { X, Phone, Lock, Trash2, Edit2 } from 'lucide-react';
import { COUNTRY_PHONE_OPTIONS, DEFAULT_COUNTRY_CODE } from '../utils/countryPhone';

interface PinDetailsProps {
  pinId: number;
  onClose: () => void;
  onEdit: () => void;
}

/** Format E.164 for WhatsApp link: +97412345678 → 97412345678 */
function whatsappNumber(e164: string): string {
  return String(e164).replace(/\D/g, '');
}

/** Normalize to Western (English) digits only for display and tel: links */
function toEnglishDigits(value: string): string {
  if (!value || typeof value !== 'string') return '';
  return value
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0))
    .replace(/[^\d+]/g, '');
}

const PinDetails = ({ pinId, onClose, onEdit }: PinDetailsProps) => {
  const { t, i18n } = useTranslation();
  const [pin, setPin] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [showAuth, setShowAuth] = useState(false);
  const [authForm, setAuthForm] = useState({
    countryCode: DEFAULT_COUNTRY_CODE,
    localNumber: '',
    pin: '',
  });
  const [ownerToken, setOwnerToken] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    axios.get(`/api/pins/${pinId}`).then(res => {
      setPin(res.data);
      setLoading(false);
    });
  }, [pinId]);

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    const digits = authForm.localNumber.replace(/\D/g, '');
    const phone = `${authForm.countryCode}${digits}`;
    if (phone.length < 8 || authForm.pin.length !== 4) {
      setAuthError(t('auth_failed'));
      return;
    }
    try {
      const res = await axios.post(`/api/pins/${pinId}/owner-auth`, {
        phone,
        pin: authForm.pin,
      });
      setOwnerToken(res.data.token);
      setShowAuth(false);
      setAuthForm({ countryCode: DEFAULT_COUNTRY_CODE, localNumber: '', pin: '' });
    } catch (err) {
      setAuthError(t('auth_failed'));
    }
  };

  const handleDelete = async () => {
    if (!window.confirm(t('confirm_delete'))) return;
    try {
      await axios.delete(`/api/pins/${pinId}`, {
        headers: { Authorization: `Bearer ${ownerToken}` }
      });
      onClose();
      window.location.reload();
    } catch (err) {
      alert('Error deleting pin');
    }
  };

  if (loading) return (
    <div className="fixed inset-y-0 right-0 w-full md:w-[450px] bg-brutal-white border-l-2 border-brutal-black z-[1500] p-8">
      <div className="animate-pulse flex flex-col gap-4">
        <div className="h-8 bg-brutal-gray w-3/4"></div>
        <div className="h-4 bg-brutal-gray w-1/2"></div>
        <div className="h-64 bg-brutal-gray w-full mt-4"></div>
      </div>
    </div>
  );

  return (
    <div className="fixed inset-y-0 right-0 w-full md:w-[450px] bg-brutal-white border-l-2 border-brutal-black z-[1500] flex flex-col shadow-[-6px_0px_0px_0px_rgba(10,10,10,1)]">
      <div className="p-6 border-b-2 border-brutal-black flex justify-between items-center bg-brutal-yellow">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold uppercase text-brutal-black/70">{t('building_title')}</p>
          <h2 className="text-xl font-black uppercase tracking-tight truncate">{pin.title || pin.developer_name}</h2>
          <p className="text-sm font-mono font-black uppercase tracking-wider mt-1 text-brutal-black/90">
            {pin.ad_number ? `${t('ad_code')}: ${pin.ad_number}` : '—'}
          </p>
        </div>
        <button onClick={onClose} className="p-1 border-2 border-brutal-black bg-brutal-white shadow-brutal-sm active:shadow-none active:translate-x-[1px] active:translate-y-[1px] flex-shrink-0 ml-2">
          <X size={24} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        <div>
          <p className="text-sm font-bold uppercase text-brutal-black/60">{t('developer')}</p>
          <p className="text-xl font-black">{pin.developer_name}</p>
        </div>

        {(pin.owner_phone_e164 || pin.whatsapp_phone_e164) && (
          <div className="space-y-2 flex flex-col items-end" dir="ltr">
            {/* Primary contact: WhatsApp number if set, otherwise owner phone — always in English digits */}
            {(() => {
              const displayNumber = pin.whatsapp_phone_e164 || pin.owner_phone_e164 || '';
              const englishNumber = toEnglishDigits(displayNumber) || displayNumber.replace(/\D/g, '');
              const telE164 = englishNumber.startsWith('+') ? englishNumber : `+${englishNumber}`;
              if (!telE164 || telE164 === '+') return null;
              return (
                <div className="flex items-center gap-2">
                  <Phone size={18} className="flex-shrink-0" />
                  <div>
                    <p className="text-xs font-bold uppercase text-brutal-black/60">{t('phone')}</p>
                    <a href={`tel:${telE164}`} className="font-bold font-mono text-brutal-black hover:underline">
                      {telE164}
                    </a>
                  </div>
                </div>
              );
            })()}
            {(pin.whatsapp_phone_e164 || pin.owner_phone_e164) && (
              <a
                href={`https://wa.me/${whatsappNumber(toEnglishDigits(pin.whatsapp_phone_e164 || pin.owner_phone_e164) || pin.whatsapp_phone_e164 || pin.owner_phone_e164)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2 border-2 border-brutal-black bg-[#25D366] text-brutal-black font-bold shadow-brutal-sm hover:bg-[#20BD5A] transition-colors"
              >
                <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>
                WhatsApp
              </a>
            )}
          </div>
        )}

        <div className="space-y-4">
          <h3 className="text-xl font-black uppercase border-b-2 border-brutal-black pb-1">{t('available_units')}</h3>
          {pin.properties.map((prop: any) => (
            <div key={prop.id} className="brutal-card bg-brutal-cream">
              <div className="flex justify-between items-start mb-2">
                <span className="bg-brutal-blue px-2 py-0.5 border-2 border-brutal-black text-xs font-black uppercase">
                  {t(prop.property_type)}
                </span>
                <span className="text-xl font-black">
                  {prop.price_on_ask || prop.price === 0
                    ? t('price_on_ask')
                    : `${prop.price.toLocaleString()} EGP`}
                </span>
              </div>
              <div className="grid grid-cols-1 gap-y-1 text-sm">
                <div className="flex items-center gap-1"><span className="font-bold">{t('bedrooms')}:</span> {prop.bedrooms}</div>
                <div className="flex items-center gap-1"><span className="font-bold">{t('size')}:</span> {prop.size_sqm}</div>
                <div className="flex items-center gap-1"><span className="font-bold">{t('level')}:</span> {/^[0-5]$/.test(String(prop.level)) ? t(`level_${prop.level}`) : prop.level}</div>
                <div className="flex items-center gap-1"><span className="font-bold">{t('finished_status')}:</span> {t(prop.finished_status)}</div>
                <div className="flex items-center gap-1 pt-1 border-t border-brutal-black/20">
                  <span className="font-bold">{prop.installment_available ? t('cash_and_installments') : t('cash_only')}</span>
                </div>
              </div>
              {prop.notes && (
                <div className="mt-3 pt-3 border-t-2 border-brutal-black/20">
                  <p className="text-xs font-bold uppercase text-brutal-black/60 mb-1">{t('offers_and_features')}</p>
                  <p className="text-sm font-medium whitespace-pre-wrap">{prop.notes}</p>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="p-6 border-t-2 border-brutal-black bg-brutal-cream flex gap-4">
        {ownerToken ? (
          <>
            <button onClick={onEdit} className="flex-1 brutal-btn bg-brutal-blue flex items-center justify-center gap-2">
              <Edit2 size={20} /> {t('save')}
            </button>
            <button onClick={handleDelete} className="brutal-btn bg-red-500 text-white">
              <Trash2 size={20} />
            </button>
          </>
        ) : (
          <button 
            onClick={() => setShowAuth(true)}
            className="w-full brutal-btn bg-brutal-cream hover:bg-brutal-yellow flex items-center justify-center gap-2"
          >
            <Lock size={20} /> {t('manage_pin')}
          </button>
        )}
      </div>

      {showAuth && (
        <div className="absolute inset-0 z-[1600] bg-brutal-white flex flex-col min-h-0">
          <div className="flex-shrink-0 p-6 border-b-2 border-brutal-black flex justify-between items-center bg-brutal-yellow">
            <h2 className="text-xl font-black uppercase tracking-tight">{t('auth_required')}</h2>
            <button
              type="button"
              onClick={() => {
                setShowAuth(false);
                setAuthError(null);
              }}
              className="p-1 border-2 border-brutal-black bg-brutal-white shadow-brutal-sm active:shadow-none active:translate-x-[1px] active:translate-y-[1px]"
              aria-label="Close"
            >
              <X size={24} />
            </button>
          </div>
          <form onSubmit={handleAuth} className="flex-1 flex flex-col min-h-0 overflow-auto">
            <div className="p-6 space-y-6 flex-1">
              <div dir="ltr">
                <label className="block font-black mb-2 flex items-center gap-2">
                  <Phone size={18} /> {t('phone')}
                </label>
                <div className="flex gap-2">
                  <select
                    className="brutal-input flex-shrink-0 w-[120px] bg-brutal-white"
                    value={authForm.countryCode}
                    onChange={e => setAuthForm({ ...authForm, countryCode: e.target.value })}
                    aria-label="Country"
                  >
                    {COUNTRY_PHONE_OPTIONS.map((o) => (
                      <option key={o.code} value={o.code}>
                        {o.flag} {o.code}
                      </option>
                    ))}
                  </select>
                  <input
                    type="tel"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    required
                    placeholder="1234567890"
                    className="brutal-input flex-1 min-w-0"
                    value={authForm.localNumber}
                    onChange={e => setAuthForm({ ...authForm, localNumber: e.target.value.replace(/[^0-9]/g, '').slice(0, 15) })}
                  />
                </div>
              </div>
              <div>
                <label className="block font-black mb-2 flex items-center gap-2">
                  <Lock size={18} /> {t('pin_code')}
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  required
                  maxLength={4}
                  placeholder="****"
                  className="brutal-input w-full"
                  value={authForm.pin}
                  onChange={e => setAuthForm({ ...authForm, pin: e.target.value.replace(/\D/g, '').slice(0, 4) })}
                />
              </div>
              {authError && (
                <p className="text-sm font-bold text-red-600 border-2 border-red-500 bg-red-50 p-2">
                  {authError}
                </p>
              )}
            </div>
            <div className="flex-shrink-0 p-6 border-t-2 border-brutal-black bg-brutal-cream">
              <button type="submit" className="w-full brutal-btn bg-brutal-yellow text-lg py-3">
                {t('login')}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default PinDetails;
