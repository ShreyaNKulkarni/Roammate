// Roommate backend - Node.js + Express
// Run:  cd backend && npm install && npm start   ->  http://localhost:3000
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const express = require("express");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const multer = require("multer");
const rateLimit = require("express-rate-limit");
const { db, persist, insert } = require("./db");

const PORT = Number(process.env.PORT) || 3000;
const ROOT = path.join(__dirname, "..");
const UPLOAD_DIR = path.join(__dirname, "uploads", "verification");
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// ---------- secrets & admin seed ----------
function loadJwtSecret() {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  const f = path.join(__dirname, "data", "jwt.secret");
  try { return fs.readFileSync(f, "utf8").trim(); } catch (e) {}
  const s = crypto.randomBytes(48).toString("hex");
  fs.writeFileSync(f, s, { mode: 0o600 });
  return s;
}
const JWT_SECRET = loadJwtSecret();

function seedAdmin() {
  if (db.users.some(u => u.role === "admin")) return;
  const email = (process.env.ADMIN_EMAIL || "admin@roommate.demo").toLowerCase();
  const password = process.env.ADMIN_PASSWORD || "Admin@12345";
  insert("users", {
    name: "Administrator", email, role: "admin",
    passwordHash: bcrypt.hashSync(password, 10),
    city: "", phone: "", about: "", profileDone: true,
    createdAt: new Date().toISOString()
  });
  console.log("\n  Admin account created ->  " + email + "  /  " + password);
  console.log("  (change it by setting ADMIN_EMAIL / ADMIN_PASSWORD before the first start)\n");
}
seedAdmin();

// ---------- constants ----------
const ROLES = ["traveler", "guide"];
const ID_TYPES = ["Aadhaar", "PAN", "Passport", "Driving Licence", "Voter ID"];
const SPECS = ["Heritage walks", "Food & culture", "Nature & trekking", "City experiences"];
const DEMO_GUIDES = ["Aarav Kulkarni", "Meera Shah", "Rohan Patil", "Ananya Rao"];
const MAX_FILE = 5 * 1024 * 1024;

// ---------- helpers ----------
class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
const bad = m => new HttpError(400, m);
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function str(v, max, { required = false, label = "Field" } = {}) {
  const s = typeof v === "string" ? v.trim() : "";
  if (required && !s) throw bad(label + " is required.");
  if (s.length > max) throw bad(label + " is too long (max " + max + " characters).");
  return s;
}
const isEmail = e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 254;
function isDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + "T00:00:00Z");
  return !isNaN(d) && d.toISOString().slice(0, 10) === s;
}

function publicUser(u) {
  const out = {
    id: u.id, name: u.name, email: u.email, role: u.role,
    city: u.city || "", phone: u.phone || "", about: u.about || "",
    profileDone: !!u.profileDone
  };
  if (u.role === "guide") out.verificationStatus = verificationOf(u.id)?.status || "not_submitted";
  return out;
}
const verificationOf = userId => db.verifications.find(v => v.userId === userId);

function guideListing(u) {
  const v = verificationOf(u.id);
  return {
    id: u.id, name: u.name, city: v.city, langs: v.languages,
    exp: v.experience + (v.experience === 1 ? " year" : " years"),
    spec: v.specialization, price: v.price, rating: "New",
    initial: u.name.trim().split(/\s+/).map(w => w[0]).slice(0, 2).join("").toUpperCase(),
    verified: true
  };
}
const approvedGuides = () =>
  db.users.filter(u => u.role === "guide" && verificationOf(u.id)?.status === "approved").map(guideListing);

function audit(adminId, action, targetId) {
  insert("auditLogs", { adminId, action, targetId, createdAt: new Date().toISOString() });
}

// ---------- app ----------
const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(cors({ origin: process.env.CORS_ORIGIN || true }));
app.use(express.json({ limit: "100kb" }));

// Only the three front-end files are public. backend/, data/ and uploads/ are never served.
const sendRoot = f => (req, res) => res.sendFile(path.join(ROOT, f));
app.get(["/", "/index.html"], sendRoot("index.html"));
app.get("/app.js", sendRoot("app.js"));
app.get("/style.css", sendRoot("style.css"));

