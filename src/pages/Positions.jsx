import { useCallback, useEffect, useState } from 'react';
import { Building2, Users, MapPin, Briefcase, Banknote, Target, Pencil, Lock, Unlock, Plus, ChevronDown } from 'lucide-react';
import WorkspacePage from '../components/WorkspacePage';
import { api } from '../services/api';
import { cacheFresh, cacheGet, cacheSet } from '../services/dataCache';
import LoadingBanner from '../components/LoadingBanner';

const POS_KEY = 'positions';

const token = () => localStorage.getItem('recruithub_token');
const fmt = n => Number(n).toLocaleString('en-US');
const salaryText = ({ salary_min: a, salary_max: b }) =>
  a && b ? `${fmt(a)} – ${fmt(b)} THB` : a || b ? `${fmt(a || b)} THB` : '—';
const EMPTY = { position: '', company: '', department: '', location: '', employment_type: '', salary_min: '', salary_max: '', summary: '', responsibilities: '', qualifications: '', skills: '', benefits: '', interview_questions: '' };

const List = ({ title, items, intro }) => (
  <div className="pos-block">
    {title && <h3>{title}</h3>}
    {intro && <p>{intro}</p>}
    {items.length ? <ul>{items.map(i => <li key={i}>{i}</li>)}</ul> : <p className="pos-empty">ยังไม่มีข้อมูล</p>}
  </div>
);

function PositionForm({ initial, isNew, saving, onSave, onCancel }) {
  const [f, setF] = useState(initial);
  const set = k => e => setF({ ...f, [k]: e.target.value });
  const field = (k, label, props = {}) => (
    <label className={props.wide ? 'wide' : ''}>{label}
      {props.area ? <textarea rows={props.rows || 3} value={f[k]} onChange={set(k)} /> : <input {...props} value={f[k]} onChange={set(k)} />}
    </label>
  );
  return (
    <div className="pos-modal" onClick={onCancel}>
      <form className="pos-form" onClick={e => e.stopPropagation()} onSubmit={e => { e.preventDefault(); onSave(f); }}>
        <h2>{isNew ? 'เพิ่มตำแหน่งงาน' : 'Edit Position'}</h2>
        <div className="pos-form-grid">
          {field('position', 'Position', { required: true, disabled: !isNew, wide: true })}
          {field('company', 'Company')}{field('department', 'Department')}
          {field('location', 'Location')}{field('employment_type', 'Employment Type')}
          {field('salary_min', 'Salary min (THB)', { type: 'number', min: 0 })}{field('salary_max', 'Salary max (THB)', { type: 'number', min: 0 })}
          {field('summary', 'Summary', { area: true, rows: 2, wide: true })}
          {field('responsibilities', 'รายละเอียดงาน / JD (หนึ่งข้อต่อบรรทัด)', { area: true, wide: true, rows: 4 })}
          {field('qualifications', 'คุณสมบัติ (หนึ่งข้อต่อบรรทัด)', { area: true, wide: true, rows: 4 })}
          {field('benefits', 'สวัสดิการ (หนึ่งข้อต่อบรรทัด)', { area: true, wide: true, rows: 4 })}
          {field('interview_questions', 'แนวคำถามสัมภาษณ์ (หนึ่งข้อต่อบรรทัด)', { area: true, wide: true, rows: 4 })}
        </div>
        <div className="pos-actions">
          <button type="button" className="pos-btn" onClick={onCancel}>Cancel</button>
          <button type="submit" className="pos-btn dark" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
        </div>
      </form>
    </div>
  );
}

