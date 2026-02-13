/** Country code options for phone inputs. Default: Egypt (+20). */
export type CountryPhoneOption = { code: string; flag: string; name: string };

export const COUNTRY_PHONE_OPTIONS: CountryPhoneOption[] = [
  { code: '+20', flag: '🇪🇬', name: 'Egypt' },
  { code: '+974', flag: '🇶🇦', name: 'Qatar' },
  { code: '+971', flag: '🇦🇪', name: 'UAE' },
  { code: '+966', flag: '🇸🇦', name: 'Saudi Arabia' },
  { code: '+965', flag: '🇰🇼', name: 'Kuwait' },
  { code: '+973', flag: '🇧🇭', name: 'Bahrain' },
  { code: '+968', flag: '🇴🇲', name: 'Oman' },
  { code: '+962', flag: '🇯🇴', name: 'Jordan' },
  { code: '+961', flag: '🇱🇧', name: 'Lebanon' },
  { code: '+1', flag: '🇺🇸', name: 'US/Canada' },
  { code: '+44', flag: '🇬🇧', name: 'UK' },
];

export const DEFAULT_COUNTRY_CODE = '+20';

/** Format E.164 for display: "🇪🇬 +20 01043546534". Uses COUNTRY_PHONE_OPTIONS to resolve flag + code. */
export function formatPhoneE164Display(e164: string): string {
  const raw = (e164 || '').trim();
  if (!raw) return '';
  const digits = raw.replace(/\D/g, '');
  const withPlus = raw.startsWith('+') ? `+${digits}` : digits;
  if (!withPlus || withPlus === '+') return raw;
  const codeDigits = withPlus.slice(1);
  // Match longest country code first (e.g. +971 before +97)
  const sorted = [...COUNTRY_PHONE_OPTIONS].sort((a, b) => (b.code.length - a.code.length));
  const option = sorted.find((o) => {
    const oDigits = o.code.replace(/\D/g, '');
    return codeDigits.startsWith(oDigits);
  });
  if (!option) return raw;
  const codeDigitsOnly = option.code.replace(/\D/g, '');
  const national = codeDigits.slice(codeDigitsOnly.length).replace(/\s/g, '');
  return `${option.flag} ${option.code} ${national}`.trim();
}
