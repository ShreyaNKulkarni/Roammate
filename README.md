# Roommate — College Project Starter

**Project:** Roommate — Solo Travel & Local Companion Booking Platform  
**Year:** 2026

## Run the website
1. Extract the ZIP.
2. Open the `Roommate_College_Project` folder.
3. Double-click `index.html`, or open it with Chrome / Edge.
4. For a local development server, open a terminal in this folder and run:
   - `python -m http.server 5500`
   - Visit `http://localhost:5500`

No package installation is required for this front-end demo.

## Included in this version
- Responsive Roommate landing page and destination cards.
- Traveler, local guide and demo-admin role selection.
- Demo registration, login and logout.
- Role-based dashboard navigation.
- Traveler profile editor.
- Trip planning form and local trip request storage.
- Guide discovery with destination, price, language and specialization filters.
- Booking request workflow and guide accept/decline demo.
- Emergency contacts (up to three), trip start/stop and SOS demonstration.
- Messaging interface.
- Guide verification request UI.
- Mobile, tablet and desktop responsive layouts.
- Generic Roommate branding in the footer, without personal or college attribution.

## Important: demo vs production
This package is a functional **browser-based academic prototype**, not a deployed production service. Data is stored in the current browser using `localStorage`. It is not shared between devices or accounts, and the demo login does not provide real password authentication.

The following are intentionally not represented as live services:
- Real-time guide availability and verified guide identities.
- Backend database and secure authentication.
- Live GPS tracking and family tracking links.
- Real email delivery, read receipts and resend retries.
- Real SOS dispatch or emergency-service integration.
- Production messaging, admin moderation and secure ID document storage.
- External geocoding / maps / payment processing.

Do not enter real sensitive identity documents or rely on this prototype for actual travel safety. No real emergency alert is sent by the SOS demo.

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
