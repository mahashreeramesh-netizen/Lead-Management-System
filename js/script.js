/* =========================================================================
   script.js - the main application
   - Router: shows one <section class="page"> at a time based on the URL hash
   - One render function per module (Dashboard, Leads, Add Lead, Lead Detail,
     Kanban, Follow-ups, Customers, Reports, Profile & Team)
   - Shared actions: change status, convert, email/SMS simulation, follow-ups
   ========================================================================= */
"use strict";

/* ---------- App state (things that are not saved) ---------- */
const state = {
  user: null,
  leadSort: { key: "created_at", dir: "desc" },
  leadPage: 1,
  perPage: 10,
  selected: new Set(),          // lead ids ticked in the table
  fuTab: "upcoming",            // follow-up list tab
  calMonth: new Date(),         // month shown in the calendar
  calDay: null,                 // date clicked in the calendar
  reportRange: "all",
  activityFilter: "all",        // lead detail timeline filter
  currentPage: "dashboard"
};

/* ---------- Lookups ---------- */
const leadById = id => db.leads.find(l => l.id === Number(id));
const userById = id => db.users.find(u => u.id === Number(id));
const ownerName = id => userById(id)?.name || "Unassigned";
const isOpen = lead => ["new", "contacted", "qualified"].includes(lead.status);
const customerFor = leadId => db.customers.find(c => c.lead_id === leadId);
const followupsFor = leadId => db.followups.filter(f => f.lead_id === leadId);
const activitiesFor = leadId => db.activities
  .filter(a => a.lead_id === leadId)
  .sort(newestFirst);

// Newest activity first (id breaks ties when two happen in the same second)
function newestFirst(a, b) { return b.date.localeCompare(a.date) || b.id - a.id; }

// Short label for a follow-up date on a Kanban card
function shortDay(iso) {
  const diff = daysBetween(todayISO(), iso);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff < 0) return `${-diff}d overdue`;
  if (diff < 7) return `In ${diff}d`;
  return fmtDate(iso).slice(0, 6);
}

function nextFollowup(leadId) {
  return followupsFor(leadId)
    .filter(f => f.status === "pending")
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))[0];
}

/* =========================================================================
   LEAD SCORING (bonus feature)
   A score from 0-99 based on how far the lead is in the pipeline, where it
   came from, how big the deal is, its priority and how engaged it is.
   ========================================================================= */
const STATUS_POINTS = { new: 10, contacted: 25, qualified: 40 };
const SOURCE_POINTS = { "Referral": 20, "Trade Show": 15, "Website": 15, "Email Campaign": 10, "Google Ads": 10, "Social Media": 8, "Cold Call": 5 };

function leadScore(lead) {
  if (lead.status === "converted") return 100;
  let score = STATUS_POINTS[lead.status] || 0;
  score += SOURCE_POINTS[lead.source] || 5;

  const v = Number(lead.value) || 0;
  score += v >= 1000000 ? 20 : v >= 500000 ? 15 : v >= 200000 ? 10 : v >= 100000 ? 5 : 0;
  score += { high: 10, medium: 5, low: 0 }[lead.priority] ?? 5;

  const touches = db.activities.filter(a => a.lead_id === lead.id && ["call", "email", "sms", "meeting", "note"].includes(a.type)).length;
  score += Math.min(15, touches * 3);
  if (nextFollowup(lead.id)) score += 5;

  if (lead.status === "lost") return Math.min(15, score);
  return Math.min(99, score);
}
function scoreInfo(score) {
  if (score >= 70) return { key: "hot", label: "Hot", color: "#EF4444", icon: "fa-fire" };
  if (score >= 40) return { key: "warm", label: "Warm", color: "#F59E0B", icon: "fa-temperature-half" };
  return { key: "cold", label: "Cold", color: "#3B82F6", icon: "fa-snowflake" };
}
function scoreChip(lead) {
  const s = leadScore(lead), info = scoreInfo(s);
  return `<span class="score-chip score-${info.key}" title="${info.label} lead"><i class="fa-solid ${info.icon}"></i>${s}</span>`;
}

/* ---------- Small HTML builders ---------- */
function statusBadge(key) {
  const s = statusInfo(key);
  return `<span class="status-badge st-${s.key}"><i class="fa-solid ${s.icon}"></i>${s.label}</span>`;
}
function sourceBadge(src) {
  return `<span class="source-badge"><i class="dot" style="background:${SOURCE_COLORS[src] || "#94A3B8"}"></i>${esc(src)}</span>`;
}
function emptyState(icon, title, text = "", action = "") {
  return `<div class="empty"><i class="fa-solid ${icon}"></i><b>${esc(title)}</b><p>${esc(text)}</p>${action}</div>`;
}

const ACTIVITY_ICONS = {
  created: ["fa-plus", "#059669"], status: ["fa-arrows-rotate", "#3B82F6"], note: ["fa-note-sticky", "#F59E0B"],
  call: ["fa-phone", "#0EA5E9"], email: ["fa-envelope", "#8B5CF6"], sms: ["fa-comment-sms", "#EC4899"],
  meeting: ["fa-users", "#14B8A6"], followup: ["fa-calendar-check", "#6366F1"], converted: ["fa-trophy", "#059669"]
};
const FOLLOW_ICONS = { Call: "fa-phone", Email: "fa-envelope", Meeting: "fa-users", WhatsApp: "fa-brands fa-whatsapp", Demo: "fa-display" };
const followIcon = type => (FOLLOW_ICONS[type] || "fa-calendar").startsWith("fa-brands") ? FOLLOW_ICONS[type] : `fa-solid ${FOLLOW_ICONS[type] || "fa-calendar"}`;

/* =========================================================================
   SHARED ACTIONS
   ========================================================================= */

// Add an entry to a lead's activity history
function logActivity(leadId, type, notes) {
  db.activities.push({ id: nextId(db.activities), lead_id: leadId, type, date: nowLocal(), notes, user: state.user.id });
}

// Re-draw whatever page is open + the counters in the sidebar / top bar
function refresh() {
  saveData();
  updateBadges();
  route();
}

// Change a lead's status from anywhere (table, kanban, detail page)
function changeStatus(lead, newStatus, onCancel) {
  if (!lead || lead.status === newStatus) return;
  if (newStatus === "converted") return openConvertModal(lead, onCancel);
  if (newStatus === "lost") return openLostModal(lead, onCancel);

  const from = statusInfo(lead.status).label;
  // Moving a converted lead back into the pipeline removes its customer record
  if (lead.status === "converted") {
    db.customers = db.customers.filter(c => c.lead_id !== lead.id);
    delete lead.converted_at;
  }
  lead.status = newStatus;
  lead.lost_reason = "";
  lead.updated_at = todayISO();
  logActivity(lead.id, "status", `Status changed from ${from} to ${statusInfo(newStatus).label}`);
  toast(`${lead.name} moved to ${statusInfo(newStatus).label}`);
  refresh();
}

function deleteLead(lead, after) {
  confirmDialog({
    title: "Delete lead?",
    message: `<b>${esc(lead.name)}</b> from ${esc(lead.company)} will be removed along with its follow-ups and activity history. This can't be undone.`
  }, () => {
    db.leads = db.leads.filter(l => l.id !== lead.id);
    db.followups = db.followups.filter(f => f.lead_id !== lead.id);
    db.activities = db.activities.filter(a => a.lead_id !== lead.id);
    db.customers = db.customers.filter(c => c.lead_id !== lead.id);
    db.messages = db.messages.filter(m => m.lead_id !== lead.id);
    state.selected.delete(lead.id);
    toast("Lead deleted");
    saveData();
    updateBadges();
    if (after) after(); else route();
  });
}

/* ---------- Lead conversion (one click -> confirm details) ---------- */
function openConvertModal(lead, onCancel) {
  openModal({
    title: "Convert to customer",
    body: `
      <div class="convert-head">${avatar(lead.name, "lg")}<div><b>${esc(lead.name)}</b><p class="muted">${esc(lead.company)}</p></div>
        <i class="fa-solid fa-arrow-right muted"></i><span class="status-badge st-converted"><i class="fa-solid fa-trophy"></i>Customer</span></div>
      <div class="form-grid">
        <label class="field"><span>Plan sold</span><select id="cvPlan">
          ${["Starter plan", "Business plan", "Enterprise plan", "Custom solution"].map(p => `<option ${p === lead.interest ? "selected" : ""}>${p}</option>`).join("")}
        </select></label>
        <label class="field"><span>Final deal value (₹)</span><input type="number" id="cvValue" min="0" value="${Number(lead.value) || 0}"></label>
        <label class="field"><span>Closed on</span><input type="date" id="cvDate" value="${todayISO()}" max="${todayISO()}"></label>
        <label class="field"><span>Send welcome email</span><select id="cvWelcome"><option value="yes">Yes (simulated)</option><option value="no">No</option></select></label>
      </div>
      <label class="field"><span>Notes</span><textarea id="cvNotes" rows="2" placeholder="Contract length, payment terms..."></textarea></label>`,
    footer: `<button class="btn btn-light" data-close-modal>Cancel</button>
             <button class="btn btn-primary" id="cvConfirm"><i class="fa-solid fa-trophy"></i> Convert</button>`
  });
  watchModalCancel(onCancel);
  $("#cvConfirm").addEventListener("click", () => {
    const value = Number($("#cvValue").value) || 0;
    const date = $("#cvDate").value || todayISO();
    lead.status = "converted";
    lead.lost_reason = "";
    lead.value = value;
    lead.interest = $("#cvPlan").value;
    lead.converted_at = date;
    lead.updated_at = todayISO();
    db.customers = db.customers.filter(c => c.lead_id !== lead.id);
    db.customers.push({ id: nextId(db.customers), lead_id: lead.id, plan: lead.interest, deal_value: value, converted_at: date, converted_by: state.user.id, notes: $("#cvNotes").value.trim() });
    // Pending follow-ups are no longer needed
    db.followups.forEach(f => { if (f.lead_id === lead.id && f.status === "pending") f.status = "done"; });
    logActivity(lead.id, "converted", `Converted to customer - ${lead.interest}, ${formatMoney(value)}`);
    if ($("#cvWelcome").value === "yes") {
      const tpl = EMAIL_TEMPLATES.find(t => t.id === "welcome");
      recordMessage(lead, "Email", fillTemplate(tpl.subject, lead), fillTemplate(tpl.body, lead));
    }
    modalCancelHandler = null;
    closeModal();
    toast(`${lead.name} is now a customer!`);
    celebrate();
    refresh();
  });
}

