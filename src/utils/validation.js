// Indian 10-digit phone number validation
export function isValidPhone(phone) {
  if (!phone) return true; // Empty is allowed (only validate when provided)
  const digits = String(phone).replace(/\D/g, '');
  return digits.length === 10;
}

export function getPhoneError(phone, required = false) {
  if (!phone || !phone.trim()) {
    return required ? 'Phone number is required.' : '';
  }
  if (!isValidPhone(phone)) {
    return 'Phone number must be exactly 10 digits.';
  }
  return '';
}

// Strip all non-digits, cap at 10 chars — useful for onChange
export function sanitizePhoneInput(value) {
  return String(value || '').replace(/\D/g, '').slice(0, 10);
}