export default function Positions() {
  const hit = cacheGet(POS_KEY);
  const [list, setList] = useState(() => hit?.data.positions || []);
  const [canEdit, setCanEdit] = useState(() => !!hit?.data.can_edit);
  const [name, setName] = useState(() => hit?.data.positions?.[0]?.position || '');
  const [state, setState] = useState({ loading: !hit, error: '' });
  const [form, setForm] = useState(null); // { isNew, data }
  const [saving, setSaving] = useState(false);

  const load = useCallback(async (keep, silent) => {
    try {
      const res = await api('getPositions', { token: token() });
      if (!res.success) throw new Error(res.message || 'โหลดข้อมูลไม่สำเร็จ');
      cacheSet(POS_KEY, { positions: res.positions, can_edit: !!res.can_edit });
      setList(res.positions); setCanEdit(!!res.can_edit);
      setName(n => (res.positions.some(p => p.position === (keep || n)) ? (keep || n) : res.positions[0]?.position || ''));
      setState({ loading: false, error: '' });
    } catch (e) { if (!silent) setState({ loading: false, error: e.message }); }
  }, []);
  // มีแคช: ยังสดอยู่ → ไม่โหลด / เก่าแล้ว → โหลดใหม่เงียบๆ ; ไม่มีแคช → โหลดปกติ
  useEffect(() => {
    if (hit) { if (!cacheFresh(hit)) load(undefined, true); return; }
    load();
  }, [load]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async payload => {
    setSaving(true);
    try {
      const res = await api('savePosition', { token: token(), ...payload });
      if (!res.success) throw new Error(res.message || 'บันทึกไม่สำเร็จ');
      setForm(null); await load(payload.position);
    } catch (e) { alert(e.message); } finally { setSaving(false); }
  };

  const p = list.find(x => x.position === name);
  const open = p?.status === 'OPEN';
  const openForm = (isNew) => setForm({
    isNew,
    data: isNew ? EMPTY : { ...EMPTY, ...p, salary_min: p.salary_min ?? '', salary_max: p.salary_max ?? '',
      responsibilities: p.responsibilities.join('\n'), qualifications: p.qualifications.join('\n'), skills: p.skills.join(', '),
      benefits: (p.benefits || []).join('\n'), interview_questions: (p.interview_questions || []).join('\n') },
  });
  const toggleStatus = () => confirm(open ? `Close "${p.position}"?` : `Reopen "${p.position}"?`) &&
    save({ position: p.position, status: open ? 'CLOSED' : 'OPEN' });

  const overview = p && [
    [Building2, 'Company', p.company || '—'], [Users, 'Department', p.department || '—'], [MapPin, 'Location', p.location || '—'],
    [Briefcase, 'Employment Type', p.employment_type || '—'], [Banknote, 'Salary', salaryText(p)],
    [Target, 'Onboarding', fmt(p.onboarded || 0)],
  ];

  return (
    <WorkspacePage className="pos-page">
      <div className="pos-main">
        <LoadingBanner show={state.loading} />
        {state.error && <p className="pos-msg err">{state.error}</p>}
        {p && <>
          <section className="pos-card pos-hero">
            <div className="pos-pick">
              <label>
                <span>ตำแหน่งที่กำลังดู:</span>
                <select value={name} onChange={e => setName(e.target.value)} aria-label="Select position">
                  {list.map(x => <option key={x.position}>{x.position}</option>)}
                </select>
                <ChevronDown size={14} />
              </label>
              {canEdit && <button type="button" className="pos-btn dark" onClick={() => openForm(true)}><Plus size={14} /> เพิ่มตำแหน่งงาน</button>}
            </div>
            <div className="pos-title">
              <h1>{p.position}</h1>
              <span className={`pos-tag ${open ? 'open' : ''}`}><i />{open ? 'Open' : 'Closed'}</span>
            </div>
            <p className="pos-sub">{p.department || '—'} <b>•</b> {p.location || '—'}</p>
          </section>

          <section className="pos-card">
            <h2 className="pos-kicker">Job Overview</h2>
            <div className="pos-grid">
              {overview.map(([Icon, label, value]) => (
                <div className="pos-stat" key={label}>
                  <span className="pos-ico"><Icon size={20} /></span>
                  <div><small>{label}</small><strong>{value}</strong></div>
                </div>
              ))}
            </div>
            <div className="pos-status"><small>Hiring Status</small><strong><i className={open ? 'open' : ''} />{open ? 'Open' : 'Closed'}</strong></div>

            <h2 className="pos-kicker pos-sep">รายละเอียดงาน / JD</h2>
            <div className="pos-block">
              {p.summary && <p>{p.summary}</p>}
              {p.responsibilities.length ? <ul>{p.responsibilities.map(i => <li key={i}>{i}</li>)}</ul> : !p.summary && <p className="pos-empty">ยังไม่มีข้อมูล</p>}
            </div>

            <h2 className="pos-kicker pos-sep">คุณสมบัติ</h2>
            <List title="" items={p.qualifications} />

            <h2 className="pos-kicker pos-sep">สวัสดิการ</h2>
            <List title="" items={p.benefits || []} />

            <h2 className="pos-kicker pos-sep">แนวคำถามสัมภาษณ์</h2>
            <List title="" items={p.interview_questions || []} />

            {canEdit && (
              <div className="pos-actions">
                <button type="button" className="pos-btn dark" onClick={() => openForm(false)}><Pencil size={14} /> Edit Position</button>
                <button type="button" className="pos-btn danger" onClick={toggleStatus}>
                  {open ? <><Lock size={14} /> Close Position</> : <><Unlock size={14} /> Reopen Position</>}
                </button>
              </div>
            )}
          </section>
        </>}
      </div>
      {form && <PositionForm initial={form.data} isNew={form.isNew} saving={saving} onSave={save} onCancel={() => setForm(null)} />}
    </WorkspacePage>
  );
}