function openLostModal(lead, onCancel) {
  openModal({
    title: "Mark lead as lost",
    body: `<p class="muted">Why was <b>${esc(lead.name)}</b> lost? This helps the Lost reasons report.</p>
      <label class="field"><span>Reason</span><select id="lostReason">${LOST_REASONS.map(r => `<option>${r}</option>`).join("")}</select></label>
      <label class="field"><span>Note (optional)</span><textarea id="lostNote" rows="2"></textarea></label>`,
    footer: `<button class="btn btn-light" data-close-modal>Cancel</button><button class="btn btn-danger" id="lostConfirm">Mark as lost</button>`
  });
  watchModalCancel(onCancel);
  $("#lostConfirm").addEventListener("click", () => {
    const reason = $("#lostReason").value, note = $("#lostNote").value.trim();
    if (lead.status === "converted") db.customers = db.customers.filter(c => c.lead_id !== lead.id);
    lead.status = "lost";
    lead.lost_reason = reason;
    lead.updated_at = todayISO();
    db.followups.forEach(f => { if (f.lead_id === lead.id && f.status === "pending") f.status = "done"; });
    logActivity(lead.id, "status", `Marked as Lost - ${reason}${note ? `. ${note}` : ""}`);
    modalCancelHandler = null;
    closeModal();
    toast(`${lead.name} marked as lost`, "info");
    refresh();
  });
}

// When a modal opened from the Kanban board is cancelled, put the card back
let modalCancelHandler = null;
function watchModalCancel(fn) { modalCancelHandler = fn || null; }

/* ---------- Email / SMS simulation ---------- */
function fillTemplate(text, lead) {
  return text
    .replace(/{{name}}/g, lead.name.split(" ")[0])
    .replace(/{{company}}/g, lead.company)
    .replace(/{{plan}}/g, (lead.interest || "plan").toLowerCase())
    .replace(/{{agent}}/g, state.user.name);
}
function recordMessage(lead, channel, subject, body) {
  db.messages.push({ id: nextId(db.messages), lead_id: lead.id, channel, to: channel === "SMS" ? lead.phone : lead.email, subject, body, sent_at: nowLocal(), user: state.user.id });
  logActivity(lead.id, channel === "SMS" ? "sms" : "email", channel === "SMS" ? `SMS sent: "${body.slice(0, 60)}${body.length > 60 ? "..." : ""}"` : `Email sent: ${subject}`);
}

function openMessageModal(lead, channel = "Email") {
  const templates = EMAIL_TEMPLATES.filter(t => t.channel === channel);
  const isSms = channel === "SMS";
  openModal({
    title: isSms ? "Send SMS" : "Send email",
    wide: true,
    body: `
      <div class="sim-note"><i class="fa-solid fa-flask"></i> Simulation: nothing is really sent. The message is saved to the lead's activity history.</div>
      <div class="form-grid">
        <label class="field"><span>To</span><input type="text" value="${esc(isSms ? lead.phone : `${lead.name} <${lead.email}>`)}" disabled></label>
        <label class="field"><span>Template</span><select id="msgTpl">${templates.map(t => `<option value="${t.id}">${t.name}</option>`).join("")}<option value="">Blank</option></select></label>
      </div>
      ${isSms ? "" : `<label class="field"><span>Subject</span><input type="text" id="msgSubject"></label>`}
      <label class="field"><span>Message</span><textarea id="msgBody" rows="${isSms ? 4 : 8}"></textarea></label>
      ${isSms ? `<p class="muted small" id="smsCount"></p>` : ""}`,
    footer: `<button class="btn btn-light" data-close-modal>Cancel</button>
             <button class="btn btn-primary" id="msgSend"><i class="fa-solid fa-paper-plane"></i> Send ${isSms ? "SMS" : "email"}</button>`
  });
  const applyTpl = () => {
    const t = templates.find(x => x.id === $("#msgTpl").value);
    if (!isSms) $("#msgSubject").value = t ? fillTemplate(t.subject, lead) : "";
    $("#msgBody").value = t ? fillTemplate(t.body, lead) : "";
    updateCount();
  };
  const updateCount = () => { if (isSms) $("#smsCount").textContent = `${$("#msgBody").value.length} / 160 characters`; };
  $("#msgTpl").addEventListener("change", applyTpl);
  $("#msgBody").addEventListener("input", updateCount);
  applyTpl();

  $("#msgSend").addEventListener("click", () => {
    const body = $("#msgBody").value.trim();
    const subject = isSms ? "" : $("#msgSubject").value.trim();
    if (!body || (!isSms && !subject)) { toast("Please write a subject and message", "error"); return; }
    recordMessage(lead, channel, subject, body);
    if (lead.status === "new") {   // first contact moves a new lead along
      lead.status = "contacted";
      logActivity(lead.id, "status", "Status changed from New to Contacted");
    }
    closeModal();
    toast(`${isSms ? "SMS" : "Email"} sent to ${lead.name} (simulated)`);
    refresh();
  });
}

/* ---------- Log a call ---------- */
function openCallModal(lead) {
  openModal({
    title: `Log a call with ${lead.name}`,
    body: `<div class="form-grid">
        <label class="field"><span>Outcome</span><select id="callOutcome"><option>Spoke with lead</option><option>Left voicemail</option><option>No answer</option><option>Wrong number</option></select></label>
        <label class="field"><span>Duration (min)</span><input type="number" id="callMins" min="0" value="10"></label>
      </div>
      <label class="field"><span>Summary</span><textarea id="callNotes" rows="3" placeholder="What did you discuss?"></textarea></label>`,
    footer: `<button class="btn btn-light" data-close-modal>Cancel</button><button class="btn btn-primary" id="callSave">Save call</button>`
  });
  $("#callSave").addEventListener("click", () => {
    const notes = $("#callNotes").value.trim();
    logActivity(lead.id, "call", `${$("#callOutcome").value} (${Number($("#callMins").value) || 0} min)${notes ? ` - ${notes}` : ""}`);
    if (lead.status === "new" && $("#callOutcome").value === "Spoke with lead") {
      lead.status = "contacted";
      logActivity(lead.id, "status", "Status changed from New to Contacted");
    }
    closeModal();
    toast("Call logged");
    refresh();
  });
}

/* ---------- Follow-ups ---------- */
function openFollowupModal(lead, existing) {
  const f = existing || { date: daysFromNow(1), time: "11:00", type: "Call", notes: "" };
  openModal({
    title: existing ? "Reschedule follow-up" : `Schedule follow-up · ${lead.name}`,
    body: `<div class="form-grid">
        <label class="field"><span>Date</span><input type="date" id="mfDate" value="${f.date}" min="${todayISO()}"></label>
        <label class="field"><span>Time</span><input type="time" id="mfTime" value="${f.time}"></label>
      </div>
      <label class="field"><span>Type</span><select id="mfType">${Object.keys(FOLLOW_ICONS).map(t => `<option ${t === f.type ? "selected" : ""}>${t}</option>`).join("")}</select></label>
      <label class="field"><span>Notes</span><textarea id="mfNotes" rows="2">${esc(f.notes)}</textarea></label>`,
    footer: `<button class="btn btn-light" data-close-modal>Cancel</button><button class="btn btn-primary" id="mfSave">${existing ? "Save" : "Schedule"}</button>`
  });
  $("#mfSave").addEventListener("click", () => {
    const date = $("#mfDate").value;
    if (!date) { toast("Please pick a date", "error"); return; }
    const data = { date, time: $("#mfTime").value || "11:00", type: $("#mfType").value, notes: $("#mfNotes").value.trim() };
    if (existing) {
      Object.assign(existing, data, { status: "pending" });
      logActivity(lead.id, "followup", `Follow-up rescheduled to ${fmtDate(date)} ${fmtTime(data.time)}`);
    } else {
      addFollowup(lead, data);
    }
    closeModal();
    toast(existing ? "Follow-up rescheduled" : "Follow-up scheduled");
    refresh();
  });
}
function addFollowup(lead, data) {
  db.followups.push({ id: nextId(db.followups), lead_id: lead.id, status: "pending", ...data });
  logActivity(lead.id, "followup", `${data.type} scheduled for ${fmtDate(data.date)} at ${fmtTime(data.time)}${data.notes ? ` - ${data.notes}` : ""}`);
}
function completeFollowup(f) {
  f.status = "done";
  f.completed_at = nowLocal();
  logActivity(f.lead_id, "followup", `${f.type} completed${f.notes ? `: ${f.notes}` : ""}`);
  toast("Follow-up marked as done");
  refresh();
}

// A tiny confetti burst when a lead converts
function celebrate() {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const box = document.createElement("div");
  box.className = "confetti";
  const colors = ["#059669", "#34D399", "#F59E0B", "#3B82F6", "#EC4899"];
  for (let i = 0; i < 40; i++) {
    const p = document.createElement("i");
    p.style.left = Math.random() * 100 + "vw";
    p.style.background = colors[i % colors.length];
    p.style.animationDelay = Math.random() * 0.4 + "s";
    p.style.transform = `rotate(${Math.random() * 360}deg)`;
    box.appendChild(p);
  }
  document.body.appendChild(box);
  setTimeout(() => box.remove(), 2200);
}

/* =========================================================================
   ROUTER
   URL hash -> page. Examples: #dashboard, #leads, #lead/5, #edit-lead/5
   ========================================================================= */
const PAGES = {
  "dashboard": { section: "dashboard", nav: "dashboard", sub: "Your sales pipeline at a glance", render: renderDashboard },
  "leads":     { section: "leads", nav: "leads", sub: "All leads with search, filters and sorting", render: renderLeads },
  "add-lead":  { section: "add-lead", nav: "add-lead", sub: "Capture a new lead", render: renderLeadForm },
  "edit-lead": { section: "add-lead", nav: "leads", title: "Edit Lead", sub: "Update lead details", render: renderLeadForm },
  "lead":      { section: "lead-detail", nav: "leads", sub: "Profile, notes and activity history", render: renderLeadDetail },
  "kanban":    { section: "kanban", nav: "kanban", sub: "Leads by status", render: renderKanban },
  "followups": { section: "followups", nav: "followups", sub: "Schedule and track follow-up activities", render: renderFollowups },
  "customers": { section: "customers", nav: "customers", sub: "Leads converted to customers", render: renderCustomers },
  "reports":   { section: "reports", nav: "reports", sub: "Lead, conversion and source analysis", render: renderReports },
  "profile":   { section: "profile", nav: "profile", sub: "Your profile, team and settings", render: renderProfile }
};

function route() {
  if (!state.user) return;
  const [name, param] = (location.hash.slice(1) || "dashboard").split("/");
  const page = PAGES[name];
  if (!page) { location.hash = "#dashboard"; return; }

  const changed = state.currentPage !== location.hash;
  state.currentPage = location.hash;

  $$(".page").forEach(p => p.classList.toggle("active", p.id === page.section));
  $$(".nav-links a").forEach(a => a.classList.toggle("active", a.dataset.page === page.nav));
  $("#pageTitle").textContent = page.title || $("#" + page.section).dataset.title;
  $("#pageSubtitle").textContent = page.sub;
  document.title = `${$("#pageTitle").textContent} · Lead Manager`;

  page.render(param);
  closeSidebar();
  if (changed) window.scrollTo({ top: 0 });
}

/* =========================================================================
   DASHBOARD
   ========================================================================= */
