import { useEffect, useMemo, useState } from 'react';
import WorkspaceNav from '../components/WorkspaceNav';
import { api } from '../services/api';
import { cacheFresh, cacheGet, cacheSet } from '../services/dataCache';
import LoadingBanner from '../components/LoadingBanner';
import { useAuth } from '../context/AuthContext';

// ค่าเริ่มต้น: ไม่กรองวันที่ = แสดงข้อมูลทั้งหมดในระบบ
const DEFAULT_FILTERS = { date_from: '', date_to: '', recruiter: '', position: '' };

// จำตัวกรองล่าสุดของผู้ใช้ (รีเฟรชแล้วกลับมาที่เดิม)
const FILTER_KEY = (u) => `recruithub_dash_filters_${u || 'user'}`;
function readSavedFilters(u) {
  try {
    const raw = JSON.parse(localStorage.getItem(FILTER_KEY(u)) || 'null');
    if (!raw || typeof raw !== 'object') return DEFAULT_FILTERS;
    return {
      date_from: String(raw.date_from || ''), date_to: String(raw.date_to || ''),
      recruiter: String(raw.recruiter || ''), position: String(raw.position || ''),
    };
  } catch (_) { return DEFAULT_FILTERS; }
}
function saveFilters(u, f) {
  try { localStorage.setItem(FILTER_KEY(u), JSON.stringify(f)); } catch (_) {}
}

function Icon({name, size=16, strokeWidth=1.8}) {
  const common = { width:size, height:size, viewBox:'0 0 24 24', fill:'none', stroke:'currentColor', strokeWidth, strokeLinecap:'round', strokeLinejoin:'round', 'aria-hidden':true };
  const paths = {
    users:<><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></>,
    search:<><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></>,
    message:<><path d="M21 11.5a8 8 0 0 1-8.5 8A9.5 9.5 0 0 1 7 18l-4 1 1.2-3.5A8 8 0 0 1 4 11.5a8 8 0 0 1 8.5-8A8 8 0 0 1 21 11.5Z"/><path d="M8 11h.01M12 11h.01M16 11h.01"/></>,
    file:<><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6M8 13h8M8 17h6"/></>,
    clock:<><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
    check:<><circle cx="12" cy="12" r="9"/><path d="m8.5 12 2.3 2.3 4.7-5"/></>,
    x:<><circle cx="12" cy="12" r="9"/><path d="m9 9 6 6M15 9l-6 6"/></>,
    bolt:<><path d="m13 2-9 12h7l-1 8 9-12h-7l1-8Z"/></>,
    target:<><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/></>,
    chevron:<path d="m9 18 6-6-6-6"/>,
  };
  return <svg {...common}>{paths[name]}</svg>;
}

const fmt = (n) => Number(n || 0).toLocaleString('en-US');
const pct = (n) => `${Number(n || 0).toFixed(1)}%`;
const rate = (n) => (n == null ? '—' : pct(n));

function Empty({children='ไม่พบข้อมูล'}) { return <div className="dashboard-empty">{children}</div>; }

