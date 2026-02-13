import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import { Plus, Phone, X, Briefcase, User, Search } from 'lucide-react';
import { COUNTRY_PHONE_OPTIONS, DEFAULT_COUNTRY_CODE, formatPhoneE164Display } from '../utils/countryPhone';

type Lawyer = {
  id: number;
  name: string;
  phone_e164: string;
  office_number: string | null;
  extension?: string | null;
  created_at?: string;
  updated_at?: string;
};

const LawyersPage = () => {
  const { t, i18n } = useTranslation();
  const [lawyers, setLawyers] = useState<Lawyer[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: '',
    countryCode: DEFAULT_COUNTRY_CODE,
    phone: '',
    office_number: '',
    extension: '',
    pin: '',
  });
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const fetchLawyers = () => {
    setLoading(true);
    axios
      .get('/api/lawyers')
      .then((res) => setLawyers(res.data))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchLawyers();
  }, []);

  const filteredLawyers = lawyers.filter((l) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.trim().toLowerCase();
    const name = (l.name || '').toLowerCase();
    const phone = (l.phone_e164 || '').replace(/\D/g, '');
    const qDigits = q.replace(/\D/g, '');
    const office = (l.office_number || '').toLowerCase();
    const ext = (l.extension || '').toLowerCase();
    return (
      name.includes(q) ||
      (qDigits.length >= 2 && phone.includes(qDigits)) ||
      office.includes(q) ||
      ext.includes(q)
    );
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const digits = form.phone.replace(/[^0-9]/g, '');
    const phone_e164 = `${form.countryCode.replace(/\D/g, '')}${digits}`;
    if (form.name.trim().length === 0) {
      setError('Name is required');
      return;
    }
    if (phone_e164.length < 8) {
      setError('Phone number is required');
      return;
    }
    if (!/^[0-9]{8}$/.test(form.pin)) {
      setError('PIN must be exactly 8 digits');
      return;
    }
    setSaving(true);
    try {
      await axios.post('/api/lawyers', {
        name: form.name.trim(),
        phone_e164: phone_e164.startsWith('+') ? phone_e164 : `+${phone_e164}`,
        office_number: form.office_number.trim() || null,
        extension: form.extension.trim() || null,
        pin: form.pin,
      });
      setShowModal(false);
      setForm({ name: '', countryCode: DEFAULT_COUNTRY_CODE, phone: '', office_number: '', extension: '', pin: '' });
      fetchLawyers();
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to add lawyer');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-6">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 border-b-2 border-brutal-black pb-3">
          <h1 className="text-2xl font-black uppercase tracking-tight flex items-center gap-2 flex-shrink-0">
            <Briefcase size={28} /> {t('lawyers_title')}
          </h1>
          <div className="relative flex-1 min-w-0">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-brutal-black/60 pointer-events-none" aria-hidden />
            <input
              type="search"
              placeholder={t('search')}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="brutal-input w-full pl-10 pr-3 py-2"
              aria-label={t('search')}
            />
          </div>
          <button
            type="button"
            onClick={() => { setShowModal(true); setError(null); }}
            className="brutal-btn bg-brutal-green flex items-center gap-2 flex-shrink-0"
          >
            <Plus size={20} /> {t('add_lawyer')}
          </button>
        </div>

        {loading ? (
          <div className="brutal-card bg-brutal-cream">
            <p className="font-bold">{t('loading')}</p>
          </div>
        ) : lawyers.length === 0 ? (
          <div className="brutal-card bg-brutal-cream text-center py-12">
            <p className="font-bold text-brutal-black/70">{t('lawyers_title')}</p>
            <p className="text-sm mt-2 opacity-80">{t('no_lawyers_yet')}</p>
            <button
              type="button"
              onClick={() => setShowModal(true)}
              className="brutal-btn bg-brutal-yellow mt-4"
            >
              {t('add_lawyer')}
            </button>
          </div>
        ) : filteredLawyers.length === 0 ? (
          <div className="brutal-card bg-brutal-cream text-center py-8">
            <p className="font-bold text-brutal-black/70">{t('search_no_results')}</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {filteredLawyers.map((l) => (
              <div key={l.id} className="brutal-card bg-brutal-cream flex flex-col p-4 min-h-[180px]">
                <div className="flex items-center gap-3 mb-3">
                  <div className="w-12 h-12 border-2 border-brutal-black bg-brutal-yellow flex items-center justify-center flex-shrink-0">
                    <User size={24} />
                  </div>
                  <p className="font-black text-lg truncate">{l.name}</p>
                </div>
                <div className="flex-1 min-w-0 space-y-1">
                  <p className="text-sm font-mono font-bold dir-ltr" dir="ltr">{formatPhoneE164Display(l.phone_e164)}</p>
                  {l.extension != null && l.extension !== '' && (
                    <p className="text-sm font-mono font-bold text-brutal-black/80 dir-ltr" dir="ltr">
                      {t('lawyer_extension')}: {l.extension}
                    </p>
                  )}
                  {l.office_number && (
                    <p className="text-sm font-bold text-brutal-black/80 flex items-center gap-1">
                      <Briefcase size={14} /> {l.office_number}
                    </p>
                  )}
                </div>
                <a
                  href={`tel:${l.phone_e164}`}
                  className="brutal-btn bg-brutal-blue flex items-center justify-center gap-2 mt-3 w-full"
                >
                  <Phone size={18} /> {t('phone')}
                </a>
              </div>
            ))}
          </div>
        )}
      </div>

      {showModal && (
        <div className="fixed inset-0 z-[2000] flex items-center justify-center p-4 bg-brutal-black/50" onClick={() => !saving && setShowModal(false)}>
          <div
            className="brutal-card bg-brutal-white w-full max-w-md shadow-brutal-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-center border-b-2 border-brutal-black pb-3 mb-4">
              <h2 className="text-xl font-black uppercase">{t('add_lawyer')}</h2>
              <button
                type="button"
                onClick={() => !saving && setShowModal(false)}
                className="p-1 border-2 border-brutal-black bg-brutal-cream"
              >
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-bold uppercase mb-1">{t('lawyer_name')}</label>
                <input
                  type="text"
                  className="brutal-input w-full"
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  required
                />
              </div>
              <div dir="ltr">
                <label className="block text-sm font-bold uppercase mb-1">{t('lawyer_phone')}</label>
                <div className="flex gap-2">
                  <select
                    className="brutal-input flex-shrink-0 w-[120px] bg-brutal-white"
                    value={form.countryCode}
                    onChange={(e) => setForm((f) => ({ ...f, countryCode: e.target.value }))}
                  >
                    {COUNTRY_PHONE_OPTIONS.map((o) => (
                      <option key={o.code} value={o.code}>{o.flag} {o.code}</option>
                    ))}
                  </select>
                  <input
                    type="tel"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    className="brutal-input flex-1 min-w-0"
                    value={form.phone}
                    onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value.replace(/[^0-9]/g, '').slice(0, 15) }))}
                    required
                  />
                </div>
              </div>
              <div>
                <label className="block text-sm font-bold uppercase mb-1">{t('lawyer_office_number')}</label>
                <input
                  type="text"
                  className="brutal-input w-full"
                  value={form.office_number}
                  onChange={(e) => setForm((f) => ({ ...f, office_number: e.target.value }))}
                />
              </div>
              <div dir="ltr">
                <label className="block text-sm font-bold uppercase mb-1">{t('lawyer_extension')} ({t('optional')})</label>
                <input
                  type="text"
                  className="brutal-input w-full font-mono"
                  placeholder="e.g. 123"
                  value={form.extension}
                  onChange={(e) => setForm((f) => ({ ...f, extension: e.target.value }))}
                />
              </div>
              <div dir="ltr">
                <label className="block text-sm font-bold uppercase mb-1">{t('lawyer_pin')}</label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={8}
                  className="brutal-input w-full font-mono"
                  placeholder="00000000"
                  value={form.pin}
                  onChange={(e) => setForm((f) => ({ ...f, pin: e.target.value.replace(/[^0-9]/g, '').slice(0, 8) }))}
                  required
                />
              </div>
              {error && (
                <p className="text-sm font-bold text-red-600 border-2 border-red-500 bg-red-50 p-2">{error}</p>
              )}
              <div className="flex gap-2 justify-end pt-2">
                <button type="button" onClick={() => setShowModal(false)} className="brutal-btn bg-brutal-cream" disabled={saving}>
                  {t('cancel')}
                </button>
                <button type="submit" className="brutal-btn bg-brutal-green" disabled={saving}>
                  {saving ? t('loading') : t('save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default LawyersPage;