function renderDashboard() {
  const leads = db.leads;
  const today = todayISO();
  const hour = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const dueToday = db.followups.filter(f => f.status === "pending" && f.date === today).length;
  const overdue = db.followups.filter(f => f.status === "pending" && f.date < today).length;
  $("#welcomeText").textContent = `${greet}, ${state.user.name.split(" ")[0]}`;
  $("#welcomeSub").textContent = `You have ${dueToday} follow-up${dueToday === 1 ? "" : "s"} today` + (overdue ? ` and ${overdue} overdue.` : ".");

  // Stat cards
  const open = leads.filter(isOpen);
  const converted = leads.filter(l => l.status === "converted");
  const thisWeek = leads.filter(l => daysBetween(l.created_at, today) < 7).length;
  const won = db.customers.reduce((s, c) => s + (Number(c.deal_value) || 0), 0);
  const stats = [
    { icon: "fa-address-book", label: "Total leads", value: leads.length, sub: `+${thisWeek} this week`, color: "#059669" },
    { icon: "fa-sack-dollar", label: "Open pipeline", value: shortMoney(open.reduce((s, l) => s + (Number(l.value) || 0), 0)), sub: `${open.length} open leads`, color: "#3B82F6" },
    { icon: "fa-percent", label: "Conversion rate", value: pct(converted.length, leads.length) + "%", sub: `${converted.length} converted · ${shortMoney(won)} won`, color: "#8B5CF6" },
    { icon: "fa-calendar-day", label: "Follow-ups today", value: dueToday, sub: overdue ? `${overdue} overdue` : "Nothing overdue", color: overdue ? "#EF4444" : "#F59E0B", warn: overdue > 0 }
  ];
  $("#statGrid").innerHTML = stats.map(statCard).join("");

  // Pipeline funnel: how many leads reached each stage
  const reached = stage => leads.filter(l => {
    if (stage === "contacted") return l.status !== "new";
    if (stage === "qualified") return ["qualified", "converted"].includes(l.status);
    return l.status === "converted";
  }).length;
  const total = leads.length;
  $("#pipelineFunnel").innerHTML = Charts.funnel([
    { label: "Leads captured", value: total, color: "#64748B", sub: "100%" },
    { label: "Contacted", value: reached("contacted"), color: "#F59E0B", sub: `${pct(reached("contacted"), total)}%` },
    { label: "Qualified", value: reached("qualified"), color: "#3B82F6", sub: `${pct(reached("qualified"), total)}%` },
    { label: "Converted", value: reached("converted"), color: "#059669", sub: `${pct(reached("converted"), total)}%` }
  ]) + `<div class="pipeline-chips">${STATUSES.map(s => {
      const list = leads.filter(l => l.status === s.key);
      return `<a href="#leads" class="pipe-chip" data-filter-status="${s.key}"><span class="dot" style="background:${s.color}"></span>${s.label}<b>${list.length}</b><small>${shortMoney(list.reduce((a, l) => a + (Number(l.value) || 0), 0))}</small></a>`;
    }).join("")}</div>`;

  // Status donut
  $("#statusDonut").innerHTML = Charts.donut(
    STATUSES.map(s => ({ label: s.label, value: leads.filter(l => l.status === s.key).length, color: s.color })),
    { value: total, label: "leads" }
  );

  // New leads per week (last 8 weeks)
  const weeks = [];
  for (let w = 7; w >= 0; w--) {
    const start = daysAgo(w * 7 + 6), end = daysAgo(w * 7);
    weeks.push({ label: w === 0 ? "This wk" : fmtDate(start).slice(0, 6), value: leads.filter(l => l.created_at >= start && l.created_at <= end).length });
  }
  $("#trendChart").innerHTML = Charts.area(weeks);

  // Conversion rate per source
  $("#sourceConversion").innerHTML = Charts.hBars(SOURCES.map(src => {
    const list = leads.filter(l => l.source === src);
    const conv = list.filter(l => l.status === "converted").length;
    return { label: src, value: pct(conv, list.length), color: SOURCE_COLORS[src], text: `${pct(conv, list.length)}% (${conv}/${list.length})` };
  }).sort((a, b) => b.value - a.value), { max: 100 });

  // Upcoming follow-ups (overdue first)
  const upcoming = db.followups.filter(f => f.status === "pending")
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)).slice(0, 5);
  $("#dashFollowups").innerHTML = upcoming.length ? `<ul class="mini-list">${upcoming.map(followItemCompact).join("")}</ul>`
    : emptyState("fa-mug-hot", "No follow-ups scheduled", "Schedule one from any lead.");

  // Recent activity
  const recent = [...db.activities].sort(newestFirst).slice(0, 6);
  $("#dashActivity").innerHTML = `<ul class="timeline compact">${recent.map(a => activityItem(a, true)).join("")}</ul>`;

  // Hot leads
  const hot = leads.filter(isOpen).map(l => ({ l, s: leadScore(l) })).sort((a, b) => b.s - a.s).slice(0, 5);
  $("#hotLeads").innerHTML = hot.length ? `<div class="hot-grid">${hot.map(({ l }) => `
    <a class="hot-card" href="#lead/${l.id}">
      <div class="hot-top">${avatar(l.name)}${scoreChip(l)}</div>
      <b>${esc(l.name)}</b><span class="muted small">${esc(l.company)}</span>
      <div class="hot-foot">${statusBadge(l.status)}<span class="money">${shortMoney(l.value)}</span></div>
    </a>`).join("")}</div>` : emptyState("fa-fire", "No open leads");
}

function statCard(s) {
  return `<div class="stat-card ${s.warn ? "stat-warn" : ""}">
    <span class="stat-icon" style="--c:${s.color}"><i class="fa-solid ${s.icon}"></i></span>
    <div><p>${esc(s.label)}</p><h3>${esc(s.value)}</h3><small>${esc(s.sub)}</small></div>
  </div>`;
}

function followItemCompact(f) {
  const lead = leadById(f.lead_id);
  if (!lead) return "";
  const overdue = f.date < todayISO();
  return `<li class="mini-item">
    <span class="mini-icon ${overdue ? "is-overdue" : ""}"><i class="${followIcon(f.type)}"></i></span>
    <div class="mini-main"><a href="#lead/${lead.id}"><b>${esc(lead.name)}</b></a><span class="muted small">${esc(f.type)} · ${esc(f.notes || lead.company)}</span></div>
    <span class="when ${overdue ? "overdue" : f.date === todayISO() ? "today" : ""}">${relativeDay(f.date)}<small>${fmtTime(f.time)}</small></span>
    <button class="icon-btn sm" data-action="fu-done" data-id="${f.id}" title="Mark as done" aria-label="Mark as done"><i class="fa-solid fa-check"></i></button>
  </li>`;
}

function activityItem(a, showLead = false) {
  const [icon, color] = ACTIVITY_ICONS[a.type] || ["fa-circle", "#94A3B8"];
  const lead = showLead ? leadById(a.lead_id) : null;
  return `<li class="tl-item">
    <span class="tl-icon" style="--c:${color}"><i class="fa-solid ${icon}"></i></span>
    <div class="tl-body">
      <p>${lead ? `<a href="#lead/${lead.id}"><b>${esc(lead.name)}</b></a> · ` : ""}${esc(a.notes)}</p>
      <span class="muted small">${timeAgo(a.date)} · ${esc(ownerName(a.user))}</span>
    </div>
  </li>`;
}

/* =========================================================================
   LEAD LIST
   ========================================================================= */
function getFilteredLeads() {
  const q = $("#leadSearch").value.trim().toLowerCase();
  const st = $("#filterStatus").value, src = $("#filterSource").value;
  const owner = $("#filterOwner").value, score = $("#filterScore").value;

  let list = db.leads.filter(l => {
    if (q && ![l.name, l.company, l.email, l.phone, l.city].join(" ").toLowerCase().includes(q)) return false;
    if (st && l.status !== st) return false;
    if (src && l.source !== src) return false;
    if (owner && String(l.owner) !== owner) return false;
    if (score && scoreInfo(leadScore(l)).key !== score) return false;
    return true;
  });

  // Sorting
  const { key, dir } = state.leadSort;
  const order = STATUSES.map(s => s.key);
  const val = l => key === "score" ? leadScore(l) : key === "value" ? Number(l.value) || 0
    : key === "status" ? order.indexOf(l.status) : String(l[key] || "").toLowerCase();
  list.sort((a, b) => {
    const A = val(a), B = val(b);
    const r = A < B ? -1 : A > B ? 1 : b.id - a.id;
    return dir === "asc" ? r : -r;
  });
  return list;
}

function renderLeads() {
  const list = getFilteredLeads();
  const pages = Math.max(1, Math.ceil(list.length / state.perPage));
  state.leadPage = Math.min(state.leadPage, pages);
  const start = (state.leadPage - 1) * state.perPage;
  const rows = list.slice(start, start + state.perPage);

  // Status pills with counts
  const st = $("#filterStatus").value;
  $("#statusPills").innerHTML = `<button class="pill ${st ? "" : "active"}" data-pill="">All <b>${db.leads.length}</b></button>` +
    STATUSES.map(s => `<button class="pill ${st === s.key ? "active" : ""}" data-pill="${s.key}"><span class="dot" style="background:${s.color}"></span>${s.label} <b>${db.leads.filter(l => l.status === s.key).length}</b></button>`).join("");

  $("#leadTbody").innerHTML = rows.length ? rows.map(l => `
    <tr data-row="${l.id}" class="${state.selected.has(l.id) ? "selected" : ""}">
      <td class="col-check"><input type="checkbox" data-check="${l.id}" ${state.selected.has(l.id) ? "checked" : ""} aria-label="Select ${esc(l.name)}"></td>
      <td><div class="lead-cell">${avatar(l.name)}<div><b>${esc(l.name)}</b><span class="muted small">${esc(l.email)}</span></div></div></td>
      <td>${esc(l.company)}<span class="muted small block">${esc(l.city || "")}</span></td>
      <td class="hide-md">${sourceBadge(l.source)}</td>
      <td>${l.status === "converted"
        ? statusBadge("converted")
        : `<select class="status-select st-${l.status}" data-status-select="${l.id}" aria-label="Change status">${STATUSES.map(s => `<option value="${s.key}" ${s.key === l.status ? "selected" : ""}>${s.label}</option>`).join("")}</select>`}</td>
      <td>${scoreChip(l)}</td>
      <td class="hide-md money">${formatMoney(l.value)}</td>
      <td class="hide-md muted">${fmtDate(l.created_at)}</td>
      <td class="col-actions">
        <button class="icon-btn sm" data-action="view-lead" data-id="${l.id}" title="View" aria-label="View"><i class="fa-regular fa-eye"></i></button>
        <button class="icon-btn sm" data-action="edit-lead" data-id="${l.id}" title="Edit" aria-label="Edit"><i class="fa-regular fa-pen-to-square"></i></button>
        <button class="icon-btn sm danger" data-action="delete-lead" data-id="${l.id}" title="Delete" aria-label="Delete"><i class="fa-regular fa-trash-can"></i></button>
      </td>
    </tr>`).join("")
    : `<tr><td colspan="9">${emptyState("fa-magnifying-glass", "No leads match your filters", "Try clearing the search or filters.")}</td></tr>`;

  // Sort arrows
  $$("#leadTable th.sortable").forEach(th => {
    th.classList.toggle("sorted", th.dataset.sort === state.leadSort.key);
    th.dataset.dir = th.dataset.sort === state.leadSort.key ? state.leadSort.dir : "";
  });

  $("#leadCountText").textContent = list.length
    ? `Showing ${start + 1}-${start + rows.length} of ${list.length} lead${list.length === 1 ? "" : "s"}`
    : "No leads";
  let pager = `<button class="icon-btn sm" data-page-go="${state.leadPage - 1}" ${state.leadPage === 1 ? "disabled" : ""} aria-label="Previous page"><i class="fa-solid fa-chevron-left"></i></button>`;
  for (let p = 1; p <= pages; p++) pager += `<button class="page-btn ${p === state.leadPage ? "active" : ""}" data-page-go="${p}">${p}</button>`;
  pager += `<button class="icon-btn sm" data-page-go="${state.leadPage + 1}" ${state.leadPage === pages ? "disabled" : ""} aria-label="Next page"><i class="fa-solid fa-chevron-right"></i></button>`;
  $("#pager").innerHTML = pager;

  // Bulk action bar + "select all" checkbox
  const ids = rows.map(r => r.id);
  $("#checkAll").checked = ids.length > 0 && ids.every(id => state.selected.has(id));
  $("#bulkBar").classList.toggle("hidden", state.selected.size === 0);
  $("#bulkCount").textContent = `${state.selected.size} selected`;
}

