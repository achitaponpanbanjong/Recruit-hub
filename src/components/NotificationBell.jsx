import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { api } from '../services/api';
import { cacheFresh, cacheGet, cacheSet } from '../services/dataCache';
import { useAuth } from '../context/AuthContext';

/* =========================================================
   SUPPORT — data layer + TicketModal + NotificationBell
   ใช้ร่วมกันระหว่างกระดิ่งแจ้งเตือน (header) และหน้า Help & Support

   Backend actions (ดู apps-script/Support.gs):
   support_list    { token }                              -> { success, tickets:[{...ticket, updates:[]}] }  (user เห็นของตัวเอง / superadmin เห็นทั้งหมด)
   support_create  { token, ticket }                      -> { success, ticket }
   support_update  { token, ticket_id, status, message, notify }  -> { success, ticket }   (superadmin เท่านั้น)
   notif_list      { token }                              -> { success, notifs:[{notif_id,ticket_id,message,created_at,ticket}] }  (สร้างจากตั๋ว ไม่มีชีตแจ้งเตือน)
   getMyAlerts     { token }                              -> { success, alerts:[{applicant_id,full_name,position_name,branch_name,recruiter_name,stage,aging_days,...}] }
                                                             (ผู้สมัครค้างสถานะตามชีต AlertRules — backend กรองตามโรล: SUPERADMIN ทั้งหมด / ADMIN ตามกลุ่ม / RECRUITER ของตัวเอง)

   ========================================================= */

// role ที่ถือเป็น Superadmin (ปรับตามชื่อ role จริงในระบบ)
export const SUPER_ROLES = ['SUPERADMIN', 'SUPER_ADMIN']; // เฉพาะ Superadmin (ADMIN/RECRUITER เป็นผู้ใช้ทั่วไปในหน้านี้)
export const isSuper = (user) =>
  SUPER_ROLES.includes(String(user?.role || '').toUpperCase().replace(/[\s-]+/g, '_'));

export const TYPES = {
  report:      { th: 'แจ้งปัญหาการใช้งานระบบ',                    label: 'Report Issue' },
  improvement: { th: 'เสนอไอเดียปรับปรุงฟีเจอร์',                 label: 'Request Improvement' },
  group:       { th: 'ขอเพิ่มข้อมูลกลุ่มงานหรือสาขา',             label: 'Request New Group / Branch' },
  assist:      { th: 'ขอให้ทีมงานช่วยดำเนินการหรือแนะนำวิธีใช้',   label: 'Technical Support' },
  complaint:   { th: 'แจ้งข้อร้องเรียนหรือปัญหาที่ต้องการให้แก้ไข', label: 'Complaint' },
  feedback:    { th: 'แสดงความคิดเห็นต่อระบบ',                    label: 'Feedback' },
};

export const STATUSES = [
  { key: 'received',    th: 'รับเรื่องแล้ว' },
  { key: 'in_progress', th: 'กำลังทำ' },
  { key: 'done',        th: 'เสร็จแล้ว' },
];
export const statusTh = (k) => STATUSES.find((s) => s.key === k)?.th || k;

export const PRIORITIES = [
  { key: 'low',    th: 'ต่ำ (Low)' },
  { key: 'normal', th: 'ปกติ (Normal)' },
  { key: 'urgent', th: 'ด่วน (Urgent)' },
];
export const priorityTh = (k) => PRIORITIES.find((p) => p.key === k)?.th || k;

export function fmtDateTime(v) {
  if (!v) return '';
  const d = new Date(v);
  if (isNaN(d)) return String(v);
  return d.toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) + ' น.';
}

/* ---------------- public API ---------------- */
const token = () => localStorage.getItem('recruithub_token');
const unwrap = (res, key) => {
  if (!res?.success) throw new Error(res?.error || res?.message || 'เกิดข้อผิดพลาด');
  return res[key];
};

export async function listTickets(user) {
  const list = unwrap(await api('support_list', { token: token() }), 'tickets') || [];
  if (user?.username) cacheSet(`tickets:${user.username}`, list);   // แชร์แคชกับหน้า Help & Support
  return list;
}

