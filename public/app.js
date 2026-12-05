import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, createUserWithEmailAndPassword, signInWithEmailAndPassword, updateProfile, sendPasswordResetEmail, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore, collection, doc, getDoc, setDoc, updateDoc, addDoc, deleteDoc, onSnapshot, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { firebaseConfig, databaseId } from "./firebase-config.js";
import { CATEGORIES, TYPES, SPOTS, EVENTS, ROUTES, TIDE } from "./data.js";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app, databaseId);

const $ = s => document.querySelector(s);
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const state = { user: null, cat: "All", query: "", listView: false, route: null, type: null, budget: "1500",
  itineraries: [], bookmarks: [], reviews: [], rsvps: new Set(), fare: null, from: "Poblacion Market Terminal", to: "Cape Santiago Lighthouse",
  chat: [{ ai: true, text: "Mabuhay! I'm your Calatagan AI Travel Guide 🌊. Ask me about white sand beaches, low tide sandbars, sunset spots, or budget tips!" }] };

let toastTimer;
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  if (t.showPopover) { if (t.matches(":popover-open")) t.hidePopover(); t.showPopover(); }
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.hidePopover?.(), 3000);
}

/* ---------- Explore ---------- */
let map, layer;
const visibleSpots = () => SPOTS.filter(s => (state.cat === "All" || s.category === state.cat) &&
  [s.name, s.subtitle, s.description].join(" ").toLowerCase().includes(state.query.toLowerCase()));
const saved = id => state.bookmarks.some(b => b.targetId === id);

function renderExplore() {
  const spots = visibleSpots();
  $("#cats").innerHTML = CATEGORIES.map(c => `<button data-act="cat" data-id="${esc(c)}" class="${c === state.cat ? "on" : ""}">${esc(c)}</button>`).join("");
  $("#viewBtn").textContent = state.listView ? "Map" : "List";
  const noMap = !window.L;
  $("#map").hidden = state.listView || noMap;
  $("#spotList").hidden = !(state.listView || noMap);
  $("#spotList").innerHTML = spots.map(s => `<article class="card">
    <div class="row between"><span class="tag">${esc(s.category)}</span><button class="icon" data-act="save" data-id="${s.id}">${saved(s.id) ? "🔖 Saved" : "📑 Save"}</button></div>
    <h3>${esc(s.name)}</h3><small>${esc(s.subtitle)}</small>
    <p>${esc(s.description)}</p><p><small>💵 ${esc(s.entranceFee)}<br>🕒 ${esc(s.operatingHours)}</small></p>
    <button data-act="spot" data-id="${s.id}">View details</button></article>`).join("") || `<p class="muted">No spots match your search.</p>`;
  if (noMap || state.listView) return;
  if (!map) {
    map = L.map("map").setView([13.828, 120.628], 13);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap contributors" }).addTo(map);
    layer = L.layerGroup().addTo(map);
  }
  map.invalidateSize();
  layer.clearLayers();
  for (const s of spots) L.circleMarker([s.latitude, s.longitude], { radius: 10, color: "#fff", weight: 2, fillColor: "#0369a1", fillOpacity: 1 })
    .bindTooltip(esc(s.name)).on("click", () => openSpot(s.id)).addTo(layer);
  if (state.route) {
    const to = SPOTS.find(s => s.id === state.route);
    const from = SPOTS.find(s => s.id === "calatagan_public_market");
    L.polyline([[from.latitude, from.longitude], [to.latitude, to.longitude]], { color: "#e11d48", dashArray: "8 8" }).addTo(layer);
  }
}

/* ---------- Dialogs ---------- */
const dlg = $("#dlg");
let dlgView = null;
function openDialog(view) { dlgView = view; dlg.innerHTML = view(); if (!dlg.open) dlg.showModal(); }
const refreshDialog = () => { if (dlg.open && dlgView?.live) dlg.innerHTML = dlgView(); };
const closeBtn = `<button data-act="close">Close</button>`;

