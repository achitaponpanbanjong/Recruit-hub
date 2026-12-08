import { useEffect, useMemo, useRef, useState } from 'react';
import WorkspacePage from '../components/WorkspacePage';
import LoadingBanner from '../components/LoadingBanner';
import { api } from '../services/api';
import { cacheFresh, cacheGet, cacheSet } from '../services/dataCache';
import { useAuth } from '../context/AuthContext';

const TABS = [['daily', 'Daily'], ['weekly', 'Weekly'], ['month', 'Month'], ['year', 'Year'], ['onboarding', 'Onboarding']];
const TITLE = { daily: 'Daily', weekly: 'Weekly', month: 'Monthly', year: 'Yearly', onboarding: 'Onboarding' };
const CMP = { daily: ['DoD', 'This day', 'Same day last week'], weekly: ['WoW', 'This week', 'Last week'], month: ['MoM', 'This month', 'Last month'], year: ['YoY', 'This year', 'Last year'] };
const monthRange = () => { const n = new Date(), y = n.getFullYear(), m = n.getMonth(); const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; return [iso(new Date(y, m, 1)), iso(new Date(y, m + 1, 0))]; };
const p2 = n => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
const defDate = t => (t === 'daily' || t === 'weekly' ? today() : t === 'year' ? today().slice(0, 4) : today().slice(0, 7));
const fmt = n => Number(n || 0).toLocaleString('en-US');
const fmtDay = v => { const [y, m, d] = String(v).split('-').map(Number); return y ? new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '-'; };
const fmtSalary = v => (v === '' || v == null ? '-' : isNaN(Number(v)) ? String(v) : Number(v).toLocaleString('en-US'));
const arrow = (v, u) => (v == null ? '—' : `${v >= 0 ? '▲ +' : '▼ '}${v.toFixed(1)}${u}`);

