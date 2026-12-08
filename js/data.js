/* =========================================================================
   data.js - all application data lives here (no database needed)

   Leads, follow-ups, activities, customers and users are kept in
   JavaScript arrays inside one object called `db`. Every change is saved
   to the browser's localStorage, so the data is still there after a
   page refresh. "Reset demo data" puts the sample data back.

   Sample dates are calculated relative to today (daysAgo / daysFromNow)
   so the demo always shows fresh follow-ups and recent activity.
   ========================================================================= */
"use strict";

/* ---------- Fixed lists ---------- */

// The five lead statuses from the task brief, in pipeline order
const STATUSES = [
  { key: "new",       label: "New",       icon: "fa-thumbtack",     color: "#64748B", hint: "Recently added leads" },
  { key: "contacted", label: "Contacted", icon: "fa-phone",         color: "#F59E0B", hint: "Initial contact made" },
  { key: "qualified", label: "Qualified", icon: "fa-magnifying-glass-dollar", color: "#3B82F6", hint: "Qualified for sales" },
  { key: "lost",      label: "Lost",      icon: "fa-xmark",         color: "#EF4444", hint: "Lost to competition" },
  { key: "converted", label: "Converted", icon: "fa-square-check",  color: "#059669", hint: "Converted to customer" }
];
const statusInfo = key => STATUSES.find(s => s.key === key) || STATUSES[0];

const SOURCES = ["Website", "Social Media", "Referral", "Email Campaign", "Cold Call", "Trade Show", "Google Ads"];
const SOURCE_COLORS = {
  "Website": "#059669", "Social Media": "#8B5CF6", "Referral": "#F59E0B", "Email Campaign": "#0EA5E9",
  "Cold Call": "#64748B", "Trade Show": "#EC4899", "Google Ads": "#EF4444"
};
const LOST_REASONS = ["Chose a competitor", "Budget too low", "No response", "Not the right time", "Not a fit"];

// Message templates for the email / SMS simulation
// {{name}}, {{company}}, {{agent}} and {{plan}} are replaced before "sending"
const EMAIL_TEMPLATES = [
  { id: "intro", name: "Introduction", channel: "Email", subject: "Nice to meet you, {{name}}",
    body: "Hi {{name}},\n\nThank you for your interest in our {{plan}}. I'd love to understand what {{company}} is looking for and show you how we can help.\n\nWould a 20 minute call this week work for you?\n\nBest regards,\n{{agent}}" },
  { id: "followup", name: "Follow-up", channel: "Email", subject: "Following up on our conversation",
    body: "Hi {{name}},\n\nJust following up on our last conversation about the {{plan}} for {{company}}. Do you have any questions I can answer?\n\nRegards,\n{{agent}}" },
  { id: "proposal", name: "Proposal sent", channel: "Email", subject: "Proposal for {{company}}",
    body: "Hi {{name}},\n\nAs discussed, please find our proposal for the {{plan}} attached. It covers pricing, onboarding and support.\n\nHappy to walk you through it whenever convenient.\n\nThanks,\n{{agent}}" },
  { id: "welcome", name: "Welcome customer", channel: "Email", subject: "Welcome aboard, {{company}}!",
    body: "Hi {{name}},\n\nWelcome aboard! We're excited to have {{company}} with us. Your onboarding specialist will reach out within one working day.\n\nCheers,\n{{agent}}" },
  { id: "sms-reminder", name: "Meeting reminder", channel: "SMS", subject: "",
    body: "Hi {{name}}, this is {{agent}}. Reminder about our call today. Reply YES to confirm or suggest another time." },
  { id: "sms-thanks", name: "Thank you", channel: "SMS", subject: "",
    body: "Hi {{name}}, thanks for your time today! I'll send over the details for {{company}} shortly. - {{agent}}" }
];

