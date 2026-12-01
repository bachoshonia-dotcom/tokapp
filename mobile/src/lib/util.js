export const REACTIONS = {
  like: { emoji: '👍', label: 'მოწონება', color: '#6d28d9' },
  love: { emoji: '❤️', label: 'მიყვარს', color: '#e11d48' },
  care: { emoji: '🤗', label: 'ზრუნვა', color: '#d97706' },
  haha: { emoji: '😆', label: 'ჰაჰა', color: '#d97706' },
  wow: { emoji: '😮', label: 'ვაუ', color: '#d97706' },
  sad: { emoji: '😢', label: 'სევდა', color: '#d97706' },
  angry: { emoji: '😡', label: 'ბრაზი', color: '#ea580c' },
};

export const PRIVACY = {
  public: { icon: '🌐', label: 'საჯარო' },
  friends: { icon: '👥', label: 'მეგობრები' },
  only_me: { icon: '🔒', label: 'მხოლოდ მე' },
};

export const FEELINGS = ['😊 ბედნიერი', '😍 შეყვარებული', '😎 მაგარი', '🥳 ზეიმობს', '😴 დაღლილი', '🤔 ფიქრობს', '😢 სევდიანი', '🙏 მადლიერი'];

export function timeAgo(iso) {
  if (!iso) return '';
  const d = new Date(iso.includes('T') ? iso : iso.replace(' ', 'T') + 'Z');
  const s = Math.max(0, (Date.now() - d.getTime()) / 1000);
  if (s < 60) return 'ახლახანს';
  if (s < 3600) return `${Math.floor(s / 60)} წთ`;
  if (s < 86400) return `${Math.floor(s / 3600)} სთ`;
  if (s < 604800) return `${Math.floor(s / 86400)} დღე`;
  return d.toLocaleDateString('ka-GE', { day: 'numeric', month: 'short', year: 'numeric' });
}

export const NOTIF_TEXT = {
  friend_request: 'გამოგიგზავნათ მეგობრობის მოთხოვნა',
  friend_accept: 'დაეთანხმა თქვენს მეგობრობის მოთხოვნას',
  reaction: 'რეაგირება მოახდინა თქვენს პოსტზე',
  comment: 'დააკომენტარა თქვენი პოსტი',
  reply: 'გიპასუხათ კომენტარზე',
  comment_like: 'მოიწონა თქვენი კომენტარი',
  share: 'გააზიარა თქვენი პოსტი',
  group_join: 'შეუერთდა თქვენს ჯგუფს',
  group_invite: 'მოგიწვიათ ჯგუფში',
};

export function notifLink(n) {
  if (n.post_id) return `/post/${n.post_id}`;
  if (n.group_id) return `/groups/${n.group_id}`;
  if (n.type.startsWith('friend')) return n.type === 'friend_request' ? '/friends' : `/profile/${n.actor_id}`;
  return '/';
}

// Mentions are stored as @[Name](id) — show them as @Name.
export const plain = (s = '') => String(s || '').replace(/@\[([^\]\n]{1,80})\]\((\d{1,10})\)/g, '@$1');
