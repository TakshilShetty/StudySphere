/* StudySphere frontend. One file, no framework, no build step.
   Every screen talks to the real API under /api. Roles are enforced by the server;
   the UI only hides what a role can't use. */
(() => {
'use strict';

/* ───────────────────────── basics ───────────────────────── */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const app = $('#app');
const CATS = [['full_notes', 'Full notes'], ['short_notes', 'Short notes'], ['pyq', 'Previous-year papers'], ['solved_paper', 'Solved papers'], ['important_questions', 'Important questions']];
const CL = Object.fromEntries(CATS);
const WHOLE = ['pyq', 'solved_paper'];
const REASONS = { inappropriate: 'Inappropriate', copyright: 'Copyright problem', wrong_content: 'Wrong or misleading content', spam: 'Spam', low_quality: 'Low quality', duplicate: 'Duplicate', other: 'Something else' };
const VSTATUS = { pending: ['Pending review', 'amber'], verified: ['Senior verified', 'green'], rejected: ['Rejected', 'red'], changes_requested: ['Changes requested', 'amber'] };
const QUALITY = { verified: ['Verified', 'green'], pending_review: ['Pending review', 'blue'], complete: ['Complete', 'blue'], needs_info: ['Needs more information', 'amber'] };
const MAX_MB = 20;

const store = {
  get(k, d = null) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* ignore */ } },
};
const st = { token: store.get('ss_token'), user: null, unread: 0, blobs: [], pollTimer: null, stampId: null };

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const qs = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v !== '' && v != null && v !== false)).toString();
const hashQ = () => Object.fromEntries(new URLSearchParams(location.hash.split('?')[1] || ''));
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '');
function ago(d) {
  if (!d) return '';
  const s = (Date.now() - new Date(d).getTime()) / 1000;
  if (s < 60) return 'just now';
  const units = [[60, 'minute'], [3600, 'hour'], [86400, 'day'], [604800, 'week'], [2629800, 'month'], [31557600, 'year']];
  let u = units[0];
  for (const x of units) if (s >= x[0]) u = x;
  const n = Math.floor(s / u[0]);
  return `${n} ${u[1]}${n === 1 ? '' : 's'} ago`;
}
const fsize = (b) => (b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.ceil(b / 1024)) + ' KB');
const plural = (n, w, p = w + 's') => `${n} ${n === 1 ? w : p}`;
const first = (name) => String(name || '').split(' ')[0];
const initials = (name) => String(name || '?').split(' ').filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const opts = (arr, sel, ph) => (ph !== undefined ? `<option value="">${esc(ph)}</option>` : '') + arr.map(([v, l]) => `<option value="${esc(v)}"${String(v) === String(sel ?? '') ? ' selected' : ''}>${esc(l)}</option>`).join('');
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const isSenior = () => st.user && st.user.role === 'senior';
const isAdmin = () => st.user && st.user.role === 'admin';
const yearsList = () => { const y = new Date().getFullYear(); return [0, 1, 2, 3, 4].map((i) => `${y - i}-${String((y - i + 1) % 100).padStart(2, '0')}`); };

/* highlight search terms (inputs are escaped first; terms are letters/digits only) */
function hl(text, terms) {
  const safe = esc(text);
  if (!terms || !terms.length) return safe;
  const words = [...new Set(terms.flatMap((t) => String(t).split(' ')))].filter((w) => w.length >= 2 && /^[\p{L}\p{N}]+$/u.test(w)).sort((a, b) => b.length - a.length);
  if (!words.length) return safe;
  return safe.replace(new RegExp(`\\b(${words.join('|')})[\\p{L}]*`, 'giu'), '<mark>$&</mark>');
}

/* ───────────────────────── icons ───────────────────────── */
const ICONS = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  grid: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
  book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/>',
  layers: '<path d="m12 2 10 5-10 5L2 7z"/><path d="m2 17 10 5 10-5M2 12l10 5 10-5"/>',
  chart: '<path d="M3 3v18h18"/><path d="m7 15 4-4 3 3 5-6"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
  download: '<path d="M12 4v12M7 11l5 5 5-5"/><path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  users: '<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0M16 4a4 4 0 0 1 0 8M22 21a7 7 0 0 0-5-6.7"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9z"/>',
  bookmark: '<path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  alert: '<circle cx="12" cy="12" r="9"/><path d="M12 8v4M12 16h.01"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeoff: '<path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.2A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.2M6.6 6.6A17 17 0 0 0 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
  flag: '<path d="M4 22V4M4 4h13l-2 4 2 4H4"/>',
  history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l4 2"/>',
  inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5h13L22 12v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-6z"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  filter: '<path d="M3 5h18l-7 8v6l-4 2v-8z"/>',
  back: '<path d="M19 12H5M12 19l-7-7 7-7"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
  thumb: '<path d="M7 10v11H4V10zM7 10l4-8a2.5 2.5 0 0 1 2.5 2.5V8h5.6a2 2 0 0 1 2 2.3l-1.4 9A2 2 0 0 1 17.7 21H7"/>',
  xcircle: '<circle cx="12" cy="12" r="9"/><path d="m15 9-6 6M9 9l6 6"/>',
  message: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  spark: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-2.6-6.4L21 8"/><path d="M21 3v5h-5"/>',
};
const I = (name, cls = '') => `<svg class="ico ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`;
const seal = (big = false, extra = '') => `<span class="seal-mark${big ? ' big' : ''} ${extra}" title="Reviewed and verified by a Senior Verifier"><span class="tick">${I('check')}</span>Senior verified</span>`;
const pill = (text, color = '') => `<span class="pill ${color}">${esc(text)}</span>`;
const vPill = (v) => { const [t, c] = VSTATUS[v?.isVerified ? 'verified' : v?.status || 'pending'] || VSTATUS.pending; return pill(t, c); };
const qPill = (q) => { const [t, c] = QUALITY[q?.level] || QUALITY.needs_info; return pill(t, c); };
const stars = (n) => `<span class="stars" aria-label="${(n || 0).toFixed(1)} out of 5">${'★'.repeat(Math.round(n || 0))}${'☆'.repeat(5 - Math.round(n || 0))}</span>`;

const EMPTY_ART = '<svg class="art" viewBox="0 0 120 88" fill="none" aria-hidden="true"><rect x="22" y="8" width="64" height="76" rx="6" fill="var(--surface-2)" stroke="var(--line-2)" stroke-width="2" transform="rotate(-6 54 46)"/><rect x="34" y="6" width="64" height="76" rx="6" fill="var(--surface)" stroke="var(--line-2)" stroke-width="2"/><path d="M44 24h44M44 34h44M44 44h30M44 54h38" stroke="var(--line-2)" stroke-width="2" stroke-linecap="round"/><path d="M44 44h30" stroke="var(--hl)" stroke-width="7" stroke-linecap="round" opacity=".7"/></svg>';
const empty = (title, text, action = '') => `<div class="empty">${EMPTY_ART}<h3>${title}</h3><p>${text}</p>${action}</div>`;
const skCards = (n = 6) => `<div class="cards">${'<div class="sk"></div>'.repeat(n)}</div>`;
const skPage = () => `<div class="sk line" style="width:40%;height:28px"></div><div class="sk line" style="width:25%"></div><div style="height:16px"></div>${skCards(6)}`;

/* ───────────────────────── toasts & dialogs ───────────────────────── */
function toast(msg, kind = 'ok') {
  const t = document.createElement('div');
  t.className = `toast ${kind}`;
  t.innerHTML = `${I(kind === 'err' ? 'alert' : kind === 'info' ? 'bell' : 'check')}<div>${esc(msg)}</div><button type="button" aria-label="Dismiss">${I('x', 's')}</button>`;
  t.querySelector('button').onclick = () => t.remove();
  $('#toasts').append(t);
  setTimeout(() => t.remove(), kind === 'err' ? 6500 : 4000);
}

/** Opens a modal. `body` is HTML; `onSubmit(form)` may throw to keep it open. Resolves with the result or null. */
function modal({ title, body = '', submit = 'Confirm', submitClass = '', cancel = 'Cancel', onSubmit }) {
  return new Promise((resolve) => {
    const d = document.createElement('dialog');
    d.innerHTML = `<form class="dlg" novalidate><h2>${title}</h2>${body}<div class="dlg-actions"><button type="button" class="btn ghost" data-close>${cancel}</button>${submit ? `<button class="btn ${submitClass}" type="submit">${submit}</button>` : ''}</div></form>`;
    document.body.append(d);
    let result = null;
    d.querySelector('[data-close]').onclick = () => d.close();
    d.querySelector('form').onsubmit = async (e) => {
      e.preventDefault();
      const f = e.target;
      const btn = f.querySelector('[type=submit]');
      try {
        if (btn) busy(btn, true);
        result = onSubmit ? await onSubmit(f) : true;
        d.close();
      } catch (err) {
        showErrors(f, err);
      } finally {
        if (btn) busy(btn, false);
      }
    };
    d.addEventListener('close', () => { d.remove(); resolve(result); });
    d.showModal();
    const firstInput = d.querySelector('textarea, input, select');
    if (firstInput) firstInput.focus();
  });
}
const confirmBox = (title, text, submit = 'Confirm', cls = 'danger') => modal({ title, body: `<p class="muted">${text}</p>`, submit, submitClass: cls });

function busy(btn, on, label = 'Working…') {
  if (!btn) return;
  if (on) { btn.dataset.label = btn.innerHTML; btn.disabled = true; btn.innerHTML = `<span class="spin"></span>${label}`; }
  else { btn.disabled = false; if (btn.dataset.label) btn.innerHTML = btn.dataset.label; }
}
function showErrors(form, err) {
  $$('.err.srv', form).forEach((e) => e.remove());
  $$('.field.bad', form).forEach((e) => e.classList.remove('bad'));
  const errors = (err.data && err.data.errors) || {};
  let shown = false;
  for (const [k, m] of Object.entries(errors)) {
    const el = form.elements[k] || form.querySelector(`[data-name="${k}"]`);
    const field = el && (el.closest ? el.closest('.field') : el[0] && el[0].closest('.field'));
    if (field) { field.classList.add('bad'); field.insertAdjacentHTML('beforeend', `<div class="err srv">${I('alert', 's')}${esc(m)}</div>`); shown = true; }
  }
  if (!shown || !Object.keys(errors).length) toast(err.message, 'err');
  else toast('Please fix the highlighted fields', 'err');
}
async function withForm(form, fn) {
  const btn = form.querySelector('[type=submit]');
  busy(btn, true);
  try { await fn(); } catch (e) { showErrors(form, e); } finally { busy(btn, false); }
}

/* ───────────────────────── API ───────────────────────── */
async function api(path, { method = 'GET', body, form } = {}) {
  const headers = st.token ? { Authorization: 'Bearer ' + st.token } : {};
  if (body) headers['Content-Type'] = 'application/json';
  let res;
  try { res = await fetch('/api' + path, { method, headers, body: form || (body && JSON.stringify(body)) }); }
  catch { throw Object.assign(new Error('Can’t reach StudySphere. Check your internet connection and try again.'), { status: 0 }); }
  const j = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && st.token && !path.startsWith('/auth/')) logout(true);
    throw Object.assign(new Error(j.message || `Request failed (${res.status})`), { status: res.status, data: j });
  }
  return j;
}
/** Multipart upload with progress (fetch can't report upload progress). */
function xhrUpload(method, path, form, onProgress) {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open(method, '/api' + path);
    if (st.token) x.setRequestHeader('Authorization', 'Bearer ' + st.token);
    x.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
    x.onload = () => {
      let j = {};
      try { j = JSON.parse(x.responseText); } catch { /* not JSON */ }
      if (x.status >= 200 && x.status < 300) resolve(j);
      else reject(Object.assign(new Error(j.message || (x.status === 413 ? `The file is larger than ${MAX_MB} MB` : `Upload failed (${x.status})`)), { status: x.status, data: j }));
    };
    x.onerror = () => reject(Object.assign(new Error('The upload couldn’t reach the server. Check your connection and try again.'), { status: 0 }));
    x.onabort = () => reject(Object.assign(new Error('Upload cancelled'), { status: 0, aborted: true }));
    x.send(form);
    if (onProgress.bindAbort) onProgress.bindAbort(() => x.abort());
  });
}
async function fileBlob(url) {
  const res = await fetch(url, { headers: st.token ? { Authorization: 'Bearer ' + st.token } : {} });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || 'This file isn’t available');
  return res.blob();
}
const blobUrl = (b) => { const u = URL.createObjectURL(b); st.blobs.push(u); return u; };

function setAuth(d) { st.token = d.token; st.user = d.user; store.set('ss_token', d.token); }
function logout(expired) {
  const wasSenior = isSenior();
  if (st.token && !expired) api('/auth/logout', { method: 'POST' }).catch(() => {});
  st.token = null; st.user = null; st.unread = 0;
  store.del('ss_token');
  clearInterval(st.pollTimer);
  if (expired) toast('Your session ended. Please sign in again.', 'info');
  location.hash = wasSenior ? '#/senior/login' : expired ? '#/login' : '#/home';
}

