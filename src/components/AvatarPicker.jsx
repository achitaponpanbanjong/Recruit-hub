import { useEffect, useState } from 'react';

// รูปตัวอย่างชั่วคราว (ข้อความแทนรูป) — เมื่อมีรูปจริงให้เปลี่ยน emoji/label เป็น URL รูป แล้วแก้ที่ <span> ด้านล่าง
// emoji = ข้อความสั้นที่แสดงในไอคอนเล็กบน header, label = ข้อความที่แสดงในหน้า Profile
export const AVATARS = [
  { id: '1',  label: '',  src: '/avatars/black.png' },
  { id: '2',  label: '',  src: '/avatars/cow.png' },
  { id: '3', label: '',  src: '/avatars/dracula.png' },
  { id: '4',  label: '',  src: '/avatars/dragon.png' },
  { id: '5',  label: '',  src: '/avatars/gingerbread.png' },
  { id: '6', label: '',  src: '/avatars/leonardo.png' },
  { id: '7',  label: '',  src: '/avatars/rabbit.png' },
  { id: '8',  label: '',  src: '/avatars/Sheep.png' },
  { id: '9', label: '',  src: '/avatars/square.png' },
  { id: '10',  label: '',  src: '/avatars/Star.png' },
  { id: '11',  label: '',  src: '/avatars/unicorn.png' },
  { id: '12', label: '',  src: '/avatars/zombie.png' },
];

const DEFAULT_AVATAR = AVATARS[0];

export function getAvatar(username) {
  if (!username) return DEFAULT_AVATAR;
  try {
    const id = localStorage.getItem(`recruithub_avatar_${username}`);
    return AVATARS.find((avatar) => avatar.id === id) || DEFAULT_AVATAR;
  } catch (_) {
    return DEFAULT_AVATAR;
  }
}

export function saveAvatar(username, avatarId) {
  if (!username) return;
  try { localStorage.setItem(`recruithub_avatar_${username}`, avatarId); } catch (_) {}
}

export default function AvatarPicker({ username, value, onChange }) {
  const [selected, setSelected] = useState(value?.id || getAvatar(username).id);

  useEffect(() => {
    setSelected(value?.id || getAvatar(username).id);
  }, [username, value?.id]);

  const choose = (avatar) => {
    setSelected(avatar.id);
    saveAvatar(username, avatar.id);
    onChange?.(avatar);
  };

  return (
    <div className="pf-avatar-grid" role="radiogroup" aria-label="เลือกรูปโปรไฟล์">
      {AVATARS.map((avatar) => (
        <button
          key={avatar.id}
          type="button"
          role="radio"
          aria-checked={selected === avatar.id}
          className={`pf-avatar-opt ${selected === avatar.id ? 'pf-on' : ''}`}
          onClick={() => choose(avatar)}
        >
          <img src={avatar.src} alt={avatar.label} />
        </button>
      ))}
    </div>
  );
}
