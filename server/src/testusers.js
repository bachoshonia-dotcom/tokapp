// Test accounts for trying the app out: created and removed in bulk from the admin panel.
// They are marked (users.is_test = 1), so removing them never touches real people.
import bcrypt from 'bcryptjs';
import { db, one, all, run } from './db.js';
import { auth, adminOnly } from './util.js';
import { deleteAccount } from './account.js';

const cols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
if (!cols.includes('is_test')) db.exec('ALTER TABLE users ADD COLUMN is_test INTEGER NOT NULL DEFAULT 0');

// [Georgian, Latin] — Latin is used for the login email
const MALE = [['გიორგი', 'giorgi'], ['დავით', 'davit'], ['ლუკა', 'luka'], ['ნიკა', 'nika'], ['ლევან', 'levan'], ['ირაკლი', 'irakli'], ['ზურაბ', 'zurab'], ['ალექსანდრე', 'aleksandre'], ['გიგა', 'giga'], ['თორნიკე', 'tornike'], ['სანდრო', 'sandro'], ['ბექა', 'beka'], ['ლაშა', 'lasha'], ['ვახტანგ', 'vakhtang'], ['მიხეილ', 'mikheil'], ['ოთარ', 'otar'], ['ტატო', 'tato'], ['რეზი', 'rezi'], ['ნოდარ', 'nodar'], ['შოთა', 'shota']];
const FEMALE = [['ნინო', 'nino'], ['ანა', 'ana'], ['მარიამ', 'mariam'], ['თამარ', 'tamar'], ['ნათია', 'natia'], ['სალომე', 'salome'], ['ეკა', 'eka'], ['ქეთევან', 'ketevan'], ['ნანა', 'nana'], ['ლიკა', 'lika'], ['ელენე', 'elene'], ['თეონა', 'teona'], ['სოფო', 'sopo'], ['ხატია', 'khatia'], ['ნუცა', 'nutsa'], ['მაკა', 'maka'], ['ლელა', 'lela'], ['ია', 'ia'], ['თიკო', 'tiko'], ['ბარბარე', 'barbare']];
const SURNAMES = [['ბერიძე', 'beridze'], ['კაპანაძე', 'kapanadze'], ['გელაშვილი', 'gelashvili'], ['მაისურაძე', 'maisuradze'], ['ლომიძე', 'lomidze'], ['ჯაფარიძე', 'japaridze'], ['ხუციშვილი', 'khutsishvili'], ['ნოზაძე', 'nozadze'], ['წიკლაური', 'tsiklauri'], ['ქავთარაძე', 'kavtaradze'], ['მამულაშვილი', 'mamulashvili'], ['გოგოლაძე', 'gogoladze'], ['ჩხეიძე', 'chkheidze'], ['ბაქრაძე', 'bakradze'], ['დოლიძე', 'dolidze'], ['ხარაიშვილი', 'kharaishvili'], ['ტაბიძე', 'tabidze'], ['მესხი', 'meskhi'], ['ცერცვაძე', 'tsertsvadze'], ['გაბუნია', 'gabunia'], ['შონია', 'shonia'], ['კვარაცხელია', 'kvaratskhelia'], ['ჯანელიძე', 'janelidze'], ['სულაბერიძე', 'sulaberidze'], ['ფხაკაძე', 'pkhakadze']];
const CITIES = ['თბილისი', 'ბათუმი', 'ქუთაისი', 'რუსთავი', 'ზუგდიდი', 'გორი', 'ფოთი', 'თელავი', 'ბორჯომი', 'ზესტაფონი'];
const BIOS = ['მიყვარს მოგზაურობა ✈️', 'ფოტოგრაფი 📷', 'სპორტი და მუსიკა 🎸', 'პროგრამისტი 💻', 'ყავის მოყვარული ☕', 'სტუდენტი 📚', 'მიყვარს ჩემი ქალაქი ❤️', 'ფეხბურთი ⚽', 'კულინარია 🍲', ''];
const POSTS = ['დღეს მშვენიერი ამინდია ☀️', 'ვინ წამოვა საღამოს ყავაზე? ☕', 'ახალი ფოტო მთიდან 🏔️ #მოგზაურობა', 'გილოცავთ ყველას! 🎉', 'რომელი ფილმი ვნახო ამ შაბათ-კვირას? 🎬', 'ზღვაზე ვარ 🌊 #ბათუმი', 'ხინკალი თუ ხაჭაპური? 🥟', 'კარგი წიგნი წავიკითხე, გირჩევთ 📚', 'დილა მშვიდობისა! 😊', 'სპორტდარბაზიდან 💪'];

const GROUPS = [['ქართული სამზარეულო', 'რეცეპტები და კერძები 🍲'], ['თბილისის მოგზაურები', 'ლაშქრობები და მოგზაურობა საქართველოში 🏔️'], ['ფეხბურთის ფანები', 'ყველაფერი ფეხბურთზე ⚽'], ['IT საქართველო', 'პროგრამისტები და ტექნოლოგიები 💻'], ['ფოტოგრაფია', 'გააზიარეთ თქვენი საუკეთესო კადრები 📷']];
const LOCATIONS = ['თბილისი, რუსთაველის გამზირი', 'ბათუმი, ბულვარი', 'მესტია', 'კაზბეგი', 'ქუთაისი, ბაგრატის ტაძარი', 'სიღნაღი', 'ბორჯომი', null, null, null];
const STORY_BG = ['#6d28d9', '#db2777', '#0f766e', '#b45309', '#1d4ed8', '#111827'];
const STORY_TEXT = ['კარგი დილა ☀️', 'ყავა და მუსიკა ☕🎵', 'შაბათ-კვირა! 🎉', 'ზღვა 🌊', 'მთები 🏔️', 'ახალი დღე, ახალი გეგმები ✨', 'ვარჯიში 💪', 'ხინკალი 🥟'];
const pick = (a) => a[Math.floor(Math.random() * a.length)];

