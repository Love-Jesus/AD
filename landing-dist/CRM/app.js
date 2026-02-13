// app.js
// Vanilla CRM (Firebase Hosting) + Firestore (namespaced under abiloo-DATA/crm)
// Includes: create/edit/delete lead, status filters, follow-up date, notes timeline, CSV import/export
// Login: lightweight JS gate (NOT real security). If you later want real security, swap to Firebase Auth.

import { firebaseConfig, USERS } from "./config.js?v=2026-02-05-3";

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js";
import {
  getFirestore,
  collection,
  doc,
  addDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
  query,
  orderBy,
  where,
  limit,
  startAfter,
  onSnapshot,
  getDoc,
  getDocs,
  Timestamp,
  writeBatch,
  arrayUnion,
  arrayRemove
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js";

// -----------------------------
// Lightweight "login gate"
// -----------------------------
const loginView = document.getElementById("loginView");
const appView = document.getElementById("appView");
const loginUser = document.getElementById("loginUser");
const loginPass = document.getElementById("loginPass");
const btnLogin = document.getElementById("btnLogin");
const btnLogout = document.getElementById("btnLogout");
const loginError = document.getElementById("loginError");
const whoami = document.getElementById("whoami");

function setSession(username) {
  setCookie("abiloo_crm_user", username, 30);
  try {
    localStorage.setItem("abiloo_crm_user", username);
  } catch {}
}
function getSessionUser() {
  return getCookie("abiloo_crm_user") || (function(){
    try { return localStorage.getItem("abiloo_crm_user"); } catch { return null; }
  })();
}
function clearSession() {
  deleteCookie("abiloo_crm_user");
  try { localStorage.removeItem("abiloo_crm_user"); } catch {}
}
function validCreds(u, p) {
  return USERS.some((x) => x.username === u && x.password === p);
}
function showApp(username) {
  loginView.classList.add("hidden");
  appView.classList.remove("hidden");
  whoami.textContent = `Signed in as ${username}`;
}
function showLogin() {
  appView.classList.add("hidden");
  loginView.classList.remove("hidden");
}

// -----------------------------
// Cookie helpers (lightweight persistence)
// -----------------------------
function setCookie(name, value, days) {
  const expires = new Date(Date.now() + days * 864e5).toUTCString();
  document.cookie = `${encodeURIComponent(name)}=${encodeURIComponent(value)}; expires=${expires}; path=/; SameSite=Lax`;
}
function getCookie(name) {
  const key = `${encodeURIComponent(name)}=`;
  const parts = (document.cookie || "").split("; ");
  for (const part of parts) {
    if (part.startsWith(key)) return decodeURIComponent(part.slice(key.length));
  }
  return null;
}
function deleteCookie(name) {
  document.cookie = `${encodeURIComponent(name)}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/; SameSite=Lax`;
}

// -----------------------------
// Firebase init
// -----------------------------
const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

// Namespace all CRM data here:
// abiloo-DATA (collection) / crm (doc) / leads (collection) / {leadId}
const ROOT = doc(db, "abiloo-DATA", "crm");
const LEADS = collection(ROOT, "leads");

// -----------------------------
// UI elements
// -----------------------------
const rowsEl = document.getElementById("rows");
const tableWrapEl = document.querySelector(".tableWrap");
const emptyEl = document.getElementById("empty");
const emptyTitle = document.getElementById("emptyTitle");
const searchEl = document.getElementById("search");
const countPill = document.getElementById("countPill");
const statusChipsEl = document.getElementById("statusChips");
const listSwitchEl = document.getElementById("listSwitch");
const btnNew = document.getElementById("btnNew");
const btnDelete = document.getElementById("btnDelete");
const btnDoNotContact = document.getElementById("btnDoNotContact");
const btnImportCsv = document.getElementById("btnImportCsv");

const f_status = document.getElementById("f_status");
const f_email = document.getElementById("f_email");
const f_phone = document.getElementById("f_phone");
const f_followup = document.getElementById("f_followup");

const detailTitle = document.getElementById("detailTitle");
const detailSub = document.getElementById("detailSub");

const noteText = document.getElementById("noteText");
const btnAddNote = document.getElementById("btnAddNote");
const notesEl = document.getElementById("notes");

const btnContactedToday = document.getElementById("btnContactedToday");
const detailPanel = document.getElementById("detailPanel");
const f_revenue_text = document.getElementById("f_revenue_text");
const f_city_text = document.getElementById("f_city_text");
const f_orgnr_text = document.getElementById("f_orgnr_text");
const f_employees_text = document.getElementById("f_employees_text");
const contactName = document.getElementById("contactName");
const contactPhone = document.getElementById("contactPhone");
const btnAddContact = document.getElementById("btnAddContact");
const contactsList = document.getElementById("contactsList");

const flt_emp_min = document.getElementById("flt_emp_min");
const flt_emp_max = document.getElementById("flt_emp_max");
const flt_rev_min = document.getElementById("flt_rev_min");
const flt_city = document.getElementById("flt_city");
const flt_has_phone = document.getElementById("flt_has_phone");
const flt_has_email = document.getElementById("flt_has_email");
const flt_has_website = document.getElementById("flt_has_website");
const btnClearFilters = document.getElementById("btnClearFilters");
const flt_due = document.getElementById("flt_due");
const flt_due_wrap = document.getElementById("flt_due_wrap");
const FILTER_STORAGE_KEY = "abiloo_crm_filters";

// -----------------------------
// State
// -----------------------------
const STATUSES = [
  { key: "new", label: "New", dot: "#2f81ff" },
  { key: "contacted", label: "Contacted", dot: "#38bdf8" },
  { key: "won", label: "Won", dot: "#22c55e" },
  { key: "lost", label: "Lost", dot: "#ff4d4d" },
  { key: "do_not_contact", label: "Do not contact", dot: "#f59e0b" }
];

let activeStatus = "all";
let sortKey = "name";
let sortDir = "asc";
let activeList = "se";
let leads = [];
let selectedLeadId = null;
let unsubLeads = null;
let unsubNotes = null;
let csvImporting = false;
const PAGE_SIZE = 200;
let lastVisible = null;
let canLoadMore = false;
let loadingMore = false;
let listQueryKey = null;
let backfillRunning = false;
const BACKFILL_BATCH = 400;
let useListQuery = true;
const CSV_PATH = "/CRM/new.csv";
const NORWAY_CSV_PATH = "/CRM/brreg_companies.csv";
const CSV_IMPORTED_KEY_PREFIX = "abiloo_crm_imported_csv_";
const LIST_STORAGE_KEY = "abiloo_crm_list";
const LISTS = [
  { key: "se", label: "Sverige", csv: CSV_PATH },
  { key: "no", label: "Norge", csv: NORWAY_CSV_PATH }
];

// -----------------------------
// Helpers
// -----------------------------
function sanitize(s) {
  return (s || "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));
}

function fmtDate(ts) {
  if (!ts) return "-";
  const d = ts.toDate ? ts.toDate() : new Date(ts);
  if (Number.isNaN(d.getTime())) return "-";
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function fmtDateTime(ts) {
  if (!ts) return "-";
  const d = ts.toDate ? ts.toDate() : new Date(ts);
  if (Number.isNaN(d.getTime())) return "-";
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mi = String(d.getMinutes()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd} ${hh}:${mi}`;
}

function dateKey(ts) {
  if (!ts) return null;
  const d = ts.toDate ? ts.toDate() : new Date(ts);
  if (Number.isNaN(d.getTime())) return null;
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function parseYYYYMMDD(s) {
  if (!s) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.trim());
  if (!m) return null;
  const [_, y, mo, d] = m;
  const dt = new Date(Number(y), Number(mo) - 1, Number(d));
  if (Number.isNaN(dt.getTime())) return null;
  return dt;
}

function cleanValue(v) {
  if (v === null || v === undefined) return "";
  const s = String(v).trim();
  if (!s) return "";
  if (s.toLowerCase() === "null") return "";
  return s;
}

function pickField(obj, keys = []) {
  for (const key of keys) {
    if (!key) continue;
    if (obj[key] !== undefined && obj[key] !== null && String(obj[key]).trim() !== "") return obj[key];
  }
  return "";
}

function cleanOrgNumber(v) {
  const raw = cleanValue(v);
  if (!raw) return "";
  const digits = raw.replace(/\D/g, "");
  return digits || "";
}

function getName(lead) {
  return lead.name ?? lead.companyName ?? lead.COMPANYNAME ?? lead.companyname ?? "";
}

function getPhone(lead) {
  return lead.phone ?? lead.PHONENUMBER ?? lead.phonenumber ?? "";
}

function getEmail(lead) {
  return lead.email ?? lead.EMAIL ?? lead.emailaddress ?? "";
}

function getWebsite(lead) {
  return lead.website ?? lead.WEBADDRESS ?? lead.webaddress ?? "";
}

function getCity(lead) {
  return lead.visitCity ?? lead.visit_city ?? lead.postalCity ?? lead.postal_city ?? lead.city ?? lead.City ?? lead.TOWN ?? lead.town ?? "";
}

function getEmployeesRaw(lead) {
  return lead.employees ?? lead.employeeCount ?? lead.employees_count ?? lead.employee_count ?? lead.NBR_OF_EMLOYEES_INT ?? lead.NBR_OF_EMPLOYEES_INT ?? lead.nbr_of_emloyees_int ?? lead.nbr_of_employees_int ?? lead.NBR_OF_EMPLOYEES_ACCOUNT ?? lead.nbr_of_employees_account ?? null;
}

function parseEmployees(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const s = String(value).toLowerCase();
  const cleaned = s.replace("anställda", "").trim();
  const range = /(\d+)\s*-\s*(\d+)/.exec(cleaned);
  if (range) return Number(range[2]);
  const single = /(\d+)/.exec(cleaned);
  return single ? Number(single[1]) : null;
}

function formatEmployees(value) {
  if (value === null || value === undefined) return "";
  const parsed = parseEmployees(value);
  if (parsed !== null) return String(parsed);
  if (typeof value === "number") return String(value);
  const s = String(value).trim();
  return s || "";
}

function getRevenue(lead) {
  return lead.revenueLatest ?? lead.revenue_latest ?? lead.revenue ?? lead.NET_TURNOVER ?? lead.net_turnover ?? null;
}

function formatRevenue(value) {
  const n = parseNum(value);
  if (n === null) return "";
  const inMillions = Math.round(n / 1000);
  return `${inMillions} mill`;
}

function getOrgNr(lead) {
  return lead.orgnr ?? lead.orgNr ?? lead.org_nr ?? lead.organizationNumber ?? lead.ORGNUMBER ?? lead.orgnumber ?? "";
}

function sortValue(lead, key) {
  switch (key) {
    case "name":
      return String(getName(lead) || "").toLowerCase();
    case "city":
      return String(getCity(lead) || "").toLowerCase();
    case "phone":
      return String(getPhone(lead) || "").toLowerCase();
    case "email":
      return String(getEmail(lead) || "").toLowerCase();
    case "emp":
      return parseEmployees(getEmployeesRaw(lead)) ?? -Infinity;
    case "rev":
      return parseNum(getRevenue(lead)) ?? -Infinity;
    case "status": {
      const order = ["new", "contacted", "won", "lost", "do_not_contact"];
      return order.indexOf(lead.status || "new");
    }
    case "followup": {
      const d = lead.nextFollowUpAt?.toDate
        ? lead.nextFollowUpAt.toDate()
        : lead.nextFollowUpAt
          ? new Date(lead.nextFollowUpAt)
          : null;
      return d ? d.getTime() : Infinity;
    }
    default:
      return String(lead.name || "").toLowerCase();
  }
}

function updateSortIndicators() {
  const headers = document.querySelectorAll("th[data-sort]");
  headers.forEach((th) => {
    const key = th.getAttribute("data-sort");
    th.classList.add("sortable");
    if (!th.dataset.label) {
      th.dataset.label = th.textContent.replace(/[▲▼]/g, "").trim();
    }
    th.dataset.dir = "";
    th.textContent = th.dataset.label;
    if (key === sortKey) {
      th.dataset.dir = sortDir;
      th.textContent = `${th.dataset.label} ${sortDir === "asc" ? "▲" : "▼"}`;
    }
  });
}

function bindSortHeaders() {
  const headers = document.querySelectorAll("th[data-sort]");
  headers.forEach((th) => {
    th.classList.add("sortable");
    if (th.dataset.sortBound) return;
    th.dataset.sortBound = "1";
    th.addEventListener("click", () => {
      const key = th.getAttribute("data-sort");
      if (!key) return;
      if (sortKey === key) {
        sortDir = sortDir === "asc" ? "desc" : "asc";
      } else {
        sortKey = key;
        sortDir = "asc";
      }
      updateSortIndicators();
      renderTable();
    });
  });
  updateSortIndicators();
}

function parseNum(v) {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  if (!s) return null;
  const n = Number(s.replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

function normalizeHeader(h) {
  return String(h || "").replace(/^\uFEFF/, "").trim().toLowerCase();
}

function parseCSV(text, delimiter = ",") {
  const rows = [];
  let row = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === "\"") {
        if (text[i + 1] === "\"") {
          cur += "\"";
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cur += c;
      }
      continue;
    }
    if (c === "\"") {
      inQuotes = true;
      continue;
    }
    if (c === delimiter) {
      row.push(cur);
      cur = "";
      continue;
    }
    if (c === "\n") {
      row.push(cur);
      rows.push(row);
      row = [];
      cur = "";
      continue;
    }
    if (c === "\r") continue;
    cur += c;
  }
  row.push(cur);
  rows.push(row);
  return rows.filter((r) => r.some((cell) => String(cell || "").trim() !== ""));
}

function normalizeCsvLead(record) {
  const name = cleanValue(pickField(record, ["companyname", "company_name", "name"]));
  const orgnr = cleanOrgNumber(pickField(record, ["orgnumber", "orgnr", "organizationnumber"]));
  const city = cleanValue(pickField(record, ["town", "city", "postalcity", "postal_city", "business_poststed", "postal_poststed"]));
  const email = cleanValue(pickField(record, ["email", "emailaddress"])).toLowerCase();
  const phone = cleanValue(pickField(record, ["phonenumber", "phone", "telephone", "mobile"]));
  const website = cleanValue(pickField(record, ["webaddress", "website", "url"]));
  const employeesRaw = pickField(record, ["nbr_of_emloyees_int", "nbr_of_employees_int", "nbr_of_employees_account", "employees"]);
  const employees = parseEmployees(employeesRaw);
  const revenue = parseNum(pickField(record, ["net_turnover", "revenue", "revenue_latest"]));
  const address = cleanValue(pickField(record, ["address", "business_address", "postal_address"]));
  const zipcode = cleanValue(pickField(record, ["zipcode", "zip", "business_postnr", "postal_postnr"]));
  const county = cleanValue(pickField(record, ["county"]));
  const community = cleanValue(pickField(record, ["community", "business_municipality", "postal_municipality"]));
  const registrationDate = cleanValue(pickField(record, ["registrationdate"]));
  const legalForm = cleanValue(pickField(record, ["legalgrouptext", "type_desc"]));

  return {
    name,
    orgnr,
    city,
    email,
    phone,
    website,
    employees: employees ?? employeesRaw ?? "",
    revenue: revenue ?? "",
    address,
    zipcode,
    county,
    community,
    registrationDate,
    legalForm
  };
}

function safeDocIdFromExternalKey(s) {
  const v = String(s || "").trim();
  if (!v) return null;
  const digits = v.replace(/\D/g, "");
  if (!digits) return null;
  return `org_${digits}`;
}

function safeDocIdForList(s, listKey) {
  const v = String(s || "").trim();
  if (!v) return null;
  const digits = v.replace(/\D/g, "");
  if (!digits) return null;
  return `list_${listKey}_${digits}`;
}

function statusLabel(status) {
  const info = STATUSES.find((x) => x.key === status) || STATUSES[0];
  return info.label;
}

function statusTag(status) {
  const info = STATUSES.find((x) => x.key === status) || STATUSES[0];
  return `<span class="tag"><span class="dot" style="background:${info.dot}"></span>${info.label}</span>`;
}

function leadListKey(lead) {
  return lead.listKey || "se";
}

function loadActiveList() {
  try {
    const stored = localStorage.getItem(LIST_STORAGE_KEY);
    if (stored && LISTS.some((l) => l.key === stored)) {
      activeList = stored;
    }
  } catch {}
}

function setActiveList(key) {
  if (!LISTS.some((l) => l.key === key)) return;
  activeList = key;
  try {
    localStorage.setItem(LIST_STORAGE_KEY, key);
  } catch {}
  updateListButtons();
  renderTable();
  maybeAutoImportActiveList();
  backfillMissingListKeys();
  if (!appView.classList.contains("hidden")) {
    useListQuery = true;
    startLeadsListener();
  }
}

function updateListButtons() {
  if (!listSwitchEl) return;
  const buttons = listSwitchEl.querySelectorAll("[data-list]");
  buttons.forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.list === activeList);
  });
}

function mergeLeadsById(current, incoming) {
  const map = new Map();
  for (const lead of current) map.set(lead.id, lead);
  for (const lead of incoming) map.set(lead.id, lead);
  return Array.from(map.values());
}

function listHasLeads(key) {
  return leads.some((l) => leadListKey(l) === key);
}

function maybeAutoImportActiveList() {
  const listInfo = LISTS.find((l) => l.key === activeList);
  if (!listInfo?.csv) return;
  if (listHasLeads(activeList)) return;
  importCsvLeads({
    listKey: activeList,
    path: listInfo.csv,
    sourceLabel: listInfo.csv.split("/").pop() || listInfo.csv
  });
}

async function backfillMissingListKeys() {
  if (backfillRunning) return;
  backfillRunning = true;
  try {
    let didWork = false;
    while (true) {
      const q = query(LEADS, where("listKey", "==", null), limit(BACKFILL_BATCH));
      const snap = await getDocs(q);
      if (snap.empty) break;
      didWork = true;
      const batch = writeBatch(db);
      snap.forEach((d) => {
        const data = d.data() || {};
        const source = String(data.source || "").toLowerCase();
        const inferred = source.includes("brreg") ? "no" : "se";
        batch.update(d.ref, { listKey: inferred });
      });
      await batch.commit();
      if (snap.size < BACKFILL_BATCH) break;
    }
    if (didWork) {
      renderTable();
      startLeadsListener();
    }
  } catch (e) {
    console.error("Backfill listKey failed", e);
  } finally {
    backfillRunning = false;
  }
}

async function importCsvText({ text, listKey, sourceLabel }) {
  const headerLine = (text.split(/\r?\n/, 1)[0] || "");
  const commaCount = (headerLine.match(/,/g) || []).length;
  const semiCount = (headerLine.match(/;/g) || []).length;
  const delimiter = semiCount > commaCount ? ";" : ",";
  const rows = parseCSV(text, delimiter);
  if (rows.length < 2) return 0;

  const headers = rows[0].map(normalizeHeader);
  const leadsToWrite = [];
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    if (!row || !row.length) continue;
    const record = {};
    headers.forEach((h, idx) => {
      record[h] = row[idx] ?? "";
    });
    const normalized = normalizeCsvLead(record);
    if (!normalized.name && !normalized.orgnr) continue;
    leadsToWrite.push(normalized);
  }

  const batchSize = 400;
  for (let i = 0; i < leadsToWrite.length; i += batchSize) {
    const batch = writeBatch(db);
    const chunk = leadsToWrite.slice(i, i + batchSize);
    chunk.forEach((lead) => {
      const docId = safeDocIdForList(lead.orgnr, listKey);
      const ref = docId ? doc(LEADS, docId) : doc(LEADS);
      batch.set(ref, {
        ...lead,
        listKey,
        source: sourceLabel,
        importedAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      }, { merge: true });
    });
    await batch.commit();
  }

  return leadsToWrite.length;
}

async function importCsvLeads({ force = false, listKey = "se", path = CSV_PATH, sourceLabel = "new.csv", buttonEl = null } = {}) {
  if (csvImporting) return;
  csvImporting = true;
  const targetBtn = buttonEl || btnImportCsv;
  const prevLabel = targetBtn ? targetBtn.textContent : "";
  if (targetBtn) {
    targetBtn.disabled = true;
    targetBtn.textContent = "Importing…";
  }
  try {
    if (!force) {
      try {
        const existing = localStorage.getItem(`${CSV_IMPORTED_KEY_PREFIX}${listKey}`);
        if (existing) return;
      } catch {}
    }
    const res = await fetch(path, { cache: "no-store" });
    if (!res.ok) throw new Error(`Failed to load ${path}: ${res.status}`);
    const text = await res.text();
    await importCsvText({ text, listKey, sourceLabel });
    try {
      localStorage.setItem(`${CSV_IMPORTED_KEY_PREFIX}${listKey}`, new Date().toISOString());
    } catch {}
  } catch (e) {
    console.error("CSV import failed", e);
  } finally {
    csvImporting = false;
    if (targetBtn) {
      targetBtn.disabled = false;
      targetBtn.textContent = prevLabel || "Import Sverige (new.csv)";
    }
  }
}


function renderStatusChips() {
  if (!statusChipsEl) return;
  const items = [{ key: "all", label: "All" }, ...STATUSES];
  statusChipsEl.innerHTML = "";
  for (const s of items) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `statusChip status-${s.key}` + (activeStatus === s.key ? " active" : "");
    btn.textContent = s.label;
    btn.onclick = () => {
      activeStatus = activeStatus === s.key ? "all" : s.key;
      renderStatusChips();
      saveFilters();
      renderTable();
    };
    statusChipsEl.appendChild(btn);
  }
}

function bindListSwitch() {
  if (!listSwitchEl) return;
  listSwitchEl.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-list]");
    if (!btn) return;
    setActiveList(btn.dataset.list);
  });
  updateListButtons();
}

function readFilters() {
  try {
    const raw = localStorage.getItem(FILTER_STORAGE_KEY);
    if (!raw) return;
    const data = JSON.parse(raw);
    activeStatus = data.status || "all";
    renderStatusChips();
    if (searchEl) searchEl.value = data.search || "";
    if (flt_due) flt_due.checked = !!data.due;
    syncDueToggle();
    if (flt_emp_min) flt_emp_min.value = data.empMin ?? "";
    if (flt_emp_max) flt_emp_max.value = data.empMax ?? "";
    if (flt_rev_min) flt_rev_min.value = data.revMin ?? "";
    if (flt_city) flt_city.value = data.city || "";
    if (flt_has_phone) flt_has_phone.checked = !!data.hasPhone;
    if (flt_has_email) flt_has_email.checked = !!data.hasEmail;
    if (flt_has_website) flt_has_website.checked = !!data.hasWebsite;
  } catch (e) {
    console.error("Failed to load filters", e);
  }
}

function saveFilters() {
  const payload = {
    search: searchEl?.value || "",
    status: activeStatus,
    due: !!flt_due?.checked,
    empMin: flt_emp_min?.value,
    empMax: flt_emp_max?.value,
    revMin: flt_rev_min?.value,
    city: flt_city?.value,
    hasPhone: !!flt_has_phone?.checked,
    hasEmail: !!flt_has_email?.checked,
    hasWebsite: !!flt_has_website?.checked
  };
  try {
    localStorage.setItem(FILTER_STORAGE_KEY, JSON.stringify(payload));
  } catch (e) {
    console.error("Failed to save filters", e);
  }
}

function syncDueToggle() {
  if (!flt_due_wrap) return;
  flt_due_wrap.classList.toggle("active", !!flt_due?.checked);
}

function setDetailEnabled(enabled) {
  for (const el of [f_status, f_email, f_phone, f_followup, noteText]) {
    el.disabled = !enabled;
  }
  if (contactName) contactName.disabled = !enabled;
  if (contactPhone) contactPhone.disabled = !enabled;
  if (btnAddContact) btnAddContact.disabled = !enabled;
  btnDelete.disabled = !enabled;
  btnAddNote.disabled = !enabled;
  btnContactedToday.disabled = !enabled;
  if (btnDoNotContact) btnDoNotContact.disabled = !enabled;
}

function clearDetail() {
  selectedLeadId = null;
  detailTitle.textContent = "Select a lead";
  detailSub.textContent = "Click a row to view/edit";
  f_status.value = "new";
  f_email.value = "";
  f_phone.value = "";
  f_email.value = "";
  f_phone.value = "";
  f_followup.value = "";
  noteText.value = "";
  notesEl.innerHTML = "";
  if (f_city_text) f_city_text.textContent = "—";
  if (f_orgnr_text) f_orgnr_text.textContent = "—";
  if (f_employees_text) f_employees_text.textContent = "—";
  if (f_revenue_text) f_revenue_text.textContent = "—";
  if (contactsList) contactsList.innerHTML = "";
  if (contactName) contactName.value = "";
  if (contactPhone) contactPhone.value = "";
  setDetailEnabled(false);

  if (unsubNotes) {
    unsubNotes();
    unsubNotes = null;
  }
}

async function updateLead(fields) {
  if (!selectedLeadId) return;
  await updateDoc(doc(LEADS, selectedLeadId), {
    ...fields,
    updatedAt: serverTimestamp()
  });
}

// -----------------------------
// Table
// -----------------------------
function renderTable() {
  const q = (searchEl.value || "").toLowerCase().trim();

  let rows = leads.slice().filter((l) => leadListKey(l) === activeList);
  if (activeStatus !== "all") rows = rows.filter((l) => l.status === activeStatus);

  const empMin = parseNum(flt_emp_min?.value);
  const empMax = parseNum(flt_emp_max?.value);
  const revMin = parseNum(flt_rev_min?.value);
  const cityQ = (flt_city?.value || "").toLowerCase().trim();
  const mustHavePhone = !!flt_has_phone?.checked;
  const mustHaveEmail = !!flt_has_email?.checked;
  const mustHaveWebsite = !!flt_has_website?.checked;
  const dueOnly = !!flt_due?.checked;
  const todayKey = dueOnly ? dateKey(new Date()) : null;

  rows = rows.filter((l) => {
    const employees = parseEmployees(getEmployeesRaw(l));
    const revenueLatest = parseNum(getRevenue(l));
    const city = String(getCity(l) || "").toLowerCase();
    const followKey = dateKey(l.nextFollowUpAt);

    if (empMin !== null && (employees === null || employees < empMin)) return false;
    if (empMax !== null && (employees === null || employees > empMax)) return false;
    if (revMin !== null && (revenueLatest === null || revenueLatest < revMin)) return false;
    if (cityQ && !city.includes(cityQ)) return false;
    if (mustHavePhone && !cleanValue(getPhone(l))) return false;
    if (mustHaveEmail && !cleanValue(getEmail(l))) return false;
    if (mustHaveWebsite && !cleanValue(getWebsite(l))) return false;
    if (dueOnly) {
      if (!followKey) return false;
      if (todayKey && followKey > todayKey) return false;
    }
    return true;
  });

  if (q) {
    rows = rows.filter((l) =>
      (getName(l) || "").toLowerCase().includes(q) ||
      (getEmail(l) || "").toLowerCase().includes(q) ||
      (getPhone(l) || "").toLowerCase().includes(q) ||
      String(getOrgNr(l) || "").toLowerCase().includes(q) ||
      String(getCity(l) || "").toLowerCase().includes(q)
    );
  }

  rows.sort((a, b) => {
    const av = sortValue(a, sortKey);
    const bv = sortValue(b, sortKey);
    if (av === bv) return 0;
    if (av > bv) return sortDir === "asc" ? 1 : -1;
    return sortDir === "asc" ? -1 : 1;
  });

  const listLabel = LISTS.find((l) => l.key === activeList)?.label || activeList;
  countPill.textContent = `${listLabel}: ${rows.length} lead${rows.length === 1 ? "" : "s"}`;
  rowsEl.innerHTML = "";
  emptyEl.classList.toggle("hidden", rows.length !== 0);
  if (emptyTitle) emptyTitle.textContent = `No leads in ${listLabel}.`;
  // empty actions removed

  for (const l of rows) {
    const tr = document.createElement("tr");
    const statusKey = l.status || "new";
    tr.className = `status-${statusKey}`;

    const tdName = document.createElement("td");
    tdName.textContent = cleanValue(getName(l)) || "(no name)";

    const tdCity = document.createElement("td");
    tdCity.textContent = cleanValue(getCity(l));

    const tdPhone = document.createElement("td");
    tdPhone.textContent = cleanValue(getPhone(l));

    const tdEmp = document.createElement("td");
    const employeesRaw = getEmployeesRaw(l);
    tdEmp.textContent = formatEmployees(employeesRaw);

    const tdRev = document.createElement("td");
    tdRev.textContent = formatRevenue(getRevenue(l)) || "";

    const tdStatus = document.createElement("td");
    const statusInfo = STATUSES.find((s) => s.key === statusKey) || STATUSES[0];
    const pill = document.createElement("button");
    pill.type = "button";
    pill.className = `statusPill status-${statusKey}`;
    pill.innerHTML = `<span class="dot" style="background:${statusInfo.dot}"></span>${statusInfo.label}`;
    pill.onclick = async (e) => {
      e.stopPropagation();
      const order = ["new", "contacted", "won", "lost", "do_not_contact"];
      const idx = order.indexOf(statusKey);
      const next = order[(idx + 1) % order.length];
      await updateDoc(doc(LEADS, l.id), { status: next, updatedAt: serverTimestamp() });
    };
    tdStatus.appendChild(pill);

    const tdFollow = document.createElement("td");
    const fu = document.createElement("input");
    fu.type = "date";
    fu.className = "cellInput";
    fu.value = dateKey(l.nextFollowUpAt) || "";
    fu.addEventListener("click", (e) => e.stopPropagation());
    fu.addEventListener("keydown", (e) => e.stopPropagation());
    fu.onchange = async (e) => {
      e.stopPropagation();
      const d = parseYYYYMMDD(fu.value);
      await updateDoc(doc(LEADS, l.id), {
        nextFollowUpAt: d ? Timestamp.fromDate(d) : null,
        updatedAt: serverTimestamp()
      });
    };
    tdFollow.appendChild(fu);

    tr.append(tdName, tdCity, tdPhone, tdEmp, tdRev, tdStatus, tdFollow);
    tr.onclick = () => openLead(l.id);
    rowsEl.appendChild(tr);
  }

  if (canLoadMore && rows.length > 0) {
    const tr = document.createElement("tr");
    tr.className = "loadMoreRow";
    const td = document.createElement("td");
    td.colSpan = 7;
    td.textContent = loadingMore ? "Loading more…" : "Scroll to load more…";
    tr.appendChild(td);
    rowsEl.appendChild(tr);
  }

  if (tableWrapEl && canLoadMore && !loadingMore) {
    requestAnimationFrame(() => {
      if (tableWrapEl.scrollHeight <= tableWrapEl.clientHeight + 4) {
        loadMoreLeads();
      }
    });
  }
}

// -----------------------------
// Firestore listeners
// -----------------------------
function startLeadsListener() {
  if (unsubLeads) unsubLeads();

  backfillMissingListKeys();
  leads = [];
  lastVisible = null;
  canLoadMore = false;
  loadingMore = false;
  listQueryKey = activeList;

  const leadsQ = useListQuery
    ? query(
        LEADS,
        where("listKey", "==", activeList),
        orderBy("updatedAt", "desc"),
        limit(PAGE_SIZE)
      )
    : query(LEADS, orderBy("updatedAt", "desc"), limit(PAGE_SIZE));

  unsubLeads = onSnapshot(
    leadsQ,
    (qs) => {
      if (listQueryKey !== activeList) return;
      const items = [];
      qs.forEach((d) => items.push({ id: d.id, ...d.data() }));
      leads = items;
      lastVisible = qs.docs[qs.docs.length - 1] || null;
      canLoadMore = qs.size === PAGE_SIZE;
      maybeAutoImportActiveList();
      renderTable();
    },
    (err) => {
      console.error("Leads listener failed", err);
      if (useListQuery) {
        useListQuery = false;
        startLeadsListener();
      }
    }
  );
}

function stopLeadsListener() {
  if (unsubLeads) unsubLeads();
  unsubLeads = null;
  leads = [];
  lastVisible = null;
  canLoadMore = false;
  loadingMore = false;
  renderTable();
  clearDetail();
}

async function loadMoreLeads() {
  if (loadingMore || !canLoadMore || !lastVisible) return;
  loadingMore = true;
  try {
    const moreQ = useListQuery
      ? query(
          LEADS,
          where("listKey", "==", activeList),
          orderBy("updatedAt", "desc"),
          startAfter(lastVisible),
          limit(PAGE_SIZE)
        )
      : query(
          LEADS,
          orderBy("updatedAt", "desc"),
          startAfter(lastVisible),
          limit(PAGE_SIZE)
        );
    const snap = await getDocs(moreQ);
    const items = [];
    snap.forEach((d) => items.push({ id: d.id, ...d.data() }));
    leads = mergeLeadsById(leads, items);
    lastVisible = snap.docs[snap.docs.length - 1] || lastVisible;
    canLoadMore = snap.size === PAGE_SIZE;
    renderTable();
  } catch (e) {
    console.error("Failed to load more leads", e);
  } finally {
    loadingMore = false;
  }
}

// -----------------------------
// Open lead + notes
// -----------------------------
async function openLead(id) {
  selectedLeadId = id;

  if (unsubNotes) {
    unsubNotes();
    unsubNotes = null;
  }

  // Lead doc is under abiloo-DATA/crm/leads/{id}
  const leadRef = doc(LEADS, id);
  const snap = await getDoc(leadRef);
  if (!snap.exists()) return;

  const l = { id: snap.id, ...snap.data() };
  detailTitle.textContent = cleanValue(getName(l)) || "Lead";
  detailSub.textContent = `Status: ${statusLabel(l.status)}`;

  f_status.value = l.status || "new";
  f_email.value = cleanValue(getEmail(l));
  f_phone.value = cleanValue(getPhone(l));
  if (f_city_text) f_city_text.textContent = cleanValue(getCity(l)) || "—";
  if (f_orgnr_text) f_orgnr_text.textContent = cleanValue(getOrgNr(l)) || "—";
  if (f_employees_text) {
    const employees = getEmployeesRaw(l);
    const label = formatEmployees(employees);
    f_employees_text.textContent = label ? String(label) : "—";
  }
  if (f_revenue_text) {
    const revenue = getRevenue(l);
    const formatted = formatRevenue(revenue);
    f_revenue_text.textContent = formatted || "—";
  }
  f_followup.value = dateKey(l.nextFollowUpAt) || "";
  renderContacts(l.contacts || []);

  setDetailEnabled(true);

  if (btnContactedToday) btnContactedToday.onclick = async () => {
    if (!selectedLeadId) return;
    f_status.value = "contacted";
    detailSub.textContent = `Status: ${statusLabel("contacted")}`;
    await updateLead({
      status: "contacted",
      lastContactedAt: serverTimestamp()
    });
  };
  if (btnDoNotContact) btnDoNotContact.onclick = async () => {
    if (!selectedLeadId) return;
    f_status.value = "do_not_contact";
    detailSub.textContent = `Status: ${statusLabel("do_not_contact")}`;
    await updateLead({
      status: "do_not_contact",
      doNotContactAt: serverTimestamp()
    });
  };

  // Notes subcollection: abiloo-DATA/crm/leads/{id}/notes
  const notesRef = collection(leadRef, "notes");
  const notesQ = query(notesRef, orderBy("createdAt", "desc"));
  unsubNotes = onSnapshot(notesQ, (qs) => {
    const items = [];
    qs.forEach((d) => items.push({ id: d.id, ...d.data() }));
    renderNotes(items);
  });
}

function renderNotes(items) {
  notesEl.innerHTML = "";
  if (!items.length) {
    notesEl.innerHTML = `<div class="empty">No notes yet.</div>`;
    return;
  }
  for (const n of items) {
    const div = document.createElement("div");
    div.className = "noteItem";
    div.innerHTML = `
      <div class="noteMeta">${n.createdAt ? fmtDateTime(n.createdAt) : "-"}</div>
      <div style="white-space:pre-wrap">${sanitize(n.text || "")}</div>
    `;
    notesEl.appendChild(div);
  }
}

function renderContacts(items = []) {
  if (!contactsList) return;
  contactsList.innerHTML = "";
  if (!items.length) {
    contactsList.innerHTML = `<div class="empty">No contacts yet.</div>`;
    return;
  }
  for (const c of items) {
    const div = document.createElement("div");
    div.className = "contactItem";
    div.innerHTML = `
      <span>${sanitize(c.name || "-")}</span>
      <span>${sanitize(c.phone || "-")}</span>
      <button class="btn tiny danger" data-remove="1">✕</button>
    `;
    const btn = div.querySelector("[data-remove]");
    btn.onclick = async (e) => {
      e.stopPropagation();
      if (!selectedLeadId) return;
      await updateDoc(doc(LEADS, selectedLeadId), {
        contacts: arrayRemove({ name: c.name || "", phone: c.phone || "" }),
        updatedAt: serverTimestamp()
      });
      await openLead(selectedLeadId);
    };
    contactsList.appendChild(div);
  }
}

// -----------------------------
// CRUD
// -----------------------------
btnNew && (btnNew.onclick = async () => {
  const ref = await addDoc(LEADS, {
    name: "New lead",
    email: "",
    phone: "",
    website: "",
    orgnr: "",
    profileUrl: "",
    status: "new",
    listKey: activeList,
    nextFollowUpAt: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });
  await openLead(ref.id);
});

// Manual import/upload buttons removed

// Auto-save on change (no Save button)
f_status?.addEventListener("change", () => {
  updateLead({ status: f_status.value });
  detailSub.textContent = `Status: ${statusLabel(f_status.value)}`;
});
f_email?.addEventListener("blur", () => updateLead({ email: f_email.value.trim() }));
f_phone?.addEventListener("blur", () => updateLead({ phone: f_phone.value.trim() }));
const syncFollowupDate = () => {
  if (!f_followup) return;
  const followupDate = parseYYYYMMDD(f_followup.value);
  const nextFollowUpAt = followupDate ? Timestamp.fromDate(followupDate) : null;
  updateLead({ nextFollowUpAt });
};
f_followup?.addEventListener("change", syncFollowupDate);
f_followup?.addEventListener("input", syncFollowupDate);
f_followup?.addEventListener("blur", syncFollowupDate);

btnDelete.onclick = async () => {
  if (!selectedLeadId) return;
  if (!confirm("Delete this lead?")) return;

  const leadRef = doc(LEADS, selectedLeadId);
  const notesRef = collection(leadRef, "notes");
  const noteSnaps = await getDocs(notesRef);

  const batch = writeBatch(db);
  noteSnaps.forEach((d) => batch.delete(d.ref));
  batch.delete(leadRef);
  await batch.commit();
  clearDetail();
};

btnAddNote.onclick = async () => {
  if (!selectedLeadId) return;
  const text = noteText.value.trim();
  if (!text) return;

  const leadRef = doc(LEADS, selectedLeadId);
  await addDoc(collection(leadRef, "notes"), {
    text,
    createdAt: serverTimestamp()
  });
  noteText.value = "";
};

if (btnAddContact) {
  btnAddContact.onclick = async () => {
    if (!selectedLeadId) return;
    const name = (contactName.value || "").trim();
    const phone = (contactPhone.value || "").trim();
    if (!name && !phone) return;

    await updateDoc(doc(LEADS, selectedLeadId), {
      contacts: arrayUnion({ name, phone }),
      updatedAt: serverTimestamp()
    });

    contactName.value = "";
    contactPhone.value = "";
    await openLead(selectedLeadId);
  };
}

searchEl.addEventListener("input", () => {
  renderTable();
  saveFilters();
});
for (const el of [flt_emp_min, flt_emp_max, flt_rev_min, flt_city]) {
  el?.addEventListener("input", () => {
    renderTable();
    saveFilters();
  });
}
for (const el of [flt_has_phone, flt_has_email, flt_has_website]) {
  el?.addEventListener("change", () => {
    renderTable();
    saveFilters();
  });
}
flt_due?.addEventListener("change", () => {
  renderTable();
  saveFilters();
  syncDueToggle();
});
btnClearFilters?.addEventListener("click", () => {
  if (flt_emp_min) flt_emp_min.value = "";
  if (flt_emp_max) flt_emp_max.value = "";
  if (flt_rev_min) flt_rev_min.value = "";
  if (flt_city) flt_city.value = "";
  if (flt_has_phone) flt_has_phone.checked = false;
  if (flt_has_email) flt_has_email.checked = false;
  if (flt_has_website) flt_has_website.checked = false;
  if (flt_due) flt_due.checked = false;
  syncDueToggle();
  activeStatus = "all";
  renderStatusChips();
  renderTable();
  saveFilters();
});

const moreDetails = document.querySelector(".more");
document.addEventListener("click", (e) => {
  if (!moreDetails?.open) return;
  if (!moreDetails.contains(e.target)) moreDetails.open = false;
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && moreDetails?.open) moreDetails.open = false;
});

if (tableWrapEl) {
  tableWrapEl.addEventListener("scroll", () => {
    if (!canLoadMore || loadingMore) return;
    const nearBottom = tableWrapEl.scrollTop + tableWrapEl.clientHeight >= tableWrapEl.scrollHeight - 80;
    if (nearBottom) loadMoreLeads();
  });
}

// -----------------------------
// Login wiring + boot
// -----------------------------
btnLogin.onclick = () => {
  loginError.textContent = "";
  const u = loginUser.value.trim();
  const p = loginPass.value;

  if (!validCreds(u, p)) {
    loginError.textContent = "Wrong username or password.";
    return;
  }
  setSession(u);
  showApp(u);
  startLeadsListener();
};

btnLogout.onclick = () => {
  clearSession();
  stopLeadsListener();
  showLogin();
};

// Boot UI
loadActiveList();
bindListSwitch();
readFilters();
syncDueToggle();
renderTable();
renderStatusChips();
clearDetail();
bindSortHeaders();
updateSortIndicators();

const existing = getSessionUser();
if (existing) {
  showApp(existing);
  startLeadsListener();
} else {
  showLogin();
}