const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false, message: { error: "Too many attempts. Please try again in a few minutes." } });
const apiLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 1000, standardHeaders: true, legacyHeaders: false, message: { error: "Too many requests. Please slow down." } });
const uploadLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 15, standardHeaders: true, legacyHeaders: false, message: { error: "Too many verification uploads. Try again later." } });
app.use("/api", apiLimiter);

// ---------- auth ----------
function auth(roles) {
  return (req, res, next) => {
    const h = req.headers.authorization || "";
    const token = h.startsWith("Bearer ") ? h.slice(7) : "";
    let payload;
    try { payload = jwt.verify(token, JWT_SECRET); } catch (e) { return next(new HttpError(401, "Please log in again.")); }
    const user = db.users.find(u => u.id === payload.sub);
    if (!user) return next(new HttpError(401, "Please log in again."));
    if (roles && !roles.includes(user.role)) return next(new HttpError(403, "You do not have access to this action."));
    req.user = user;
    next();
  };
}
const signToken = u => jwt.sign({ sub: u.id }, JWT_SECRET, { expiresIn: "7d" });

app.post("/api/auth/register", authLimiter, wrap(async (req, res) => {
  const name = str(req.body.name, 80, { required: true, label: "Name" });
  const email = str(req.body.email, 254, { required: true, label: "Email" }).toLowerCase();
  const password = typeof req.body.password === "string" ? req.body.password : "";
  const role = req.body.role;
  if (!isEmail(email)) throw bad("Please enter a valid email address.");
  if (password.length < 4) throw bad("Password must be at least 4 characters.");
  if (password.length > 72) throw bad("Password is too long (max 72 characters).");
  if (!ROLES.includes(role)) throw bad("Please choose Traveler or Local Guide.");
  if (db.users.some(u => u.email === email)) throw new HttpError(409, "An account with this email already exists. Please log in.");
  const user = insert("users", {
    name, email, role, passwordHash: await bcrypt.hash(password, 10),
    city: "Pune", phone: "", about: "", profileDone: false,
    createdAt: new Date().toISOString()
  });
  res.status(201).json({ token: signToken(user), user: publicUser(user) });
}));

const DUMMY_HASH = bcrypt.hashSync("dummy-password", 10);
app.post("/api/auth/login", authLimiter, wrap(async (req, res) => {
  const email = str(req.body.email, 254, { required: true, label: "Email" }).toLowerCase();
  const password = typeof req.body.password === "string" ? req.body.password : "";
  const role = req.body.role;
  const user = db.users.find(u => u.email === email);
  const ok = await bcrypt.compare(password, user ? user.passwordHash : DUMMY_HASH);
  if (!user || !ok) throw new HttpError(401, "Invalid email or password.");
  if (role && role !== user.role) {
    const label = { traveler: "Traveler", guide: "Local Guide", admin: "Admin (demo)" }[user.role];
    throw new HttpError(403, 'This account is registered as "' + label + '". Please choose that option to log in.');
  }
  res.json({ token: signToken(user), user: publicUser(user) });
}));

// ---------- everything the dashboard needs in one call ----------
function tripView(t) {
  const trav = db.users.find(u => u.id === t.travelerId);
  return {
    id: t.id, destination: t.destination, start: t.start, date: t.date, end: t.end, time: t.time,
    people: t.people, budget: t.budget, language: t.language, activities: t.activities, notes: t.notes,
    status: t.status, travelerName: trav ? trav.name : ""
  };
}
function bookingView(b) { return { id: b.id, guide: b.guide, city: b.city, destination: b.destination, date: b.date, status: b.status }; }

