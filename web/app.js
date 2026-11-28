const logList = document.getElementById("log-list");
const details = document.getElementById("details");
const refreshButton = document.getElementById("refresh");
const autoRefresh = document.getElementById("auto-refresh");
const liveIndicator = document.getElementById("live-indicator");
const themeToggle = document.getElementById("theme-toggle");
const statsEl = document.getElementById("stats");
const searchInput = document.getElementById("search");
const methodFilter = document.getElementById("method-filter");
const statusFilter = document.getElementById("status-filter");
const startTimeInput = document.getElementById("start-time");
const endTimeInput = document.getElementById("end-time");
const clearFiltersButton = document.getElementById("clear-filters");
const toast = document.getElementById("toast");

let logs = [];
let selectedId = null;
let refreshTimer = null;
let lastLogsJson = "";
let lastDetailsJson = "";
const seenIds = new Set();
let firstRender = true;
// Per-section UI state that survives re-renders: active tab and pretty-print toggle.
const sectionState = {
  request: { tab: "body", pretty: false },
  response: { tab: "body", pretty: false },
};

const icons = {
  target: `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/></svg>`,
  clock: `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>`,
  timer: `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 2h4M12 14l3-3"/><circle cx="12" cy="14" r="8"/></svg>`,
  user: `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>`,
  up: `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17 17 7M8 7h9v9"/></svg>`,
  down: `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 7 7 17M16 17H7V8"/></svg>`,
  alert: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16h.01"/></svg>`,
  copy: `<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>`,
  inbox: `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 13h5l2 3h4l2-3h5"/><path d="M5 5h14l2 8v6H3v-6z"/></svg>`,
  search: `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>`,
};

/* ---------- Helpers ---------- */

const escapeHtml = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const isJson = (str) => {
  if (!str) return false;
  try {
    const obj = JSON.parse(str);
    return !!obj && typeof obj === "object";
  } catch (e) {
    return false;
  }
};

const methodClass = (method) => {
  const m = String(method || "").toLowerCase();
  return ["get", "post", "put", "patch", "delete"].includes(m) ? `method-badge--${m}` : "";
};

const statusClass = (status) => {
  if (!status) return "status-pill--pending";
  if (status >= 500) return "status-pill--5xx";
  if (status >= 400) return "status-pill--4xx";
  if (status >= 300) return "status-pill--3xx";
  if (status >= 200) return "status-pill--2xx";
  return "";
};

const methodBadge = (method) =>
  `<span class="method-badge ${methodClass(method)}">${escapeHtml(method)}</span>`;

const statusPill = (status, extra = "", error = "") =>
  !status && error
    ? `<span class="status-pill status-pill--5xx ${extra}">Error</span>`
    : `<span class="status-pill ${statusClass(status)} ${extra}">${status || "Pending"}</span>`;

const formatDuration = (ms) => {
  if (ms == null) return "–";
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(ms < 10000 ? 2 : 1)} s`;
};

const formatBytes = (n) => {
  if (!n || n < 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let i = 0;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i++;
  }
  return `${i === 0 ? n : n.toFixed(1)} ${units[i]}`;
};

const formatTime = (iso) =>
  new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });

const hostOf = (target) => {
  if (!target) return "";
  try {
    return new URL(target).host;
  } catch (e) {
    return target;
  }
};

let toastTimer = null;
const showToast = (message) => {
  toast.textContent = message;
  toast.classList.add("is-visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("is-visible"), 1600);
};

const copyText = async (text) => {
  try {
    await navigator.clipboard.writeText(text);
    showToast("Copied to clipboard");
  } catch (e) {
    showToast("Copy failed");
  }
};

/* ---------- Data ---------- */

const fetchLogs = async () => {
  try {
    const response = await fetch("/api/logs");
    if (!response.ok) {
      logList.innerHTML = `<div class="empty-state"><div class="empty-state__icon">${icons.alert}</div><h2>Couldn't load traffic</h2><p>The server returned ${response.status}.</p></div>`;
      return;
    }
    const data = await response.json();
    const dataJson = JSON.stringify(data);
    if (dataJson === lastLogsJson) return;

    lastLogsJson = dataJson;
    logs = Array.isArray(data) ? data : [];

    updateFilters(logs);
    renderStats();
    renderList();

    if (selectedId != null) {
      const match = logs.find((entry) => entry.id === selectedId);
      if (match) renderDetails(match);
    }
  } catch (err) {
    console.error("Fetch error:", err);
  }
};

/* ---------- Rendering ---------- */

