import { Alert, Platform } from 'react-native';

export const hh = (h: number) => String(h).padStart(2, '0') + ':00';
export const clock = (ms: number) => new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
export const km = (n: number) => n.toLocaleString('en-US');

export function ago(ms: number): string {
  const s = Math.max(1, Math.round((Date.now() - ms) / 1000));
  return s < 60 ? s + ' s' : s < 3600 ? Math.round(s / 60) + ' min' : s < 86400 ? Math.round(s / 3600) + ' h' : new Date(ms).toLocaleDateString('en-GB');
}

/** A message box that also works in the web preview. */
export function notify(title: string, msg?: string) {
  if (Platform.OS === 'web') { (globalThis as { alert?: (m: string) => void }).alert?.(title + (msg ? '\n' + msg : '')); return; }
  Alert.alert(title, msg);
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function b64bytes(s: string): number[] {
  const out: number[] = [];
  let buf = 0, bits = 0;
  for (const ch of s.replace(/[=\s]/g, '')) {
    const v = B64.indexOf(ch);
    if (v < 0) return [];
    buf = (buf << 6) | v; bits += 6;
    if (bits >= 8) { bits -= 8; out.push((buf >> bits) & 255); }
  }
  return out;
}
function utf8(b: number[]): string {
  let s = '';
  for (let i = 0; i < b.length;) {
    const c = b[i++];
    if (c < 128) s += String.fromCharCode(c);
    else if (c < 224) s += String.fromCharCode(((c & 31) << 6) | (b[i++] & 63));
    else if (c < 240) { s += String.fromCharCode(((c & 15) << 12) | ((b[i++] & 63) << 6) | (b[i++] & 63)); }
    else { const cp = ((c & 7) << 18) | ((b[i++] & 63) << 12) | ((b[i++] & 63) << 6) | (b[i++] & 63); s += String.fromCodePoint(cp); }
  }
  return s;
}

/** The QR code on a Saudi e-invoice holds the seller name (tag 1) and the VAT number (tag 2) as Base64 records. */
export function parseZatcaQr(text: string): { name: string; vat: string } | null {
  const b = b64bytes(text.trim());
  const o: Record<number, string> = {};
  for (let p = 0; p + 1 < b.length;) { const t = b[p], l = b[p + 1]; o[t] = utf8(b.slice(p + 2, p + 2 + l)); p += 2 + l; }
  return o[2] && /^3\d{13}3$/.test(o[2].trim()) ? { name: (o[1] ?? '').trim(), vat: o[2].trim() } : null;
}

export function greeting(t: (s: string) => string): string {
  const h = new Date().getHours();
  return t(h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening');
}
export const initials = (name: string) => name.split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
export function elapsed(from: number): string {
  const m = Math.max(0, Math.floor((Date.now() - from) / 60000));
  return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min';
}
