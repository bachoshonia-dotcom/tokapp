// Interface translations. Georgian is the source language: the Georgian text is the key,
// and each language file maps it to a translation. Missing entries fall back to Georgian.
import { useEffect, useState } from 'react';
import en from './en';
import ru from './ru';
import fr from './fr';
import sk from './sk';
import de from './de';

// Shown in this order everywhere languages are listed.
export const LANGUAGES = [
  { code: 'en', name: 'English', flag: '🇬🇧', locale: 'en-GB' },
  { code: 'de', name: 'Deutsch', flag: '🇩🇪', locale: 'de-DE' },
  { code: 'fr', name: 'Français', flag: '🇫🇷', locale: 'fr-FR' },
  { code: 'sk', name: 'Slovenčina', flag: '🇸🇰', locale: 'sk-SK' },
  { code: 'ru', name: 'Русский', flag: '🇷🇺', locale: 'ru-RU' },
  { code: 'ka', name: 'ქართული', flag: '🇬🇪', locale: 'ka-GE' },
];
const DICTS = { en, de, ru, fr, sk };
const CODES = LANGUAGES.map((l) => l.code);

function initial() {
  try {
    const saved = localStorage.getItem('tokapp_lang');
    if (CODES.includes(saved)) return saved;
  } catch { /* ignore */ }
  // first visit: English; people switch to their language themselves (it's remembered)
  return 'en';
}

let lang = initial();
const listeners = new Set();
if (typeof document !== 'undefined') document.documentElement.lang = lang;

export const getLang = () => lang;
export const langPicked = () => { try { return localStorage.getItem('tokapp_lang_picked') === '1'; } catch { return false; } };
export const locale = () => LANGUAGES.find((l) => l.code === lang)?.locale || 'ka-GE';

// picked = the person chose it themselves (not taken from their account)
export function setLang(code, { picked = true } = {}) {
  if (!CODES.includes(code)) return;
  try { if (picked) localStorage.setItem('tokapp_lang_picked', '1'); } catch { /* ignore */ }
  if (code === lang) return;
  lang = code;
  try { localStorage.setItem('tokapp_lang', code); } catch { /* ignore */ }
  document.documentElement.lang = code;
  listeners.forEach((l) => l(code));
}

// t('რას ფიქრობ, {name}?', { name }) → "What's on your mind, Nino?"
export function t(text, vars) {
  const tr = lang === 'ka' ? undefined : DICTS[lang]?.[text];
  let out = tr ?? text;
  if (vars) out = out.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? `{${k}}`));
  return out;
}

// Same Georgian word, different meaning: tc('conj', 'და') = "and", t('და') = "sister".
export function tc(ctx, text, vars) {
  const key = `${ctx}|${text}`;
  const tr = lang === 'ka' ? undefined : DICTS[lang]?.[key];
  return tr !== undefined ? (vars ? tr.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? `{${k}}`) : tr) : t(text, vars);
}

export function useLang() {
  const [l, setL] = useState(lang);
  useEffect(() => { listeners.add(setL); return () => listeners.delete(setL); }, []);
  return l;
}
