import { useNavigate } from 'react-router-dom';
import { User, UserCheck, Calendar, Users, Check, Megaphone, FileSignature, Clock3, BriefcaseBusiness, LogOut, Plus } from 'lucide-react';
import WorkspaceNav from '../components/WorkspaceNav';


const hero='https://lh3.googleusercontent.com/aida/AEtjO1UExxFQ_GbEWhyIKkYjSn8TeYPJ9Q0-0rAHARGs01xnCyvMU5j7-Z8yJt_cNv6vc8QDghe8eY0efMQ-nkDOiLNiSJzjrTj5lSGFwELDQotVLgut6Sh8MSfGU7gKqwpED8gyENg_nqehCaUofsOtt6X5tIONTdottr8KZup2zYScyBKJ4Z7pINIEMrlFsjw84zFCwdkpFiyOw2Z3sVPOo2UHvzDk-H2WOEnprOFoWB2Ti0JnQTM_syx6Gw';
const rows=[
['Source','ผู้สมัครกรอกข้อมูลเข้ามาจากช่องทางต่างๆ เช่น JobThai, Facebook, Referral',User,'เริ่มต้นกระบวนการ'],
['Prescreen','ทีมงานติดต่อกลับเพื่อคัดกรองเบื้องต้น',UserCheck,['ติดต่อไม่ได้ → Misscall','ไม่สนใจ → Rejected','สนใจสัมภาษณ์ → Booking']],
['Booking','นัดวันและเวลาสัมภาษณ์กับผู้สมัคร',Calendar,'ส่งลิงก์ห้องประชุม / แจ้งสถานที่'],
['Interview','ผู้สมัครเข้าสัมภาษณ์ตามวันที่นัดไว้',Users,['ไม่มาสัมภาษณ์ → No Show','สัมภาษณ์ไม่ผ่าน → Not Pass']],
['Pass','ผ่านการสัมภาษณ์ — พิจารณาว่าจะเสนองานทันที หรือเก็บไว้พิจารณาก่อน',Check,['เก็บไว้พิจารณา (สำรอง) → Hold','สาขาเต็ม ไม่มีตำแหน่งว่าง → Pending','ผู้สมัครปฏิเสธ → Rejected']],
['Propose & Offer','เสนอเงินเดือนและเงื่อนไขการจ้างงานให้ผู้สมัคร',Megaphone,['ผู้สมัครปฏิเสธข้อเสนอ → Rejected']],
['Sign Contract','เซ็นสัญญาและกำหนดวันเริ่มงาน',FileSignature,'เตรียมสัญญาอิเล็กทรอนิกส์, เอกสารต่างๆ'],
['Waiting Onboard','รอถึงวันเริ่มงานตามที่ตกลงกันไว้',Clock3,'ส่ง Welcome Kit ล่วงหน้า'],
['Onboarding','ถึงวันเริ่มงาน ผู้สมัครกลายเป็นพนักงานอย่างเป็นทางการ',BriefcaseBusiness,['ไม่มาเริ่มงาน → Rejected']],
['Resigned','พนักงานลาออกภายหลัง',LogOut,['ประวัติไม่ดี → Blacklist']],
];
const steps=[['01','ADD CANDIDATE','เพิ่มข้อมูลผู้สมัครใหม่จากทุกช่องทางลงในระบบ พร้อมบันทึกช่องทางที่มา (Source)'],['02','UPDATE STATUS','อัปเดตความคืบหน้าตามขั้นตอนจริง หรือเลือกเหตุผลรองรับกรณีปฏิเสธ/สำรอง'],['03','TRACK CANDIDATES','ติดตามสถานะและวิเคราะห์อัตราผ่านของแต่ละแผนกได้แบบเรียลไทม์ผ่านแดชบอร์ด']];

// keyword → tone class, used to colour individual segments inside a branch chip
const TONE = {
  Rejected: 'tone-rose',
  'No Show': 'tone-amber',
  'Not Pass': 'tone-amber',
  Misscall: 'tone-amber',
  Hold: 'tone-amber',
  Pending: 'tone-amber',
  Booking: 'tone-emerald',
};

// splits "ไม่สนใจ → Rejected" (or longer chains) into plain text + coloured
// keyword segments, and renders "Blacklist" as a small solid badge instead
// of a coloured word, matching the reference design.
function renderChip(text) {
  const parts = text.split('→').map((s) => s.trim());
  return parts.map((part, i) => (
    <span key={i}>
      {i > 0 && <span className="chip-arrow">➔</span>}
      {part === 'Blacklist' ? (
        <b className="chip-badge">{part}</b>
      ) : TONE[part] ? (
        <b className={`chip-kw ${TONE[part]}`}>{part}</b>
      ) : (
        <span className="chip-plain">{part}</span>
      )}
    </span>
  ));
}

export default function About(){
 const navigate=useNavigate();
 return <div className="about-page"><WorkspaceNav/><main className="about-main">
  <section className="about-card about-hero"><div className="about-hero-grid"><div><div className="about-badge ">● HOW IT WORKS</div><h1>From Candidate<br/>to <em>Onboarding.</em></h1><p>ระบบบริหารการสรรหาบุคลากร ติดตามทุกขั้นตอนตั้งแต่ผู้สมัครยื่นใบสมัครคัดกรอง สัมภาษณ์ เสนอจ้างงาน จนถึงวันเริ่มงานอย่างเป็นทางการ เพื่อความราบรื่นและแม่นยำของทีม HR</p></div><div className="about-image-wrap"><div className="about-image"><img src="/About.jpg" alt="Onboarding Welcome Portal Illustration"/></div></div></div></section>
  <section className="about-card workflow"><div className="about-heading centered"><span></span><h2>สถานะทั้งหมดใน <b>Recruitment Workflow.</b></h2><p>ผู้สมัครแต่ละคนจะเดินทางผ่านสถานะต่างๆ ตามลำดับจากบนลงล่าง เส้นทางหลัก (จุดสีส้ม) คือขั้นตอนปกติที่เดินหน้าไปเรื่อยๆ ส่วน chip เส้นประด้านข้างคือทางเลือกที่อาจเกิดขึ้นในแต่ละขั้น</p></div><div className="timeline">{rows.map(([title,desc,Icon,right])=><div className="timeline-row" key={title}><div className="desc">{desc}</div><div className="stage"><Icon size={15}/>{title}</div><div className="branches">{Array.isArray(right)?right.map(x=><span className="chip" key={x}>{renderChip(x)}</span>):<i>{right}</i>}</div></div>)}</div></section>
  <section className="how"><div className="about-heading centered"><span></span><h3>HOW TO USE RECRUITHUB</h3></div><div className="steps">{steps.map(([n,t,d])=><article key={n}><strong>{n}</strong><h4>{t}</h4><p>{d}</p></article>)}</div></section>
  <section className="about-card update"><p>อัปเดตสถานะผู้สมัครให้เป็นปัจจุบันอยู่เสมอ เพื่อให้ข้อมูลใน Dashboard และ Report ถูกต้อง ช่วยให้ทีม HR มองเห็นภาพรวมและวางแผนการสรรหาได้ดียิ่งขึ้น</p><button onClick={()=>navigate('/candidates?add=1')}><Plus size={15}/> Add Candidate</button></section>
 </main>
 </div>;
}