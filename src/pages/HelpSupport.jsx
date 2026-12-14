import { useCallback, useEffect, useMemo, useState } from 'react';
import WorkspaceNav from '../components/WorkspaceNav';
import { useAuth } from '../context/AuthContext';
import { cacheFresh, cacheGet } from '../services/dataCache';
import LoadingBanner from '../components/LoadingBanner';
import { api } from '../services/api';
import {
  PRIORITIES, STATUSES, TYPES, Stepper, TicketModal, AnnounceModal, AnnouncementView,
  createTicket, fmtDateTime, isSuper, listAnnouncements, listTickets, statusTh,
} from '../components/NotificationBell';

/* ลำดับการ์ด (แถว 2: ขอความช่วยเหลือ / Complaint) */
const TOPICS = [
  { key: 'report', color: 'orange', icon: <><path d="M12 9v3.75" /><path d="M2.697 16.126 10.051 3.378c.866-1.5 3.032-1.5 3.898 0l7.354 12.748c.866 1.5-.217 3.374-1.949 3.374H4.646c-1.732 0-2.815-1.874-1.949-3.374Z" /><path d="M12 15.75h.01" /></> },
  { key: 'improvement', color: 'blue', icon: <><circle cx="12" cy="12" r="9" /><path d="M12 9v6M9 12h6" /></> },
  { key: 'group', color: 'purple', icon: <><path d="M4 19V9M10 19V5M16 19v-7M22 19H2" /></> },
  { key: 'assist', color: 'yellow', icon: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="3.5" /><path d="m5.6 5.6 3.9 3.9M14.5 14.5l3.9 3.9M18.4 5.6l-3.9 3.9M9.5 14.5l-3.9 3.9" /></> },
  { key: 'complaint', color: 'pink', icon: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" /><path d="M10 21h4" /></> },
];

const EMPTY = { subject: '', description: '', priority: 'normal', contact: '', job_group: '', position: '', zone: '', branch: '', store_code: '' };

function Chevron() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="m9 18 6-6-6-6" /></svg>;
}

/* Field อยู่นอก component เพื่อไม่ให้ input เสีย focus ทุกครั้งที่พิมพ์ */
function Field({ label, hint, required, error, children, wide }) {
  return (
    <label className={`hs-field ${wide ? 'wide' : ''}`}>
      <span className="hs-lbl">{label}{required && <i>*</i>}{hint && <small>{hint}</small>}</span>
      {children}
      {error && <span className="hs-ferr">{error}</span>}
    </label>
  );
}

