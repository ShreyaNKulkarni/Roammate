# Roommate — College Project

**Project:** Roommate — Solo Travel & Local Companion Booking Platform  
**Year:** 2026

This version has a real **Node.js + Express backend**. Accounts, trips, bookings, safety contacts, messages and guide identity verification are stored on the server (not in the browser).

## Run the website
1. Install Node.js 18 or newer from https://nodejs.org (one time).
2. Open a terminal in the `backend` folder and run:
   - `npm install` (first time only)
   - `npm start`
3. Open **http://localhost:3000** in Chrome / Edge.

Shortcut: double-click `start.bat` (Windows) or run `./start.sh` (Mac/Linux). It installs the packages the first time and starts the server.

The front-end files (`index.html`, `style.css`, `app.js`) are served by the same server. If you open `index.html` directly from the folder, it still works as long as the server is running on port 3000.

### Admin login
The first start creates an admin account:
- Email: `admin@roommate.demo`
- Password: `Admin@12345`

Choose **Admin (demo)** in the “Sign in as” list. To use another admin email/password, set `ADMIN_EMAIL` and `ADMIN_PASSWORD` before the **first** start (for example in Windows: `set ADMIN_PASSWORD=MyStrongPass1` then `npm start`).

## Included in this version
- Responsive Roommate landing page and destination cards.
- Traveler, local guide and admin roles with real registration and login (passwords are hashed with bcrypt, sessions use signed JWT tokens).
- Role-based dashboard navigation and server-side role checks.
- Traveler profile editor and trip planning form saved to the database.
- Guide discovery with destination, price, language and specialization filters.
- Booking request workflow and guide accept/decline.
- Emergency contacts (up to three), trip start/stop and SOS demonstration (events are saved, no real alert is sent).
- Messaging interface (messages saved to your account).
- **Guide identity verification:** guides submit city, languages, experience, rate, ID type, last 4 characters of the ID number, an ID document (JPG/PNG/PDF) and a selfie. An admin reviews the documents and approves or rejects (with a reason). Only approved guides are listed with a “✓ VERIFIED GUIDE” badge and can accept requests. Rejected guides can resubmit.
- Admin pages: user list and guide verification review.

## Backend details
- Folder: `backend/` (`server.js` = API, `db.js` = file database).
- Database: `backend/data/db.json` (created automatically). Uploaded ID documents: `backend/uploads/verification/` with random file names.
- Verification files are **never** served as public files. They can only be opened by an admin through an authenticated API call, and each view is written to the audit log.
- Uploads are checked by file signature (real JPG/PNG/PDF only) and limited to 5 MB.
- Only the last 4 characters of the ID number are saved.
- Login/registration and uploads are rate limited.

Main API routes: `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/bootstrap`, `PUT /api/me`, `POST /api/trips`, `PUT /api/trips/:id/status`, `GET /api/guides`, `POST /api/bookings`, `PUT /api/bookings/:id/status`, `POST /api/contacts`, `DELETE /api/contacts/:id`, `POST /api/active-trip/start|stop`, `POST /api/sos`, `POST /api/messages`, `POST /api/availability`, `GET|POST /api/verification`, `GET /api/admin/users`, `GET /api/admin/verifications`, `GET /api/admin/verifications/:id/file/:kind`, `POST /api/admin/verifications/:id/review`.

## Still a prototype (not production)
- The JSON file database is fine for a college demo. For production use PostgreSQL / MongoDB / Supabase.
- ID documents are stored unencrypted on the server disk. For production use a private cloud bucket with encryption and signed URLs.
- Live GPS tracking, family tracking links, real email/SMS delivery, real SOS dispatch, real-time chat between users, maps and payments are **not** implemented. The SOS button only records a demo event.
- No password reset or email verification yet. Use HTTPS and a strong `JWT_SECRET` / admin password when deploying anywhere public.
- Do not upload real identity documents to a public deployment of this project.

## Recommended production architecture
- Frontend: React + Vite or Next.js + Tailwind CSS.
- Backend: Node.js + Express / Next.js API.
- Database/Auth/Realtime: Supabase (PostgreSQL, Auth, Realtime, Storage) or equivalent.
- Maps: OpenStreetMap + Leaflet, or Google Maps Platform.
- Email: Resend / SendGrid with server-side API key.
- Uploads: private storage bucket, signed URLs, file-type validation.
- Security: server-side role checks, schema validation, rate limiting, audit logs, HTTPS, secure random tracking tokens, token expiry and revocation.

## Suggested database tables
- `profiles(id, role, full_name, email, phone, city, bio, created_at)`
- `guide_profiles(user_id, languages, experience_years, specialization, hourly_rate, verification_status)`
- `guide_documents(id, guide_id, private_storage_key, document_type, review_status)`
- `trips(id, traveler_id, destination, start_date, end_date, party_size, budget, preferences, status)`
- `bookings(id, trip_id, guide_id, status, quoted_price, created_at)`
- `emergency_contacts(id, traveler_id, name, relationship, email, phone)`
- `active_trips(id, trip_id, traveler_id, tracking_token_hash, started_at, stopped_at, consented_at)`
- `location_updates(id, active_trip_id, latitude, longitude, accuracy, recorded_at)`
- `tracking_accesses(id, active_trip_id, contact_id, first_opened_at)`
- `notifications(id, recipient_id, type, delivery_status, failure_reason, attempted_at, retry_count)`
- `conversations(id, booking_id, created_at)` and `messages(id, conversation_id, sender_id, body, read_at)`
- `reviews(id, booking_id, reviewer_id, guide_id, rating, comment)`
- `admin_audit_logs(id, admin_id, action, target_id, created_at)`

## Before a production release
Implement and test server-side authorization, password reset, email verification, database migrations, secure file storage, consent and location revocation, tracking-link expiry, notification retries with idempotency keys, rate limits, audit logging, privacy policy, and end-to-end tests. Never store API secrets in frontend code.
