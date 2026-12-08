// แถบ "กำลังโหลดข้อมูล…" แบบเดียวกันทุกหน้า (สไตล์ .rh-loading อยู่ใน 17-typography-brand.css)
export default function LoadingBanner({ show, text = 'กำลังโหลดข้อมูล… กรุณารอสักครู่' }) {
  if (!show) return null;
  return <div className="rh-loading" role="status" aria-live="polite"><i className="rh-spinner" aria-hidden="true" />{text}</div>;
}