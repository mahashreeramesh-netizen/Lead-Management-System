# Lead Manager – Lead Management System (CRM)

Lead Manager is a lead management web app for sales teams, built with **HTML5, CSS3 and vanilla JavaScript**. It lets you capture leads, track them through a sales pipeline (New → Contacted → Qualified → Converted / Lost), schedule follow-ups, convert leads into customers and analyse where your best leads come from. There is no backend and no database: all data is kept in JavaScript arrays and saved in the browser with `localStorage`.

| | |
|---|---|
| **Task ID** | WD-CRM-002 |
| **Student code** | DAS-CRM-002 |
| **Domain** | CRM – Lead Management (Sales & Marketing) |
| **Company** | Data Alcott Systems |
| **Internship** | Free Web Development Internship Online |
| **Task link** | https://www.freeinternships.in/blog/ |
| **Live website** | https://mahashreeramesh-netizen.github.io/Lead-Management-System/ |
| **Demo video (YouTube)** | _add your YouTube link here_ |
| **Database** | Not required (JavaScript + localStorage) |

---

## Project Overview

A Lead Management System helps a sales team make sure no enquiry is forgotten. Every lead is stored with its contact details, source, deal value and owner, gets a status in the pipeline, and builds up a history of calls, emails, notes and follow-ups. When a deal is won the lead is converted to a customer with one click, and the reports show which sources and team members convert best.

**Demo accounts**

| Role | Email | Password |
|---|---|---|
| Sales Manager | admin@leadmanager.com | admin123 |
| Sales Executive | arjun@leadmanager.com | sales123 |

You can also create your own account from the **Create account** tab.

## Features

### Core features
- **Dashboard with statistics** – total leads, open pipeline value, conversion rate, follow-ups due today, pipeline funnel, leads by status (donut chart), new leads per week (line chart), conversion rate by source, upcoming follow-ups, recent activity and the hottest open leads.
- **Add / Edit / Delete leads** – full form with validation (required fields, email and phone format, duplicate email check), edit any lead, delete with a confirmation dialog. Bulk status change and bulk delete from the table.
- **Lead search & filter** – search by name, company, email, phone or city; filter by status, source, owner and lead score; click any column to sort; pagination; quick status pills with counts; a global search box in the top bar.
- **Lead detail view** – profile, contact info, pipeline progress stepper, lead score, notes, follow-ups, complete activity history and messages sent.
- **Kanban board** – one column per status (New, Contacted, Qualified, Lost, Converted) with count and total value. Drag and drop a card to change its status (on phones, use the "Move to" menu on each card).
- **Follow-up scheduling** – schedule calls, emails, meetings, WhatsApp messages or demos; Upcoming / Overdue / Completed tabs; month calendar with coloured dots; mark as done, reschedule or delete; overdue reminders in the bell menu.
- **Lead conversion to customer** – one click opens a short confirmation (plan sold, final deal value, close date). The lead becomes a customer, appears on the Customers page and pending follow-ups are closed.
- **User login / register (simulated)** – sign in, create an account, "keep me signed in", sign out, edit your profile, change your password, see the team list. Passwords are stored as a salted hash, never as plain text.

### Bonus features
- **Data visualization** – donut, line, grouped bar and horizontal bar charts drawn with SVG/CSS (no chart library).
- **Lead source tracking** – every lead has a source; the Reports page compares leads, conversions, lost leads, conversion rate and revenue per source.
- **Activity timeline** – every status change, call, email, SMS, note and follow-up is logged with time and user; filter the timeline by type.
- **Email / SMS simulation** – message templates (Introduction, Follow-up, Proposal, Welcome, Meeting reminder, Thank you) filled in with the lead's name, company and plan; "sending" saves the message to the lead's history.
- **Export leads (CSV)** – export the filtered lead list, customers or the full report to a CSV file that opens in Excel. A full JSON backup is also available.
- **Lead scoring** – a 0–99 score based on pipeline stage, source, deal size, priority and engagement, shown as Hot / Warm / Cold.
- **Dark mode toggle** – remembered between visits.
- Fully responsive with a hamburger menu, print-friendly reports (Print / Save as PDF), keyboard support (Esc closes dialogs) and reduced-motion support.

## Screenshots

| Login | Dashboard |
|---|---|
| ![Login](assets/screenshots/01-login.png) | ![Dashboard](assets/screenshots/02-dashboard.png) |

| Lead List | Add Lead |
|---|---|
| ![Lead List](assets/screenshots/03-lead-list.png) | ![Add Lead](assets/screenshots/04-add-lead.png) |

| Lead Detail | Kanban Board |
|---|---|
| ![Lead Detail](assets/screenshots/05-lead-detail.png) | ![Kanban Board](assets/screenshots/06-kanban-board.png) |

| Convert to Customer | Follow-ups |
|---|---|
| ![Convert](assets/screenshots/07-convert-to-customer.png) | ![Follow-ups](assets/screenshots/08-follow-ups.png) |

| Customers | Reports |
|---|---|
| ![Customers](assets/screenshots/09-customers.png) | ![Reports](assets/screenshots/10-reports.png) |