const renderStats = () => {
  const total = logs.length;
  const errors = logs.filter((e) => e.error || e.status >= 400).length;
  const completed = logs.filter((e) => e.status);
  const avg = completed.length
    ? Math.round(completed.reduce((sum, e) => sum + (e.durationMillis || 0), 0) / completed.length)
    : 0;
  statsEl.innerHTML = `
    <div class="stat"><span class="stat__value">${total}</span><span class="stat__label">requests</span></div>
    <div class="stat ${errors ? "stat--error" : ""}"><span class="stat__value">${errors}</span><span class="stat__label">errors</span></div>
    <div class="stat"><span class="stat__value">${formatDuration(avg)}</span><span class="stat__label">avg</span></div>
  `;
};

const hasActiveFilters = () =>
  !!(searchInput.value.trim() || methodFilter.value || statusFilter.value || startTimeInput.value || endTimeInput.value);

const renderList = () => {
  const filtered = applyFilters(logs);
  clearFiltersButton.hidden = !hasActiveFilters();

  const currentListState = JSON.stringify(
    filtered.map((e) => [e.id, e.status, e.method, e.url, e.durationMillis, e.error])
  );
  if (logList.dataset.state === currentListState && logList.dataset.selected === String(selectedId)) {
    return;
  }
  logList.dataset.state = currentListState;
  logList.dataset.selected = String(selectedId);

  if (!filtered.length) {
    logList.innerHTML = logs.length
      ? `<div class="empty-state"><div class="empty-state__icon">${icons.search}</div><h2>No matches</h2><p>No requests match the current filters.</p></div>`
      : `<div class="empty-state"><div class="empty-state__icon">${icons.inbox}</div><h2>No traffic yet</h2><p>Send a request through the proxy and it will show up here.</p><code>curl -H "X-Proxy-Target: https://httpbin.org" ${escapeHtml(location.origin)}/anything</code></div>`;
    return;
  }

  const fragment = document.createDocumentFragment();
  const header = document.createElement("div");
  header.className = "list-header";
  header.innerHTML = `<span>Requests</span><span>${filtered.length}${filtered.length !== logs.length ? ` of ${logs.length}` : ""}</span>`;
  fragment.appendChild(header);

  filtered.forEach((entry) => {
    const item = document.createElement("button");
    item.type = "button";
    item.className = "log-entry";
    item.dataset.id = entry.id;
    if (entry.id === selectedId) item.classList.add("log-entry--active");
    if (!seenIds.has(entry.id)) {
      seenIds.add(entry.id);
      if (!firstRender) item.classList.add("log-entry--new");
    }
    const host = hostOf(entry.target);
    item.innerHTML = `
      ${methodBadge(entry.method)}
      <div class="log-entry__path" title="${escapeHtml(entry.url)}">${escapeHtml(entry.url)}</div>
      <div class="log-entry__right">${statusPill(entry.status, "", entry.error)}</div>
      <div class="log-entry__host">${escapeHtml(host || "no target")}</div>
      <div class="log-entry__time">${formatTime(entry.startedAt)} · ${formatDuration(entry.durationMillis)}</div>
    `;
    item.addEventListener("click", () => selectEntry(entry.id));
    fragment.appendChild(item);
  });

  firstRender = false;
  const scrollTop = logList.scrollTop;
  logList.replaceChildren(fragment);
  logList.scrollTop = scrollTop;
};

const selectEntry = (id, { scroll = false } = {}) => {
  if (selectedId === id) return;
  selectedId = id;
  const entry = logs.find((e) => e.id === id);
  if (entry) renderDetails(entry);
  renderList();
  if (scroll) {
    logList.querySelector(`.log-entry[data-id="${id}"]`)?.scrollIntoView({ block: "nearest" });
  }
};

