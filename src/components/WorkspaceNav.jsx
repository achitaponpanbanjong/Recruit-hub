import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { getAvatar } from './AvatarPicker';
import NotificationBell from './NotificationBell';
import { useEffect, useMemo, useRef, useState } from 'react';

const links = [
  ['Dashboard', '/dashboard'],
  ['Candidates', '/candidates'],
  ['Positions', '/positions'],
  ['Reports', '/reports'],
  ['About', '/about'],
];

function HeaderIcon({ type, size = 15 }) {
  const props = {
    width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
    stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round',
    strokeLinejoin: 'round', 'aria-hidden': true,
  };

  const shapes = {
    calendar: <><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /></>,
    help: <><circle cx="12" cy="12" r="9" /><path d="M9.7 9a2.5 2.5 0 1 1 4.2 1.8c-1.1 1-1.9 1.3-1.9 2.7M12 17h.01" /></>,
    bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" /></>,
  };

  return <svg {...props}>{shapes[type]}</svg>;
}

function formatShortDate(value) {
  if (!value) return '';
  const d = new Date(value + 'T00:00:00');
  if (isNaN(d)) return value;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function formatDateRangeLabel(dateFrom, dateTo) {
  if (!dateFrom || !dateTo) return 'ทุกช่วงเวลา';
  const yearTo = new Date(dateTo + 'T00:00:00').getFullYear();
  return `${formatShortDate(dateFrom)} - ${formatShortDate(dateTo)}, ${yearTo}`;
}

function FilterDropdown({ className, label, icon, children, open, onToggle, onClose, active }) {
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e) => {
      if (ref.current && !ref.current.contains(e.target)) onClose();
    };
    const handleKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open, onClose]);

  return (
    <div className="dash-filter-wrap" ref={ref} style={{ position: 'relative' }}>
      <button type="button" className={`${className} ${active ? 'is-active' : ''}`} onClick={onToggle} aria-expanded={open} aria-haspopup="listbox" title={label}>
        {icon}<span>{label}</span>
        <span className={`dash-chevron ${open ? 'open' : ''}`} aria-hidden="true">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg>
        </span>
      </button>
      {open && <div className="dash-filter-panel">{children}</div>}
    </div>
  );
}

// รายการตัวเลือก + ช่องค้นหา (แสดงช่องค้นหาเมื่อมีมากกว่า 6 รายการ)
function OptionList({ title, allLabel, options, value, onPick, emptyText }) {
  const [q, setQ] = useState('');
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? options.filter((o) => String(o).toLowerCase().includes(s)) : options;
  }, [options, q]);
  return (
    <>
      <div className="dash-filter-panel-heading">{title}</div>
      {options.length > 6 && (
        <input className="dash-filter-search" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหา…" />
      )}
      <ul className="dash-filter-panel-list">
        <li>
          <button type="button" className={!value ? 'selected' : ''} onClick={() => onPick('')}>
            <span>{allLabel}</span>{!value && <span className="filter-check">✓</span>}
          </button>
        </li>
        {shown.map((o) => (
          <li key={o}>
            <button type="button" className={value === o ? 'selected' : ''} onClick={() => onPick(o)}>
              <span>{o}</span>{value === o && <span className="filter-check">✓</span>}
            </button>
          </li>
        ))}
        {!shown.length && <li className="dash-filter-empty">{emptyText}</li>}
      </ul>
    </>
  );
}

const isoDate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const daysBack = (n) => { const to = new Date(); const from = new Date(); from.setDate(from.getDate() - n); return [isoDate(from), isoDate(to)]; };
const DATE_PRESETS = [
  ['ทั้งหมด', () => ['', '']],
  ['7 วัน', () => daysBack(7)],
  ['30 วัน', () => daysBack(30)],
  ['90 วัน', () => daysBack(90)],
  ['เดือนนี้', () => { const n = new Date(); return [isoDate(new Date(n.getFullYear(), n.getMonth(), 1)), isoDate(n)]; }],
  ['เดือนที่แล้ว', () => { const n = new Date(); return [isoDate(new Date(n.getFullYear(), n.getMonth() - 1, 1)), isoDate(new Date(n.getFullYear(), n.getMonth(), 0))]; }],
];

