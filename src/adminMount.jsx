import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import * as sb from "./lib/supabase";

const supabase = sb.supabase || sb.default || Object.values(sb).find((v) => v && typeof v.rpc === "function");

function AdminUsers({ onClose }) {
  const [users, setUsers] = useState([]);
  const [search, setSearch] = useState("");
  const [msg, setMsg] = useState("");
  const [busyId, setBusyId] = useState(null);
  useEffect(() => {
    supabase.rpc("admin_list_users").then(({ data, error }) => {
      if (error) setMsg("Error: " + error.message);
      else setUsers(data || []);
    });
  }, []);
  async function del(u) {
    if (!window.confirm("Pakka delete karna hai?\n" + u.email + "\n\nYe wapas nahi aayega.")) return;
    setBusyId(u.id); setMsg("");
    const { error } = await supabase.rpc("admin_delete_user", { target_user_id: u.id });
    setBusyId(null);
    if (error) setMsg("Delete nahi hua: " + error.message);
    else { setUsers((l) => l.filter((x) => x.id !== u.id)); setMsg(u.email + " delete ho gaya"); }
  }
  const shown = users.filter((u) => (u.email || "").toLowerCase().includes(search.toLowerCase()));
  return (
    <div style={{ position: "fixed", inset: 0, background: "#fff", color: "#111", zIndex: 2147483647, overflowY: "auto", padding: 16, fontFamily: "sans-serif" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h2 style={{ margin: 0 }}>Admin - Users ({users.length})</h2>
        <button onClick={onClose} style={{ fontSize: 22, background: "none", border: "none" }}>✕</button>
      </div>
      <input placeholder="Email se search karo..." value={search} onChange={(e) => setSearch(e.target.value)}
        style={{ width: "100%", padding: 10, margin: "12px 0", boxSizing: "border-box" }} />
      {msg && <p>{msg}</p>}
      {shown.map((u) => (
        <div key={u.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 0", borderBottom: "1px solid #ddd", gap: 8 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis" }}>{u.email || "(no email)"}</div>
            <small>Joined: {new Date(u.created_at).toLocaleDateString()}</small>
          </div>
          <button onClick={() => del(u)} disabled={busyId === u.id}
            style={{ background: "#e53935", color: "#fff", border: "none", padding: "8px 14px", borderRadius: 6, flexShrink: 0 }}>
            {busyId === u.id ? "..." : "Delete"}
          </button>
        </div>
      ))}
    </div>
  );
}

function AdminButton() {
  const [isAdmin, setIsAdmin] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const check = async () => {
      try { const { data } = await supabase.rpc("is_admin"); setIsAdmin(!!data); } catch (e) { setIsAdmin(false); }
    };
    check();
    const { data } = supabase.auth.onAuthStateChange(() => check());
    return () => data && data.subscription && data.subscription.unsubscribe();
  }, []);
  if (!isAdmin) return null;
  if (open) return <AdminUsers onClose={() => setOpen(false)} />;
  return (
    <button onClick={() => setOpen(true)}
      style={{ position: "fixed", left: 12, bottom: 80, zIndex: 2147483646, background: "#e53935", color: "#fff", border: "none", borderRadius: 20, padding: "8px 14px", fontWeight: 700, boxShadow: "0 2px 8px rgba(0,0,0,.3)" }}>
      Admin
    </button>
  );
}

const el = document.createElement("div");
document.body.appendChild(el);
createRoot(el).render(<AdminButton />);