export default function Dashboard() {
  const { user } = useAuth();
  const username = user?.username;
  const [filters, setFilters] = useState(() => readSavedFilters(username));
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async (nextFilters = filters, { force } = {}) => {
    // มีแคชของตัวกรองนี้: แสดงทันที (ไม่ขึ้นแถบโหลด) ถ้าเก่าแล้วค่อยโหลดใหม่เงียบๆ
    const key = `dashboard:${username}:${JSON.stringify(nextFilters)}`;
    const hit = force ? null : cacheGet(key);
    const silent = !!hit;
    if (hit) { setData(hit.data); setError(''); setLoading(false); if (cacheFresh(hit)) return; }
    else { setLoading(true); setError(''); }
    try {
      const token = localStorage.getItem('recruithub_token');
      const res = await api('dashboard', { token, filters: nextFilters });
      if (!res.success) throw new Error(res.message || 'โหลด Dashboard ไม่สำเร็จ');
      cacheSet(key, res);
      setData(res);
      saveFilters(username, nextFilters);
      // sync filters กลับจาก response เผื่อ backend normalize ค่าต่างจากที่ส่งไป
      // (เช่น เคลียร์ recruiter ให้ตัวเองถ้าไม่ใช่ ADMIN)
      if (res.filters) setFilters(f => ({ ...f, ...res.filters }));
    } catch (e) {
      if (!silent) setError(e.message || 'โหลดข้อมูลไม่สำเร็จ');
    } finally { if (!silent) setLoading(false); }
  };

  useEffect(() => { load(filters); }, []);

  const options = data?.options || { recruiters: [], positions: [] };
  const k = data?.kpis || {};
  const funnel = data?.funnel || [];
  const perf = data?.recruitment_performance || [];
  const attention = data?.candidate_attention || [];
  const positions = data?.position_performance || [];
  const trend = data?.hiring_trend || [];

  const maxTrend = Math.max(1, ...trend.map(x => Number(x.count || 0)));
  const trendPoints = useMemo(() => {
    if (!trend.length) return '';
    const width = 273, height = 105, left = 35, top = 15;
    return trend.map((p, i) => {
      const x = trend.length === 1 ? left + width / 2 : left + (i * width / (trend.length - 1));
      const y = top + height - ((Number(p.count || 0) / maxTrend) * height);
      return `${x},${y}`;
    }).join(' ');
  }, [trend, maxTrend]);

  // อัปเดตค่า filter ใน state ทันทีที่ผู้ใช้เลือกในปฏิทิน/dropdown (ยังไม่ยิง API)
  const updateFilter = (key, value) => setFilters(f => ({ ...f, [key]: value }));

  // ยิง API จริงตอนกด "Apply" (หรือ WorkspaceNav เรียกอัตโนมัติเมื่อเลือกเสร็จ)
  const apply = (nextFilters = filters) => load(nextFilters);

  return (
    <>
      <WorkspaceNav
        dashboardFilters={filters}
        dashboardOptions={options}
        dashboardDefaults={DEFAULT_FILTERS}
        onDashboardFilterChange={updateFilter}
        onDashboardFilterApply={apply}
      />
      <div className="dashboard-ref-page">
        <main className={`dashboard-ref-main ${loading ? 'is-loading' : ''}`} aria-busy={loading}>
          <LoadingBanner show={loading} />
          {error && <div className="dashboard-api-error">{error}</div>}
          {!loading && !error && data?.meta?.empty && <div style={{margin:'0 0 14px',padding:'12px 16px',border:'1px solid #dfe6ef',borderRadius:12,background:'#fff',color:'#59708f',fontSize:13}}>ไม่พบข้อมูลตามตัวกรองที่เลือก</div>}

          <section className="ref-hero">
            <div className="ref-hero-image"><img src="/dashboard_image.png" alt="RecruitHUB dashboard illustration" /><div className="ref-fade" /><div className="ref-hero-shade" /></div>
            <div className="ref-hero-copy"><div className="ref-eyebrow"><span>•</span> WE SOURCE <span>•</span> WE MATCH <span>•</span> WE HIRE</div><h1>Talent That Delivers.</h1><p>Behind every data point is a person. Behind every hire is a future.</p></div>
            <div className="ref-badge badge-match"><Icon name="bolt" size={13} /> Real Data</div>
            {k.target != null && <div className="ref-badge badge-campaign"><Icon name="target" size={13} /> {fmt(k.target)} Target</div>}
          </section>

          <section className="ref-kpis">
            {[
              ['Total Candidates', fmt(k.total_candidates), '', 'up'],
              ['In Process', fmt(k.in_process), '', 'up'],
              ['Onboard', fmt(k.onboard), '', 'up'],
              ['Hire Rate', rate(k.hire_rate), '', 'up'],
              ['Pending / Hold', fmt(k.pending_stuck), '', 'down'],
            ].map(([title,value,trendValue,type]) => (
              <article className="ref-kpi" key={title}><div className="ref-kpi-title">{title}</div><div className="ref-kpi-row"><strong>{loading ? '—' : value}</strong>{trendValue && <span className={type === 'down' ? 'negative' : 'positive'}>{trendValue}</span>}</div></article>
            ))}
          </section>

          <section className="ref-panel ref-funnel">
            <div className="ref-funnel-row">
              {funnel.map((item,i) => <div className="ref-funnel-item" key={item.label}><div className={`funnel-box funnel-${i}`}><span className="funnel-icon"><Icon name={['users','search','message','file','clock','check','x'][i] || 'users'} size={16}/></span><div><span>{item.label}</span><strong>{fmt(item.value)}</strong></div></div>{i < funnel.length - 1 && <span className="funnel-arrow"><Icon name="chevron" size={16}/></span>}</div>)}
              {!loading && !funnel.length && <Empty />}
            </div>
          </section>

          <div className="ref-grid">
            <div className="ref-left">
              <div className="ref-top-grid">
                <section className="ref-panel ref-performance">
                  <div className="ref-section-title">RECRUITMENT PERFORMANCE</div>
                  <div className="ref-table-wrap">
                    <table><thead><tr><th>Recruiter</th><th>Candidates</th><th>Target</th><th>Onboarding</th><th>Hire Rate</th></tr></thead>
                      <tbody>{perf.map(r => <tr key={r.recruiter}><td>{r.recruiter}</td><td>{fmt(r.candidates)}</td><td>{fmt(r.target)}</td><td>{fmt(r.onboarding)}</td><td className={Number(r.hire_rate) >= 100 ? 'green-text' : ''}>{rate(r.hire_rate)}</td></tr>)}{!loading && !perf.length && <tr><td colSpan="5"><Empty /></td></tr>}</tbody>
                    </table>
                  </div>
                </section>

                <section className="ref-panel ref-trend">
                  <div className="ref-section-title">HIRING TREND</div>
                  {trend.length ? <svg viewBox="0 0 320 175" className="ref-chart" role="img" aria-label="Hiring trend chart"><g className="chart-grid"><line x1="28" x2="310" y1="20" y2="20"/><line x1="28" x2="310" y1="60" y2="60"/><line x1="28" x2="310" y1="100" y2="100"/><line x1="28" x2="310" y1="135" y2="135"/></g><polyline className="actual-line" points={trendPoints}/><g className="chart-labels">{trend.map((m,i) => { const x = 35 + (trend.length === 1 ? 136 : i * (273 / (trend.length - 1))); const step = Math.max(1, Math.ceil(trend.length / 8)); const last = trend.length - 1; const show = i % step === 0 && (last - i >= step || i === last) || i === last; if (!show) return null; return <text key={m.period} x={x} y={153} textAnchor={i === 0 ? 'start' : i === last ? 'end' : 'middle'}>{m.period}</text>; })}</g></svg> : <Empty>No onboarding dates in this selection</Empty>}
                  <div className="chart-legend"><span><i/> Onboarding</span></div>
                </section>
              </div>

              <section className="ref-panel ref-attention">
                <div className="ref-section-title">CANDIDATE ATTENTION <span className="attention-dot">!</span><span className="attention-sub">Action Required</span></div>
                <div className="ref-table-wrap"><table><thead><tr><th>Candidate</th><th>Recruiter</th><th>Position</th><th>Status</th><th>In Stage Since</th><th>Aging</th></tr></thead>
                  <tbody>{attention.map(r => <tr key={r.applicant_id}><td className="strong">{r.full_name}</td><td>{r.recruiter}</td><td>{r.position}</td><td>{r.stage}</td><td className="mono">{r.last_update || '—'}</td><td><span title={`เกณฑ์ ${r.threshold_days} วัน (AlertRules)`} className={`aging ${Number(r.aging_days) >= 2 * Number(r.threshold_days || 7) ? 'danger' : 'warn'}`}>{r.aging_days} days</span></td></tr>)}{!loading && !attention.length && <tr><td colSpan="6"><Empty>ไม่มีผู้สมัครที่ค้างเกินเกณฑ์</Empty></td></tr>}</tbody>
                </table></div>
              </section>
            </div>

            <section className="ref-panel ref-position">
             <div className="ref-position-inner">
              <div className="ref-section-title">POSITION PERFORMANCE</div>
              <div className="position-head"><span>Position</span><span>Candidates</span><span>Target</span><span>Onboarding</span><span>Hire Rate</span></div>
              <div className="position-list">
                {positions.map((r) => <div className="position-item" key={r.position}><div className="role"><b>{r.position}</b><div className="bar"><span style={{width:`${Math.min(100, Number(r.hire_rate || 0))}%`}}/></div></div><span>{fmt(r.candidates)}</span><span>{r.target > 0 ? fmt(r.target) : '—'}</span><span>{fmt(r.onboarding)}</span><strong>{rate(r.hire_rate)}</strong></div>)}
                {!loading && !positions.length && <Empty />}
              </div>
             </div>
            </section>
          </div>
        </main>
    </div>

  </>);
}