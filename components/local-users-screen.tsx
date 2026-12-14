"use client";

import { useEffect, useState } from "react";
import { localDb, type LocalUserRecord } from "@/lib/local-db";
import { getUserFacingError } from "@/lib/user-facing-error";

async function digest(password: string, salt: string) {
  const key = await window.crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await window.crypto.subtle.deriveBits({ name: "PBKDF2", salt: new TextEncoder().encode(salt), iterations: 310000, hash: "SHA-256" }, key, 256);
  return Array.from(new Uint8Array(bits)).map(value => value.toString(16).padStart(2, "0")).join("");
}
const makeId = () => crypto.randomUUID();
const makeSalt = () => Array.from(crypto.getRandomValues(new Uint8Array(24))).map(value => value.toString(16).padStart(2, "0")).join("");

export default function LocalUsersScreen({ currentRole, currentUserId, availableRoles = [], availableBranches = [] }: { currentRole: string; currentUserId?: string; availableRoles?: string[]; availableBranches?: Array<{id:string;name:string}> }) {
  const [users, setUsers] = useState<LocalUserRecord[]>([]);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("user");
  const [branchId, setBranchId] = useState(availableBranches[0]?.id || "");
  const [resetTarget, setResetTarget] = useState<LocalUserRecord | null>(null);
  const [resetPasswordValue, setResetPassword] = useState("");
  const [resetConfirm, setResetConfirm] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = async () => setUsers(await localDb().localUsers.orderBy("username").toArray());
  useEffect(() => { void load(); }, []);

  async function add(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setMessage(""); setError("");
    if (currentRole !== "admin") { setError("هذه الشاشة متاحة للمدير المحلي فقط."); return; }
    if (username.trim().length < 2 || password.length < 8 || password.length > 256) {
      setError("اكتب اسم مستخدم وكلمة مرور من 8 أحرف على الأقل.");
      return;
    }
    setBusy(true);
    try {
      if (await localDb().localUsers.where("username").equals(username.trim()).first()) throw new Error("اسم المستخدم موجود بالفعل.");
      const salt = makeSalt(), now = new Date().toISOString();
      await localDb().localUsers.add({
        id: makeId(), username: username.trim(), role, branchId: branchId || undefined, salt,
        passwordHash: await digest(password, salt), active: true, mustChangePassword: false,
        createdAt: now, updatedAt: now
      });
      setUsername(""); setPassword(""); setRole("user"); setBranchId(availableBranches[0]?.id || "");
      setMessage("تم إنشاء المستخدم محليًا على هذا الكمبيوتر فقط.");
      await load();
    } catch (cause) { setError(getUserFacingError(cause, "تعذر إنشاء المستخدم.")); }
    finally { setBusy(false); }
  }

  async function submitResetPassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setMessage(""); setError("");
    if (currentRole !== "admin" || !resetTarget) return;
    if (resetPasswordValueError()) return;
    setBusy(true);
    try {
      const salt = makeSalt();
      const passwordHash = await digest(resetPasswordValue, salt);
      await localDb().localUsers.update(resetTarget.id, {
        salt, passwordHash,
        mustChangePassword: resetTarget.id !== currentUserId,
        updatedAt: new Date().toISOString()
      });
      setMessage(resetTarget.id === currentUserId
        ? "تم تغيير كلمة مرور حسابك المحلي."
        : "تم تعيين كلمة مرور جديدة. سيُطلب من المستخدم تغييرها عند تسجيل الدخول القادم.");
      setResetTarget(null); setResetPassword(""); setResetConfirm("");
      await load();
    } catch (cause) { setError(getUserFacingError(cause, "تعذر إعادة تعيين كلمة المرور.")); }
    finally { setBusy(false); }
  }

  function resetPasswordValueError() {
    if (resetPasswordValue.length < 8 || resetPasswordValue.length > 256) { setError("كلمة المرور يجب أن تكون بين 8 و256 حرفًا."); return true; }
    if (resetPasswordValue !== resetConfirm) { setError("تأكيد كلمة المرور غير مطابق."); return true; }
    return false;
  }

  async function toggle(user: LocalUserRecord) {
    if (currentRole !== "admin" || user.username === "admin" || user.id === currentUserId) return;
    setBusy(true); setError(""); setMessage("");
    try {
      await localDb().localUsers.update(user.id, { active: !user.active, updatedAt: new Date().toISOString() });
      await load();
      setMessage(user.active ? "تم إيقاف المستخدم المحلي." : "تم تفعيل المستخدم المحلي.");
    } catch (cause) { setError(getUserFacingError(cause, "تعذر تحديث حالة المستخدم.")); }
    finally { setBusy(false); }
  }

  return <section className="erp-panel" dir="rtl">
    <div className="erp-page-title"><div><span>WINDOWS · LOCAL ACCESS</span><h2>المستخدمون المحليون</h2></div><b>{users.length} حسابات</b></div>
    <p className="erp-muted">هذه الحسابات تعمل على هذا الكمبيوتر فقط، ولا تُرسل كلمات المرور إلى الموقع أو MongoDB. لإعادة تعيين كلمة مرور مستخدم، اختر «إعادة تعيين» وسيُطلب منه تغييرها عند دخوله التالي.</p>
    {currentRole === "admin" && <form onSubmit={add} className="erp-form-grid">
      <label className="erp-field"><span>اسم المستخدم</span><input value={username} onChange={event => setUsername(event.target.value)} minLength={2} maxLength={40} required /></label>
      <label className="erp-field"><span>كلمة المرور الأولية</span><input type="password" value={password} onChange={event => setPassword(event.target.value)} minLength={8} maxLength={256} autoComplete="new-password" required /></label>
      <label className="erp-field"><span>الدور والصلاحيات</span><select value={role} onChange={event => setRole(event.target.value)}><option value="user">مستخدم للقراءة فقط</option><option value="admin">مدير محلي - كل الصلاحيات</option>{[...new Set(availableRoles)].filter(name => name && name !== "admin" && name !== "user").map(name => <option key={name} value={name}>{name}</option>)}</select></label>
      <label className="erp-field"><span>الفرع</span><select value={branchId} onChange={event => setBranchId(event.target.value)} required><option value="">اختر الفرع</option>{availableBranches.map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></label>
      <div className="erp-form-actions"><button className="erp-action primary" disabled={busy}>{busy ? "جارٍ الحفظ..." : "إنشاء مستخدم"}</button></div>
    </form>}
    {error && <p className="login-error" role="alert">{error}</p>}
    {message && <p className="login-success" role="status">{message}</p>}
    {resetTarget && <form onSubmit={submitResetPassword} className="erp-panel" style={{ marginTop: 12 }}>
      <h3>إعادة تعيين كلمة المرور: {resetTarget.username}</h3>
      <div className="erp-form-grid">
        <label className="erp-field"><span>كلمة المرور الجديدة</span><input type="password" value={resetPasswordValue} onChange={event => setResetPassword(event.target.value)} minLength={8} maxLength={256} autoComplete="new-password" required /></label>
        <label className="erp-field"><span>تأكيد كلمة المرور</span><input type="password" value={resetConfirm} onChange={event => setResetConfirm(event.target.value)} minLength={8} maxLength={256} autoComplete="new-password" required /></label>
      </div>
      <div className="erp-form-actions">
        <button className="erp-action primary" disabled={busy}>{busy ? "جارٍ الحفظ..." : "حفظ كلمة المرور"}</button>
        <button className="erp-action secondary" type="button" disabled={busy} onClick={() => { setResetTarget(null); setResetPassword(""); setResetConfirm(""); setError(""); }}>إلغاء</button>
      </div>
    </form>}
    <div className="erp-table-wrap"><table className="erp-table">
      <thead><tr><th>اسم المستخدم</th><th>النوع</th><th>الفرع</th><th>الحالة</th><th>حالة كلمة المرور</th><th>الإجراءات</th></tr></thead>
      <tbody>{users.map(user => <tr key={user.id}>
        <td>{user.username}{user.id === currentUserId ? " · أنت" : ""}</td>
        <td>{user.role === "admin" ? "مدير محلي" : user.role === "user" ? "قراءة فقط" : user.role}</td>
        <td>{availableBranches.find(branch => branch.id === user.branchId)?.name || "—"}</td>
        <td>{user.active ? "نشط" : "موقوف"}</td>
        <td>{user.mustChangePassword ? "يجب تغييرها عند الدخول" : "جاهزة"}</td>
        <td>
          {currentRole === "admin" && <button type="button" className="erp-action secondary" disabled={busy} onClick={() => { setResetTarget(user); setResetPassword(""); setResetConfirm(""); setError(""); setMessage(""); }}>إعادة تعيين كلمة المرور</button>}
          {currentRole === "admin" && user.username !== "admin" && user.id !== currentUserId && <button type="button" className={user.active ? "erp-action danger" : "erp-action primary"} disabled={busy} onClick={() => void toggle(user)}>{user.active ? "إيقاف" : "تفعيل"}</button>}
        </td>
      </tr>)}{!users.length && <tr><td colSpan={6} className="erp-empty">لا يوجد مستخدمون محليون بعد.</td></tr>}</tbody>
    </table></div>
  </section>;
}
