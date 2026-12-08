import { useState } from 'react';
import WorkspaceNav from '../components/WorkspaceNav';
import AvatarPicker, { getAvatar } from '../components/AvatarPicker';
import { useAuth } from '../context/AuthContext';

export default function Profile() {
  const { user } = useAuth();
  const username = user?.username || 'user';
  const [avatar, setAvatar] = useState(() => getAvatar(username));
  const info = [
    ['Username', user?.username],
    ['Display name', user?.display_name],
    ['Role', user?.role],
    ['Team', user?.team_name],
  ];

  return (
    <>
      <WorkspaceNav />
      <div className="pf">
        <main className="pf-main">
          <div className="pf-head">
            <h1>My Profile</h1>
            <p>จัดการรูปโปรไฟล์และดูข้อมูลบัญชีของคุณใน RecruitHUB</p>
          </div>

          <section className="pf-card pf-hero">
            <div className="pf-avatar-large"><img src={avatar.src} alt="" /></div>
            <h2>{user?.display_name || username}</h2>
            <span className="pf-role">{user?.role || 'Recruiter'}{user?.team_name ? ` · ${user.team_name}` : ''}</span>
          </section>

          <section className="pf-card">
            <h3 className="pf-title">Account</h3>
            <dl className="pf-info">
              {info.map(([k, v]) => (
                <div key={k}><dt>{k}</dt><dd>{v || '-'}</dd></div>
              ))}
            </dl>
          </section>

          <section className="pf-card">
            <div className="pf-title-row">
              <div>
                <h3 className="pf-title">เลือกรูปโปรไฟล์</h3>
                <p className="pf-note">เลือกรูปที่ต้องการใช้เป็นโปรไฟล์ของคุณ</p>
              </div>
              <span className="pf-saved">บันทึกอัตโนมัติ</span>
            </div>
            <AvatarPicker username={username} value={avatar} onChange={setAvatar} />
          </section>
        </main>
      </div>
    </>
  );
}