function exportLeadsCSV(list) {
  const rows = [["ID", "Name", "Email", "Phone", "Company", "Job title", "City", "Source", "Status", "Score", "Deal value (INR)", "Owner", "Interested in", "Priority", "Notes", "Created at"]];
  list.forEach(l => rows.push([l.id, l.name, l.email, l.phone, l.company, l.title, l.city, l.source, statusInfo(l.status).label, leadScore(l), l.value, ownerName(l.owner), l.interest, l.priority, l.notes, l.created_at]));
  downloadCSV(`leads-${todayISO()}.csv`, rows);
  toast(`Exported ${list.length} leads to CSV`);
}

/* =========================================================================
   ADD / EDIT LEAD
   ========================================================================= */
function renderLeadForm(id) {
  const lead = id ? leadById(id) : null;
  if (id && !lead) { location.hash = "#leads"; return; }
  const form = $("#leadForm");
  form.reset();
  $$(".field .err", form).forEach(e => (e.textContent = ""));
  $$(".field.invalid", form).forEach(e => e.classList.remove("invalid"));

  $("#fOwner").innerHTML = db.users.map(u => `<option value="${u.id}">${esc(u.name)}</option>`).join("");
  $("#fStatus").innerHTML = STATUSES.filter(s => s.key !== "converted")
    .map(s => `<option value="${s.key}">${s.label}</option>`).join("");
  $("#fStatus").disabled = false;

  $("#leadId").value = lead ? lead.id : "";
  $("#saveLeadBtn").innerHTML = lead ? `<i class="fa-solid fa-check"></i> Save changes` : `<i class="fa-solid fa-check"></i> Save lead`;
  $("#fFollowWrap").classList.toggle("hidden", !!lead);

  if (lead) {
    $("#fName").value = lead.name; $("#fEmail").value = lead.email; $("#fPhone").value = lead.phone;
    $("#fTitle").value = lead.title || ""; $("#fCompany").value = lead.company; $("#fCity").value = lead.city || "";
    $("#fSource").value = lead.source; $("#fValue").value = lead.value || ""; $("#fOwner").value = lead.owner || state.user.id;
    $("#fInterest").value = lead.interest || "Starter plan"; $("#fPriority").value = lead.priority || "medium";
    $("#fNotes").value = lead.notes || "";
    if (lead.status === "converted") {
      $("#fStatus").innerHTML = `<option value="converted">Converted</option>`;
      $("#fStatus").disabled = true;
    } else {
      $("#fStatus").value = lead.status;
    }
  } else {
    $("#fOwner").value = state.user.id;
    $("#fStatus").value = "new";
    $("#fPriority").value = "medium";
  }
}

function validateLeadForm() {
  let ok = true;
  const setErr = (id, msg) => {
    const field = $("#" + id).closest(".field");
    field.classList.toggle("invalid", !!msg);
    field.querySelector(".err").textContent = msg;
    if (msg) ok = false;
  };
  const email = $("#fEmail").value.trim().toLowerCase();
  const editingId = Number($("#leadId").value) || null;
  setErr("fName", $("#fName").value.trim().length < 2 ? "Please enter the lead's name" : "");
  setErr("fEmail", !isEmail(email) ? "Please enter a valid email"
    : db.leads.some(l => l.email.toLowerCase() === email && l.id !== editingId) ? "A lead with this email already exists" : "");
  setErr("fPhone", !isPhone($("#fPhone").value) ? "Please enter a valid phone number" : "");
  setErr("fCompany", !$("#fCompany").value.trim() ? "Please enter a company" : "");
  setErr("fValue", Number($("#fValue").value) < 0 ? "Value can't be negative" : "");
  if (!ok) $(".field.invalid input", $("#leadForm"))?.focus();
  return ok;
}

function saveLeadForm(e) {
  e.preventDefault();
  if (!validateLeadForm()) return;
  const id = Number($("#leadId").value);
  const data = {
    name: $("#fName").value.trim(), email: $("#fEmail").value.trim(), phone: $("#fPhone").value.trim(),
    title: $("#fTitle").value.trim(), company: $("#fCompany").value.trim(), city: $("#fCity").value.trim(),
    source: $("#fSource").value, value: Number($("#fValue").value) || 0, owner: Number($("#fOwner").value),
    interest: $("#fInterest").value, priority: $("#fPriority").value, notes: $("#fNotes").value.trim()
  };
  const newStatus = $("#fStatus").value;

  if (id) {
    // Edit an existing lead
    const lead = leadById(id);
    const oldStatus = lead.status;
    Object.assign(lead, data, { updated_at: todayISO() });
    logActivity(lead.id, "note", "Lead details updated");
    saveData();
    if (oldStatus !== "converted" && newStatus !== oldStatus) {
      // let changeStatus handle "lost" (asks for a reason) and normal changes
      location.hash = `#lead/${lead.id}`;
      changeStatus(lead, newStatus);
    } else {
      toast("Lead updated");
      location.hash = `#lead/${lead.id}`;
    }
  } else {
    // Create a new lead
    const lead = { id: nextId(db.leads), ...data, status: newStatus === "lost" ? "new" : newStatus, lost_reason: "", created_at: todayISO(), updated_at: todayISO() };
    db.leads.push(lead);
    logActivity(lead.id, "created", `Lead created from ${lead.source}`);
    if (lead.status !== "new") logActivity(lead.id, "status", `Status set to ${statusInfo(lead.status).label}`);
    if ($("#fFollow").checked) addFollowup(lead, { date: daysFromNow(1), time: "11:00", type: "Call", notes: "First call" });
    saveData();
    updateBadges();
    toast(`${lead.name} added`);
    location.hash = `#lead/${lead.id}`;
  }
}

/* =========================================================================
   LEAD DETAIL
   ========================================================================= */
