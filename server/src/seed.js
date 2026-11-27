import bcrypt from 'bcryptjs';
import { one, run } from './db.js';

if (one('SELECT 1 FROM users LIMIT 1')) {
  console.log('Database already has data — skipping seed.');
  process.exit(0);
}
const hash = bcrypt.hashSync('password', 10);
const people = [
  ['ნინო ბერიძე', 'nino@tokapp.dev', 'თბილისი', 'დიზაინერი'],
  ['გიორგი კაპანაძე', 'giorgi@tokapp.dev', 'ბათუმი', 'პროგრამისტი'],
  ['ანა მაისურაძე', 'ana@tokapp.dev', 'ქუთაისი', 'ექიმი'],
  ['ლუკა ჯაფარიძე', 'luka@tokapp.dev', 'თბილისი', 'სტუდენტი'],
  ['მარიამ ღლონტი', 'mariam@tokapp.dev', 'რუსთავი', 'ფოტოგრაფი'],
  ['დავით ხუციშვილი', 'davit@tokapp.dev', 'თელავი', 'მეღვინე'],
];
const ids = people.map(([name, email, city, work]) =>
  Number(run('INSERT INTO users (name, email, password_hash, city, work, bio) VALUES (?, ?, ?, ?, ?, ?)',
    name, email, hash, city, work, `გამარჯობა, მე ვარ ${name.split(' ')[0]} 👋`).lastInsertRowid));

const friend = (a, b) => run(`INSERT INTO friendships (requester_id, addressee_id, status) VALUES (?, ?, 'accepted')`, ids[a], ids[b]);
friend(0, 1); friend(0, 2); friend(0, 3); friend(1, 2); friend(1, 4); friend(2, 5); friend(3, 4);
run(`INSERT INTO friendships (requester_id, addressee_id) VALUES (?, ?)`, ids[5], ids[0]);

const posts = [
  [1, 'დღეს ახალი პროექტი დავიწყე 🚀 ვინ არის დაინტერესებული ჯავასკრიპტით?'],
  [2, 'ქუთაისის ბოტანიკურ ბაღში ვიყავი, საოცარი ამინდია 🌿'],
  [0, 'ახალი ლოგოს ესკიზებზე ვმუშაობ. რომელი ფერი მოგწონთ მეტად — იასამნისფერი თუ ზურმუხტისფერი?'],
  [3, 'სესია დასრულდა! 🎉'],
  [4, 'მზის ჩასვლა ბათუმის ბულვარზე 📸'],
  [5, 'ახალი რთველის ღვინო მზადაა 🍷 თელავში გელოდებით!'],
];
const postIds = posts.map(([u, c]) => Number(run('INSERT INTO posts (user_id, content) VALUES (?, ?)', ids[u], c).lastInsertRowid));
run(`INSERT INTO reactions (post_id, user_id, type) VALUES (?, ?, 'love')`, postIds[0], ids[0]);
run(`INSERT INTO reactions (post_id, user_id, type) VALUES (?, ?, 'like')`, postIds[0], ids[2]);
run(`INSERT INTO reactions (post_id, user_id, type) VALUES (?, ?, 'haha')`, postIds[3], ids[0]);
run('INSERT INTO comments (post_id, user_id, content) VALUES (?, ?, ?)', postIds[0], ids[0], 'მე! დამიკავშირდი 😊');
run('INSERT INTO comments (post_id, user_id, content) VALUES (?, ?, ?)', postIds[2], ids[1], 'ზურმუხტისფერი 💚');

const g = Number(run(`INSERT INTO groups (name, description, owner_id) VALUES (?, ?, ?)`,
  'ქართველი დეველოპერები', 'ვუზიარებთ ერთმანეთს ცოდნას და გამოცდილებას', ids[1]).lastInsertRowid);
run(`INSERT INTO group_members (group_id, user_id, role) VALUES (?, ?, 'admin')`, g, ids[1]);
run('INSERT INTO group_members (group_id, user_id) VALUES (?, ?)', g, ids[0]);
run('INSERT INTO posts (user_id, content, group_id) VALUES (?, ?, ?)', ids[1], 'კეთილი იყოს თქვენი მობრძანება ჯგუფში! 👋', g);
run(`INSERT INTO groups (name, description, owner_id) VALUES (?, ?, ?)`, 'მოგზაურობა საქართველოში', 'საუკეთესო ადგილები და მარშრუტები', ids[4]);
run(`INSERT INTO group_members (group_id, user_id, role) VALUES (last_insert_rowid(), ?, 'admin')`, ids[4]);

run(`INSERT INTO stories (user_id, text, background) VALUES (?, ?, ?)`, ids[1], 'კარგ დღეს გისურვებთ ☀️', '#0f766e');
run(`INSERT INTO stories (user_id, text, background) VALUES (?, ?, ?)`, ids[2], 'შაბათ-კვირა ბუნებაში 🌲', '#b45309');

run('INSERT INTO messages (sender_id, receiver_id, content) VALUES (?, ?, ?)', ids[1], ids[0], 'გამარჯობა ნინო! როგორ ხარ?');
console.log(`Seeded ${ids.length} users. Login: nino@tokapp.dev / password`);