export async function replyTicket(user, ticket_id, message) {
  return unwrap(await api('support_reply', { token: token(), ticket_id, message }), 'ticket');
}

/* ประกาศระบบ (เฉพาะ Superadmin สร้างได้ / ทุกคนเห็นในกระดิ่งและในประวัติประกาศ) */
export async function listAnnouncements() {
  return unwrap(await api('announce_list', { token: token() }), 'announcements') || [];
}
export async function listAnnounceUsers() {
  return unwrap(await api('announce_users', { token: token() }), 'users') || [];
}
export async function createAnnouncement(payload) {
  return unwrap(await api('announce_create', { token: token(), ...payload }), 'announcement');
}

export async function createTicket(user, ticket) {
  return unwrap(await api('support_create', { token: token(), ticket }), 'ticket');
}

export async function updateTicket(user, ticket_id, { status, message, notify }) {
  return unwrap(await api('support_update', { token: token(), ticket_id, status, message, notify }), 'ticket');
}

export async function addRefRow(user, ticket_id, v) {
  return unwrap(await api('ref_add', { token: token(), ticket_id, ...v }), 'ticket');
}

/* สถานะ "อ่านแล้ว" เก็บในเบราว์เซอร์ของผู้ใช้ (ไม่ต้องใช้ชีต) */
const readKey = (u) => `recruithub_notif_read_${u.username}`;
const readSet = (u) => { try { return new Set(JSON.parse(localStorage.getItem(readKey(u)) || '[]')); } catch (_) { return new Set(); } };

export async function listNotifs(user) {
  const list = unwrap(await api('notif_list', { token: token() }), 'notifs') || [];
  const seen = readSet(user);
  return list.map((n) => ({ ...n, read: seen.has(n.notif_id) }));
}

// ผู้สมัครที่ค้างสถานะเกินเกณฑ์ใน AlertRules (backend กรองตามโรลแล้ว) — ล้มเหลว = ไม่มีรายการ ไม่กระทบกระดิ่งส่วนอื่น
export async function listAlerts() {
  const res = await api('getMyAlerts', { token: token() });
  return res?.success && Array.isArray(res.alerts) ? res.alerts : [];
}

export async function markRead(user, ids) {
  if (!ids.length) return;
  const seen = readSet(user);
  ids.forEach((i) => seen.add(i));
  try { localStorage.setItem(readKey(user), JSON.stringify([...seen].slice(-300))); } catch (_) {}
}

/* "ล้างการแจ้งเตือน" = ซ่อนในกระดิ่งของเบราว์เซอร์นี้ "เฉพาะวันที่กดล้าง" — ข้อมูลหลังบ้าน (Support_Tickets / CandidateAlerts) ยังอยู่ครบ
   วันถัดไปรายการที่ยังไม่แก้จะกลับมาแจ้งใหม่ (ผู้สมัครที่แก้สถานะแล้ว backend ไม่ส่งมา / คำขอที่สถานะ "เสร็จแล้ว" ไม่กลับมา) */
