import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppProvider, useApp } from './auth';
import { CallProvider } from './calls';
import Layout from './components/Layout';
import { Spinner } from './components/ui';
import NotFound from './pages/NotFound';
import Login, { AppGoogle } from './pages/Login';
import Home from './pages/Home';
import Profile from './pages/Profile';
import Friends from './pages/Friends';
import Messages from './pages/Messages';
import { Group, Groups, Hashtag, Notifications, PostPage, Saved, Search } from './pages/Misc';
import { PageView, PagesList } from './pages/Pages';
import { EventView, EventsList } from './pages/Events';
import { ListingView, Marketplace } from './pages/Marketplace';
import Menu from './pages/Menu';
import Onboarding from './pages/Onboarding';
import Watch, { Memories } from './pages/Watch';
import Settings from './pages/Settings';
import Admin from './pages/Admin';
import Legal from './pages/Legal';
import ResetPassword from './pages/ResetPassword';
import { useLocation } from 'react-router-dom';
import { useLang } from './i18n';
import { applyTheme, loadDesign } from './theme';
import './styles.css';
import './designs.css';
import './install';
import InstallPrompt from './components/InstallPrompt';
import UpdateBanner from './components/UpdateBanner';
import { trackVisit } from './visit';

if (/TokAppNative/.test(navigator.userAgent)) document.documentElement.classList.add('native');
applyTheme();
loadDesign();
window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', () => applyTheme());

function Routed() {
  const { user, loading } = useApp();
  useLang(); // re-render everything when the interface language changes
  const { pathname } = useLocation();
  // pages anyone can open, logged in or not
  if (pathname === '/privacy') { if (!loading && !user) trackVisit(); return <Legal doc="privacy" />; }
  if (pathname === '/terms') return <Legal doc="terms" />;
  if (pathname === '/reset') return <ResetPassword />;
  if (pathname === '/app-google') return <AppGoogle />;
  if (loading) return <div className="boot"><Spinner /></div>;
  if (!user) { trackVisit(); return <Login />; }
  if (user.onboarded === 0) return <Onboarding />;
  return (
    <CallProvider>
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="profile/:id" element={<Profile />} />
        <Route path="friends" element={<Friends />} />
        <Route path="messages" element={<Messages />} />
        <Route path="messages/:id" element={<Messages />} />
        <Route path="messages/g/:chatId" element={<Messages />} />
        <Route path="notifications" element={<Notifications />} />
        <Route path="groups" element={<Groups />} />
        <Route path="groups/:id" element={<Group />} />
        <Route path="search" element={<Search />} />
        <Route path="saved" element={<Saved />} />
        <Route path="post/:id" element={<PostPage />} />
        <Route path="settings" element={<Settings />} />
        <Route path="hashtag/:tag" element={<Hashtag />} />
        <Route path="pages" element={<PagesList />} />
        <Route path="pages/:id" element={<PageView />} />
        <Route path="events" element={<EventsList />} />
        <Route path="events/:id" element={<EventView />} />
        <Route path="marketplace" element={<Marketplace />} />
        <Route path="marketplace/:id" element={<ListingView />} />
        <Route path="menu" element={<Menu />} />
        <Route path="watch" element={<Watch />} />
        <Route path="memories" element={<Memories />} />
        <Route path="admin" element={<Admin />} />
        {/* after signing in from one of these addresses, go to the feed */}
        {['login', 'register', 'signup', 'index.html'].map((p) => <Route key={p} path={p} element={<Navigate to="/" replace />} />)}
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
    </CallProvider>
  );
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <AppProvider><Routed /><InstallPrompt /><UpdateBanner /></AppProvider>
    </BrowserRouter>
  </StrictMode>,
);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
