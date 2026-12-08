/* =========================================================================
   utils.js - small helper functions used by every other file
   (DOM shortcuts, date formatting, money formatting, toasts, modal, CSV)
   ========================================================================= */
"use strict";

/* ---------- DOM shortcuts ---------- */
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

/* Escape text before putting it inside innerHTML (stops HTML injection) */
function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/* ---------- Dates ---------- */
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// Date -> "YYYY-MM-DD" using the local time zone
function toISODate(date) {
  const d = new Date(date);
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}
function todayISO() { return toISODate(new Date()); }

// "YYYY-MM-DD" -> Date at local midnight (new Date("2026-01-05") would be UTC)
function parseDate(iso) {
  if (!iso) return null;
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d);
}

// Date string n days before / after today
function daysAgo(n) { const d = new Date(); d.setDate(d.getDate() - n); return toISODate(d); }
function daysFromNow(n) { return daysAgo(-n); }

// Whole days between two "YYYY-MM-DD" strings (b - a)
function daysBetween(a, b) {
  return Math.round((parseDate(b) - parseDate(a)) / 86400000);
}

// "2026-12-07" -> "07 Dec 2026"
function fmtDate(iso) {
  const d = parseDate(iso);
  if (!d) return "-";
  return `${String(d.getDate()).padStart(2, "0")} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

// "14:30" -> "2:30 PM"
function fmtTime(hhmm) {
  if (!hhmm) return "";
  let [h, m] = hhmm.split(":").map(Number);
  const ampm = h >= 12 ? "PM" : "AM";
  h = h % 12 || 12;
  return `${h}:${String(m).padStart(2, "0")} ${ampm}`;
}

// ISO date-time -> "3h ago", "2d ago", or a date
function timeAgo(isoDateTime) {
  const then = new Date(isoDateTime);
  const sec = Math.floor((Date.now() - then) / 1000);
  if (sec < 60) return "just now";
  if (sec < 3600) return `${Math.floor(sec / 60)}m ago`;
  if (sec < 86400) return `${Math.floor(sec / 3600)}h ago`;
  if (sec < 86400 * 7) return `${Math.floor(sec / 86400)}d ago`;
  return fmtDate(toISODate(then));
}

// Friendly label for a follow-up date
function relativeDay(iso) {
  const diff = daysBetween(todayISO(), iso);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff === -1) return "Yesterday";
  if (diff < 0) return `${-diff} days ago`;
  if (diff < 7) return `In ${diff} days`;
  return fmtDate(iso);
}

/* ---------- Numbers and money (Indian format) ---------- */
function formatMoney(n) {
  return "₹" + Math.round(Number(n) || 0).toLocaleString("en-IN");
}
// Short form: ₹4.5L, ₹1.2Cr, ₹85K
function shortMoney(n) {
  n = Number(n) || 0;
  if (n >= 1e7) return "₹" + (n / 1e7).toFixed(n % 1e7 === 0 ? 0 : 1) + "Cr";
  if (n >= 1e5) return "₹" + (n / 1e5).toFixed(n % 1e5 === 0 ? 0 : 1) + "L";
  if (n >= 1e3) return "₹" + Math.round(n / 1e3) + "K";
  return "₹" + n;
}
function pct(part, total) { return total ? Math.round((part / total) * 100) : 0; }

/* ---------- Avatars ---------- */
function initials(name) {
  return String(name || "?").trim().split(/\s+/).slice(0, 2).map(w => w[0]).join("").toUpperCase();
}
const AVATAR_COLORS = ["#059669", "#0EA5E9", "#8B5CF6", "#F59E0B", "#EC4899", "#14B8A6", "#6366F1", "#EF4444"];
function avatarColor(name) {
  let sum = 0;
  for (const ch of String(name)) sum += ch.charCodeAt(0);
  return AVATAR_COLORS[sum % AVATAR_COLORS.length];
}
function avatar(name, size = "") {
  return `<span class="avatar ${size}" style="background:${avatarColor(name)}">${esc(initials(name))}</span>`;
}

/* ---------- Toast messages ---------- */
function toast(message, type = "success") {
  const icons = { success: "fa-circle-check", error: "fa-circle-exclamation", info: "fa-circle-info" };
  const el = document.createElement("div");
  el.className = `toast toast-${type}`;
  el.innerHTML = `<i class="fa-solid ${icons[type] || icons.info}"></i><span>${esc(message)}</span>`;
  $("#toasts").appendChild(el);
  setTimeout(() => el.classList.add("hide"), 2800);
  setTimeout(() => el.remove(), 3200);
}

/* ---------- Modal ---------- */
// openModal({ title, body (HTML), footer (HTML), wide, onOpen })
function openModal({ title, body, footer = "", wide = false, onOpen }) {
  $("#modalTitle").textContent = title;
  $("#modalBody").innerHTML = body;
  $("#modalFoot").innerHTML = footer;
  $("#modalFoot").style.display = footer ? "" : "none";
  $("#modal .modal").classList.toggle("modal-wide", wide);
  $("#modal").classList.remove("hidden");
  document.body.classList.add("no-scroll");
  if (onOpen) onOpen($("#modal"));
  const first = $("#modalBody input, #modalBody select, #modalBody textarea");
  if (first) setTimeout(() => first.focus(), 50);
}
function closeModal() {
  $("#modal").classList.add("hidden");
  document.body.classList.remove("no-scroll");
}

// A styled replacement for window.confirm()
function confirmDialog({ title = "Are you sure?", message, okText = "Delete", danger = true }, onConfirm) {
  openModal({
    title,
    body: `<p class="confirm-text">${message}</p>`,
    footer: `<button class="btn btn-light" data-close-modal>Cancel</button>
             <button class="btn ${danger ? "btn-danger" : "btn-primary"}" id="confirmOk">${esc(okText)}</button>`
  });
  $("#confirmOk").addEventListener("click", () => { closeModal(); onConfirm(); });
}

/* ---------- CSV export ---------- */
function downloadFile(filename, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
// rows = array of arrays; the first row is the header
function downloadCSV(filename, rows) {
  const cell = v => {
    const s = String(v ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = rows.map(r => r.map(cell).join(",")).join("\r\n");
  // "﻿" lets Excel open the file as UTF-8 (so ₹ shows correctly)
  downloadFile(filename, "﻿" + csv, "text/csv;charset=utf-8");
}

/* ---------- Simulated password hashing ----------
   cyrb53 is a small, fast string hash. Combined with a random salt it means
   passwords are never stored as readable text in localStorage.
   (A real product would hash passwords on a server, e.g. with bcrypt.) */
function cyrb53(str, seed = 0) {
  let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
}
function makeSalt() { return Math.random().toString(36).slice(2, 10); }
function hashPassword(password, salt) {
  // hash several rounds so the stored value is harder to reverse
  let h = salt + password;
  for (let i = 0; i < 1000; i++) h = cyrb53(h + salt, i);
  return h;
}

/* ---------- Misc ---------- */
function debounce(fn, wait = 200) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), wait); };
}
const isEmail = v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v).trim());
const isPhone = v => /^[+\d][\d\s()-]{6,}$/.test(String(v).trim());

// Current local date-time as "YYYY-MM-DDTHH:mm:ss" (no time zone, read back as local time)
function nowLocal() {
  const d = new Date();
  const p = n => String(n).padStart(2, "0");
  return `${toISODate(d)}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}