function RequestModal({ type, user, onClose, onCreated }) {
  const [f, setF] = useState({ ...EMPTY, subject: type === 'group' ? '' : '' });
  const [errs, setErrs] = useState({});
  const [busy, setBusy] = useState(false);
  const [fail, setFail] = useState('');
  const isGroup = type === 'group';
  const OTHER = '__other__';
  const [groupMap, setGroupMap] = useState({});   // { กลุ่มงาน: [ตำแหน่ง] } จากชีต Ref
  const [optLoading, setOptLoading] = useState(isGroup);
  const [jgSel, setJgSel] = useState('');
  const [posSel, setPosSel] = useState('');
  useEffect(() => {
    if (!isGroup) return undefined;
    let alive = true;
    (async () => {
      try {
        const tk = (() => { try { return localStorage.getItem('recruithub_token'); } catch { return null; } })();
        const res = await api('candidate_options', { token: tk });
        const o = res && res.success ? res.options || {} : {};
        const m = {};
        if (Array.isArray(o.ref) && o.ref.length) {
          o.ref.forEach((r) => { if (!r.job_group) return; (m[r.job_group] = m[r.job_group] || []); if (r.position_name && !m[r.job_group].includes(r.position_name)) m[r.job_group].push(r.position_name); });
        } else if (o.groups) {
          Object.keys(o.groups).forEach((g) => { m[g] = [...(o.groups[g] || [])]; });
        }
        if (alive) setGroupMap(m);
      } catch (_) { /* ไม่มีตัวเลือก → ใช้ช่องกรอกเองได้ */ }
      if (alive) setOptLoading(false);
    })();
    return () => { alive = false; };
  }, [isGroup]);
  const groupList = useMemo(() => Object.keys(groupMap).sort((a, b) => a.localeCompare(b, 'th')), [groupMap]);
  const posList = useMemo(() => (jgSel && jgSel !== OTHER ? [...(groupMap[jgSel] || [])].sort((a, b) => a.localeCompare(b, 'th')) : []), [groupMap, jgSel]);
  const pickGroup = (e) => {
    const v = e.target.value;
    setJgSel(v); setPosSel('');
    setF((p) => ({ ...p, job_group: v === OTHER ? '' : v, position: '' }));
    setErrs((p) => ({ ...p, job_group: '', position: '' }));
  };
  const pickPos = (e) => {
    const v = e.target.value;
    setPosSel(v);
    setF((p) => ({ ...p, position: v === OTHER ? '' : v }));
    setErrs((p) => ({ ...p, position: '' }));
  };
  const hasOpts = groupList.length > 0;
  const groupFree = !hasOpts || jgSel === OTHER;                 // กรอกกลุ่มงานเอง
  const posFree = !hasOpts || jgSel === OTHER || posSel === OTHER; // กรอกตำแหน่งเอง
  const set = (k) => (e) => { setF((p) => ({ ...p, [k]: e.target.value })); setErrs((p) => ({ ...p, [k]: '' })); };

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const submit = async () => {
    const e = {};
    if (isGroup) {
      if (!f.job_group.trim()) e.job_group = 'กรุณาระบุกลุ่มงาน';
      if (!f.position.trim()) e.position = 'กรุณาระบุตำแหน่งงาน';
      if (!f.zone.trim()) e.zone = 'กรุณาระบุโซนพื้นที่';
      if (!f.branch.trim()) e.branch = 'กรุณาระบุสาขา';
    } else {
      if (!f.subject.trim()) e.subject = 'กรุณาระบุหัวข้อเรื่อง';
      if (!f.description.trim()) e.description = 'กรุณาระบุรายละเอียด';
    }
    setErrs(e);
    if (Object.keys(e).length) return;
    setBusy(true); setFail('');
    try {
      const subject = isGroup ? `ขอเพิ่มกลุ่มงานและสาขาใหม่ (${f.branch.trim()} - ${f.job_group.trim()})` : f.subject.trim();
      await createTicket(user, {
        type, subject, description: f.description.trim(), priority: f.priority, contact: f.contact.trim(),
        extra: isGroup ? { job_group: f.job_group.trim(), position: f.position.trim(), zone: f.zone.trim(), branch: f.branch.trim(), store_code: f.store_code.trim() } : {},
      });
      await onCreated();
      onClose();
    } catch (x) { setFail(x.message); } finally { setBusy(false); }
  };

  return (
    <div className="hs-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="hs-modal" role="dialog" aria-modal="true">
        <header className="hs-mhead">
          <div>
            <div className="hs-eyebrow">RECRUITEHUB SUPPORT</div>
            <h3>{isGroup ? 'เพิ่มกลุ่มงาน / สาขาใหม่เข้าระบบ' : TYPES[type].label}</h3>
            <p>{isGroup ? 'ระบุรายละเอียดสาขาหรือกลุ่มงานที่ต้องการให้เปิดใช้งาน' : TYPES[type].th}</p>
          </div>
          <button type="button" className="hs-x" onClick={onClose} aria-label="ปิด">✕</button>
        </header>

        <div className="hs-mbody">
          <div className="hs-grid">
            {isGroup ? (
              <>
                <Field label="กลุ่มงาน (Job Group)" required error={errs.job_group}>
                  <>
                    {hasOpts && (
                      <select value={jgSel} onChange={pickGroup}>
                        <option value="">{optLoading ? 'กำลังโหลด…' : '— เลือกกลุ่มงาน —'}</option>
                        {groupList.map((g) => <option key={g} value={g}>{g}</option>)}
                        <option value={OTHER}>อื่นๆ (กรอกเอง)</option>
                      </select>
                    )}
                    {groupFree && <input style={hasOpts ? { marginTop: 8 } : undefined} value={f.job_group} onChange={set('job_group')} placeholder="เช่น Sales" />}
                  </>
                </Field>
                <Field label="ตำแหน่งงาน (Position)" required error={errs.position}>
                  <>
                    {hasOpts && jgSel && jgSel !== OTHER && (
                      <select value={posSel} onChange={pickPos}>
                        <option value="">— เลือกตำแหน่งงาน —</option>
                        {posList.map((x) => <option key={x} value={x}>{x}</option>)}
                        <option value={OTHER}>อื่นๆ (เพิ่มตำแหน่งใหม่)</option>
                      </select>
                    )}
                    {hasOpts && !jgSel && <select disabled><option>เลือกกลุ่มงานก่อน</option></select>}
                    {jgSel && posFree && <input style={hasOpts && jgSel !== OTHER ? { marginTop: 8 } : undefined} value={f.position} onChange={set('position')} placeholder="เช่น Manager" />}
                    {!hasOpts && <input value={f.position} onChange={set('position')} placeholder="เช่น Manager" />}
                  </>
                </Field>
                <Field label="โซนพื้นที่ (Zone)" required error={errs.zone}><input value={f.zone} onChange={set('zone')} placeholder="เช่น กทม." /></Field>
                <Field label="สาขา (Branch Name)" required error={errs.branch}><input value={f.branch} onChange={set('branch')} placeholder="เช่น สยาม" /></Field>
                <Field label="รหัสสาขา (Store Code)" hint="ไม่บังคับ"><input value={f.store_code} onChange={set('store_code')} placeholder="เช่น BR-101" /></Field>
                <Field label="ช่องทางติดต่อ" hint="ไม่บังคับ"><input value={f.contact} onChange={set('contact')} placeholder="อีเมล / เบอร์โทร / Line" /></Field>
                <Field label="รายละเอียดเพิ่มเติม" hint="ไม่บังคับ" wide><textarea rows="3" value={f.description} onChange={set('description')} placeholder="บอกข้อมูลเพิ่มเติม…" /></Field>
              </>
            ) : (
              <>
                <Field label="หัวข้อเรื่อง (Subject)" required error={errs.subject} wide><input value={f.subject} onChange={set('subject')} placeholder="ระบุหัวข้อเรื่อง…" /></Field>
                <Field label="รายละเอียด (Description)" required error={errs.description} wide><textarea rows="5" value={f.description} onChange={set('description')} placeholder="บอกข้อมูลเพิ่มเติมเกี่ยวกับคำขอของคุณ…" /></Field>
                <Field label="ช่องทางติดต่อ" hint="ไม่บังคับ"><input value={f.contact} onChange={set('contact')} placeholder="อีเมล / เบอร์โทร / Line" /></Field>
              </>
            )}
            <Field label="ระดับความสำคัญ (Priority)">
              <select value={f.priority} onChange={set('priority')}>
                {PRIORITIES.map((p) => <option key={p.key} value={p.key}>{p.th}</option>)}
              </select>
            </Field>
          </div>
          {fail && <div className="hs-err">{fail}</div>}
          <div className="hs-actions">
            <button type="button" className="hs-btn ghost" onClick={onClose}>ยกเลิก</button>
            <button type="button" className="hs-btn primary" onClick={submit} disabled={busy}>{busy ? 'กำลังส่ง…' : 'ส่งคำขอ'}</button>
          </div>
        </div>
      </div>
    </div>
  );
}

