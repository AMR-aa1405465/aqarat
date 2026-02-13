import { parsePhoneNumberWithError } from 'libphonenumber-js';
export function normalizePhone(phone) {
    try {
        const phoneNumber = parsePhoneNumberWithError(phone);
        return phoneNumber.format('E.164');
    }
    catch (error) {
        return null;
    }
}
export function getOwnerSecret(phone, pin) {
    return `${phone}:${pin}`;
}
