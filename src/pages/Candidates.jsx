import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { cacheFresh, cacheGet, cacheSet, cacheUpdate } from '../services/dataCache';
import LoadingBanner from '../components/LoadingBanner';
import { useSearchParams } from 'react-router-dom';
import WorkspaceNav from '../components/WorkspaceNav';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';

/* =====================================================================
   หน้า Candidate Tracking — ไฟล์เดียวจบ
   ลำดับในไฟล์: วันที่ → ค่าคงที่/สถานะ → API+mock → ไอคอน → Popover → Drawer → ฟอร์มเพิ่ม → หน้าหลัก
   สไตล์อยู่ที่ src/styles/14-candidates.css
   ===================================================================== */

/* ---------- วันที่ ---------- */
const TH_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const diffDays = (a, b) => Math.round((a - b) / 864e5);
const isoDate = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function parseDate(v) {
  if (!v) return null;
  if (v instanceof Date) { const x = new Date(v); x.setHours(0, 0, 0, 0); return isNaN(x) ? null : x; }
  const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
  const d = new Date(v);
  if (isNaN(d)) return null;
  d.setHours(0, 0, 0, 0);
  return d;
}

// "3 ธ.ค. 2569 15:10" — ปี พ.ศ. เต็ม + เวลา (ถ้าข้อมูลมีเวลา)
function fmtDateTime(raw) {
  const m = String(raw || '').match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
  if (!m) return '—';
  const base = `${+m[3]} ${TH_MONTHS[+m[2] - 1]} ${+m[1]}`;
  return m[4] && !(m[4] === '00' && m[5] === '00') ? `${base} ${m[4]}:${m[5]}` : base;
}

// "28 ส.ค." (ถ้าคนละปีกับปีนี้จะต่อท้ายด้วยปี ค.ศ. 4 หลัก)
function fmtDate(d) {
  if (!d) return '';
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return `${d.getDate()} ${TH_MONTHS[d.getMonth()]}${sameYear ? '' : ' ' + d.getFullYear()}`;
}

/* ---------- สถานะ / transition / ตัวเลือกฟอร์ม ---------- */
// สถานะทั้งหมดในระบบ (เรียงตามลำดับที่แสดงในตัวกรอง/เมนูเปลี่ยนสถานะ)
const STATUSES = [
  { k: 'Prescreen',       c: '#3679e8', b: '#eef5ff', flow: 0 },
  { k: 'Hold',            c: '#59708f', b: '#eef1f5', flow: 0 },
  { k: 'Booking',         c: '#ed8b00', b: '#fff8ea', flow: 1 },
  { k: 'Interview',       c: '#0d9b91', b: '#effcfb', flow: 2 },
  { k: 'Pass',            c: '#0a7f4f', b: '#e4f6ec', flow: 2 },
  { k: 'Pending',         c: '#a16207', b: '#fdf3d8', flow: 2 },
  { k: 'Propose',         c: '#6d5bd0', b: '#f0eeff', flow: 3 },
  { k: 'Offer',           c: '#8747c9', b: '#f8f0ff', flow: 3 },
  { k: 'Sign Contract',   c: '#a3379b', b: '#fbeefa', flow: 3 },
  { k: 'Waiting Onboard', c: '#ee7927', b: '#fff7ee', flow: 4 },
  { k: 'Onboarding',      c: '#0b9a67', b: '#edf9f2', flow: 5 },
  { k: 'Miss Call',       c: '#c2410c', b: '#fff1e8', flow: 6 },
  { k: 'No Show',         c: '#e74667', b: '#fff0f2', flow: 6 },
  { k: 'Not Pass',        c: '#be123c', b: '#ffe4ea', flow: 6 },
  { k: 'Rejected',        c: '#b4233f', b: '#fde8ec', flow: 6 },
  { k: 'Resigned',        c: '#59708f', b: '#e8edf3', flow: 6 },
  { k: 'Blacklist',       c: '#ffffff', b: '#10192b', flow: 6 },
];
// สถานะที่เปลี่ยนไปได้จากแต่ละสถานะ (ต้องบังคับซ้ำที่ backend ด้วย)
const TRANSITIONS = {
  'Prescreen': ['Booking', 'Miss Call', 'Rejected', 'Hold'],
  'Hold': ['Prescreen', 'Booking', 'Interview', 'Rejected'],
  'Booking': ['Interview', 'Rejected'],
  'Interview': ['Booking', 'Pass', 'No Show', 'Not Pass', 'Rejected', 'Hold'],
  'Pass': ['Pending', 'Propose', 'Rejected'],
  'Pending': ['Propose', 'Rejected'],
  'Propose': ['Offer', 'Rejected'],
  'Offer': ['Sign Contract', 'Rejected'],
  'Sign Contract': ['Rejected'],
  'Waiting Onboard': ['Rejected'],
  'Onboarding': ['Waiting Onboard', 'Resigned', 'Rejected'],
  'Miss Call': ['Booking'],
  'Not Pass': ['Pass'],
  'No Show': ['Booking'],
  'Rejected': [],
  'Resigned': [],
  'Blacklist': [],
};

// สถานะที่ "ทุกแถวที่เลือก" เปลี่ยนไปได้ร่วมกัน (เรียงตาม STATUSES)
function allowedNext(statuses) {
  const list = [...new Set(statuses)];
  if (!list.length) return [];
  return STATUSES.map((s) => s.k).filter((k) => list.every((st) => (TRANSITIONS[st] || []).includes(k)));
}

const STATUS_STYLE = Object.fromEntries(STATUSES.map((s) => [s.k, s]));
const NEG_STATUSES = ['Miss Call', 'No Show', 'Not Pass', 'Rejected', 'Resigned', 'Blacklist']; // ย้อนกลับได้เฉพาะสถานะเหล่านี้
const SALARY_STATUSES = ['Propose', 'Offer', 'Sign Contract'];                                   // แสดง/แก้เงินเดือนได้
const OB_STATUSES = ['Sign Contract', 'Waiting Onboard', 'Onboarding'];                           // แก้วันเริ่มงานได้
const fmtMoney = (v) => (v ? `฿${Number(v).toLocaleString('en-US')}` : '—');
// กฎปรับสถานะอัตโนมัติ (ตรงกับ backend): เลื่อนวันนัดตอนอยู่ Interview → Booking ; แก้วันเริ่มงาน → Waiting Onboard / Onboarding
function autoStatus(cur, status, extra) {
  if (cur === 'Interview' && status === 'Interview' && extra?.interview_date && new Date(extra.interview_date) > new Date()) return 'Booking';
  if (OB_STATUSES.includes(cur) && status === cur && extra?.ob_date) return new Date(`${extra.ob_date}T00:00:00`) > new Date() ? 'Waiting Onboard' : 'Onboarding';
  return status;
}

// ขั้นตอนในแถบความคืบหน้าของ drawer (flow 0-5) — flow 6 = ปิดงานแบบไม่สำเร็จ
const FLOW_STEPS = ['Prescreen', 'Booking', 'Interview', 'Offer', 'Waiting Onboard', 'Onboarding'];
const FLOW_COLORS = ['#3679e8', '#ed8b00', '#0d9b91', '#8747c9', '#ee7927', '#0b9a67', '#e74667'];

// การ์ดสรุปด้านบน: filter = ค่าที่ใช้กรอง ("s:<สถานะ>" หรือ "c:<กลุ่ม>")
const CARDS = [
  { key: 'prescreen', label: 'Prescreen',         icon: 'search',   c: '#3679e8', b: '#eef5ff', statuses: ['Prescreen'] },
  { key: 'booking',   label: 'Booking',           icon: 'calendar', c: '#ed8b00', b: '#fff8ea', statuses: ['Booking'] },
  { key: 'interview', label: 'Interview',         icon: 'users',    c: '#0d9b91', b: '#effcfb', statuses: ['Interview'] },
  { key: 'offer',     label: 'Offer',             icon: 'file',     c: '#8747c9', b: '#f8f0ff', statuses: ['Offer'] },
  { key: 'waiting',   label: 'Waiting Onboard',   icon: 'clock',    c: '#ee7927', b: '#fff7ee', statuses: ['Waiting Onboard'] },
  { key: 'onboarding',label: 'Onboarding',        icon: 'check',    c: '#0b9a67', b: '#edf9f2', statuses: ['Onboarding'] },
  { key: 'rejected',  label: 'Rejected / No-Show',icon: 'ban',      c: '#e74667', b: '#fff0f2',
    statuses: ['Miss Call', 'No Show', 'Not Pass', 'Rejected', 'Resigned', 'Blacklist'] },
].map((c) => ({ ...c, filter: c.statuses.length === 1 ? `s:${c.statuses[0]}` : `c:${c.key}` }));

// ตัวเลือกในฟอร์มเพิ่มผู้สมัคร — TODO: ถ้ามีใน API (candidate_options) จะใช้ค่าจาก API แทน
const DEFAULT_OPTIONS = {
  education: ['ต่ำกว่า ม.3', 'ม.3', 'ม.6 / ปวช.', 'ปวส.', 'ปริญญาตรี', 'ปริญญาโทขึ้นไป'],
  channels: ['Facebook', 'JobBKK', 'Jobpub', 'JobsDB', 'Job Fair', 'JobThai', 'Jobtopgun', 'LinkedIn', 'Line', 'Walk-in', 'หน้าสาขา', 'แนะนำจากเพื่อน', 'อื่นๆ'],
  areas: ['กรุงเทพฯ ตอนกลาง', 'กรุงเทพฯ ตะวันออก', 'กรุงเทพฯ เหนือ', 'ปริมณฑล', 'ภาคกลาง', 'ภาคเหนือ', 'ภาคตะวันออกเฉียงเหนือ', 'ภาคใต้'],
  employmentTypes: ['ทดแทน (Replace)', 'เพิ่มใหม่ (New HC)'],
  branches: [],
  groups: {}, // { 'Retail Ops': ['Cashier', ...] } — ถ้าว่างจะสร้างจากรายชื่อผู้สมัครที่โหลดมา
};

/* ---------- จุดต่อ API + ข้อมูลจำลอง (แก้ชื่อ action/field ตรงนี้) ---------- */
/* ---------------------------------------------------------------
   สัญญา (contract) กับ Apps Script — ปรับชื่อ action / field ให้ตรงของจริงได้ที่ไฟล์นี้ไฟล์เดียว

   api('candidates',        { token })                  -> { success, candidates: [...] }   (backend กรองตาม role แล้ว)
   api('candidate_options', { token })                  -> { success, options: { groups:{กลุ่ม:[ตำแหน่ง]}, branches:[], ... } }  (ไม่บังคับ)
   api('candidate_status',  { token, ids, status })     -> { success }
   api('candidate_create',  { token, candidate })       -> { success, candidate }

   SUPERADMIN เห็นทุกคน / ADMIN ตามกลุ่ม (Group) / RECRUITER เฉพาะที่ตัวเองกรอก
   ⚠ ต้องกรองที่ backend เสมอ — การซ่อนที่หน้าเว็บไม่ใช่การป้องกันข้อมูล
   --------------------------------------------------------------- */

const USE_MOCK = import.meta.env.VITE_CANDIDATES_MOCK === '1';
const getToken = () => { try { return localStorage.getItem('recruithub_token'); } catch { return null; } };

const pick = (o, ...keys) => {
  for (const k of keys) if (o[k] !== undefined && o[k] !== null && o[k] !== '') return o[k];
  return '';
};

const STATUS_LOOKUP = Object.fromEntries(STATUSES.map((s) => [s.k.toLowerCase().replace(/[\s_-]/g, ''), s.k]));
const canonicalStatus = (v) => STATUS_LOOKUP[String(v || '').toLowerCase().replace(/[\s_-]/g, '')] || 'Prescreen';