/* ---------- Sample users (simulated login) ---------- */
// Passwords are stored as a salted hash (hashPassword in utils.js), never as plain text.
// Demo logins: admin@leadmanager.com / admin123, arjun@leadmanager.com / sales123
function seedUsers() {
  const users = [
    { id: 1, name: "Priya Sharma", email: "admin@leadmanager.com", password: "admin123", role: "Sales Manager", phone: "+91 98400 11223", city: "Chennai", target: 1500000, joined: daysAgo(400) },
    { id: 2, name: "Arjun Mehta", email: "arjun@leadmanager.com", password: "sales123", role: "Sales Executive", phone: "+91 98765 43210", city: "Bengaluru", target: 800000, joined: daysAgo(260) },
    { id: 3, name: "Kavya Nair", email: "kavya@leadmanager.com", password: "sales123", role: "Sales Executive", phone: "+91 99620 55443", city: "Kochi", target: 800000, joined: daysAgo(190) },
    { id: 4, name: "Rahul Verma", email: "rahul@leadmanager.com", password: "sales123", role: "Business Development", phone: "+91 98111 22334", city: "Pune", target: 600000, joined: daysAgo(120) }
  ];
  users.forEach(u => {
    u.salt = makeSalt();
    u.password = hashPassword(u.password, u.salt);
  });
  return users;
}