function openSpot(id) {
  const view = () => {
    const s = SPOTS.find(x => x.id === id);
    const reviews = state.reviews.filter(r => r.targetId === id);
    return `<div class="row between"><span class="tag">${esc(s.category)}</span>${closeBtn}</div>
      <h2>${esc(s.name)}</h2><small>${esc(s.subtitle)}</small>
      <p><button data-act="save" data-id="${id}">${saved(id) ? "🔖 Saved" : "📑 Save"}</button></p>
      <div class="card"><b>Entrance</b><br>${esc(s.entranceFee)}<br><b>Hours</b><br>${esc(s.operatingHours)}</div>
      <p>${esc(s.description)}</p><p>📍 ${esc(s.address)}</p>
      <h3>Key Highlights</h3><ul>${s.highlights.map(h => `<li>${esc(h)}</li>`).join("")}</ul>
      <div class="card tip"><b>Calatagan Traveler Tip</b><p>${esc(s.travelTips)}</p></div>
      <div class="row">
        <button class="main" data-act="route" data-id="${id}">${state.route === id ? "Hide Route" : "Show Route"}</button>
        <button data-act="review" data-id="${id}">Write Review</button>
        <a class="btn" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${s.latitude},${s.longitude}">Navigate with Google Maps</a>
      </div>
      <h3>Community Reviews (${reviews.length})</h3>` +
      (reviews.map(r => `<div class="card"><b>${esc(r.userName)}</b> ⭐ ${esc(r.rating)}/5<p>${esc(r.comment)}</p></div>`).join("")
        || `<p class="muted">${state.user ? "No reviews yet. Be the first to share your experience!" : "Sign in to read and write reviews."}</p>`);
  };
  view.live = true;
  openDialog(view);
}

function openReview(id) {
  if (!state.user) return toast("Please sign in to share a review");
  const s = SPOTS.find(x => x.id === id);
  openDialog(() => `<h2>Share Traveler Review</h2><p>${esc(s.name)}</p>
    <form data-form="review" data-id="${id}">
      <label>Your Rating<select name="rating">${[5,4,3,2,1].map(n => `<option value="${n}">${"★".repeat(n)}</option>`).join("")}</select></label>
      <label>Your Review & Tips<textarea name="comment" rows="4" maxlength="2000" required placeholder="Tell other travelers about the sunset, parking, sandbar conditions, or food..."></textarea></label>
      <div class="row"><button class="main">Publish Review</button><button type="button" data-act="close">Cancel</button></div></form>`);
}

function openTrip() {
  if (!state.user) return toast("Sign in with Google to create and sync itineraries");
  openDialog(() => `<h2>Plan New Calatagan Trip</h2><form data-form="trip">
    <label>Trip Title<input name="title" maxlength="120" required placeholder="e.g. Cape Santiago & Sandbar Hop"></label>
    <label>Trip Dates<input name="dateStr" maxlength="50"></label>
    <label>Travel Notes / Packing List<textarea name="notes" rows="3" maxlength="2000" placeholder="e.g. Bring tent, reef-safe sunscreen, check low tide schedule"></textarea></label>
    <label>Planned Destinations<input name="itemsCount" type="number" min="1" max="20" step="1" value="3" required></label>
    <div class="row"><button class="main">Save Itinerary</button><button type="button" data-act="close">Cancel</button></div></form>`);
}