function normalizeCandidate(raw) {
  const status = canonicalStatus(pick(raw, 'status', 'stage'));
  const applied = parseDate(pick(raw, 'applied_date', 'apply_date', 'created_at'));
  const since = parseDate(pick(raw, 'status_date', 'last_update', 'updated_at')) || applied;
  const t = today();
  return {
    id: String(pick(raw, 'applicant_id', 'id')),
    name: pick(raw, 'full_name', 'name'),
    phone: pick(raw, 'phone', 'mobile', 'tel'),
    position: pick(raw, 'position', 'position_name'),
    company: pick(raw, 'company', 'branch_name', 'store'),
    jobGroup: pick(raw, 'job_group', 'group'),
    status,
    recruiter: pick(raw, 'recruiter', 'rc'),
    team: pick(raw, 'team', 'rc_team'),
    channel: pick(raw, 'channel', 'source'),
    applied,
    appt: parseDate(pick(raw, 'appointment_date', 'appt_date', 'interview_date')),
    appliedRaw: String(pick(raw, 'applied_date', 'apply_date', 'created_at') || ''),
    obRaw: String(pick(raw, 'onboard_date', 'ob_date') || ''),
    apptRaw: String(pick(raw, 'appointment_date', 'appt_date', 'interview_date') || ''),
    ob: parseDate(pick(raw, 'onboard_date', 'ob_date')),
    // จำนวนวันที่อยู่ในสถานะปัจจุบัน
    aging: since ? Math.max(0, Math.round((t - since) / 864e5)) : 0,
    education: pick(raw, 'education'),
    area: pick(raw, 'area'),
    branch: pick(raw, 'branch'),
    employmentType: pick(raw, 'employment_type'),
    note: pick(raw, 'hr_note', 'note'),
    salary: String(pick(raw, 'salary', 'propose_salary') || '').replace(/\D/g, ''),
    createdBy: pick(raw, 'created_by'),
  };
}

async function loadCandidates(user) {
  if (USE_MOCK) return buildMock(user);
  const res = await api('candidates', { token: getToken() });
  if (!res.success) throw new Error(res.message || 'โหลดรายชื่อผู้สมัครไม่สำเร็จ');
  return (res.candidates || []).map(normalizeCandidate);
}

async function loadOptions() {
  if (USE_MOCK) return DEFAULT_OPTIONS;
  try {
    const res = await api('candidate_options', { token: getToken() });
    if (res.success && res.options) return { ...DEFAULT_OPTIONS, ...res.options };
  } catch (_) { /* ใช้ค่าเริ่มต้น */ }
  return DEFAULT_OPTIONS;
}

// ประวัติจริงจากชีต Logs: [{ status, at, by, note }] (ใหม่สุดก่อน) — ล้มเหลว/ว่าง = ใช้ไทม์ไลน์ประมาณการแทน
async function loadHistory(id) {
  if (USE_MOCK) return null;
  try {
    const res = await api('candidate_history', { token: getToken(), id });
    return res.success && Array.isArray(res.history) && res.history.length ? res.history : null;
  } catch (_) { return null; }
}

// คืนแถวล่าสุดจาก backend (สถานะอาจถูกปรับอัตโนมัติ) ; mock = null
async function updateStatus(ids, status, extra = {}) {
  if (USE_MOCK) return null;
  const res = await api('candidate_status', { token: getToken(), ids, status, ...extra });
  if (!res.success) throw new Error(res.message || 'เปลี่ยนสถานะไม่สำเร็จ');
  return (res.candidates || []).map(normalizeCandidate);
}
async function undoStatus(items) {
  if (USE_MOCK) return null;
  const res = await api('candidate_undo', { token: getToken(), items });
  if (!res.success) throw new Error(res.message || 'ย้อนกลับไม่สำเร็จ');
  return (res.candidates || []).map(normalizeCandidate);
}
async function saveNote(id, note) {
  if (USE_MOCK) return;
  const res = await api('candidate_note', { token: getToken(), id, note });
  if (!res.success) throw new Error(res.message || 'บันทึกโน้ตไม่สำเร็จ');
}
async function saveSalary(id, salary) {
  if (USE_MOCK) return;
  const res = await api('candidate_salary', { token: getToken(), id, salary });
  if (!res.success) throw new Error(res.message || 'บันทึกเงินเดือนไม่สำเร็จ');
}

// แก้ตำแหน่ง/สาขา — backend ตรวจสิทธิ์ + ตรวจว่ามีในชีต Ref + ไม่บันทึกถ้าข้อมูลเหมือนเดิม + จดลงชีต Position Edit History
async function savePosition(id, p) {
  if (USE_MOCK) return;
  const res = await api('candidate_position', { token: getToken(), id, job_group: p.jobGroup, position_name: p.position, zone_name: p.area, branch_name: p.branch });
  if (!res.success) throw new Error(res.message || 'แก้ไขตำแหน่งไม่สำเร็จ');
}

// form = ค่าจากฟอร์มเพิ่มผู้สมัคร; ผู้กรอก = RC ของผู้สมัครคนนั้น (backend กำหนดจาก token)
async function createCandidate(form, user) {
  if (USE_MOCK) {
    return normalizeCandidate({
      id: 'N' + Date.now(), full_name: form.name, phone: form.phone, position: form.position, job_group: form.jobGroup,
      status: 'Prescreen', recruiter: user?.display_name || user?.username || '', channel: form.channel,
      applied_date: new Date(), status_date: new Date(), education: form.education, area: form.area, branch: form.branch,
      employment_type: form.employmentType, hr_note: form.note,
    });
  }
  const res = await api('candidate_create', {
    token: getToken(),
    candidate: {
      full_name: form.name, id_card: form.idCard, birth_date_mode: form.birthDate ? 'HAS' : 'NO', birth_date: form.birthDate, age: form.age, source_other: form.channelOther, phone: form.phone,
      education: form.education, channel: form.channel, job_group: form.jobGroup, position: form.position,
      area: form.area, branch: form.branch, employment_type: form.employmentType, hr_note: form.note,
    },
  });
  if (!res.success) throw new Error(res.message || 'บันทึกผู้สมัครไม่สำเร็จ');
  return normalizeCandidate(res.candidate || { ...form, full_name: form.name, status: 'Prescreen', applied_date: new Date() });
}

/* ------------------------- mock (VITE_CANDIDATES_MOCK=1) ------------------------- */
function rng(a) {
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const MOCK_POS = [
  ['Traffic Count (HO-Head Office)', 'BJC Berli Jucker PCL (BJC-HO)', 'Traffic Count'], ['Traffic Count (Rama 9)', 'BJC Berli Jucker PCL (BJC-HO)', 'Traffic Count'],
  ['Senior Sales Executive Donjai', '', 'Sales Donjai'], ['Sales Executive Donjai', 'Donjai Trading', 'Sales Donjai'],
  ['Store Supervisor (Central Rama 9)', 'Central Retail Corporation', 'Retail Ops'], ['Cashier (Big C Bangna)', 'Big C Supercenter', 'Retail Ops'],
  ['Asia Books Sales Staff', 'Asia Books', 'Retail Ops'], ['Marketing Executive', 'CreativaX Studio', 'Marketing'],
  ['Stocker (Big C Rama 4)', 'Big C Supercenter', 'Warehouse'], ['Security Guard (HO)', 'BJC Berli Jucker PCL (BJC-HO)', 'Security'],
  ['Loss Prevention Officer', 'Big C Supercenter', 'Loss Prevention'], ['Promoter (Wawee Coffee)', 'Wawee Coffee', 'Promoter'],
];
const MOCK_RC = [
  ['Sudarat Jantasila', 'Wawee & Asia Book & Talad', [0, 1, 11]], ['Bundit Chantarapratak', 'AM', [2, 3]], ['ME', 'Central Team', [4, 5, 6]],
  ['Piyaporn Suk', 'Creative Team', [7]], ['Kanokwan Rattana', 'Big C Team', [8, 10]], ['Anurak Pimchan', 'HO Team', [9]],
];
const FIRST = ['สมชาย', 'สุพัตรา', 'กมลชนก', 'ธนกร', 'อติกานต์', 'พิมพ์ชนก', 'ธนวัฒน์', 'กัญญารัตน์', 'ชยุต', 'วราภรณ์', 'ณัฐพล', 'ปวีณา', 'ศุภชัย', 'อรอุมา', 'นพดล', 'จิราพร'];
const LAST = ['ใจดี', 'สุขสบาย', 'ศรีสวัสดิ์', 'แก้วมณี', 'วงศ์ใหญ่', 'พงษ์พันธ์', 'บุญมา', 'ทองดี', 'รักษาพล', 'เจริญสุข', 'ปัญญาวุฒิ', 'มั่นคง'];
const MOCK_COUNTS = [66, 14, 16, 30, 14, 12, 2, 3, 2, 21, 1300, 120, 210, 520, 160, 60, 10];

function buildMock(user) {
  const R = rng(20261119), ri = (a, b) => a + Math.floor(R() * (b - a + 1)), pick1 = (a) => a[Math.floor(R() * a.length)];
  const me = user?.display_name || user?.username || 'Nattapong Wong';
  const rcs = MOCK_RC.map(([n, team, pos]) => ({ n: n === 'ME' ? me : n, team, pos }));
  const meIdx = rcs.findIndex((r) => r.n === me);
  const owner = MOCK_POS.map((_, i) => Math.max(0, rcs.findIndex((r) => r.pos.includes(i))));
  const pool = []; MOCK_COUNTS.forEach((n, s) => { for (let i = 0; i < n; i++) pool.push(STATUSES[s].k); });
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  const t = today();
  const rows = pool.map((status, i) => {
    const flow = STATUS_STYLE[status].flow, p = ri(0, MOCK_POS.length - 1);
    const aging = flow <= 4 ? (R() < 0.35 ? ri(4, 9) : ri(0, 3)) : ri(5, 120);
    let appt = null, ob = null;
    if (status === 'Booking') appt = addDays(t, ri(-1, 8));
    if (status === 'Interview') appt = addDays(t, ri(-4, 9));
    if (['Pass', 'Pending', 'Propose', 'Offer', 'Sign Contract'].includes(status)) appt = addDays(t, -ri(1, 6));
    if (status === 'Sign Contract') ob = addDays(t, ri(7, 40));
    if (status === 'Waiting Onboard') ob = addDays(t, ri(2, 30));
    if (status === 'Onboarding') ob = addDays(t, -ri(3, 200));
    const applied = flow <= 4 ? addDays(t, -(aging + ri(0, 9))) : status === 'Onboarding' ? addDays(ob, -ri(10, 40)) : addDays(t, -ri(5, 200));
    const rc = rcs[(p === 7 && R() < 0.08) ? meIdx : owner[p]];
    const phone = '08' + String(ri(10000000, 99999999));
    return {
      id: String(i + 1), name: pick1(FIRST) + ' ' + pick1(LAST),
      phone: phone.replace(/(\d{3})(\d{3})(\d{4})/, '$1-$2-$3'),
      position: MOCK_POS[p][0], company: MOCK_POS[p][1], jobGroup: MOCK_POS[p][2], status,
      recruiter: rc.n, team: rc.team, channel: pick1(DEFAULT_OPTIONS.channels), applied, appt, ob, aging,
      education: '', area: '', branch: '', employmentType: '', note: '',
    };
  });
  if ((user?.role || '').toUpperCase() === 'ADMIN') return rows;
  // RECRUITER: ของตัวเอง + ตำแหน่งที่ตัวเองเคยกรอก
  const entered = new Set(rows.filter((r) => r.recruiter === me).map((r) => r.position));
  return rows.filter((r) => r.recruiter === me || entered.has(r.position));
}

/* ---------- ไอคอน ---------- */
const PATHS = {
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>,
  calendar: <><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /></>,
  users: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></>,
  file: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" /><path d="M14 2v6h6M8 13h8M8 17h6" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  check: <><circle cx="12" cy="12" r="9" /><path d="m8.5 12 2.3 2.3 4.7-5" /></>,
  ban: <><circle cx="12" cy="12" r="9" /><path d="m5.6 5.6 12.8 12.8" /></>,
  eye: <><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  x: <path d="M18 6 6 18M6 6l12 12" />,
  alert: <><path d="M12 3 2 20h20L12 3Z" /><path d="M12 10v4M12 17h.01" /></>,
  swap: <path d="M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7" />,
  left: <path d="m15 18-6-6 6-6" />,
  right: <path d="m9 18 6-6-6-6" />,
  trend: <path d="m3 17 6-6 4 4 8-8M15 7h6v6" />,
};

function Icon({ name, size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {PATHS[name]}
    </svg>
  );
}

/* ---------- เมนูลอย ---------- */
// เมนูลอยยึดตำแหน่งกับ element ที่กด (anchor) — ปิดเมื่อคลิกข้างนอก / กด Esc / เลื่อนหน้า
function Popover({ anchor, onClose, className = '', children }) {
  const ref = useRef(null);
  const [pos, setPos] = useState({ left: 0, top: 0, ready: false });

  useLayoutEffect(() => {
    if (!anchor || !ref.current) return;
    const a = anchor.getBoundingClientRect();
    const w = ref.current.offsetWidth, h = ref.current.offsetHeight;
    const left = Math.min(Math.max(8, a.left), window.innerWidth - w - 8);
    let top = a.bottom + 6;
    if (top + h > window.innerHeight - 8) top = Math.max(8, a.top - h - 6);
    setPos({ left, top, ready: true });
  }, [anchor, children]);

  useEffect(() => {
    const down = (e) => {
      if (ref.current?.contains(e.target) || anchor?.contains(e.target)) return;
      onClose();
    };
    const key = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key);
    window.addEventListener('scroll', onClose, { passive: true });
    return () => {
      document.removeEventListener('mousedown', down);
      document.removeEventListener('keydown', key);
      window.removeEventListener('scroll', onClose);
    };
  }, [anchor, onClose]);

  return (
    <div ref={ref} className={`cd-pop ${className}`}
      style={{ left: pos.left, top: pos.top, visibility: pos.ready ? 'visible' : 'hidden' }}>
      {children}
    </div>
  );
}

