import { useState } from 'react';
import { NavLink } from 'react-router-dom';
import { Download, Mail, Menu, X } from 'lucide-react';
import { isPublicPathEnabled } from '../data/publicFeatures';

const links = [
  { to: '/selector', label: '面試題目篩選' },
  { to: '/calendar', label: '招考行事曆' },
  { to: '/scores-map', label: '筆試門檻地圖' },
  { to: '/venues', label: '試場資訊' },
  { to: '/experience', label: '經驗分享' },
  { to: '/salary', label: '年薪計算機' },
  { to: '/number-trainer', label: '大寫數字訓練器' },
  { to: '/check-game', label: '支票審查員' },
].filter((link) => isPublicPathEnabled(link.to));

export function NavBar() {
  const [open, setOpen] = useState(false);
  const closeNav = () => setOpen(false);

  return (
    <header className="site-nav" onKeyDown={(event) => { if (event.key === 'Escape') closeNav(); }}>
      <div className="container site-nav-inner">
        <NavLink to="/" className="nav-brand" onClick={closeNav}>
          <img className="nav-brand-logo" src="/favicon.svg" alt="" width={28} height={28} />
          <span>公股銀行新手村</span>
        </NavLink>
        <button
          className="nav-toggle"
          type="button"
          aria-label="選單"
          aria-controls="site-links"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? <X size={22} /> : <Menu size={22} />}
        </button>
        <nav id="site-links" aria-label="主要導覽" className={`nav-links ${open ? 'is-open' : ''}`}>
          {links.map((item) => (
            <NavLink key={item.to} to={item.to} className={({ isActive }) => (isActive ? 'is-active' : '')} onClick={closeNav}>
              {item.label}
            </NavLink>
          ))}
          <div className="nav-tools">
            <a href="https://forms.gle/2Yw4mvY91sj1uKcU8" target="_blank" rel="noreferrer" onClick={closeNav}>
              <Mail size={16} />聯絡我們
            </a>
            <a className="nav-pdf" href="/20260515bank123.pdf" target="_blank" rel="noreferrer" onClick={closeNav}>
              <Download size={16} />題庫 PDF
            </a>
          </div>
        </nav>
      </div>
    </header>
  );
}
