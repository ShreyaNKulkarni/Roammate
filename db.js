// Simple file-based database (pure JavaScript, no native modules to compile).
// All data lives in backend/data/db.json. Writes are atomic (temp file + rename).
const fs = require("fs");
const path = require("path");

const DATA_DIR = path.join(__dirname, "data");
const DB_FILE = path.join(DATA_DIR, "db.json");

const EMPTY = {
  counters: {},
  users: [],
  trips: [],
  bookings: [],
  contacts: [],
  messages: [],
  activeTrips: [],
  sosEvents: [],
  availability: [],
  verifications: [],
  auditLogs: []
};

fs.mkdirSync(DATA_DIR, { recursive: true });

let db;
try {
  db = Object.assign({}, EMPTY, JSON.parse(fs.readFileSync(DB_FILE, "utf8")));
} catch (e) {
  if (e.code !== "ENOENT") {
    console.error("Could not read db.json - is the file corrupted?", e.message);
    process.exit(1);
  }
  db = JSON.parse(JSON.stringify(EMPTY));
}

function persist() {
  const tmp = DB_FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DB_FILE);
}

function nextId(collection) {
  db.counters[collection] = (db.counters[collection] || 0) + 1;
  return db.counters[collection];
}

function insert(collection, row) {
  const rec = Object.assign({ id: nextId(collection) }, row);
  db[collection].push(rec);
  persist();
  return rec;
}

module.exports = { db, persist, insert };
