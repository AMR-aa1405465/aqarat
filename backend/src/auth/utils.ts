import { parsePhoneNumberWithError } from 'libphonenumber-js';

export function normalizePhone(phone: string): string | null {
  try {
    const phoneNumber = parsePhoneNumberWithError(phone);
    return phoneNumber.format('E.164');
  } catch (error) {
    return null;
  }
}

export function getOwnerSecret(phone: string, pin: string): string {
  return `${phone}:${pin}`;
}