function renderLeadDetail(id) {
  const lead = leadById(id);
  if (!lead) {
    $("#leadDetail").innerHTML = emptyState("fa-user-slash", "Lead not found", "It may have been deleted.", `<a class="btn btn-primary" href="#leads">Back to leads</a>`);
    return;
  }
  $("#pageTitle").textContent = lead.name;
  const score = leadScore(lead), info = scoreInfo(score);
  const customer = customerFor(lead.id);
  const fus = followupsFor(lead.id).sort((a, b) => (b.status === "pending") - (a.status === "pending") || a.date.localeCompare(b.date));
  const acts = activitiesFor(lead.id).filter(a => state.activityFilter === "all" || a.type === state.activityFilter);
  const messages = db.messages.filter(m => m.lead_id === lead.id);

  // Pipeline stepper: New -> Contacted -> Qualified -> Converted (Lost shown separately)
  const steps = ["new", "contacted", "qualified", "converted"];
  const idx = steps.indexOf(lead.status);
  const stepper = `<ol class="stepper ${lead.status === "lost" ? "is-lost" : ""}">${steps.map((s, i) => {
    const cls = lead.status === "lost" ? "" : i < idx ? "done" : i === idx ? "current" : "";
    return `<li class="${cls}"><span>${i < idx && lead.status !== "lost" ? '<i class="fa-solid fa-check"></i>' : i + 1}</span>${statusInfo(s).label}</li>`;
  }).join("")}</ol>
  ${lead.status === "lost" ? `<p class="lost-banner"><i class="fa-solid fa-circle-xmark"></i> Lost${lead.lost_reason ? ` - ${esc(lead.lost_reason)}` : ""}. <button class="link" data-action="reopen" data-id="${lead.id}">Reopen lead</button></p>` : ""}`;

  const info2 = [
    ["fa-envelope", "Email", `<a href="mailto:${esc(lead.email)}">${esc(lead.email)}</a>`],
    ["fa-phone", "Phone", `<a href="tel:${esc(lead.phone.replace(/\s/g, ""))}">${esc(lead.phone)}</a>`],
    ["fa-building", "Company", esc(lead.company)],
    ["fa-location-dot", "City", esc(lead.city || "-")],
    ["fa-bullhorn", "Source", sourceBadge(lead.source)],
    ["fa-user-tie", "Owner", esc(ownerName(lead.owner))],
    ["fa-indian-rupee-sign", "Deal value", `<b class="money">${formatMoney(lead.value)}</b>`],
    ["fa-box", "Interested in", esc(lead.interest || "-")],
    ["fa-flag", "Priority", `<span class="prio prio-${lead.priority || "medium"}">${esc(lead.priority || "medium")}</span>`],
    ["fa-calendar-plus", "Created", fmtDate(lead.created_at)],
    ["fa-clock-rotate-left", "Last updated", fmtDate(lead.updated_at || lead.created_at)]
  ];

  $("#leadDetail").innerHTML = `
    <a href="#leads" class="back-link"><i class="fa-solid fa-arrow-left"></i> All leads</a>
    <div class="detail-grid">
      <aside>
        <div class="card profile-lead">
          <div class="pl-top">
            ${avatar(lead.name, "xl")}
            <div><h2>${esc(lead.name)}</h2><p class="muted">${esc(lead.title || "")}${lead.title ? " at " : ""}${esc(lead.company)}</p>${statusBadge(lead.status)}</div>
          </div>
          <div class="score-box">
            ${Charts.gauge(score, info.color)}
            <div><b>Lead score</b><p><span class="score-chip score-${info.key}"><i class="fa-solid ${info.icon}"></i>${info.label}</span></p>
            <small class="muted">${lead.status === "converted" ? "Already a customer" : "Stage, source, deal size, priority and engagement"}</small></div>
          </div>
          <ul class="info-list">${info2.map(([i, k, v]) => `<li><i class="fa-solid ${i}"></i><span>${k}</span><div>${v}</div></li>`).join("")}</ul>
          <div class="pl-actions">
            <button class="btn btn-light" data-action="edit-lead" data-id="${lead.id}"><i class="fa-regular fa-pen-to-square"></i> Edit</button>
            <button class="btn btn-danger-light" data-action="delete-lead" data-id="${lead.id}"><i class="fa-regular fa-trash-can"></i> Delete</button>
          </div>
        </div>
        ${customer ? `<div class="card customer-box">
          <div class="card-head"><h3><i class="fa-solid fa-trophy"></i> Customer</h3></div>
          <p><b>${esc(customer.plan)}</b> · ${formatMoney(customer.deal_value)}</p>
          <p class="muted small">Converted on ${fmtDate(customer.converted_at)} by ${esc(ownerName(customer.converted_by))} · ${daysBetween(lead.created_at, customer.converted_at)} days to close</p>
        </div>` : ""}
      </aside>

      <div class="detail-main">
        <div class="card">
          <div class="card-head"><h3>Pipeline</h3>
            ${lead.status !== "converted" && lead.status !== "lost" ? `<button class="btn btn-primary btn-sm" data-action="convert" data-id="${lead.id}"><i class="fa-solid fa-trophy"></i> Convert to customer</button>` : ""}
          </div>
          ${stepper}
          <div class="quick-actions">
            ${lead.status !== "converted" ? `<label class="qa-status">Status
              <select class="status-select st-${lead.status}" data-status-select="${lead.id}">${STATUSES.map(s => `<option value="${s.key}" ${s.key === lead.status ? "selected" : ""}>${s.label}</option>`).join("")}</select></label>` : ""}
            <button class="btn btn-light btn-sm" data-action="call" data-id="${lead.id}"><i class="fa-solid fa-phone"></i> Log call</button>
            <button class="btn btn-light btn-sm" data-action="email" data-id="${lead.id}"><i class="fa-solid fa-envelope"></i> Email</button>
            <button class="btn btn-light btn-sm" data-action="sms" data-id="${lead.id}"><i class="fa-solid fa-comment-sms"></i> SMS</button>
            <button class="btn btn-light btn-sm" data-action="add-followup" data-id="${lead.id}"><i class="fa-solid fa-calendar-plus"></i> Follow-up</button>
          </div>
        </div>

        ${lead.notes ? `<div class="card note-card"><i class="fa-solid fa-quote-left"></i><p>${esc(lead.notes)}</p></div>` : ""}

        <div class="card">
          <div class="card-head"><h3>Follow-ups</h3><button class="btn btn-light btn-sm" data-action="add-followup" data-id="${lead.id}"><i class="fa-solid fa-plus"></i> Schedule</button></div>
          ${fus.length ? `<ul class="follow-list">${fus.map(f => followItem(f, false)).join("")}</ul>` : emptyState("fa-calendar", "No follow-ups yet", "Schedule a call, email or meeting.")}
        </div>

        <div class="card">
          <div class="card-head"><h3>Activity history</h3>
            <select id="actFilter" class="select-sm" aria-label="Filter activity">
              ${["all", "note", "call", "email", "sms", "meeting", "followup", "status"].map(t => `<option value="${t}" ${state.activityFilter === t ? "selected" : ""}>${t === "all" ? "All activity" : t === "sms" ? "SMS" : t[0].toUpperCase() + t.slice(1) + "s"}</option>`).join("")}
            </select>
          </div>
          <form class="note-form" id="noteForm">
            ${avatar(state.user.name)}
            <textarea id="noteText" rows="2" placeholder="Add a note about ${esc(lead.name.split(" ")[0])}..."></textarea>
            <button class="btn btn-primary btn-sm" type="submit">Add note</button>
          </form>
          ${acts.length ? `<ul class="timeline">${acts.map(a => activityItem(a)).join("")}</ul>` : emptyState("fa-clock", "No activity of this type")}
        </div>

        ${messages.length ? `<div class="card"><div class="card-head"><h3>Messages sent</h3><span class="muted small">Simulated</span></div>
          <ul class="msg-list">${messages.slice().reverse().map(m => `<li><span class="msg-ch ${m.channel === "SMS" ? "sms" : ""}">${m.channel}</span>
            <div><b>${esc(m.subject || m.body.slice(0, 50))}</b><p class="muted small">To ${esc(m.to)} · ${timeAgo(m.sent_at)}</p>
            <details><summary>Show message</summary><pre>${esc(m.body)}</pre></details></div></li>`).join("")}</ul></div>` : ""}
      </div>
    </div>`;

  $("#actFilter").addEventListener("change", e => { state.activityFilter = e.target.value; renderLeadDetail(id); });
  $("#noteForm").addEventListener("submit", e => {
    e.preventDefault();
    const text = $("#noteText").value.trim();
    if (!text) return;
    logActivity(lead.id, "note", text);
    lead.updated_at = todayISO();
    toast("Note added");
    refresh();
  });
}

/* =========================================================================
   KANBAN BOARD (drag and drop)
   ========================================================================= */
function renderKanban() {
  const q = $("#kanbanSearch").value.trim().toLowerCase();
  const owner = $("#kanbanOwner").value;
  const visible = db.leads.filter(l =>
    (!q || `${l.name} ${l.company}`.toLowerCase().includes(q)) && (!owner || String(l.owner) === owner));

  $("#kanbanBoard").innerHTML = STATUSES.map(s => {
    const cards = visible.filter(l => l.status === s.key).sort((a, b) => leadScore(b) - leadScore(a));
    const sum = cards.reduce((t, l) => t + (Number(l.value) || 0), 0);
    return `<div class="kb-col" data-status="${s.key}" style="--c:${s.color}">
      <div class="kb-head">
        <span class="kb-title"><i class="fa-solid ${s.icon}"></i>${s.label}</span><span class="kb-count">${cards.length}</span>
        <small>${shortMoney(sum)} · ${s.hint}</small>
      </div>
      <div class="kb-cards" data-drop="${s.key}">
        ${cards.map(kanbanCard).join("") || `<p class="kb-empty">Drop leads here</p>`}
      </div>
    </div>`;
  }).join("");
}

function kanbanCard(l) {
  const next = nextFollowup(l.id);
  return `<article class="kb-card" draggable="true" data-card="${l.id}">
    <div class="kb-card-top"><a href="#lead/${l.id}"><b>${esc(l.name)}</b></a>${scoreChip(l)}</div>
    <p class="muted small">${esc(l.company)}</p>
    <div class="kb-meta">
      <span class="money">${shortMoney(l.value)}</span>
      ${sourceBadge(l.source)}
    </div>
    <div class="kb-foot">
      <span class="kb-owner" title="${esc(ownerName(l.owner))}">${avatar(ownerName(l.owner), "sm")}</span>
      ${next ? `<span class="kb-next ${next.date < todayISO() ? "overdue" : ""}"><i class="fa-regular fa-calendar"></i>${shortDay(next.date)}</span>` : ""}
      <select class="kb-move" data-status-select="${l.id}" aria-label="Move to">
        ${STATUSES.map(s => `<option value="${s.key}" ${s.key === l.status ? "selected" : ""}>${s.key === l.status ? "Move to..." : s.label}</option>`).join("")}
      </select>
    </div>
  </article>`;
}

function bindKanbanDrag() {
  const board = $("#kanbanBoard");
  let draggedId = null;
  board.addEventListener("dragstart", e => {
    const card = e.target.closest(".kb-card");
    if (!card) return;
    draggedId = Number(card.dataset.card);
    card.classList.add("dragging");
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", String(draggedId));
  });
  board.addEventListener("dragend", e => {
    e.target.closest(".kb-card")?.classList.remove("dragging");
    $$(".kb-col.drag-over").forEach(c => c.classList.remove("drag-over"));
  });
  board.addEventListener("dragover", e => {
    const col = e.target.closest(".kb-col");
    if (!col) return;
    e.preventDefault();
    $$(".kb-col.drag-over").forEach(c => c !== col && c.classList.remove("drag-over"));
    col.classList.add("drag-over");
  });
  board.addEventListener("drop", e => {
    const col = e.target.closest(".kb-col");
    if (!col) return;
    e.preventDefault();
    col.classList.remove("drag-over");
    const lead = leadById(draggedId || e.dataTransfer.getData("text/plain"));
    if (lead && lead.status !== col.dataset.status) changeStatus(lead, col.dataset.status, renderKanban);
    draggedId = null;
  });
}

/* =========================================================================
   FOLLOW-UP SCHEDULER
   ========================================================================= */
function renderFollowups() {
  // Lead dropdown: open leads first
  const sel = $("#fuLead"), current = sel.value;
  const sorted = [...db.leads].sort((a, b) => (isOpen(b) - isOpen(a)) || a.name.localeCompare(b.name));
  sel.innerHTML = `<option value="">Choose a lead...</option>` +
    sorted.map(l => `<option value="${l.id}">${esc(l.name)} · ${esc(l.company)}${isOpen(l) ? "" : ` (${statusInfo(l.status).label})`}</option>`).join("");
  sel.value = current;
  if (!$("#fuDate").value) $("#fuDate").value = daysFromNow(1);
  $("#fuDate").min = todayISO();

  renderCalendar();

  const today = todayISO();
  let list = db.followups.slice();
  if (state.calDay) {
    list = list.filter(f => f.date === state.calDay);
  } else if (state.fuTab === "upcoming") list = list.filter(f => f.status === "pending" && f.date >= today);
  else if (state.fuTab === "overdue") list = list.filter(f => f.status === "pending" && f.date < today);
  else if (state.fuTab === "done") list = list.filter(f => f.status === "done");
  list.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  if (state.fuTab === "done" && !state.calDay) list.reverse();

  const counts = {
    upcoming: db.followups.filter(f => f.status === "pending" && f.date >= today).length,
    overdue: db.followups.filter(f => f.status === "pending" && f.date < today).length,
    done: db.followups.filter(f => f.status === "done").length,
    all: db.followups.length
  };
  $$("#fuTabs button").forEach(b => {
    b.classList.toggle("active", !state.calDay && b.dataset.fu === state.fuTab);
    b.innerHTML = `${b.dataset.fu[0].toUpperCase() + b.dataset.fu.slice(1).replace("done", "Completed").replace("one", "one")} <span class="tab-count ${b.dataset.fu === "overdue" && counts.overdue ? "warn" : ""}">${counts[b.dataset.fu]}</span>`;
    if (b.dataset.fu === "done") b.innerHTML = `Completed <span class="tab-count">${counts.done}</span>`;
  });

  // Group by day so the list reads like an agenda
  let html = state.calDay ? `<div class="day-filter">Showing <b>${fmtDate(state.calDay)}</b><button class="link" id="clearDay">Show all</button></div>` : "";
  if (!list.length) {
    html += emptyState("fa-calendar-check", state.fuTab === "overdue" ? "Nothing overdue" : "No follow-ups here", "Use the form to schedule one.");
  } else {
    let lastDate = "";
    html += `<ul class="follow-list">`;
    list.forEach(f => {
      if (f.date !== lastDate) {
        lastDate = f.date;
        html += `<li class="day-head">${relativeDay(f.date)}${["Today", "Tomorrow", "Yesterday"].includes(relativeDay(f.date)) ? ` · ${fmtDate(f.date)}` : ""}</li>`;
      }
      html += followItem(f, true);
    });
    html += `</ul>`;
  }
  $("#followList").innerHTML = html;
  $("#clearDay")?.addEventListener("click", () => { state.calDay = null; renderFollowups(); });
}