export function registerTestUsers(api, { bad }) {
  api.get('/admin/test-users', auth, adminOnly, (_req, res) => {
    res.json(all('SELECT id, name, email, city, created_at FROM users WHERE is_test = 1 ORDER BY id'));
  });

  // Body: { count (1-300), password (min 6), friends: bool, posts: bool }
  api.post('/admin/test-users', auth, adminOnly, (req, res) => {
    const count = Math.max(1, Math.min(300, Number.parseInt(req.body?.count, 10) || 100));
    const password = String(req.body?.password || '');
    if (password.length < 6) return bad(res, 'პაროლი მინიმუმ 6 სიმბოლო უნდა იყოს');
    const hash = bcrypt.hashSync(password, 10); // same password for all: hash once
    const created = [];
    db.exec('BEGIN');
    try {
      for (let i = 0; i < count; i += 1) {
        const female = Math.random() < 0.5;
        const [fKa, fLat] = pick(female ? FEMALE : MALE);
        const [sKa, sLat] = pick(SURNAMES);
        let email = `${fLat}.${sLat}@test.tokapp.ge`;
        for (let n = 2; one('SELECT 1 FROM users WHERE email = ?', email); n += 1) email = `${fLat}.${sLat}${n}@test.tokapp.ge`;
        const info = run(
          `INSERT INTO users (name, email, password_hash, city, bio, language, terms_accepted_at, is_test, profile)
           VALUES (?, ?, ?, ?, ?, 'ka', datetime('now'), 1, ?)`,
          `${fKa} ${sKa}`, email, hash, pick(CITIES), pick(BIOS), JSON.stringify({ gender: female ? 'female' : 'male' }),
        );
        created.push(Number(info.lastInsertRowid));
      }
      // a few friends each, only among the new test accounts
      if (req.body?.friends !== false && created.length > 1) {
        for (const id of created) {
          const want = 3 + Math.floor(Math.random() * 6);
          for (let k = 0; k < want; k += 1) {
            const other = pick(created);
            if (other === id) continue;
            run(`INSERT OR IGNORE INTO friendships (requester_id, addressee_id, status)
                 SELECT ?, ?, 'accepted' WHERE NOT EXISTS (SELECT 1 FROM friendships WHERE requester_id = ? AND addressee_id = ?)`, id, other, other, id);
          }
        }
      }
      // demo content: 5 groups with members, 20 posts (some in groups, some with a place), 8 stories
      if (req.body?.posts && created.length) {
        const groups = GROUPS.map(([name, description]) => {
          const owner = pick(created);
          const g = Number(run(`INSERT INTO groups (name, description, privacy, owner_id) VALUES (?, ?, 'public', ?)`, name, description, owner).lastInsertRowid);
          run(`INSERT INTO group_members (group_id, user_id, role) VALUES (?, ?, 'admin')`, g, owner);
          for (const m of created) if (m !== owner && Math.random() < 0.3) run('INSERT OR IGNORE INTO group_members (group_id, user_id) VALUES (?, ?)', g, m);
          return g;
        });
        for (let i = 0; i < 20; i += 1) {
          const author = pick(created);
          const inGroup = i % 4 === 0 ? pick(groups) : null;
          if (inGroup) run('INSERT OR IGNORE INTO group_members (group_id, user_id) VALUES (?, ?)', inGroup, author);
          const pid = Number(run(`INSERT INTO posts (user_id, content, privacy, group_id, location, created_at) VALUES (?, ?, 'public', ?, ?, datetime('now', ?))`,
            author, pick(POSTS), inGroup, inGroup ? null : pick(LOCATIONS), `-${Math.floor(Math.random() * 72)} hours`).lastInsertRowid);
          for (const r of created) if (r !== author && Math.random() < 0.08) run(`INSERT OR IGNORE INTO reactions (post_id, user_id, type) VALUES (?, ?, ?)`, pid, r, pick(['like', 'like', 'love', 'haha', 'wow']));
        }
        for (let i = 0; i < 8; i += 1) {
          run(`INSERT INTO stories (user_id, text, background, created_at) VALUES (?, ?, ?, datetime('now', ?))`, pick(created), STORY_TEXT[i], pick(STORY_BG), `-${Math.floor(Math.random() * 20)} hours`);
        }
      }
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
    res.json({ ok: true, created: created.length, total: one('SELECT COUNT(*) AS c FROM users WHERE is_test = 1').c });
  });

  // Removes every test account with everything it posted (like deleting an account).
  api.delete('/admin/test-users', auth, adminOnly, (_req, res) => {
    const ids = all('SELECT id FROM users WHERE is_test = 1').map((r) => r.id);
    for (const id of ids) deleteAccount(id);
    res.json({ ok: true, deleted: ids.length });
  });
}