/* ---------- ตัวเลือกสัปดาห์ (จันทร์–อาทิตย์): คลิกวันไหนก็เลือกทั้งสัปดาห์ ---------- */
const isoOf = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const parseIso = v => { const [y, m, d] = String(v).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
const addD = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const mondayOf = d => addD(d, -((d.getDay() + 6) % 7));
const shortD = d => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function WeekPicker({ value, onChange }) {
  const mon = mondayOf(parseIso(value));
  const sun = addD(mon, 6);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState(new Date(mon.getFullYear(), mon.getMonth(), 1));
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const h = e => ref.current && !ref.current.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [open]);
  const go = d => onChange(isoOf(mondayOf(d)));
  const start = mondayOf(view);
  const weeks = Array.from({ length: 6 }, (_, i) => addD(start, i * 7));
  const todayD = new Date();
  return (
    <div className="rep-wk" ref={ref}>
      <button type="button" className="rep-wk-nav" aria-label="สัปดาห์ก่อนหน้า" onClick={() => go(addD(mon, -7))}>‹</button>
      <button type="button" className="rep-wk-btn" onClick={() => { setView(new Date(mon.getFullYear(), mon.getMonth(), 1)); setOpen(o => !o); }}>
        {shortD(mon)} – {shortD(sun)} {sun.getFullYear()}
      </button>
      <button type="button" className="rep-wk-nav" aria-label="สัปดาห์ถัดไป" onClick={() => go(addD(mon, 7))}>›</button>
      {open && (
        <div className="rep-wk-pop">
          <div className="rep-wk-head">
            <button type="button" onClick={() => setView(new Date(view.getFullYear(), view.getMonth() - 1, 1))}>‹</button>
            <b>{view.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</b>
            <button type="button" onClick={() => setView(new Date(view.getFullYear(), view.getMonth() + 1, 1))}>›</button>
          </div>
          <div className="rep-wk-row rep-wk-dow">{DOW.map(x => <span key={x}>{x}</span>)}</div>
          {weeks.map(ws => (
            <button type="button" key={isoOf(ws)} className={`rep-wk-row rep-wk-week${isoOf(ws) === isoOf(mon) ? ' on' : ''}`} onClick={() => { go(ws); setOpen(false); }}>
              {Array.from({ length: 7 }, (_, i) => { const d = addD(ws, i); return <span key={i} className={`${d.getMonth() !== view.getMonth() ? 'out' : ''}${isoOf(d) === isoOf(todayD) ? ' today' : ''}`}>{d.getDate()}</span>; })}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Trend({ t }) {
  const W = 1000, H = 180, n = t.values.length, max = Math.max(...t.values, 1);
  const pts = t.values.map((v, i) => [n > 1 ? (i * W) / (n - 1) : W / 2, H - 20 - (v / max) * (H - 50)]);
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(0)} ${p[1].toFixed(0)}`).join(' ');
  return (
    <>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="rep-svg">
        <path d={`${line} L${W} ${H - 10} L0 ${H - 10} Z`} className="rep-area" />
        <path d={line} className="rep-line" />
      </svg>
      <div className="rep-axis">{t.labels.map((l, i) => <span key={i}>{l}</span>)}</div>
    </>
  );
}

export default function Reports() {
  const { user } = useAuth();
  const [tab, setTab] = useState('daily');
  const [date, setDate] = useState(defDate('daily'));
  const [recruiter, setRecruiter] = useState('');
  const [position, setPosition] = useState('');
  const [basis, setBasis] = useState('current');
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(true);
  const [[obFrom, obTo], setObRange] = useState(monthRange);
  const [sel, setSel] = useState({ rec: null, week: null }); // เลือกจากตาราง Onboarding เพื่อกรองการ์ดด้านล่าง

  useEffect(() => {
    let live = true;
    setErr('');
    // แคชกลางของเว็บ: สลับหน้า/สลับแท็บแล้วกลับมาแสดงข้อมูลเดิมทันที ถ้าเก่าเกิน 60 วินาทีค่อยโหลดใหม่เงียบๆ
    const key = `report:${user?.username || ''}:${tab}|${date}|${recruiter}|${position}|${basis}|${tab === 'onboarding' ? `${obFrom}~${obTo}` : ''}`;
    const hit = cacheGet(key);
    if (hit) { setD(hit.data); setLoading(false); if (cacheFresh(hit)) return () => { live = false; }; } else setLoading(true);
    api('getReport', { token: localStorage.getItem('recruithub_token'), period: tab, date, recruiter, position, basis, ...(tab === 'onboarding' ? { date_from: obFrom, date_to: obTo } : {}) })
      .then(r => { if (!live) return; if (!r.success) throw new Error(r.message || 'โหลดรายงานไม่สำเร็จ'); cacheSet(key, r); setD(r); })
      .catch(e => { if (live && !hit) setErr(e.message); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [tab, date, recruiter, position, basis, obFrom, obTo, user?.username]);

  const pick = t => { setTab(t); setDate(defDate(t)); setSel({ rec: null, week: null }); };
  useEffect(() => { setSel({ rec: null, week: null }); }, [date, recruiter, obFrom, obTo]);
  const ready = d && d.period === tab;
  const ob = ready && tab === 'onboarding' ? d.onboarding : null;
  const shown = useMemo(() => (ob ? ob.people.filter(p => (sel.rec == null || (p.recruiter_key || p.recruiter) === sel.rec) && (sel.week == null || p.week === sel.week)) : []), [ob, sel]);
  const [cmpName, curL, prevL] = CMP[tab] || [];
  const dateInput = tab === 'onboarding'
    ? <div className="rep-range"><input type="date" value={obFrom} max={obTo} onChange={e => e.target.value && setObRange([e.target.value, obTo])} /><span>ถึง</span><input type="date" value={obTo} min={obFrom} onChange={e => e.target.value && setObRange([obFrom, e.target.value])} /></div>
    : tab === 'weekly'
    ? <WeekPicker value={date} onChange={setDate} />
    : tab === 'year'
    ? <input type="number" min="2000" max="2100" value={date} onChange={e => setDate(e.target.value)} />
    : <input type={tab === 'daily' ? 'date' : 'month'} value={date} onChange={e => e.target.value && setDate(e.target.value)} />;

  return (
    <WorkspacePage className="rep-page">
      <div className="rep-main">
        <LoadingBanner show={loading} />
        <nav className="rep-tabs card">
          <div>{TABS.map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => pick(k)}>{l}</button>)}</div>
        </nav>

        <section className="card">
          <div className="rep-head">
            <div>
              <h1>Report <em>{TITLE[tab]}.</em></h1>
            </div>
            <div className="rep-filters">
              {dateInput}
              {tab === 'onboarding' && (
                <select value={recruiter} onChange={e => setRecruiter(e.target.value)}>
                  <option value="">All Recruiter</option>{d?.options.recruiters.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              )}
              {tab !== 'onboarding' && <>
                <div className="rep-seg" title="วิธีนับสถานะ">
                  <button className={basis === 'current' ? 'on' : ''} onClick={() => setBasis('current')}>Current stage</button>
                  <button className={basis === 'history' ? 'on' : ''} onClick={() => setBasis('history')}>Reached (history)</button>
                </div>
                <select value={recruiter} onChange={e => setRecruiter(e.target.value)}>
                  <option value="">All Recruiter</option>{d?.options.recruiters.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
                <select value={position} onChange={e => setPosition(e.target.value)}>
                  <option value="">All Position</option>{d?.options.positions.map(o => <option key={o}>{o}</option>)}
                </select>
              </>}
            </div>
          </div>
          {err && <p className="rep-msg err">{err}</p>}

          {ob && (
            <div className="rep-kpis three">
              <div><small>ONBOARDED TODAY</small><b className="g">{fmt(ob.today)}</b></div>
              <div><small>WAITING ONBOARD</small><b className="a">{fmt(ob.waiting)}</b><span>เริ่มงานภายใน 14 วัน</span></div>
              <div><small>ONBOARDED IN RANGE</small><b>{fmt(ob.monthly)}</b><span>{arrow(ob.change, '%')} vs ช่วงก่อนหน้า</span></div>
            </div>
          )}

          {ready && tab !== 'onboarding' && (
            <div className="rep-kpis">
              {[['TOTAL', d.kpis.total, '', 'รายการทั้งหมดในช่วงเวลานี้'], ['INTERVIEW', d.kpis.interview, 'b'], ['ONBOARDING', d.kpis.onboarding, 'g'], ['REJECTED / CLOSED', d.kpis.closed, 'c']].map(([l, v, c, s]) => (
                <div key={l}>
                  <small>{l}</small><b className={c}>{fmt(v)}</b>
                  {s ? <span>{s}</span> : l.startsWith('REJECTED') ? null : <i className={`bar ${c}`} style={{ width: `${d.kpis.total ? (v / d.kpis.total) * 100 : 0}%` }} />}
                  {l.startsWith('REJECTED') && <span>{Object.entries(d.kpis.closed_breakdown).map(([k, n]) => `${k} ${fmt(n)}`).join(' · ') || '—'}</span>}
                </div>
              ))}
            </div>
          )}
          {ready && tab !== 'onboarding' && (
            <div className="rep-stages">{d.table.columns.map(s => <div key={s}><small>{s}</small><b>{fmt(d.kpis.counts[s])}</b></div>)}</div>
          )}
        </section>

        {ob && <>
          <section className="card">
            <h2>Onboarding <em>by Week.</em></h2>
            <div className="rep-scroll"><table className="rep-perf rep-ob">
              <thead><tr>
                <th className="l">RECRUITER</th>
                {ob.week_labels.map((w, i) => <th key={w} className={`rep-ob-h${sel.week === i + 1 && sel.rec == null ? ' on' : ''}`} onClick={() => setSel(sel.week === i + 1 && sel.rec == null ? { rec: null, week: null } : { rec: null, week: i + 1 })}>{w}</th>)}
                <th className="tot">TOTAL</th>
              </tr></thead>
              <tbody>
                {ob.table.rows.map(r => {
                  const k = r.recruiter_key || r.recruiter;
                  return (
                    <tr key={k}>
                      <td className={`l rep-ob-h${sel.rec === k && sel.week == null ? ' on' : ''}`} onClick={() => setSel(sel.rec === k && sel.week == null ? { rec: null, week: null } : { rec: k, week: null })}>{r.recruiter}</td>
                      {r.weeks.map((n, i) => <td key={i} className={n ? `rep-ob-c${sel.rec === k && sel.week === i + 1 ? ' on' : ''}` : ''} onClick={n ? () => setSel({ rec: k, week: i + 1 }) : undefined}>{n || ''}</td>)}
                      <td className="tot">{fmt(r.total)}</td>
                    </tr>
                  );
                })}
                {!ob.table.rows.length && <tr><td colSpan={ob.week_labels.length + 2} className="rep-empty">ไม่มีผู้สมัครที่ Onboarding ในช่วงนี้</td></tr>}
              </tbody>
              {ob.table.rows.length > 0 && <tfoot><tr><td className="l">Total</td>{ob.table.totals.map((n, i) => <td key={i}>{fmt(n)}</td>)}<td className="tot">{fmt(ob.table.total)}</td></tr></tfoot>}
            </table></div>
          </section>

          <section className="card">
            <div className="rep-ob-head">
              <div>
                <h2>รายละเอียดผู้สมัคร <em>({fmt(shown.length)})</em></h2>
                <p className="rep-sub">
                  {sel.rec == null && sel.week == null ? 'ผู้สมัครที่ Onboarding ในช่วงที่เลือก' : [sel.rec != null ? `Recruiter: ${ob.table.rows.find(r => (r.recruiter_key || r.recruiter) === sel.rec)?.recruiter || sel.rec}` : '', sel.week != null ? ob.week_labels[sel.week - 1] : ''].filter(Boolean).join(' · ')}
                </p>
              </div>
              {(sel.rec != null || sel.week != null) && <button type="button" className="rep-clear" onClick={() => setSel({ rec: null, week: null })}>ดูทั้งหมด</button>}
            </div>
            <div className="rep-ob-cards">
              {shown.map(p => (
                <article key={p.applicant_id} className="rep-ob-card">
                  <header><b>{p.full_name || '-'}</b><span className="rep-ob-st">{p.stage}</span></header>
                  <dl>
                    <div><dt>Recruiter</dt><dd>{p.recruiter}</dd></div>
                    <div><dt>กลุ่มงาน</dt><dd>{p.job_group || '-'}</dd></div>
                    <div><dt>ตำแหน่ง</dt><dd>{p.position || '-'}</dd></div>
                    <div><dt>วันที่ Onboarding</dt><dd>{fmtDay(p.ob_date)}</dd></div>
                    <div><dt>เงินเดือน</dt><dd>{fmtSalary(p.salary)}</dd></div>
                    <div><dt>รหัส</dt><dd>{p.applicant_id}</dd></div>
                  </dl>
                </article>
              ))}
              {!shown.length && <p className="rep-msg">ไม่มีผู้สมัครในตัวเลือกนี้</p>}
            </div>
          </section>
        </>}

        {ready && tab !== 'onboarding' && <>
          <section className="card">
            <h2>{cmpName} <em>Comparison.</em></h2>
            <p className="rep-sub">เทียบ {d.range.label} กับ {d.range.prev_label}</p>
            <div className="rep-scroll"><table className="rep-cmp">
              <thead><tr><th>METRIC</th><th>{curL}</th><th>{prevL}</th><th>CHANGE</th></tr></thead>
              <tbody>{d.comparison.map(r => (
                <tr key={r.metric}>
                  <td>{r.metric}</td>
                  <td><b>{r.unit ? `${r.cur.toFixed(1)}%` : fmt(r.cur)}</b></td>
                  <td>{r.unit ? `${r.prev.toFixed(1)}%` : fmt(r.prev)}</td>
                  <td><span className={`chg ${r.change == null ? '' : r.change >= 0 ? 'up' : 'down'}`}>{arrow(r.change, r.unit ? 'pp' : '%')}</span></td>
                </tr>))}
              </tbody>
            </table></div>
          </section>

          <section className="card">
            <h2>{TITLE[tab]} Recruitment Performance</h2>
            <div className="rep-scroll"><table className="rep-perf">
              <thead><tr><th className="l">RECRUITER</th>{d.table.columns.map(c => <th key={c}>{c.toUpperCase()}</th>)}<th className="tot">TOTAL</th></tr></thead>
              <tbody>
                {d.table.rows.map(r => (
                  <tr key={r.recruiter}><td className="l">{r.recruiter}</td>{d.table.columns.map(c => <td key={c}>{r.counts[c] ? fmt(r.counts[c]) : '-'}</td>)}<td className="tot">{fmt(r.total)}</td></tr>
                ))}
                {!d.table.rows.length && <tr><td colSpan={d.table.columns.length + 2} className="rep-empty">ไม่มีข้อมูลในช่วงเวลานี้</td></tr>}
              </tbody>
              {d.table.rows.length > 0 && <tfoot><tr><td className="l">Total</td>{d.table.columns.map(c => <td key={c}>{fmt(d.table.totals[c])}</td>)}<td className="tot">{fmt(d.kpis.total)}</td></tr></tfoot>}
            </table></div>
          </section>

          <section className="card">
            <h2>{TITLE[tab]} Trend</h2>
            <p className="rep-sub">{d.trend.title}</p>
            <Trend t={d.trend} />
          </section>
        </>}
      </div>
    </WorkspacePage>
  );
}