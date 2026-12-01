// Server-side texts (API errors and push notifications) in the user's language.
// Georgian is the source text and the key.
export const LANGS = ['ka', 'en', 'ru', 'fr', 'sk'];
export const normLang = (l) => (LANGS.includes(l) ? l : 'ka');

const D = {
  'ავტორიზაცია საჭიროა': { en: 'Please log in', ru: 'Требуется вход', fr: 'Veuillez vous connecter', sk: 'Prihláste sa' },
  'არასწორი ტოკენი': { en: 'Session expired, please log in again', ru: 'Сессия истекла, войдите снова', fr: 'Session expirée, reconnectez-vous', sk: 'Relácia vypršala, prihláste sa znova' },
  'სერვერის შეცდომა': { en: 'Server error', ru: 'Ошибка сервера', fr: 'Erreur du serveur', sk: 'Chyba servera' },
  'არ გაქვთ უფლება': { en: 'You are not allowed to do this', ru: 'Недостаточно прав', fr: "Vous n'avez pas l'autorisation", sk: 'Nemáte oprávnenie' },
  'არ ხართ წევრი': { en: 'You are not a member', ru: 'Вы не участник', fr: "Vous n'êtes pas membre", sk: 'Nie ste členom' },
  'არასწორი გამოწერა': { en: 'Invalid subscription', ru: 'Неверная подписка', fr: 'Abonnement invalide', sk: 'Neplatné prihlásenie na odber' },
  'არასწორი ელ-ფოსტა ან პაროლი': { en: 'Wrong email or password', ru: 'Неверный email или пароль', fr: 'E-mail ou mot de passe incorrect', sk: 'Nesprávny e-mail alebo heslo' },
  'არასწორი მომხმარებელი': { en: 'Invalid user', ru: 'Неверный пользователь', fr: 'Utilisateur invalide', sk: 'Neplatný používateľ' },
  'ეს ელ-ფოსტა უკვე დარეგისტრირებულია': { en: 'This email is already registered', ru: 'Этот email уже зарегистрирован', fr: 'Cet e-mail est déjà utilisé', sk: 'Tento e-mail je už zaregistrovaný' },
  'ვერ მოიძებნა': { en: 'Not found', ru: 'Не найдено', fr: 'Introuvable', sk: 'Nenájdené' },
  'ისტორია ცარიელია': { en: 'The story is empty', ru: 'История пуста', fr: 'La story est vide', sk: 'Príbeh je prázdny' },
  'კომენტარი ცარიელია': { en: 'The comment is empty', ru: 'Комментарий пуст', fr: 'Le commentaire est vide', sk: 'Komentár je prázdny' },
  'მიუთითეთ ჯგუფის სახელი': { en: 'Enter a group name', ru: 'Укажите название группы', fr: 'Indiquez le nom du groupe', sk: 'Zadajte názov skupiny' },
  'მომხმარებელი ვერ მოიძებნა': { en: 'User not found', ru: 'Пользователь не найден', fr: 'Utilisateur introuvable', sk: 'Používateľ sa nenašiel' },
  'პაროლი მინიმუმ 6 სიმბოლო უნდა იყოს': { en: 'Password must be at least 6 characters', ru: 'Пароль должен быть не короче 6 символов', fr: 'Le mot de passe doit contenir au moins 6 caractères', sk: 'Heslo musí mať aspoň 6 znakov' },
  'პოსტი ვერ მოიძებნა': { en: 'Post not found', ru: 'Публикация не найдена', fr: 'Publication introuvable', sk: 'Príspevok sa nenašiel' },
  'პოსტი ცარიელია': { en: 'The post is empty', ru: 'Публикация пуста', fr: 'La publication est vide', sk: 'Príspevok je prázdny' },
  'სურათი არ არის': { en: 'No image', ru: 'Нет изображения', fr: "Pas d'image", sk: 'Chýba obrázok' },
  'შეავსეთ ყველა ველი': { en: 'Fill in all fields', ru: 'Заполните все поля', fr: 'Remplissez tous les champs', sk: 'Vyplňte všetky polia' },
  'შეტყობინება ცარიელია': { en: 'The message is empty', ru: 'Сообщение пустое', fr: 'Le message est vide', sk: 'Správa je prázdna' },
  'ჯგუფი ვერ მოიძებნა': { en: 'Group not found', ru: 'Группа не найдена', fr: 'Groupe introuvable', sk: 'Skupina sa nenašla' },
  'ჯერ შეუერთდით ჯგუფს': { en: 'Join the group first', ru: 'Сначала вступите в группу', fr: "Rejoignez d'abord le groupe", sk: 'Najprv sa pridajte do skupiny' },
  'არასწორი პაროლი': { en: 'Wrong password', ru: 'Неверный пароль', fr: 'Mot de passe incorrect', sk: 'Nesprávne heslo' },
  'ამ მომხმარებელთან კავშირი შეზღუდულია': { en: 'You cannot interact with this person', ru: 'Взаимодействие с этим человеком ограничено', fr: 'Vous ne pouvez pas interagir avec cette personne', sk: 'S touto osobou nemôžete komunikovať' },
  'აირჩიეთ მინიმუმ ერთი მეგობარი': { en: 'Choose at least one friend', ru: 'Выберите хотя бы одного друга', fr: 'Choisissez au moins un ami', sk: 'Vyberte aspoň jedného priateľa' },
  // push notifications
  'გამოგიგზავნათ მეგობრობის მოთხოვნა': { en: 'sent you a friend request', ru: 'отправил(а) вам запрос в друзья', fr: "vous a envoyé une demande d'ami", sk: 'vám poslal(a) žiadosť o priateľstvo' },
  'დაეთანხმა თქვენს მეგობრობის მოთხოვნას': { en: 'accepted your friend request', ru: 'принял(а) ваш запрос в друзья', fr: "a accepté votre demande d'ami", sk: 'prijal(a) vašu žiadosť o priateľstvo' },
  'რეაგირება მოახდინა თქვენს პოსტზე': { en: 'reacted to your post', ru: 'отреагировал(а) на вашу публикацию', fr: 'a réagi à votre publication', sk: 'reagoval(a) na váš príspevok' },
  'დააკომენტარა თქვენი პოსტი': { en: 'commented on your post', ru: 'прокомментировал(а) вашу публикацию', fr: 'a commenté votre publication', sk: 'komentoval(a) váš príspevok' },
  'გიპასუხათ კომენტარზე': { en: 'replied to your comment', ru: 'ответил(а) на ваш комментарий', fr: 'a répondu à votre commentaire', sk: 'odpovedal(a) na váš komentár' },
  'მოიწონა თქვენი კომენტარი': { en: 'liked your comment', ru: 'оценил(а) ваш комментарий', fr: 'a aimé votre commentaire', sk: 'označil(a) váš komentár ako páči sa mi' },
  'გააზიარა თქვენი პოსტი': { en: 'shared your post', ru: 'поделился(-ась) вашей публикацией', fr: 'a partagé votre publication', sk: 'zdieľal(a) váš príspevok' },
  'შეუერთდა თქვენს ჯგუფს': { en: 'joined your group', ru: 'вступил(а) в вашу группу', fr: 'a rejoint votre groupe', sk: 'sa pridal(a) do vašej skupiny' },
  'მოგიწვიათ ჯგუფში': { en: 'invited you to a group', ru: 'пригласил(а) вас в группу', fr: 'vous a invité dans un groupe', sk: 'vás pozval(a) do skupiny' },
  '🎤 ხმოვანი შეტყობინება': { en: '🎤 Voice message', ru: '🎤 Голосовое сообщение', fr: '🎤 Message vocal', sk: '🎤 Hlasová správa' },
  '📷 ფოტო': { en: '📷 Photo', ru: '📷 Фото', fr: '📷 Photo', sk: '📷 Fotka' },
  '🎥 შემომავალი ვიდეოზარი…': { en: '🎥 Incoming video call…', ru: '🎥 Входящий видеозвонок…', fr: '🎥 Appel vidéo entrant…', sk: '🎥 Prichádzajúci videohovor…' },
  '📞 შემომავალი ზარი…': { en: '📞 Incoming call…', ru: '📞 Входящий звонок…', fr: '📞 Appel entrant…', sk: '📞 Prichádzajúci hovor…' },
  '🎥 გამოტოვებული ვიდეოზარი': { en: '🎥 Missed video call', ru: '🎥 Пропущенный видеозвонок', fr: '🎥 Appel vidéo manqué', sk: '🎥 Zmeškaný videohovor' },
  '📞 გამოტოვებული ზარი': { en: '📞 Missed call', ru: '📞 Пропущенный звонок', fr: '📞 Appel manqué', sk: '📞 Zmeškaný hovor' },
  // posts created automatically
  'განაახლა პროფილის სურათი': { en: 'updated their profile picture', ru: 'обновил(а) фото профиля', fr: 'a mis à jour sa photo de profil', sk: 'aktualizoval(a) profilovú fotku' },
  'განაახლა ქავერ ფოტო': { en: 'updated their cover photo', ru: 'обновил(а) обложку', fr: 'a mis à jour sa photo de couverture', sk: 'aktualizoval(a) titulnú fotku' },
};

export const tr = (lang, text) => (lang && lang !== 'ka' && D[text]?.[lang]) || text;