/* ---------- Sample leads ---------- */
// Each lead: id, name, email, phone, company, source, status, notes, created_at
// (the fields from the task brief) plus value, owner, title, city,
// interest, priority, lost_reason and updated_at.
function seedLeads() {
  const leads = [
    // The two sample leads exactly as shown in the task brief
    { id: 1, name: "John Smith", email: "john@company.com", phone: "+1 555-0101", company: "Tech Solutions Inc.", source: "Website", status: "new", notes: "Interested in enterprise plan", created_at: daysAgo(1) },
    { id: 2, name: "Sarah Johnson", email: "sarah@design.com", phone: "+1 555-0102", company: "Creative Design Agency", source: "Social Media", status: "contacted", notes: "Sent proposal on 20th", created_at: daysAgo(4) }
  ];

  // The rest are written as short rows to keep this file readable:
  // [name, email, phone, company, source, status, notes, createdDaysAgo, value, owner, title, city, interest, priority, lostReason]
  const rows = [
    ["Ananya Iyer", "ananya@brightpath.in", "+91 98401 22331", "BrightPath Learning", "Referral", "qualified", "Wants 120 seats for their teachers. Decision by month end.", 18, 480000, 2, "Head of Operations", "Chennai", "Business plan", "high"],
    ["Vikram Singh", "vikram@swiftlogix.com", "+91 98110 44556", "SwiftLogix", "Trade Show", "converted", "Met at the Logistics Expo. Signed annual contract.", 64, 920000, 1, "CEO", "Delhi", "Enterprise plan", "high"],
    ["Meera Krishnan", "meera@greenleaf.co", "+91 99400 12890", "GreenLeaf Organics", "Website", "contacted", "Filled the pricing form. Asked about WhatsApp integration.", 6, 150000, 3, "Founder", "Coimbatore", "Starter plan", "medium"],
    ["Rohan Kapoor", "rohan@urbannest.in", "+91 98200 77881", "UrbanNest Realty", "Google Ads", "new", "Clicked the real estate campaign ad.", 2, 260000, 4, "Sales Director", "Mumbai", "Business plan", "medium"],
    ["Fatima Shaikh", "fatima@medicare-plus.in", "+91 97690 33221", "MediCare Plus Clinics", "Referral", "qualified", "Referred by SwiftLogix. 8 clinic branches.", 25, 750000, 1, "COO", "Hyderabad", "Enterprise plan", "high"],
    ["David Thomas", "david@coastalfoods.com", "+91 94470 66554", "Coastal Foods", "Email Campaign", "lost", "Went with a cheaper local vendor.", 72, 180000, 3, "Purchase Manager", "Kochi", "Starter plan", "low", "Budget too low"],
    ["Sneha Reddy", "sneha@pixelcraft.studio", "+91 90000 45612", "PixelCraft Studio", "Website", "converted", "Small agency, quick decision. Paid upfront for 1 year.", 41, 120000, 2, "Creative Director", "Hyderabad", "Starter plan", "medium"],
    ["Karthik Rajan", "karthik@finedge.in", "+91 98840 99812", "FinEdge Advisors", "Cold Call", "contacted", "Asked to call back after their audit.", 15, 300000, 2, "Partner", "Chennai", "Business plan", "medium"],
    ["Emily Carter", "emily@northwind.io", "+44 20 7946 0958", "Northwind Analytics", "Website", "qualified", "UK team. Needs data export and SSO.", 33, 640000, 1, "VP Sales", "London", "Enterprise plan", "high"],
    ["Aditya Joshi", "aditya@buildright.in", "+91 98220 31415", "BuildRight Constructions", "Trade Show", "lost", "Project put on hold for this financial year.", 95, 560000, 4, "Project Head", "Pune", "Business plan", "medium", "Not the right time"],
    ["Pooja Desai", "pooja@stylehive.in", "+91 99870 24680", "StyleHive Fashion", "Social Media", "new", "DM on Instagram asking for a demo.", 0, 90000, 3, "Owner", "Ahmedabad", "Starter plan", "low"],
    ["Mohammed Irfan", "irfan@cloudnine.tech", "+91 98450 13579", "CloudNine Tech", "Referral", "converted", "Upgrade from a trial. Strong champion in IT team.", 120, 850000, 1, "CTO", "Bengaluru", "Enterprise plan", "high"],
    ["Lakshmi Narayanan", "lakshmi@templetours.in", "+91 94440 86420", "Temple Tours & Travels", "Cold Call", "new", "Runs 3 travel offices. Interested but busy season.", 3, 75000, 2, "Managing Partner", "Madurai", "Starter plan", "low"],
    ["Nikhil Bansal", "nikhil@quickcart.in", "+91 98100 97531", "QuickCart", "Google Ads", "contacted", "E-commerce startup. Comparing 3 CRMs.", 9, 220000, 4, "Growth Lead", "Gurugram", "Business plan", "medium"],
    ["Divya Menon", "divya@learnsphere.edu", "+91 97450 11122", "LearnSphere Academy", "Email Campaign", "qualified", "Budget approved. Waiting on final demo with directors.", 21, 340000, 3, "Director", "Thiruvananthapuram", "Business plan", "high"],
    ["Arun Prakash", "arun@agrotech.in", "+91 94430 55667", "AgroTech Farms", "Trade Show", "converted", "Signed after pilot with 2 farms.", 150, 410000, 2, "Operations Manager", "Salem", "Business plan", "medium"],
    ["Riya Malhotra", "riya@glowskin.in", "+91 98990 22446", "GlowSkin Clinics", "Website", "lost", "No reply after 4 follow-ups.", 58, 200000, 4, "Marketing Head", "Chandigarh", "Starter plan", "low", "No response"],
    ["Suresh Kumar", "suresh@primemotors.in", "+91 98410 66778", "Prime Motors", "Referral", "contacted", "Car dealership group. Wants lead routing for showrooms.", 11, 520000, 1, "General Manager", "Chennai", "Enterprise plan", "high"],
    ["Harini Subramanian", "harini@tasteofsouth.in", "+91 99520 33445", "Taste of South", "Social Media", "new", "Restaurant chain, 5 outlets.", 5, 110000, 3, "Owner", "Chennai", "Starter plan", "medium"],
    ["James Wilson", "james@bluepeak.com", "+1 555-0147", "BluePeak Software", "Email Campaign", "converted", "Converted after proposal and security review.", 88, 1200000, 1, "Head of Revenue", "Austin", "Enterprise plan", "high"],
    ["Neha Gupta", "neha@printpro.in", "+91 98300 44112", "PrintPro Services", "Cold Call", "lost", "Chose a competitor with a free tier.", 45, 95000, 2, "Proprietor", "Kolkata", "Starter plan", "low", "Chose a competitor"],
    ["Sanjay Patil", "sanjay@eduwise.in", "+91 98500 77654", "EduWise Coaching", "Google Ads", "qualified", "Needs student enquiry tracking for 4 centres.", 13, 280000, 4, "Founder", "Nagpur", "Business plan", "medium"],
    ["Anjali Rao", "anjali@homecraft.in", "+91 99000 31313", "HomeCraft Interiors", "Website", "contacted", "Asked for pricing in INR and GST invoice.", 7, 165000, 3, "Design Lead", "Mysuru", "Starter plan", "medium"],
    ["Gautam Sen", "gautam@trustbank.co.in", "+91 98310 90876", "TrustBank Finance", "Trade Show", "new", "Large opportunity. Needs compliance documents.", 1, 1500000, 1, "Regional Head", "Kolkata", "Custom solution", "high"],
    ["Ishaan Chopra", "ishaan@fitzone.in", "+91 98880 12121", "FitZone Gyms", "Google Ads", "converted", "Converted after free trial month.", 30, 140000, 3, "Owner", "Jaipur", "Starter plan", "medium"]
  ];

  rows.forEach((r, i) => {
    leads.push({
      id: i + 3, name: r[0], email: r[1], phone: r[2], company: r[3], source: r[4], status: r[5],
      notes: r[6], created_at: daysAgo(r[7]), value: r[8], owner: r[9], title: r[10], city: r[11],
      interest: r[12], priority: r[13], lost_reason: r[14] || ""
    });
  });

  // Extra details for the two brief samples
  Object.assign(leads[0], { value: 600000, owner: 1, title: "IT Manager", city: "New York", interest: "Enterprise plan", priority: "high", lost_reason: "" });
  Object.assign(leads[1], { value: 180000, owner: 2, title: "Studio Head", city: "San Francisco", interest: "Business plan", priority: "medium", lost_reason: "" });

  leads.forEach(l => { l.updated_at = l.created_at; });
  return leads;
}