/* ---------- AI guide (scripted replies, same as the Android app) ---------- */
function reply(text) {
  const q = text.toLowerCase(), has = (...w) => w.some(x => q.includes(x));
  if (has("sunset")) return "🌅 Best sunset spot: Cape Santiago Lighthouse at 5:00 PM or Manuel Uy Beach. You'll get an unobstructed 360° view of the Verde Island Passage sunset!";
  if (has("tide", "sandbar")) return "🏝️ Tide update: Current conditions show Low Tide (0.35m). Perfect window for Little Boracay & Starfish Sandbars until 2:30 PM! Chartered bancas leave from Balibago pier.";
  if (has("budget", "cheap", "fee")) return "💰 Budget Tips: Manuel Uy Beach entrance is only ₱150 (Day Tour) / ₱250 (Camping). Cape Santiago entrance is ₱50. Tricycle town fare is ₱40–60.";
  if (has("food", "seafood", "eat")) return "🦐 Dining recommendations: Try fresh buttered crabs at Poblacion market eateries, or seaside seafood at Stilts and Aquaria Cove Restaurant!";
  if (has("lighthouse", "santiago")) return "🏰 Cape Santiago Lighthouse was built in 1890 and is the oldest operational lighthouse in Batangas. Entrance is ₱50 and open 6:00 AM – 6:30 PM.";
  return "🌴 Calatagan offers 6 major tourist spots, 5 transit routes, and pristine sandbars! Ask me about 'sunset', 'sandbars', 'budget', 'seafood', or 'lighthouse' for tailored advice.";
}
function ask(text) {
  state.chat.push({ text });
  refreshDialog();
  setTimeout(() => { state.chat.push({ ai: true, text: reply(text) }); refreshDialog(); const c = $("#chat"); if (c) c.scrollTop = c.scrollHeight; }, 750);
}
function openAi() {
  const view = () => `<div class="row between"><h2>Calatagan AI Guide</h2>${closeBtn}</div>
    <div id="chat">${state.chat.map(m => `<div class="card ${m.ai ? "" : "tint me"}"><b>${m.ai ? "Calatagan AI Guide" : "You"}</b><p>${esc(m.text)}</p></div>`).join("")}</div>
    <div class="chips">${["Best sunset spot?","Low tide sandbar tips?","Budget beaches under ₱300?","Seafood dining spots?"].map(p => `<button data-act="prompt" data-id="${esc(p)}">${esc(p)}</button>`).join("")}</div>
    <form data-form="chat" class="row"><input name="q" class="grow" required placeholder="Ask about beaches, tides, fees..."><button class="main">Send</button></form>`;
  view.live = true;
  openDialog(view);
}
const openAbout = () => openDialog(() => `<h2>About this app</h2>
  <p><b>Interface:</b> HTML, CSS and JavaScript</p><p><b>Sign-in:</b> Firebase Authentication (email or Google)</p>
  <p><b>Data:</b> Cloud Firestore for trips, bookmarks and reviews</p><p><b>Map:</b> Leaflet with OpenStreetMap</p>
  <p class="muted">Tide, weather and transit details are fixed sample information, not a live feed. Check locally before travelling.</p>${closeBtn}`);

/* ---------- Events ---------- */
function renderEvents() {
  $("#events").innerHTML = `<img class="hero" src="hero.jpg" alt="Calatagan coast">
    <h2>Local Events & Gatherings</h2><p class="muted">Immerse in Batangas coastal heritage, regattas, and culinary feasts</p>
    <small>${EVENTS.length} Listed</small>` + EVENTS.map(e => `<article class="card">
    <span class="tag">${esc(e.category)}</span> <small>${esc(e.admission)}</small>
    <h3>${esc(e.title)}</h3><p>${esc(e.description)}</p>
    <p>📅 ${esc(e.date)}<br>🕒 ${esc(e.time)}<br>📍 ${esc(e.venue)}</p>
    <div class="row between"><small>${e.initialRsvps + (state.rsvps.has(e.id) ? 1 : 0)} Going</small>
    <span class="row"><button data-act="addEvent" data-id="${e.id}">Add to Trip</button>
    <button class="main" data-act="rsvp" data-id="${e.id}">${state.rsvps.has(e.id) ? "✓ Going" : "RSVP"}</button></span></div></article>`).join("");
}