/* ───────────────────────── theme ───────────────────────── */
const theme = () => document.documentElement.getAttribute('data-theme') || 'light';
function toggleTheme() {
  const t = theme() === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', t);
  store.set('ss_theme', t);
  $$('[data-act="theme"]').forEach((b) => { b.innerHTML = I(t === 'dark' ? 'sun' : 'moon'); b.setAttribute('aria-label', t === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'); });
}
const themeBtn = () => `<button class="icon-btn" data-act="theme" aria-label="${theme() === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}" title="Toggle dark mode">${I(theme() === 'dark' ? 'sun' : 'moon')}</button>`;

/* ───────────────────────── search box ───────────────────────── */
function searchBox({ value = '', big = false, placeholder = 'Search notes, subjects, units… e.g. “dsa unit 1”', id = '' } = {}) {
  return `<form class="search${big ? ' big' : ''}" data-form="search" role="search" ${id ? `id="${id}"` : ''} autocomplete="off">
    <div class="search-field">${I('search')}<input name="q" value="${esc(value)}" placeholder="${esc(placeholder)}" aria-label="Search notes" aria-autocomplete="list" maxlength="100">
    <button type="button" class="search-clear" data-act="clear-search" aria-label="Clear search" ${value ? '' : 'hidden'}>${I('x', 's')}</button>
    ${big ? '<button class="btn" type="submit">Search</button>' : ''}</div>
    <div class="pop sug" role="listbox" hidden></div></form>`;
}
const recentLocal = () => store.get('ss_recent', []);
function rememberLocal(q) {
  q = q.trim();
  if (!q) return;
  store.set('ss_recent', [q, ...recentLocal().filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, 8));
}
let serverRecent = null;
async function recentSearches() {
  if (st.user && !isSenior() && serverRecent === null) serverRecent = (await api('/search/recent').catch(() => ({ data: [] }))).data;
  const all = [...recentLocal(), ...(serverRecent || [])];
  const seen = new Set();
  return all.filter((q) => { const k = q.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 6);
}
function renderSug(box, items) {
  box.innerHTML = items.join('');
  box.hidden = !items.length;
}
async function showRecent(input) {
  const box = input.closest('.search').querySelector('.sug');
  const list = await recentSearches();
  if (!list.length || input.value.trim()) return;
  renderSug(box, [`<div class="pop-head small"><span>Recent searches</span><button type="button" class="btn quiet sm" data-act="clear-recent">Clear</button></div>`,
    ...list.map((q) => `<a class="pop-item" role="option" href="#/search?${qs({ q })}">${I('history', 's')}<span>${esc(q)}</span></a>`)]);
}
const suggest = debounce(async (input) => {
  const q = input.value.trim();
  const box = input.closest('.search').querySelector('.sug');
  if (q.length < 2) { if (!q) showRecent(input); else box.hidden = true; return; }
  const r = (await api('/search/suggest?' + qs({ q })).catch(() => ({ data: [] }))).data;
  if (input.value.trim() !== q) return;
  const groups = [];
  const corr = r.filter((x) => x.type === 'correction');
  const subs = r.filter((x) => x.type === 'subject');
  const res = r.filter((x) => x.type === 'resource');
  if (corr.length) groups.push(`<a class="pop-item" href="#/search?${qs({ q: corr[0].label })}">${I('spark', 's')}<span>Did you mean <b>${esc(corr[0].label)}</b>?</span></a>`);
  if (subs.length) groups.push('<div class="sug-kind">Subjects</div>', ...subs.map((s) => `<a class="pop-item" role="option" href="#/subject/${s.id}">${I('layers', 's')}<span>${hl(s.label, [q])}<small>${esc(s.sublabel)}</small></span></a>`));
  if (res.length) groups.push('<div class="sug-kind">Notes</div>', ...res.map((s) => `<a class="pop-item" role="option" href="#/note/${s.id}">${I(s.verified ? 'shield' : 'file', 's')}<span>${hl(s.label, q.split(/\s+/))}<small>${esc(s.sublabel)}${s.verified ? ', senior verified' : ''}</small></span></a>`));
  groups.push(`<a class="pop-item" href="#/search?${qs({ q })}">${I('search', 's')}<span>Search all notes for “${esc(q)}”</span></a>`);
  renderSug(box, groups);
}, 180);

/* ───────────────────────── note card ───────────────────────── */
function noteCard(r, o = {}) {
  const v = r.verification || {};
  const where = [r.subject ? esc(r.subject.name) : '', r.unit ? `Unit ${r.unit.number}` : 'Whole subject', r.semester ? `Sem ${r.semester}` : '', r.academicYear ? esc(r.academicYear) : ''].filter(Boolean);
  const saved = r.bookmarked || r.isBookmarked;
  const showSave = o.save !== false && (!st.user || !isSenior());
  return `<article class="note" style="--cc:var(--c-${r.category})">
    <div class="meta-row"><span class="cat">${esc(CL[r.category] || r.categoryLabel)}</span>${o.owner ? vPill(v) : ''}${o.owner && r.status !== 'approved' ? pill(r.status === 'pending' ? 'Awaiting moderator' : 'Removed', 'red') : ''}${o.reason ? pill(o.reason, 'blue') : ''}</div>
    <h3><a href="#/note/${r.id}">${hl(r.title, o.terms)}</a></h3>
    <div class="where">${where.map((w) => `<span>${w}</span>`).join('')}</div>
    ${v.isVerified ? seal() : ''}
    ${o.owner && r.quality && !v.isVerified ? `<div>${qPill(r.quality)}</div>` : ''}
    <div class="stats"><span title="Rating">${I('star', 's')}${r.reviewCount ? `${r.avgRating.toFixed(1)} (${r.reviewCount})` : 'No ratings'}</span><span title="Downloads">${I('download', 's')}${r.downloadCount}</span><span class="grow"></span><span title="${esc(fmtDate(r.createdAt))}">${ago(r.createdAt)}</span></div>
    ${showSave ? `<button class="icon-btn save${saved ? ' on' : ''}" data-act="bm" data-id="${r.id}" aria-pressed="${saved ? 'true' : 'false'}" aria-label="${saved ? 'Remove from saved' : 'Save note'}" title="${saved ? 'Saved' : 'Save'}">${I('bookmark')}</button>` : ''}
  </article>`;
}
const cards = (list, o) => `<div class="cards">${list.map((r) => noteCard(r, o)).join('')}</div>`;
const pager = (p) => (p && p.totalPages > 1 ? `<nav class="pager" aria-label="Pages">${p.page > 1 ? `<button class="btn ghost sm" data-act="page" data-p="${p.page - 1}">Previous</button>` : ''}<span class="muted small">Page ${p.page} of ${p.totalPages}</span>${p.page < p.totalPages ? `<button class="btn ghost sm" data-act="page" data-p="${p.page + 1}">Next</button>` : ''}</nav>` : '');

/* ───────────────────────── layouts ───────────────────────── */
function navLinks() {
  const r = location.hash.split('?')[0];
  const a = (href, icon, label, extra = '') => {
    const on = r === href || (href !== '#/' && r.startsWith(href + '/')) || (href === '#/dashboard' && (r === '#/' || r === '')) ? ' on' : '';
    return `<a class="nav-a${on}" href="${href}">${I(icon)}<span>${label}</span>${extra}</a>`;
  };
  if (isSenior()) {
    return `${a('#/senior', 'grid', 'Review desk')}${a('#/senior/queue', 'inbox', 'Review queue', '<span class="count" id="queue-count" hidden></span>')}${a('#/senior/history', 'history', 'Verification history')}
      <div class="nav-group">Library</div>${a('#/library', 'book', 'Notes library')}${a('#/subjects', 'layers', 'Subjects')}`;
  }
  if (st.user) {
    return `<a class="btn upload-cta" href="#/upload">${I('upload')}Upload notes</a>
      ${a('#/dashboard', 'grid', 'Dashboard')}${a('#/library', 'book', 'Notes library')}${a('#/subjects', 'layers', 'Subjects')}${a('#/coverage', 'chart', 'Syllabus coverage')}
      <div class="nav-group">Yours</div>${a('#/profile', 'user', 'My notes')}${a('#/saved', 'bookmark', 'Saved')}${a('#/notifications', 'bell', 'Notifications', st.unread ? `<span class="count">${st.unread}</span>` : '')}
      ${isAdmin() ? `<div class="nav-group">Administration</div>${a('#/admin', 'settings', 'Admin')}` : ''}`;
  }
  return `${a('#/home', 'home', 'Home')}${a('#/library', 'book', 'Notes library')}${a('#/subjects', 'layers', 'Subjects')}${a('#/coverage', 'chart', 'Syllabus coverage')}
    <div class="nav-group">Account</div>${a('#/login', 'user', 'Log in')}${a('#/register', 'plus', 'Create account')}<a class="nav-a" href="#/senior/login">${I('shield')}<span>Senior login</span></a>`;
}

function shell() {
  const user = st.user;
  if (!$('.shell')) {
    app.innerHTML = `<div class="shell"><aside class="side" aria-label="Main navigation">
      <a class="brand" href="#/"><span class="brand-mark"></span><span>StudySphere${isSenior() ? '<small>Senior Verifier</small>' : ''}</span></a>
      <nav id="nav"></nav><div class="side-foot" id="side-foot"></div></aside><div class="scrim" data-act="close-nav"></div>
      <div class="main"><header class="top"><button class="icon-btn menu-btn" data-act="open-nav" aria-label="Open menu">${I('menu')}</button>
      ${searchBox({ value: hashQ().q || '' })}
      <div class="top-actions"><button class="icon-btn search-m" data-act="mobile-search" aria-label="Search">${I('search')}</button>${themeBtn()}<span id="top-user"></span></div></header>
      <main class="view" id="view" tabindex="-1"></main></div></div>`;
  }
  $('#nav').innerHTML = navLinks();
  $('#side-foot').innerHTML = user
    ? `<div class="row" style="padding:8px 6px;flex-wrap:nowrap"><span class="avatar${isSenior() ? ' senior' : ''}">${esc(initials(user.name))}</span><div class="grow small"><b style="display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(user.name)}</b><span class="muted">${isSenior() ? 'Senior Verifier' : isAdmin() ? 'Administrator' : 'Student'}</span></div><button class="icon-btn" data-act="logout" aria-label="Log out" title="Log out">${I('logout')}</button></div>`
    : '<p class="small muted" style="padding:0 10px">Notes are free to read. Sign in to upload, save and review.</p>';
  $('#top-user').innerHTML = user
    ? `${!isSenior() ? `<span class="pop-wrap"><button class="icon-btn" data-act="bell" aria-label="Notifications${st.unread ? `, ${st.unread} unread` : ''}" aria-haspopup="true">${I('bell')}${st.unread ? `<span class="dot" id="bell-dot">${st.unread > 99 ? '99+' : st.unread}</span>` : ''}</button><div class="pop" id="bell-pop" hidden></div></span>` : ''}
       <span class="pop-wrap"><button class="avatar${isSenior() ? ' senior' : ''}" data-act="user-menu" aria-label="Account menu" aria-haspopup="true">${esc(initials(user.name))}</button>
       <div class="pop" id="user-pop" hidden style="width:240px"><div class="pop-head" style="display:block"><b>${esc(user.name)}</b><div class="small muted" style="font-weight:400">${esc(user.email)}</div></div><div class="pop-sep"></div>
       ${isSenior() ? `<a class="pop-item" href="#/senior">${I('grid', 's')}Review desk</a>` : `<a class="pop-item" href="#/profile">${I('user', 's')}My notes</a>`}
       <a class="pop-item" href="#/settings">${I('settings', 's')}Account settings</a><button class="pop-item" data-act="logout">${I('logout', 's')}Log out</button></div></span>`
    : '<a class="btn ghost sm" href="#/login">Log in</a>';
  const sb = $('.top .search input');
  if (sb && document.activeElement !== sb) {
    sb.value = location.hash.startsWith('#/search') ? hashQ().q || '' : '';
    sb.closest('.search').querySelector('.search-clear').hidden = !sb.value;
  }
  $('.shell').classList.remove('nav-open');
  return $('#view');
}

function bare(html) {
  app.innerHTML = `<div class="bare">${html}</div>`;
  return app;
}
const bareTop = (right = '') => `<header class="bare-top"><a class="brand" href="#/home"><span class="brand-mark"></span>StudySphere</a>${themeBtn()}${right}</header>`;

/* ───────────────────────── notifications ───────────────────────── */
const N_ICON = { note_verified: ['shield', 'green'], note_rejected: ['xcircle', 'red'], changes_requested: ['message', 'amber'], resubmission_reviewed: ['refresh', 'green'], system: ['bell', ''] };
function notifRow(n, compact = false) {
  const [ic, c] = N_ICON[n.type] || N_ICON.system;
  const href = n.resourceId ? `#/note/${n.resourceId}` : '#/notifications';
  return `<div class="notif${n.read ? '' : ' unread'}"><span class="ic ${c}">${I(ic, 's')}</span><div class="grow">
    <a href="${href}" data-act="open-notif" data-id="${n.id}" style="color:var(--ink);font-weight:${n.read ? 500 : 700};text-decoration:none">${esc(n.title)}</a>
    ${compact ? '' : `<p>${esc(n.message)}</p>`}<div class="small muted">${ago(n.createdAt)}</div></div>
    ${compact ? '' : `<div class="row" style="align-self:flex-start;gap:4px">${n.read ? '' : `<button class="btn quiet sm" data-act="notif-read" data-id="${n.id}">Mark read</button>`}<button class="icon-btn" data-act="notif-del" data-id="${n.id}" aria-label="Remove notification">${I('trash', 's')}</button></div>`}</div>`;
}
async function refreshUnread() {
  if (!st.user || isSenior()) return;
  const n = (await api('/notifications/unread-count').catch(() => null))?.data?.unread;
  if (n === undefined || n === st.unread) return;
  st.unread = n;
  if ($('.shell')) shell();
}

/* ───────────────────────── pages ───────────────────────── */
const pages = {};
const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };

/* Landing */
pages.home = async () => {
  bare(`${bareTop(st.user ? `<a class="btn" href="#/${isSenior() ? 'senior' : 'dashboard'}">Open ${isSenior() ? 'review desk' : 'dashboard'}</a>` : '<a class="btn quiet hide-s" href="#/senior/login">Senior login</a><a class="btn ghost" href="#/login">Log in</a><a class="btn" href="#/register">Sign up</a>')}
    <main id="view" tabindex="-1">
    <section class="hero"><div>
      <h1>Find the notes for <span class="ruled">tomorrow’s exam</span>, unit by unit.</h1>
      <p class="lede">Notes, previous-year papers and important questions shared by students, sorted by subject and unit. Seniors check them, so you can see which ones to trust.</p>
      ${searchBox({ big: true, placeholder: 'Try “dsa unit 1”, “dbms pyq” or “os module 2”' })}
      <div class="try">Popular: ${['DSA unit 1', 'DBMS', 'Operating systems', 'Maths PYQ'].map((x) => `<a class="chip" href="#/search?${qs({ q: x })}">${x}</a>`).join('')}</div>
    </div><div class="stack" id="stack" aria-hidden="true"></div></section>
    <div class="strip"><div class="strip-in" id="figures"><span class="muted">Loading library…</span></div></div>
    <section class="land-sec"><h2>How a note earns the Senior Verified seal</h2>
      <div class="steps">
        <div class="step"><h3>A student uploads it</h3><p>PDF, Word or PowerPoint, filed under a subject and unit, with a quick completeness check before it goes live.</p></div>
        <div class="step"><h3>A senior reviews it</h3><p>Senior Verifiers, appointed by the college, read it and verify it, ask for changes, or reject it with a reason.</p></div>
        <div class="step"><h3>It gets the seal</h3><p>Verified notes carry the ${seal()} stamp everywhere they appear, with the senior’s name and date.</p></div>
      </div></section>
    <section class="land-sec"><div class="sec-head"><h2>Most trusted right now</h2><a href="#/library">Open the library</a></div><div id="top">${skCards(3)}</div></section>
    <section class="land-sec"><h2>Top contributors</h2><div class="leader" id="lead"></div></section>
    </main><footer class="foot"><span>StudySphere: built by students, for students.</span><span><a href="#/senior/login">Senior Verifier portal</a></span></footer>`);
  const [s, t, l] = await Promise.all([api('/search/stats'), api('/search?limit=6'), api('/dashboard/leaderboard').catch(() => ({ data: [] }))]);
  const d = s.data;
  $('#figures').innerHTML = `<span><b>${d.resources}</b>notes</span><span><b>${d.verified}</b>senior verified</span><span><b>${d.subjects}</b>subjects</span><span><b>${d.downloads}</b>downloads</span><span><b>${d.students}</b>students</span>`;
  const top = t.data.results;
  $('#stack').innerHTML = top.slice(0, 3).map((r) => noteCard(r, { save: false })).join('');
  $('#top').innerHTML = top.length ? cards(top) : empty('The library is empty', 'Be the first to share your notes. Every upload helps the next batch.', '<a class="btn" href="#/upload">Upload notes</a>');
  $('#lead').innerHTML = l.data.map((u) => `<a class="row" href="#/user/${u.id}" style="text-decoration:none;color:inherit"><span class="rank">${u.rank}</span><div class="grow"><b>${esc(u.name)}</b><div class="small muted">${u.reputation} points, ${plural(u.uploads, 'note')}</div></div>${pill(u.badge, 'blue')}</a>`).join('') || '<p class="muted">Contributors show up here after their first well-rated notes.</p>';
};

/* Auth */
const pwField = (name, label, auto, hint = '') => `<div class="field"><label for="f-${name}">${label}</label><div class="pw-wrap"><input id="f-${name}" name="${name}" type="password" autocomplete="${auto}" required maxlength="72"><button type="button" class="icon-btn" data-act="pw" aria-label="Show password">${I('eye', 's')}</button></div>${hint ? `<div class="hint">${hint}</div>` : ''}</div>`;
function authLayout({ senior = false, side, form }) {
  bare(`${bareTop()}<div class="auth${senior ? ' senior' : ''}"><div class="auth-side">${side}</div><div class="auth-form" id="view" tabindex="-1">${form}</div></div>`);
}
pages.login = () => {
  if (st.user) { location.hash = isSenior() ? '#/senior' : '#/dashboard'; return; }
  authLayout({
    side: `<div><h2>Your batch’s notes, all in one place.</h2><p class="hide-m" style="opacity:.8;max-width:40ch">Pick up where you left off: saved notes, your uploads and anything a senior said about them.</p></div><p class="hand hide-m">“Unit 3 notes are up, and they’re verified!”</p>`,
    form: `<form data-form="login" novalidate><h1>Log in</h1><p class="muted">Welcome back. Use the email you registered with.</p>
      <div class="field"><label for="f-email">Email</label><input id="f-email" name="email" type="email" autocomplete="email" required value="${esc(hashQ().email || '')}"></div>
      ${pwField('password', 'Password', 'current-password')}
      <button class="btn block lg" type="submit">Log in</button>
      <p class="small muted" style="margin-top:18px">New to StudySphere? <a href="#/register">Create an account</a><br>Senior Verifier? <a href="#/senior/login">Use the senior portal</a></p></form>`,
  });
};
pages.register = () => {
  if (st.user) { location.hash = '#/dashboard'; return; }
  authLayout({
    side: `<div><h2>Share what helped you. Find what helps next.</h2><p class="hide-m" style="opacity:.8;max-width:40ch">Upload notes in a minute, save the ones you need, and see which ones seniors have checked.</p></div><p class="hand hide-m">Free for every student.</p>`,
    form: `<form data-form="register" novalidate><h1>Create your account</h1><p class="muted">Student accounts only. Senior Verifier accounts are created by the college admin.</p>
      <div class="field"><label for="f-name">Full name</label><input id="f-name" name="name" autocomplete="name" required minlength="2" maxlength="60"></div>
      <div class="field"><label for="f-email">Email</label><input id="f-email" name="email" type="email" autocomplete="email" required></div>
      ${pwField('password', 'Password', 'new-password', 'At least 8 characters, with a letter and a number')}
      <div class="grid-2"><div class="field"><label for="f-course">Course <span class="opt">(optional)</span></label><input id="f-course" name="course" placeholder="B.E. CSE"></div>
      <div class="field"><label for="f-sem">Semester <span class="opt">(optional)</span></label><select id="f-sem" name="semester">${opts([...Array(8)].map((_, i) => [i + 1, `Semester ${i + 1}`]), '', 'Choose')}</select></div></div>
      <div class="field"><label for="f-uni">University <span class="opt">(optional)</span></label><input id="f-uni" name="university" placeholder="VTU"></div>
      <button class="btn block lg" type="submit">Create account</button>
      <p class="small muted" style="margin-top:18px">Already have an account? <a href="#/login">Log in</a></p></form>`,
  });
};
pages.seniorLogin = () => {
  if (isSenior()) { location.hash = '#/senior'; return; }
  authLayout({
    senior: true,
    side: `<div>${seal(true)}<h2 style="margin-top:22px">Senior Verifier portal</h2><p class="hide-m" style="opacity:.85;max-width:42ch">Review notes submitted by students, verify the good ones, and send clear feedback on the rest. Your name appears on every note you verify.</p></div>
      <p class="small hide-m" style="opacity:.75">Accounts are created by the college administrator. Students can’t sign in here.</p>`,
    form: `<form data-form="senior-login" novalidate><h1>Sign in to review</h1><p class="muted">Use your official senior email address.</p>
      <div class="field"><label for="f-email">Official email</label><input id="f-email" name="email" type="email" autocomplete="username" required value="${esc(hashQ().email || '')}"></div>
      ${pwField('password', 'Password', 'current-password', 'Forgot it? Ask your administrator to reset it.')}
      <button class="btn block lg" type="submit">${I('shield')}Sign in to the review desk</button>
      <p class="small muted" style="margin-top:18px">Not a senior? <a href="#/login">Student login</a></p></form>`,
  });
};

/* Student dashboard */
pages.dashboard = async () => {
  if (!st.user) return needLogin();
  if (isSenior()) { location.hash = '#/senior'; return; }
  const view = shell();
  view.innerHTML = skPage();
  const d = (await api('/dashboard')).data;
  const s = d.stats;
  const v = d.verification;
  const attention = v.changes_requested + v.rejected;
  const sec = (title, list, link, emptyHtml, o = {}) => `<section class="sec"><div class="sec-head"><h2>${title}</h2>${link || ''}</div>${list.length ? cards(list, o) : emptyHtml}</section>`;
  view.innerHTML = `<div class="page-head"><div><h1>${greeting()}, ${esc(first(st.user.name))}</h1><p>${d.recentSearches.length ? `Pick up your search: ${d.recentSearches.slice(0, 3).map((q) => `<a href="#/search?${qs({ q })}">${esc(q)}</a>`).join(', ')}` : 'What are you studying today?'}</p></div><a class="btn" href="#/upload">${I('upload')}Upload notes</a></div>
    ${searchBox({ big: true })}
    ${attention ? `<div class="banner warn" style="margin-top:20px">${I('message')}<div><b>${plural(attention, 'note')} of yours need${attention === 1 ? 's' : ''} attention</b><p>${v.changes_requested ? `${v.changes_requested} with changes requested by a senior. ` : ''}${v.rejected ? `${v.rejected} rejected. ` : ''}<a href="#/profile?v=${v.changes_requested ? 'changes_requested' : 'rejected'}">See the feedback</a></p></div></div>` : ''}
    <div class="figures" style="margin-top:20px">
      <div class="figure"><b>${s.totalUploads}</b><span>Notes you uploaded</span></div>
      <div class="figure"><b>${s.totalDownloads}</b><span>Downloads of your notes</span></div>
      <div class="figure"><b>${v.verified}</b><span>Senior verified</span></div>
      <div class="figure${v.pending ? ' alert' : ''}"><b>${v.pending}</b><span>Waiting for a senior</span></div></div>
    ${sec('Recommended for you', d.recommended, '<a href="#/library">Browse all</a>', empty('Nothing to recommend yet', 'Open or save a few notes and we’ll suggest related ones from the same subjects and topics.', '<a class="btn ghost" href="#/library">Browse the library</a>'), {})}
    ${d.recentlyViewed.length ? sec('Recently viewed', d.recentlyViewed, '') : ''}
    ${sec('Recently senior verified', d.verifiedNotes, '<a href="#/library?verified=true">See all verified</a>', empty('No verified notes yet', 'Seniors are reviewing submissions. Verified notes will appear here.'))}
    <div class="detail sec" style="margin-top:36px"><div><div class="sec-head"><h2>Just uploaded</h2><a href="#/library?sort=newest">See newest</a></div>${d.recentlyUploaded.length ? cards(d.recentlyUploaded) : empty('No notes yet', 'Upload the first one.', '<a class="btn" href="#/upload">Upload notes</a>')}</div>
    <aside class="side-col" style="top:84px"><div class="panel"><h3>${I('layers', 's')}Popular subjects</h3>${d.popularSubjects.length ? `<div class="subject-list">${d.popularSubjects.map((p) => `<a href="#/subject/${p.id}"><span><b>${esc(p.name)}</b><span class="small muted" style="display:block">${esc(p.course || '')}${p.semester ? `, semester ${p.semester}` : ''}</span></span><span class="small muted">${plural(p.notes, 'note')}</span></a>`).join('')}</div>` : '<p class="muted small">Subjects appear here once notes are shared.</p>'}</div>
    <div class="panel"><h3>${I('user', 's')}Your latest uploads</h3>${d.recentContributions.length ? `<div class="subject-list">${d.recentContributions.map((r) => `<a href="#/note/${r.id}"><span class="grow" style="min-width:0"><b style="display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(r.title)}</b><span class="small muted">${ago(r.createdAt)}</span></span>${vPill(r.verification)}</a>`).join('')}</div><a class="btn ghost sm block" style="margin-top:10px" href="#/profile">Manage my notes</a>` : '<p class="muted small">You haven’t uploaded anything yet.</p><a class="btn sm" href="#/upload">Upload your first note</a>'}</div></aside></div>`;
};

/* Search & library (same page, different framing) */
async function searchPage(kind) {
  const view = shell();
  const q = hashQ();
  view.innerHTML = skPage();
  const params = { limit: 18, ...q };
  const [r, subs, f] = await Promise.all([
    api('/search?' + qs(params)),
    api('/subjects?limit=100').catch(() => ({ data: [] })),
    api('/search/filters').catch(() => ({ data: { academicYears: [], courses: [], semesters: [] } })),
  ]);
  if (q.q) rememberLocal(q.q);
  const data = r.data;
  const it = data.query.interpreted || {};
  const terms = [...(it.terms || []), ...(it.expanded || []).flatMap((e) => e.also)];
  const filtersOn = ['subjectId', 'course', 'semester', 'unitNumber', 'academicYear', 'verified', 'minRating', 'category', 'university'].some((k) => q[k]);
  const sel = (k, list, ph) => `<select class="input" data-act="filter-sel" data-k="${k}" aria-label="${ph}">${opts(list, q[k], ph)}</select>`;
  const title = q.q ? `Results for “${esc(q.q)}”` : q.verified ? 'Senior verified notes' : 'Notes library';
  view.innerHTML = `<div class="page-head"><div><h1>${title}</h1><p>${q.q ? `${plural(r.pagination.total, 'note')} found` : 'Every shared note, filterable by subject, semester, unit and year.'}</p></div>
      <button class="btn ghost filter-toggle" data-act="toggle-filters" aria-expanded="false">${I('filter')}Filters${filtersOn ? ' (on)' : ''}</button></div>
    <div class="with-filters"><aside class="filters" id="filters" aria-label="Filters">
      <div><h4>Category</h4><div class="cat-list"><button class="${!q.category ? 'on' : ''}" data-act="filter" data-k="category" data-v="">All notes<span class="n">${data.facets.all}</span></button>
        ${CATS.map(([v, n]) => `<button class="${q.category === v ? 'on' : ''}" data-act="filter" data-k="category" data-v="${v}" style="--cc:var(--c-${v})"><span class="cat"></span>${n}<span class="n">${data.facets[v]}</span></button>`).join('')}</div></div>
      <label class="check toggle-row"><span>${I('shield', 's')}Senior verified only</span><input type="checkbox" class="switch" data-act="filter-check" data-k="verified" ${q.verified ? 'checked' : ''}></label>
      <div class="field"><label>Subject</label>${sel('subjectId', subs.data.map((s) => [s.id, `${s.name} (Sem ${s.semester})`]), 'Any subject')}</div>
      <div class="field"><label>Course</label>${sel('course', f.data.courses.map((c) => [c, c]), 'Any course')}</div>
      <div class="grid-2" style="gap:0 10px"><div class="field"><label>Semester</label>${sel('semester', (f.data.semesters.length ? f.data.semesters : [1, 2, 3, 4, 5, 6, 7, 8]).map((n) => [n, `Sem ${n}`]), 'Any')}</div>
      <div class="field"><label>Unit</label>${sel('unitNumber', [1, 2, 3, 4, 5, 6, 7, 8].map((n) => [n, `Unit ${n}`]), 'Any')}</div></div>
      <div class="field"><label>Academic year</label>${sel('academicYear', f.data.academicYears.map((y) => [y, y]), 'Any year')}</div>
      <div class="field"><label>Rating</label>${sel('minRating', [[4, '4 stars and up'], [3, '3 stars and up']], 'Any rating')}</div>
      ${filtersOn ? '<button class="btn ghost sm" data-act="clear-filters">Clear all filters</button>' : ''}
    </aside><section>
      <div class="results-head"><div class="muted small">${q.q ? '' : plural(r.pagination.total, 'note')}</div>
        <label class="row small" style="gap:8px">Sort by <select class="input" style="width:auto;min-height:36px" data-act="filter-sel" data-k="sort">${opts([['relevance', q.q ? 'Best match' : 'Most trusted'], ['newest', 'Newest'], ['downloads', 'Most downloaded'], ['rating', 'Highest rated'], ['reviews', 'Most reviewed']], q.sort || 'relevance')}</select></label></div>
      ${data.query.didYouMean ? `<div class="banner info">${I('spark')}<div><b>Did you mean <a href="#/search?${qs({ ...q, q: data.query.didYouMean, page: '' })}">${esc(data.query.didYouMean)}</a>?</b><p>We also included close spellings in these results.</p></div></div>` : ''}
      ${q.q && (it.expanded?.length || it.units?.length || data.query.matchedSubjects.length) ? `<div class="understood">Also matching:
        ${(it.expanded || []).map((e) => `<span class="chip">${esc(e.term)} = ${esc(e.also[0])}</span>`).join('')}
        ${(it.units || []).map((u) => `<span class="chip">Unit ${u}, Module ${u}, Unit-${['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'][u] || u}</span>`).join('')}
        ${data.query.matchedSubjects.map((s) => `<a class="chip" href="#/subject/${s.id}">${I('layers', 's')}${esc(s.name)}</a>`).join('')}</div>` : ''}
      ${data.results.length ? cards(data.results, { terms }) + pager(r.pagination)
        : empty(q.q ? `No notes match “${esc(q.q)}”` : 'No notes match these filters', q.q ? 'Try a shorter search such as just the subject (“DBMS”) or the unit (“unit 2”), or remove a filter. If nobody has shared it yet, you could be the first.' : 'Remove a filter to see more notes.',
          `<div class="row" style="justify-content:center">${filtersOn ? '<button class="btn ghost" data-act="clear-filters">Clear filters</button>' : ''}<a class="btn" href="#/upload">Upload notes</a></div>`)}
    </section></div>`;
}
pages.search = () => searchPage('search');
pages.library = () => searchPage('library');
pages.saved = async () => {
  if (!st.user) return needLogin();
  const view = shell();
  view.innerHTML = skPage();
  const r = await api('/bookmarks?' + qs({ limit: 24, page: hashQ().page }));
  view.innerHTML = `<div class="page-head"><div><h1>Saved notes</h1><p>Notes you bookmarked, newest first.</p></div></div>
    ${r.data.length ? cards(r.data) + pager(r.pagination) : empty('Nothing saved yet', 'Tap the bookmark on any note to keep it here for revision.', '<a class="btn" href="#/library">Browse notes</a>')}`;
};

/* Subjects */
pages.subjects = async () => {
  const view = shell();
  const q = hashQ();
  view.innerHTML = skPage();
  const [meta, subs] = await Promise.all([api('/subjects/meta?' + qs({ university: q.university, course: q.course })), api('/subjects?' + qs({ ...q, limit: 100 }))]);
  const m = meta.data;
  view.innerHTML = `<div class="page-head"><div><h1>Subjects</h1><p>Every subject has units; every unit collects its notes and papers.</p></div><a class="btn ghost" href="#/coverage">${I('chart')}See coverage gaps</a></div>
    <form class="panel" data-form="browse" style="margin-bottom:20px"><div class="grid-3" style="grid-template-columns:repeat(4,minmax(0,1fr));align-items:end">
      <div class="field"><label>University</label><select name="university">${opts(m.universities.map((u) => [u.name, u.name]), q.university, 'All universities')}</select></div>
      <div class="field"><label>Course</label><select name="course">${opts(m.courses.map((u) => [u.name, u.name]), q.course, q.university ? 'All courses' : 'Choose a university first')}</select></div>
      <div class="field"><label>Semester</label><select name="semester">${opts([...Array(8)].map((_, i) => [i + 1, 'Semester ' + (i + 1)]), q.semester, 'All semesters')}</select></div>
      <div class="field"><label>Name or code</label><input name="q" value="${esc(q.q || '')}" placeholder="DSA, BCS304…"></div></div>
      <div class="row"><button class="btn" type="submit">Show subjects</button>${Object.keys(q).length ? '<a class="btn quiet" href="#/subjects">Reset</a>' : ''}</div></form>
    ${subs.data.length ? `<div class="panel flush"><div class="list">${subs.data.map((s) => `<div class="list-row"><div><h4><a href="#/subject/${s.id}">${esc(s.name)}</a>${s.code ? ` <span class="muted small">${esc(s.code)}</span>` : ''}</h4><div class="meta-row"><span>${esc(s.course)}</span><span>Semester ${s.semester}</span><span>${esc(s.university)}</span></div></div><div class="row small muted"><span>${plural(s.unitCount, 'unit')}</span><b style="color:var(--ink)">${plural(s.resourceCount, 'note')}</b><a class="btn ghost sm" href="#/subject/${s.id}">Open</a></div></div>`).join('')}</div></div>`
      : empty('No subjects match', 'Try fewer filters. If your subject is missing, you can add it while uploading notes.', '<a class="btn" href="#/upload">Upload and add a subject</a>')}`;
};
pages.subject = async (id) => {
  const view = shell();
  view.innerHTML = skPage();
  const s = (await api('/subjects/' + id)).data;
  const unitRow = (label, unitId, d) => `<div class="list-row"><div><h4>${label}</h4><div class="chips" style="margin-top:6px">${CATS.map(([v, n]) => `<a class="chip" style="${d.counts[v] ? '' : 'opacity:.55'}" href="#/search?${qs({ subjectId: s.id, unitId: unitId === 'g' ? '' : unitId, category: v })}"><span class="cat" style="--cc:var(--c-${v})"></span>${n} <b>${d.counts[v]}</b></a>`).join('')}</div></div>
    <div class="row"><span class="small muted">${plural(d.total, 'note')}</span>${st.user && !isSenior() ? `<a class="btn ghost sm" href="#/upload?${qs({ subjectId: s.id, unitId: unitId === 'g' ? '' : unitId, category: unitId === 'g' ? 'pyq' : '' })}">${I('plus', 's')}Add</a>` : ''}</div></div>`;
  view.innerHTML = `<a class="back" href="#/subjects">${I('back', 's')}All subjects</a>
    <div class="page-head"><div><h1>${esc(s.name)}</h1><p>${[s.code, s.course, `Semester ${s.semester}`, s.university].filter(Boolean).map(esc).join(', ')}</p></div>
    <div class="row"><a class="btn ghost" href="#/search?subjectId=${s.id}">View all ${plural(s.resourceCount, 'note')}</a>${st.user && !isSenior() ? `<a class="btn" href="#/upload?subjectId=${s.id}">${I('upload')}Upload to this subject</a>` : ''}</div></div>
    <div class="panel flush"><div class="list">${s.units.map((u) => unitRow(`Unit ${u.number}: ${esc(u.name)}`, u.id, u)).join('')}${unitRow('Whole-subject papers', 'g', s.general)}</div></div>
    ${st.user && !isSenior() ? `<form class="panel row" data-form="unit" data-id="${s.id}" style="margin-top:16px;align-items:flex-end"><div class="field grow" style="margin:0"><label>Missing a unit?</label><input name="name" placeholder="e.g. Graphs and Traversals" required maxlength="120"></div><button class="btn ghost" type="submit">Add unit</button></form>` : ''}`;
};

/* Coverage */
pages.coverage = async () => {
  const view = shell();
  const q = hashQ();
  view.innerHTML = skPage();
  const subs = (await api('/subjects?limit=100')).data;
  view.innerHTML = `<div class="page-head"><div><h1>Syllabus coverage</h1><p>Which units still need notes or papers. Gaps are the most useful things to upload.</p></div></div>
    <div class="panel" style="margin-bottom:18px"><div class="field" style="margin:0;max-width:440px"><label for="covsub">Subject</label><select id="covsub" data-act="covsub">${opts(subs.map((s) => [s.id, `${s.name} (Sem ${s.semester})`]), q.subjectId, 'Choose a subject')}</select></div></div>
    <div id="cov">${q.subjectId ? '<div class="sk"></div>' : empty('Pick a subject', 'You’ll see a unit-by-category grid with the gaps marked.')}</div>`;
  if (!q.subjectId) return;
  const a = (await api('/coverage?subjectId=' + q.subjectId)).data.subjects[0];
  const canUp = st.user && !isSenior();
  $('#cov').innerHTML = `<div class="panel"><div class="row" style="justify-content:space-between"><h2 style="margin:0">${esc(a.subject.name)}</h2><b style="font-size:1.4rem">${a.coveragePercent}% covered</b></div>
    <div class="bar green" style="margin:12px 0 16px"><i style="width:${a.coveragePercent}%"></i></div>
    <div class="table-wrap"><table class="heat"><thead><tr><th>Unit</th>${CATS.map(([, n]) => `<th>${n}</th>`).join('')}</tr></thead><tbody>
    ${a.units.map((u) => `<tr><th>${u.number}. ${esc(u.name)}</th>${CATS.map(([v]) => (u.missing.includes(v) ? `<td class="no">${canUp ? `<a href="#/upload?${qs({ subjectId: a.subject.id, unitId: u.id, category: v })}" title="Upload ${CL[v]} for unit ${u.number}">${I('plus', 's')}<span class="sr">Upload</span></a>` : '–'}</td>` : `<td class="ok">${u.counts[v] || I('check', 's')}</td>`)).join('')}</tr>`).join('')}
    </tbody></table></div></div>
    <section class="sec"><div class="sec-head"><h2>Most needed</h2><span class="muted small">${plural(a.gaps.length, 'gap')}</span></div>
    ${a.gaps.length ? `<div class="panel flush"><div class="list">${a.gaps.slice(0, 12).map((g) => `<div class="list-row"><div class="row">${pill(g.severity === 'high' ? 'High need' : g.severity === 'medium' ? 'Medium need' : 'Nice to have', g.severity === 'high' ? 'red' : g.severity === 'medium' ? 'amber' : '')}<span>${esc(g.message)}</span></div>${canUp ? `<a class="btn sm" href="#/upload?${qs({ subjectId: g.subjectId, unitId: g.unitId, category: g.category })}">Upload</a>` : ''}</div>`).join('')}</div></div>` : '<p>Every unit has every kind of resource.</p>'}</section>`;
};

/* Note detail */
function verificationPanel(r) {
  const v = r.verification || {};
  const mine = r.isOwner;
  if (v.isVerified) {
    return `<div class="panel verify-box"><div class="row" style="justify-content:space-between">${seal(true, st.stampId === r.id ? 'stamp-in' : '')}</div>
      <p style="margin:14px 0 0">Reviewed by <b>${esc(v.verifiedBy?.name || 'a Senior Verifier')}</b>${v.verifiedBy?.designation ? `, ${esc(v.verifiedBy.designation)}` : ''} on ${fmtDate(v.verifiedAt)}.</p>
      ${v.comment ? `<p class="hand">${esc(v.comment)}</p>` : ''}
      <p class="small muted" style="margin:10px 0 0">A senior checked this note’s content. Automated checks only cover completeness.</p></div>`;
  }
  if (!mine && !isSenior() && !isAdmin()) {
    return `<div class="panel"><h3>${I('clock', 's')}Not verified yet</h3><p class="small muted" style="margin:0">A Senior Verifier hasn’t reviewed this note yet. Check the ratings and reviews from other students.</p></div>`;
  }
  const map = {
    pending: ['info', 'clock', 'Waiting for a senior', r.verification.revision > 1 ? 'Your updated note is back in the review queue.' : 'It’s in the review queue. You’ll get a notification when a senior reviews it.'],
    changes_requested: ['warn', 'message', 'A senior asked for changes', 'Update the note below. Saving your changes sends it back for review.'],
    rejected: ['bad', 'xcircle', 'Rejected by a senior', 'This note is hidden from other students. You can fix it and resubmit, or delete it.'],
  };
  const [cls, ic, title, text] = map[v.status] || map.pending;
  return `<div class="banner ${cls}" style="margin:0">${I(ic)}<div class="grow"><b>${title}</b><p class="small">${text}</p>
    ${v.feedback ? `<p class="hand" style="margin-top:10px">${esc(v.feedback)}</p><p class="small muted">${esc(v.reviewedBy?.name || 'Senior Verifier')}, ${fmtDate(v.reviewedAt)}</p>` : ''}
    ${mine && (v.status === 'changes_requested' || v.status === 'rejected') ? `<a class="btn sm" style="margin-top:10px" href="#/edit/${r.id}">${I('edit', 's')}Update and resubmit</a>` : ''}</div></div>`;
}
const ACTION_TEXT = { verified: ['Verified', 'var(--seal)'], rejected: ['Rejected', 'var(--red)'], changes_requested: ['Changes requested', 'var(--amber)'], resubmitted: ['Resubmitted by the uploader', 'var(--blue)'], reset: ['Edited after verification, back in the queue', 'var(--blue)'] };
const timeline = (hist) => `<ul class="timeline">${hist.map((h) => { const [t, c] = ACTION_TEXT[h.action] || [h.action, 'var(--ink-3)']; return `<li style="--tc:${c}"><b>${t}</b>${h.actor ? ` <span class="small muted">by ${esc(h.actor.name)}</span>` : ''}${h.comment && h.action !== 'resubmitted' && h.action !== 'reset' ? `<div class="hand" style="font-size:.98rem">${esc(h.comment)}</div>` : ''}<div class="when">${fmtDate(h.createdAt)}, version ${h.revision}</div></li>`; }).join('')}</ul>`;

pages.note = async (id) => {
  const view = shell();
  view.innerHTML = skPage();
  const r = (await api('/resources/' + id)).data;
  const rv = await api(`/reviews/resource/${id}`).catch(() => ({ data: { summary: { count: 0, distribution: {} }, reviews: [] } }));
  const sum = rv.data.summary;
  const mine = r.myReview;
  const pdf = r.file && r.file.previewable;
  const canReview = st.user && !r.isOwner && !isSenior() && r.status === 'approved' && r.verification.status !== 'rejected';
  view.innerHTML = `<a class="back" href="#/subject/${r.subject.id}">${I('back', 's')}${esc(r.subject.name)}</a>
    <div class="detail-head"><div class="grow"><div class="meta-row" style="margin-bottom:8px"><span class="cat" style="--cc:var(--c-${r.category})">${esc(CL[r.category])}</span>${r.status !== 'approved' ? pill(r.status === 'pending' ? 'Awaiting moderator' : 'Removed', 'red') : ''}${r.isOwner && !r.verification.isVerified ? vPill(r.verification) : ''}</div>
      <h1>${esc(r.title)}</h1><div class="meta-row muted"><span>${r.unit ? `Unit ${r.unit.number}: ${esc(r.unit.name)}` : 'Whole subject'}</span><span>Semester ${r.semester || r.subject.semester}</span>${r.academicYear ? `<span>${esc(r.academicYear)}</span>` : ''}<span>Shared by <a href="#/user/${r.uploader.id}">${esc(r.uploader.name)}</a> ${ago(r.createdAt)}</span></div>
      ${r.verification.isVerified ? `<div style="margin-top:12px">${seal(false, st.stampId === r.id ? 'stamp-in' : '')}</div>` : ''}</div>
      <div class="row"><button class="btn" data-act="dl" data-id="${id}" data-name="${esc(r.title)}" data-ext="${r.file.kind}">${I('download')}Download ${esc(r.file.kindLabel || 'file')}</button>
      ${!isSenior() ? `<button class="btn ghost${r.isBookmarked ? ' on' : ''}" data-act="bm" data-id="${id}" data-long="1" aria-pressed="${r.isBookmarked}">${I('bookmark')}${r.isBookmarked ? 'Saved' : 'Save'}</button>` : ''}
      <span class="pop-wrap"><button class="icon-btn" data-act="more" aria-label="More actions" aria-haspopup="true">${I('menu')}</button><div class="pop" hidden style="width:220px">
        <button class="pop-item" data-act="copy-link">${I('link', 's')}Copy link</button>
        ${r.canEdit ? `<a class="pop-item" href="#/edit/${id}">${I('edit', 's')}Edit note</a><button class="pop-item" data-act="del" data-id="${id}">${I('trash', 's')}Delete note</button>` : ''}
        ${st.user && !r.isOwner ? `<button class="pop-item" data-act="report" data-id="${id}">${I('flag', 's')}Report a problem</button>` : ''}
        ${isSenior() ? `<a class="pop-item" href="#/senior/review/${id}">${I('shield', 's')}Open in review desk</a>` : ''}</div></span></div></div>
    ${r.moderationNote ? `<div class="banner warn">${I('alert')}<div><b>Moderator note</b><p>${esc(r.moderationNote)}</p></div></div>` : ''}
    <div class="detail"><section>
      <div class="viewer" id="pv">${pdf ? '<div class="sk" style="height:72vh;border:0"></div>' : `<div class="file-card"><span class="file-ico">${esc((r.file.kind || '').toUpperCase())}</span><div class="grow"><b>${esc(r.file.originalName)}</b><div class="small muted">${esc(r.file.kindLabel)}, ${fsize(r.file.size)}${r.file.pageCount ? `, ${plural(r.file.pageCount, 'slide')}` : ''}. Previews are available for PDFs only.</div></div><button class="btn ghost" data-act="dl" data-id="${id}" data-name="${esc(r.title)}" data-ext="${r.file.kind}">Download</button></div>`}</div>
      ${r.description ? `<h2 style="margin-top:26px">About these notes</h2><p style="white-space:pre-line;max-width:72ch">${esc(r.description)}</p>` : ''}
      ${r.tags.length ? `<div class="chips" style="margin-top:12px">${r.tags.map((t) => `<a class="chip" href="#/search?${qs({ q: t })}">${esc(t)}</a>`).join('')}</div>` : ''}
      <section class="sec"><div class="sec-head"><h2>Reviews</h2><span class="muted small">${plural(r.reviewCount, 'review')}</span></div>
      ${canReview ? `<form class="panel" data-form="review" data-id="${id}"><h3>${mine ? 'Update your review' : 'How useful were these notes?'}</h3>
        <div class="starin" data-rating="${mine?.rating || 0}" role="radiogroup" aria-label="Rating">${[1, 2, 3, 4, 5].map((n) => `<button type="button" role="radio" aria-checked="${n === mine?.rating}" data-act="rate" data-v="${n}" class="${n <= (mine?.rating || 0) ? 'on' : ''}" aria-label="${n} star${n > 1 ? 's' : ''}">★</button>`).join('')}</div>
        <div class="field" style="margin-top:10px"><textarea name="comment" rows="3" maxlength="1500" placeholder="What helped? What was missing?">${esc(mine?.comment || '')}</textarea></div><button class="btn" type="submit">${mine ? 'Update review' : 'Post review'}</button></form>`
        : !st.user ? '<p class="muted"><a href="#/login">Log in</a> to rate these notes.</p>' : ''}
      <div>${rv.data.reviews.map((x) => `<div class="review"><div class="row">${stars(x.rating)}<b>${esc(x.user?.name)}</b>${x.user?.badge ? pill(x.user.badge) : ''}<span class="small muted grow">${ago(x.createdAt)}${x.edited ? ', edited' : ''}</span>${x.isMine ? `<button class="btn quiet sm" data-act="delrev" data-id="${x.id}">Delete</button>` : ''}</div>${x.comment ? `<p style="margin:8px 0">${esc(x.comment)}</p>` : ''}${!x.isMine && st.user ? `<button class="btn quiet sm${x.markedHelpfulByMe ? ' on' : ''}" data-act="helpful" data-id="${x.id}">${I('thumb', 's')}Helpful (${x.helpfulCount})</button>` : x.helpfulCount ? `<span class="small muted">${x.helpfulCount} found this helpful</span>` : ''}</div>`).join('') || '<p class="muted">No reviews yet. Used these notes? Tell the next student how it went.</p>'}</div></section>
    </section>
    <aside class="side-col">${verificationPanel(r)}
      ${r.verificationHistory && r.verificationHistory.length ? `<div class="panel"><h3>${I('history', 's')}Review history</h3>${timeline(r.verificationHistory)}</div>` : ''}
      <div class="panel"><div class="row" style="align-items:flex-end"><span class="rating-big">${r.reviewCount ? r.avgRating.toFixed(1) : 'New'}</span><div>${stars(r.avgRating)}<div class="small muted">${plural(r.reviewCount, 'rating')}</div></div></div>
        <div style="display:grid;gap:4px;margin:12px 0">${[5, 4, 3, 2, 1].map((n) => `<div class="dist"><span>${n}★</span><div class="bar"><i style="width:${sum.count ? ((sum.distribution[n] || 0) / sum.count) * 100 : 0}%;background:var(--amber)"></i></div><span>${sum.distribution[n] || 0}</span></div>`).join('')}</div>
        <dl class="kv"><dt>Downloads</dt><dd>${r.downloadCount}</dd><dt>Views</dt><dd>${r.viewCount}</dd><dt>File</dt><dd>${esc(r.file.kindLabel)}, ${fsize(r.file.size)}${r.file.pageCount ? `, ${plural(r.file.pageCount, r.file.kind === 'pptx' ? 'slide' : 'page')}` : ''}</dd><dt>Course</dt><dd>${esc(r.course || r.subject.course)}</dd><dt>University</dt><dd>${esc(r.university || r.subject.university)}</dd></dl></div>
      <div class="panel"><div class="row"><span class="avatar">${esc(initials(r.uploader.name))}</span><div class="grow"><a href="#/user/${r.uploader.id}"><b>${esc(r.uploader.name)}</b></a><div class="small muted">${r.uploader.reputation} points, member since ${fmtDate(r.uploader.memberSince)}</div></div>${pill(r.uploader.badge, 'blue')}</div></div>
      ${r.related.length ? `<div><h3 style="margin:4px 0 10px">Related notes</h3><div style="display:grid;gap:10px">${r.related.slice(0, 4).map((x) => noteCard(x, { save: false })).join('')}</div></div>` : ''}
    </aside></div>`;
  st.stampId = null;
  if (pdf) {
    fileBlob(r.previewUrl).then((b) => { const p = $('#pv'); if (p) p.innerHTML = `<iframe src="${blobUrl(b)}" title="Preview of ${esc(r.title)}"></iframe>`; })
      .catch((e) => { const p = $('#pv'); if (p) p.innerHTML = `<div class="banner bad" style="margin:12px">${I('alert')}<div><b>Preview unavailable</b><p>${esc(e.message)}</p></div></div>`; });
  }
};

/* Upload & edit share the checklist */
function checklistHtml(res, fileState) {
  const c = (res && res.checks) || {};
  const item = (ok, label, hint, warnOnly) => `<li class="${ok ? 'ok' : warnOnly ? 'warn' : ''}"><span class="st">${ok ? I('check') : warnOnly ? '!' : ''}</span><div><b>${esc(label)}</b><small>${esc(hint || '')}</small></div></li>`;
  const f = fileState;
  return `<ul class="checklist">
    ${item(!!f.ok, 'Readable file', f.ok ? `${f.kind.toUpperCase()}, ${fsize(f.size)}` : f.error || 'PDF, Word or PowerPoint, up to 20 MB')}
    ${['title', 'subject', 'unit', 'description', 'tags', 'academicYear', 'categorised', 'duplicate'].map((k) => (c[k] ? item(c[k].ok, c[k].label, c[k].hint, ['categorised', 'duplicate'].includes(k)) : '')).join('')}
  </ul>${res && res.similar && res.similar.length ? `<div class="small" style="margin-top:10px"><b>Similar notes already here:</b><ul style="margin:6px 0 0;padding-left:18px">${res.similar.map((s) => `<li><a href="#/note/${s.id}" target="_blank" rel="noopener">${esc(s.title)}</a></li>`).join('')}</ul></div>` : ''}`;
}
function tagInput(tags) {
  return `<div class="tag-input" data-name="tags">${tags.map((t) => `<span class="chip">${esc(t)}<button type="button" data-act="tag-del" data-t="${esc(t)}" aria-label="Remove tag ${esc(t)}">${I('x', 's')}</button></span>`).join('')}<input id="f-tags" placeholder="${tags.length ? '' : 'Type a topic and press Enter'}" maxlength="30" aria-label="Add tag"></div>`;
}
const FILE_EXT = { pdf: 'pdf', docx: 'docx', pptx: 'pptx' };
function checkLocalFile(file) {
  if (!file) return { ok: false };
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (!FILE_EXT[ext]) return { ok: false, error: 'Only PDF, .docx and .pptx files are supported' };
  if (file.size > MAX_MB * 1048576) return { ok: false, error: `This file is ${fsize(file.size)}. The limit is ${MAX_MB} MB` };
  if (!file.size) return { ok: false, error: 'This file is empty' };
  return { ok: true, kind: ext, size: file.size, name: file.name };
}
function dropZone(id = 'drop') {
  return `<label class="drop" id="${id}" for="${id}-input"><input id="${id}-input" type="file" accept=".pdf,.docx,.pptx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.presentationml.presentation" class="sr">
    ${I('upload', 'l')}<b>Drop your file here, or click to choose</b><span class="small muted">PDF, Word (.docx) or PowerPoint (.pptx), up to ${MAX_MB} MB</span></label>`;
}
function wireDrop(id, onFile) {
  const d = $('#' + id);
  const input = $(`#${id}-input`);
  if (!d) return;
  ['dragenter', 'dragover'].forEach((e) => d.addEventListener(e, (x) => { x.preventDefault(); d.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((e) => d.addEventListener(e, (x) => { x.preventDefault(); d.classList.remove('over'); }));
  d.addEventListener('drop', (x) => { const f = x.dataTransfer.files[0]; if (f) onFile(f); });
  input.addEventListener('change', () => { if (input.files[0]) onFile(input.files[0]); input.value = ''; });
}

const up = { file: null, tags: [], preview: null, busy: false, check: null, abort: null };
pages.upload = async () => {
  if (!st.user) return needLogin();
  if (isSenior()) { shell().innerHTML = empty('Seniors review, students upload', 'Senior Verifier accounts can’t upload notes. Use a student account to share your own.', '<a class="btn" href="#/senior">Back to review desk</a>'); return; }
  const view = shell();
  const q = hashQ();
  Object.assign(up, { file: null, tags: [], preview: null, busy: false, check: null });
  view.innerHTML = skPage();
  let pre = {};
  if (q.subjectId) pre = (await api('/subjects/' + q.subjectId).catch(() => ({ data: {} }))).data || {};
  const [meta, f] = await Promise.all([api('/subjects/meta'), api('/search/filters').catch(() => ({ data: { courses: [] } }))]);
  const u = st.user;
  const cat = q.category || 'full_notes';
  view.innerHTML = `<div class="page-head"><div><h1>Upload notes</h1><p>Share notes or papers for one subject and unit. It goes live straight away and a senior reviews it.</p></div></div>
  <form id="upf" data-form="upload" novalidate class="upload-grid"><div>
    <section class="form-sec"><h2>File</h2><div id="file-area">${dropZone()}</div><div class="field" data-name="file" style="margin:0 0 12px"></div></section>
    <section class="form-sec"><h2>Where it belongs</h2>
      <div class="grid-3"><div class="field"><label for="f-uni">University</label><input id="f-uni" name="university" list="dl-u" value="${esc(pre.university || u.university || '')}" required><datalist id="dl-u">${meta.data.universities.map((x) => `<option value="${esc(x.name)}">`).join('')}</datalist></div>
      <div class="field"><label for="f-course">Course or branch</label><input id="f-course" name="course" list="dl-c" value="${esc(pre.course || u.course || '')}" required><datalist id="dl-c">${f.data.courses.map((x) => `<option value="${esc(x)}">`).join('')}</datalist></div>
      <div class="field"><label for="f-sem">Semester</label><select id="f-sem" name="semester">${opts([...Array(8)].map((_, i) => [i + 1, 'Semester ' + (i + 1)]), pre.semester || u.semester || 1)}</select></div></div>
      <div class="field"><label for="f-subject">Subject</label><select id="f-subject" name="subjectId" required></select><div class="hint">Not listed? <a href="#" data-act="newsub">Add the subject</a>. If it already exists, we’ll reuse it.</div></div>
      <div id="newsub" hidden class="panel" style="background:var(--paper);margin-bottom:16px"><div class="field"><label for="f-newname">New subject name</label><input id="f-newname" name="newName" placeholder="e.g. Data Structures and Algorithms"></div>
        <div class="field"><label for="f-newcode">Subject code <span class="opt">(optional)</span></label><input id="f-newcode" name="newCode" placeholder="e.g. BCS304"></div>
        <div class="field"><label for="f-newunits">Units, one per line</label><textarea id="f-newunits" name="newUnits" rows="4" placeholder="Arrays and Linked Lists&#10;Stacks and Queues"></textarea></div>
        <button type="button" class="btn sm" data-act="mksub">Add subject</button></div>
      <div class="field"><span class="label" id="cat-label">Type of material</span><div class="seg" role="radiogroup" aria-labelledby="cat-label">${CATS.map(([v, n]) => `<label style="--cc:var(--c-${v})"><input type="radio" name="category" value="${v}" ${v === cat ? 'checked' : ''}><span class="dot-c"></span>${n}</label>`).join('')}</div></div>
      <div class="field"><label for="f-unit">Unit</label><select id="f-unit" name="unitId"></select><div class="hint" id="unit-hint"></div></div>
    </section>
    <section class="form-sec"><h2>About the note</h2>
      <div class="field"><label for="f-title">Title</label><input id="f-title" name="title" maxlength="150" required placeholder="e.g. DSA Unit 1: Arrays and Linked Lists, complete notes"><span class="counter" data-for="title">0 / 150</span></div>
      <div class="field"><label for="f-desc">Description</label><textarea id="f-desc" name="description" rows="4" maxlength="1000" placeholder="Topics covered, handwritten or typed, which textbook it follows…"></textarea><span class="counter" data-for="description">0 / 1000</span></div>
      <div class="grid-2"><div class="field"><label for="f-tags">Tags</label>${tagInput([])}<div class="hint">Up to 10 topics, like “linked list” or “recursion”</div></div>
      <div class="field"><label for="f-year">Academic year</label><input id="f-year" name="academicYear" list="dl-y" placeholder="${yearsList()[0]}" maxlength="9"><datalist id="dl-y">${yearsList().map((y) => `<option value="${y}">`).join('')}</datalist></div></div>
    </section></div>
    <aside class="side-col"><div class="panel"><h3>${I('check', 's')}Before you publish</h3><div id="checklist">${checklistHtml(null, {})}</div>
      <p class="small muted" style="margin:12px 0 0">These automatic checks cover format and completeness only. Whether the content is correct is up to a Senior Verifier.</p></div>
      <div class="panel"><div id="up-progress" hidden class="progress" style="margin-bottom:14px"><div class="row"><span id="up-label">Uploading…</span><b id="up-pct">0%</b></div><div class="bar"><i id="up-bar" style="width:0"></i></div></div>
      <div id="dup"></div><button class="btn block lg" type="submit" id="up-submit">${I('upload')}Publish note</button>
      <button type="button" class="btn quiet block" id="up-cancel" data-act="cancel-upload" hidden style="margin-top:6px">Cancel upload</button></div></aside></form>`;
  const form = $('#upf');
  wireDrop('drop', setUploadFile);
  form._loadSubjects = async (selectId) => {
    const e = form.elements;
    const list = (await api('/subjects?' + qs({ university: e.university.value, course: e.course.value, semester: e.semester.value, limit: 100 })).catch(() => ({ data: [] }))).data;
    e.subjectId.innerHTML = opts(list.map((s) => [s.id, `${s.name}${s.code ? ` (${s.code})` : ''}`]), selectId || pre.id, list.length ? 'Choose a subject' : 'No subjects yet. Add one below');
    if (!list.length && e.university.value && e.course.value) $('#newsub').hidden = false;
    await form._loadUnits();
  };
  form._loadUnits = async () => {
    const e = form.elements;
    const id = e.subjectId.value;
    const whole = WHOLE.includes(form.querySelector('[name=category]:checked').value);
    if (!id) { e.unitId.innerHTML = '<option value="">Choose a subject first</option>'; refreshChecklist(); return; }
    const s = (await api('/subjects/' + id)).data;
    e.unitId.innerHTML = opts(s.units.map((x) => [x.id, `Unit ${x.number}: ${x.name}`]), q.unitId, whole ? 'Whole subject (no single unit)' : 'Choose a unit');
    $('#unit-hint').textContent = whole ? 'Question papers usually cover the whole subject, so the unit is optional.' : s.units.length ? '' : 'This subject has no units yet. Add them on the subject page.';
    refreshChecklist();
  };
  await form._loadSubjects();
};
function setUploadFile(file) {
  const res = checkLocalFile(file);
  if (up.preview) { URL.revokeObjectURL(up.preview); up.preview = null; }
  if (!res.ok) { up.file = null; toast(res.error, 'err'); renderFileArea(); refreshChecklist(); return; }
  up.file = file;
  if (res.kind === 'pdf') up.preview = URL.createObjectURL(file);
  const t = $('#f-title');
  if (t && !t.value) { t.value = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim().slice(0, 150); t.dispatchEvent(new Event('input', { bubbles: true })); }
  renderFileArea();
  refreshChecklist();
}
function renderFileArea() {
  const area = $('#file-area');
  if (!area) return;
  if (!up.file) { area.innerHTML = dropZone(); wireDrop('drop', setUploadFile); return; }
  const k = checkLocalFile(up.file).kind;
  area.innerHTML = `<div class="file-chosen"><span class="file-ico">${k.toUpperCase()}</span><div class="grow"><b>${esc(up.file.name)}</b><span class="small muted">${fsize(up.file.size)}</span></div><button type="button" class="btn ghost sm" data-act="remove-file">Change file</button></div>
    ${up.preview ? `<iframe class="preview-frame" src="${up.preview}" title="Preview of your PDF"></iframe>` : '<p class="small muted">Preview is shown for PDFs. Word and PowerPoint files are checked when you publish.</p>'}`;
}
const refreshChecklist = debounce(async () => {
  const form = $('#upf') || $('#editf');
  if (!form) return;
  const e = form.elements;
  const editing = form.id === 'editf';
  const fileState = editing ? { ok: true, kind: form.dataset.kind, size: +form.dataset.size } : up.file ? checkLocalFile(up.file) : {};
  const body = {
    title: e.title.value.trim(), description: e.description.value.trim(), tags: up.tags,
    subjectId: editing ? form.dataset.subject : e.subjectId.value || undefined,
    unitId: e.unitId.value || undefined, category: (form.querySelector('[name=category]:checked') || {}).value,
    academicYear: e.academicYear.value.trim() || undefined, excludeId: editing ? form.dataset.id : undefined,
    fileKind: fileState.ok ? fileState.kind : undefined,
  };
  Object.keys(body).forEach((k) => (body[k] === undefined || body[k] === '') && delete body[k]);
  try { up.check = (await api('/resources/quality-check', { method: 'POST', body })).data; } catch { /* keep the last result */ }
  const box = $('#checklist');
  if (box) box.innerHTML = checklistHtml(up.check, fileState);
}, 350);

function setProgress(p, label) {
  const box = $('#up-progress');
  if (!box) return;
  box.hidden = p === null;
  if (p === null) return;
  $('#up-bar').style.width = `${Math.round(p * 100)}%`;
  $('#up-pct').textContent = `${Math.round(p * 100)}%`;
  $('#up-label').textContent = label || (p >= 1 ? 'Checking the file…' : 'Uploading…');
}
async function submitUpload(form, force = false) {
  if (up.busy) return; // prevents double submissions
  const e = form.elements;
  const cat = form.querySelector('[name=category]:checked').value;
  const errors = {};
  if (!up.file) errors.file = 'Choose a file to upload';
  if (e.title.value.trim().length < 3) errors.title = 'Give your note a title (at least 3 characters)';
  if (!e.subjectId.value) errors.subjectId = 'Choose the subject';
  if (!e.unitId.value && !WHOLE.includes(cat)) errors.unitId = 'Choose the unit this note covers';
  if (e.academicYear.value && !/^(19|20)\d{2}(-(\d{2}|(19|20)\d{2}))?$/.test(e.academicYear.value.trim())) errors.academicYear = 'Use a year like 2024 or 2024-25';
  if (Object.keys(errors).length) { showErrors(form, { message: 'Please fix the highlighted fields', data: { errors } }); return; }
  $$('.err.srv', form).forEach((x) => x.remove());
  $$('.field.bad', form).forEach((x) => x.classList.remove('bad'));

  const fd = new FormData();
  fd.append('title', e.title.value.trim());
  fd.append('description', e.description.value.trim());
  fd.append('category', cat);
  fd.append('subjectId', e.subjectId.value);
  if (e.unitId.value) fd.append('unitId', e.unitId.value);
  if (up.tags.length) fd.append('tags', up.tags.join(','));
  if (e.academicYear.value.trim()) fd.append('academicYear', e.academicYear.value.trim());
  if (force) fd.append('force', 'true');
  fd.append('file', up.file);

  up.busy = true;
  const btn = $('#up-submit');
  busy(btn, true, 'Publishing…');
  $('#up-cancel').hidden = false;
  $('#dup').innerHTML = '';
  const onProgress = (p) => setProgress(p);
  onProgress.bindAbort = (fn) => { up.abort = fn; };
  setProgress(0);
  try {
    const r = await xhrUpload('POST', '/resources', fd, onProgress);
    toast(r.message);
    location.hash = '#/note/' + r.data.id;
  } catch (err) {
    setProgress(null);
    const d = err.data || {};
    if (err.aborted) toast('Upload cancelled', 'info');
    else if (d.errorCode === 'SIMILAR_RESOURCE') {
      const ok = await modal({ title: 'Similar notes already exist', body: `<p class="muted">These look close to yours. If yours is different (another teacher, more detail, handwritten), publish it anyway.</p><ul>${d.details.similar.map((s) => `<li><a href="#/note/${s.id}" target="_blank" rel="noopener">${esc(s.title)}</a>${s.uploader ? ` <span class="muted small">by ${esc(s.uploader)}</span>` : ''}</li>`).join('')}</ul>`, submit: 'Publish anyway' });
      up.busy = false;
      busy(btn, false);
      if (ok) return submitUpload(form, true);
    } else if (d.errorCode === 'DUPLICATE_FILE') {
      $('#dup').innerHTML = `<div class="banner bad">${I('alert')}<div><b>This exact file is already on StudySphere</b><p><a href="#/note/${d.details.existing.id}">${esc(d.details.existing.title)}</a></p></div></div>`;
    } else showErrors(form, err);
  } finally {
    up.busy = false;
    up.abort = null;
    busy(btn, false);
    const c = $('#up-cancel');
    if (c) c.hidden = true;
  }
}

pages.edit = async (id) => {
  if (!st.user) return needLogin();
  const view = shell();
  view.innerHTML = skPage();
  const r = (await api('/resources/' + id)).data;
  if (!r.canEdit) { view.innerHTML = empty('You can’t edit this note', 'Only the student who uploaded it (or an admin) can change it.', `<a class="btn" href="#/note/${id}">Back to the note</a>`); return; }
  const s = (await api('/subjects/' + r.subject.id)).data;
  const v = r.verification;
  up.tags = [...r.tags];
  up.file = null;
  view.innerHTML = `<a class="back" href="#/note/${id}">${I('back', 's')}Back to the note</a><div class="page-head"><div><h1>Edit note</h1><p>${esc(r.subject.name)}</p></div></div>
    ${v.status === 'changes_requested' || v.status === 'rejected' ? `<div class="banner warn">${I('message')}<div><b>${v.status === 'rejected' ? 'Rejected' : 'Changes requested'} by ${esc(v.reviewedBy?.name || 'a senior')}</b>${v.feedback ? `<p class="hand" style="margin-top:6px">${esc(v.feedback)}</p>` : ''}<p class="small">When you save, the note goes back to the review queue as version ${(v.revision || 1) + 1}.</p></div></div>` : ''}
    ${v.isVerified ? `<div class="banner info">${I('shield')}<div><b>This note is Senior Verified</b><p>Changing the title, description, unit, type or file sends it back for review, and the seal is removed until a senior checks it again. Changing only tags or the year keeps the seal.</p></div></div>` : ''}
    <form id="editf" data-form="edit" data-id="${id}" data-subject="${r.subject.id}" data-kind="${r.file.kind}" data-size="${r.file.size}" novalidate class="upload-grid"><div>
      <section class="form-sec"><h2>About the note</h2>
        <div class="field"><label for="f-title">Title</label><input id="f-title" name="title" maxlength="150" value="${esc(r.title)}" required><span class="counter" data-for="title">${r.title.length} / 150</span></div>
        <div class="field"><label for="f-desc">Description</label><textarea id="f-desc" name="description" rows="5" maxlength="1000">${esc(r.description)}</textarea><span class="counter" data-for="description">${r.description.length} / 1000</span></div>
        <div class="field"><span class="label">Type of material</span><div class="seg" role="radiogroup">${CATS.map(([c, n]) => `<label style="--cc:var(--c-${c})"><input type="radio" name="category" value="${c}" ${c === r.category ? 'checked' : ''}><span class="dot-c"></span>${n}</label>`).join('')}</div></div>
        <div class="grid-2"><div class="field"><label for="f-unit">Unit</label><select id="f-unit" name="unitId">${opts(s.units.map((x) => [x.id, `Unit ${x.number}: ${x.name}`]), r.unit?.id, 'Whole subject (no single unit)')}</select></div>
        <div class="field"><label for="f-year">Academic year</label><input id="f-year" name="academicYear" list="dl-y" value="${esc(r.academicYear || '')}" maxlength="9" placeholder="${yearsList()[0]}"><datalist id="dl-y">${yearsList().map((y) => `<option value="${y}">`).join('')}</datalist></div></div>
        <div class="field"><label for="f-tags">Tags</label>${tagInput(up.tags)}</div></section>
      ${r.isOwner ? `<section class="form-sec"><h2>Replace the file <span class="opt small muted" style="font-weight:400">(optional)</span></h2><p class="small muted">Current file: ${esc(r.file.originalName)}, ${fsize(r.file.size)}</p><div id="file-area">${dropZone()}</div></section>` : ''}
    </div><aside class="side-col"><div class="panel"><h3>${I('check', 's')}Checklist</h3><div id="checklist">${checklistHtml(null, { ok: true, kind: r.file.kind, size: r.file.size })}</div></div>
      <div class="panel"><div id="up-progress" hidden class="progress" style="margin-bottom:14px"><div class="row"><span id="up-label">Uploading…</span><b id="up-pct">0%</b></div><div class="bar"><i id="up-bar" style="width:0"></i></div></div>
      <button class="btn block lg" type="submit">${v.status === 'changes_requested' || v.status === 'rejected' ? `${I('refresh')}Save and resubmit` : 'Save changes'}</button><a class="btn quiet block" href="#/note/${id}" style="margin-top:6px">Cancel</a></div></aside></form>`;
  if (r.isOwner) wireDrop('drop', (file) => { const res = checkLocalFile(file); if (!res.ok) return toast(res.error, 'err'); up.file = file; $('#file-area').innerHTML = `<div class="file-chosen"><span class="file-ico">${res.kind.toUpperCase()}</span><div class="grow"><b>${esc(file.name)}</b><span class="small muted">${fsize(file.size)}. Replaces the current file when you save.</span></div><button type="button" class="btn ghost sm" data-act="edit-remove-file">Keep current file</button></div>`; });
  refreshChecklist();
};
async function submitEdit(form) {
  const e = form.elements;
  const id = form.dataset.id;
  const body = { title: e.title.value.trim(), description: e.description.value.trim(), category: form.querySelector('[name=category]:checked').value, tags: up.tags };
  if (e.unitId.value) body.unitId = e.unitId.value;
  else body.clearUnit = true;
  if (e.academicYear.value.trim()) body.academicYear = e.academicYear.value.trim();
  await withForm(form, async () => {
    let r = await api('/resources/' + id, { method: 'PUT', body });
    if (up.file) {
      const fd = new FormData();
      fd.append('file', up.file);
      setProgress(0);
      try { r = await xhrUpload('PUT', `/resources/${id}/file`, fd, (p) => setProgress(p)); } finally { setProgress(null); }
      up.file = null;
    }
    toast(r.message);
    location.hash = '#/note/' + id;
  });
}

/* Profile (my notes) */
pages.profile = async () => {
  if (!st.user) return needLogin();
  if (isSenior()) { location.hash = '#/settings'; return; }
  const view = shell();
  const q = hashQ();
  view.innerHTML = skPage();
  const [d, list] = await Promise.all([api('/dashboard'), api('/dashboard/contributions?' + qs({ limit: 24, verification: q.v, page: q.page }))]);
  const v = d.data.verification;
  const u = st.user;
  const tab = (val, label, n) => `<a class="${(q.v || '') === val ? 'on' : ''}" href="#/profile${val ? `?v=${val}` : ''}">${label}${n !== undefined ? `<span class="n">${n}</span>` : ''}</a>`;
  view.innerHTML = `<div class="page-head"><div class="row" style="flex-wrap:nowrap"><span class="avatar" style="width:56px;height:56px;font-size:1.2rem">${esc(initials(u.name))}</span><div><h1 style="margin:0">${esc(u.name)}</h1><p>${[u.course, u.semester ? `Semester ${u.semester}` : '', u.university].filter(Boolean).map(esc).join(', ') || esc(u.email)}</p></div></div>
    <div class="row">${pill(`${d.data.reputation.badge}, ${d.data.reputation.points} points`, 'blue')}<a class="btn ghost" href="#/settings">${I('settings')}Settings</a><a class="btn" href="#/upload">${I('upload')}Upload</a></div></div>
    <nav class="tabs" aria-label="Filter my notes">${tab('', 'All notes', d.data.stats.totalUploads)}${tab('pending', 'Pending review', v.pending)}${tab('changes_requested', 'Changes requested', v.changes_requested)}${tab('verified', 'Verified', v.verified)}${tab('rejected', 'Rejected', v.rejected)}</nav>
    ${q.v === 'changes_requested' && list.data.length ? '<div class="banner warn">' + I('message') + '<div><b>Open a note to read the senior’s feedback</b><p>Edit it and save to resubmit it for review.</p></div></div>' : ''}
    ${list.data.length ? cards(list.data, { owner: true, save: false }) + pager(list.pagination) : empty(q.v ? 'Nothing here' : 'You haven’t uploaded any notes yet', q.v ? 'No notes with this status.' : 'Share notes from a subject you’ve finished. Seniors will review them and good ones get the seal.', '<a class="btn" href="#/upload">Upload notes</a>')}`;
};

pages.settings = async () => {
  if (!st.user) return needLogin();
  const view = shell();
  const u = st.user;
  view.innerHTML = `<div class="page-head"><div><h1>Account settings</h1><p>${esc(u.email)}${isSenior() ? ', Senior Verifier account' : ''}</p></div></div>
    <div class="grid-2" style="gap:16px;align-items:start">
    <form class="panel" data-form="profile" novalidate><h2>Profile</h2>
      <div class="field"><label for="p-name">Name</label><input id="p-name" name="name" value="${esc(u.name)}" required maxlength="60"></div>
      ${isSenior() ? '<p class="small muted">Department and designation are managed by your administrator.</p>' : `<div class="field"><label for="p-uni">University</label><input id="p-uni" name="university" value="${esc(u.university || '')}"></div>
      <div class="grid-2"><div class="field"><label for="p-course">Course</label><input id="p-course" name="course" value="${esc(u.course || '')}"></div><div class="field"><label for="p-sem">Semester</label><select id="p-sem" name="semester">${opts([...Array(8)].map((_, i) => [i + 1, `Semester ${i + 1}`]), u.semester, 'Not set')}</select></div></div>`}
      <button class="btn" type="submit">Save profile</button></form>
    <form class="panel" data-form="password" novalidate><h2>Change password</h2>
      ${pwField('currentPassword', 'Current password', 'current-password')}${pwField('newPassword', 'New password', 'new-password', 'At least 8 characters with a letter and a number. You’ll stay signed in here; other devices are signed out.')}
      <button class="btn" type="submit">Change password</button></form></div>`;
};

pages.user = async (id) => {
  const view = shell();
  view.innerHTML = skPage();
  const d = (await api('/auth/users/' + id)).data;
  const u = d.user;
  view.innerHTML = `<div class="page-head"><div class="row" style="flex-wrap:nowrap"><span class="avatar" style="width:56px;height:56px;font-size:1.2rem">${esc(initials(u.name))}</span><div><h1 style="margin:0">${esc(u.name)}</h1><p>${[u.course, u.university].filter(Boolean).map(esc).join(', ')}${u.joinedAt ? `, joined ${fmtDate(u.joinedAt)}` : ''}</p></div></div>${pill(`${u.badge}, ${u.reputation} points`, 'blue')}</div>
    <div class="figures"><div class="figure"><b>${d.stats.uploads}</b><span>Notes shared</span></div><div class="figure"><b>${d.stats.verified}</b><span>Senior verified</span></div><div class="figure"><b>${d.stats.downloads}</b><span>Downloads</span></div><div class="figure"><b>${d.stats.reviewsReceived}</b><span>Reviews received</span></div></div>
    <section class="sec"><div class="sec-head"><h2>Recent notes</h2><a href="#/search?uploaderId=${u.id}">See all</a></div>${d.recentUploads.length ? cards(d.recentUploads) : empty('No public notes yet', 'Notes appear here once they’re published.')}</section>`;
};

pages.notifications = async () => {
  if (!st.user) return needLogin();
  const view = shell();
  const q = hashQ();
  view.innerHTML = skPage();
  const r = await api('/notifications?' + qs({ unread: q.unread, page: q.page, limit: 20 }));
  st.unread = r.unread;
  shell();
  view.innerHTML = `<div class="page-head"><div><h1>Notifications</h1><p>Updates from Senior Verifiers about your notes.</p></div>${r.unread ? '<button class="btn ghost" data-act="notif-all">Mark all as read</button>' : ''}</div>
    <nav class="tabs"><a class="${q.unread ? '' : 'on'}" href="#/notifications">All</a><a class="${q.unread ? 'on' : ''}" href="#/notifications?unread=true">Unread<span class="n">${r.unread}</span></a></nav>
    ${r.data.length ? `<div class="panel flush">${r.data.map((n) => notifRow(n)).join('')}</div>${pager(r.pagination)}` : empty(q.unread ? 'You’re all caught up' : 'No notifications yet', 'When a senior verifies your notes, asks for changes or rejects one, you’ll see it here.')}`;
};

/* Admin */
pages.admin = async () => {
  if (!isAdmin()) { shell().innerHTML = empty('Admins only', 'You don’t have access to this page.', '<a class="btn" href="#/">Go home</a>'); return; }
  const view = shell();
  const tab = hashQ().tab || 'overview';
  view.innerHTML = skPage();
  const s = (await api('/admin/stats')).data;
  const tabs = [['overview', 'Overview'], ['reports', 'Reports', s.openReports], ['pending', 'Awaiting moderator', s.resources.pending], ['removed', 'Removed'], ['seniors', 'Senior Verifiers', s.seniors], ['users', 'Users']];
  let body = '';
  if (tab === 'overview') {
    body = `<div class="figures"><div class="figure"><b>${s.users}</b><span>Accounts</span></div><div class="figure"><b>${s.resources.approved}</b><span>Published notes</span></div><div class="figure${s.openReports ? ' alert' : ''}"><b>${s.openReports}</b><span>Open reports</span></div><div class="figure"><b>${s.seniors}</b><span>Active seniors</span></div></div>
      <div class="panel" style="margin-top:16px"><h3>Senior verification</h3><dl class="kv"><dt>Pending review</dt><dd>${s.verification.pending}</dd><dt>Verified</dt><dd>${s.verification.verified}</dd><dt>Changes requested</dt><dd>${s.verification.changes_requested}</dd><dt>Rejected</dt><dd>${s.verification.rejected}</dd><dt>Subjects</dt><dd>${s.subjects}</dd><dt>Reviews</dt><dd>${s.reviews}</dd></dl></div>`;
  } else if (tab === 'reports') {
    const d = (await api('/admin/reports?status=open')).data;
    body = d.length ? `<div class="panel flush">${d.map((x) => `<div class="list-row"><div><h4>${x.resource ? `<a href="#/note/${x.resource.id}">${esc(x.resource.title)}</a>` : 'Deleted note'}</h4><div class="meta-row">${pill(REASONS[x.reason] || x.reason, 'red')}<span>Reported by ${esc(x.reporter?.name)} ${ago(x.createdAt)}</span><span>Uploader: ${esc(x.resource?.uploader?.name || '')}</span><span>${plural(x.resource?.reportCount || 0, 'report')} in total</span></div>${x.details ? `<p class="small" style="margin:6px 0 0">${esc(x.details)}</p>` : ''}</div><div class="row"><button class="btn ghost sm" data-act="rep" data-id="${x.id}" data-a="dismiss">Dismiss</button><button class="btn danger sm" data-act="rep" data-id="${x.id}" data-a="remove_resource">Remove note</button></div></div>`).join('')}</div>` : empty('No open reports', 'Nothing needs moderation right now.');
  } else if (tab === 'pending' || tab === 'removed') {
    const d = (await api('/admin/resources?status=' + tab)).data;
    body = d.length ? `<div class="panel flush">${d.map((x) => `<div class="list-row"><div><h4><a href="#/note/${x.id}">${esc(x.title)}</a></h4><div class="meta-row"><span>${esc(x.uploader?.name)}</span><span>${esc(x.subject?.name)}</span><span>${ago(x.createdAt)}</span>${x.moderationNote ? `<span>${esc(x.moderationNote)}</span>` : ''}</div></div><div class="row"><button class="btn sm" data-act="setst" data-id="${x.id}" data-s="approved">Publish</button>${tab === 'pending' ? `<button class="btn danger sm" data-act="setst" data-id="${x.id}" data-s="removed">Remove</button>` : `<button class="btn ghost sm" data-act="purge" data-id="${x.id}">Delete permanently</button>`}</div></div>`).join('')}</div>` : empty('All clear', 'Nothing here right now.');
  } else if (tab === 'seniors') {
    const d = await api('/admin/seniors');
    body = `<div class="detail" style="grid-template-columns:minmax(0,1fr) 340px"><div class="panel flush"><div class="table-wrap"><table class="simple"><thead><tr><th>Senior</th><th>Reviews</th><th>Last sign-in</th><th>Status</th><th></th></tr></thead><tbody>
      ${d.data.map((x) => `<tr><td><b>${esc(x.name)}</b><div class="small muted">${esc(x.email)}${x.designation ? `, ${esc(x.designation)}` : ''}${x.department ? `, ${esc(x.department)}` : ''}</div></td><td>${x.reviewed} (${x.verified} verified)</td><td>${x.lastLoginAt ? ago(x.lastLoginAt) : 'Never'}</td><td>${x.isActive ? pill('Active', 'green') : pill('Deactivated', 'red')}</td>
      <td><div class="row" style="flex-wrap:nowrap"><button class="btn ghost sm" data-act="senior-reset" data-id="${x.id}" data-name="${esc(x.name)}">Reset password</button><button class="btn ${x.isActive ? 'quiet' : 'ghost'} sm" data-act="senior-active" data-id="${x.id}" data-v="${!x.isActive}">${x.isActive ? 'Deactivate' : 'Reactivate'}</button></div></td></tr>`).join('') || '<tr><td colspan="5" class="muted">No senior accounts yet. Create the first one.</td></tr>'}
      </tbody></table></div></div>
      <form class="panel" data-form="senior-create" novalidate><h3>${I('shield', 's')}Create a Senior Verifier</h3><p class="small muted">${d.allowedDomains.length ? `Official emails only: ${d.allowedDomains.map((x) => '@' + esc(x)).join(', ')}` : 'Tip: set SENIOR_EMAIL_DOMAINS to only allow official college emails.'}</p>
        <div class="field"><label for="s-name">Full name</label><input id="s-name" name="name" required maxlength="60"></div>
        <div class="field"><label for="s-email">Official email</label><input id="s-email" name="email" type="email" required></div>
        <div class="grid-2"><div class="field"><label for="s-des">Designation <span class="opt">(optional)</span></label><input id="s-des" name="designation" placeholder="Final-year mentor"></div><div class="field"><label for="s-dep">Department <span class="opt">(optional)</span></label><input id="s-dep" name="department" placeholder="CSE"></div></div>
        ${pwField('password', 'Temporary password', 'new-password', 'Share it privately. They can change it under Account settings.')}
        <button class="btn seal block" type="submit">Create senior account</button></form></div>`;
  } else if (tab === 'users') {
    const q = hashQ().q || '';
    const d = await api('/admin/users?' + qs({ q, limit: 50 }));
    body = `<form class="row" data-form="admin-user-search" style="margin-bottom:14px"><input class="input grow" name="q" value="${esc(q)}" placeholder="Search by name or email" style="max-width:360px"><button class="btn ghost" type="submit">Search</button></form>
      <div class="panel flush"><div class="table-wrap"><table class="simple"><thead><tr><th>User</th><th>Role</th><th>Joined</th><th>Status</th></tr></thead><tbody>${d.data.map((x) => `<tr><td><b>${esc(x.name)}</b><div class="small muted">${esc(x.email)}</div></td>
      <td>${x.role === 'senior' ? pill('Senior Verifier', 'green') : x.id === st.user.id ? pill(x.role) : `<select class="input" style="width:auto;min-height:34px" data-act="user-role" data-id="${x.id}">${opts([['student', 'Student'], ['admin', 'Admin']], x.role)}</select>`}</td><td>${fmtDate(x.createdAt)}</td>
      <td>${x.role === 'senior' || x.id === st.user.id ? (x.isActive ? pill('Active', 'green') : pill('Deactivated', 'red')) : `<button class="btn ${x.isActive ? 'quiet' : 'ghost'} sm" data-act="user-active" data-id="${x.id}" data-v="${!x.isActive}">${x.isActive ? 'Deactivate' : 'Reactivate'}</button>`}</td></tr>`).join('')}</tbody></table></div></div>`;
  }
  view.innerHTML = `<div class="page-head"><div><h1>Administration</h1><p>Moderation, senior accounts and users.</p></div></div>
    <nav class="tabs">${tabs.map(([v, n, c]) => `<a class="${tab === v ? 'on' : ''}" href="#/admin?tab=${v}">${n}${c ? `<span class="n">${c}</span>` : ''}</a>`).join('')}</nav>${body}`;
};

/* ───────────────────────── Senior Verifier portal ───────────────────────── */
function seniorGuard() {
  if (!st.user) { location.hash = '#/senior/login'; return false; }
  if (!isSenior()) {
    shell().innerHTML = empty('This area is for Senior Verifiers', 'Senior accounts are created by the college administrator and sign in through the senior portal.', '<a class="btn" href="#/senior/login">Go to senior login</a>');
    return false;
  }
  return true;
}
const queueRow = (r) => `<div class="list-row"><div><h4><a href="#/senior/review/${r.id}">${esc(r.title)}</a></h4>
  <div class="meta-row"><span class="cat" style="--cc:var(--c-${r.category})">${esc(CL[r.category])}</span><span>${esc(r.subject?.name || '')}${r.unit ? `, unit ${r.unit.number}` : ''}</span><span>by ${esc(r.uploader?.name || '')}</span><span title="${esc(fmtDate(r.createdAt))}">submitted ${ago(r.createdAt)}</span>
  ${r.verification.revision > 1 ? pill(`Resubmitted, version ${r.verification.revision}`, 'blue') : ''}${r.quality.level === 'needs_info' ? pill('Missing details', 'amber') : ''}${r.isOwnUpload ? pill('Your upload', 'red') : ''}</div></div>
  <a class="btn ${r.isOwnUpload ? 'ghost' : ''} sm" href="#/senior/review/${r.id}">${r.verification.status === 'pending' ? 'Review' : 'Open'}</a></div>`;

pages.senior = async () => {
  if (!seniorGuard()) return;
  const view = shell();
  view.innerHTML = skPage();
  const d = (await api('/senior/overview')).data;
  const c = d.counts;
  setQueueCount(c.pending);
  view.innerHTML = `<div class="page-head"><div><h1>${greeting()}, ${esc(first(d.senior.name))}</h1><p>${c.pending ? `${plural(c.pending, 'note')} waiting for review${c.resubmitted ? `, ${c.resubmitted} of them resubmitted` : ''}.` : 'The review queue is empty. Nice work.'}</p></div><a class="btn seal" href="#/senior/queue">${I('inbox')}Open review queue</a></div>
    <div class="figures"><div class="figure${c.pending ? ' alert' : ''}"><b>${c.pending}</b><span>Awaiting review</span></div><div class="figure"><b>${c.changesRequested}</b><span>Waiting on students</span></div><div class="figure"><b>${c.verified}</b><span>Verified on StudySphere</span></div><div class="figure"><b>${c.myActionsThisWeek}</b><span>Your reviews this week</span></div></div>
    <div class="detail sec"><section><div class="sec-head"><h2>Recently submitted</h2><a href="#/senior/queue">See full queue</a></div>
      ${d.recentSubmissions.length ? `<div class="panel flush"><div class="list">${d.recentSubmissions.map(queueRow).join('')}</div></div>` : empty('Nothing to review', 'New uploads land here automatically.')}</section>
    <aside class="side-col"><div class="panel"><h3>${I('history', 's')}Your recent decisions</h3>${d.recentHistory.length ? `<ul class="timeline">${d.recentHistory.map((h) => { const [t, col] = ACTION_TEXT[h.action] || [h.action, 'var(--ink-3)']; return `<li style="--tc:${col}"><a href="#/senior/review/${h.resource.id}" style="color:var(--ink);font-weight:600">${esc(h.resource.title)}</a><div class="small">${t}</div><div class="when">${ago(h.createdAt)}</div></li>`; }).join('')}</ul><a class="btn ghost sm block" href="#/senior/history">Full history</a>` : '<p class="small muted">Your verifications will be listed here.</p>'}</div>
      <div class="panel"><h3>${I('shield', 's')}What verifying means</h3><p class="small" style="margin:0">Your name and the date appear next to the seal. Verify notes that are accurate, readable and match their subject and unit. Ask for changes when they’re close, and reject them with a reason when they’re wrong or misleading.</p></div></aside></div>`;
};
function setQueueCount(n) {
  const el = $('#queue-count');
  if (!el) return;
  el.hidden = !n;
  el.textContent = n > 99 ? '99+' : n;
}

pages.seniorQueue = async () => {
  if (!seniorGuard()) return;
  const view = shell();
  const q = hashQ();
  const status = q.status || 'pending';
  view.innerHTML = skPage();
  const [list, o, subs] = await Promise.all([api('/senior/queue?' + qs({ ...q, status, limit: 20 })), api('/senior/overview'), api('/senior/queue/subjects')]);
  const c = o.data.counts;
  setQueueCount(c.pending);
  const tab = (v, n, k) => `<a class="${status === v ? 'on' : ''}" href="#/senior/queue?status=${v}">${n}<span class="n">${k}</span></a>`;
  view.innerHTML = `<div class="page-head"><div><h1>Review queue</h1><p>Oldest first, so nobody waits too long.</p></div></div>
    <nav class="tabs">${tab('pending', 'Awaiting review', c.pending)}${tab('changes_requested', 'Changes requested', c.changesRequested)}${tab('verified', 'Verified', c.verified)}${tab('rejected', 'Rejected', c.rejected)}</nav>
    <form class="row" data-form="queue-filter" style="margin-bottom:14px"><input class="input" name="q" value="${esc(q.q || '')}" placeholder="Search title, subject, uploader or tag" style="max-width:320px;flex:1">
      <select class="input" name="subjectId" style="width:auto">${opts(subs.data.map((s) => [s.id, `${s.name} (${s.count})`]), q.subjectId, 'All subjects')}</select>
      <select class="input" name="category" style="width:auto">${opts(CATS, q.category, 'All types')}</select>
      <select class="input" name="sort" style="width:auto">${opts([['oldest', 'Oldest first'], ['newest', 'Newest first'], ['updated', 'Recently updated']], q.sort || 'oldest')}</select>
      <button class="btn ghost" type="submit">Apply</button></form>
    ${list.data.length ? `<div class="panel flush"><div class="list">${list.data.map(queueRow).join('')}</div></div>${pager(list.pagination)}` : empty(status === 'pending' ? 'The queue is clear' : 'Nothing here', status === 'pending' ? 'Every submitted note has been reviewed. New uploads will appear here.' : 'No notes with this status match your filters.')}`;
};

pages.seniorReview = async (id) => {
  if (!seniorGuard()) return;
  const view = shell();
  view.innerHTML = skPage();
  const r = (await api('/senior/resources/' + id)).data;
  const v = r.verification;
  const checks = r.quality.checks || {};
  const pdf = r.file.previewable;
  const can = (a) => !r.isOwnUpload && ({ verify: ['pending', 'changes_requested', 'rejected'], reject: ['pending', 'changes_requested', 'verified'], changes: ['pending', 'verified'] }[a].includes(v.isVerified ? 'verified' : v.status));
  view.innerHTML = `<a class="back" href="#/senior/queue">${I('back', 's')}Review queue</a>
    <div class="detail-head"><div class="grow"><div class="meta-row" style="margin-bottom:8px"><span class="cat" style="--cc:var(--c-${r.category})">${esc(CL[r.category])}</span>${v.isVerified ? '' : vPill(v)}${v.revision > 1 ? pill(`Version ${v.revision}`, 'blue') : ''}</div>
      <h1>${esc(r.title)}</h1><div class="meta-row muted"><span>${esc(r.subject.name)}</span><span>${r.unit ? `Unit ${r.unit.number}: ${esc(r.unit.name)}` : 'Whole subject'}</span><span>submitted ${ago(r.createdAt)}</span></div>
      ${v.isVerified ? `<div style="margin-top:12px">${seal(false, st.stampId === r.id ? 'stamp-in' : '')}</div>` : ''}</div>
      <button class="btn ghost" data-act="dl" data-id="${id}" data-name="${esc(r.title)}" data-ext="${r.file.kind}">${I('download')}Download</button></div>
    <div class="detail"><section>
      <div class="viewer" id="pv">${pdf ? '<div class="sk" style="height:72vh;border:0"></div>' : `<div class="file-card"><span class="file-ico">${esc(r.file.kind.toUpperCase())}</span><div class="grow"><b>${esc(r.file.originalName)}</b><div class="small muted">${esc(r.file.kindLabel)}, ${fsize(r.file.size)}. Download it to review.</div></div></div>`}</div>
      <h2 style="margin-top:24px">Description</h2>${r.description ? `<p style="white-space:pre-line;max-width:72ch">${esc(r.description)}</p>` : '<p class="muted">The uploader didn’t add a description.</p>'}
      ${r.tags.length ? `<div class="chips">${r.tags.map((t) => `<span class="chip">${esc(t)}</span>`).join('')}</div>` : '<p class="muted small">No tags.</p>'}
      ${r.history.length ? `<section class="sec"><h2>History</h2>${timeline(r.history)}</section>` : ''}
    </section><aside class="side-col">
      <div class="panel"><h3>Your decision</h3>
        ${r.isOwnUpload ? '<div class="banner warn" style="margin:0">' + I('alert') + '<div><b>This is your own upload</b><p class="small">Another senior has to review it.</p></div></div>' : `
        ${v.feedback && !v.isVerified ? `<p class="small muted" style="margin-bottom:6px">Last feedback from ${esc(v.reviewedBy?.name || 'a senior')}:</p><p class="hand" style="margin-top:0">${esc(v.feedback)}</p>` : ''}
        <div style="display:grid;gap:8px">
        <button class="btn seal lg block" data-act="decide" data-d="verify" data-id="${id}" ${can('verify') ? '' : 'disabled'}>${I('shield')}Verify note</button>
        <button class="btn warn block" data-act="decide" data-d="changes" data-id="${id}" ${can('changes') ? '' : 'disabled'}>${I('message')}Request changes</button>
        <button class="btn ghost block" data-act="decide" data-d="reject" data-id="${id}" ${can('reject') ? '' : 'disabled'} style="color:var(--red)">${I('xcircle')}Reject note</button></div>
        <p class="small muted" style="margin:10px 0 0">The uploader is notified straight away. Rejected notes are hidden from other students.</p>`}</div>
      <div class="panel"><h3>${I('user', 's')}Uploader</h3><div class="row"><span class="avatar">${esc(initials(r.uploader.name))}</span><div class="grow"><b>${esc(r.uploader.name)}</b><div class="small muted">${[r.uploader.course, r.uploader.semester ? `Sem ${r.uploader.semester}` : '', r.uploader.university].filter(Boolean).map(esc).join(', ')}</div></div></div>
        <dl class="kv" style="margin-top:12px"><dt>Reputation</dt><dd>${r.uploader.reputation} (${esc(r.uploader.badge)})</dd><dt>Notes shared</dt><dd>${r.uploader.uploads}</dd><dt>Verified before</dt><dd>${r.uploader.verifiedUploads}</dd></dl></div>
      <div class="panel"><h3>${I('file', 's')}Details</h3><dl class="kv"><dt>Course</dt><dd>${esc(r.course || '')}</dd><dt>Semester</dt><dd>${r.semester || ''}</dd><dt>Year</dt><dd>${esc(r.academicYear || 'Not given')}</dd><dt>File</dt><dd>${esc(r.file.kindLabel)}, ${fsize(r.file.size)}${r.file.pageCount ? `, ${plural(r.file.pageCount, r.file.kind === 'pptx' ? 'slide' : 'page')}` : ''}</dd><dt>Uploaded</dt><dd>${fmtDate(r.createdAt)}</dd><dt>Downloads</dt><dd>${r.downloadCount}</dd></dl></div>
      <div class="panel"><h3>${I('check', 's')}Automated checks</h3><ul class="checklist">${Object.values(checks).map((c) => `<li class="${c.ok ? 'ok' : 'warn'}"><span class="st">${c.ok ? I('check') : '!'}</span><div><b>${esc(c.label)}</b><small>${esc(c.hint || '')}</small></div></li>`).join('')}</ul><p class="small muted" style="margin:8px 0 0">These only cover completeness. Whether the content is accurate is your call.</p></div>
    </aside></div>`;
  st.stampId = null;
  if (pdf) {
    fileBlob(r.previewUrl).then((b) => { const p = $('#pv'); if (p) p.innerHTML = `<iframe src="${blobUrl(b)}" title="Preview of ${esc(r.title)}"></iframe>`; })
      .catch((e) => { const p = $('#pv'); if (p) p.innerHTML = `<div class="banner bad" style="margin:12px">${I('alert')}<div><b>Preview unavailable</b><p>${esc(e.message)}</p></div></div>`; });
  }
};

const DECISIONS = {
  verify: { title: 'Verify this note', path: 'verify', submit: 'Verify note', cls: 'seal', label: 'Comment for the student <span class="opt">(optional, shown on the note)</span>', ph: 'e.g. Clear and complete. The solved examples are especially good.', required: false },
  changes: { title: 'Request changes', path: 'request-changes', submit: 'Send request', cls: 'warn', label: 'What should the student change?', ph: 'e.g. Pages 4 to 6 are blurry. Please rescan them and add a short description.', required: true },
  reject: { title: 'Reject this note', path: 'reject', submit: 'Reject note', cls: 'danger', label: 'Reason for rejecting', ph: 'e.g. These notes are for a different subject (Unit 2 of OS, not DBMS).', required: true },
};
async function decide(kind, id) {
  const d = DECISIONS[kind];
  const res = await modal({
    title: d.title,
    body: `<div class="field"><label for="dc">${d.label}</label><textarea id="dc" name="comment" rows="4" maxlength="1000" placeholder="${esc(d.ph)}" ${d.required ? 'required minlength="10"' : ''}></textarea>${d.required ? '<div class="hint">At least 10 characters. The student sees exactly what you write.</div>' : ''}</div>`,
    submit: d.submit,
    submitClass: d.cls,
    onSubmit: async (f) => {
      const comment = f.elements.comment.value.trim();
      if (d.required && comment.length < 10) throw Object.assign(new Error('Please write at least 10 characters'), { data: { errors: { comment: 'Please write at least 10 characters so the student knows what to do' } } });
      return api(`/senior/resources/${id}/${d.path}`, { method: 'POST', body: comment ? { comment } : {} });
    },
  });
  if (!res) return;
  toast(res.message);
  if (kind === 'verify') st.stampId = id;
  route();
}

pages.seniorHistory = async () => {
  if (!seniorGuard()) return;
  const view = shell();
  const q = hashQ();
  view.innerHTML = skPage();
  const r = await api('/senior/history?' + qs({ action: q.action, scope: q.scope, page: q.page, limit: 25 }));
  const t = (val, label) => `<a class="${(q.action || '') === val ? 'on' : ''}" href="#/senior/history?${qs({ action: val, scope: q.scope })}">${label}</a>`;
  view.innerHTML = `<div class="page-head"><div><h1>Verification history</h1><p>${q.scope === 'all' ? 'Decisions by every senior.' : 'Every decision you’ve made.'}</p></div><div class="seg"><a class="btn sm ${q.scope === 'all' ? 'ghost' : 'on ghost'}" href="#/senior/history?${qs({ action: q.action })}">Mine</a><a class="btn sm ghost ${q.scope === 'all' ? 'on' : ''}" href="#/senior/history?${qs({ action: q.action, scope: 'all' })}">All seniors</a></div></div>
    <nav class="tabs">${t('', 'All')}${t('verified', 'Verified')}${t('changes_requested', 'Changes requested')}${t('rejected', 'Rejected')}${q.scope === 'all' ? '' : t('resubmitted', 'Resubmissions')}</nav>
    ${r.data.length ? `<div class="panel flush"><div class="list">${r.data.map((h) => { const [label, col] = ACTION_TEXT[h.action] || [h.action, 'var(--ink-3)']; return `<div class="list-row"><div><h4>${h.resource.deleted ? `${esc(h.resource.title)} <span class="muted small">(deleted)</span>` : `<a href="#/senior/review/${h.resource.id}">${esc(h.resource.title)}</a>`}</h4><div class="meta-row"><b style="color:${col}">${label}</b>${q.scope === 'all' && h.actor ? `<span>by ${esc(h.actor.name)}</span>` : ''}<span>${fmtDate(h.createdAt)}</span><span>version ${h.revision}</span></div>${h.comment && h.action !== 'resubmitted' ? `<p class="hand" style="margin:6px 0 0;font-size:1rem">${esc(h.comment)}</p>` : ''}</div>${h.resource.verificationStatus ? vPill({ status: h.resource.verificationStatus, isVerified: h.resource.verificationStatus === 'verified' }) : ''}</div>`; }).join('')}</div></div>${pager(r.pagination)}` : empty('No decisions yet', 'Verified, rejected and returned notes will be recorded here.', '<a class="btn seal" href="#/senior/queue">Open the queue</a>')}`;
};

/* ───────────────────────── router ───────────────────────── */
function needLogin() {
  store.set('ss_return', location.hash);
  toast('Log in to continue', 'info');
  location.hash = '#/login';
}
const ROUTES = [
  [/^$/, () => (isSenior() ? pages.senior() : st.user ? pages.dashboard() : pages.home())],
  [/^home$/, pages.home],
  [/^login$/, pages.login],
  [/^register$/, pages.register],
  [/^senior\/login$/, pages.seniorLogin],
  [/^senior$/, pages.senior],
  [/^senior\/queue$/, pages.seniorQueue],
  [/^senior\/review\/([a-f\d]{24})$/, pages.seniorReview],
  [/^senior\/history$/, pages.seniorHistory],
  [/^dashboard$/, pages.dashboard],
  [/^search$/, pages.search],
  [/^library$/, pages.library],
  [/^browse$/, pages.subjects],
  [/^subjects$/, pages.subjects],
  [/^subject\/([a-f\d]{24})$/, pages.subject],
  [/^(?:note|resource)\/([a-f\d]{24})$/, pages.note],
  [/^upload$/, pages.upload],
  [/^edit\/([a-f\d]{24})$/, pages.edit],
  [/^profile$/, pages.profile],
  [/^saved$/, pages.saved],
  [/^settings$/, pages.settings],
  [/^user\/([a-f\d]{24})$/, pages.user],
  [/^notifications$/, pages.notifications],
  [/^coverage$/, pages.coverage],
  [/^admin$/, pages.admin],
];
async function route() {
  st.blobs.forEach((u) => URL.revokeObjectURL(u));
  st.blobs = [];
  if (up.preview && !location.hash.startsWith('#/upload')) { URL.revokeObjectURL(up.preview); up.preview = null; }
  $$('.pop').forEach((p) => (p.hidden = true));
  const path = location.hash.replace(/^#\/?/, '').split('?')[0].replace(/\/$/, '');
  const hit = ROUTES.find(([re]) => re.test(path));
  window.scrollTo(0, 0);
  try {
    if (!hit) { shell().innerHTML = empty('Page not found', 'That link doesn’t lead anywhere. It may have been moved or deleted.', '<a class="btn" href="#/">Go home</a>'); return; }
    const m = path.match(hit[0]);
    await hit[1](m[1]);
  } catch (e) {
    const v = $('#view') || shell();
    v.innerHTML = empty(e.status === 404 ? 'Not found' : e.status === 403 ? 'You don’t have access to this' : 'Something went wrong', esc(e.message), `<div class="row" style="justify-content:center"><button class="btn ghost" data-act="retry">Try again</button><a class="btn" href="#/">Go home</a></div>`);
  }
  const v = $('#view');
  if (v) v.focus({ preventScroll: true });
  const t = $('h1');
  document.title = t ? `${t.textContent.trim()} | StudySphere` : 'StudySphere';
}
const setQ = (patch) => {
  const q = { ...hashQ(), ...patch };
  if (!('page' in patch)) delete q.page;
  location.hash = `${location.hash.split('?')[0] || '#/search'}?${qs(q)}`;
};

/* ───────────────────────── actions (click) ───────────────────────── */
function togglePop(btn) {
  const p = btn.parentElement.querySelector('.pop');
  const open = p.hidden;
  $$('.pop').forEach((x) => (x.hidden = true));
  p.hidden = !open;
  btn.setAttribute('aria-expanded', String(open));
  return open ? p : null;
}
const act = {
  retry: () => route(),
  theme: toggleTheme,
  logout: () => logout(false),
  'open-nav': () => $('.shell').classList.add('nav-open'),
  'close-nav': () => $('.shell').classList.remove('nav-open'),
  'mobile-search': () => { const s = $('.top .search'); s.classList.toggle('show'); if (s.classList.contains('show')) s.querySelector('input').focus(); },
  'user-menu': (t) => togglePop(t),
  more: (t) => togglePop(t),
  async bell(t) {
    const p = togglePop(t);
    if (!p) return;
    p.innerHTML = '<div class="sk line" style="margin:12px"></div><div class="sk line" style="margin:12px"></div>';
    const r = await api('/notifications?limit=8');
    st.unread = r.unread;
    p.innerHTML = `<div class="pop-head"><span>Notifications</span>${r.unread ? '<button class="btn quiet sm" data-act="notif-all">Mark all read</button>' : ''}</div>${r.data.length ? r.data.map((n) => notifRow(n, true)).join('') : '<p class="small muted" style="padding:6px 10px">Nothing yet. You’ll hear here when a senior reviews your notes.</p>'}<div class="pop-sep"></div><a class="pop-item" href="#/notifications">See all notifications</a>`;
  },
  async 'open-notif'(t) { api(`/notifications/${t.dataset.id}/read`, { method: 'PATCH', body: { read: true } }).then(refreshUnread).catch(() => {}); },
  async 'notif-read'(t) { await api(`/notifications/${t.dataset.id}/read`, { method: 'PATCH', body: { read: true } }); route(); },
  async 'notif-del'(t) { await api(`/notifications/${t.dataset.id}`, { method: 'DELETE' }); toast('Notification removed'); route(); },
  async 'notif-all'() { await api('/notifications/read-all', { method: 'PATCH' }); st.unread = 0; toast('All notifications marked as read'); if (location.hash.startsWith('#/notifications')) route(); else shell(); },
  pw(t) { const i = t.parentElement.querySelector('input'); const show = i.type === 'password'; i.type = show ? 'text' : 'password'; t.innerHTML = I(show ? 'eyeoff' : 'eye', 's'); t.setAttribute('aria-label', show ? 'Hide password' : 'Show password'); },
  'clear-search'(t) { const f = t.closest('.search'); const i = f.querySelector('input'); i.value = ''; t.hidden = true; i.focus(); showRecent(i); },
  'clear-recent'(t, e) { e.preventDefault(); store.del('ss_recent'); serverRecent = []; if (st.user && !isSenior()) api('/search/recent', { method: 'DELETE' }).catch(() => {}); t.closest('.sug').hidden = true; },
  page: (t) => setQ({ page: t.dataset.p }),
  filter: (t) => setQ({ [t.dataset.k]: t.dataset.v }),
  'clear-filters': () => { const q = hashQ(); location.hash = `${location.hash.split('?')[0]}?${qs({ q: q.q, sort: q.sort })}`; },
  'toggle-filters'(t) { const f = $('#filters'); f.classList.toggle('open'); t.setAttribute('aria-expanded', String(f.classList.contains('open'))); },
  async bm(t) {
    if (!st.user) return needLogin();
    const r = await api('/bookmarks/' + t.dataset.id, { method: 'POST' });
    const on = r.data.bookmarked;
    t.classList.toggle('on', on);
    t.setAttribute('aria-pressed', String(on));
    if (t.dataset.long) t.innerHTML = `${I('bookmark')}${on ? 'Saved' : 'Save'}`;
    else t.setAttribute('aria-label', on ? 'Remove from saved' : 'Save note');
    toast(r.message);
  },
  async dl(t) {
    busy(t, true, 'Preparing…');
    try {
      const b = await fileBlob(`/api/resources/${t.dataset.id}/download`);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(b);
      a.download = `${(t.dataset.name || 'notes').replace(/[\\/:*?"<>|]+/g, ' ').trim()}.${t.dataset.ext || 'pdf'}`;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      toast('Download started');
    } catch (e) { toast(e.message, 'err'); }
    busy(t, false);
  },
  async 'copy-link'() {
    try { await navigator.clipboard.writeText(location.href); toast('Link copied'); } catch { toast('Copy the link from the address bar', 'info'); }
  },
  rate(t) { const w = t.parentElement; w.dataset.rating = t.dataset.v; [...w.children].forEach((b, i) => { b.classList.toggle('on', i < +t.dataset.v); b.setAttribute('aria-checked', String(i + 1 === +t.dataset.v)); }); },
  async helpful(t) { if (!st.user) return needLogin(); await api(`/reviews/${t.dataset.id}/helpful`, { method: 'POST' }); route(); },
  async delrev(t) { if (await confirmBox('Delete your review?', 'Your rating and comment will be removed.', 'Delete review')) { await api('/reviews/' + t.dataset.id, { method: 'DELETE' }); toast('Review deleted'); route(); } },
  async del(t) {
    if (!(await confirmBox('Delete this note?', 'The file, its reviews and saves are removed for everyone. This can’t be undone.', 'Delete note'))) return;
    await api('/resources/' + t.dataset.id, { method: 'DELETE' });
    toast('Note deleted');
    location.hash = '#/profile';
  },
  async report(t) {
    if (!st.user) return needLogin();
    const r = await modal({
      title: 'Report a problem', submit: 'Send report', submitClass: 'danger',
      body: `<div class="field"><label for="rr">What’s wrong?</label><select id="rr" name="reason">${opts(Object.entries(REASONS), 'wrong_content')}</select></div><div class="field"><label for="rd">Details <span class="opt">(optional)</span></label><textarea id="rd" name="details" rows="3" maxlength="1000" placeholder="Which page, what’s wrong…"></textarea></div>`,
      onSubmit: (f) => api('/reports', { method: 'POST', body: { resourceId: t.dataset.id, reason: f.elements.reason.value, details: f.elements.details.value } }),
    });
    if (r) toast(r.message);
  },
  async rep(t) { const r = await api('/admin/reports/' + t.dataset.id, { method: 'PATCH', body: { action: t.dataset.a } }); toast(r.message); route(); },
  async setst(t) { const r = await api(`/admin/resources/${t.dataset.id}/status`, { method: 'PATCH', body: { status: t.dataset.s } }); toast(r.message); route(); },
  async purge(t) { if (await confirmBox('Delete permanently?', 'The note and its file are erased. This can’t be undone.', 'Delete permanently')) { const r = await api('/admin/resources/' + t.dataset.id, { method: 'DELETE' }); toast(r.message); route(); } },
  async 'senior-active'(t) { const on = t.dataset.v === 'true'; if (!on && !(await confirmBox('Deactivate this senior?', 'They’ll be signed out and can’t review notes until reactivated. Their past verifications stay.', 'Deactivate'))) return; const r = await api('/admin/seniors/' + t.dataset.id, { method: 'PATCH', body: { isActive: on } }); toast(r.message); route(); },
  async 'senior-reset'(t) {
    const r = await modal({ title: `Reset password for ${esc(t.dataset.name)}`, body: `${pwField('password', 'New password', 'new-password', 'They’ll be signed out everywhere. Share the new password privately.')}`, submit: 'Reset password', onSubmit: (f) => api(`/admin/seniors/${t.dataset.id}/reset-password`, { method: 'POST', body: { password: f.elements.password.value } }) });
    if (r) toast(r.message);
  },
  async 'user-active'(t) { const r = await api('/admin/users/' + t.dataset.id, { method: 'PATCH', body: { isActive: t.dataset.v === 'true' } }); toast(r.message); route(); },
  decide: (t) => decide(t.dataset.d, t.dataset.id),
  newsub(t, e) { e.preventDefault(); $('#newsub').hidden = false; $('#f-newname').focus(); },
  async mksub(t) {
    const f = $('#upf').elements;
    const units = f.newUnits.value.split('\n').map((x) => x.trim()).filter(Boolean);
    if (!f.university.value.trim() || !f.course.value.trim()) return toast('Fill in the university and course first', 'err');
    if (f.newName.value.trim().length < 2) return toast('Enter the subject name', 'err');
    busy(t, true);
    try {
      const body = { university: f.university.value.trim(), course: f.course.value.trim(), semester: +f.semester.value, name: f.newName.value.trim(), units };
      if (f.newCode.value.trim()) body.code = f.newCode.value.trim();
      const r = await api('/subjects', { method: 'POST', body });
      toast(r.message);
      $('#newsub').hidden = true;
      await $('#upf')._loadSubjects(r.data.subject.id);
    } catch (e) { toast(e.message, 'err'); }
    busy(t, false);
  },
  'remove-file'() { up.file = null; if (up.preview) URL.revokeObjectURL(up.preview); up.preview = null; renderFileArea(); refreshChecklist(); },
  'edit-remove-file'() { up.file = null; $('#file-area').innerHTML = dropZone(); wireDrop('drop', (file) => { const res = checkLocalFile(file); if (!res.ok) return toast(res.error, 'err'); up.file = file; toast(`${file.name} will replace the current file when you save`, 'info'); }); },
  'cancel-upload'() { if (up.abort) up.abort(); },
  'tag-del'(t) { up.tags = up.tags.filter((x) => x !== t.dataset.t); t.closest('.tag-input').outerHTML = tagInput(up.tags); refreshChecklist(); },
};
document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-act]');
  if (!e.target.closest('.pop-wrap') && !e.target.closest('.search')) $$('.pop').forEach((p) => (p.hidden = true));
  if (!t || t.tagName === 'SELECT' || (t.tagName === 'INPUT' && t.type !== 'button')) return;
  const fn = act[t.dataset.act];
  if (fn) Promise.resolve(fn(t, e)).catch((x) => toast(x.message, 'err'));
});

/* ───────────────────────── forms ───────────────────────── */
const afterLogin = (fallback) => { const back = store.get('ss_return'); store.del('ss_return'); location.hash = back && !/login|register/.test(back) ? back : fallback; };
const forms = {
  search(f) {
    const q = f.elements.q.value.trim();
    f.querySelector('.sug').hidden = true;
    const s = $('.top .search');
    if (s) s.classList.remove('show');
    if (!q) return;
    rememberLocal(q);
    const keep = location.hash.startsWith('#/search') || location.hash.startsWith('#/library') ? hashQ() : {};
    location.hash = '#/search?' + qs({ ...keep, q, page: '' });
  },
  browse(f) { location.hash = '#/subjects?' + qs(Object.fromEntries(new FormData(f))); },
  'queue-filter'(f) { location.hash = '#/senior/queue?' + qs({ status: hashQ().status, ...Object.fromEntries(new FormData(f)) }); },
  'admin-user-search'(f) { location.hash = '#/admin?' + qs({ tab: 'users', q: f.elements.q.value.trim() }); },
  login: (f) => withForm(f, async () => {
    const body = Object.fromEntries(new FormData(f));
    try {
      const r = await api('/auth/login', { method: 'POST', body });
      setAuth(r.data);
      toast(`Welcome back, ${first(r.data.user.name)}`);
      startPolling();
      afterLogin('#/dashboard');
    } catch (e) {
      if (e.data && e.data.errorCode === 'USE_SENIOR_LOGIN') { toast('That’s a Senior Verifier account. Sign in through the senior portal.', 'info'); location.hash = '#/senior/login?' + qs({ email: body.email }); return; }
      throw e;
    }
  }),
  'senior-login': (f) => withForm(f, async () => {
    const r = await api('/auth/senior/login', { method: 'POST', body: Object.fromEntries(new FormData(f)) });
    setAuth(r.data);
    toast(`Signed in. Welcome, ${first(r.data.user.name)}`);
    location.hash = '#/senior';
  }),
  register: (f) => withForm(f, async () => {
    const b = Object.fromEntries(new FormData(f));
    Object.keys(b).forEach((k) => b[k] === '' && delete b[k]);
    if (b.semester) b.semester = +b.semester;
    const r = await api('/auth/register', { method: 'POST', body: b });
    setAuth(r.data);
    toast('Account created. Welcome to StudySphere!');
    startPolling();
    afterLogin('#/dashboard');
  }),
  profile: (f) => withForm(f, async () => {
    const b = Object.fromEntries(new FormData(f));
    Object.keys(b).forEach((k) => b[k] === '' && delete b[k]);
    if (b.semester) b.semester = +b.semester;
    const r = await api('/auth/me', { method: 'PUT', body: b });
    st.user = r.data.user;
    shell();
    toast('Profile saved');
  }),
  password: (f) => withForm(f, async () => {
    const r = await api('/auth/me/password', { method: 'PUT', body: Object.fromEntries(new FormData(f)) });
    st.token = r.data.token;
    store.set('ss_token', r.data.token);
    f.reset();
    toast('Password changed');
  }),
  'senior-create': (f) => withForm(f, async () => {
    const b = Object.fromEntries(new FormData(f));
    Object.keys(b).forEach((k) => b[k] === '' && delete b[k]);
    const r = await api('/admin/seniors', { method: 'POST', body: b });
    toast(r.message);
    route();
  }),
  unit: (f) => withForm(f, async () => { const r = await api(`/subjects/${f.dataset.id}/units`, { method: 'POST', body: { name: f.elements.name.value } }); toast(r.message); route(); }),
  review: (f) => withForm(f, async () => {
    const rating = +f.querySelector('.starin').dataset.rating;
    if (!rating) throw new Error('Choose a star rating first');
    const r = await api('/reviews/resource/' + f.dataset.id, { method: 'POST', body: { rating, comment: f.elements.comment.value } });
    toast(r.message);
    route();
  }),
  upload: (f) => submitUpload(f),
  edit: (f) => submitEdit(f),
};
document.addEventListener('submit', (e) => {
  const f = e.target.closest('[data-form]');
  if (!f) return;
  e.preventDefault();
  const fn = forms[f.dataset.form];
  if (fn) Promise.resolve(fn(f, e)).catch((x) => toast(x.message, 'err'));
});

/* ───────────────────────── inputs ───────────────────────── */
document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.dataset.act === 'filter-sel') setQ({ [t.dataset.k]: t.value });
  else if (t.dataset.act === 'filter-check') setQ({ [t.dataset.k]: t.checked ? 'true' : '' });
  else if (t.dataset.act === 'covsub') location.hash = '#/coverage?subjectId=' + t.value;
  else if (t.dataset.act === 'user-role') api('/admin/users/' + t.dataset.id, { method: 'PATCH', body: { role: t.value } }).then((r) => toast(r.message)).catch((x) => { toast(x.message, 'err'); route(); });
  const f = t.closest('#upf');
  if (f && ['university', 'course', 'semester'].includes(t.name)) f._loadSubjects().catch(() => {});
  if (f && (t.name === 'subjectId' || t.name === 'category')) f._loadUnits().catch(() => {});
  if (t.closest('#upf, #editf')) refreshChecklist();
});
document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.name === 'q' && t.closest('.search')) {
    t.closest('.search').querySelector('.search-clear').hidden = !t.value;
    suggest(t);
  }
  const counter = t.form && t.name && t.form.querySelector(`.counter[data-for="${t.name}"]`);
  if (counter) counter.textContent = `${t.value.length} / ${t.maxLength}`;
  if (t.closest('#upf, #editf') && t.id !== 'f-tags') refreshChecklist();
  const field = t.closest('.field.bad');
  if (field) { field.classList.remove('bad'); $$('.err.srv', field).forEach((x) => x.remove()); }
});
document.addEventListener('focusin', (e) => {
  const t = e.target;
  if (t.name === 'q' && t.closest('.search') && !t.value.trim()) showRecent(t);
});
document.addEventListener('keydown', (e) => {
  const t = e.target;
  // Tag chips: Enter or comma adds, Backspace on empty removes the last one.
  if (t.id === 'f-tags') {
    if ((e.key === 'Enter' || e.key === ',') && t.value.trim()) {
      e.preventDefault();
      const v = t.value.trim().toLowerCase().replace(/,/g, '').slice(0, 30);
      if (v && !up.tags.includes(v) && up.tags.length < 10) up.tags.push(v);
      t.closest('.tag-input').outerHTML = tagInput(up.tags);
      $('#f-tags').focus();
      refreshChecklist();
    } else if (e.key === 'Enter') e.preventDefault();
    else if (e.key === 'Backspace' && !t.value && up.tags.length) { up.tags.pop(); t.closest('.tag-input').outerHTML = tagInput(up.tags); $('#f-tags').focus(); refreshChecklist(); }
    return;
  }
  // Suggestion list keyboard navigation.
  if (t.name === 'q' && t.closest('.search')) {
    const box = t.closest('.search').querySelector('.sug');
    const items = $$('a.pop-item', box);
    if (e.key === 'Escape') { box.hidden = true; return; }
    if (box.hidden || !items.length || !['ArrowDown', 'ArrowUp'].includes(e.key)) return;
    e.preventDefault();
    const i = items.findIndex((x) => x.classList.contains('active'));
    items.forEach((x) => x.classList.remove('active'));
    const next = items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length];
    next.classList.add('active');
    next.focus();
  } else if (e.key === 'Escape') {
    $$('.pop').forEach((p) => (p.hidden = true));
    const s = $('.shell.nav-open');
    if (s) s.classList.remove('nav-open');
  } else if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)) {
    const i = $('.top .search input, .search input');
    if (i) { e.preventDefault(); i.focus(); }
  }
});

/* ───────────────────────── start ───────────────────────── */
function startPolling() {
  clearInterval(st.pollTimer);
  if (!st.user || isSenior()) return;
  refreshUnread();
  st.pollTimer = setInterval(refreshUnread, 60000);
}
window.addEventListener('hashchange', route);
(async () => {
  if (st.token) {
    try { st.user = (await api('/auth/me')).data.user; }
    catch { st.token = null; store.del('ss_token'); }
  }
  startPolling();
  route();
})();
})();
