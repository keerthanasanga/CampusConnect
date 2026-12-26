# Campus Connect — VoiceBox & College Portal

Campus Connect is a full-stack college communication and grievance-resolution platform for **Crestview Institute of Technology**, built with **HTML5, CSS3, ES6+ Vanilla JavaScript, Bootstrap 5.3, Bootstrap Icons, Node.js, Express, and SQLite (`node:sqlite`) or MySQL (`mysql2`)**.

Its flagship module is **VoiceBox**, a transparent student complaint box featuring unique tracking IDs (`VB-XXXX`), zero-knowledge anonymous submissions, department routing, 7-day automatic escalation to Admins, email notifications, and CSV reporting.

---

## Quick Start

> **Prerequisite:** Node.js `v22.5+` (tested on `v26.13.1`, uses built-in `node:sqlite` for zero-setup persistence).

```bash
# 1. Install dependencies
npm install

# 2. Seed departments, categories, users, 20 complaints, notices, events, lost & found, and polls
npm run seed

# 3. Start development server (or `npm start` for production)
npm run dev
```

On Windows PowerShell if `npm.ps1` execution policy is restricted, run `npm.cmd install && npm.cmd run seed && npm.cmd run dev`.

Open **http://localhost:5000** in your browser.

SQLite is the default database. To use MySQL, set `DB_ENGINE=mysql` and configure `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_USER`, `MYSQL_PASSWORD`, and `MYSQL_DATABASE` in `.env`. The configured database must already exist; the app creates its tables and indexes on startup. Run `npm run seed` to populate either database. The test suite always uses an isolated SQLite database.

---

The seed command creates sample records for local development and testing. Students and faculty can register through the portal; administrator accounts are institution-managed and cannot self-register. Do not use seeded development records in production.

To create the first production admin, set `BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_PASSWORD` in the hosting environment and redeploy. The server creates that account only when no admin account exists. Keep the password in the host's environment settings rather than committing it to the repository.

---

## Environment Variables

Copy `.env.example` to `.env` and customize as needed:

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `5000` | HTTP server port |
| `NODE_ENV` | `development` | `development`, `production`, or `test` |
| `APP_URL` | `http://localhost:5000` | Base URL used in CORS (prod) and email links |
| `COLLEGE_NAME` | `Crestview Institute of Technology` | Institution name displayed across portal & emails |
| `DB_ENGINE` | `sqlite` | Database adapter: `sqlite` or `mysql` |
| `DB_PATH` | `./server/data/campusconnect.db` | SQLite database file path |
| `MYSQL_HOST` | `localhost` | MySQL server host |
| `MYSQL_PORT` | `3306` | MySQL server port |
| `MYSQL_USER` | — | MySQL account name |
| `MYSQL_PASSWORD` | — | MySQL account password |
| `MYSQL_DATABASE` | — | Existing MySQL database/schema name |
| `JWT_SECRET` | — | Secret key for signing JWTs stored in `httpOnly` cookies |
| `JWT_EXPIRES_IN` | `7d` | JWT expiration duration |
| `COOKIE_SECURE` | `false` | Set `true` behind HTTPS in production |
| `BOOTSTRAP_ADMIN_NAME` | `Campus Administrator` | Name used when creating the first admin account |
| `BOOTSTRAP_ADMIN_EMAIL` | `""` | Optional email for first admin creation; set in the hosting environment |
| `BOOTSTRAP_ADMIN_PASSWORD` | `""` | Optional password (minimum 8 characters) for first admin creation; set in the hosting environment |
| `UPLOAD_DIR` | `./uploads` | Directory for Multer image/PDF uploads |
| `MAX_FILE_SIZE_MB` | `5` | Maximum upload file size (MB) |
| `SMTP_HOST` | `""` | Optional SMTP host (logs emails to console if blank) |
| `SMTP_PORT` | `587` | SMTP port |
| `SMTP_SECURE` | `false` | Use TLS (`true` for port 465) |
| `SMTP_USER` | `""` | SMTP username |
| `SMTP_PASS` | `""` | SMTP password |
| `SMTP_FROM` | `"Campus Connect <noreply@crestview.edu>"` | Sender header |
| `ESCALATION_DAYS` | `7` | Days before unresolved complaints auto-escalate to Admin |
| `ESCALATION_CRON` | `"0 * * * *"` | Cron schedule for escalation monitor |