/* ---------- Sample follow-ups ---------- */
// Follow-up: id, lead_id, date, time, type, notes, status ("pending" or "done")
function seedFollowups() {
  const f = [
    [3, -2, "10:30", "Call", "Confirm seat count and send revised quote", "pending"],
    [10, -1, "15:00", "Call", "Call back after the audit", "pending"],
    [5, 0, "11:00", "Demo", "Show WhatsApp integration", "pending"],
    [20, 0, "16:30", "Meeting", "Showroom visit with GM", "pending"],
    [2, 1, "12:00", "Email", "Share case study and pricing", "pending"],
    [7, 2, "14:00", "Meeting", "Meet COO at Hyderabad office", "pending"],
    [17, 3, "11:30", "Demo", "Final demo with directors", "pending"],
    [11, 4, "10:00", "Call", "Answer SSO and data export questions", "pending"],
    [16, 6, "17:00", "Call", "Check comparison results", "pending"],
    [24, 8, "12:30", "Meeting", "Centre visit in Nagpur", "pending"],
    [13, 9, "15:30", "WhatsApp", "Send demo video", "pending"],
    [26, 12, "11:00", "Call", "Intro call with regional head", "pending"],
    [3, -6, "11:00", "Call", "First discovery call", "done"],
    [4, -50, "10:00", "Meeting", "Contract signing", "done"],
    [9, -30, "13:00", "Call", "Onboarding check-in", "done"],
    [25, -10, "16:00", "Email", "Send GST invoice sample", "done"]
  ];
  return f.map((x, i) => ({ id: i + 1, lead_id: x[0], date: daysFromNow(x[1]), time: x[2], type: x[3], notes: x[4], status: x[5] }));
}

