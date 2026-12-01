import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useApp } from '../auth';
import { locale, t, tc } from '../i18n';
import { parseDate } from '../util';
import { Avatar, Modal } from './ui';

// ---------- labels (Georgian source text, translated with t) ----------
export const STATUS = {
  single: 'მარტოხელა', relationship: 'ურთიერთობაშია', engaged: 'დანიშნულია', married: 'დაქორწინებულია',
  civil_union: 'სამოქალაქო კავშირში', complicated: 'ყველაფერი რთულადაა', separated: 'დაშორებულია', divorced: 'განქორწინებულია', widowed: 'ქვრივი',
};
const WITH_PARTNER = ['relationship', 'engaged', 'married', 'civil_union', 'complicated'];
export const FAMILY = {
  mother: 'დედა', father: 'მამა', parent: 'მშობელი', son: 'ვაჟი', daughter: 'ქალიშვილი', child: 'შვილი',
  brother: 'ძმა', sister: 'და', sibling: 'და-ძმა', grandmother: 'ბებია', grandfather: 'ბაბუა', grandparent: 'ბებია/ბაბუა',
  grandson: 'შვილიშვილი (ვაჟი)', granddaughter: 'შვილიშვილი (გოგო)', grandchild: 'შვილიშვილი',
  aunt: 'დეიდა / მამიდა', uncle: 'ბიძა', aunt_uncle: 'დეიდა / ბიძა', nephew: 'ძმისშვილი / დისშვილი (ვაჟი)', niece: 'ძმისშვილი / დისშვილი (გოგო)', nibling: 'ძმისშვილი / დისშვილი',
  cousin: 'ბიძაშვილი / დეიდაშვილი', in_law: 'მოყვრობით ნათესავი', relative: 'ნათესავი',
};
const GENDER = { male: 'მამრობითი', female: 'მდედრობითი', other: 'სხვა' };
const CONTACT = {
  phone: ['📞', 'ტელეფონი'], email: ['✉️', 'ელ-ფოსტა'], instagram: ['📸', 'Instagram'], telegram: ['✈️', 'Telegram'], viber: ['💜', 'Viber'],
  whatsapp: ['🟢', 'WhatsApp'], skype: ['💬', 'Skype'], tiktok: ['🎵', 'TikTok'], linkedin: ['💼', 'LinkedIn'], x: ['✖️', 'X (Twitter)'], other: ['🔗', 'სხვა'],
};
const EDU = { university: ['🎓', 'უნივერსიტეტი'], college: ['🏫', 'კოლეჯი'], school: ['🏫', 'სკოლა'], other: ['📚', 'სხვა'] };
const AUDIENCE = { public: '🌐 საჯარო', friends: '👥 მეგობრები', only_me: '🔒 მხოლოდ მე' };

const fmtDate = (d, opts = { day: 'numeric', month: 'long', year: 'numeric' }) => (d ? parseDate(d).toLocaleDateString(locale(), opts) : '');
const host = (u) => { try { return new URL(u).host.replace(/^www\./, '') + new URL(u).pathname.replace(/\/$/, ''); } catch { return u; } };

function Row({ icon, children, sub }) {
  return (
    <div className="about-row">
      <span className="about-icon">{icon}</span>
      <div className="grow"><div>{children}</div>{sub && <div className="muted small">{sub}</div>}</div>
    </div>
  );
}