---

## Project Structure

```text
campusconnect/
├── client/
│   ├── css/styles.css          # Design tokens, VoiceBox hero animation, timelines, responsive & reduced-motion rules
│   ├── js/
│   │   ├── api.js              # Fetch wrapper for /api/v1 with cookie credentials
│   │   ├── common.js           # Shared navbar/footer, auth guard, toasts, counters, scroll reveal
│   │   └── pages/              # Page-specific ES6 modules (14 scripts)
│   └── *.html                  # 14 responsive Bootstrap 5.3 pages
├── server/
│   ├── config/                 # env.js, db.js (SQLite/MySQL schemas & helpers)
│   ├── controllers/            # Business logic per module
│   ├── jobs/                   # escalationJob.js (7-day auto-escalation cron)
│   ├── middleware/             # auth.js (JWT + RBAC), errorHandler.js, rateLimit.js, upload.js, validate.js
│   ├── models/                 # Database query & formatting models
│   ├── routes/                 # RESTful /api/v1 routers
│   ├── utils/                  # trackingId.js, mailer.js, csvExport.js, seed.js
│   ├── app.js                  # Express app assembly
│   └── server.js               # HTTP server & background job startup
├── tests/api.test.js           # Jest + Supertest integration tests
├── uploads/                    # Uploaded attachments (gitignored)
├── .env.example
└── package.json
```

---

## REST API Endpoints (`/api/v1`)

### Public & Health
| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/health` | Public | Health check |
| `GET` | `/api/v1/public/overview` | Public | Live stats, pinned notices, upcoming events, departments, categories |

### Authentication & Profile
| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `POST` | `/api/v1/auth/register` | Public | Student or faculty registration; faculty must select a department. Admin accounts cannot self-register. |
| `POST` | `/api/v1/auth/login` | Public (Rate-limited) | Login with JWT in `httpOnly` cookie |
| `POST` | `/api/v1/auth/logout` | Public | Clear session cookie |
| `GET` | `/api/v1/auth/me` | Authenticated | Current user profile |
| `POST` | `/api/v1/auth/forgot-password` | Public (Rate-limited) | Generate 1-hour password reset token |
| `POST` | `/api/v1/auth/reset-password` | Public | Complete password reset |
| `GET` | `/api/v1/users/profile` | Authenticated | Get profile |
| `PUT` | `/api/v1/users/profile` | Authenticated | Update name, phone, bio, department |
| `PUT` | `/api/v1/users/password` | Authenticated | Change password |

### VoiceBox Complaints
| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/complaints/track/:trackingId` | Public | Public complaint status & timeline (never exposes author) |
| `POST` | `/api/v1/complaints` | Authenticated (Rate-limited) | Submit complaint (multipart, optional file max 5 MB, anonymous mode strips author) |
| `GET` | `/api/v1/complaints` | Authenticated (Role-scoped) | Student: own non-anonymous; Faculty: dept queue; Admin: all with search/filters |
| `GET` | `/api/v1/complaints/:id` | Owner / Dept Faculty / Admin | Complaint details & timeline |
| `PATCH` | `/api/v1/complaints/:id/assign` | Admin | Assign complaint to department |
| `PATCH` | `/api/v1/complaints/:id/status` | Faculty / Admin | Update status, comment, expected resolution date & trigger email |
| `PATCH` | `/api/v1/complaints/:id/resolution` | Student Owner | Confirm resolution (`Closed`) or reopen (`In progress`) |
| `GET` | `/api/v1/complaints/export/csv` | Admin | Export filtered complaints as CSV |
| `POST` | `/api/v1/complaints/escalate/run` | Admin | Run 7-day escalation job immediately |

