import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { X, Lock, Phone } from 'lucide-react';
import { COUNTRY_PHONE_OPTIONS, DEFAULT_COUNTRY_CODE } from '../utils/countryPhone';

const OWNER_PHONE_KEY = 'aqarat_owner_phone';
const OWNER_PIN_SESSION_KEY = 'aqarat_owner_pin_session';

export default function OwnerAuthModal({ onClose, onSuccess }: { onClose: () => void; onSuccess: () => void }) {
  const { t } = useTranslation();
  const [countryCode, setCountryCode] = useState(DEFAULT_COUNTRY_CODE);
  const [localNumber, setLocalNumber] = useState('');
  const [pin, setPin] = useState('');

  const phoneE164 = useMemo(() => {
    const digits = localNumber.replace(/[^\d]/g, '');
    return `${countryCode}${digits}`;
  }, [countryCode, localNumber]);

  const canContinue = phoneE164.length >= 6 && /^\d{4}$/.test(pin);

  return (
    <div className="fixed inset-0 z-[3500] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-brutal-black/60 backdrop-blur-sm" onClick={onClose} />

      <div className="relative bg-brutal-white border-2 border-brutal-black shadow-brutal-lg w-full max-w-lg flex flex-col">
        <div className="p-6 border-b-2 border-brutal-black bg-brutal-yellow flex justify-between items-center">
          <h2 className="text-xl font-black uppercase tracking-tight flex items-center gap-2">
            <Lock /> {t('auth_required')}
          </h2>
          <button onClick={onClose} className="p-1 border-2 border-brutal-black bg-brutal-white shadow-brutal-sm">
            <X size={24} />
          </button>
        </div>

        <div className="p-8 space-y-6">
          <p className="font-bold text-brutal-black/80">
            {t('auth_required')} — {t('phone')} + {t('pin_code')}
          </p>

          <div>
            <label className="block font-bold mb-2 flex items-center gap-2">
              <Phone size={18} /> {t('phone')}
            </label>
            {/* LTR so country code and number display like English in Arabic/RTL */}
            <div className="flex gap-2" dir="ltr">
              <select
                className="brutal-input flex-shrink-0 w-[120px] bg-brutal-white"
                value={countryCode}
                onChange={e => setCountryCode(e.target.value)}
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
                dir="ltr"
                placeholder="1234567890"
                className="brutal-input flex-1 min-w-0"
                value={localNumber}
                onChange={e => setLocalNumber(e.target.value.replace(/\D/g, '').slice(0, 15))}
              />
            </div>
          </div>

          <div>
            <label className="block font-bold mb-2 flex items-center gap-2">
              <Lock size={18} /> {t('pin_code')}
            </label>
            <input
              type="password"
              inputMode="numeric"
              maxLength={4}
              placeholder="4 digits"
              className="brutal-input w-full"
              value={pin}
              onChange={e => setPin(e.target.value.replace(/[^\d]/g, '').slice(0, 4))}
            />
          </div>
        </div>

        <div className="p-6 border-t-2 border-brutal-black bg-brutal-cream flex justify-end gap-3">
          <button onClick={onClose} className="brutal-btn bg-brutal-cream">
            {t('cancel')}
          </button>
          <button
            className="brutal-btn bg-brutal-green disabled:opacity-50"
            disabled={!canContinue}
            onClick={() => {
              localStorage.setItem(OWNER_PHONE_KEY, phoneE164);
              sessionStorage.setItem(OWNER_PIN_SESSION_KEY, pin);
              onSuccess();
            }}
          >
            {t('save')}
          </button>
        </div>
      </div>
    </div>
  );
}