function followItem(f, showLead) {
  const lead = leadById(f.lead_id);
  if (!lead) return "";
  const overdue = f.status === "pending" && f.date < todayISO();
  const statusText = f.status === "done" ? "Done" : overdue ? "Overdue" : f.date === todayISO() ? "Today" : "Scheduled";
  return `<li class="follow-item ${f.status === "done" ? "is-done" : ""} ${overdue ? "is-overdue" : ""}">
    <span class="fi-icon"><i class="${followIcon(f.type)}"></i></span>
    <div class="fi-main">
      ${showLead ? `<a href="#lead/${lead.id}"><b>${esc(lead.name)}</b></a> <span class="muted small">· ${esc(lead.company)}</span>` : `<b>${esc(f.type)}</b>`}
      <p class="small">${showLead ? `<b>${esc(f.type)}</b> · ` : ""}${esc(f.notes || "No notes")}</p>
    </div>
    <div class="fi-when"><span>${fmtDate(f.date)}</span><small>${fmtTime(f.time)}</small></div>
    <span class="fi-status fs-${statusText.toLowerCase()}">${statusText}</span>
    <div class="fi-actions">
      ${f.status === "pending"
        ? `<button class="icon-btn sm ok" data-action="fu-done" data-id="${f.id}" title="Mark done" aria-label="Mark done"><i class="fa-solid fa-check"></i></button>
           <button class="icon-btn sm" data-action="fu-edit" data-id="${f.id}" title="Reschedule" aria-label="Reschedule"><i class="fa-regular fa-clock"></i></button>`
        : `<button class="icon-btn sm" data-action="fu-undo" data-id="${f.id}" title="Mark as not done" aria-label="Undo"><i class="fa-solid fa-rotate-left"></i></button>`}
      <button class="icon-btn sm danger" data-action="fu-delete" data-id="${f.id}" title="Delete" aria-label="Delete"><i class="fa-regular fa-trash-can"></i></button>
    </div>
  </li>`;
}

function renderCalendar() {
  const m = state.calMonth;
  const year = m.getFullYear(), month = m.getMonth();
  $("#calTitle").textContent = `${["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][month]} ${year}`;
  const first = new Date(year, month, 1);
  const startDay = (first.getDay() + 6) % 7;          // Monday = 0
  const days = new Date(year, month + 1, 0).getDate();
  const today = todayISO();

  let html = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map(d => `<span class="cal-dow">${d}</span>`).join("");
  for (let i = 0; i < startDay; i++) html += `<span></span>`;
  for (let d = 1; d <= days; d++) {
    const iso = toISODate(new Date(year, month, d));
    const items = db.followups.filter(f => f.date === iso);
    const pending = items.filter(f => f.status === "pending");
    const dot = !items.length ? "" : pending.length ? (iso < today ? "dot-red" : "dot-amber") : "dot-green";
    html += `<button class="cal-day ${iso === today ? "today" : ""} ${iso === state.calDay ? "picked" : ""}" data-cal="${iso}" title="${items.length} follow-up${items.length === 1 ? "" : "s"}">
      ${d}${items.length ? `<i class="${dot}">${items.length > 1 ? items.length : ""}</i>` : ""}</button>`;
  }
  $("#calendar").innerHTML = html;
}

/* =========================================================================
   CUSTOMERS (converted leads)
   ========================================================================= */
function customerRows() {
  return db.customers.map(c => ({ c, l: leadById(c.lead_id) })).filter(x => x.l)
    .sort((a, b) => b.c.converted_at.localeCompare(a.c.converted_at));
}
function renderCustomers() {
  const rows = customerRows();
  const revenue = rows.reduce((s, x) => s + (Number(x.c.deal_value) || 0), 0);
  const avgDays = rows.length ? Math.round(rows.reduce((s, x) => s + daysBetween(x.l.created_at, x.c.converted_at), 0) / rows.length) : 0;
  $("#customerStats").innerHTML = [
    { icon: "fa-handshake", label: "Customers", value: rows.length, sub: `${pct(rows.length, db.leads.length)}% of all leads`, color: "#059669" },
    { icon: "fa-indian-rupee-sign", label: "Revenue won", value: shortMoney(revenue), sub: `Avg deal ${shortMoney(rows.length ? revenue / rows.length : 0)}`, color: "#3B82F6" },
    { icon: "fa-stopwatch", label: "Avg. days to close", value: avgDays, sub: "From lead created to converted", color: "#8B5CF6" }
  ].map(statCard).join("");

  const q = $("#customerSearch").value.trim().toLowerCase();
  const list = rows.filter(({ l, c }) => !q || `${l.name} ${l.company} ${c.plan} ${l.email}`.toLowerCase().includes(q));
  $("#customerTbody").innerHTML = list.length ? list.map(({ c, l }) => `
    <tr data-row="${l.id}">
      <td><div class="lead-cell">${avatar(l.name)}<div><b>${esc(l.name)}</b><span class="muted small">${esc(l.email)}</span></div></div></td>
      <td>${esc(l.company)}</td>
      <td class="hide-md"><span class="plan-tag">${esc(c.plan)}</span></td>
      <td class="money"><b>${formatMoney(c.deal_value)}</b></td>
      <td class="hide-md">${sourceBadge(l.source)}</td>
      <td class="hide-md">${fmtDate(c.converted_at)}</td>
      <td class="hide-md">${daysBetween(l.created_at, c.converted_at)} days</td>
      <td class="col-actions"><button class="icon-btn sm" data-action="view-lead" data-id="${l.id}" aria-label="View"><i class="fa-regular fa-eye"></i></button></td>
    </tr>`).join("")
    : `<tr><td colspan="8">${emptyState("fa-handshake", "No customers yet", "Convert a qualified lead to see it here.")}</td></tr>`;
}

/* =========================================================================
   REPORTS
   ========================================================================= */
function reportLeads() {
  if (state.reportRange === "all") return db.leads;
  const from = daysAgo(Number(state.reportRange));
  return db.leads.filter(l => l.created_at >= from);
}
function sourceStats(leads) {
  return SOURCES.map(src => {
    const list = leads.filter(l => l.source === src);
    const conv = list.filter(l => l.status === "converted");
    return {
      source: src, total: list.length, converted: conv.length,
      lost: list.filter(l => l.status === "lost").length,
      open: list.filter(isOpen).length,
      rate: pct(conv.length, list.length),
      revenue: conv.reduce((s, l) => s + (Number(l.value) || 0), 0)
    };
  }).sort((a, b) => b.total - a.total);
}
function teamStats(leads) {
  return db.users.map(u => {
    const mine = leads.filter(l => l.owner === u.id);
    const conv = mine.filter(l => l.status === "converted");
    const revenue = conv.reduce((s, l) => s + (Number(l.value) || 0), 0);
    return { user: u, total: mine.length, open: mine.filter(isOpen).length, converted: conv.length, rate: pct(conv.length, mine.length), revenue };
  }).sort((a, b) => b.revenue - a.revenue);
}

function renderReports() {
  $$("#rangeTabs button").forEach(b => b.classList.toggle("active", b.dataset.range === state.reportRange));
  const leads = reportLeads();
  const conv = leads.filter(l => l.status === "converted");
  const lost = leads.filter(l => l.status === "lost");
  const revenue = conv.reduce((s, l) => s + (Number(l.value) || 0), 0);
  const closeDays = conv.filter(l => l.converted_at).map(l => daysBetween(l.created_at, l.converted_at));
  const avgClose = closeDays.length ? Math.round(closeDays.reduce((a, b) => a + b, 0) / closeDays.length) : 0;

  $("#reportStats").innerHTML = [
    { icon: "fa-address-book", label: "Leads in period", value: leads.length, sub: `${leads.filter(isOpen).length} still open`, color: "#059669" },
    { icon: "fa-percent", label: "Conversion rate", value: pct(conv.length, leads.length) + "%", sub: `${conv.length} converted`, color: "#8B5CF6" },
    { icon: "fa-indian-rupee-sign", label: "Revenue won", value: shortMoney(revenue), sub: `Avg deal ${shortMoney(conv.length ? revenue / conv.length : 0)}`, color: "#3B82F6" },
    { icon: "fa-heart-crack", label: "Lost rate", value: pct(lost.length, leads.length) + "%", sub: `${lost.length} lost · ${avgClose} days avg. to close`, color: "#EF4444" }
  ].map(statCard).join("");

  // Source analysis table
  const src = sourceStats(leads);
  const best = [...src].filter(s => s.total).sort((a, b) => b.rate - a.rate)[0];
  $("#sourceTable").innerHTML = `<div class="table-wrap"><table class="table table-compact">
    <thead><tr><th>Source</th><th>Leads</th><th>Converted</th><th class="hide-sm">Lost</th><th>Conv. rate</th><th class="hide-sm">Revenue</th></tr></thead>
    <tbody>${src.map(s => `<tr><td>${sourceBadge(s.source)}</td><td>${s.total}</td><td>${s.converted}</td><td class="hide-sm">${s.lost}</td>
      <td><div class="rate"><div style="width:${s.rate}%"></div></div>${s.rate}%</td><td class="hide-sm money">${shortMoney(s.revenue)}</td></tr>`).join("")}</tbody>
    </table></div>${best ? `<p class="insight"><i class="fa-solid fa-lightbulb"></i> <b>${esc(best.source)}</b> converts best at ${best.rate}%.</p>` : ""}`;

  $("#sourceBars").innerHTML = Charts.donut(src.filter(s => s.total).map(s => ({ label: s.source, value: s.total, color: SOURCE_COLORS[s.source] })), { value: leads.length, label: "leads" });

  // Status report
  $("#statusReport").innerHTML = Charts.hBars(STATUSES.map(s => {
    const n = leads.filter(l => l.status === s.key).length;
    return { label: s.label, value: n, color: s.color, text: `${n} · ${pct(n, leads.length)}%` };
  }));

  // Monthly chart: last 6 months
  const groups = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i);
    const key = toISODate(d).slice(0, 7);
    groups.push({
      label: MONTHS[d.getMonth()],
      a: db.leads.filter(l => l.created_at.slice(0, 7) === key).length,
      b: db.leads.filter(l => l.status === "converted" && (l.converted_at || "").slice(0, 7) === key).length
    });
  }
  $("#monthlyChart").innerHTML = Charts.groupedBars(groups, ["New leads", "Converted"]);

  // Team
  $("#teamTable").innerHTML = `<div class="table-wrap"><table class="table table-compact">
    <thead><tr><th>Member</th><th>Leads</th><th class="hide-sm">Open</th><th>Converted</th><th class="hide-sm">Conv. rate</th><th>Revenue</th><th class="hide-md">Target progress</th></tr></thead>
    <tbody>${teamStats(leads).map(t => `<tr>
      <td><div class="lead-cell">${avatar(t.user.name, "sm")}<div><b>${esc(t.user.name)}</b><span class="muted small">${esc(t.user.role)}</span></div></div></td>
      <td>${t.total}</td><td class="hide-sm">${t.open}</td><td>${t.converted}</td><td class="hide-sm">${t.rate}%</td><td class="money">${shortMoney(t.revenue)}</td>
      <td class="hide-md"><div class="progress"><div style="width:${Math.min(100, pct(t.revenue, t.user.target || 1))}%"></div></div><small class="muted">${pct(t.revenue, t.user.target || 1)}% of ${shortMoney(t.user.target)}</small></td>
    </tr>`).join("")}</tbody></table></div>`;

  // Lost reasons
  const reasons = LOST_REASONS.map(r => ({ label: r, value: lost.filter(l => l.lost_reason === r).length, color: "#EF4444" }));
  $("#lostReasons").innerHTML = lost.length ? Charts.hBars(reasons) : emptyState("fa-face-smile", "No lost leads in this period");
}