app.get("/api/bootstrap", auth(), (req, res) => {
  const u = req.user;
  let trips, bookings;
  if (u.role === "traveler") {
    trips = db.trips.filter(t => t.travelerId === u.id);
    bookings = db.bookings.filter(b => b.travelerId === u.id);
  } else if (u.role === "guide") {
    trips = db.trips.filter(t => t.status === "Pending" || t.guideId === u.id);
    bookings = db.bookings.filter(b => b.guideId === u.id);
  } else {
    trips = db.trips;
    bookings = db.bookings;
  }
  const active = db.activeTrips.filter(a => a.userId === u.id).pop();
  res.json({
    user: publicUser(u),
    trips: trips.slice().reverse().map(tripView),
    bookings: bookings.slice().reverse().map(bookingView),
    contacts: db.contacts.filter(c => c.userId === u.id).map(c => ({ id: c.id, name: c.name, relationship: c.relationship, email: c.email, phone: c.phone })),
    messages: db.messages.filter(m => m.userId === u.id).map(m => ({ text: m.text, mine: true, time: m.time })),
    activeTrip: active ? { started: active.started, sharing: active.sharing, status: active.status } : null,
    availability: db.availability.filter(a => a.userId === u.id).map(a => a.date).sort(),
    guides: approvedGuides()
  });
});

// ---------- profile ----------
app.put("/api/me", auth(), (req, res) => {
  const u = req.user;
  u.name = str(req.body.name, 80, { required: true, label: "Name" });
  u.city = str(req.body.city, 80, { label: "City" });
  u.phone = str(req.body.phone, 20, { label: "Phone number" });
  if (u.phone && !/^[0-9+()\-\s]{6,20}$/.test(u.phone)) throw bad("Please enter a valid phone number.");
  u.about = str(req.body.about, 500, { label: "About" });
  u.profileDone = true;
  persist();
  res.json({ user: publicUser(u) });
});

// ---------- trips ----------
app.post("/api/trips", auth(["traveler"]), (req, res) => {
  const b = req.body;
  const date = str(b.date, 10, { required: true, label: "Start date" });
  const end = str(b.end, 10);
  const time = str(b.time, 5);
  if (!isDate(date)) throw bad("Please enter a valid start date.");
  if (end && (!isDate(end) || end < date)) throw bad("End date must be on or after the start date.");
  if (time && !/^\d{2}:\d{2}$/.test(time)) throw bad("Please enter a valid time.");
  const people = str(b.people, 3) || "1";
  if (!["1", "2", "3", "4", "5+"].includes(people)) throw bad("Invalid number of travellers.");
  const budget = str(String(b.budget ?? ""), 10);
  if (budget && !/^\d+$/.test(budget)) throw bad("Budget must be a number.");
  const trip = insert("trips", {
    travelerId: req.user.id,
    destination: str(b.destination, 80, { required: true, label: "Destination" }),
    start: str(b.start, 80), date, end, time, people, budget,
    language: str(b.language, 80), activities: str(b.activities, 200), notes: str(b.notes, 1000),
    status: "Pending", guideId: null, createdAt: new Date().toISOString()
  });
  res.status(201).json({ trip: tripView(trip) });
});

app.put("/api/trips/:id/status", auth(["guide"]), (req, res) => {
  if (verificationOf(req.user.id)?.status !== "approved")
    throw new HttpError(403, "Complete guide verification and wait for admin approval before accepting requests.");
  const status = req.body.status;
  if (!["Accepted", "Rejected"].includes(status)) throw bad("Invalid status.");
  const t = db.trips.find(x => x.id === Number(req.params.id));
  if (!t) throw new HttpError(404, "Trip request not found.");
  if (t.status !== "Pending" && t.guideId !== req.user.id) throw new HttpError(409, "Another guide has already responded to this request.");
  t.status = status; t.guideId = req.user.id;
  persist();
  res.json({ trip: tripView(t) });
});

// ---------- guides & bookings ----------
app.get("/api/guides", (req, res) => res.json({ guides: approvedGuides() }));

