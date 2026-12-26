// Picks the visitor's country from their IP address (see api/geo.js).
// It is only a guess (VPNs, travel), so a country the student chose always wins.
import { studentAPI } from '../api/api';
import { COUNTRIES } from './countries';

const CACHE_KEY = 'detectedCountry';
const choiceKey = (byuId) => `countryChoice:${byuId}`;

let pending = null;

/** 'GH' | 'NG' | null. Null means unknown or a country Knektpay does not serve. Never throws. */
export function detectCountry() {
  const cached = sessionStorage.getItem(CACHE_KEY);
  if (cached) return Promise.resolve(cached);
  if (!pending) {
    // Do not hold up the page if the lookup is slow
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    pending = fetch('/api/geo', { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        const code = String(data?.country || '').toUpperCase();
        if (!COUNTRIES[code]) return null;
        sessionStorage.setItem(CACHE_KEY, code);
        return code;
      })
      .catch(() => null)
      .finally(() => { clearTimeout(timer); pending = null; });
  }
  return pending;
}

/** Remember that this student picked their country, so it is never switched for them again */
export const rememberCountryChoice = (byuId) => localStorage.setItem(choiceKey(byuId), '1');

/**
 * Move a signed-in student to the country they are in. Returns the updated student, or null if
 * nothing changed. Left alone when: they chose a country themselves, an admin is viewing the
 * account, a request is waiting for payment, or that country cannot pay yet.
 */
export async function matchStudentCountry(student, requests = []) {
  if (!student?.byuId || sessionStorage.getItem('adminKey')) return null;
  if (localStorage.getItem(choiceKey(student.byuId))) return null;
  // Same rule as the server: a request already priced in one currency keeps its country
  const waiting = requests.some((r) =>
    ['pending', 'assigned'].includes(r.status) && ['unpaid', 'pending'].includes(r.paymentStatus));
  if (waiting) return null;

  const code = await detectCountry();
  if (!code || COUNTRIES[code].comingSoon || code === (student.countryCode || 'GH')) return null;
  try {
    const res = await studentAPI.updateCountry(code, student.byuId);
    return res.student || null;
  } catch {
    return null;
  }
}
