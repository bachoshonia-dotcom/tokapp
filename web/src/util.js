import { locale, t } from './i18n';

// Labels are getters so they follow the current interface language.
const reaction = (emoji, label, color) => ({ emoji, color, get label() { return t(label); } });
export const REACTIONS = {
  like: reaction('👍', 'მოწონება', '#6d28d9'),
  love: reaction('❤️', 'მიყვარს', '#e11d48'),
  care: reaction('🤗', 'ზრუნვა', '#d97706'),
  haha: reaction('😆', 'ჰაჰა', '#d97706'),
  wow: reaction('😮', 'ვაუ', '#d97706'),
  sad: reaction('😢', 'სევდა', '#d97706'),
  angry: reaction('😡', 'ბრაზი', '#ea580c'),
};
// the same colourful reaction pictures on every device (Noto Emoji, Apache-2.0), served from /reactions
for (const k of Object.keys(REACTIONS)) REACTIONS[k].img = `/reactions/${k}.svg`;

const privacy = (icon, label) => ({ icon, get label() { return t(label); } });
export const PRIVACY = {
  public: privacy('🌐', 'საჯარო'),
  friends: privacy('👥', 'მეგობრები'),
  only_me: privacy('🔒', 'მხოლოდ მე'),
};

// Stored with posts in Georgian; shown with t(feeling).
export const FEELINGS = ['😊 ბედნიერი', '😍 შეყვარებული', '😎 მაგარი', '🥳 ზეიმობს', '😴 დაღლილი', '🤔 ფიქრობს', '😢 სევდიანი', '🙏 მადლიერი'];

export const parseDate = (iso) => new Date(iso.includes('T') ? iso : iso.replace(' ', 'T') + 'Z');

export function timeAgo(iso) {
  if (!iso) return '';
  const d = parseDate(iso);
  const s = Math.max(0, (Date.now() - d.getTime()) / 1000);
  if (s < 60) return t('ახლახანს');
  if (s < 3600) return t('{n} წთ', { n: Math.floor(s / 60) });
  if (s < 86400) return t('{n} სთ', { n: Math.floor(s / 3600) });
  if (s < 604800) return t('{n} დღე', { n: Math.floor(s / 86400) });
  return d.toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' });
}

const NOTIF = {
  friend_request: 'გამოგიგზავნათ მეგობრობის მოთხოვნა',
  friend_accept: 'დაეთანხმა თქვენს მეგობრობის მოთხოვნას',
  reaction: 'რეაგირება მოახდინა თქვენს პოსტზე',
  comment: 'დააკომენტარა თქვენი პოსტი',
  reply: 'გიპასუხათ კომენტარზე',
  comment_like: 'მოიწონა თქვენი კომენტარი',
  share: 'გააზიარა თქვენი პოსტი',
  group_join: 'შეუერთდა თქვენს ჯგუფს',
  group_invite: 'მოგიწვიათ ჯგუფში',
  relation_request: 'მოგნიშნათ ნათესავად ან პარტნიორად — დაადასტურეთ',
  relation_accept: 'დაადასტურა კავშირი თქვენთან',
  mention: 'მოგნიშნათ პოსტში',
  mention_comment: 'მოგნიშნათ კომენტარში',
  page_follow: 'გამოიწერა თქვენი გვერდი',
  event_going: 'მოდის თქვენს ღონისძიებაზე',
  event_interested: 'დაინტერესდა თქვენი ღონისძიებით',
  event_invite: 'მოგიწვიათ ღონისძიებაზე',
  follow: 'გამოგიწერათ',
  story_reaction: 'რეაგირება მოახდინა თქვენს სთორიზე',
  birthday: 'დღეს დაბადების დღეს აღნიშნავს 🎂 მიულოცეთ!',
};
export const notifText = (type) => (NOTIF[type] ? t(NOTIF[type]) : type);

export function notifLink(n) {
  if (n.link) return n.link;
  if (n.type === 'relation_request') return '/notifications';
  if (n.type === 'relation_accept') return `/profile/${n.actor_id}`;
  if (n.post_id) return `/post/${n.post_id}`;
  if (n.group_id) return `/groups/${n.group_id}`;
  if (n.type.startsWith('friend')) return n.type === 'friend_request' ? '/friends' : `/profile/${n.actor_id}`;
  return '/';
}

// 1200 → "1 200 ₾"; 0 → "უფასო"
export function formatPrice(p) {
  const n = Number(p) || 0;
  if (!n) return t('უფასო');
  return `${n.toLocaleString(locale(), { maximumFractionDigits: 2 })} ₾`;
}

export const PAGE_CATEGORIES = {
  business: 'ბიზნესი', shop: 'მაღაზია', restaurant: 'რესტორანი / კაფე', brand: 'ბრენდი', public_figure: 'საჯარო პირი',
  artist: 'არტისტი', media: 'მედია / ახალი ამბები', education: 'განათლება', nonprofit: 'არაკომერციული', community: 'საზოგადოება',
  entertainment: 'გართობა', sport: 'სპორტი', other: 'სხვა',
};
export const pageCategory = (k) => t(PAGE_CATEGORIES[k] || PAGE_CATEGORIES.other);

export const LISTING_CATEGORIES = {
  vehicles: ['🚗', 'ავტომობილები'], property: ['🏠', 'უძრავი ქონება'], electronics: ['💻', 'ელექტრონიკა'], phones: ['📱', 'ტელეფონები'],
  home: ['🛋️', 'სახლი და ბაღი'], clothing: ['👕', 'ტანსაცმელი'], kids: ['🧸', 'საბავშვო'], sports: ['⚽', 'სპორტი'],
  hobbies: ['🎸', 'ჰობი'], pets: ['🐾', 'შინაური ცხოველები'], services: ['🛠️', 'მომსახურება'], other: ['📦', 'სხვა'],
};
export const listingCategory = (k) => t((LISTING_CATEGORIES[k] || LISTING_CATEGORIES.other)[1]);

// "2026-12-04T18:00:00.000Z" → local date/time text
export function formatWhen(iso, opts = {}) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(locale(), { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', ...opts });
}

// Reads a one-time flag from the address (e.g. ?compose=1) and removes it, so a reload doesn't repeat it.
export function takeParam(name) {
  const u = new URL(window.location.href);
  if (!u.searchParams.has(name)) return false;
  u.searchParams.delete(name);
  window.history.replaceState(window.history.state, '', u.pathname + u.search + u.hash);
  return true;
}