const renderDetails = (entry) => {
  const entryJson = JSON.stringify(entry);
  if (entryJson === lastDetailsJson) return;
  const sameEntry = details.dataset.selected === String(entry.id);
  if (!sameEntry) {
    sectionState.request.pretty = false;
    sectionState.response.pretty = false;
  }
  lastDetailsJson = entryJson;
  details.dataset.selected = String(entry.id);

  const target = entry.target || "Not resolved";
  details.innerHTML = `
    <div class="card detail-header">
      <div class="detail-header__title">
        ${methodBadge(entry.method)}
        <h2 class="detail-header__url">${escapeHtml(entry.url)}</h2>
        ${statusPill(entry.status, "status-pill--lg", entry.error)}
      </div>
      <div class="chips">
        <span class="chip" title="${escapeHtml(target)}">${icons.target}<span>${escapeHtml(target)}</span></span>
        <span class="chip">${icons.timer}<span><strong>${formatDuration(entry.durationMillis)}</strong></span></span>
        <span class="chip">${icons.clock}<span>${escapeHtml(new Date(entry.startedAt).toLocaleString())}</span></span>
        ${entry.clientIp ? `<span class="chip">${icons.user}<span>${escapeHtml(entry.clientIp)}</span></span>` : ""}
      </div>
    </div>
    ${entry.error ? `<div class="error-box">${icons.alert}<div><strong>Proxy error</strong><br /><code>${escapeHtml(entry.error)}</code></div></div>` : ""}
    <div class="detail-grid">
      ${renderSection("request", entry)}
      ${renderSection("response", entry)}
    </div>
  `;

  details.querySelectorAll("[data-tab]").forEach((button) => {
    button.addEventListener("click", () => {
      sectionState[button.dataset.section].tab = button.dataset.tab;
      lastDetailsJson = "";
      renderDetails(entry);
    });
  });

  details.querySelectorAll("[data-pretty]").forEach((button) => {
    button.addEventListener("click", () => {
      const kind = button.dataset.pretty;
      sectionState[kind].pretty = !sectionState[kind].pretty;
      lastDetailsJson = "";
      renderDetails(entry);
    });
  });

  details.querySelectorAll("[data-copy]").forEach((button) => {
    button.addEventListener("click", () => {
      const textarea = document.getElementById(button.dataset.copy);
      if (textarea) copyText(textarea.value);
    });
  });
};

const renderSection = (kind, entry) => {
  const isRequest = kind === "request";
  const state = sectionState[kind];
  const headers = (isRequest ? entry.requestHeaders : entry.responseHeaders) || {};
  const headerCount = Object.keys(headers).length;
  const body = isRequest ? entry.requestBody : entry.responseBody;
  const encoding = isRequest ? entry.requestBodyEncoding : entry.responseBodyEncoding;
  const truncated = isRequest ? entry.requestBodyTruncated : entry.responseBodyTruncated;
  // Prefer the declared header; the server's requestContentType is sniffed from the body.
  const headerType = Object.entries(headers).find(([k]) => k.toLowerCase() === "content-type")?.[1];
  const contentType = headerType || (isRequest ? entry.requestContentType : entry.responseContentType);
  const contentLength = isRequest ? entry.requestContentLength : entry.responseContentLength;

  const meta = [
    ["Content-Type", contentType || "—"],
    ["Size", formatBytes(contentLength)],
  ];
  if (!isRequest) meta.unshift(["Status", entry.status || (entry.error ? "Failed" : "Pending")]);

  const content =
    state.tab === "headers"
      ? renderHeaderTable(headers)
      : renderBody(kind, body, encoding, truncated, state.pretty);

  return `
    <div class="card detail-section">
      <div class="detail-section__head">
        <span class="dir">${isRequest ? icons.up : icons.down}</span>
        <h3>${isRequest ? "Request" : "Response"}</h3>
        <div class="tabs" role="tablist">
          <button type="button" class="tab ${state.tab === "body" ? "is-active" : ""}" data-section="${kind}" data-tab="body">Body</button>
          <button type="button" class="tab ${state.tab === "headers" ? "is-active" : ""}" data-section="${kind}" data-tab="headers">Headers<span class="count">${headerCount}</span></button>
        </div>
      </div>
      <div class="detail-section__body">
        <div class="kv">
          ${meta
            .map(
              ([label, value]) =>
                `<div class="kv__item"><div class="kv__label">${label}</div><div class="kv__value" title="${escapeHtml(value)}">${escapeHtml(value)}</div></div>`
            )
            .join("")}
        </div>
        ${content}
      </div>
    </div>
  `;
};

const renderHeaderTable = (headers) => {
  const entries = Object.entries(headers || {}).sort(([a], [b]) => a.localeCompare(b));
  if (!entries.length) return `<p class="muted">No headers captured.</p>`;
  const rows = entries
    .map(([key, value]) => `<tr><th>${escapeHtml(key)}</th><td>${escapeHtml(value)}</td></tr>`)
    .join("");
  return `<table class="headers">${rows}</table>`;
};

const renderBody = (kind, body, encoding, truncated, pretty) => {
  if (!body) return `<p class="muted">No body captured.</p>`;
  const json = isJson(body);
  let shown = body;
  if (json && pretty) {
    try {
      shown = JSON.stringify(JSON.parse(body), null, 2);
    } catch (e) {
      shown = body;
    }
  }
  const id = `${kind}-body`;
  return `
    <div class="body-block">
      <div class="body-toolbar">
        <div class="body-toolbar__meta">
          ${json ? `<span class="tag">JSON</span>` : ""}
          ${encoding === "base64" ? `<span class="tag">base64</span>` : ""}
          ${truncated ? `<span class="tag tag--warn">truncated</span>` : ""}
          <span>${formatBytes(body.length)} captured</span>
        </div>
        ${json ? `<button type="button" class="btn btn--sm ${pretty ? "is-active" : ""}" data-pretty="${kind}">${pretty ? "Raw" : "Pretty print"}</button>` : ""}
        <button type="button" class="btn btn--sm" data-copy="${id}">${icons.copy} Copy</button>
      </div>
      <textarea id="${id}" class="body-text" readonly spellcheck="false">${escapeHtml(shown)}</textarea>
    </div>
  `;
};

