const API_URL = import.meta.env.VITE_APPS_SCRIPT_URL || '';

export async function api(action, payload = {}) {
  if (!API_URL) throw new Error('ยังไม่ได้ตั้งค่า VITE_APPS_SCRIPT_URL');
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action, ...payload }),
  });
  if (!res.ok) throw new Error(`API ${res.status}`);
  const data = await res.json();
  console.log(`[API:${action}]`, data);
  return data;
}
