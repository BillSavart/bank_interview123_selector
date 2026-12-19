import { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { ChevronDown, Download, Mail, Menu, X } from 'lucide-react';
import { isPublicPathEnabled } from '../data/publicFeatures';

const examLinks = [
  { to: '/selector', label: '面試題目篩選' },
  { to: '/calendar', label: '招考行事曆' },
  { to: '/scores-map', label: '筆試門檻地圖' },
  { to: '/certificates', label: '證照專區' },
  { to: '/venues', label: '試場資訊' },
];

const links = [
  { to: '/experience', label: '經驗分享' },
  { to: '/salary', label: '年薪計算機' },
].filter((link) => isPublicPathEnabled(link.to));

const gameLinks = [
  { to: '/number-trainer', label: '大寫數字訓練器' },
  { to: '/check-game', label: '支票審查員' },
].filter((link) => isPublicPathEnabled(link.to));

type NavGroup = 'exam' | 'game';

export function NavBar() {
  const [open, setOpen] = useState(false);
  const [openGroup, setOpenGroup] = useState<NavGroup | null>(null);
  const { pathname } = useLocation();

  const closeNav = () => {
    setOpen(false);
    setOpenGroup(null);
  };

  const renderLinks = (items: typeof links) => items.map((item) => (
    <NavLink key={item.to} to={item.to} className={({ isActive }) => (isActive ? 'is-active' : '')} onClick={closeNav}>
      {item.label}
    </NavLink>
  ));

  const renderGroup = (group: NavGroup, label: string, items: typeof links) => {
    const expanded = openGroup === group;
    const active = items.some(({ to }) => pathname === to || pathname.startsWith(`${to}/`));
    const id = `site-links-${group}`;

    return (
      <div className="nav-group" onKeyDown={(event) => {
        if (event.key !== 'Escape' || !expanded) return;
        event.stopPropagation();
        setOpenGroup(null);
        event.currentTarget.querySelector('button')?.focus();
      }}>
        <button
          className={`nav-group-toggle${active ? ' is-active' : ''}`}
          type="button"
          aria-controls={id}
          aria-expanded={expanded}
          onClick={() => setOpenGroup((current) => current === group ? null : group)}
        >
          {label}
          <ChevronDown size={15} aria-hidden="true" />
        </button>
        <div className="nav-group-links" id={id} hidden={!expanded}>
          {renderLinks(items)}
        </div>
      </div>
    );
  };

  return (
    <header className="site-nav" onKeyDown={(event) => { if (event.key === 'Escape') closeNav(); }}>
      <nav className="container site-nav-inner" aria-label="主要導覽">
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
          onClick={() => { if (open) closeNav(); else setOpen(true); }}
        >
          {open ? <X size={22} /> : <Menu size={22} />}
        </button>
        <div id="site-links" className={`nav-panel ${open ? 'is-open' : ''}`}>
          <div className="container nav-panel-inner">
            <div className="nav-links">
              {renderGroup('exam', '考試專區', examLinks)}
              {renderLinks(links)}
              {gameLinks.length > 0 && renderGroup('game', '遊戲專區', gameLinks)}
            </div>
            <div className="nav-tools">
              <a href="https://forms.gle/2Yw4mvY91sj1uKcU8" target="_blank" rel="noreferrer" onClick={closeNav}>
                <Mail size={16} />聯絡我們
              </a>
              <a className="nav-pdf" href="/20260515bank123.pdf" target="_blank" rel="noreferrer" onClick={closeNav}>
                <Download size={16} />題庫 PDF
              </a>
            </div>
          </div>
        </div>
      </nav>
    </header>
  );
}