app.post("/api/bookings", auth(["traveler"]), (req, res) => {
  let guideId = null, guideName, city;
  if (req.body.guideId != null) {
    const g = db.users.find(u => u.id === Number(req.body.guideId) && u.role === "guide");
    if (!g || verificationOf(g.id)?.status !== "approved") throw new HttpError(404, "This guide is not available.");
    guideId = g.id; guideName = g.name; city = verificationOf(g.id).city;
  } else {
    guideName = str(req.body.guideName, 80, { required: true, label: "Guide" });
    if (!DEMO_GUIDES.includes(guideName)) throw bad("Unknown guide.");
    city = str(req.body.city, 80);
  }
  const trip = db.trips.filter(t => t.travelerId === req.user.id).pop();
  const booking = insert("bookings", {
    travelerId: req.user.id, guideId, guide: guideName, city,
    destination: trip ? trip.destination : city, date: trip ? trip.date : "To be decided",
    status: "Pending", createdAt: new Date().toISOString()
  });
  res.status(201).json({ booking: bookingView(booking) });
});

app.put("/api/bookings/:id/status", auth(["guide"]), (req, res) => {
  const status = req.body.status;
  if (!["Accepted", "Declined"].includes(status)) throw bad("Invalid status.");
  const b = db.bookings.find(x => x.id === Number(req.params.id) && x.guideId === req.user.id);
  if (!b) throw new HttpError(404, "Booking not found.");
  b.status = status;
  persist();
  res.json({ booking: bookingView(b) });
});

// ---------- safety: contacts, trip sharing (demo), SOS (demo) ----------
app.post("/api/contacts", auth(["traveler"]), (req, res) => {
  if (db.contacts.filter(c => c.userId === req.user.id).length >= 3) throw bad("Maximum three trusted contacts.");
  const email = str(req.body.email, 254, { required: true, label: "Email" }).toLowerCase();
  if (!isEmail(email)) throw bad("Please enter a valid email address.");
  const phone = str(req.body.phone, 20, { required: true, label: "Phone number" });
  if (!/^[0-9+()\-\s]{6,20}$/.test(phone)) throw bad("Please enter a valid phone number.");
  const c = insert("contacts", {
    userId: req.user.id,
    name: str(req.body.name, 80, { required: true, label: "Contact name" }),
    relationship: str(req.body.relationship, 40, { required: true, label: "Relationship" }),
    email, phone
  });
  res.status(201).json({ contact: { id: c.id } });
});

app.delete("/api/contacts/:id", auth(["traveler"]), (req, res) => {
  const i = db.contacts.findIndex(c => c.id === Number(req.params.id) && c.userId === req.user.id);
  if (i === -1) throw new HttpError(404, "Contact not found.");
  db.contacts.splice(i, 1);
  persist();
  res.json({ ok: true });
});

app.post("/api/active-trip/start", auth(["traveler"]), (req, res) => {
  if (db.contacts.filter(c => c.userId === req.user.id).length < 3) throw bad("Add all three trusted contacts first.");
  insert("activeTrips", { userId: req.user.id, started: Date.now(), sharing: true, status: "ACTIVE" });
  res.status(201).json({ ok: true });
});

app.post("/api/active-trip/stop", auth(["traveler"]), (req, res) => {
  const a = db.activeTrips.filter(x => x.userId === req.user.id).pop();
  if (!a) throw bad("No active trip.");
  a.sharing = false; a.status = "STOPPED";
  persist();
  res.json({ ok: true });
});

// SOS is only recorded. Nobody is contacted - this is a college demo.
app.post("/api/sos", auth(["traveler"]), (req, res) => {
  if (!db.activeTrips.some(x => x.userId === req.user.id)) throw bad("Start a trip demo before testing SOS.");
  insert("sosEvents", { userId: req.user.id, createdAt: new Date().toISOString() });
  res.status(201).json({ ok: true });
});

// ---------- messages & availability ----------
app.post("/api/messages", auth(), (req, res) => {
  const text = str(req.body.text, 1000, { required: true, label: "Message" });
  insert("messages", { userId: req.user.id, text, time: new Date().toLocaleTimeString("en-IN"), createdAt: new Date().toISOString() });
  res.status(201).json({ ok: true });
});

