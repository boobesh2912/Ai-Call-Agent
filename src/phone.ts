/**
 * Normalise a phone number to E.164. Bare 10-digit numbers (and 0-prefixed 11-digit)
 * are treated as Indian. Returns null when the number is not valid.
 */
export function toE164(input: string): string | null {
  const raw = input.trim();
  const plus = raw.startsWith("+") || raw.startsWith("00");
  let digits = raw.replace(/\D/g, "");
  if (raw.startsWith("00")) digits = digits.slice(2);

  let e164: string;
  if (plus) {
    e164 = "+" + digits;
  } else if (digits.length === 10) {
    e164 = "+91" + digits;
  } else if (digits.length === 11 && digits.startsWith("0")) {
    e164 = "+91" + digits.slice(1);
  } else if (digits.length === 12 && digits.startsWith("91")) {
    e164 = "+" + digits;
  } else {
    return null;
  }

  if (!/^\+[1-9]\d{7,14}$/.test(e164)) return null;
  if (e164.startsWith("+91")) {
    const national = e164.slice(3);
    // Indian numbers are 10 digits; mobiles start 6-9, landlines start 2-5 (STD code).
    if (!/^[2-9]\d{9}$/.test(national)) return null;
  }
  return e164;
}

/** "+919876543210" -> "+91 98•••••210" for lists and logs. */
export function maskPhone(e164: string): string {
  if (e164.length < 8) return e164;
  const cc = e164.startsWith("+91") ? "+91 " : e164.slice(0, 3) + " ";
  const rest = e164.slice(cc.trim().length);
  return cc + rest.slice(0, 2) + "•".repeat(Math.max(rest.length - 5, 0)) + rest.slice(-3);
}