// Full "About" view (also used, shortened, in the profile side column).
export function AboutView({ profile, compact }) {
  const a = profile.about || {};
  const rel = a.relationship;
  const work = compact ? a.work?.slice(0, 1) : a.work;
  const edu = compact ? a.education?.slice(0, 1) : a.education;
  const empty = !a.bio && !a.city && !a.hometown && !a.birthday && !rel && !a.family?.length && !a.work?.length && !a.education?.length && !a.links?.length && !a.contacts?.length;
  return (
    <div className="about-view">
      {a.bio && <p className="about-bio">{a.bio}</p>}
      {(a.city || a.hometown || a.birthday || rel || a.family?.length || (!compact && a.gender)) ? (
        <section>
          {!compact && <h4>{t('პირადი ინფორმაცია')}</h4>}
          {a.city && <Row icon="📍">{t('ცხოვრობს: {place}', { place: a.city })}</Row>}
          {a.hometown && <Row icon="🏠">{t('წარმოშობით: {place}', { place: a.hometown })}</Row>}
          {a.birthday && <Row icon="🎂">{fmtDate(a.birthday)}</Row>}
          {rel && (
            <Row icon="💞" sub={rel.since ? t('{date}-დან', { date: fmtDate(rel.since) }) : null}>
              {t(STATUS[rel.status] || '')}{rel.partner && <> · <Link to={`/profile/${rel.partner.id}`} className="strong">{rel.partner.name}</Link></>}
            </Row>
          )}
          {a.family?.length > 0 && (
            <Row icon="🌳">
              <div className="strong">{t('ოჯახი')}</div>
              {(compact ? a.family.slice(0, 3) : a.family).map((f) => (
                <Link key={f.id} to={`/profile/${f.user.id}`} className="family-row"><Avatar user={f.user} size={28} link={false} /><span className="strong">{f.user.name}</span><span className="muted small">{t(FAMILY[f.relation] || 'ნათესავი')}</span></Link>
              ))}
            </Row>
          )}
          {!compact && a.gender && <Row icon="⚧">{tc('gender', GENDER[a.gender])}</Row>}
        </section>
      ) : null}
      {work?.length > 0 && (
        <section>
          {!compact && <h4>{t('სამსახური')}</h4>}
          {work.map((w, i) => (
            <Row key={i} icon="💼" sub={[w.position, w.from && `${w.from} – ${w.current ? t('დღემდე') : w.to || ''}`, w.city].filter(Boolean).join(' · ')}>
              {w.position && compact ? t('{position}, {company}', { position: w.position, company: w.company }) : <span className="strong">{w.company}</span>}
            </Row>
          ))}
        </section>
      )}
      {edu?.length > 0 && (
        <section>
          {!compact && <h4>{t('განათლება')}</h4>}
          {edu.map((e, i) => (
            <Row key={i} icon={EDU[e.type]?.[0] || '📚'} sub={[e.field, e.year && t('დამთავრების წელი: {year}', { year: e.year })].filter(Boolean).join(' · ')}>
              <span className="strong">{e.school}</span>
            </Row>
          ))}
        </section>
      )}
      {!compact && a.links?.length > 0 && (
        <section>
          <h4>{t('ბმულები')}</h4>
          {a.links.map((l) => <Row key={l} icon="🔗"><a href={l} target="_blank" rel="noopener noreferrer nofollow" className="linkish">{host(l)}</a></Row>)}
        </section>
      )}
      {!compact && a.contacts?.length > 0 && (
        <section>
          <h4>{t('საკონტაქტო ინფორმაცია')}</h4>
          {a.contacts.map((c, i) => (
            <Row key={i} icon={CONTACT[c.type]?.[0] || '🔗'} sub={t(CONTACT[c.type]?.[1] || 'სხვა')}>
              {c.type === 'phone' ? <a href={`tel:${c.value.replace(/[^\d+]/g, '')}`} className="linkish">{c.value}</a>
                : c.type === 'email' ? <a href={`mailto:${c.value}`} className="linkish">{c.value}</a> : c.value}
            </Row>
          ))}
        </section>
      )}
      {empty && <p className="muted">{t('ინფორმაცია ჯერ არ არის დამატებული')}</p>}
    </div>
  );
}

// ---------- editing ----------
function Audience({ value, onChange }) {
  return (
    <select className="pill-select audience" value={value} onChange={(e) => onChange(e.target.value)} aria-label={t('ვინ ხედავს')}>
      {Object.entries(AUDIENCE).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}
    </select>
  );
}

function ListEditor({ items, setItems, blank, render, addLabel, max = 10 }) {
  return (
    <div className="list-editor">
      {items.map((it, i) => (
        <div key={i} className="list-editor-item">
          {render(it, (patch) => setItems(items.map((x, j) => (j === i ? { ...x, ...patch } : x))))}
          <button type="button" className="icon-btn" onClick={() => setItems(items.filter((_, j) => j !== i))} aria-label={t('წაშლა')}>✕</button>
        </div>
      ))}
      {items.length < max && <button type="button" className="btn" onClick={() => setItems([...items, blank])}>➕ {addLabel}</button>}
    </div>
  );
}