const pad2 = (n) => String(n).padStart(2, '0');
const dayStr = () => { const d = new Date(); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
const clearKey = (u) => `recruithub_notif_cleared2_${u.username}`;
const clearedMap = (u) => {
  try { const o = JSON.parse(localStorage.getItem(clearKey(u)) || '{}'); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch (_) { return {}; }
};
const saveCleared = (u, m) => {
  const keys = Object.keys(m);
  const out = keys.length > 1000 ? Object.fromEntries(keys.slice(-1000).map((k) => [k, m[k]])) : m;
  try { localStorage.setItem(clearKey(u), JSON.stringify(out)); } catch (_) {}
};
export function clearNotifs(user, keys) {
  if (!keys.length) return;
  const m = clearedMap(user), d = dayStr();
  keys.forEach((k) => { m[k] = d; });
  saveCleared(user, m);
}
// กลับมาแจ้งเป็น "ยังไม่อ่าน" อีกครั้ง
function unmarkRead(user, ids) {
  if (!ids.length) return;
  const seen = readSet(user);
  ids.forEach((i) => seen.delete(i));
  try { localStorage.setItem(readKey(user), JSON.stringify([...seen].slice(-300))); } catch (_) {}
}
// ผู้สมัครค้างสถานะ: key รวมเวลาแจ้งครั้งแรก
const alertKey = (a) => `alert:${a.applicant_id}:${a.stage}:${a.first_alert_at_text || ''}`;

/* ---------------- Ticket stepper ---------------- */
export function Stepper({ status }) {
  const idx = Math.max(0, STATUSES.findIndex((s) => s.key === status));
  return (
    <ol className="hs-steps">
      {STATUSES.map((s, i) => (
        <li key={s.key} className={i < idx ? 'is-done' : i === idx ? (status === 'done' ? 'is-done' : 'is-now') : ''}>
          <span className="hs-dot">{i < idx || (i === idx && status === 'done') ? '✓' : ''}</span>
          <b>{s.th}</b>
        </li>
      ))}
    </ol>
  );
}

/* ---------------- Ticket detail modal ---------------- */
export function TicketModal({ ticket, user, onClose, onChanged }) {
  const sup = isSuper(user);
  // รับเรื่องแล้ว → ตั้งต้นที่ "กำลังทำ" / ไม่ตั้งต้นที่ "เสร็จแล้ว" เอง ต้องเลือกปิดเรื่องด้วยตัวเอง (กันกดผิด)
  const [status, setStatus] = useState(ticket.status === 'received' ? 'in_progress' : ticket.status);
  const [confirmDone, setConfirmDone] = useState(false);
  const [message, setMessage] = useState('');
  const [notify, setNotify] = useState('USER');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [reply, setReply] = useState('');
  const [rbusy, setRbusy] = useState(false);
  const t = ticket;
  const isOwner = t.created_by === user?.username;
  const sendReply = async () => {
    if (!reply.trim()) { setErr('กรุณาพิมพ์ข้อความ'); return; }
    setRbusy(true); setErr('');
    try { await replyTicket(user, t.ticket_id, reply.trim()); setReply(''); await onChanged?.(); } catch (e) { setErr(e.message); } finally { setRbusy(false); }
  };
  const extra = t.extra || {};
  const refDone = (t.updates || []).some((u) => u.kind === 'ref_added');
  const [refForm, setRefForm] = useState({ job_group: extra.job_group || '', position_name: extra.position || '', zone_name: extra.zone || '', branch_name: extra.branch || '', store_code: extra.store_code || '' });
  const [refBusy, setRefBusy] = useState(false);
  const [refErr, setRefErr] = useState('');
  const [refOk, setRefOk] = useState(false);
  const setRef = (k) => (e) => setRefForm((f) => ({ ...f, [k]: e.target.value }));
  const saveRef = async () => {
    const f = refForm;
    if (!f.job_group.trim() || !f.position_name.trim() || !f.zone_name.trim() || !f.branch_name.trim()) { setRefErr('กรุณากรอก กลุ่มงาน / ตำแหน่ง / โซน / สาขา ให้ครบ'); return; }
    setRefBusy(true); setRefErr('');
    try { await addRefRow(user, t.ticket_id, f); setRefOk(true); await onChanged?.(); } catch (e) { setRefErr(e.message); } finally { setRefBusy(false); }
  };
  const extraRows = [['กลุ่มงาน', extra.job_group], ['ตำแหน่งงาน', extra.position], ['โซนพื้นที่', extra.zone], ['สาขา', extra.branch], ['รหัสสาขา', extra.store_code]].filter(([, v]) => v);

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const needRef = t.type === 'group' && status === 'done' && t.status !== 'done' && !(refDone || refOk);
  const submit = async () => {
    if (needRef) { setErr('กรุณากดปุ่ม "เพิ่มสาขาเข้าระบบ (Ref)" ก่อนปิดเรื่อง'); return; }
    if (status === t.status && !message.trim()) { setErr('เลือกสถานะใหม่ หรือพิมพ์ข้อความอัปเดต'); return; }
    if (status === 'done' && t.status !== 'done' && !confirmDone) { setConfirmDone(true); return; } // ปิดเรื่อง = ต้องกดยืนยันอีกครั้ง
    setBusy(true); setErr('');
    try {
      await updateTicket(user, t.ticket_id, { status, message: message.trim(), notify });
      setMessage('');
      await onChanged?.();
      onClose();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  return createPortal(
    <div className="hs-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="hs-modal" role="dialog" aria-modal="true" aria-label={t.subject}>
        <header className="hs-mhead">
          <div>
            <div className="hs-eyebrow">#{t.ticket_id} · {TYPES[t.type]?.label}</div>
            <h3>{t.subject}</h3>
          </div>
          <button type="button" className="hs-x" onClick={onClose} aria-label="ปิด">✕</button>
        </header>

        <div className="hs-mbody">
          <Stepper status={t.status} />

          <dl className="hs-meta">
            <div><dt>ผู้แจ้ง</dt><dd>{t.created_by_name || t.created_by}</dd></div>
            <div><dt>ส่งเมื่อ</dt><dd>{fmtDateTime(t.created_at)}</dd></div>
            <div><dt>ความสำคัญ</dt><dd>{priorityTh(t.priority)}</dd></div>
            <div><dt>ช่องทางติดต่อ</dt><dd>{t.contact || '-'}</dd></div>
            {extraRows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
          </dl>

          {t.description && <div className="hs-desc"><span>รายละเอียด</span>{t.description}</div>}

          <div className="hs-timeline">
            <h4>ความคืบหน้า</h4>
            {(t.updates || []).filter((u) => u.kind !== 'ref_added').length === 0 && <p className="hs-empty">ยังไม่มีการอัปเดตจากทีมงาน</p>}
            {(t.updates || []).filter((u) => u.kind !== 'ref_added').map((u, i) => (
              <div className="hs-tl" key={i}>
                <div className="hs-tl-top"><b>{u.by_name}</b><span>{u.kind === 'reply' ? 'ตอบกลับ' : u.kind === 'ref_added' ? 'เพิ่มเข้า Ref' : statusTh(u.status_after)}</span><time>{fmtDateTime(u.created_at)}</time></div>
                {u.message && <p>{u.message}</p>}
              </div>
            ))}
          </div>

          {!sup && isOwner && t.status !== 'done' && (
            <div className="hs-admin hs-reply">
              <h4>ตอบกลับ / เพิ่มรายละเอียด</h4>
              <textarea rows="3" value={reply} onChange={(e) => setReply(e.target.value)} placeholder="พิมพ์ข้อความถึงทีมงาน (ทีมงานจะได้รับแจ้งทางกระดิ่งและอีเมล)" />
              {err && <div className="hs-err">{err}</div>}
              <div className="hs-actions"><button type="button" className="hs-btn primary" onClick={sendReply} disabled={rbusy}>{rbusy ? 'กำลังส่ง…' : 'ส่งข้อความ'}</button></div>
            </div>
          )}

          {sup && t.type === 'group' && (
            <div className="hs-admin hs-refadd">
              <h4>เพิ่มกลุ่มงานและสาขาใหม่</h4>
              {(refDone || refOk) ? (
                <p className="hs-ref-ok">✓ เพิ่มกลุ่มงานและสาขาใหม่ สำเร็จ</p>
              ) : (
                <>
                  <div className="hs-ref-grid">
                    <label>กลุ่มงาน (job_group)<input value={refForm.job_group} onChange={setRef('job_group')} /></label>
                    <label>ตำแหน่ง (position_name)<input value={refForm.position_name} onChange={setRef('position_name')} /></label>
                    <label>โซน (zone_name)<input value={refForm.zone_name} onChange={setRef('zone_name')} /></label>
                    <label>สาขา (branch_name)<input value={refForm.branch_name} onChange={setRef('branch_name')} /></label>
                    <label>รหัสสาขา (Store_Code)<input value={refForm.store_code} onChange={setRef('store_code')} placeholder="เว้นว่างได้" /></label>
                  </div>
                  {refErr && <div className="hs-err">{refErr}</div>}
                  <div className="hs-actions"><button type="button" className="hs-btn primary" onClick={saveRef} disabled={refBusy}>{refBusy ? 'กำลังเพิ่ม…' : 'เพิ่มสาขาเข้าระบบ (Ref)'}</button></div>
                </>
              )}
            </div>
          )}

          {sup && (
            <div className="hs-admin">
              <h4>จัดการคำขอ (Superadmin)</h4>
              <div className="hs-seg" role="radiogroup" aria-label="สถานะ">
                {STATUSES.map((s) => (
                  <button key={s.key} type="button" role="radio" aria-checked={status === s.key} className={status === s.key ? 'on' : ''} onClick={() => { setStatus(s.key); setConfirmDone(false); }}>{s.th}</button>
                ))}
              </div>
              <textarea rows="3" value={message} onChange={(e) => setMessage(e.target.value)} placeholder="พิมพ์ข้อความแจ้งความคืบหน้า (ไม่บังคับ)" />
              <div className="hs-notify">
                <span>แจ้งผ่านกระดิ่งถึง</span>
                <label><input type="radio" name="hs-notify" checked={notify === 'USER'} onChange={() => setNotify('USER')} /> ผู้แจ้งเรื่อง</label>
                <label><input type="radio" name="hs-notify" checked={notify === 'ALL'} onChange={() => setNotify('ALL')} /> ทุกคน</label>
                <label><input type="radio" name="hs-notify" checked={notify === 'NONE'} onChange={() => setNotify('NONE')} /> ไม่แจ้ง</label>
              </div>
              {err && <div className="hs-err">{err}</div>}
              <div className="hs-actions">
                <button type="button" className="hs-btn ghost" onClick={onClose}>ปิด</button>
                <button type="button" className="hs-btn primary" onClick={submit} disabled={busy || needRef} title={needRef ? 'ต้องกดเพิ่มสาขาเข้าระบบ (Ref) ก่อน' : undefined}>{busy ? 'กำลังบันทึก…' : confirmDone ? 'ยืนยันปิดเรื่อง (เสร็จแล้ว)' : 'บันทึกและส่งอัปเดต'}</button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}

/* ---------------- ประกาศระบบ ---------------- */
export function AnnouncementView({ ann, onClose }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return createPortal(
    <div className="hs-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="hs-modal" role="dialog" aria-modal="true" aria-label={ann.title}>
        <header className="hs-mhead">
          <div>
            <div className="hs-eyebrow">ประกาศระบบ · {fmtDateTime(ann.created_at)}</div>
            <h3>{ann.title}</h3>
          </div>
          <button type="button" className="hs-x" onClick={onClose} aria-label="ปิด">✕</button>
        </header>
        <div className="hs-mbody">
          <div className="hs-desc hs-ann-body">{ann.message}</div>
          <p className="hs-ann-by">โดย {ann.created_by_name}</p>
        </div>
      </div>
    </div>,
    document.body
  );
}

export function AnnounceModal({ onClose, onDone }) {
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [toAll, setToAll] = useState(true);
  const [users, setUsers] = useState(null);
  const [picked, setPicked] = useState([]);
  const [q, setQ] = useState('');
  useEffect(() => {
    if (toAll || users) return;
    listAnnounceUsers().then(setUsers).catch((e) => { setUsers([]); setErr(e.message); });
  }, [toAll, users]);
  const shown = (users || []).filter((u) => !q.trim() || `${u.display_name} ${u.username} ${u.team_name}`.toLowerCase().includes(q.trim().toLowerCase()));
  const toggle = (name) => setPicked((p) => (p.includes(name) ? p.filter((x) => x !== name) : [...p, name]));
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  const submit = async () => {
    if (!title.trim()) { setErr('กรุณาระบุหัวข้อประกาศ'); return; }
    if (!message.trim()) { setErr('กรุณาระบุรายละเอียดประกาศ'); return; }
    if (!toAll && !picked.length) { setErr('กรุณาเลือกผู้รับประกาศอย่างน้อย 1 คน'); return; }
    setBusy(true); setErr('');
    try { await createAnnouncement({ title: title.trim(), message: message.trim(), recipients: toAll ? null : picked }); await onDone?.(); onClose(); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return createPortal(
    <div className="hs-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="hs-modal" role="dialog" aria-modal="true">
        <header className="hs-mhead">
          <div>
            <div className="hs-eyebrow">SUPERADMIN ONLY</div>
            <h3>ประกาศแจ้งผู้ใช้</h3>
            <p>ข้อความจะขึ้นที่กระดิ่งของผู้รับที่เลือก และเก็บไว้ในประวัติประกาศ</p>
          </div>
          <button type="button" className="hs-x" onClick={onClose} aria-label="ปิด">✕</button>
        </header>
        <div className="hs-mbody">
          <div className="hs-grid">
            <label className="hs-field wide"><span className="hs-lbl">หัวข้อ<i>*</i></span><input value={title} maxLength={120} onChange={(e) => { setTitle(e.target.value); setErr(''); }} placeholder="เช่น ปรับปรุงระบบ: เพิ่มหน้า Reports" /></label>
            <label className="hs-field wide"><span className="hs-lbl">รายละเอียด<i>*</i></span><textarea rows="5" value={message} maxLength={2000} onChange={(e) => { setMessage(e.target.value); setErr(''); }} placeholder="บอกผู้ใช้ว่ามีอะไรเปลี่ยนแปลง / ต้องทำอะไรเพิ่มเติม" /></label>
          </div>
          <div className="hs-rcv">
            <div className="hs-lbl">ส่งถึง</div>
            <div className="hs-rcv-mode">
              <button type="button" className={toAll ? 'on' : ''} onClick={() => setToAll(true)}>ผู้ใช้ทุกคน</button>
              <button type="button" className={!toAll ? 'on' : ''} onClick={() => setToAll(false)}>เลือกผู้ใช้</button>
            </div>
            {!toAll && (
              <div className="hs-rcv-box">
                <div className="hs-rcv-tools">
                  <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาชื่อ / username / ทีม" />
                  <button type="button" onClick={() => setPicked((p) => [...new Set([...p, ...shown.map((u) => u.username)])])}>เลือกทั้งหมดที่เห็น</button>
                  <button type="button" onClick={() => setPicked([])}>ล้าง</button>
                </div>
                <div className="hs-rcv-list">
                  {users === null && <p className="hs-empty">กำลังโหลดรายชื่อ…</p>}
                  {users && !shown.length && <p className="hs-empty">ไม่พบผู้ใช้</p>}
                  {shown.map((u) => (
                    <label key={u.username}><input type="checkbox" checked={picked.includes(u.username)} onChange={() => toggle(u.username)} /><span>{u.display_name}<em>{u.username}{u.team_name ? ` · ${u.team_name}` : ''}{u.role ? ` · ${u.role}` : ''}</em></span></label>
                  ))}
                </div>
                <small>เลือกแล้ว {picked.length} คน</small>
              </div>
            )}
          </div>
          {err && <div className="hs-err">{err}</div>}
          <div className="hs-actions">
            <button type="button" className="hs-btn ghost" onClick={onClose}>ยกเลิก</button>
            <button type="button" className="hs-btn primary" onClick={submit} disabled={busy}>{busy ? 'กำลังส่ง…' : 'ส่งประกาศ'}</button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

/* ---------------- Bell ---------------- */
export default function NotificationBell() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const bellKey = `bell:${user?.username || ''}`;
  const hit = cacheGet(bellKey);
  const [notifs, setNotifs] = useState(() => hit?.data.notifs || []);
  const [tickets, setTickets] = useState(() => hit?.data.tickets || []);
  const [alerts, setAlerts] = useState(() => hit?.data.alerts || []);
  const [active, setActive] = useState(null);
  const [ann, setAnn] = useState(null);
  const [loadErr, setLoadErr] = useState('');
  const [cleared, setCleared] = useState(() => (user ? clearedMap(user) : {}));
  useEffect(() => { if (user) setCleared(clearedMap(user)); }, [user]);
  const ref = useRef(null);

  const refresh = useCallback(async () => {
    if (!user) return;
    // แต่ละแหล่งข้อมูลแยกกัน: อันไหนพังไม่ทำให้ทั้งกระดิ่งว่าง (และแสดงสาเหตุในกระดิ่งแทนการว่างเปล่า)
    const [rn, rt, ra] = await Promise.allSettled([listNotifs(user), listTickets(user), listAlerts()]);
    const n = rn.status === 'fulfilled' ? rn.value : null;
    const t = rt.status === 'fulfilled' ? rt.value : null;
    const a = ra.status === 'fulfilled' ? ra.value : [];
    setLoadErr(rn.status === 'rejected' ? String(rn.reason?.message || rn.reason || 'โหลดไม่สำเร็จ') : '');
    const sorted = n ? [...n].sort((x, y) => String(y.created_at).localeCompare(String(x.created_at))) : null;
    if (sorted) setNotifs(sorted);
    if (t) setTickets(t);
    setAlerts(a);
    if (t) setActive((cur) => (cur ? t.find((x) => x.ticket_id === cur.ticket_id) || cur : cur));
    if (sorted && t) cacheSet(bellKey, { notifs: sorted, tickets: t, alerts: a });
  }, [user, bellKey]);

  useEffect(() => {
    if (!hit || !cacheFresh(hit)) refresh();   // มีแคชที่ยังสด = ไม่ยิงซ้ำตอนสลับหน้า
    const id = setInterval(refresh, 60000);
    return () => clearInterval(id);
  }, [refresh]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) return;
    const h = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [open]);

  // ผู้สมัครค้างสถานะ = ยังไม่แก้ไข (ยังค้างอยู่) จึงนับเป็น "ยังไม่อ่าน" จนกว่าจะเปลี่ยนสถานะ
  const day = dayStr();
  const isResolved = (n) => (n.ticket || tickets.find((x) => x.ticket_id === n.ticket_id))?.status === 'done';
  // ซ่อนเฉพาะที่ล้างวันนี้ (คำขอที่เสร็จแล้วและเคยล้างไว้ จะไม่กลับมาอีก)
  // แจ้งเตือนของคำขออยู่ในกระดิ่งตลอดจนกว่าเรื่องจะเสร็จสิ้น (done) — หลังเสร็จ: ที่ยังไม่อ่านค้างไว้จนกว่าจะกดอ่าน แล้วเหลือในประวัติอย่างเดียว
  // ประกาศระบบไม่มีสถานะเสร็จ: อ่านแล้วหายไปอยู่ในประวัติประกาศ
  const visNotifs = notifs.filter((n) => {
    if (n.announcement) { if (n.read) return false; }
    else if (n.read && isResolved(n)) return false;
    const d = cleared[n.notif_id]; return !(d && (d === day || isResolved(n))); });
  const visAlerts = alerts.filter((a) => cleared[alertKey(a)] !== day);

  // ข้ามวัน: รายการที่เคยล้างไว้และยังไม่แก้ → กลับมาเป็นแจ้งเตือนใหม่ (ยังไม่อ่าน)
  useEffect(() => {
    if (!user) return;
    const stale = notifs.filter((n) => cleared[n.notif_id] && cleared[n.notif_id] !== day && !isResolved(n)).map((n) => n.notif_id);
    if (!stale.length) return;
    unmarkRead(user, stale);
    const m = { ...cleared };
    stale.forEach((k) => delete m[k]);
    saveCleared(user, m);
    setCleared(m);
    setNotifs((p) => p.map((x) => (stale.includes(x.notif_id) ? { ...x, read: false } : x)));
  }, [notifs, cleared, day, tickets]); // eslint-disable-line react-hooks/exhaustive-deps
  const unread = visNotifs.filter((n) => !n.read).length + visAlerts.length;

  const openNotif = async (n) => {
    const t = n.ticket || tickets.find((x) => x.ticket_id === n.ticket_id);
    if (!n.read) { await markRead(user, [n.notif_id]).catch(() => {}); setNotifs((p) => p.map((x) => (x.notif_id === n.notif_id ? { ...x, read: true } : x))); }
    if (n.announcement) { setAnn(n.announcement); setOpen(false); return; }
    if (t) { setActive(t); setOpen(false); }
  };
  // กดแล้วไปหน้า Candidates เปิดรายละเอียดผู้สมัคร + เมนูเปลี่ยนสถานะของคนนั้นทันที
  const openAlert = (a) => {
    setOpen(false);
    navigate(`/candidates?change=${encodeURIComponent(a.applicant_id)}`);
  };
  const readAll = async () => {
    const ids = visNotifs.filter((n) => !n.read).map((n) => n.notif_id);
    await markRead(user, ids).catch(() => {});
    setNotifs((p) => p.map((x) => ({ ...x, read: true })));
  };
  const clearAll = () => {
    clearNotifs(user, [...visNotifs.map((n) => n.notif_id), ...visAlerts.map(alertKey)]);
    setCleared(clearedMap(user));
  };

  return (
    <div className="nb-wrap" ref={ref}>
      <button className="dash-bell" aria-label="Notifications" type="button" onClick={() => { setOpen((v) => !v); if (!open) refresh(); }}>
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" /></svg>
        {unread > 0 && <span className="notification-count">{unread > 9 ? '9+' : unread}</span>}
      </button>

      {open && (
        <div className="nb-panel" role="menu">
          <div className="nb-head">
            <b>การแจ้งเตือน</b>
            <div style={{ display: 'flex', gap: 4 }}>
              <button type="button" onClick={readAll} disabled={!visNotifs.some((n) => !n.read)}></button>
              <button type="button" onClick={clearAll} disabled={!visNotifs.length && !visAlerts.length}>ล้างการแจ้งเตือน</button>
            </div>
          </div>
          <div className="nb-list">
            {loadErr && <p className="nb-empty" style={{ color: '#c8401c' }}>โหลดการแจ้งเตือนไม่สำเร็จ: {loadErr}</p>}
            {!loadErr && visNotifs.length === 0 && visAlerts.length === 0 && <p className="nb-empty">ยังไม่มีการแจ้งเตือน</p>}
            {[
              ...visAlerts.map((a) => ({ kind: 'alert', a, time: new Date(a.first_alert_at || '').getTime() || (Date.now() - (Number(a.aging_days) || 0) * 86400000) })),
              ...visNotifs.map((n) => ({ kind: 'notif', n, time: new Date(n.created_at).getTime() || 0 })),
            ].sort((x, y) => y.time - x.time).slice(0, 40).map((it) => {
              if (it.kind === 'alert') {
                const a = it.a;
                return (
                  <button type="button" key={`alert:${a.applicant_id}:${a.stage}`} className="nb-item unread" onClick={() => openAlert(a)}>
                <i aria-hidden="true" />
                <span>
                  <strong>{a.full_name}</strong>
                  <em>ค้างที่สถานะ {a.stage} มา {a.aging_days || 0} วัน</em>
                  <small>{a.applicant_id} · {a.position_name || '—'}{a.branch_name ? ` / ${a.branch_name}` : ''}</small>
                  <small>RC: {a.recruiter_name || a.recruiter || '—'}</small>
                </span>
              </button>
                );
              }
              const n = it.n;
              const t = n.ticket || tickets.find((x) => x.ticket_id === n.ticket_id);
              return (
                <button type="button" key={n.notif_id} className={`nb-item ${(!n.read || (!n.announcement && !isResolved(n))) ? 'unread' : ''}`} onClick={() => openNotif(n)}>
                  <i aria-hidden="true" />
                  <span>
                    <strong>{n.announcement ? `ประกาศระบบ · ${n.announcement.title}` : t ? `#${t.ticket_id} · ${TYPES[t.type]?.label}` : `#${n.ticket_id}`}</strong>
                    <em>{n.message}</em>
                    <small>{fmtDateTime(n.created_at)}</small>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {ann && <AnnouncementView ann={ann} onClose={() => setAnn(null)} />}
      {active && <TicketModal ticket={active} user={user} onClose={() => setActive(null)} onChanged={refresh} />}
    </div>
  );
}