function exportReportCSV() {
  const leads = reportLeads();
  const range = state.reportRange === "all" ? "All time" : `Last ${state.reportRange} days`;
  const rows = [["Lead Management System - Report", range, `Generated ${fmtDate(todayISO())}`], [],
    ["LEAD SOURCE ANALYSIS"], ["Source", "Leads", "Converted", "Lost", "Open", "Conversion rate %", "Revenue (INR)"]];
  sourceStats(leads).forEach(s => rows.push([s.source, s.total, s.converted, s.lost, s.open, s.rate, s.revenue]));
  rows.push([], ["STATUS REPORT"], ["Status", "Leads", "Share %"]);
  STATUSES.forEach(s => { const n = leads.filter(l => l.status === s.key).length; rows.push([s.label, n, pct(n, leads.length)]); });
  rows.push([], ["TEAM PERFORMANCE"], ["Member", "Role", "Leads", "Open", "Converted", "Conversion rate %", "Revenue (INR)"]);
  teamStats(leads).forEach(t => rows.push([t.user.name, t.user.role, t.total, t.open, t.converted, t.rate, t.revenue]));
  downloadCSV(`lead-report-${todayISO()}.csv`, rows);
  toast("Report exported");
}

/* =========================================================================
   PROFILE & TEAM (User Management)
   ========================================================================= */
function renderProfile() {
  const u = state.user;
  const mine = db.leads.filter(l => l.owner === u.id);
  const conv = mine.filter(l => l.status === "converted");
  const revenue = conv.reduce((s, l) => s + (Number(l.value) || 0), 0);
  const progress = pct(revenue, u.target || 1);

  $("#profileCard").innerHTML = `
    <div class="pc-cover"></div>
    ${avatar(u.name, "xl")}
    <h2>${esc(u.name)}</h2>
    <p class="muted">${esc(u.role)}</p>
    <ul class="info-list">
      <li><i class="fa-solid fa-envelope"></i><span>Email</span><div>${esc(u.email)}</div></li>
      <li><i class="fa-solid fa-phone"></i><span>Phone</span><div>${esc(u.phone || "-")}</div></li>
      <li><i class="fa-solid fa-location-dot"></i><span>City</span><div>${esc(u.city || "-")}</div></li>
      <li><i class="fa-solid fa-calendar"></i><span>Joined</span><div>${fmtDate(u.joined)}</div></li>
    </ul>
    <div class="pc-stats"><div><b>${mine.length}</b><span>Leads</span></div><div><b>${conv.length}</b><span>Converted</span></div><div><b>${shortMoney(revenue)}</b><span>Won</span></div></div>
    <div class="pc-target"><span>Target ${shortMoney(u.target)}</span><b>${progress}%</b></div>
    <div class="progress"><div style="width:${Math.min(100, progress)}%"></div></div>`;

  $("#pName").value = u.name; $("#pEmail").value = u.email; $("#pPhone").value = u.phone || "";
  $("#pRole").value = u.role; $("#pTarget").value = u.target || ""; $("#pCity").value = u.city || "";
  $("#darkSwitch").checked = document.documentElement.dataset.theme === "dark";

  $("#teamList").innerHTML = `<ul class="team-list">${db.users.map(m => {
    const leads = db.leads.filter(l => l.owner === m.id);
    return `<li>${avatar(m.name)}<div><b>${esc(m.name)}</b>${m.id === u.id ? ' <span class="you-tag">You</span>' : ""}<span class="muted small block">${esc(m.role)} · ${esc(m.email)}</span></div>
      <div class="team-num"><b>${leads.length}</b><span>leads</span></div><div class="team-num"><b>${leads.filter(l => l.status === "converted").length}</b><span>won</span></div></li>`;
  }).join("")}</ul>`;
}

/* =========================================================================
   TOP BAR: badges, notifications, global search, theme, sidebar
   ========================================================================= */
function updateBadges() {
  const today = todayISO();
  const due = db.followups.filter(f => f.status === "pending" && f.date <= today)
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  $("#navLeadCount").textContent = db.leads.length;
  $("#navFollowCount").textContent = due.length;
  $("#navFollowCount").style.display = due.length ? "" : "none";
  $("#notifCount").textContent = due.length || "";
  $("#notifCount").style.display = due.length ? "" : "none";

  $("#notifMenu").innerHTML = `<div class="dd-head"><b>Reminders</b><span class="muted small">${due.length} due</span></div>` +
    (due.length ? `<ul>${due.slice(0, 6).map(f => {
      const l = leadById(f.lead_id);
      if (!l) return "";
      const overdue = f.date < today;
      return `<li><a href="#lead/${l.id}"><span class="mini-icon ${overdue ? "is-overdue" : ""}"><i class="${followIcon(f.type)}"></i></span>
        <span><b>${esc(f.type)} with ${esc(l.name)}</b><small class="${overdue ? "overdue" : ""}">${overdue ? `Overdue · ${relativeDay(f.date)}` : `Today at ${fmtTime(f.time)}`}</small></span></a></li>`;
    }).join("")}</ul>` : `<p class="dd-empty"><i class="fa-regular fa-bell-slash"></i> You're all caught up</p>`) +
    `<a class="dd-foot" href="#followups">Open follow-ups</a>`;

  // user chips
  const u = state.user;
  $("#sidebarUser").innerHTML = `${avatar(u.name)}<div><b>${esc(u.name)}</b><span>${esc(u.role)}</span></div>`;
  $("#topAvatar").innerHTML = avatar(u.name);
}

function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  storage.set("leadmanager_theme", theme);
  $("#themeBtn").innerHTML = `<i class="fa-regular ${theme === "dark" ? "fa-sun" : "fa-moon"}"></i>`;
  if ($("#darkSwitch")) $("#darkSwitch").checked = theme === "dark";
}

function openSidebar() { $("#sidebar").classList.add("open"); $("#sidebarBackdrop").classList.add("show"); }
function closeSidebar() { $("#sidebar").classList.remove("open"); $("#sidebarBackdrop").classList.remove("show"); }

function renderSearchResults() {
  const q = $("#globalSearch").value.trim().toLowerCase();
  const box = $("#searchResults");
  if (q.length < 2) { box.classList.remove("show"); return; }
  const hits = db.leads.filter(l => `${l.name} ${l.company} ${l.email} ${l.phone}`.toLowerCase().includes(q)).slice(0, 6);
  box.innerHTML = hits.length
    ? hits.map(l => `<a href="#lead/${l.id}" class="sr-item">${avatar(l.name, "sm")}<span><b>${esc(l.name)}</b><small>${esc(l.company)}</small></span>${statusBadge(l.status)}</a>`).join("") +
      `<button class="sr-all" id="srAll">See all results in Leads <i class="fa-solid fa-arrow-right"></i></button>`
    : `<p class="sr-empty">No leads found for "${esc(q)}"</p>`;
  box.classList.add("show");
}

/* =========================================================================
   EVENT LISTENERS (set up once)
   ========================================================================= */