/* ---------- แถบรายละเอียดผู้สมัคร ---------- */
const initialOf = (name) => [...(name || '?')].find((c) => !'เแโใไ'.includes(c)) || '?';
const avatarColor = (id) => {
  const palette = ['#d9532c', '#8a6a43', '#4d7c4f', '#9a5aa8', '#3b72c4', '#0f8f86', '#c0486a', '#5b6b86'];
  let h = 0; for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return palette[h % palette.length];
};

function buildTimeline(r) {
  const flow = STATUS_STYLE[r.status].flow;
  const events = [];
  if (r.applied) events.push({ t: `สมัครผ่าน ${r.channel || '—'}`, d: r.applied, f: 0 });
  const cur = addDays(today(), -r.aging);
  const upto = flow === 6 ? 2 : flow;
  for (let k = 0; k <= upto; k++) {
    const d = k === upto && flow !== 6 ? cur
      : addDays(r.applied || cur, Math.round(diffDays(cur, r.applied || cur) * (k / Math.max(upto, 1))));
    events.push({ t: `เข้าสู่ ${k === flow ? r.status : FLOW_STEPS[k]}`, d, f: k });
  }
  if (flow === 6) events.push({ t: r.status, d: cur, f: 6 });
  if (r.appt) events.push({ t: 'นัดหมาย', d: r.appt, f: Math.min(flow, 5) });
  return events.sort((a, b) => b.d - a.d);
}