app.post("/api/availability", auth(["guide"]), (req, res) => {
  const date = str(req.body.date, 10, { required: true, label: "Date" });
  if (!isDate(date)) throw bad("Please choose a valid date.");
  if (!db.availability.some(a => a.userId === req.user.id && a.date === date)) insert("availability", { userId: req.user.id, date });
  res.status(201).json({ ok: true });
});

// ---------- guide identity verification ----------
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE, files: 2, fields: 12, fieldSize: 2000 }
}).fields([{ name: "idDocument", maxCount: 1 }, { name: "selfie", maxCount: 1 }]);

function sniff(buf) {
  if (buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: "image/jpeg", ext: ".jpg" };
  if (buf.length > 8 && buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { mime: "image/png", ext: ".png" };
  if (buf.length > 5 && buf.slice(0, 5).toString("latin1") === "%PDF-") return { mime: "application/pdf", ext: ".pdf" };
  return null;
}
function storeFile(file, allowed, label) {
  if (!file) throw bad(label + " is required.");
  const t = sniff(file.buffer);
  if (!t || !allowed.includes(t.mime)) throw bad(label + ": only " + (allowed.includes("application/pdf") ? "JPG, PNG or PDF" : "JPG or PNG") + " files are allowed.");
  const name = crypto.randomBytes(16).toString("hex") + t.ext;
  fs.writeFileSync(path.join(UPLOAD_DIR, name), file.buffer, { mode: 0o600 });
  return { file: name, mime: t.mime, size: file.size };
}
function removeFiles(v) {
  [v.idDocument, v.selfie].forEach(f => { if (f) fs.unlink(path.join(UPLOAD_DIR, f.file), () => {}); });
}
function runUpload(req, res, next) {
  upload(req, res, err => {
    if (!err) return next();
    if (err.code === "LIMIT_FILE_SIZE") return next(bad("File is too large (maximum 5 MB per file)."));
    next(bad("Upload failed. Please check your files and try again."));
  });
}

function verificationView(v, withUser) {
  const out = {
    id: v.id, status: v.status, idType: v.idType, idLast4: v.idLast4, city: v.city, languages: v.languages,
    experience: v.experience, specialization: v.specialization, price: v.price, certRef: v.certRef, note: v.note,
    submittedAt: v.submittedAt, reviewedAt: v.reviewedAt || null, reason: v.reason || ""
  };
  if (withUser) {
    const u = db.users.find(x => x.id === v.userId);
    out.guideName = u ? u.name : ""; out.guideEmail = u ? u.email : "";
    out.files = { idDocument: v.idDocument.mime, selfie: v.selfie.mime };
  }
  return out;
}

app.get("/api/verification", auth(["guide"]), (req, res) => {
  const v = verificationOf(req.user.id);
  res.json({ verification: v ? verificationView(v) : null });
});

app.post("/api/verification", auth(["guide"]), uploadLimiter, runUpload, (req, res) => {
  const existing = verificationOf(req.user.id);
  if (existing && existing.status !== "rejected") throw new HttpError(409, existing.status === "approved" ? "You are already verified." : "Your verification is already under review.");
  const b = req.body || {};
  const idType = str(b.idType, 30, { required: true, label: "ID type" });
  if (!ID_TYPES.includes(idType)) throw bad("Please choose a valid ID type.");
  const idLast4 = str(b.idLast4, 4, { required: true, label: "Last 4 characters of ID number" });
  if (!/^[A-Za-z0-9]{4}$/.test(idLast4)) throw bad("Enter exactly the last 4 characters of your ID number.");
  const city = str(b.city, 80, { required: true, label: "City" });
  const languages = str(b.languages, 120, { required: true, label: "Languages" });
  const experience = Number(b.experience);
  if (!Number.isInteger(experience) || experience < 0 || experience > 60) throw bad("Experience must be between 0 and 60 years.");
  const specialization = str(b.specialization, 40, { required: true, label: "Specialization" });
  if (!SPECS.includes(specialization)) throw bad("Please choose a valid specialization.");
  const price = Number(b.price);
  if (!Number.isInteger(price) || price < 50 || price > 20000) throw bad("Hourly rate must be between 50 and 20000.");
  if (b.consent !== "yes") throw bad("Please give consent to store and review your documents.");
  const files = req.files || {};
  const idDocument = storeFile(files.idDocument && files.idDocument[0], ["image/jpeg", "image/png", "application/pdf"], "ID document");
  let selfie;
  try { selfie = storeFile(files.selfie && files.selfie[0], ["image/jpeg", "image/png"], "Selfie photo"); }
  catch (e) { fs.unlink(path.join(UPLOAD_DIR, idDocument.file), () => {}); throw e; }

  if (existing) { removeFiles(existing); db.verifications.splice(db.verifications.indexOf(existing), 1); }
  const v = insert("verifications", {
    userId: req.user.id, status: "pending", idType, idLast4: idLast4.toUpperCase(), city, languages, experience, specialization, price,
    certRef: str(b.certRef, 100), note: str(b.note, 500), idDocument, selfie,
    consentAt: new Date().toISOString(), submittedAt: new Date().toISOString(), reviewedAt: null, reviewedBy: null, reason: ""
  });
  res.status(201).json({ verification: verificationView(v) });
});

// ---------- admin ----------
app.get("/api/admin/users", auth(["admin"]), (req, res) => {
  res.json({
    users: db.users.map(u => ({
      id: u.id, name: u.name, email: u.email, role: u.role, city: u.city || "", createdAt: u.createdAt,
      verificationStatus: u.role === "guide" ? (verificationOf(u.id)?.status || "not_submitted") : null
    })).reverse()
  });
});

app.get("/api/admin/verifications", auth(["admin"]), (req, res) => {
  const order = { pending: 0, rejected: 1, approved: 2 };
  const list = db.verifications.slice().sort((a, b) => order[a.status] - order[b.status] || b.submittedAt.localeCompare(a.submittedAt));
  res.json({ verifications: list.map(v => verificationView(v, true)) });
});

app.get("/api/admin/verifications/:id/file/:kind", auth(["admin"]), (req, res) => {
  const v = db.verifications.find(x => x.id === Number(req.params.id));
  const f = v && (req.params.kind === "idDocument" ? v.idDocument : req.params.kind === "selfie" ? v.selfie : null);
  if (!f) throw new HttpError(404, "File not found.");
  const full = path.join(UPLOAD_DIR, path.basename(f.file));
  if (!fs.existsSync(full)) throw new HttpError(404, "File not found.");
  audit(req.user.id, "view_" + req.params.kind, v.id);
  res.set({
    "Content-Type": f.mime, "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store",
    "Content-Security-Policy": "default-src 'none'; sandbox"
  });
  res.sendFile(full);
});

app.post("/api/admin/verifications/:id/review", auth(["admin"]), (req, res) => {
  const v = db.verifications.find(x => x.id === Number(req.params.id));
  if (!v) throw new HttpError(404, "Verification request not found.");
  if (v.status !== "pending") throw new HttpError(409, "This request has already been reviewed.");
  const decision = req.body.decision;
  if (!["approved", "rejected"].includes(decision)) throw bad("Invalid decision.");
  const reason = str(req.body.reason, 300);
  if (decision === "rejected" && !reason) throw bad("Please give a reason for rejection.");
  v.status = decision; v.reason = decision === "rejected" ? reason : "";
  v.reviewedAt = new Date().toISOString(); v.reviewedBy = req.user.id;
  persist();
  audit(req.user.id, "verification_" + decision, v.id);
  res.json({ verification: verificationView(v, true) });
});

// ---------- errors ----------
app.use("/api", (req, res) => res.status(404).json({ error: "Not found." }));
app.use((err, req, res, next) => {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err.type === "entity.parse.failed") return res.status(400).json({ error: "Invalid request." });
  console.error(err);
  res.status(500).json({ error: "Something went wrong on the server." });
});

app.listen(PORT, () => console.log("Roommate is running ->  http://localhost:" + PORT));