### Notices, Events, Lost & Found, Polls, Admin
| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/notices` | Public | Paginated, filterable notices |
| `POST` | `/api/v1/notices` | Admin / Faculty | Publish notice with optional attachment |
| `PUT` / `DELETE` | `/api/v1/notices/:id` | Admin / Author | Edit or delete notice |
| `GET` | `/api/v1/events` | Public (optional auth) | List events with RSVP status |
| `POST` | `/api/v1/events` | Admin | Create event with optional banner |
| `POST` | `/api/v1/events/:id/rsvp` | Authenticated | RSVP (`attending` / `cancelled`) |
| `GET` | `/api/v1/events/:id/attendees` | Admin | View event attendee list |
| `GET` | `/api/v1/lost-found` | Public | Search item names; full report details are returned only to the poster or faculty |
| `POST` | `/api/v1/lost-found` | Authenticated | Post a lost/found report with optional photo; visible to faculty for follow-up |
| `GET` | `/api/v1/lost-found/review` | Faculty | Review full Lost & Found reports |
| `GET` | `/api/v1/lost-found/:id/matches` | Report owner / Faculty | Privately match a lost report against found-item keywords |
| `PATCH` | `/api/v1/lost-found/:id/return` | Poster / Faculty | Mark item as returned |
| `POST` | `/api/v1/lost-found/:id/contact` | Authenticated | Start or continue a private chat with the found-item poster |
| `GET` | `/api/v1/lost-found/:id/contacts` | Item poster | List chats for an item |
| `GET` | `/api/v1/lost-found/conversations` | Authenticated | List the signed-in user's chats |
| `GET` / `POST` | `/api/v1/lost-found/conversations/:id/messages` | Chat participants | Read messages or send a reply |
| `GET` | `/api/v1/polls` | Public (optional auth) | List polls with option percentages & user vote |
| `POST` | `/api/v1/polls` | Admin | Create poll |
| `POST` | `/api/v1/polls/:id/vote` | Authenticated | Cast single vote (enforced once per user) |
| `PATCH` | `/api/v1/polls/:id/toggle` | Admin | Open or close poll |
| `GET` / `POST` / `PATCH` | `/api/v1/admin/users` | Admin | Manage users, roles, and active status |
| `GET` / `POST` / `PUT` / `DELETE` | `/api/v1/admin/departments`, `/api/v1/admin/categories` | Admin | Manage departments and VoiceBox categories |

---

## Frontend Pages

1. **`index.html` (Home)** — Hero featuring animated VoiceBox complaint cabinet with dropping paper slips, typing headline, live stat counters, hover-zoom topic cards, pinned notices, upcoming events, and FAQ accordion.
2. **`login.html`** — Sign in, demo role quick-fill buttons, plus Forgot & Reset Password flows.
3. **`register.html`** — Student registration with college email and roll number, or faculty registration with a department. Admin accounts are institution-managed.
4. **`submit-complaint.html`** — VoiceBox form with topic routing, urgency selector, 500-char counter, 5 MB file upload, anonymous switch, and animated success tick with `VB-XXXX` tracking ID.
5. **`track.html`** — Public complaint tracker with 5-stage stepper (`Received` → `Assigned` → `In progress` → `Resolved` → `Closed`) and chronological activity log.
6. **`student-dashboard.html`** — Student's non-anonymous complaints with filters, Confirm Fix, and Reopen actions.
7. **`faculty-dashboard.html`** — Department Head queue with status updates, comments, expected resolution dates, and timeline inspection.
8. **`admin-dashboard.html`** — KPI cards, full complaint triage, multi-filter search, CSV export, 7-day escalation trigger, user management, and department/category administration.
9. **`notices.html`** — Filterable campus circulars with Admin/Faculty notice publishing modal.
10. **`events.html`** — Event cards with one-click RSVP, Admin event creation, and attendee list modal.
11. **`lost-found.html`** — Searchable Lost & Found board; non-owners see found-item names only, report owners get private keyword-match suggestions, and signed-in chat participants can message privately without sharing email or phone details.
12. **`polls.html`** — Interactive voting with live Chart.js horizontal bar charts and Admin poll creation.
13. **`profile.html`** — Update profile details, department, bio, and change password.
14. **`404.html`** — Branded error page with quick navigation back home or to Track Complaint.

---

## Running Tests

```bash
npm test
```

Runs Jest + Supertest integration tests (`tests/api.test.js`) against an isolated in-memory SQLite database covering registration, `httpOnly` cookies, RBAC, VoiceBox complaint lifecycle, anonymous author stripping, 7-day auto-escalation, CSV export, and single-vote poll enforcement.