| Email Simulation | Profile & Team |
|---|---|
| ![Email](assets/screenshots/11-email-simulation.png) | ![Profile](assets/screenshots/12-profile-and-team.png) |

| Dark Mode | Mobile View |
|---|---|
| ![Dark mode](assets/screenshots/13-dark-mode.png) | ![Mobile](assets/screenshots/14-mobile-dashboard.png) ![Mobile leads](assets/screenshots/15-mobile-lead-list.png) |

## Technologies Used

| Technology | Used for |
|---|---|
| HTML5 | Page structure, semantic sections, forms |
| CSS3 | Layout (Grid / Flexbox), CSS variables, dark mode, animations, media queries, print styles |
| JavaScript (ES6+) | Routing, CRUD, filtering and sorting, drag and drop, charts, lead scoring, localStorage |
| SVG | Charts (donut, line, bar) and the favicon |
| Font Awesome 6.5.1 | Icons (bundled in `vendor/`, so they work offline) |
| Google Fonts | Inter and Plus Jakarta Sans |

## Folder Structure

```
lead-management-system/
├── index.html              # Login screen + sidebar + every module as a <section>
├── css/
│   └── style.css           # All styles: theme, layout, components, dark mode, responsive, print
├── js/
│   ├── utils.js            # Helpers: dates, money format, toasts, modal, CSV export, password hashing
│   ├── data.js             # Sample data (leads, follow-ups, activities, users) + localStorage
│   ├── charts.js           # SVG / HTML charts
│   ├── auth.js             # Login, register, logout, profile, change password
│   └── script.js           # Router and all modules (dashboard, leads, kanban, follow-ups, reports...)
├── assets/
│   ├── favicon.svg
│   └── screenshots/        # Screenshots used in this README
└── vendor/
    └── fontawesome/        # Icon font (MIT / OFL licence)
```

## Data Storage

No database is required. Data is stored in JavaScript arrays of objects, exactly as described in the task:

```js
// Sample lead data stored in JavaScript (js/data.js)
let leads = [
  {
    id: 1,
    name: "John Smith",
    email: "john@company.com",
    phone: "+1 555-0101",
    company: "Tech Solutions Inc.",
    source: "Website",
    status: "new",
    notes: "Interested in enterprise plan",
    created_at: "2026-12-06"
  },
  // ...
];
let followups = [ { id, lead_id, date, time, type, notes, status } ];
let activities = [ { id, lead_id, type, date, notes } ];
```

- **Leads** – id, name, email, phone, company, source, status, notes, created_at (+ value, owner, city, priority)
- **Follow-ups** – lead_id, date, time, type, notes, status
- **Activities** – lead_id, type, date, notes
- **Users** – simulated login (name, email, role, hashed password)
- **localStorage** – everything is saved under the key `leadmanager_db_v1`, so data survives a page refresh. *Profile & Team → Reset demo data* restores the sample data.

## How to Run

**Option 1 – just open it**
1. Download or clone this repository.
2. Double-click `index.html` (it opens in Chrome, Edge, Firefox or Safari).
3. Sign in with a demo account above.

**Option 2 – local server (recommended)**
```bash
# from the project folder
npx http-server .          # or: python -m http.server 8000
```
Then open http://localhost:8080 (or http://localhost:8000).

No installation, build step or database is needed.

## Deploy on GitHub Pages (live website)

1. Push this folder to a **public** GitHub repository (for example `lead-management-system`). `index.html` must be at the top level of the repository.
2. Open the repository on GitHub → **Settings** → **Pages**.
3. Under **Build and deployment**, set **Source** to *Deploy from a branch*, choose the **main** branch and the **/ (root)** folder, then click **Save**.
4. Wait 1–2 minutes and refresh the page. GitHub shows the link: `https://<your-username>.github.io/lead-management-system/`
5. Paste that link in the **Live website** row at the top of this README.

(Netlify or Vercel also work: drag the folder onto https://app.netlify.com/drop.)

## How to Use

1. **Dashboard** – see today's follow-ups, the pipeline and the hottest leads.
2. **Add Lead** – fill in the form; tick "Schedule a first follow-up" to plan the first call.
3. **Leads** – search, filter, sort, export or change status straight from the table.
4. **Lead detail** – log calls, send a simulated email or SMS, add notes, schedule follow-ups, convert.
5. **Kanban Board** – drag cards between columns. Dropping on *Converted* asks for the deal details; dropping on *Lost* asks for the reason.
6. **Follow-ups** – schedule, complete or reschedule follow-ups; click a calendar day to see that day.
7. **Customers / Reports** – track won deals, conversion by source and team performance; export to CSV or print to PDF.

## Learning Outcomes

- Structuring a multi-page application inside one HTML file with hash-based routing
- Managing application state with JavaScript arrays and objects, and persisting it with localStorage
- CRUD operations, form validation, searching, filtering, sorting and pagination
- HTML5 drag and drop for the Kanban board
- Drawing charts with SVG and CSS without a library
- Responsive layouts with CSS Grid, Flexbox and media queries; theming with CSS variables (dark mode)

## Author

**Your Name** – Free Web Development Internship Online, Data Alcott Systems
Task: Lead Management System (WD-CRM-002) · https://www.freeinternships.in/blog/