/* ---------- Filters ---------- */

const updateFilters = (entries) => {
  const methods = new Set(entries.map((entry) => entry.method));
  const statuses = new Set(entries.map((entry) => entry.status).filter(Boolean));
  setSelectOptions(methodFilter, methods, "All methods");
  setSelectOptions(statusFilter, statuses, "All statuses");
};

const setSelectOptions = (select, values, defaultLabel) => {
  const current = select.value;
  const optionsHtml =
    `<option value="">${defaultLabel}</option>` +
    Array.from(values)
      .sort()
      .map((v) => `<option value="${escapeHtml(v)}" ${String(v) === current ? "selected" : ""}>${escapeHtml(v)}</option>`)
      .join("");
  if (select.dataset.options !== optionsHtml) {
    select.dataset.options = optionsHtml;
    select.innerHTML = optionsHtml;
  }
};

const applyFilters = (entries) => {
  const search = searchInput.value.trim().toLowerCase();
  const method = methodFilter.value;
  const status = statusFilter.value;
  const startTime = startTimeInput.value ? new Date(startTimeInput.value).getTime() : null;
  const endTime = endTimeInput.value ? new Date(endTimeInput.value).getTime() : null;
  return entries.filter((entry) => {
    if (method && entry.method !== method) return false;
    if (status && String(entry.status) !== status) return false;
    if (startTime || endTime) {
      const entryTime = new Date(entry.startedAt).getTime();
      if (startTime && entryTime < startTime) return false;
      if (endTime && entryTime > endTime) return false;
    }
    if (!search) return true;
    const haystack = [entry.url, entry.target, entry.method, entry.status, entry.requestBody, entry.responseBody]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return haystack.includes(search);
  });
};

/* ---------- Controls ---------- */

const scheduleAutoRefresh = () => {
  if (refreshTimer) clearInterval(refreshTimer);
  refreshTimer = null;
  liveIndicator.classList.toggle("is-paused", !autoRefresh.checked);
  liveIndicator.querySelector(".live__label").textContent = autoRefresh.checked ? "Live" : "Paused";
  liveIndicator.title = autoRefresh.checked ? "Auto refresh is on" : "Auto refresh is off";
  if (autoRefresh.checked) refreshTimer = setInterval(fetchLogs, 2000);
};

const currentTheme = () => {
  const explicit = document.documentElement.dataset.theme;
  if (explicit) return explicit;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
};

themeToggle.addEventListener("click", () => {
  const next = currentTheme() === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  try {
    localStorage.setItem("pms-theme", next);
  } catch (e) {}
});

refreshButton.addEventListener("click", () => {
  lastLogsJson = "";
  refreshButton.classList.remove("is-spinning");
  void refreshButton.offsetWidth;
  refreshButton.classList.add("is-spinning");
  fetchLogs();
});

clearFiltersButton.addEventListener("click", () => {
  searchInput.value = "";
  methodFilter.value = "";
  statusFilter.value = "";
  startTimeInput.value = "";
  endTimeInput.value = "";
  renderList();
});

searchInput.addEventListener("input", renderList);
methodFilter.addEventListener("change", renderList);
statusFilter.addEventListener("change", renderList);
startTimeInput.addEventListener("change", renderList);
endTimeInput.addEventListener("change", renderList);
autoRefresh.addEventListener("change", scheduleAutoRefresh);

document.addEventListener("keydown", (event) => {
  const tag = event.target.tagName;
  const typing = tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA";

  if (event.key === "/" && !typing) {
    event.preventDefault();
    searchInput.focus();
    return;
  }
  if (event.key === "Escape" && event.target === searchInput) {
    searchInput.blur();
    return;
  }
  if ((event.key === "ArrowDown" || event.key === "ArrowUp") && !typing) {
    const filtered = applyFilters(logs);
    if (!filtered.length) return;
    event.preventDefault();
    const index = filtered.findIndex((e) => e.id === selectedId);
    const delta = event.key === "ArrowDown" ? 1 : -1;
    const nextIndex = index === -1 ? 0 : Math.min(filtered.length - 1, Math.max(0, index + delta));
    selectEntry(filtered[nextIndex].id, { scroll: true });
  }
});

fetchLogs();
scheduleAutoRefresh();