/* ---------- Transit ---------- */
const ORIGINS = ["Poblacion Market Terminal", "Calatagan Town Plaza", "Balibago Boat Pier"];
const DESTS = ["Cape Santiago Lighthouse", "Manuel Uy Beach", "Stilts Calatagan Beach", "Aquaria Water Park", "Little Boracay Sandbar", "Lian / Nasugbu", "Metro Manila (PITX)"];
function fareFor(dest) {
  const d = dest.toLowerCase(), has = (...w) => w.some(x => d.includes(x));
  const f = (fare, mode, duration, notes) => ({ fare, mode, duration, notes });
  if (has("cape", "santiago", "manuel")) return f("PHP 40 shared (PHP 150 - 200 special trip)", "Tricycle (TRK-01)", "15 – 20 mins", "Direct coastal route via Brgy. Bagong Silang");
  if (has("stilts", "aquaria", "santa ana")) return f("PHP 35 shared (PHP 120 - 150 special trip)", "Tricycle (TRK-02)", "10 – 15 mins", "Paved concrete road passing Playa Calatagan");
  if (has("sandbar", "boracay", "starfish")) return f("PHP 1,500 – 2,000 / chartered banca boat", "Motorized Banca Boat (up to 8 pax)", "15 mins boat ride", "Depart from Balibago Port during morning Low Tide");
  if (has("nasugbu", "lian")) return f("PHP 35 to Lian / PHP 55 to Nasugbu", "Jeepney (Calatagan-Nasugbu Line)", "35 – 50 mins", "Dispatches every 15 mins from Central Market Terminal");
  if (has("manila", "pitx")) return f("PHP 280 / passenger (Air-conditioned)", "UV Express Van (Gate 2 PITX)", "3 – 3.5 hours", "Via Tagaytay-Nasugbu Highway. Regular trips daily.");
  return f("PHP 30 – 50 (Standard Municipal Tricycle Fare)", "Tricycle / Jeepney", "10 mins", "Official Calatagan LGU Tricycle Fare Matrix");
}
const options = (list, sel) => list.map(o => `<option ${o === sel ? "selected" : ""}>${esc(o)}</option>`).join("");
function renderTransit() {
  const routes = ROUTES.filter(r => !state.type || r.type === state.type);
  $("#transit").innerHTML = `<div class="card tint"><small>TIDE & COAST GUARD (SAMPLE DATA, NOT LIVE)</small><h2>${esc(TIDE.currentTide)}</h2>
      <p>${esc(TIDE.tideRecommendation)}</p><p>${esc(TIDE.nextHighTide)}<br>${esc(TIDE.waterTemperature)}</p><p><small>${esc(TIDE.coastGuardAdvisory)}</small></p></div>
    <div class="card"><h3>Calatagan Transit Fare Calculator</h3>
      <label>From (Origin)<select id="from">${options(ORIGINS, state.from)}</select></label>
      <label>To (Destination)<select id="to">${options(DESTS, state.to)}</select></label>
      <button class="main full" data-act="fare">Calculate Fare & Best Ride</button>
      ${state.fare ? `<div class="card tint"><small>ESTIMATED FARE & RIDE</small><h3>${esc(state.fare.fare)}</h3><p>Mode: ${esc(state.fare.mode)}<br>Travel: ${esc(state.fare.duration)}</p><p>${esc(state.fare.notes)}</p></div>` : ""}</div>
    <h2>Terminal Schedules</h2><div class="chips"><button data-act="type" data-id="" class="${state.type ? "" : "on"}">All Routes (${ROUTES.length})</button>
      ${TYPES.map(t => `<button data-act="type" data-id="${esc(t)}" class="${t === state.type ? "on" : ""}">${esc(t)}</button>`).join("")}</div>` +
    (routes.map(r => `<article class="card"><span class="tag">${esc(r.routeCode)}</span> <small>${esc(r.status)}</small><h3>${esc(r.name)}</h3>
      <p><b>${esc(r.fare)}</b></p><p>Frequency: ${esc(r.frequency)}<br>Operating: ${esc(r.schedule)}</p>
      ${r.alert ? `<p class="card tip">⚠️ ${esc(r.alert)}</p>` : ""}<p><small>Tip: ${esc(r.tips)}</small></p></article>`).join("") || `<p class="muted">No routes of this type.</p>`);
}

