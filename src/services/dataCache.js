// แคชข้อมูลกลางของทั้งเว็บ (อยู่ในหน่วยความจำของแท็บ — หายเมื่อรีเฟรชหน้า / ออกจากระบบ)
// ใช้ร่วมกันทุกหน้า: สลับหน้าแล้วกลับมาแสดงข้อมูลเดิมทันที ถ้าเก่าเกิน FRESH_MS ค่อยโหลดใหม่เงียบๆ เบื้องหลัง
const store = new Map();

export const FRESH_MS = 60 * 1000; // ข้อมูลอายุไม่เกินนี้ = ไม่ยิงโหลดซ้ำ

export const cacheGet = (key) => store.get(key) || null;                          // { data, at } | null
export const cacheSet = (key, data) => { store.set(key, { data, at: Date.now() }); };
// อัปเดตข้อมูลโดยไม่ต่ออายุ (ใช้ตอนแก้ข้อมูลในหน้า เช่น เปลี่ยนสถานะ)
export const cacheUpdate = (key, data) => { const e = store.get(key); store.set(key, { data, at: e ? e.at : Date.now() }); };
export const cacheFresh = (entry, ms = FRESH_MS) => !!entry && Date.now() - entry.at < ms;
export const cacheClear = (prefix = '') => { [...store.keys()].forEach((k) => { if (!prefix || k.startsWith(prefix)) store.delete(k); }); };