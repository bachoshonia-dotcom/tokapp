// Interface translations. Georgian is the source language: the Georgian text is the key,
// and each language file maps it to a translation. Missing entries fall back to Georgian.
import { useEffect, useState } from 'react';
import en from './en';
import ru from './ru';
import fr from './fr';
import sk from './sk';

export const LANGUAGES = [
  { code: 'ka', name: 'ქართული', flag: '🇬🇪', locale: 'ka-GE' },
  { code: 'en', name: 'English', flag: '🇬🇧', locale: 'en-GB' },
  { code: 'ru', name: 'Русский', flag: '🇷🇺', locale: 'ru-RU' },
  { code: 'fr', name: 'Français', flag: '🇫🇷', locale: 'fr-FR' },
  { code: 'sk', name: 'Slovenčina', flag: '🇸🇰', locale: 'sk-SK' },
];
const DICTS = { en, ru, fr, sk };
const CODES = LANGUAGES.map((l) => l.code);

function initial() {
  try {
    const saved = localStorage.getItem('tokapp_lang');
    if (CODES.includes(saved)) return saved;
  } catch { /* ignore */ }
  const nav = (navigator.languages || [navigator.language || 'ka']).map((l) => l.slice(0, 2).toLowerCase());
  return nav.find((l) => CODES.includes(l)) || 'ka';
}

let lang = initial();
const listeners = new Set();
if (typeof document !== 'undefined') document.documentElement.lang = lang;

export const getLang = () => lang;
export const locale = () => LANGUAGES.find((l) => l.code === lang)?.locale || 'ka-GE';

export function setLang(code) {
  if (!CODES.includes(code) || code === lang) return;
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