// หมายเหตุ: ประวัติจริงควรมาจาก API (log การเปลี่ยนสถานะ) — ตอนนี้สร้างจากวันที่ที่มี
function CandidateDrawer({ row, onClose, onChangeStatus, onReschedule, onSalary, onEditPosition, onNote }) {
  const [hist, setHist] = useState(null);
  const [histLoading, setHistLoading] = useState(false);
  const histKey = row ? `${row.id}|${row.status}` : '';
  useEffect(() => {
    setHist(null);
    if (!row) return undefined;
    let alive = true;
    setHistLoading(true);
    loadHistory(row.id).then((h) => { if (alive) { setHist(h); setHistLoading(false); } });
    return () => { alive = false; };
  }, [histKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!row) return undefined;
    const key = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [row, onClose]);

  // ประวัติ: ใส่ "วันนัดสัมภาษณ์" ที่ Booking
  // วันเริ่มงาน: แสดงตอนตั้งครั้งแรก (Sign Contract ฯลฯ) และตอน "เปลี่ยนวัน" จริงเท่านั้น — ถ้าวันเดิมไม่เปลี่ยน (เช่น SYSTEM ปรับเป็น Onboarding) ไม่แสดงบรรทัดนี้
  const histView = useMemo(() => {
    if (!hist) return null;
    let nI = 0, nO = 0, lastOb = '', lastIv = '';
    const out = [...hist].reverse().map((h) => {
      const st = canonicalStatus(h.status);
      let detail = '';
      if (st === 'Booking' && h.interview_date) {
        const ivKey = String(h.interview_date).slice(0, 16);
        if (ivKey !== lastIv) { nI += 1; detail = `${nI === 1 ? 'นัดสัมภาษณ์' : `เปลี่ยนวันนัดสัมภาษณ์ (ครั้งที่ ${nI})`}: ${fmtDateTime(h.interview_date)}`; lastIv = ivKey; }
      }
      else if (OB_STATUSES.includes(st) && h.ob_date) {
        const obKey = String(h.ob_date).slice(0, 10);
        if (obKey !== lastOb) {
          nO += 1;
          detail = `${nO === 1 ? 'วันเริ่มงาน' : `เปลี่ยนวันเริ่มงาน (ครั้งที่ ${nO})`}: ${fmtDateTime(h.ob_date)}`;
          lastOb = obKey;
        }
      }
      if (st === 'Rejected' && String(h.note || '').startsWith('เหตุผล Rejected:')) detail = String(h.note).trim();
      return { ...h, st, detail };
    });
    return out.reverse();
  }, [hist]);

  const st = row ? STATUS_STYLE[row.status] : null;
  const flow = st?.flow;
  const extra = !!row;

  return (
    <>
      <div className={`cd-scrim ${row ? 'cd-on' : ''}`} onClick={onClose} />
      <aside className={`cd-drawer ${row ? 'cd-on' : ''}`} aria-label="รายละเอียดผู้สมัคร" aria-hidden={!row}>
        {row && (
          <>
            <div className="cd-dr-head">
              <span className="cd-av" style={{ background: avatarColor(row.id) }}>{initialOf(row.name)}</span>
              <div style={{ minWidth: 0 }}>
                <h3>{row.name}</h3>
                <p className="cd-tnum">{row.phone}</p>
                <span className={`cd-status ${row.pending ? 'cd-saving' : ''}`} style={{ '--sc': st.c, '--sb': st.b }}><i />{row.status}{row.pending && <em className="cd-mini-spin" aria-label="กำลังบันทึก" />}</span>
              </div>
              <button type="button" className="cd-x" onClick={onClose} aria-label="ปิด"><Icon name="x" /></button>
            </div>

            <div className="cd-dr-body">
              <div>
                <h4 className="cd-sec-t">ความคืบหน้า</h4>
                {flow === 6 ? <div className="cd-banner">สถานะปัจจุบัน: {row.status}</div> : (
                  <div className="cd-steps">
                    {FLOW_STEPS.map((s, i) => (
                      <div key={s} className={`cd-step ${i < flow ? 'cd-done' : ''} ${i === flow ? 'cd-cur' : ''}`} style={{ '--sc': FLOW_COLORS[i] }}>
                        <i />{s}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h4 className="cd-sec-t">ข้อมูลการสมัคร</h4>
                <div className="cd-kv">
                  <div><span>ตำแหน่ง</span><b>{row.position || '—'}{onEditPosition && <button type="button" className="cd-link" onClick={() => onEditPosition(row)}>แก้ไขตำแหน่ง/สาขา</button>}</b></div>
                  <div><span>เขตพื้นที่</span><b>{row.area || '—'}</b></div>
                  <div><span>สาขา</span><b>{row.branch || row.company || '—'}</b></div>
                  <div><span>กลุ่มงาน</span><b>{row.jobGroup || '—'}</b></div>
                  <div><span>ช่องทางสมัคร</span><b>{row.channel || '—'}</b></div>
                  <div><span>RC ผู้รับผิดชอบ</span><b>{row.recruiter || '—'}</b></div>
                  <div><span>ทีม</span><b>{row.team || '—'}</b></div>
                  <div><span>วันที่สมัคร</span><b>{row.appliedRaw ? fmtDateTime(row.appliedRaw) : row.applied ? fmtDate(row.applied) : '—'}</b></div>
                  <div><span>วันที่นัดสัมภาษณ์</span><b>{row.apptRaw ? fmtDateTime(row.apptRaw) : row.appt ? fmtDate(row.appt) : '—'}{(row.status === 'Booking' || row.status === 'Interview') && onReschedule && <button type="button" className="cd-link" disabled={!!row.pending} onClick={() => onReschedule(row)}>เปลี่ยนวัน</button>}</b></div>
                  <div><span>วันที่เริ่มงาน</span><b>{row.obRaw ? fmtDateTime(row.obRaw) : row.ob ? fmtDate(row.ob) : '—'}{OB_STATUSES.includes(row.status) && onReschedule && <button type="button" className="cd-link" disabled={!!row.pending} onClick={() => onReschedule(row)}>เปลี่ยนวัน</button>}</b></div>
                  {SALARY_STATUSES.includes(row.status) && (
                    <div><span>เงินเดือนที่เสนอ</span><b>{fmtMoney(row.salary)}{onSalary && <button type="button" className="cd-link" disabled={!!row.pending} onClick={() => onSalary(row)}>{row.salary ? 'เปลี่ยน' : 'เพิ่ม'}</button>}</b></div>
                  )}
                  <div><span>อยู่ในสถานะนี้</span><b>{flow <= 4 ? (row.aging ? `${row.aging} วัน` : 'วันนี้') : '—'}</b></div>
                </div>
              </div>

              {extra && (
                <div>
                  <h4 className="cd-sec-t">ข้อมูลเพิ่มเติม</h4>
                  <div className="cd-kv">
                    <div><span>ระดับการศึกษา</span><b>{row.education || '—'}</b></div>
                    <div><span>ประเภทการจ้าง</span><b>{row.employmentType || '—'}</b></div>
                    <div style={{ gridColumn: '1 / -1' }}><span>HR Note</span><b style={{ whiteSpace: 'pre-wrap' }}>{row.note || '—'}{onNote && <button type="button" className="cd-link" disabled={!!row.pending} onClick={() => onNote(row)}>{row.note ? 'แก้ไข' : 'เพิ่มโน้ต'}</button>}</b></div>
                  </div>
                </div>
              )}

              <div>
                <h4 className="cd-sec-t">ประวัติ</h4>
                {histLoading && <p className="cd-note"><i className="cd-spinner cd-sm" />กำลังโหลดประวัติ…</p>}
                <ul className="cd-tl">
                  {histView ? histView.map((h, i) => (
                    <li key={i} style={{ '--sc': FLOW_COLORS[STATUS_STYLE[h.st]?.flow ?? 0] }}>
                      {h.st}
                      {h.detail && <small className="cd-tl-detail">{h.detail}</small>}
                      <small>{fmtDateTime(h.at)}{h.by ? ` · โดย ${h.by}` : ''}</small>
                    </li>
                  )) : buildTimeline(row).map((e, i) => (
                    <li key={i} style={{ '--sc': FLOW_COLORS[e.f] }}>{e.t}<small>{fmtDateTime(isoDate(e.d))}</small></li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="cd-dr-foot">
              {/* กำลังบันทึกอยู่ (badge หมุน) → ปิดปุ่มไว้ กันกดซ้ำ จนกว่าจะบันทึกเสร็จ */}
              <button type="button" className="cd-btn cd-primary cd-cta" disabled={!!row.pending}
                style={row.pending ? { opacity: 0.55, cursor: 'not-allowed', boxShadow: 'none' } : undefined}
                onClick={(e) => onChangeStatus(e.currentTarget, [row.id], row.status)}>
                <Icon name="swap" size={16} />{row.pending ? 'กำลังบันทึก…' : 'เปลี่ยนสถานะ'}
              </button>
            </div>
          </>
        )}
      </aside>
    </>
  );
}

/* ---------- ฟอร์มเพิ่มผู้สมัคร ---------- */
const EDUCATION = ['ต่ำกว่า ม.3', 'ม.3', 'ม.6 / ปวช.', 'ปวส.', 'ปริญญาตรี', 'ปริญญาโทขึ้นไป'];
const CHANNELS = ['Facebook', 'JobBKK', 'Jobpub', 'JobsDB', 'Job Fair', 'JobThai', 'Jobtopgun', 'LinkedIn', 'Line', 'Walk-in', 'หน้าสาขา', 'แนะนำจากเพื่อน', 'อื่นๆ'];

const EMPTY = {
  name: '', idCard: '', hasBirth: '', birthText: '', age: '', phone: '', education: '', channel: '', channelOther: '',
  jobGroup: '', position: '', area: '', branch: '', employmentType: '', note: '',
};

// เบอร์โทร: เหลือเฉพาะตัวเลข 10 หลัก (084-333-3333 → 0843333333, +66 → 0)
const normPhone = (v) => {
  let d = String(v || '').replace(/\D/g, '');
  if (d.startsWith('66') && d.length >= 11) d = '0' + d.slice(2);
  return d.slice(0, 10);
};
// วันเกิด: พิมพ์ตัวเลข 8 หลัก ระบบใส่ / ให้ (วว/ดด/ปปปป) รับทั้ง พ.ศ. และ ค.ศ.
const fmtBirthInput = (v) => {
  const d = String(v || '').replace(/\D/g, '').slice(0, 8);
  return d.length > 4 ? `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}` : d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d;
};
function parseBirth(text) {
  const m = String(text || '').match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return null;
  let y = +m[3]; const mo = +m[2], da = +m[1];
  if (y >= 2400) y -= 543;                       // พ.ศ. → ค.ศ.
  const d = new Date(y, mo - 1, da);
  if (y < 1900 || d.getFullYear() !== y || d.getMonth() !== mo - 1 || d.getDate() !== da) return null;
  const t = today();
  if (d > t) return null;
  let age = t.getFullYear() - y;
  if (t.getMonth() < mo - 1 || (t.getMonth() === mo - 1 && t.getDate() < da)) age -= 1;
  if (age > 99) return null;
  return { iso: isoDate(d), age };
}

// ต้องประกาศนอกคอมโพเนนต์ ไม่งั้นช่องกรอกจะเสีย focus ทุกครั้งที่พิมพ์
function Field({ name, label, required, full, error, children }) {
  return (
    <label className={`cd-lbl ${full ? 'cd-full' : ''}`} data-f={name}>
      <span>{label}{required && <i>*</i>}</span>
      {children}
      {error && <span className="cd-err">{error}</span>}
    </label>
  );
}

const uniqSort = (a) => [...new Set(a.filter(Boolean))].sort((x, y) => String(x).localeCompare(String(y), 'th'));

// ฟอร์มเพิ่มผู้สมัคร 3 ส่วน — ผู้กรอกเป็น RC ของผู้สมัครอัตโนมัติ
function AddCandidateModal({ options, onClose, onSubmit, onCheckName }) {
  const [f, setF] = useState(EMPTY);
  const [dups, setDups] = useState({ total: 0, matches: [] });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [formMsg, setFormMsg] = useState('');
  const formRef = useRef(null);
  const dirty = JSON.stringify(f) !== JSON.stringify(EMPTY);

  // เช็คชื่อซ้ำ: หยุดพิมพ์ 0.5 วินาทีแล้วค้นทั้งระบบ (ใช้เตือนเฉยๆ ยังบันทึกได้)
  useEffect(() => {
    const name = f.name.trim();
    if (name.replace(/\s+/g, '').length < 3 || !onCheckName) { setDups({ total: 0, matches: [] }); return undefined; }
    let alive = true;
    const t = setTimeout(async () => {
      try { const r = await onCheckName(name); if (alive) setDups(r); } catch (_) { /* ไม่ให้กระทบการกรอก */ }
    }, 500);
    return () => { alive = false; clearTimeout(t); };
  }, [f.name]); // eslint-disable-line react-hooks/exhaustive-deps

  const clearErr = (...ks) => setErrors((e) => { const n = { ...e }; ks.forEach((k) => delete n[k]); return n; });
  const RESET = { jobGroup: ['position', 'area', 'branch'], position: ['area', 'branch'], area: ['branch'], hasBirth: ['birthText', 'age'] };
  const setVal = (k, v) => {
    const reset = Object.fromEntries((RESET[k] || []).map((x) => [x, '']));
    setF((p) => ({ ...p, [k]: v, ...reset }));
    clearErr(k, ...(RESET[k] || []));
    setFormMsg('');
  };
  const set = (k) => (e) => setVal(k, e.target.value);

  // ---- ล็อคฟอร์ม: ปิดได้เมื่อกดปุ่มเท่านั้น (ไม่ปิดเมื่อคลิกนอกกรอบ) และถามก่อนถ้ามีข้อมูลที่กรอกแล้ว ----
  const tryClose = useCallback(() => {
    if (saving) return;
    if (dirty && !window.confirm('ข้อมูลที่กรอกไว้จะหายไป ต้องการปิดฟอร์มหรือไม่?')) return;
    onClose();
  }, [dirty, saving, onClose]);
  useEffect(() => {
    const key = (e) => { if (e.key === 'Escape') tryClose(); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [tryClose]);
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  // ---- ตัวเลือกแบบเรียงต่อกันตามชีต Ref: กลุ่มงาน → ตำแหน่ง → เขตพื้นที่ → สาขา ----
  const ref = options.ref || [];
  const hasRef = ref.length > 0;
  const groups = useMemo(() => (hasRef ? uniqSort(ref.map((r) => r.job_group)) : Object.keys(options.groups || {}).sort((a, b) => a.localeCompare(b))), [hasRef, ref, options.groups]);
  const positions = useMemo(() => (!f.jobGroup ? [] : hasRef ? uniqSort(ref.filter((r) => r.job_group === f.jobGroup).map((r) => r.position_name)) : (options.groups[f.jobGroup] || [])), [hasRef, ref, f.jobGroup, options.groups]);
  const areas = useMemo(() => (!f.position ? [] : hasRef ? uniqSort(ref.filter((r) => r.job_group === f.jobGroup && r.position_name === f.position).map((r) => r.zone_name)) : options.areas), [hasRef, ref, f.jobGroup, f.position, options.areas]);
  const branches = useMemo(() => (!f.area ? [] : hasRef ? uniqSort(ref.filter((r) => r.job_group === f.jobGroup && r.position_name === f.position && r.zone_name === f.area).map((r) => r.branch_name)) : (options.branches || [])), [hasRef, ref, f.jobGroup, f.position, f.area, options.branches]);

  const birth = f.hasBirth === 'y' ? parseBirth(f.birthText) : null;

  const validate = () => {
    const e = {};
    if (!f.name.trim()) e.name = 'กรอกชื่อ - นามสกุล';
    if (f.idCard && !/^\d{13}$/.test(f.idCard)) e.idCard = 'เลขบัตรประชาชนต้องมี 13 หลัก';
    if (!/^0\d{9}$/.test(f.phone)) e.phone = 'กรอกเบอร์โทรศัพท์ตัวเลข 10 หลัก (ขึ้นต้นด้วย 0)';
    if (!f.hasBirth) e.hasBirth = 'เลือกว่ามีวันเดือนปีเกิดหรือไม่';
    if (f.hasBirth === 'y' && !birth) e.birthText = 'กรอกวัน/เดือน/ปีเกิดให้ถูกต้อง เช่น 25/03/2540 (พ.ศ. หรือ ค.ศ.)';
    if (f.hasBirth === 'n' && !(/^\d{1,2}$/.test(f.age) && +f.age >= 1)) e.age = 'กรอกอายุเป็นตัวเลข';
    if (!f.education) e.education = 'เลือกระดับการศึกษา';
    if (!f.channel) e.channel = 'เลือกแหล่งที่มา';
    if (f.channel === 'อื่นๆ' && !f.channelOther.trim()) e.channelOther = 'ระบุแหล่งที่มา';
    if (!f.jobGroup) e.jobGroup = 'เลือกกลุ่มงาน';
    if (!f.position) e.position = 'เลือกตำแหน่ง';
    if (!f.area) e.area = 'เลือกเขตพื้นที่';
    if (!f.branch.trim()) e.branch = 'เลือกสาขา';
    if (!f.employmentType) e.employmentType = 'เลือกประเภทการจ้าง';
    setErrors(e);
    return e;
  };

  const focusFirst = (e) => {
    const nodes = [...(formRef.current?.querySelectorAll('[data-f]') || [])];
    const first = nodes.find((n) => e[n.dataset.f]);
    if (!first) return;
    first.scrollIntoView({ block: 'center', behavior: 'smooth' });
    first.querySelector('input,select,textarea')?.focus({ preventScroll: true });
  };

  const submit = async (ev) => {
    ev.preventDefault();
    if (saving) return;
    const e = validate();
    const n = Object.keys(e).length;
    if (n) {
      setFormMsg(`กรอกข้อมูลไม่ครบหรือไม่ถูกต้อง`);
      focusFirst(e);
      return;
    }
    setFormMsg(''); setSaving(true); setSubmitError('');
    try {
      await onSubmit({
        ...f, name: f.name.trim(), branch: f.branch.trim(), channelOther: f.channel === 'อื่นๆ' ? f.channelOther.trim() : '',
        birthDate: birth ? birth.iso : '', age: birth ? String(birth.age) : f.age,
      });
    } catch (err) {
      setSubmitError(err.message || 'บันทึกไม่สำเร็จ');
      setSaving(false);
    }
  };

  const select = (k, list, ph, disabled) => (
    <select className={`cd-select ${errors[k] ? 'cd-invalid' : ''}`} value={f[k]} onChange={set(k)} disabled={disabled}>
      <option value="">{ph}</option>
      {list.map((x) => <option key={x} value={x}>{x}</option>)}
    </select>
  );

  return (
    <div className="cd-modal cd-on" role="dialog" aria-modal="true" aria-label="เพิ่มผู้สมัคร">
      <div className="cd-scrim cd-on" style={{ position: 'absolute', zIndex: 0 }} />
      <form ref={formRef} className="cd-dialog cd-wide" onSubmit={submit} noValidate>
        <header>
          <h3>เพิ่มผู้สมัคร</h3>
          <button type="button" className="cd-x" onClick={tryClose} aria-label="ปิด" disabled={saving}><Icon name="x" /></button>
        </header>
        <div className="cd-body">
          <section className="cd-fsec">
            <h4>1. ข้อมูลผู้สมัครเบื้องต้น</h4>
            <div className="cd-fgrid">
              <Field name="name" error={errors.name} label="ชื่อ - นามสกุล" required><input className={`cd-input ${errors.name ? 'cd-invalid' : ''}`} value={f.name} onChange={set('name')} autoComplete="off" autoFocus />
                {dups.matches.length > 0 && (
                  <div className="cd-dup" role="alert">
                    <b>⚠ พบข้อมูล Candidate ซ้ำในระบบ {dups.total || dups.matches.length} รายการ:</b>
                    {dups.matches.map((m) => <div key={m.id}>{m.name} ({m.id}) — Status: {m.status} | Created By: {m.created_by || '—'}</div>)}
                  </div>
                )}
              </Field>
              <Field name="idCard" error={errors.idCard} label="เลขบัตรประชาชน (13 หลัก)"><input className={`cd-input ${errors.idCard ? 'cd-invalid' : ''}`} value={f.idCard} onChange={(e) => setVal('idCard', e.target.value.replace(/\D/g, '').slice(0, 13))} inputMode="numeric" autoComplete="off" /></Field>
              <Field name="phone" error={errors.phone} label="เบอร์โทรศัพท์" required><input className={`cd-input ${errors.phone ? 'cd-invalid' : ''}`} value={f.phone} onChange={(e) => setVal('phone', normPhone(e.target.value))} inputMode="tel" placeholder="0XXXXXXXXX" autoComplete="off" /></Field>
              <Field name="hasBirth" error={errors.hasBirth} label="มีวันเดือนปีเกิดหรือไม่" required>
                <select className={`cd-select ${errors.hasBirth ? 'cd-invalid' : ''}`} value={f.hasBirth} onChange={set('hasBirth')}>
                  <option value="">เลือก</option><option value="y">มี</option><option value="n">ไม่มี</option>
                </select>
              </Field>
              {f.hasBirth === 'y' && (
                <Field name="birthText" error={errors.birthText} label="วัน/เดือน/ปีเกิด (พ.ศ. หรือ ค.ศ.)" required>
                  <input className={`cd-input ${errors.birthText ? 'cd-invalid' : ''}`} value={f.birthText} onChange={(e) => setVal('birthText', fmtBirthInput(e.target.value))} inputMode="numeric" placeholder="วว/ดด/ปปปป" autoComplete="off" />
                  {birth && <span className="cd-note">อายุ {birth.age} ปี (คำนวณอัตโนมัติ)</span>}
                </Field>
              )}
              {f.hasBirth === 'n' && (
                <Field name="age" error={errors.age} label="อายุ (ปี)" required>
                  <input className={`cd-input ${errors.age ? 'cd-invalid' : ''}`} value={f.age} onChange={(e) => setVal('age', e.target.value.replace(/\D/g, '').slice(0, 2))} inputMode="numeric" placeholder="เช่น 25" autoComplete="off" />
                </Field>
              )}
              <Field name="education" error={errors.education} label="ระดับการศึกษา" required>{select('education', options.education, 'เลือกระดับการศึกษา')}</Field>
              <Field name="channel" error={errors.channel} label="แหล่งที่มา" required>{select('channel', options.channels, 'เลือกแหล่งที่มา')}</Field>
              {f.channel === 'อื่นๆ' && (
                <Field name="channelOther" error={errors.channelOther} label="ระบุแหล่งที่มา" required>
                  <input className={`cd-input ${errors.channelOther ? 'cd-invalid' : ''}`} value={f.channelOther} onChange={set('channelOther')} autoComplete="off" />
                </Field>
              )}
            </div>
          </section>

          <section className="cd-fsec">
            <h4>2. ตำแหน่งและพื้นที่ลงงาน</h4>
            <div className="cd-fgrid">
              <Field name="jobGroup" error={errors.jobGroup} label="กลุ่มงาน" required>{select('jobGroup', groups, 'เลือกกลุ่มงาน')}</Field>
              <Field name="position" error={errors.position} label="ตำแหน่ง" required>{select('position', positions, 'เลือกตำแหน่ง', !f.jobGroup)}</Field>
              <Field name="area" error={errors.area} label="เขตพื้นที่" required>{select('area', areas, 'เลือกเขตพื้นที่', !f.position)}</Field>
              <Field name="branch" error={errors.branch} label="สาขา" required>{select('branch', branches, 'เลือกสาขา', !f.area)}</Field>
              <Field name="employmentType" error={errors.employmentType} label="ประเภทการจ้าง" required full>{select('employmentType', options.employmentTypes, 'เลือกประเภทการจ้าง')}</Field>
            </div>
          </section>

          <section className="cd-fsec">
            <h4>3. บันทึกเพิ่มเติม</h4>
            <label className="cd-lbl"><span>HR Note (ไม่บังคับ)</span>
              <textarea className="cd-input" style={{ minHeight: 96 }} value={f.note} onChange={set('note')} />
            </label>
          </section>
          {submitError && <div className="cd-banner">{submitError}</div>}
        </div>
        <footer>
          {formMsg && <span className="cd-form-msg" role="alert">{formMsg}</span>}
          <button type="button" className="cd-btn cd-soft" onClick={tryClose} disabled={saving}>ยกเลิก</button>
          <button type="button" className="cd-btn cd-soft" onClick={() => { setF(EMPTY); setErrors({}); setSubmitError(''); setFormMsg(''); }} disabled={saving}>ล้างฟอร์ม</button>
          <button type="submit" className="cd-btn cd-green" disabled={saving}>{saving ? 'กำลังบันทึก…' : 'บันทึกผู้สมัคร'}</button>
        </footer>
      </form>
    </div>
  );
}

/* ---------- ป๊อปอัพแก้ตำแหน่ง / สาขา ---------- */
function EditPositionModal({ row, options, onClose, onSubmit }) {
  const init = { jobGroup: row.jobGroup || '', position: row.position || '', area: row.area || '', branch: row.branch || row.company || '' };
  const [f, setF] = useState(init);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const ref = options.ref || [];
  const hasRef = ref.length > 0;
  const groups = useMemo(() => (hasRef ? uniqSort(ref.map((r) => r.job_group)) : Object.keys(options.groups || {}).sort((a, b) => a.localeCompare(b))), [hasRef, ref, options.groups]);
  const positions = useMemo(() => (!f.jobGroup ? [] : hasRef ? uniqSort(ref.filter((r) => r.job_group === f.jobGroup).map((r) => r.position_name)) : ((options.groups || {})[f.jobGroup] || [])), [hasRef, ref, f.jobGroup, options.groups]);
  const areas = useMemo(() => (!f.position ? [] : hasRef ? uniqSort(ref.filter((r) => r.job_group === f.jobGroup && r.position_name === f.position).map((r) => r.zone_name)) : (options.areas || [])), [hasRef, ref, f.jobGroup, f.position, options.areas]);
  const branches = useMemo(() => (!f.area ? [] : hasRef ? uniqSort(ref.filter((r) => r.job_group === f.jobGroup && r.position_name === f.position && r.zone_name === f.area).map((r) => r.branch_name)) : (options.branches || [])), [hasRef, ref, f.jobGroup, f.position, f.area, options.branches]);

  const RESET = { jobGroup: ['position', 'area', 'branch'], position: ['area', 'branch'], area: ['branch'] };
  const setVal = (k, v) => {
    const reset = Object.fromEntries((RESET[k] || []).map((x) => [x, '']));
    setF((p) => ({ ...p, [k]: v, ...reset }));
    setError('');
  };
  const changed = ['jobGroup', 'position', 'area', 'branch'].some((k) => f[k] !== init[k]);
  const complete = !!(f.jobGroup && f.position && f.area && f.branch);

  const cancel = useCallback(() => { if (!saving) onClose(); }, [saving, onClose]);
  useEffect(() => {
    const key = (e) => { if (e.key === 'Escape') cancel(); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [cancel]);

  const go = async (e) => {
    e.preventDefault();
    if (saving) return;
    if (!changed) { setError('ยังไม่ได้แก้ไขข้อมูล'); return; }   // ไม่แก้สักช่อง = ไม่บันทึก
    if (!complete) { setError('กรุณาเลือกข้อมูลให้ครบทุกช่อง'); return; }
    setSaving(true); setError('');
    try { await onSubmit(f); } catch (err) { setError(err.message || 'บันทึกไม่สำเร็จ'); setSaving(false); }
  };

  const sel = (k, list, ph, disabled) => (
    <select className="cd-select" value={f[k]} onChange={(e) => setVal(k, e.target.value)} disabled={disabled || saving}>
      <option value="">{ph}</option>
      {list.map((x) => <option key={x} value={x}>{x}</option>)}
    </select>
  );

  return (
    <div className="cd-modal cd-on" role="dialog" aria-modal="true" aria-label="แก้ไขตำแหน่ง/สาขา">
      <div className="cd-scrim cd-on" style={{ position: 'absolute', zIndex: 0 }} />
      <form className="cd-dialog" onSubmit={go} noValidate>
        <header><h3>แก้ไขตำแหน่ง / สาขา — {row.name}</h3></header>
        <div className="cd-body">
          <div className="cd-fgrid">
            <Field name="jobGroup" label="กลุ่มงาน" required>{sel('jobGroup', groups, 'เลือกกลุ่มงาน')}</Field>
            <Field name="position" label="ตำแหน่ง" required>{sel('position', positions, 'เลือกตำแหน่ง', !f.jobGroup)}</Field>
            <Field name="area" label="เขตพื้นที่" required>{sel('area', areas, 'เลือกเขตพื้นที่', !f.position)}</Field>
            <Field name="branch" label="สาขา" required>{sel('branch', branches, 'เลือกสาขา', !f.area)}</Field>
          </div>
          {!changed && <span className="cd-note">ยังไม่ได้แก้ไขข้อมูล</span>}
          {error && <div className="cd-banner">{error}</div>}
        </div>
        <footer>
          <button type="button" className="cd-btn cd-soft" onClick={cancel} disabled={saving}>ยกเลิก</button>
          <button type="submit" className="cd-btn cd-primary" disabled={saving || !changed || !complete}>{saving ? 'กำลังบันทึก…' : 'บันทึก'}</button>
        </footer>
      </form>
    </div>
  );
}

/* ---------- ป๊อปอัพกรอกข้อมูลประกอบการเปลี่ยนสถานะ (วันนัด / เงินเดือน / วันเริ่มงาน) ---------- */
const EXTRA_KIND = { Booking: 'dt', Interview: 'dt', Propose: 'salary', 'Sign Contract': 'ob', 'Waiting Onboard': 'ob', Onboarding: 'ob', Rejected: 'reason' };
const EXTRA_META = {
  dt: { title: 'วันและเวลานัดสัมภาษณ์', type: 'datetime-local' },
  salary: { title: 'เงินเดือนที่เสนอ (บาท) — ตัวเลขเท่านั้น', type: 'text' },
  ob: { title: 'วันที่เริ่มงาน (OB)', type: 'date' },
  reason: { title: 'เหตุผลที่ Rejected', type: 'text' },
  note: { title: 'HR Note', type: 'text' },
};
function StatusExtraModal({ status, count, initial, onCancel, onConfirm, kindOverride, heading }) {
  const kind = kindOverride || EXTRA_KIND[status], meta = EXTRA_META[kind];
  const [v, setV] = useState(initial || '');
  const [err, setErr] = useState('');
  useEffect(() => {
    const key = (e) => { if (e.key === 'Escape') onCancel(); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [onCancel]);
  const go = (e) => {
    e.preventDefault();
    if ((kind !== 'note' && !String(v).trim()) || (kind === 'salary' && !(+v > 0))) { setErr('กรุณากรอกข้อมูลให้ครบ'); return; }
    onConfirm(kind === 'dt' ? { interview_date: v } : kind === 'ob' ? { ob_date: v } : kind === 'reason' ? { reject_reason: String(v).trim() } : kind === 'note' ? { hr_note: String(v).trim() } : { propose_salary: String(v) });
  };
  return (
    <div className="cd-modal cd-on" role="dialog" aria-modal="true" aria-label={meta.title}>
      <div className="cd-scrim cd-on" style={{ position: 'absolute', zIndex: 0 }} onClick={onCancel} />
      <form className="cd-dialog" onSubmit={go} noValidate>
        <header><h3>{heading || `เปลี่ยนสถานะเป็น ${status}${count > 1 ? ` (${count} รายการ)` : ''}`}</h3></header>
        <div className="cd-body">
          <label className="cd-lbl"><span>{meta.title}<i style={{ color: '#e5484d', fontStyle: 'normal', marginLeft: 2 }}>*</i></span>
            {(kind === 'reason' || kind === 'note')
              ? <textarea className={`cd-input ${err ? 'cd-invalid' : ''}`} style={{ minHeight: 96 }} value={v} maxLength={kind === 'note' ? 500 : 300} placeholder={kind === 'note' ? 'บันทึกเพิ่มเติมเกี่ยวกับผู้สมัคร (เว้นว่างเพื่อลบโน้ต)' : 'เช่น เงินเดือนไม่ตรงความคาดหวัง / ติดต่อไม่ได้ / ไม่ผ่านการสัมภาษณ์'} onChange={(e) => { setV(e.target.value); setErr(''); }} autoFocus />
              : <input className={`cd-input ${err ? 'cd-invalid' : ''}`} type={meta.type} value={v} onChange={(e) => { setV(kind === 'salary' ? e.target.value.replace(/\D/g, '').slice(0, 9) : e.target.value); setErr(''); }} inputMode={kind === 'salary' ? 'numeric' : undefined} autoFocus />
            }
            {err && <span className="cd-err">{err}</span>}
          </label>
        </div>
        <footer>
          <button type="button" className="cd-btn cd-soft" onClick={onCancel}>ยกเลิก</button>
          <button type="submit" className="cd-btn cd-primary">ยืนยัน</button>
        </footer>
      </form>
    </div>
  );
}

/* ---------- หน้าหลัก ---------- */
const fmt = (n) => n.toLocaleString('en-US');
const PER_PAGE = [10, 25, 50];

/* ---------- มุมมองด่วน ---------- */
const weekRange = () => {
  const t = today(), dow = (t.getDay() + 6) % 7; // จันทร์เป็นวันแรก
  const start = addDays(t, -dow);
  return [start, addDays(start, 6)];
};
const VIEWS = [
  { key: 'all', label: 'ทั้งหมด', test: () => true },
  { key: 'mine', label: 'ของฉัน (RC)', adminOnly: true, test: (r, ctx) => r.recruiter === ctx.me },
  {
    key: 'interview-week', label: 'นัดสัมภาษณ์สัปดาห์นี้',
    test: (r, ctx) => (r.status === 'Booking' || r.status === 'Interview') && r.appt && r.appt >= ctx.week[0] && r.appt <= ctx.week[1],
  },
  {
    key: 'onboard-soon', label: 'จะออนบอร์ดในเร็วๆ นี้',
    test: (r, ctx) => r.status === 'Waiting Onboard' && r.ob && r.ob >= ctx.today && r.ob <= addDays(ctx.today, 14),
  },
];

const SORTS = {
  'applied-desc': { label: 'วันที่สมัครล่าสุด', fn: (a, b) => (b.applied || 0) - (a.applied || 0) },
  'applied-asc': { label: 'วันที่สมัครเก่าสุด', fn: (a, b) => (a.applied || 0) - (b.applied || 0) },
  'aging-desc': { label: 'ค้างนานที่สุด', fn: (a, b) => b.aging - a.aging },
  'appt-asc': { label: 'วันที่นัดใกล้ที่สุด', fn: (a, b) => (a.appt ? +a.appt : 1e15) - (b.appt ? +b.appt : 1e15) },
  'name-asc': { label: 'ชื่อ ก–ฮ', fn: (a, b) => a.name.localeCompare(b.name, 'th') },
};

function matchStatus(row, value) {
  if (!value) return true;
  const [kind, v] = [value[0], value.slice(2)];
  if (kind === 's') return row.status === v;
  const card = CARDS.find((c) => c.key === v);
  return !!card && card.statuses.includes(row.status);
}

// เซลล์วันที่ในตาราง: "4 ธ.ค. 2569" + เวลาบรรทัดล่าง (ถ้ามี)
function DateTimeCell({ raw, d }) {
  const m = String(raw || '').match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
  if (!m) return d ? <span className="cd-date">{fmtDate(d)}</span> : <span className="cd-dash">—</span>;
  const time = m[4] && !(m[4] === '00' && m[5] === '00') ? `${m[4]}:${m[5]} น.` : '';
  return <span className="cd-date">{`${+m[3]} ${TH_MONTHS[+m[2] - 1]} ${+m[1]}`}{time && <small>{time}</small>}</span>;
}

function StatusMeta({ row }) {
  const a = row.aging, late = a > 3;
  const late$ = (t) => <span className="cd-meta cd-late"><Icon name="alert" size={12} />{t}</span>;
  const plain = (t) => <span className="cd-meta">{t}</span>;
  switch (row.status) {
    case 'Prescreen': case 'Booking': case 'Interview':
      return late ? late$(`ค้างมา ${a} วัน`) : plain(a ? `${a} วัน` : 'วันนี้');
    case 'Hold': return plain(`พักไว้ ${a} วัน`);
    case 'Pass': return plain('ผ่านสัมภาษณ์');
    case 'Pending': return late ? late$(`รอผล ${a} วัน`) : plain('รอผลพิจารณา');
    case 'Propose': return plain('เสนอเงื่อนไขแล้ว');
    case 'Offer': return late ? late$(`รอตอบรับ ${a} วัน`) : plain('รอตอบรับ');
    case 'Sign Contract': return plain('รอเซ็นสัญญา');
    case 'Waiting Onboard': return plain('รอเริ่มงาน');
    case 'Onboarding': return plain('เริ่มงานแล้ว');
    case 'Miss Call': return plain('ติดต่อไม่ได้');
    case 'No Show': return plain('ไม่มาตามนัด');
    case 'Not Pass': return plain('ไม่ผ่านการพิจารณา');
    case 'Rejected': return plain('ถูกปฏิเสธ');
    case 'Resigned': return plain('ลาออก');
    default: return plain('อยู่ในบัญชีดำ');
  }
}

export default function Candidates() {
  const { user } = useAuth();
  const isAdmin = ['ADMIN', 'SUPERADMIN', 'SUPER_ADMIN'].includes(String(user?.role || '').toUpperCase().replace(/[\s-]+/g, '_'));
  const me = user?.display_name || user?.username || '';

  const cacheKey = `candidates:${user?.username || ''}`;
  const cachedEntry = cacheGet(cacheKey);
  const cached = cachedEntry?.data || null;
  const [rows, setRows] = useState(() => cached?.rows || []);
  const [options, setOptions] = useState(() => cached?.options || DEFAULT_OPTIONS);
  const [loading, setLoading] = useState(!cached);
  const [loadError, setLoadError] = useState('');
  const [f, setF] = useState({ q: '', from: '', to: '', status: '', group: '', rc: '', view: 'all', sort: 'applied-desc', page: 1, per: 10 });
  const [selected, setSelected] = useState(() => new Set());
  const [drawerId, setDrawerId] = useState(null);
  const [adding, setAdding] = useState(false);
  const [pop, setPop] = useState(null); // { anchor, kind, ids, current }
  const [toast, setToast] = useState(null); // { msg, undo }
  const [pendingOpen, setPendingOpen] = useState(null); // id ที่มาจากกระดิ่ง → เปิดเมนูเปลี่ยนสถานะให้
  const toastTimer = useRef(null);
  const deepRetried = useRef(false);
  const [searchParams, setSearchParams] = useSearchParams();

  // มาจากปุ่ม Add Candidate ในหน้า About (/candidates?add=1) → เปิดฟอร์มเพิ่มผู้สมัครทันที
  // มาจากกระดิ่งแจ้งเตือนผู้สมัครค้างสถานะ (/candidates?change=<id>) → เปิดรายละเอียด + เมนูเปลี่ยนสถานะของคนนั้น
  useEffect(() => {
    const add = searchParams.get('add') === '1';
    const cid = searchParams.get('change');
    if (!add && !cid) return;
    if (add) setAdding(true);
    if (cid) { setDrawerId(cid); setPendingOpen(cid); }
    setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams]);

  const patch = (p) => setF((s) => ({ ...s, page: 1, ...p }));
  const closePop = useCallback(() => setPop(null), []);

  /* ---------- load ---------- */
  const reload = useCallback(async ({ silent } = {}) => {
    if (!silent) { setLoading(true); setLoadError(''); }
    try {
      const [list, opts] = await Promise.all([loadCandidates(user), loadOptions()]);
      setRows(list);
      // ถ้า API ไม่ส่งกลุ่มงาน→ตำแหน่ง ให้สร้างจากรายชื่อที่โหลดมา
      const groups = { ...(opts.groups || {}) };
      if (!Object.keys(groups).length) {
        list.forEach((r) => {
          if (!r.jobGroup || !r.position) return;
          (groups[r.jobGroup] ||= []);
          if (!groups[r.jobGroup].includes(r.position)) groups[r.jobGroup].push(r.position);
        });
      }
      setOptions({ ...opts, groups });
      cacheSet(cacheKey, { rows: list, options: { ...opts, groups } });
    } catch (e) {
      if (!silent) setLoadError(e.message || 'โหลดข้อมูลไม่สำเร็จ');
    } finally { if (!silent) setLoading(false); }
  }, [user, cacheKey]);
  useEffect(() => {
    // มีแคชของผู้ใช้นี้: ยังสดอยู่ → ไม่โหลด / เก่าแล้ว → โหลดใหม่เงียบๆ (ไม่ขึ้นแถบโหลด) ; ไม่มีแคช → โหลดปกติ
    if (cachedEntry) { if (!cacheFresh(cachedEntry)) reload({ silent: true }); return; }
    reload();
  }, [reload]); // eslint-disable-line react-hooks/exhaustive-deps
  // การแก้ไขในหน้า (เปลี่ยนสถานะ / เพิ่มผู้สมัคร) อัปเดตแคชด้วย กลับมาแล้วเห็นข้อมูลล่าสุดทันที
  useEffect(() => { if (!loading && !loadError && cacheGet(cacheKey)) cacheUpdate(cacheKey, { rows, options }); }, [rows, options, loading, loadError, cacheKey]);
  useEffect(() => () => clearTimeout(toastTimer.current), []);

  const showToast = (msg, undo) => {
    clearTimeout(toastTimer.current);
    setToast({ msg, undo });
    toastTimer.current = setTimeout(() => setToast(null), undo ? 6500 : 3800);
  };

  /* ---------- derived ---------- */
  const ctx = useMemo(() => ({ me, today: today(), week: weekRange() }), [me]);
  const groupsList = useMemo(() => [...new Set(rows.map((r) => r.jobGroup).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'th')), [rows]);
  const rcList = useMemo(() => [...new Set(rows.map((r) => r.recruiter).filter(Boolean))].sort((a, b) => a.localeCompare(b)), [rows]);

  const scoped = useMemo(() => {
    const q = f.q.trim().toLowerCase(), qd = q.replace(/\D/g, '');
    const from = f.from ? parseDate(f.from) : null, to = f.to ? parseDate(f.to) : null;
    return rows.filter((r) => {
      if (f.group && r.jobGroup !== f.group) return false;
      if (isAdmin && f.rc && r.recruiter !== f.rc) return false;
      if (from && (!r.applied || r.applied < from)) return false;
      if (to && (!r.applied || r.applied > to)) return false;
      if (q) {
        const hay = `${r.name} ${r.position} ${r.company} ${r.recruiter} ${r.channel}`.toLowerCase();
        if (!hay.includes(q) && !(qd && r.phone.replace(/\D/g, '').includes(qd))) return false;
      }
      return true;
    });
  }, [rows, f.q, f.from, f.to, f.group, f.rc, isAdmin]);
  const base = useMemo(() => scoped.filter((r) => matchStatus(r, f.status)), [scoped, f.status]);

  const views = VIEWS.filter((v) => isAdmin || !v.adminOnly);
  const activeView = views.find((v) => v.key === f.view) || views[0];
  const viewRows = useMemo(() => base.filter((r) => activeView.test(r, ctx)).sort(SORTS[f.sort].fn), [base, activeView, ctx, f.sort]);
  const viewCounts = useMemo(() => Object.fromEntries(views.map((v) => [v.key, base.filter((r) => v.test(r, ctx)).length])), [base, views, ctx]);

  const pages = Math.max(1, Math.ceil(viewRows.length / f.per));
  const page = Math.min(f.page, pages);
  const pageRows = viewRows.slice((page - 1) * f.per, page * f.per);

  const cardCounts = useMemo(() => CARDS.map((c) => scoped.filter((r) => c.statuses.includes(r.status)).length), [scoped]);
  const growth = useMemo(() => {
    const t = today(), cur = addDays(t, -30), prev = addDays(t, -60);
    if (f.from || f.to) return null;
    const a = scoped.filter((r) => r.applied && r.applied > cur).length;
    const b = scoped.filter((r) => r.applied && r.applied > prev && r.applied <= cur).length;
    return b ? Math.round(((a - b) / b) * 100) : null;
  }, [scoped, f.from, f.to]);

  /* ---------- selection ---------- */
  const toggleRow = (id) => setSelected((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const pageIds = pageRows.map((r) => r.id);
  const pageSelCount = pageIds.filter((id) => selected.has(id)).length;
  const allPageSelected = pageIds.length > 0 && pageSelCount === pageIds.length;
  const togglePage = () => setSelected((s) => { const n = new Set(s); pageIds.forEach((id) => (allPageSelected ? n.delete(id) : n.add(id))); return n; });
  const selectAllFiltered = () => setSelected(new Set(viewRows.map((r) => r.id)));
  const headCheck = useRef(null);
  useEffect(() => { if (headCheck.current) headCheck.current.indeterminate = pageSelCount > 0 && !allPageSelected; }, [pageSelCount, allPageSelected]);

  /* ---------- actions ---------- */
  const pendingRef = useRef(new Map()); // id -> promise ของงานที่กำลังบันทึก (ให้ปุ่มย้อนกลับรอจนบันทึกเสร็จก่อน)
  const setPending = (idSet, on) => setRows((rs) => rs.map((r) => (idSet.has(r.id) ? { ...r, pending: on } : r)));
  const mergeFresh = (fresh) => {
    if (!fresh?.length) return;
    const m = new Map(fresh.map((c) => [c.id, c]));
    setRows((rs) => rs.map((r) => (m.has(r.id) ? { ...r, ...m.get(r.id), pending: false } : r)));
  };
  const undoChange = async (prev) => {
    setToast(null);
    const idSet = new Set(prev.map((p) => p.id));
    await Promise.all(prev.map((p) => pendingRef.current.get(p.id)).filter(Boolean)); // รอให้การเปลี่ยนเดิมบันทึกเสร็จก่อน
    setRows((rs) => rs.map((r) => { const p = prev.find((x) => x.id === r.id); return p ? { ...r, ...p, pending: true } : r; }));
    showToast('ย้อนกลับสถานะเรียบร้อยแล้ว');
    try {
      mergeFresh(await undoStatus(prev.map((p) => ({ id: p.id, status: p.status }))));
      setPending(idSet, false);
    } catch (e) {
      setPending(idSet, false);
      showToast(e.message || 'ย้อนกลับไม่สำเร็จ');
      reload({ silent: true });
    }
  };
  // แสดงผลทันที (badge เปลี่ยนสี + spinner + toast สำเร็จ) แล้วบันทึกเบื้องหลัง ถ้าบันทึกไม่สำเร็จค่อยย้อนค่าและแจ้งเตือน
  const changeStatus = async (ids, status, { force, extra } = {}) => {
    const idSet = new Set(ids);
    const cur = rows.filter((r) => idSet.has(r.id));
    const sameStatus = !!extra && cur.length > 0 && cur.every((r) => r.status === status);
    if (!force && !sameStatus && !allowedNext(cur.map((r) => r.status)).includes(status)) {
      showToast('เปลี่ยนเป็นสถานะนี้ไม่ได้ตามลำดับขั้นตอน');
      return;
    }
    const prev = cur.map((r) => ({ ...r, pending: false }));
    const predicted = autoStatus(cur[0]?.status, status, extra);
    const patchRow = (r) => ({
      ...r, status: autoStatus(r.status, status, extra), aging: 0, pending: true,
      ...(extra?.interview_date ? { appt: parseDate(extra.interview_date), apptRaw: extra.interview_date } : {}),
      ...(extra?.ob_date ? { ob: parseDate(extra.ob_date), obRaw: extra.ob_date } : {}),
      ...(extra?.propose_salary ? { salary: String(extra.propose_salary).replace(/\D/g, '') } : {}),
    });
    setRows((rs) => rs.map((r) => (idSet.has(r.id) ? patchRow(r) : r)));

    // toast สำเร็จขึ้นทันที ไม่รอ Apps Script
    if (sameStatus) {
      const what = extra.interview_date ? 'เปลี่ยนวันนัดสัมภาษณ์' : extra.ob_date ? 'เปลี่ยนวันเริ่มงาน' : 'บันทึกข้อมูล';
      showToast(`${what}เรียบร้อยแล้ว${predicted !== status ? ` (ระบบปรับสถานะเป็น ${predicted} อัตโนมัติ)` : ''}`);
    } else {
      showToast(`เปลี่ยนสถานะ ${fmt(ids.length)} รายการเป็น ${predicted}${predicted !== status ? ' (ปรับอัตโนมัติ)' : ''}`, NEG_STATUSES.includes(predicted) ? () => undoChange(prev) : undefined);
    }

    const job = updateStatus(ids, status, extra);
    ids.forEach((id) => pendingRef.current.set(id, job.catch(() => {})));
    try {
      const fresh = await job;
      mergeFresh(fresh);
      setPending(idSet, false);
      const final = fresh?.length ? fresh[0].status : predicted;
      if (final !== predicted) showToast(`ระบบปรับสถานะเป็น ${final} อัตโนมัติ`);
    } catch (e) {
      setRows((rs) => rs.map((r) => { const p = prev.find((x) => x.id === r.id); return p ? { ...r, ...p } : r; }));
      showToast(e.message || 'เปลี่ยนสถานะไม่สำเร็จ');
    } finally {
      ids.forEach((id) => pendingRef.current.delete(id));
    }
  };
  const [posAsk, setPosAsk] = useState(null); // แถวที่กำลังแก้ตำแหน่ง/สาขา
  const doPosition = async (id, form) => {
    await savePosition(id, form);   // ถ้า error จะโยนกลับไปให้ป๊อปอัพแสดง
    setRows((rs) => rs.map((r) => (r.id === id ? { ...r, jobGroup: form.jobGroup, position: form.position, area: form.area, branch: form.branch, company: form.branch } : r)));
    setPosAsk(null);
    showToast('แก้ไขตำแหน่ง/สาขาเรียบร้อยแล้ว');
  };
  const [noteAsk, setNoteAsk] = useState(null); // { id, value }
  const doNote = async (id, value) => {
    const prevNote = rows.find((r) => r.id === id)?.note || '';
    setRows((rs) => rs.map((r) => (r.id === id ? { ...r, note: value } : r)));
    try { await saveNote(id, value); showToast('บันทึก HR Note เรียบร้อยแล้ว'); }
    catch (e) { setRows((rs) => rs.map((r) => (r.id === id ? { ...r, note: prevNote } : r))); showToast(e.message || 'บันทึกโน้ตไม่สำเร็จ'); }
  };
  const [salaryAsk, setSalaryAsk] = useState(null); // { id, value }
  const doSalary = async (id, value) => {
    const digits = String(value).replace(/\D/g, '');
    try {
      await saveSalary(id, digits);
      setRows((rs) => rs.map((r) => (r.id === id ? { ...r, salary: digits } : r)));
      showToast('เปลี่ยนเงินเดือนเรียบร้อยแล้ว');
    } catch (e) { showToast(e.message || 'บันทึกเงินเดือนไม่สำเร็จ'); }
  };
  const checkName = async (name) => {
    const key = name.replace(/\s+/g, '').toLowerCase();
    if (USE_MOCK) {
      const m = rows.filter((r) => r.name.replace(/\s+/g, '').toLowerCase() === key).slice(0, 5).map((r) => ({ id: r.id, name: r.name, status: r.status, created_by: r.recruiter }));
      return { total: m.length, matches: m };
    }
    const res = await api('candidate_dup', { token: getToken(), name });
    return res.success ? { total: res.total || (res.matches || []).length, matches: res.matches || [] } : { total: 0, matches: [] };
  };
  const [extraAsk, setExtraAsk] = useState(null); // { ids, status }
  const pickStatus = (ids, status) => { if (EXTRA_KIND[status]) setExtraAsk({ ids, status }); else changeStatus(ids, status); };
  const extraInitial = () => {
    if (!extraAsk) return '';
    const r = rows.find((x) => x.id === extraAsk.ids[0]); const k = EXTRA_KIND[extraAsk.status];
    if (!r) return '';
    if (k === 'dt') return r.apptRaw ? r.apptRaw.slice(0, 16) : '';
    if (k === 'ob') return r.ob ? isoDate(r.ob) : '';
    if (k === 'salary') return r.salary || '';
    return '';
  };
  const nextFor = (ids) => { const s = new Set(ids); return allowedNext(rows.filter((r) => s.has(r.id)).map((r) => r.status)); };
  const openStatusMenu = (anchor, ids, current) => {
    // ยังมีรายการที่กำลังบันทึกอยู่ → ไม่เปิดเมนู กันกดเปลี่ยนซ้ำ
    const s = new Set(ids);
    if (rows.some((r) => s.has(r.id) && r.pending)) { showToast('กำลังบันทึกอยู่ รอสักครู่ก่อนเปลี่ยนสถานะอีกครั้ง'); return; }
    setPop({ anchor, kind: 'status', ids, current, options: nextFor(ids) });
  };

  // มาจากกระดิ่ง: รอข้อมูลโหลดเสร็จ + drawer เลื่อนเข้า แล้วเปิดเมนูเปลี่ยนสถานะที่ปุ่มใน drawer
  useEffect(() => {
    if (!pendingOpen || loading) return undefined;
    const r = rows.find((x) => x.id === pendingOpen);
    if (!r) {
      // แคชอาจยังเก่า (ผู้สมัครเพิ่งถูกเพิ่ม) → โหลดสดหนึ่งครั้งก่อนสรุปว่าไม่พบ
      if (!deepRetried.current) { deepRetried.current = true; reload({ silent: true }); return undefined; }
      deepRetried.current = false;
      setPendingOpen(null); setDrawerId(null);
      showToast('ไม่พบผู้สมัครรายนี้ในรายการของคุณ');
      return undefined;
    }
    deepRetried.current = false;
    const t = setTimeout(() => {
      const btn = document.querySelector('.cd-dr-foot .cd-cta');
      if (btn) openStatusMenu(btn, [r.id], r.status);
      setPendingOpen(null);
    }, 350);
    return () => clearTimeout(t);
  }, [pendingOpen, loading, rows]); // eslint-disable-line react-hooks/exhaustive-deps

  // บันทึกแบบ optimistic: ปิดฟอร์ม + แสดงแถวใหม่ทันที แล้วส่งไป Apps Script เบื้องหลัง
  // (สำเร็จ → แทนที่ด้วยข้อมูลจริง / ล้มเหลว → เอาแถวออกและแจ้งเหตุผล)
  const submitNew = async (form) => {
    const tmpId = 'TMP' + Date.now();
    const temp = { ...normalizeCandidate({
      id: tmpId, full_name: form.name, phone: form.phone, position: form.position, job_group: form.jobGroup,
      status: 'Prescreen', recruiter: user?.display_name || user?.username || '', channel: form.channel,
      applied_date: new Date(), status_date: new Date(), education: form.education, area: form.area, branch: form.branch,
      employment_type: form.employmentType, hr_note: form.note,
    }), pending: true };
    setRows((rs) => [temp, ...rs]);
    setOptions((o) => {
      const g = { ...o.groups }; (g[form.jobGroup] ||= []);
      if (!g[form.jobGroup].includes(form.position)) g[form.jobGroup] = [...g[form.jobGroup], form.position];
      return { ...o, groups: g };
    });
    setAdding(false);
    patch({ sort: 'applied-desc' });
    showToast('เพิ่ม Candidate สำเร็จแล้ว');
    createCandidate(form, user)
      .then((created) => setRows((rs) => rs.map((r) => (r.id === tmpId ? created : r))))
      .catch((e) => {
        setRows((rs) => rs.filter((r) => r.id !== tmpId));
        showToast(`บันทึกผู้สมัครไม่สำเร็จ: ${e.message || 'กรุณาลองใหม่'}`);
      });
  };

  const clearAll = () => { setF((s) => ({ ...s, q: '', from: '', to: '', status: '', group: '', rc: '', view: 'all', page: 1 })); };
  const drawerRow = drawerId ? rows.find((r) => r.id === drawerId) : null;
  const dateLabel = f.from || f.to ? `${f.from ? fmtDate(parseDate(f.from)) : '…'} – ${f.to ? fmtDate(parseDate(f.to)) : '…'}` : 'เลือกช่วงวันที่';

  /* ---------- render ---------- */
  const pageButtons = [];
  { const win = [...new Set([1, 2, 3, pages, page - 1, page, page + 1].filter((x) => x >= 1 && x <= pages))].sort((a, b) => a - b);
    let last = 0; win.forEach((p) => { if (p - last > 1) pageButtons.push('…' + p); pageButtons.push(p); last = p; }); }

  return (
    <>
      <WorkspaceNav />
      <div className="cd">
        <main className="cd-page">
          {/* ---- Tracking summary ---- */}
          <LoadingBanner show={loading} />
          <section className="cd-card cd-track" aria-labelledby="cd-title">
            <div className="cd-track-head">
              <div>
                <h1 id="cd-title">Candidate Tracking</h1>
                <p>อัปเดตล่าสุดวันนี้ · แสดงสัดส่วนตามตัวกรองที่เลือก</p>
              </div>
              <div className="cd-head-actions">
                <button type="button" className="cd-btn cd-primary" onClick={() => setAdding(true)}><Icon name="plus" size={15} />Add candidate</button>
              </div>
            </div>

            <div className="cd-kpis">
              <div className="cd-kpi cd-total">
                <div className="cd-kpi-top"><span className="cd-kpi-label">Total Candidates</span></div>
                <div className="cd-kpi-num cd-tnum"><strong>{fmt(scoped.length)}</strong></div>
                {growth !== null && <span className="cd-delta" style={growth < 0 ? { background: '#fff0f2', color: '#e23f5d' } : null}><Icon name="trend" size={12} />{growth >= 0 ? '+' : ''}{growth}% จากเดือนก่อน</span>}
              </div>
              {CARDS.map((c, i) => {
                const pct = scoped.length ? (cardCounts[i] / scoped.length) * 100 : 0, on = f.status === c.filter;
                return (
                  <button key={c.key} type="button" aria-pressed={on} title={`${c.statuses.join(', ')} · ${pct.toFixed(1)}% ของผู้สมัครทั้งหมด · คลิกเพื่อกรอง`}
                    className={`cd-kpi ${c.key === 'rejected' ? 'cd-reject' : ''} ${on ? 'cd-on' : ''}`} style={{ '--sc': c.c, '--sb': c.b }}
                    onClick={() => patch({ status: on ? '' : c.filter })}>
                    <div className="cd-kpi-top"><span className="cd-kpi-ico"><Icon name={c.icon} size={15} /></span><span className="cd-kpi-label">{c.label}</span></div>
                    <div className="cd-kpi-num cd-tnum"><strong>{fmt(cardCounts[i])}</strong><small>{pct.toFixed(1)}%</small></div>
                    <div className="cd-bar"><i style={{ width: `${Math.max(pct, 2.5)}%` }} /></div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* ---- Filters ---- */}
          <section className={`cd-card cd-filters ${isAdmin ? '' : 'cd-no-rc'}`} aria-label="ตัวกรอง">
            <div className="cd-field cd-q">
              <span className="cd-lead"><Icon name="search" /></span>
              <input className="cd-input cd-s" type="search" placeholder="ค้นหาชื่อ, เบอร์โทร, ตำแหน่ง, สาขา" value={f.q} onChange={(e) => patch({ q: e.target.value })} autoComplete="off" />
            </div>
            <div className="cd-field">
              <button type="button" className={`cd-datebtn ${f.from || f.to ? 'cd-set' : ''}`} onClick={(e) => setPop({ anchor: e.currentTarget, kind: 'date' })}>
                <span>{dateLabel}</span><Icon name="calendar" />
              </button>
            </div>
            <div className="cd-field">
              <select className={`cd-select ${f.status ? 'cd-set' : ''}`} aria-label="สถานะ" value={f.status} onChange={(e) => patch({ status: e.target.value })}>
                <option value="">ทุกสถานะ</option>
                {STATUSES.map((s) => <option key={s.k} value={`s:${s.k}`}>{s.k}</option>)}
                {/* กรองด้วยการ์ด Rejected / No-Show (ทั้งกลุ่ม) → แสดงเป็นค่าปัจจุบันเท่านั้น ไม่ขึ้นในรายการตัวเลือก */}
                {f.status === 'c:rejected' && <option value="c:rejected" hidden>Rejected / No-Show</option>}
              </select>
            </div>
            <div className="cd-field">
              <select className={`cd-select ${f.group ? 'cd-set' : ''}`} aria-label="กลุ่มงาน" value={f.group} onChange={(e) => patch({ group: e.target.value })}>
                <option value="">ทุกกลุ่มงาน</option>
                {groupsList.map((g) => <option key={g} value={g}>{g}</option>)}
              </select>
            </div>
            {isAdmin && (
              <div className="cd-field">
                <select className={`cd-select ${f.rc ? 'cd-set' : ''}`} aria-label="RC" value={f.rc} onChange={(e) => patch({ rc: e.target.value })}>
                  <option value="">ทุก RC</option>
                  {rcList.map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
              </div>
            )}
            <button type="button" className="cd-btn cd-clear" onClick={clearAll}>Clear</button>
          </section>

          {/* ---- Quick views ---- */}
          <section className="cd-card cd-views" aria-label="มุมมองด่วน">
            <span className="cd-views-label">มุมมองด่วน:</span>
            {views.map((v) => (
              <button key={v.key} type="button" aria-pressed={activeView.key === v.key} className={`cd-chip ${activeView.key === v.key ? 'cd-on' : ''}`} onClick={() => patch({ view: v.key })}>
                {v.label}<span className="cd-n">{fmt(viewCounts[v.key] || 0)}</span>
              </button>
            ))}
          </section>

          {/* ---- Bulk bar ---- */}
          {selected.size > 0 && (
            <div className="cd-bulk">
              <div className="cd-bulk-info">
                เลือกแล้ว <span className="cd-pill cd-tnum">{fmt(selected.size)} รายการ</span>
                {allPageSelected && selected.size < viewRows.length && (
                  <button type="button" className="cd-linkbtn" onClick={selectAllFiltered}>เลือกทั้งหมด {fmt(viewRows.length)} รายการที่กรองอยู่</button>
                )}
                <button type="button" className="cd-linkbtn" onClick={() => setSelected(new Set())}>ล้างการเลือก</button>
              </div>
              <div className="cd-bulk-actions">
                <button type="button" className="cd-bbtn cd-main" onClick={(e) => openStatusMenu(e.currentTarget, [...selected], null)}><Icon name="swap" size={15} />เปลี่ยนสถานะ</button>
              </div>
            </div>
          )}

          {/* ---- Table ---- */}
          <section className="cd-card cd-list">
            <div className="cd-list-head">
              <h2>รายการผู้สมัคร</h2><span className="cd-count-chip cd-tnum">{fmt(viewRows.length)} รายการ</span>
              <div className="cd-sort"><label htmlFor="cd-sort">เรียงตาม:</label>
                <select id="cd-sort" className="cd-select" value={f.sort} onChange={(e) => patch({ sort: e.target.value })}>
                  {Object.entries(SORTS).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}
                </select>
              </div>
            </div>
            <div className="cd-tablewrap">
              <table>
                <thead><tr>
                  <th className="cd-c"><input ref={headCheck} type="checkbox" aria-label="เลือกทั้งหน้า" checked={allPageSelected} onChange={togglePage} /></th>
                  <th>ชื่อผู้สมัคร</th><th>ตำแหน่ง / สาขา</th><th>กลุ่มงาน</th><th>สถานะ</th><th>RC / ทีม</th><th>ช่องทาง</th><th>วันที่นัด</th><th>วันที่ OB</th><th className="cd-act" />
                </tr></thead>
                <tbody>
                  {!loading && loadError && <tr><td colSpan={10}><div className="cd-empty"><b>{loadError}</b><button type="button" className="cd-btn" onClick={() => reload()}>ลองอีกครั้ง</button></div></td></tr>}
                  {!loading && !loadError && pageRows.length === 0 && (
                    <tr><td colSpan={10}><div className="cd-empty"><b>ไม่พบผู้สมัครตามเงื่อนไขนี้</b>ลองปรับคำค้นหาหรือล้างตัวกรอง<br /><button type="button" className="cd-btn" onClick={clearAll}>ล้างตัวกรองทั้งหมด</button></div></td></tr>
                  )}
                  {!loading && pageRows.map((r) => {
                    const st = STATUS_STYLE[r.status], on = selected.has(r.id);
                    return (
                      <tr key={r.id} className={`cd-row ${on ? 'cd-sel' : ''}`} onClick={() => setDrawerId(r.id)}>
                        <td className="cd-c" onClick={(e) => e.stopPropagation()}>
                          <input type="checkbox" checked={on} onChange={() => toggleRow(r.id)} aria-label={`เลือก ${r.name}`} />
                        </td>
                        <td><div className="cd-who"><span className="cd-av" style={{ background: avatarColor(r.id) }}>{initialOf(r.name)}</span><div><b>{r.name}</b><small>{r.phone}</small></div></div></td>
                        <td className="cd-pos"><b>{r.position}</b>{r.company && <small>{r.company}</small>}</td>
                        <td className="cd-grp">{r.jobGroup}</td>
                        <td><span className={`cd-status ${r.pending ? 'cd-saving' : ''}`} style={{ '--sc': st.c, '--sb': st.b }}><i />{r.status}{r.pending && <em className="cd-mini-spin" aria-label="กำลังบันทึก" />}</span><StatusMeta row={r} /></td>
                        <td className="cd-rc"><b>{r.recruiter}</b><small>{r.team}</small></td>
                        <td>{r.channel && <span className="cd-tag">{r.channel}</span>}</td>
                        <td><DateTimeCell raw={r.apptRaw} d={r.appt} /></td>
                        <td><DateTimeCell raw={r.obRaw} d={r.ob} /></td>
                        <td className="cd-act"><button type="button" className="cd-eye" aria-label={`ดูรายละเอียด ${r.name}`} onClick={(e) => { e.stopPropagation(); setDrawerId(r.id); }}><Icon name="eye" /></button></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="cd-list-foot">
              <span className="cd-info cd-tnum">แสดง {fmt(viewRows.length ? (page - 1) * f.per + 1 : 0)}–{fmt(Math.min(viewRows.length, page * f.per))} จาก {fmt(viewRows.length)} รายการ</span>
              <label className="cd-per">แถวต่อหน้า
                <select className="cd-select" value={f.per} onChange={(e) => patch({ per: +e.target.value })}>{PER_PAGE.map((n) => <option key={n}>{n}</option>)}</select>
              </label>
              <div className="cd-pager">
                <button type="button" className="cd-pg" disabled={page <= 1} onClick={() => setF((s) => ({ ...s, page: page - 1 }))} aria-label="ก่อนหน้า"><Icon name="left" size={14} /></button>
                {pageButtons.map((p) => (typeof p === 'string'
                  ? <span key={p} className="cd-pg cd-gap">…</span>
                  : <button key={p} type="button" className={`cd-pg ${p === page ? 'cd-on' : ''}`} aria-current={p === page ? 'page' : undefined} onClick={() => setF((s) => ({ ...s, page: p }))}>{p}</button>))}
                <button type="button" className="cd-pg" disabled={page >= pages} onClick={() => setF((s) => ({ ...s, page: page + 1 }))} aria-label="ถัดไป"><Icon name="right" size={14} /></button>
              </div>
            </div>
          </section>
        </main>

        <CandidateDrawer row={drawerRow} onClose={() => setDrawerId(null)} onChangeStatus={openStatusMenu} onReschedule={(r) => setExtraAsk({ ids: [r.id], status: r.status })} onNote={(r) => setNoteAsk({ id: r.id, value: r.note || '' })} onSalary={(r) => setSalaryAsk({ id: r.id, value: r.salary || '' })} onEditPosition={(r) => setPosAsk(r)} />
        {posAsk && <EditPositionModal key={posAsk.id} row={posAsk} options={options} onClose={() => setPosAsk(null)} onSubmit={(form) => doPosition(posAsk.id, form)} />}
        {adding && <AddCandidateModal options={options} onClose={() => setAdding(false)} onSubmit={submitNew} onCheckName={checkName} />}
        {noteAsk && <StatusExtraModal key={`note-${noteAsk.id}`} status="" count={1} kindOverride="note" heading="HR Note" initial={noteAsk.value} onCancel={() => setNoteAsk(null)} onConfirm={(x) => { const a = noteAsk; setNoteAsk(null); doNote(a.id, x.hr_note); }} />}
        {salaryAsk && <StatusExtraModal key={`salary-${salaryAsk.id}`} status="" count={1} kindOverride="salary" heading="แก้ไขเงินเดือนที่เสนอ" initial={salaryAsk.value} onCancel={() => setSalaryAsk(null)} onConfirm={(x) => { const a = salaryAsk; setSalaryAsk(null); doSalary(a.id, x.propose_salary); }} />}
        {extraAsk && <StatusExtraModal key={extraAsk.status + extraAsk.ids.join()} status={extraAsk.status} count={extraAsk.ids.length} initial={extraInitial()} onCancel={() => setExtraAsk(null)} onConfirm={(x) => { const a = extraAsk; setExtraAsk(null); changeStatus(a.ids, a.status, { extra: x }); }} />}

        {pop?.kind === 'status' && (
          <Popover anchor={pop.anchor} onClose={closePop}>
            <h6>เปลี่ยนสถานะเป็น</h6>
            {pop.options.length === 0 && (
              <p className="cd-pop-empty">{pop.ids.length > 1 ? 'รายการที่เลือกมีสถานะที่เปลี่ยนต่อได้ไม่ตรงกัน ลองเลือกเฉพาะสถานะเดียวกัน' : 'สถานะนี้เปลี่ยนต่อไม่ได้'}</p>
            )}
            {pop.options.map((k) => {
              const s = STATUS_STYLE[k];
              return (
                <button key={k} type="button" onClick={() => { closePop(); pickStatus(pop.ids, k); }}>
                  <span className="cd-dot" style={{ background: k === 'Blacklist' ? '#10192b' : s.c }} />{k}
                </button>
              );
            })}
          </Popover>
        )}
        {pop?.kind === 'date' && (
          <Popover anchor={pop.anchor} onClose={closePop}>
            <div className="cd-daterange">
              <div className="cd-presets">
                {[['วันนี้', 0], ['7 วัน', 7], ['30 วัน', 30], ['90 วัน', 90]].map(([l, n]) => (
                  <button key={l} type="button" onClick={() => patch({ from: isoDate(addDays(today(), -n)), to: isoDate(today()) })}>{l}</button>
                ))}
              </div>
              <label>ตั้งแต่<input className="cd-input" type="date" value={f.from} onChange={(e) => patch({ from: e.target.value })} /></label>
              <label>ถึง<input className="cd-input" type="date" value={f.to} onChange={(e) => patch({ to: e.target.value })} /></label>
              <div className="cd-row">
                <button type="button" className="cd-btn" style={{ width: 'auto' }} onClick={() => { patch({ from: '', to: '' }); closePop(); }}>ล้าง</button>
                <button type="button" className="cd-btn cd-primary" style={{ width: 'auto' }} onClick={closePop}>ปิด</button>
              </div>
            </div>
          </Popover>
        )}

        <div className={`cd-toast ${toast ? 'cd-on' : ''}`} role="status">
          {toast && <><span>{toast.msg}</span>{toast.undo && <button type="button" onClick={toast.undo}>ย้อนกลับ</button>}</>}
        </div>
      </div>
    </>
  );
}