function FriendSelect({ value, onChange, exclude = [] }) {
  const [friends, setFriends] = useState([]);
  useEffect(() => { api('/friends').then(setFriends).catch(() => {}); }, []);
  return (
    <select value={value || ''} onChange={(e) => onChange(Number(e.target.value) || null)}>
      <option value="">{t('აირჩიეთ მეგობარი…')}</option>
      {friends.filter((f) => !exclude.includes(f.id)).map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
    </select>
  );
}

export function EditAbout({ profile, onClose, onSaved }) {
  const { user, setUser, showToast } = useApp();
  const a = profile.about || {};
  const [name, setName] = useState(profile.name);
  const [f, setF] = useState({
    bio: a.bio || '', city: a.city || '', hometown: a.hometown || '', birthday: profile.birthday || a.birthday || '', gender: a.gender || '',
    relationship: { status: a.relationshipSetting?.status || a.relationship?.status || '', since: a.relationshipSetting?.since || a.relationship?.since || '' },
    work: a.work || [], education: a.education || [], links: (a.links || []).map((u) => ({ url: u })), contacts: a.contacts || [],
    visibility: a.visibility || { birthday: 'public', relationship: 'public', family: 'public', contact: 'friends' },
  });
  const [relations, setRelations] = useState({ incoming: [], outgoing: [] });
  const [partner, setPartner] = useState(null);
  const [newFam, setNewFam] = useState({ id: null, relation: 'sibling' });
  const [busy, setBusy] = useState(false);
  const loadRelations = () => api('/relations').then(setRelations).catch(() => {});
  useEffect(() => { loadRelations(); }, []);
  const set = (patch) => setF((x) => ({ ...x, ...patch }));
  const vis = (k) => <Audience value={f.visibility[k]} onChange={(v) => set({ visibility: { ...f.visibility, [k]: v } })} />;
  const myPartner = relations.outgoing.find((r) => r.kind === 'partner');
  const acceptedPartner = a.relationship?.partner;
  const myFamily = [
    ...relations.outgoing.filter((r) => r.kind === 'family'),
  ];
  const familyIds = [...myFamily.map((r) => r.other_id), ...(a.family || []).map((x) => x.user.id)];

  const save = async () => {
    setBusy(true);
    try {
      if (name.trim() && name !== profile.name) setUser(await api('/users/me', { method: 'PUT', body: { name } }));
      const about = await api('/users/me/profile', { method: 'PUT', body: { ...f, links: f.links.map((l) => l.url) } });
      if (WITH_PARTNER.includes(f.relationship.status) && partner) {
        await api('/relations', { method: 'POST', body: { other_id: partner, kind: 'partner', relation: f.relationship.status, since: f.relationship.since } });
        showToast(t('მოთხოვნა გაიგზავნა — გამოჩნდება დადასტურების შემდეგ'));
      }
      onSaved({ about, name: name.trim() || profile.name, birthday: f.birthday });
      onClose();
    } catch (e) { showToast(e.message); } finally { setBusy(false); }
  };
  const addFamily = async () => {
    try {
      await api('/relations', { method: 'POST', body: { other_id: newFam.id, kind: 'family', relation: newFam.relation } });
      setNewFam({ id: null, relation: 'sibling' }); loadRelations();
      showToast(t('მოთხოვნა გაიგზავნა — გამოჩნდება დადასტურების შემდეგ'));
    } catch (e) { showToast(e.message); }
  };
  const removeRelation = async (id) => { await api(`/relations/${id}`, { method: 'DELETE' }); loadRelations(); };

  return (
    <Modal title={t('დეტალების რედაქტირება')} onClose={onClose} wide>
      <div className="edit-about">
        <section>
          <h4>{t('ძირითადი')}</h4>
          <label className="field"><span>{t('სახელი')}</span><input value={name} onChange={(e) => setName(e.target.value)} /></label>
          <label className="field"><span>{t('ბიოგრაფია')}</span><textarea rows={2} maxLength={300} value={f.bio} onChange={(e) => set({ bio: e.target.value })} /></label>
        </section>

        <section>
          <h4>{t('პირადი ინფორმაცია')}</h4>
          <label className="field"><span>📍 {t('ამჟამინდელი ქალაქი')}</span><input value={f.city} onChange={(e) => set({ city: e.target.value })} placeholder={t('მაგ. თბილისი, საქართველო')} /></label>
          <label className="field"><span>🏠 {t('მშობლიური ქალაქი')}</span><input value={f.hometown} onChange={(e) => set({ hometown: e.target.value })} /></label>
          <div className="field"><span className="row between">🎂 {t('დაბადების დღე')} {vis('birthday')}</span><input type="date" value={f.birthday} onChange={(e) => set({ birthday: e.target.value })} /></div>
          <label className="field"><span>⚧ {t('სქესი')}</span>
            <select value={f.gender} onChange={(e) => set({ gender: e.target.value })}>
              <option value="">{t('არ მიუთითო')}</option>
              {Object.entries(GENDER).map(([k, v]) => <option key={k} value={k}>{tc('gender', v)}</option>)}
            </select>
          </label>
        </section>

        <section>
          <h4 className="row between">💞 {t('ურთიერთობა')} {vis('relationship')}</h4>
          <select value={f.relationship.status} onChange={(e) => set({ relationship: { ...f.relationship, status: e.target.value } })}>
            <option value="">{t('არ მიუთითო')}</option>
            {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}
          </select>
          {WITH_PARTNER.includes(f.relationship.status) && (
            <>
              {acceptedPartner ? (
                <p className="small">✅ {t('დადასტურებულია: {name}', { name: acceptedPartner.name })}</p>
              ) : myPartner ? (
                <p className="small muted">⏳ {t('ელოდება დადასტურებას: {name}', { name: myPartner.user.name })} <button type="button" className="linkish" onClick={() => removeRelation(myPartner.id)}>{t('გაუქმება')}</button></p>
              ) : null}
              <label className="field"><span>{t('ვისთან (მეგობრებიდან)')}</span><FriendSelect value={partner} onChange={setPartner} /></label>
              <label className="field"><span>{t('რა თარიღიდან')}</span><input type="date" value={f.relationship.since} onChange={(e) => set({ relationship: { ...f.relationship, since: e.target.value } })} /></label>
              <p className="muted small">{t('პარტნიორი თქვენს პროფილზე გამოჩნდება მხოლოდ მისი დადასტურების შემდეგ.')}</p>
            </>
          )}
        </section>

        <section>
          <h4 className="row between">🌳 {t('ოჯახის წევრები')} {vis('family')}</h4>
          {(a.family || []).map((m) => (
            <div key={m.id} className="list-row"><Avatar user={m.user} size={32} link={false} /><span className="grow">{m.user.name} · <span className="muted">{t(FAMILY[m.relation] || 'ნათესავი')}</span></span>
              <button type="button" className="icon-btn" onClick={async () => { await removeRelation(m.id); onSaved({}); }} aria-label={t('წაშლა')}>✕</button></div>
          ))}
          {myFamily.filter((r) => r.status === 'pending').map((r) => (
            <div key={r.id} className="list-row muted"><Avatar user={r.user} size={32} link={false} /><span className="grow">{r.user.name} · {t(FAMILY[r.relation])} · ⏳ {t('ელოდება დადასტურებას')}</span>
              <button type="button" className="icon-btn" onClick={() => removeRelation(r.id)} aria-label={t('გაუქმება')}>✕</button></div>
          ))}
          <div className="row gap wrap">
            <FriendSelect value={newFam.id} onChange={(id) => setNewFam({ ...newFam, id })} exclude={familyIds} />
            <select value={newFam.relation} onChange={(e) => setNewFam({ ...newFam, relation: e.target.value })}>
              {Object.entries(FAMILY).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}
            </select>
            <button type="button" className="btn" disabled={!newFam.id} onClick={addFamily}>➕ {t('დამატება')}</button>
          </div>
        </section>

        <section>
          <h4>💼 {t('სამსახური')}</h4>
          <ListEditor items={f.work} setItems={(work) => set({ work })} addLabel={t('სამსახურის დამატება')}
            blank={{ company: '', position: '', from: '', to: '', current: false, city: '' }}
            render={(w, up) => (
              <div className="grid-2">
                <input placeholder={t('სამუშაო ადგილი')} value={w.company} onChange={(e) => up({ company: e.target.value })} />
                <input placeholder={t('თანამდებობა')} value={w.position || ''} onChange={(e) => up({ position: e.target.value })} />
                <input type="number" placeholder={t('დაწყების წელი')} value={w.from || ''} onChange={(e) => up({ from: e.target.value })} />
                {w.current ? <span /> : <input type="number" placeholder={t('დასრულების წელი')} value={w.to || ''} onChange={(e) => up({ to: e.target.value })} />}
                <label className="check"><input type="checkbox" checked={!!w.current} onChange={(e) => up({ current: e.target.checked })} /> {t('ახლაც აქ ვმუშაობ')}</label>
              </div>
            )} />
        </section>

        <section>
          <h4>🎓 {t('განათლება')}</h4>
          <ListEditor items={f.education} setItems={(education) => set({ education })} addLabel={t('სასწავლებლის დამატება')}
            blank={{ school: '', type: 'university', field: '', year: '' }}
            render={(e, up) => (
              <div className="grid-2">
                <input placeholder={t('სასწავლებლის სახელი')} value={e.school} onChange={(ev) => up({ school: ev.target.value })} />
                <select value={e.type} onChange={(ev) => up({ type: ev.target.value })}>
                  {Object.entries(EDU).map(([k, [, v]]) => <option key={k} value={k}>{t(v)}</option>)}
                </select>
                <input placeholder={t('სპეციალობა (არასავალდებულო)')} value={e.field || ''} onChange={(ev) => up({ field: ev.target.value })} />
                <input type="number" placeholder={t('დამთავრების წელი')} value={e.year || ''} onChange={(ev) => up({ year: ev.target.value })} />
              </div>
            )} />
        </section>

        <section>
          <h4>🔗 {t('ბმულები')}</h4>
          <ListEditor items={f.links} setItems={(links) => set({ links })} addLabel={t('ბმულის დამატება')} max={5} blank={{ url: '' }}
            render={(l, up) => <input placeholder="https://…" value={l.url} onChange={(e) => up({ url: e.target.value })} />} />
        </section>

        <section>
          <h4 className="row between">📇 {t('საკონტაქტო ინფორმაცია')} {vis('contact')}</h4>
          <ListEditor items={f.contacts} setItems={(contacts) => set({ contacts })} addLabel={t('კონტაქტის დამატება')} blank={{ type: 'phone', value: '' }}
            render={(c, up) => (
              <div className="grid-2">
                <select value={c.type} onChange={(e) => up({ type: e.target.value })}>
                  {Object.entries(CONTACT).map(([k, [icon, v]]) => <option key={k} value={k}>{icon} {t(v)}</option>)}
                </select>
                <input placeholder={c.type === 'phone' ? '+995 5XX XX XX XX' : c.type === 'email' ? 'name@example.com' : '@username'} value={c.value} onChange={(e) => up({ value: e.target.value })} />
              </div>
            )} />
        </section>
      </div>
      <button className="btn primary block" disabled={busy} onClick={save}>{busy ? t('იგზავნება…') : t('შენახვა')}</button>
    </Modal>
  );
}

// Requests from people who named you as partner or family (shown on the notifications page).
export function RelationRequests() {
  const { showToast } = useApp();
  const [list, setList] = useState([]);
  const load = () => api('/relations').then((r) => setList(r.incoming)).catch(() => {});
  useEffect(() => { load(); }, []);
  if (!list.length) return null;
  const answer = async (r, ok) => {
    await api(`/relations/${r.id}${ok ? '/accept' : ''}`, { method: ok ? 'POST' : 'DELETE' });
    showToast(ok ? t('დადასტურებულია') : t('უარყოფილია')); load();
  };
  return (
    <div className="card pad relation-requests">
      <h3>{t('დასადასტურებელი')}</h3>
      {list.map((r) => (
        <div key={r.id} className="list-row">
          <Avatar user={r.user} size={48} />
          <div className="grow">
            <strong>{r.user.name}</strong>{' '}
            {r.kind === 'partner'
              ? t('მიუთითა, რომ თქვენთან ერთად: {status}', { status: t(STATUS[r.relation]) })
              : t('მიუთითა თქვენ, როგორც: {relation}', { relation: t(FAMILY[r.relation]) })}
          </div>
          <div className="row gap">
            <button className="btn primary" onClick={() => answer(r, true)}>{t('დადასტურება')}</button>
            <button className="btn" onClick={() => answer(r, false)}>{t('უარყოფა')}</button>
          </div>
        </div>
      ))}
    </div>
  );
}
