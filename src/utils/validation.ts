export function validateRequiredText(value: string, minLen = 2): boolean {
  return value.trim().length >= minLen;
}

export function validateIndianPhone(phone: string): boolean {
  return /^[6-9][0-9]{9}$/.test(phone.trim());
}

export function validateUsername(username: string): boolean {
  return /^[a-zA-Z0-9_.]{4,24}$/.test(username.trim());
}

export function validatePassword(password: string): boolean {
  return password.length >= 6;
}

export function validateUpiId(upiId: string): boolean {
  return /^[a-zA-Z0-9._-]{2,200}@[a-zA-Z0-9]{2,64}$/.test(upiId.trim());
}

export function validateOptionalFssai(fssai: string): boolean {
  const clean = fssai.trim();
  if (!clean) return true;
  return /^[0-9]{14}$/.test(clean);
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateOptionalEmail(email: string): boolean {
  const clean = email.trim();
  if (!clean) return true;
  return EMAIL_REGEX.test(clean);
}

export function validateRequiredEmail(email: string): boolean {
  return EMAIL_REGEX.test(email.trim());
}

export function validateOtpCode(code: string): boolean {
  return /^[0-9]{6}$/.test(code.trim());
}

export function validatePincode(pin: string): boolean {
  return /^[1-9][0-9]{5}$/.test(pin.trim());
}

export function parseAndValidatePincodes(raw: string): { valid: boolean; pincodes: string[] } {
  const parts = raw
    .split(/[,\s]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return { valid: false, pincodes: [] };
  const unique = Array.from(new Set(parts));
  const allValid = unique.every((p) => validatePincode(p));
  return { valid: allValid, pincodes: unique };
}

export function validateMilkRate(raw: string): { valid: boolean; value: number } {
  const n = Number(raw.trim());
  if (!Number.isFinite(n) || n < 10 || n > 500) return { valid: false, value: 0 };
  return { valid: true, value: Math.round(n) };
}

export function validateDailyLitres(raw: string): { valid: boolean; value: number } {
  const n = Number(raw.trim());
  if (!Number.isFinite(n) || n < 0.25 || n > 50) return { valid: false, value: 0 };
  return { valid: true, value: Number(n.toFixed(2)) };
}