function bindEvents() {
  // Fill filter dropdowns
  $("#filterStatus").innerHTML += STATUSES.map(s => `<option value="${s.key}">${s.label}</option>`).join("");
  $("#filterSource").innerHTML += SOURCES.map(s => `<option>${s}</option>`).join("");
  $("#fSource").innerHTML = SOURCES.map(s => `<option>${s}</option>`).join("");
  $("#bulkStatus").innerHTML += STATUSES.filter(s => s.key !== "converted").map(s => `<option value="${s.key}">${s.label}</option>`).join("");
  const ownerOpts = () => db.users.map(u => `<option value="${u.id}">${esc(u.name)}</option>`).join("");
  $("#filterOwner").innerHTML += ownerOpts();
  $("#kanbanOwner").innerHTML += ownerOpts();

  // One click handler for every [data-action] button in the app
  document.addEventListener("click", e => {
    const btn = e.target.closest("[data-action]");
    if (btn) {
      const id = Number(btn.dataset.id);
      const action = btn.dataset.action;
      const lead = leadById(id);
      const fu = db.followups.find(f => f.id === id);
      switch (action) {
        case "view-lead": location.hash = `#lead/${id}`; break;
        case "edit-lead": location.hash = `#edit-lead/${id}`; break;
        case "delete-lead": deleteLead(lead, () => { if (location.hash.startsWith("#lead/")) location.hash = "#leads"; else route(); }); break;
        case "convert": openConvertModal(lead); break;
        case "reopen": changeStatus(lead, "contacted"); break;
        case "email": openMessageModal(lead, "Email"); break;
        case "sms": openMessageModal(lead, "SMS"); break;
        case "call": openCallModal(lead); break;
        case "add-followup": openFollowupModal(lead); break;
        case "fu-done": if (fu) completeFollowup(fu); break;
        case "fu-undo": if (fu) { fu.status = "pending"; toast("Follow-up reopened", "info"); refresh(); } break;
        case "fu-edit": if (fu) openFollowupModal(leadById(fu.lead_id), fu); break;
        case "fu-delete":
          if (fu) confirmDialog({ title: "Delete follow-up?", message: `${esc(fu.type)} on ${fmtDate(fu.date)} will be removed.` }, () => {
            db.followups = db.followups.filter(f => f.id !== fu.id);
            toast("Follow-up deleted");
            refresh();
          });
          break;
      }
      return;
    }

    // Close modal (X button, Cancel button, or click on the dark backdrop)
    if (e.target.closest("[data-close-modal]") || e.target.id === "modal") {
      closeModal();
      if (modalCancelHandler) { const fn = modalCancelHandler; modalCancelHandler = null; fn(); }
      return;
    }

    // Click a table row -> open the lead
    const row = e.target.closest("tr[data-row]");
    if (row && !e.target.closest("input, select, button, a")) location.hash = `#lead/${row.dataset.row}`;

    // Dashboard pipeline chips filter the lead list
    const chip = e.target.closest("[data-filter-status]");
    if (chip) { $("#filterStatus").value = chip.dataset.filterStatus; state.leadPage = 1; }

    // Close dropdowns when clicking elsewhere
    if (!e.target.closest(".notif-wrap")) $("#notifMenu").classList.remove("show");
    if (!e.target.closest(".global-search")) $("#searchResults").classList.remove("show");
  });

  // Status <select> anywhere (lead table, detail page, kanban card)
  document.addEventListener("change", e => {
    const sel = e.target.closest("[data-status-select]");
    if (!sel) return;
    const lead = leadById(sel.dataset.statusSelect);
    changeStatus(lead, sel.value, () => route());
  });

  // Escape closes the modal / menus
  document.addEventListener("keydown", e => {
    if (e.key !== "Escape") return;
    if (!$("#modal").classList.contains("hidden")) {
      closeModal();
      if (modalCancelHandler) { const fn = modalCancelHandler; modalCancelHandler = null; fn(); }
    }
    $("#notifMenu").classList.remove("show");
    $("#searchResults").classList.remove("show");
    closeSidebar();
  });

  // Lead list filters
  const rerenderLeads = () => { state.leadPage = 1; renderLeads(); };
  $("#leadSearch").addEventListener("input", debounce(rerenderLeads, 150));
  ["#filterStatus", "#filterSource", "#filterOwner", "#filterScore"].forEach(s => $(s).addEventListener("change", rerenderLeads));
  $("#clearFilters").addEventListener("click", () => {
    $("#leadSearch").value = "";
    ["#filterStatus", "#filterSource", "#filterOwner", "#filterScore"].forEach(s => ($(s).value = ""));
    rerenderLeads();
  });
  $("#statusPills").addEventListener("click", e => {
    const p = e.target.closest("[data-pill]");
    if (p) { $("#filterStatus").value = p.dataset.pill; rerenderLeads(); }
  });
  $("#leadTable thead").addEventListener("click", e => {
    const th = e.target.closest("th.sortable");
    if (!th) return;
    const key = th.dataset.sort;
    state.leadSort = { key, dir: state.leadSort.key === key && state.leadSort.dir === "asc" ? "desc" : "asc" };
    renderLeads();
  });
  $("#pager").addEventListener("click", e => {
    const b = e.target.closest("[data-page-go]");
    if (b && !b.disabled) { state.leadPage = Number(b.dataset.pageGo); renderLeads(); }
  });
  $("#exportLeads").addEventListener("click", () => exportLeadsCSV(getFilteredLeads()));

  // Row checkboxes + bulk actions
  $("#leadTbody").addEventListener("change", e => {
    const cb = e.target.closest("[data-check]");
    if (!cb) return;
    const id = Number(cb.dataset.check);
    cb.checked ? state.selected.add(id) : state.selected.delete(id);
    renderLeads();
  });
  $("#checkAll").addEventListener("change", e => {
    $$("[data-check]").forEach(cb => {
      const id = Number(cb.dataset.check);
      e.target.checked ? state.selected.add(id) : state.selected.delete(id);
    });
    renderLeads();
  });
  $("#bulkStatus").addEventListener("change", e => {
    const st = e.target.value;
    if (!st) return;
    let n = 0;
    state.selected.forEach(id => {
      const l = leadById(id);
      if (l && l.status !== st && l.status !== "converted") {
        logActivity(l.id, "status", `Status changed from ${statusInfo(l.status).label} to ${statusInfo(st).label} (bulk update)`);
        l.status = st;
        if (st === "lost") l.lost_reason = l.lost_reason || "Not a fit";
        l.updated_at = todayISO();
        n++;
      }
    });
    e.target.value = "";
    state.selected.clear();
    toast(`${n} lead${n === 1 ? "" : "s"} moved to ${statusInfo(st).label}`);
    refresh();
  });
  $("#bulkDelete").addEventListener("click", () => {
    const n = state.selected.size;
    confirmDialog({ title: `Delete ${n} lead${n === 1 ? "" : "s"}?`, message: "Their follow-ups and activity history will also be removed." }, () => {
      const ids = state.selected;
      db.leads = db.leads.filter(l => !ids.has(l.id));
      db.followups = db.followups.filter(f => !ids.has(f.lead_id));
      db.activities = db.activities.filter(a => !ids.has(a.lead_id));
      db.customers = db.customers.filter(c => !ids.has(c.lead_id));
      db.messages = db.messages.filter(m => !ids.has(m.lead_id));
      state.selected = new Set();
      toast(`${n} lead${n === 1 ? "" : "s"} deleted`);
      refresh();
    });
  });

  // Add / edit lead form
  $("#leadForm").addEventListener("submit", saveLeadForm);
  $("#leadForm").addEventListener("input", e => {
    const f = e.target.closest(".field.invalid");
    if (f) { f.classList.remove("invalid"); f.querySelector(".err").textContent = ""; }
  });
  $("#cancelLead").addEventListener("click", () => history.length > 1 ? history.back() : (location.hash = "#leads"));

  // Kanban
  bindKanbanDrag();
  $("#kanbanSearch").addEventListener("input", debounce(renderKanban, 150));
  $("#kanbanOwner").addEventListener("change", renderKanban);

  // Follow-ups
  $("#followForm").addEventListener("submit", e => {
    e.preventDefault();
    const lead = leadById($("#fuLead").value);
    const date = $("#fuDate").value;
    if (!lead) { $("#fuError").textContent = "Please choose a lead."; return; }
    if (!date) { $("#fuError").textContent = "Please choose a date."; return; }
    if (date < todayISO()) { $("#fuError").textContent = "The date can't be in the past."; return; }
    $("#fuError").textContent = "";
    addFollowup(lead, { date, time: $("#fuTime").value || "11:00", type: $("#fuType").value, notes: $("#fuNotes").value.trim() });
    $("#fuNotes").value = "";
    $("#fuLead").value = "";
    state.calDay = null;
    state.fuTab = "upcoming";
    toast(`Follow-up with ${lead.name} scheduled for ${relativeDay(date).toLowerCase()}`);
    refresh();
  });
  $("#fuTabs").addEventListener("click", e => {
    const b = e.target.closest("[data-fu]");
    if (b) { state.fuTab = b.dataset.fu; state.calDay = null; renderFollowups(); }
  });
  $("#calPrev").addEventListener("click", () => { state.calMonth = new Date(state.calMonth.getFullYear(), state.calMonth.getMonth() - 1, 1); renderCalendar(); });
  $("#calNext").addEventListener("click", () => { state.calMonth = new Date(state.calMonth.getFullYear(), state.calMonth.getMonth() + 1, 1); renderCalendar(); });
  $("#calendar").addEventListener("click", e => {
    const d = e.target.closest("[data-cal]");
    if (!d) return;
    state.calDay = state.calDay === d.dataset.cal ? null : d.dataset.cal;
    $("#fuDate").value = d.dataset.cal >= todayISO() ? d.dataset.cal : $("#fuDate").value;
    renderFollowups();
  });

  // Customers
  $("#customerSearch").addEventListener("input", debounce(renderCustomers, 150));
  $("#exportCustomers").addEventListener("click", () => {
    const rows = [["Customer", "Email", "Phone", "Company", "Plan", "Deal value (INR)", "Source", "Lead created", "Converted on", "Days to close"]];
    customerRows().forEach(({ c, l }) => rows.push([l.name, l.email, l.phone, l.company, c.plan, c.deal_value, l.source, l.created_at, c.converted_at, daysBetween(l.created_at, c.converted_at)]));
    downloadCSV(`customers-${todayISO()}.csv`, rows);
    toast("Customers exported");
  });

  // Reports
  $("#rangeTabs").addEventListener("click", e => {
    const b = e.target.closest("[data-range]");
    if (b) { state.reportRange = b.dataset.range; renderReports(); }
  });
  $("#exportReport").addEventListener("click", exportReportCSV);
  $("#printReport").addEventListener("click", () => window.print());

  // Profile
  $("#profileForm").addEventListener("submit", e => {
    e.preventDefault();
    const name = $("#pName").value.trim();
    if (name.length < 2) { toast("Please enter your name", "error"); return; }
    state.user = Auth.updateProfile({ name, phone: $("#pPhone").value.trim(), role: $("#pRole").value, target: Number($("#pTarget").value) || 0, city: $("#pCity").value.trim() });
    toast("Profile saved");
    refresh();
  });
  $("#passwordForm").addEventListener("submit", e => {
    e.preventDefault();
    const err = Auth.changePassword($("#pwOld").value, $("#pwNew").value, $("#pwConfirm").value);
    $("#pwError").textContent = err;
    if (!err) { e.target.reset(); toast("Password updated"); }
  });
  $("#darkSwitch").addEventListener("change", e => setTheme(e.target.checked ? "dark" : "light"));
  $("#resetData").addEventListener("click", () => confirmDialog({
    title: "Reset demo data?", message: "All leads, follow-ups and activity will be replaced with the original sample data. Accounts are kept.", okText: "Reset"
  }, () => { resetData(); state.selected.clear(); toast("Demo data restored"); refresh(); }));
  $("#backupData").addEventListener("click", () => {
    const copy = { ...db, users: db.users.map(({ password, salt, ...rest }) => rest) };  // leave out password hashes
    downloadFile(`leadmanager-backup-${todayISO()}.json`, JSON.stringify(copy, null, 2), "application/json");
  });

  // Top bar
  $("#menuBtn").addEventListener("click", openSidebar);
  $("#sidebarBackdrop").addEventListener("click", closeSidebar);
  $("#logoutBtn").addEventListener("click", () => confirmDialog({ title: "Sign out?", message: "You can sign back in any time.", okText: "Sign out", danger: false }, Auth.logout));
  $("#themeBtn").addEventListener("click", () => setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark"));
  $("#notifBtn").addEventListener("click", () => $("#notifMenu").classList.toggle("show"));
  $("#notifMenu").addEventListener("click", e => { if (e.target.closest("a")) $("#notifMenu").classList.remove("show"); });
  $("#globalSearch").addEventListener("input", debounce(renderSearchResults, 120));
  $("#globalSearch").addEventListener("focus", renderSearchResults);
  const searchAll = () => {
    $("#leadSearch").value = $("#globalSearch").value.trim();
    $("#globalSearch").value = "";
    $("#searchResults").classList.remove("show");
    state.leadPage = 1;
    if (location.hash === "#leads") renderLeads(); else location.hash = "#leads";
  };
  $("#globalSearch").addEventListener("keydown", e => { if (e.key === "Enter") searchAll(); });
  $("#searchResults").addEventListener("click", e => {
    if (e.target.closest("#srAll")) searchAll();
    else if (e.target.closest("a")) { $("#globalSearch").value = ""; $("#searchResults").classList.remove("show"); }
  });

  window.addEventListener("hashchange", route);
}

/* =========================================================================
   START
   ========================================================================= */
function startApp(user) {
  state.user = user;
  updateBadges();
  route();
}

document.addEventListener("DOMContentLoaded", async () => {
  setTheme(storage.get("leadmanager_theme") || (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
  await loadData();          // loadData may also be asynchronous (e.g. a remote data source)
  bindEvents();
  Auth.init(startApp);
});