/* ---------- My Trips ---------- */
const pack = (min, title, label, description, items) => ({ min, title, label, description, items });
const PACKAGES = [
  pack(300, "Heritage & Eco Explorer", "Budget Friendly (₱220)", "Visit 1890 Cape Santiago Lighthouse & Ang Pulo Mangrove Conservation Park with town tricycle transfer.", ["Cape Santiago Lighthouse entrance (₱50)", "Ang Pulo Mangrove boardwalk fee (₱50)", "Roundtrip Town Tricycle fare (₱120)"]),
  pack(600, "Manuel Uy Beach Day & Stargazing", "Popular Beach Day (₱450)", "Relax at powdery white sand beaches of Manuel Uy, swim, and enjoy beachside lunch.", ["Manuel Uy Day Tour Entrance (₱150)", "Fresh Grilled Seafood Lunch at Balibago (₱200)", "Tricycle transfer from Poblacion (₱100)"]),
  pack(1500, "Full Sandbar Island Hopping Tour", "Island Hopping (₱1,400)", "Charter motorized banca to Little Boracay & Starfish Sandbars during morning low tide.", ["Chartered Banca Island Hopping (₱1,200 shared/group)", "Environmental & Pier fee (₱100)", "Fresh Coconut Water & Snacks (₱100)"]),
  pack(2500, "Stilts & Aquaria Premium Day Resort", "Resort Luxury (₱2,100)", "Full day access to Maldives-style overwater boardwalks at Stilts & Aquaria giant water slide.", ["Stilts Resort Day Pass (₱500)", "Aquaria Water Park Day Pass (₱800)", "Buffet/Resort Lunch & Drinks (₱800)"])
];
function renderPackages() {
  const n = parseFloat(state.budget), budget = Number.isFinite(n) ? n : 1500;
  $("#packages").innerHTML = PACKAGES.filter(p => budget >= p.min).map(p => `<div class="card"><span class="tag">${p.label}</span><h3>${p.title}</h3><p>${p.description}</p><ul>${p.items.map(i => `<li>${i}</li>`).join("")}</ul></div>`).join("")
    || `<p class="muted">Enter a budget amount above (e.g. ₱500 - ₱3000) to view recommendations.</p>`;
}
function renderTrips() {
  const u = state.user;
  $("#trips").innerHTML = (u
    ? `<div class="card tint row between"><div><b>${esc(u.displayName || "Calatagan Traveler")}</b><br><small>${esc(u.email || "Signed in with Google")}</small></div><button data-act="signout">Sign out</button></div>`
    : `<div class="card tint"><h3>Sync Your Trips & Bookmarks</h3><p>Sign in to save custom Calatagan itineraries, bookmark beaches, and sync your travel plans across devices.</p><button class="main" data-act="signin">Sign in or sign up</button></div>`) +
    `<div class="card"><h3>Calatagan Trip Budget Planner</h3><label>Target Budget (PHP ₱)<input id="budget" type="number" min="0" value="${esc(state.budget)}"></label>
      <div class="row">${[500,1000,1500,3000].map(n => `<button data-act="preset" data-id="${n}">₱${n}</button>`).join("")}</div><div id="packages"></div></div>
    <div class="row between"><h2>My Calatagan Itineraries (${state.itineraries.length})</h2><button class="main" data-act="newTrip">New Trip</button></div>` +
    (state.itineraries.map(i => `<div class="card"><div class="row between"><h3>${esc(i.title)}</h3><button data-act="delTrip" data-id="${esc(i.id)}">Delete</button></div>
      <small>${esc(i.dateStr)}</small><p>${esc(i.notes)}</p><small>${esc(i.itemsCount)} Planned Destinations</small></div>`).join("")
      || `<p class="muted">${u ? "No itineraries planned yet" : "Sign in to plan and save your trips"}</p>`) +
    `<h2>Saved Spots (${state.bookmarks.length})</h2>` +
    (state.bookmarks.map(b => `<div class="card row between"><div><b>${esc(b.title)}</b><br><small>${esc(b.category)}</small></div><button data-act="spot" data-id="${esc(b.targetId)}">View</button></div>`).join("")
      || `<p class="muted">No saved spots yet. Save any place from Explore.</p>`);
  renderPackages();
}

