// Shown for an address that doesn't exist (a mistyped link, a deleted page)
import { Link } from 'react-router-dom';
import { Icon } from '../components/ui';
import { t } from '../i18n';

export default function NotFound() {
  return (
    <div className="page narrow">
      <div className="card pad not-found">
        <div className="nf-icon"><Icon name="compass" size={44} /></div>
        <h2>{t('გვერდი ვერ მოიძებნა')}</h2>
        <p className="muted">{t('ბმული შეიძლება არასწორი იყოს ან გვერდი წაშლილია.')}</p>
        <Link to="/" className="btn primary">{t('მთავარზე დაბრუნება')}</Link>
      </div>
    </div>
  );
}