function AnnouncementsModal({ list, loading, onClose, onOpen }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="hs-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="hs-modal wide" role="dialog" aria-modal="true">
        <header className="hs-mhead">
          <div>
            <div className="hs-eyebrow">RECRUITEHUB ANNOUNCEMENTS</div>
            <h3>ประวัติประกาศระบบ</h3>
            <p>ข่าวสารและการอัปเดตระบบจากทีมงาน</p>
          </div>
          <button type="button" className="hs-x" onClick={onClose} aria-label="ปิด">✕</button>
        </header>
        <div className="hs-mbody">
          <div className="hs-list">
            {loading && <p className="hs-empty">กำลังโหลด…</p>}
            {!loading && list.length === 0 && <p className="hs-empty">ยังไม่มีประกาศ</p>}
            {list.map((a) => (
              <button type="button" key={a.ann_id} className="hs-ticket" onClick={() => onOpen(a)}>
                <strong>{a.title}</strong>
                <div className="hs-note">{String(a.message).slice(0, 140)}{String(a.message).length > 140 ? '…' : ''}</div>
                <div className="hs-foot"><span>{fmtDateTime(a.created_at)} · โดย {a.created_by_name}</span></div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function HistoryModal({ tickets, user, onClose, onOpen }) {
  const sup = isSuper(user);
  const [status, setStatus] = useState('all');
  const [type, setType] = useState('all');
  const [q, setQ] = useState('');

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const counts = useMemo(() => {
    const c = { all: tickets.length };
    STATUSES.forEach((s) => { c[s.key] = tickets.filter((t) => t.status === s.key).length; });
    return c;
  }, [tickets]);

  const rows = tickets.filter((t) => {
    if (status !== 'all' && t.status !== status) return false;
    if (type !== 'all' && t.type !== type) return false;
    const s = q.trim().toLowerCase();
    if (s && !`${t.ticket_id} ${t.subject} ${t.created_by_name} ${t.created_by}`.toLowerCase().includes(s)) return false;
    return true;
  });

  return (
    <div className="hs-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="hs-modal wide" role="dialog" aria-modal="true">
        <header className="hs-mhead">
          <div>
            <div className="hs-eyebrow">RECRUITEHUB HISTORY<em> · Tracking Status</em></div>
            <h3>ประวัติคำขอความช่วยเหลือ</h3>
            <p>{sup ? 'ติดตามคำขอของผู้ใช้ทั้งหมด' : 'ติดตามความคืบหน้าคำขอของคุณ'} 3 สถานะ</p>
          </div>
          <button type="button" className="hs-x" onClick={onClose} aria-label="ปิด">✕</button>
        </header>

        <div className="hs-mbody">
          <div className="hs-tabs" role="tablist">
            {[{ key: 'all', th: 'ทั้งหมด' }, ...STATUSES].map((s) => (
              <button key={s.key} type="button" role="tab" aria-selected={status === s.key} className={status === s.key ? 'on' : ''} onClick={() => setStatus(s.key)}>
                {s.th} <span>{counts[s.key] ?? 0}</span>
              </button>
            ))}
          </div>

          {sup && (
            <div className="hs-filters">
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหา เลขที่ / เรื่อง / ผู้แจ้ง" />
              <select value={type} onChange={(e) => setType(e.target.value)}>
                <option value="all">ทุกประเภท</option>
                {Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </select>
            </div>
          )}

          <div className="hs-list">
            {rows.length === 0 && <p className="hs-empty">ไม่พบรายการ</p>}
            {rows.map((t) => {
              const last = (t.updates || []).filter((u) => u.message).slice(-1)[0];
              return (
                <button type="button" key={t.ticket_id} className="hs-ticket" onClick={() => onOpen(t)}>
                  <div className="hs-ticket-top">
                    <span className="hs-id">#{t.ticket_id}</span>
                    <span className="hs-type">{TYPES[t.type]?.label}</span>
                    <span className={`hs-pill s-${t.status}`}>{statusTh(t.status)}</span>
                  </div>
                  <strong>{t.subject}</strong>
                  <Stepper status={t.status} />
                  {last && <div className="hs-note"><b>ความคืบหน้า:</b> “{last.message}”</div>}
                  <div className="hs-foot"><span>ส่งเมื่อ {fmtDateTime(t.created_at)}{sup && ` · โดย ${t.created_by_name || t.created_by}`}</span></div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function HelpSupport() {
  const { user } = useAuth();
  const [type, setType] = useState(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const ticketsKey = `tickets:${user?.username || ''}`;
  const hit = cacheGet(ticketsKey);
  const [tickets, setTickets] = useState(() => hit?.data || []);
  const [firstLoad, setFirstLoad] = useState(!hit);
  const [active, setActive] = useState(null);
  const [toast, setToast] = useState('');
  const [annOpen, setAnnOpen] = useState(false);
  const [annNew, setAnnNew] = useState(false);
  const [annView, setAnnView] = useState(null);
  const [anns, setAnns] = useState([]);
  const [annLoading, setAnnLoading] = useState(false);
  const sup = isSuper(user);
  const loadAnns = useCallback(async () => {
    setAnnLoading(true);
    try { setAnns(await listAnnouncements()); } catch (_) { setAnns([]); } finally { setAnnLoading(false); }
  }, []);

  const load = useCallback(async () => {
    if (!user) return;
    try { setTickets(await listTickets(user)); } catch (_) { if (!hit) setTickets([]); } finally { setFirstLoad(false); }
  }, [user]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (hit && cacheFresh(hit)) return; load(); }, [load]); // eslint-disable-line react-hooks/exhaustive-deps

  const flash = (m) => { setToast(m); setTimeout(() => setToast(''), 2600); };

  return (
    <div className="hs-page">
      <WorkspaceNav />
      <main className="hs-main">
        <LoadingBanner show={firstLoad} />
        <section className="hs-hero">
          <div className="hs-hero-copy">
            <div className="hs-eyebrow">HELP &amp; SUPPORT</div>
            <h1>Need help? <span>We're here to fix it.</span></h1>
            <p>Report an issue, request an improvement, or share your feedback — our team usually responds within one business day.</p>
          </div>
          <div className="hs-hero-img">
            <div className="hs-live"><i />Live Support Active</div>
            <img src="/HELP & SUPPORT.jpg" alt="Help and Support" />
          </div>
        </section>

        <section>
          <div className="hs-sec-title">
            <div className="hs-eyebrow">HOW CAN WE HELP?</div>
            <h2>เลือกหัวข้อที่ตรงกับ <span>เรื่องของคุณ.</span></h2>
          </div>
          <div className="hs-topics">
            {TOPICS.map((t) => (
              <button key={t.key} type="button" className={`hs-topic c-${t.color}`} onClick={() => setType(t.key)}>
                <span className="hs-ico"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{t.icon}</svg></span>
                <span className="hs-topic-text"><strong>{TYPES[t.key].label}</strong><small>{TYPES[t.key].th}</small></span>
                <Chevron />
              </button>
            ))}
          </div>
        </section>

        <section className="hs-history" role="button" tabIndex={0} onClick={() => setHistoryOpen(true)} onKeyDown={(e) => e.key === 'Enter' && setHistoryOpen(true)}>
          <span className="hs-ico c-orange"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg></span>
          <div className="hs-history-text">
            <strong>ประวัติคำขอความช่วยเหลือ <em>Request History</em> <b>{sup ? `ทั้งหมด ${tickets.length} รายการ` : `คำขอที่ส่งมา ${tickets.length} รายการ`}</b></strong>
            <small>{sup ? 'ดูคำขอของผู้ใช้ทั้งหมด กรองตามสถานะ/ประเภท และอัปเดตความคืบหน้า' : 'ตรวจสอบสถานะการแจ้ง และดูประวัติคำขอทั้งหมดของคุณ'}</small>
          </div>
          <button type="button" className="hs-btn dark" onClick={(e) => { e.stopPropagation(); setHistoryOpen(true); }}>ดูประวัติทั้งหมด <Chevron /></button>
        </section>

        <section className="hs-history hs-ann" role="button" tabIndex={0} onClick={() => { setAnnOpen(true); loadAnns(); }} onKeyDown={(e) => { if (e.key === 'Enter') { setAnnOpen(true); loadAnns(); } }}>
          <span className="hs-ico c-blue"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1Z" /><path d="M16 8.5a5 5 0 0 1 0 7" /></svg></span>
          <div className="hs-history-text">
            <strong>ประกาศจากระบบ <em>Announcements</em></strong>
            <small>{sup ? 'ประกาศแจ้งผู้ใช้ (ทุกคนหรือเลือกผู้รับ) เมื่อมีการอัปเดตระบบ และดูประวัติประกาศ' : 'ดูข่าวสารและการอัปเดตระบบย้อนหลัง'}</small>
          </div>
          {sup && <button type="button" className="hs-btn primary" onClick={(e) => { e.stopPropagation(); setAnnNew(true); }}>+ สร้างประกาศ</button>}
          <button type="button" className="hs-btn dark" onClick={(e) => { e.stopPropagation(); setAnnOpen(true); loadAnns(); }}>ดูประวัติประกาศ <Chevron /></button>
        </section>
      </main>

      {type && <RequestModal type={type} user={user} onClose={() => setType(null)} onCreated={async () => { await load(); flash('ส่งคำขอเรียบร้อยแล้ว'); }} />}
      {historyOpen && !active && <HistoryModal tickets={tickets} user={user} onClose={() => setHistoryOpen(false)} onOpen={setActive} />}
      {active && <TicketModal ticket={tickets.find((t) => t.ticket_id === active.ticket_id) || active} user={user} onClose={() => setActive(null)} onChanged={load} />}
      {annOpen && !annView && <AnnouncementsModal list={anns} loading={annLoading} onClose={() => setAnnOpen(false)} onOpen={setAnnView} />}
      {annView && <AnnouncementView ann={annView} onClose={() => setAnnView(null)} />}
      {annNew && <AnnounceModal onClose={() => setAnnNew(false)} onDone={async () => { flash('ส่งประกาศเรียบร้อยแล้ว'); if (annOpen) await loadAnns(); }} />}
      {toast && <div className="hs-toast" role="status">{toast}</div>}
    </div>
  );
}