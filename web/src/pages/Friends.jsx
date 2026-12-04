import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, media } from '../api';
import { Avatar } from '../components/ui';
import { FriendButton } from './Profile';
import { t } from '../i18n';
import InviteButton from '../components/InviteButton';

function Tile({ person, status: initial, sub }) {
  const [status, setStatus] = useState(initial);
  return (
    <div className="card person-tile">
      <Link to={`/profile/${person.id}`} className="person-photo">
        {person.avatar ? <img src={media(person.avatar)} alt="" /> : <Avatar user={person} size={120} link={false} />}
      </Link>
      <div className="pad">
        <Link to={`/profile/${person.id}`} className="strong">{person.name}</Link>
        {sub && <p className="muted small">{sub}</p>}
        <div className="col gap">
          {status === 'none' ? <FriendButton userId={person.id} status="none" onChange={setStatus} />
            : status === 'request_sent' ? <FriendButton userId={person.id} status="request_sent" onChange={setStatus} />
            : status === 'request_received' ? <FriendButton userId={person.id} status="request_received" onChange={setStatus} />
            : <p className="muted small">{status === 'friends' ? t('ახლა მეგობრები ხართ ✔') : t('მოთხოვნა წაიშალა')}</p>}
        </div>
      </div>
    </div>
  );
}

export default function Friends() {
  const [tab, setTab] = useState('requests');
  const [requests, setRequests] = useState([]);
  const [suggestions, setSuggestions] = useState([]);
  const [friends, setFriends] = useState([]);
  const [sent, setSent] = useState([]);
  useEffect(() => {
    api('/friends/requests').then(setRequests);
    api('/friends/requests/sent').then(setSent).catch(() => {});
    api('/friends/suggestions').then(setSuggestions);
    api('/friends').then(setFriends);
  }, []);
  const mutual = (n) => (n ? t('{n} საერთო მეგობარი', { n }) : '');
  return (
    <div className="page">
      <div className="page-head">
        <div className="row between wrap gap"><h2>{t('მეგობრები')}</h2><InviteButton /></div>
        <div className="tabs">
          <button className={tab === 'requests' ? 'active' : ''} onClick={() => setTab('requests')}>{t('მოთხოვნები')} {requests.length > 0 && <b className="badge static">{requests.length}</b>}</button>
          <button className={tab === 'sent' ? 'active' : ''} onClick={() => setTab('sent')}>{t('გაგზავნილი')} {sent.length > 0 && <span className="muted">{sent.length}</span>}</button>
          <button className={tab === 'suggestions' ? 'active' : ''} onClick={() => setTab('suggestions')}>{t('შეიძლება იცნობდეთ')}</button>
          <button className={tab === 'all' ? 'active' : ''} onClick={() => setTab('all')}>{t('ყველა მეგობარი')}</button>
        </div>
      </div>
      {tab === 'requests' && (
        <div className="tile-grid">
          {requests.length === 0 && <p className="muted">{t('ახალი მოთხოვნები არ არის')}</p>}
          {requests.map((r) => <Tile key={r.id} person={r.user} status="request_received" sub={mutual(r.mutualCount)} />)}
        </div>
      )}
      {tab === 'sent' && (
        <div className="tile-grid">
          {sent.length === 0 && <p className="muted">{t('გაგზავნილი მოთხოვნები არ არის')}</p>}
          {sent.map((r) => <Tile key={r.id} person={r.user} status="request_sent" sub={t('მოთხოვნა გაგზავნილია')} />)}
        </div>
      )}
      {tab === 'suggestions' && (
        <div className="tile-grid">
          {suggestions.length === 0 && <div className="card pad invite-card"><p>{t('აქ გამოჩნდებიან თქვენი მეგობრების მეგობრები. ნაცნობები მოძებნეთ სახელით ან მოიწვიეთ TokApp-ზე.')}</p><div className="row gap wrap"><Link to="/search" className="btn">🔍 {t('ძებნა')}</Link><InviteButton /></div></div>}
          {suggestions.map((s) => <Tile key={s.id} person={s} status="none" sub={mutual(s.mutualCount)} />)}
        </div>
      )}
      {tab === 'all' && (
        <div className="card list">
          {friends.length === 0 && <p className="muted pad">{t('ჯერ მეგობრები არ გყავთ')}</p>}
          {friends.map((f) => (
            <Link key={f.id} to={`/profile/${f.id}`} className="list-row"><Avatar user={f} size={56} link={false} online={f.online} /><strong>{f.name}</strong></Link>
          ))}
        </div>
      )}
    </div>
  );
}
