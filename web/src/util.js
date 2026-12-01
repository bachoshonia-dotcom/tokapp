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
};
export const notifText = (type) => (NOTIF[type] ? t(NOTIF[type]) : type);

export function notifLink(n) {
  if (n.type === 'relation_request') return '/notifications';
  if (n.type === 'relation_accept') return `/profile/${n.actor_id}`;
  if (n.post_id) return `/post/${n.post_id}`;
  if (n.group_id) return `/groups/${n.group_id}`;
  if (n.type.startsWith('friend')) return n.type === 'friend_request' ? '/friends' : `/profile/${n.actor_id}`;
  return '/';
}