/* ---------- Sample activity history ---------- */
// Activity: id, lead_id, type, date, notes
// Types: created, status, note, call, email, sms, meeting, followup, converted
function seedActivities(leads, users) {
  const acts = [];
  let id = 1;
  const add = (lead_id, type, date, notes, user = 1) => acts.push({ id: id++, lead_id, type, date, notes, user });
  const at = (iso, hour) => `${iso}T${String(hour).padStart(2, "0")}:15:00`;

  leads.forEach(l => {
    const owner = l.owner || 1;
    const created = l.created_at;
    add(l.id, "created", at(created, 10), `Lead created from ${l.source}`, owner);
    const age = daysBetween(created, todayISO());
    const step = d => toISODate(new Date(parseDate(created).getTime() + d * 86400000));

    if (["contacted", "qualified", "converted", "lost"].includes(l.status)) {
      add(l.id, "call", at(step(Math.min(1, age)), 12), "Intro call - discussed needs and budget", owner);
      add(l.id, "status", at(step(Math.min(1, age)), 12), "Status changed from New to Contacted", owner);
    }
    if (["qualified", "converted"].includes(l.status)) {
      add(l.id, "email", at(step(Math.min(3, age)), 11), "Sent product brochure and pricing", owner);
      add(l.id, "status", at(step(Math.min(5, age)), 15), "Status changed from Contacted to Qualified", owner);
    }
    if (l.status === "converted") {
      add(l.id, "meeting", at(step(Math.min(12, age)), 14), "Proposal walkthrough with decision makers", owner);
      add(l.id, "converted", at(step(Math.min(18, age)), 17), `Converted to customer - ${l.interest}`, owner);
    }
    if (l.status === "lost") {
      add(l.id, "status", at(step(Math.min(14, age)), 16), `Marked as Lost - ${l.lost_reason}`, owner);
    }
  });

  // A few hand-written notes so the timeline looks real
  add(3, "note", at(daysAgo(6), 18), "Ananya mentioned they currently track leads in Excel.", 2);
  add(5, "sms", at(daysAgo(2), 9), "SMS sent: shared demo link", 3);
  add(20, "note", at(daysAgo(1), 13), "GM wants separate pipelines per showroom.", 1);
  add(2, "note", at(daysAgo(3), 17), "Sarah prefers email over calls.", 2);
  return acts;
}

/* ---------- Sample customers (converted leads) ---------- */
function seedCustomers(leads) {
  return leads
    .filter(l => l.status === "converted")
    .map((l, i) => {
      const age = daysBetween(l.created_at, todayISO());
      const convertedOn = toISODate(new Date(parseDate(l.created_at).getTime() + Math.min(18, age) * 86400000));
      l.converted_at = convertedOn;
      return { id: i + 1, lead_id: l.id, plan: l.interest, deal_value: l.value, converted_at: convertedOn, converted_by: l.owner, notes: "" };
    });
}

/* =========================================================================
   STORAGE - load, save and reset
   ========================================================================= */
const STORE_KEY = "leadmanager_db_v1";

// localStorage can be blocked (private mode, sandboxed previews).
// In that case we keep the data in memory only, so the app still works.
const storage = (() => {
  const memory = {};
  let ok = true;
  try { localStorage.setItem("__lm_test", "1"); localStorage.removeItem("__lm_test"); } catch (e) { ok = false; }
  return {
    persistent: ok,
    get: k => (ok ? localStorage.getItem(k) : memory[k] ?? null),
    set: (k, v) => { if (ok) { try { localStorage.setItem(k, v); } catch (e) { memory[k] = v; } } else memory[k] = v; },
    remove: k => (ok ? localStorage.removeItem(k) : delete memory[k])
  };
})();

// Build a brand new copy of the sample data
function createSeedData() {
  const users = seedUsers();
  const leads = seedLeads();
  const customers = seedCustomers(leads);
  return {
    version: 1,
    users,                                   // user data (simulated login)
    leads,                                   // let leads = [...]
    followups: seedFollowups(),              // let followups = [...]
    activities: seedActivities(leads, users),// activity history
    customers,                               // converted leads
    messages: []                             // simulated emails / SMS
  };
}

// The single object that holds everything
let db = null;

function loadData() {
  const saved = storage.get(STORE_KEY);
  if (saved) {
    try { db = JSON.parse(saved); } catch (e) { db = null; }
  }
  if (!db || !Array.isArray(db.leads)) {
    db = createSeedData();
    saveData();
  }
  return db;
}

function saveData() {
  storage.set(STORE_KEY, JSON.stringify(db));
}

function resetData() {
  const keepUsers = db.users;                // keep accounts people registered
  db = createSeedData();
  db.users = keepUsers;
  saveData();
}

// Next free id for an array of objects
function nextId(list) {
  return list.reduce((max, item) => Math.max(max, item.id), 0) + 1;
}