export default function WorkspaceNav({
  dashboardFilters,
  dashboardOptions,
  dashboardDefaults,
  onDashboardFilterChange,
  onDashboardFilterApply,
}) {
  const { logout, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);

  const [profileOpen, setProfileOpen] = useState(false);
  const [dateOpen, setDateOpen] = useState(false);
  const [recruiterOpen, setRecruiterOpen] = useState(false);
  const [positionOpen, setPositionOpen] = useState(false);
  const [draftFrom, setDraftFrom] = useState(dashboardFilters?.date_from || '');
  const [draftTo, setDraftTo] = useState(dashboardFilters?.date_to || '');

  useEffect(() => {
    setDraftFrom(dashboardFilters?.date_from || '');
    setDraftTo(dashboardFilters?.date_to || '');
  }, [dashboardFilters?.date_from, dashboardFilters?.date_to]);

  // เมนูมือถือ: ปิดเมื่อเปลี่ยนหน้า / กด Esc / ขยายจอกลับเป็นคอม
  useEffect(() => { setMenuOpen(false); }, [location.pathname]);
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e) => { if (e.key === 'Escape') setMenuOpen(false); };
    const onResize = () => { if (window.innerWidth > 1050) setMenuOpen(false); };
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    document.body.classList.add('menu-open');
    return () => {
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
      document.body.classList.remove('menu-open');
    };
  }, [menuOpen]);

  const username = user?.username || 'user';
  const avatar = getAvatar(username);

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const hasDashboardFilters =
    !!dashboardFilters && !!onDashboardFilterChange && !!onDashboardFilterApply;

  const applyRange = (from, to) => {
    if (!!from !== !!to || (from && to && from > to)) return;
    const next = { ...dashboardFilters, date_from: from, date_to: to };
    setDraftFrom(from); setDraftTo(to);
    onDashboardFilterChange('date_from', from);
    onDashboardFilterChange('date_to', to);
    onDashboardFilterApply(next);
    setDateOpen(false);
  };
  const applyDateRange = () => applyRange(draftFrom, draftTo);

  const selectRecruiter = (value) => {
    const next = { ...dashboardFilters, recruiter: value };
    onDashboardFilterChange('recruiter', value);
    onDashboardFilterApply(next);
    setRecruiterOpen(false);
  };

  const selectPosition = (value) => {
    const next = { ...dashboardFilters, position: value };
    onDashboardFilterChange('position', value);
    onDashboardFilterApply(next);
    setPositionOpen(false);
  };

  const def = dashboardDefaults || {};
  const dateChanged = (dashboardFilters?.date_from || '') !== (def.date_from || '') || (dashboardFilters?.date_to || '') !== (def.date_to || '');
  const anyChanged = dateChanged || !!dashboardFilters?.recruiter || !!dashboardFilters?.position;
  const resetFilters = () => {
    const next = { ...dashboardFilters, date_from: def.date_from || '', date_to: def.date_to || '', recruiter: '', position: '' };
    ['date_from', 'date_to', 'recruiter', 'position'].forEach((k) => onDashboardFilterChange(k, next[k]));
    onDashboardFilterApply(next);
  };
  const rangeInvalid = !!draftFrom !== !!draftTo || (draftFrom && draftTo && draftFrom > draftTo);

  const recruiters = dashboardOptions?.recruiters || [];
  const positions = dashboardOptions?.positions || [];
  const recruiterLabel = dashboardFilters?.recruiter || 'All RC';
  const positionLabel = dashboardFilters?.position || 'All Position';

  return (
    <header className="dash-nav">

      {/* มือถือ/แท็บเล็ตเล็ก — ปุ่มเมนู (ซ่อนบนจอกว้าง) */}
      <button type="button" className={`dash-burger ${menuOpen ? 'open' : ''}`} aria-label="เมนู" aria-expanded={menuOpen} onClick={() => setMenuOpen((v) => !v)}>
        <span /><span /><span />
      </button>

      {/* LEFT — BRAND: same on every page */}
      <NavLink to="/dashboard" className="dash-brand" aria-label="RecruitHUB">
        <img className="dash-brand-logo" src="/bjc-bigc-logo.png" alt="BJC / Big C" />
        <span>RecruitHUB</span>
      </NavLink>

      {/* CENTER — NAVIGATION */}
      <nav className="dash-links" aria-label="Workspace navigation">
        {links.map(([label, path]) => (
          <NavLink
            key={path}
            to={path}
            className={({ isActive }) => (isActive ? 'active' : '')}
          >
            {label}
          </NavLink>
        ))}
      </nav>

      {/* RIGHT — ACTIONS */}
      <div className="dash-actions">

        {hasDashboardFilters && (
          <>
            <FilterDropdown
              className="dash-date"
              active={dateChanged}
              icon={<HeaderIcon type="calendar" size={14} />}
              label={formatDateRangeLabel(dashboardFilters.date_from, dashboardFilters.date_to)}
              open={dateOpen}
              onToggle={() => { setDateOpen(v => !v); setRecruiterOpen(false); setPositionOpen(false); }}
              onClose={() => setDateOpen(false)}
            >
              <div className="dash-filter-panel-body">
                <div className="dash-filter-title">ช่วงเวลา</div>
                <div className="dash-presets">
                  {DATE_PRESETS.map(([name, get]) => (
                    <button type="button" key={name} onClick={() => { const [f, t] = get(); applyRange(f, t); }}>{name}</button>
                  ))}
                </div>
                <label>
                  <span>From</span>
                  <input type="date" value={draftFrom} max={draftTo || undefined} onChange={e => setDraftFrom(e.target.value)} />
                </label>
                <label>
                  <span>To</span>
                  <input type="date" value={draftTo} min={draftFrom || undefined} onChange={e => setDraftTo(e.target.value)} />
                </label>
                {draftFrom && draftTo && draftFrom > draftTo && <div className="dash-filter-hint">วันที่เริ่มต้องไม่เกินวันที่สิ้นสุด</div>}
                <button type="button" className="dash-filter-apply" onClick={applyDateRange} disabled={rangeInvalid}>Apply</button>
              </div>
            </FilterDropdown>

            <FilterDropdown
              className="dash-filter"
              active={!!dashboardFilters?.recruiter}
              label={recruiterLabel}
              open={recruiterOpen}
              onToggle={() => { setRecruiterOpen(v => !v); setDateOpen(false); setPositionOpen(false); }}
              onClose={() => setRecruiterOpen(false)}
            >
              <OptionList title="Recruiter" allLabel="All RC" options={recruiters} value={dashboardFilters?.recruiter || ''} onPick={selectRecruiter} emptyText="ไม่พบ Recruiter" />
            </FilterDropdown>

            <FilterDropdown
              className="dash-filter"
              active={!!dashboardFilters?.position}
              label={positionLabel}
              open={positionOpen}
              onToggle={() => { setPositionOpen(v => !v); setDateOpen(false); setRecruiterOpen(false); }}
              onClose={() => setPositionOpen(false)}
            >
              <OptionList title="Position" allLabel="All Position" options={positions} value={dashboardFilters?.position || ''} onPick={selectPosition} emptyText="ไม่พบตำแหน่ง" />
            </FilterDropdown>

            {anyChanged && <button type="button" className="dash-reset" onClick={resetFilters}>ล้างตัวกรอง</button>}
          </>
        )}

        <button className="dash-help" onClick={() => navigate('/help')} type="button">
          <span className="dash-action-icon">
            <HeaderIcon type="help" size={15} />
          </span>
          <span>Help &amp; Support</span>
        </button>

        <NotificationBell />

        {/* PROFILE — always the rightmost item */}
        <div className="profile-menu-wrap">
          <button
            className="nav-avatar"
            aria-label="Open profile menu"
            onClick={() => setProfileOpen(v => !v)}
            type="button"
          >
            <img src={avatar.src} alt="" />
          </button>

          {profileOpen && (
            <>
              <button
                className="profile-menu-backdrop"
                aria-label="Close profile menu"
                onClick={() => setProfileOpen(false)}
                type="button"
              />

              <div className="profile-menu">
                <div className="profile-menu-user">
                  <span className="profile-menu-avatar"><img src={avatar.src} alt="" /></span>
                  <div>
                    <strong>{user?.display_name || username}</strong>
                    <small>{user?.role || 'Recruiter'}</small>
                  </div>
                </div>

                <div className="profile-menu-divider" />

                <button
                  type="button"
                  onClick={() => {
                    setProfileOpen(false);
                    navigate('/profile');
                  }}
                >
                  Profile
                </button>

                <button type="button" onClick={handleLogout}>
                  Log out
                </button>
              </div>
            </>
          )}
        </div>

      </div>

      {menuOpen && (
        <>
          <button type="button" className="dash-mobile-backdrop" aria-label="ปิดเมนู" onClick={() => setMenuOpen(false)} />
          <div className="dash-mobile-menu" role="dialog" aria-label="เมนูนำทาง">
            <nav className="dmm-links" aria-label="Mobile navigation">
              {links.map(([label, path]) => (
                <NavLink key={path} to={path} className={({ isActive }) => (isActive ? 'active' : '')} onClick={() => setMenuOpen(false)}>{label}</NavLink>
              ))}
              <NavLink to="/help" className={({ isActive }) => (isActive ? 'active' : '')} onClick={() => setMenuOpen(false)}>Help &amp; Support</NavLink>
            </nav>

            {hasDashboardFilters && (
              <div className="dmm-filters">
                <div className="dmm-title">ตัวกรอง</div>
                <div className="dash-presets">
                  {DATE_PRESETS.map(([name, get]) => (
                    <button type="button" key={name} onClick={() => { const [f, t] = get(); applyRange(f, t); }}>{name}</button>
                  ))}
                </div>
                <div className="dmm-dates">
                  <label><span>From</span><input type="date" value={draftFrom} max={draftTo || undefined} onChange={(e) => setDraftFrom(e.target.value)} /></label>
                  <label><span>To</span><input type="date" value={draftTo} min={draftFrom || undefined} onChange={(e) => setDraftTo(e.target.value)} /></label>
                </div>
                {rangeInvalid && <div className="dash-filter-hint">เลือกวันที่ให้ครบ และวันที่เริ่มต้องไม่เกินวันที่สิ้นสุด</div>}
                <button type="button" className="dash-filter-apply" onClick={applyDateRange} disabled={rangeInvalid}>Apply ช่วงเวลา</button>
                <label className="dmm-select"><span>Recruiter</span>
                  <select value={dashboardFilters?.recruiter || ''} onChange={(e) => { selectRecruiter(e.target.value); }}>
                    <option value="">All RC</option>
                    {recruiters.map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                </label>
                <label className="dmm-select"><span>Position</span>
                  <select value={dashboardFilters?.position || ''} onChange={(e) => { selectPosition(e.target.value); }}>
                    <option value="">All Position</option>
                    {positions.map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                </label>
                {anyChanged && <button type="button" className="dmm-reset" onClick={resetFilters}>ล้างตัวกรอง</button>}
              </div>
            )}
          </div>
        </>
      )}
    </header>
  );
}