/* ---------- Firebase ---------- */
const failed = what => err => { console.error(what, err); toast(`Could not ${what} (${err.code || err.message})`); };
async function signIn() {
  try { await signInWithPopup(auth, new GoogleAuthProvider()); toast("Signed in successfully!"); }
  catch (e) { if (!["auth/popup-closed-by-user", "auth/cancelled-popup-request"].includes(e.code)) failed("sign in")(e); }
}
async function syncProfile(u) {
  const ref = doc(db, "users", u.uid);
  const fields = { displayName: (u.displayName || "Calatagan Visitor").slice(0, 100), email: u.email || "", updatedAt: serverTimestamp() };
  if (u.photoURL && u.photoURL.length <= 500) fields.avatarUrl = u.photoURL;
  // createdAt must not change after the first sign-in (security rules), so update existing profiles.
  if ((await getDoc(ref)).exists()) await updateDoc(ref, fields);
  else await setDoc(ref, { ...fields, userId: u.uid, createdAt: serverTimestamp() });
}
let unsubs = [];
function watch(ref, key) {
  unsubs.push(onSnapshot(ref, snap => {
    state[key] = snap.docs.map(d => ({ ...d.data(), id: d.id }));
    renderTrips(); if (key === "bookmarks") renderExplore(); refreshDialog();
  }, failed(`load ${key}`)));
}
onAuthStateChanged(auth, u => {
  unsubs.forEach(f => f()); unsubs = [];
  Object.assign(state, { user: u, itineraries: [], bookmarks: [], reviews: [] });
  if (u) {
    if (!signingUp) syncProfile(u).catch(failed("save your profile"));
    watch(collection(db, "users", u.uid, "itineraries"), "itineraries");
    watch(collection(db, "users", u.uid, "bookmarks"), "bookmarks");
    watch(collection(db, "reviews"), "reviews");
  }
  renderTrips(); renderExplore(); renderDashboard(); refreshDialog();
});
async function toggleSave(id) {
  if (!state.user) return toast("Sign in with Google to save bookmarks to the cloud.");
  const s = SPOTS.find(x => x.id === id), ref = doc(db, "users", state.user.uid, "bookmarks", id);
  try {
    if (saved(id)) { await deleteDoc(ref); toast("Removed from saved places"); }
    else { await setDoc(ref, { userId: state.user.uid, targetId: id, targetType: "spot", title: s.name, category: s.category, createdAt: serverTimestamp() }); toast("Saved to your places!"); }
  } catch (e) { failed("update saved places")(e); }
}
async function createTrip(title, dateStr, notes, itemsCount = 1) {
  if (!state.user) return toast("Sign in with Google to create and sync itineraries");
  await addDoc(collection(db, "users", state.user.uid, "itineraries"),
    { userId: state.user.uid, title: title.slice(0, 120), dateStr: dateStr.slice(0, 50), notes, itemsCount, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  toast(`Trip '${title}' created!`);
}

/* ---------- Sign up / sign in ---------- */
let signingUp = false;
const AUTH_ERRORS = {
  "auth/email-already-in-use": "That email already has an account. Sign in instead.",
  "auth/invalid-credential": "Wrong email or password.",
  "auth/invalid-email": "Enter a valid email address.",
  "auth/weak-password": "Use at least 6 characters for the password.",
  "auth/operation-not-allowed": "Email sign-in is not enabled in Firebase yet."
};
function openAuth(mode = "in") {
  const up = mode === "up";
  openDialog(() => `<h2>${up ? "Sign Up" : "Sign In"}</h2><form data-form="${up ? "up" : "in"}">
    ${up ? `<label>Name<input name="name" maxlength="100" required autocomplete="name"></label>` : ""}
    <label>Email<input name="email" type="email" required autocomplete="email"></label>
    <label>Password<input name="password" type="password" minlength="6" required autocomplete="${up ? "new-password" : "current-password"}"></label>
    <button class="main full">${up ? "Create account" : "Sign in"}</button></form>
    <div class="pair"><button data-act="google"><img src="google.webp" alt="">Google</button><button data-act="auth" data-id="${up ? "in" : "up"}">${up ? "I have an account" : "Create an account"}</button></div>
    ${up ? "" : `<button class="full gap" data-act="reset">Forgot password</button>`}
    <button class="full gap" data-act="close">Close</button>`);
}
async function emailAuth(mode, v) {
  if (mode === "up") {
    signingUp = true;
    try {
      const { user } = await createUserWithEmailAndPassword(auth, v.email, v.password);
      await updateProfile(user, { displayName: v.name.trim() });
      await syncProfile(user).catch(failed("save your profile"));
    } finally { signingUp = false; }
    renderTrips(); renderDashboard();
  } else await signInWithEmailAndPassword(auth, v.email, v.password);
  dlg.close();
  showTab("dashboard");
  toast(mode === "up" ? "Account created!" : "Signed in successfully!");
}
function resetPassword() {
  const email = dlg.querySelector("[name=email]").value.trim();
  if (!email) return toast("Type your email first");
  sendPasswordResetEmail(auth, email).then(() => toast("If that account exists, a reset email was sent."), e => toast(AUTH_ERRORS[e.code] || e.code));
}

/* ---------- Dashboard, Food, Activities ---------- */
function renderDashboard() {
  const u = state.user;
  const tile = (tab, icon, name) => `<button class="card" data-act="go" data-id="${tab}">${icon}<br><b>${name}</b></button>`;
  $("#dashboard").innerHTML = `<img class="hero" src="hero.jpg" alt="Calatagan coast">
    <h2>${u ? `Mabuhay, ${esc(u.displayName || "Traveler")}!` : "Mabuhay!"}</h2>
    ${u ? "" : `<p class="row"><button class="main" data-act="auth" data-id="up">Sign Up</button><button data-act="auth" data-id="in">Sign In</button></p>`}
    <div class="grid">${tile("explore", "🧭", "Places")}${tile("food", "🍽️", "Food")}${tile("activities", "🏄", "Activities")}${tile("events", "📅", "Events")}${tile("transit", "🚌", "Transit")}${tile("trips", "🧳", "My Trips")}</div>
    ${u ? `<p class="muted">${state.itineraries.length} trips • ${state.bookmarks.length} saved places</p>` : ""}`;
}
const mapsLink = q => `<a class="btn" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}">Find on Google Maps</a>`;
function renderFood() {
  $("#food").innerHTML = `<h2>Food in Calatagan</h2><p class="muted">Taken from online listings and not verified. Check that a place is open before going.</p>` +
    FOOD.map(f => `<article class="card"><h3>${esc(f.name)}</h3><p><small>${esc(f.info)}</small></p>${mapsLink(`${f.name}, Calatagan, Batangas`)}</article>`).join("");
}
function renderActivities() {
  $("#activities").innerHTML = `<h2>Things to Do</h2>` + ACTIVITIES.map(([name, id, text]) => `<article class="card"><h3>${esc(name)}</h3><p>${esc(text)}</p>
    <small>📍 ${esc(SPOTS.find(s => s.id === id).name)}</small><p><button data-act="spot" data-id="${id}">View place</button></p></article>`).join("");
}
const FOOD = [
  { name: "Mama Mia Pizzeria", info: "Pizza and Italian • Apacible Hwy cor. G. Ternida St." },
  { name: "Kusina Ni Ram", info: "Fast food" },
  { name: "PIT STOP - Goto.Lomi.Silog.ATBP", info: "Filipino • Barangay Balibago" },
  { name: "Asbok Sizzling Hub", info: "Filipino" },
  { name: "Cuetorico Lomihauz", info: "Apacible St." }
];
const ACTIVITIES = [
  ["Sunset viewing", "cape_santiago", "Catch golden hour from the lighthouse headland."],
  ["Beach camping", "manuel_uy", "Pitch a tent by the sea and stargaze."],
  ["Sandbar island hopping", "little_boracay", "Charter a banca, weather and tide permitting."],
  ["Mangrove walk and kayaking", "ang_pulo", "Bamboo boardwalk, mangrove canals and birdwatching."],
  ["ATV and kayak rentals", "stilts_beach", "Trails and water activities at the resort."],
  ["Water park day", "aquaria_waterpark", "Giant slide, pools and beachfront."]
];

/* ---------- Events wiring ---------- */
function showTab(tab) {
  document.querySelectorAll("main section").forEach(s => s.hidden = s.id !== tab);
  document.querySelectorAll("nav button").forEach(b => b.classList.toggle("on", b.dataset.tab === tab));
  if (tab === "explore") renderExplore();
  scrollTo(0, 0);
}
const actions = {
  ai: openAi, about: openAbout, close: () => dlg.close(),
  account: () => state.user ? showTab("trips") : openAuth("in"),
  go: showTab, auth: openAuth, google: () => signIn().then(() => { if (auth.currentUser) dlg.close(); }), reset: resetPassword,
  signin: () => openAuth("in"), signout: () => signOut(auth).then(() => { showTab("dashboard"); toast("Signed out"); }),
  view: () => { state.listView = !state.listView; renderExplore(); },
  cat: id => { state.cat = id; renderExplore(); },
  spot: openSpot, save: toggleSave, review: openReview, newTrip: openTrip, prompt: ask,
  route: id => { state.route = state.route === id ? null : id; state.listView = false; dlg.close(); showTab("explore"); },
  rsvp: id => { const had = state.rsvps.delete(id); if (!had) state.rsvps.add(id); renderEvents(); toast(had ? "RSVP removed" : "RSVP confirmed! Added to your schedule."); },
  addEvent: id => { const e = EVENTS.find(x => x.id === id); createTrip(e.title, e.date, `Venue: ${e.venue} • Time: ${e.time}`).catch(failed("create trip")); },
  delTrip: id => deleteDoc(doc(db, "users", state.user.uid, "itineraries", id)).then(() => toast("Trip itinerary removed"), failed("delete trip")),
  fare: () => { state.from = $("#from").value; state.to = $("#to").value; state.fare = fareFor(state.to); renderTransit(); },
  type: id => { state.type = id || null; renderTransit(); },
  preset: id => { state.budget = id; $("#budget").value = id; renderPackages(); }
};
document.addEventListener("click", e => {
  const b = e.target.closest("[data-act],[data-tab]");
  if (!b) return;
  if (b.dataset.tab) showTab(b.dataset.tab); else actions[b.dataset.act](b.dataset.id);
});
document.addEventListener("input", e => {
  if (e.target.id === "search") { state.query = e.target.value; renderExplore(); }
  if (e.target.id === "budget") { state.budget = e.target.value; renderPackages(); }
});
document.addEventListener("submit", async e => {
  e.preventDefault();
  const form = e.target, v = Object.fromEntries(new FormData(form)), button = form.querySelector("button");
  if (form.dataset.form === "chat") { if (v.q.trim()) ask(v.q.trim()); return; }
  button.disabled = true;
  try {
    if (form.dataset.form === "up" || form.dataset.form === "in") { await emailAuth(form.dataset.form, v); return; }
    if (form.dataset.form === "trip") {
      if (!v.title.trim()) return toast("Please enter a title for your trip");
      await createTrip(v.title.trim(), v.dateStr, v.notes, Math.trunc(Number(v.itemsCount)) || 1);
    } else {
      if (!v.comment.trim()) return toast("Please write a short review or tip");
      const s = SPOTS.find(x => x.id === form.dataset.id), u = state.user;
      await addDoc(collection(db, "reviews"), { userId: u.uid, userName: (u.displayName || "Calatagan Traveler").slice(0, 100), targetId: s.id, targetName: s.name,
        rating: Number(v.rating), comment: v.comment.trim(), createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
      toast("Thank you! Review published.");
    }
    dlg.close();
  } catch (err) {
    if (err.code?.startsWith("auth/")) toast(AUTH_ERRORS[err.code] || `Sign-in problem (${err.code})`);
    else failed("save")(err);
  }
  finally { button.disabled = false; }
});

$("#tideLine").textContent = "💧 Batangas";
renderDashboard(); renderFood(); renderActivities(); renderEvents(); renderTransit(); renderTrips();
