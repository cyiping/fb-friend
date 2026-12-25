const INITIAL_LIMIT = 150;
const STEP_LIMIT = 100;
const GENERIC_FRIEND_SNIPPETS = new Set(["朋友", "Friend", "友達", "친구", "Ami", "Amie"]);
const ALLOWED_PROFILE_HOSTS = new Set(["www.facebook.com", "facebook.com", "m.facebook.com", "web.facebook.com"]);

const APP_TOKEN = (() => {
  const meta = document.querySelector('meta[name="app-token"]');
  return meta ? meta.getAttribute("content") || "" : "";
})();

const state = {
  lang: "TW",
  strictOffline: false,
  pastedHtml: "",
  isPreviewTruncated: false,
  analyze: {
    analysisId: null,
    analysis: null,
    filter: "friends",
    sort: "friends_first:desc",
    search: "",
    offset: 0,
    total: 0,
    items: [],
  },
  history: {
    list: [],
    selectedId: null,
    analysis: null,
    filter: "friends",
    sort: "friends_first:desc",
    search: "",
    offset: 0,
    total: 0,
    items: [],
  },
  trends: {
    filter: "friends",
    minAppearances: 1,
    sortBy: "appearances",
    sortDir: "desc",
    search: "",
    offset: 0,
    total: 0,
    totalAnalyses: 0,
    items: [],
  },
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

function t(key, vars = {}) {
  const dict = (window.I18N && window.I18N[state.lang]) || window.I18N.TW;
  let str = dict[key] !== undefined ? dict[key] : (window.I18N.TW[key] || key);
  for (const [k, v] of Object.entries(vars)) {
    str = str.replaceAll(`{${k}}`, String(v));
  }
  return str;
}

function translateApiError(detail, fallbackKey) {
  if (detail && window.I18N && window.I18N.TW[`err_${detail}`]) {
    return t(`err_${detail}`);
  }
  return detail || t(fallbackKey);
}

async function apiFetch(url, options = {}) {
  const headers = new Headers(options.headers || {});
  headers.set("X-App-Token", APP_TOKEN);
  return fetch(url, { ...options, headers });
}

function esc(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeProfileUrl(rawUrl, fbId) {
  const fallback = /^\d+$/.test(String(fbId || ""))
    ? `https://www.facebook.com/${fbId}`
    : "https://www.facebook.com/";
  if (!rawUrl || typeof rawUrl !== "string") return fallback;
  try {
    const normalized = rawUrl.startsWith("//") ? `https:${rawUrl}` : rawUrl;
    const u = new URL(normalized);
    if (u.protocol === "https:" && ALLOWED_PROFILE_HOSTS.has(u.hostname.toLowerCase())) {
      return u.href;
    }
  } catch (_) {}
  return fallback;
}

function safeAvatarUrl(rawUrl) {
  if (state.strictOffline || !rawUrl || typeof rawUrl !== "string") return null;
  try {
    const normalized = rawUrl.startsWith("//") ? `https:${rawUrl}` : rawUrl;
    const u = new URL(normalized);
    const host = u.hostname.toLowerCase();
    if (u.protocol === "https:" && (host === "fbcdn.net" || host.endsWith(".fbcdn.net"))) {
      return u.href;
    }
  } catch (_) {}
  return null;
}

function fmtTs(ts) {
  if (!ts) return "—";
  const d = new Date(ts * 1000);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function fmtScore(score) {
  if (!score) return "0";
  return Number(score).toFixed(6);
}

function renderAvatar(name, url, isActive) {
  const initial = (name || "?").trim().charAt(0).toUpperCase();
  const onlineDot = isActive ? `<span class="online-dot" title="${esc(t("online_tooltip"))}"></span>` : "";
  const validUrl = safeAvatarUrl(url);
  if (validUrl) {
    return `
      <div class="avatar-wrap">
        <img class="avatar-img" src="${esc(validUrl)}" alt="${esc(name)}" referrerpolicy="no-referrer" loading="lazy" />
        <div class="avatar-fallback" style="display:none;">${esc(initial)}</div>
        ${onlineDot}
      </div>
    `;
  }
  return `
    <div class="avatar-wrap">
      <div class="avatar-fallback">${esc(initial)}</div>
      ${onlineDot}
    </div>
  `;
}

function bindAvatarFallbacks(container) {
  container.querySelectorAll("img.avatar-img").forEach((img) => {
    img.addEventListener("error", () => {
      img.style.display = "none";
      if (img.nextElementSibling) img.nextElementSibling.style.display = "flex";
    });
  });
}

function renderStats(containerEl, analysis) {
  containerEl.innerHTML = `
    <div class="stat-card">
      <div class="stat-label">${esc(t("stat_total"))}</div>
      <div class="stat-value">${analysis.total_count}</div>
      <div class="stat-sub">${esc(t("stat_record", { id: analysis.id, time: analysis.created_at }))}</div>
    </div>
    <div class="stat-card">
      <div class="stat-label">${esc(t("stat_friends"))}</div>
      <div class="stat-value stat-friend">${analysis.friend_count}</div>
      <div class="stat-sub">direct_nav_result (FRIEND)</div>
    </div>
    <div class="stat-card">
      <div class="stat-label">${esc(t("stat_nonfriends"))}</div>
      <div class="stat-value stat-nonfriend">${analysis.non_friend_count}</div>
      <div class="stat-sub">high_confidence_result</div>
    </div>
    <div class="stat-card">
      <div class="stat-label">${esc(t("stat_sidebar"))}</div>
      <div class="stat-value stat-sidebar">${analysis.sidebar_count}</div>
      <div class="stat-sub">${esc(t("stat_account", { account: analysis.account_name || analysis.account_id || t("unknown") }))}</div>
    </div>
  `;
}

function renderItemRow(item) {
  const isActive = item.availability_status === "ACTIVE";
  const relationBadge = item.is_friend
    ? `<span class="badge badge-friend">${esc(t("badge_friend"))}</span>`
    : `<span class="badge badge-nonfriend">${esc(t("badge_nonfriend"))}</span>`;

  const signals = [];
  if (item.sidebar_rank) {
    signals.push(`<span class="badge badge-sidebar">${esc(t("badge_sidebar", { n: item.sidebar_rank }))}</span>`);
  }
  if (item.is_recent_search) {
    signals.push(`<span class="badge badge-search">${esc(t("badge_recent_search"))}</span>`);
  }
  if (isActive) {
    signals.push(`<span class="badge badge-active">${esc(t("badge_active"))}</span>`);
  }
  if (item.snippet && !GENERIC_FRIEND_SNIPPETS.has(item.snippet)) {
    signals.push(`<span class="snippet-text">${esc(item.snippet)}</span>`);
  }

  const rankCellHtml = item.friend_rank
    ? `<div class="rank-num">${esc(t("rank_friend", { n: item.friend_rank }))}</div><div class="rank-sub">${esc(t("rank_total", { n: item.rank }))}</div>`
    : `<div class="rank-num">#${item.rank}</div>`;
  const profileUrl = safeProfileUrl(item.profile_url, item.fb_id);

  return `
    <tr>
      <td>${rankCellHtml}</td>
      <td>
        <div class="user-cell">
          ${renderAvatar(item.name, item.avatar_url, isActive)}
          <div>
            <a class="user-name" href="${esc(profileUrl)}" target="_blank" rel="noopener noreferrer">${esc(item.name)}</a>
            <div class="user-id">${esc(item.fb_id)}</div>
          </div>
        </div>
      </td>
      <td>${relationBadge}</td>
      <td class="mono">${fmtScore(item.score_16173)}</td>
      <td><div class="signals-wrap">${signals.join("") || '<span class="muted">—</span>'}</div></td>
      <td class="mono muted">${fmtTs(item.last_active_ts)}</td>
    </tr>
  `;
}

function parseSortSpec(sortValue) {
  const [field, dir] = String(sortValue || "friends_first:desc").split(":");
  return {
    sort_by: field || "friends_first",
    sort_dir: dir === "asc" || dir === "desc" ? dir : "desc",
  };
}

function updateSortIndicators(target) {
  const { sort_by, sort_dir } = parseSortSpec(state[target].sort);
  const selectEl = $(`#${target}-sort`);
  if (selectEl && Array.from(selectEl.options).some((o) => o.value === `${sort_by}:${sort_dir}`)) {
    selectEl.value = `${sort_by}:${sort_dir}`;
  }
  $$(`th.sortable[data-target="${target}"]`).forEach((th) => {
    const col = th.dataset.sort;
    const icon = th.querySelector(".sort-icon");
    if (col === sort_by) {
      th.classList.add("sort-active");
      if (icon) icon.textContent = sort_dir === "desc" ? "↓" : "↑";
    } else {
      th.classList.remove("sort-active");
      if (icon) icon.textContent = "↕";
    }
  });
}

function renderAnalysisTable(target) {
  const s = state[target];
  if (!s.analysis) return;

  const tbody = $(`#${target}-tbody`);
  const countInfo = $(`#${target}-count-info`);
  const loadMoreBtn = $(`#${target}-load-more`);

  if (target === "analyze") {
    $("#analyze-empty").classList.add("hidden");
    $("#analyze-result").classList.remove("hidden");
    renderStats($("#analyze-stats"), s.analysis);
  } else {
    $("#history-detail").classList.remove("hidden");
    $("#history-detail-title").textContent = t("history_detail_title", { id: s.analysis.id, label: s.analysis.label });
    renderStats($("#history-stats"), s.analysis);
  }

  if (s.items.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:28px;" class="muted">${esc(t("no_matching_data"))}</td></tr>`;
  } else {
    tbody.innerHTML = s.items.map(renderItemRow).join("");
    bindAvatarFallbacks(tbody);
  }

  countInfo.textContent = t("showing_count", { shown: s.items.length, total: s.total });
  const remaining = s.total - s.items.length;
  if (remaining > 0) {
    loadMoreBtn.classList.remove("hidden");
    loadMoreBtn.textContent = t("load_more_btn", { step: Math.min(STEP_LIMIT, remaining), rem: remaining });
  } else {
    loadMoreBtn.classList.add("hidden");
  }
}

async function fetchAnalysisPage(target, append = false) {
  const s = state[target];
  const analysisId = target === "analyze" ? s.analysisId : s.selectedId;
  if (!analysisId) return;

  const limit = append ? STEP_LIMIT : INITIAL_LIMIT;
  const offset = append ? s.items.length : 0;
  const { sort_by, sort_dir } = parseSortSpec(s.sort);

  const params = new URLSearchParams({
    friend_filter: s.filter,
    sort_by,
    sort_dir,
    search: s.search,
    offset: String(offset),
    limit: String(limit),
  });

  const res = await apiFetch(`/api/analyses/${analysisId}?${params}`);
  if (!res.ok) return;
  const data = await res.json();

  s.analysis = data.analysis;
  s.total = data.total;
  s.items = append ? s.items.concat(data.items) : data.items;
  renderAnalysisTable(target);
}

// ---------- TAB 1: ANALYZE ----------
function showError(msg) {
  const el = $("#analyze-error");
  if (!msg) {
    el.classList.add("hidden");
    el.textContent = "";
  } else {
    el.classList.remove("hidden");
    el.textContent = msg;
  }
}

function setLoading(on) {
  $("#analyze-loading").classList.toggle("hidden", !on);
  $("#btn-analyze-paste").disabled = on;
  $("#btn-pick-file").disabled = on;
}

function updatePasteStatusText() {
  if (!state.pastedHtml) {
    $("#paste-status").textContent = t("paste_empty");
  } else if (state.pastedHtml.length > 5000) {
    $("#paste-status").textContent = t("paste_loaded_big", {
      chars: state.pastedHtml.length.toLocaleString(),
      mb: (state.pastedHtml.length / 1024 / 1024).toFixed(2),
    });
  } else {
    $("#paste-status").textContent = t("paste_loaded_chars", {
      chars: state.pastedHtml.length.toLocaleString(),
    });
  }
}

const textarea = $("#source-textarea");
textarea.addEventListener("paste", (e) => {
  const text = (e.clipboardData || window.clipboardData).getData("text");
  if (text && text.length > 5000) {
    e.preventDefault();
    state.pastedHtml = text;
    state.isPreviewTruncated = true;
    const mb = (text.length / 1024 / 1024).toFixed(2);
    textarea.value = text.slice(0, 1500) + `\n\n` + t("paste_preview_note", { mb });
    updatePasteStatusText();
  } else {
    state.isPreviewTruncated = false;
    setTimeout(() => {
      state.pastedHtml = textarea.value;
      updatePasteStatusText();
    }, 0);
  }
});

textarea.addEventListener("input", () => {
  if (state.isPreviewTruncated) {
    if (!textarea.value.trim()) {
      state.isPreviewTruncated = false;
      state.pastedHtml = "";
      updatePasteStatusText();
    }
    return;
  }
  state.pastedHtml = textarea.value;
  updatePasteStatusText();
});

$("#btn-clear-paste").addEventListener("click", () => {
  state.pastedHtml = "";
  state.isPreviewTruncated = false;
  textarea.value = "";
  updatePasteStatusText();
  showError("");
});

$("#btn-analyze-paste").addEventListener("click", async () => {
  const html = state.pastedHtml || textarea.value;
  if (!html.trim()) {
    showError(t("err_empty_paste"));
    return;
  }
  showError("");
  setLoading(true);
  try {
    const res = await apiFetch("/api/analyze/paste", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        html,
        label: $("#analysis-label").value.trim() || null,
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(translateApiError(data.detail, "err_parse_failed"));
    state.analyze.analysisId = data.analysis.id;
    await fetchAnalysisPage("analyze", false);
    await loadHistoryList();
  } catch (err) {
    showError(err.message);
  } finally {
    setLoading(false);
  }
});

async function handleFileUpload(file) {
  if (!file) return;
  showError("");
  setLoading(true);
  try {
    const fd = new FormData();
    fd.append("file", file);
    const label = $("#analysis-label").value.trim();
    if (label) fd.append("label", label);

    const res = await apiFetch("/api/analyze/upload", {
      method: "POST",
      body: fd,
    });
    const data = await res.json();
    if (!res.ok) throw new Error(translateApiError(data.detail, "err_upload_failed"));
    state.analyze.analysisId = data.analysis.id;
    await fetchAnalysisPage("analyze", false);
    await loadHistoryList();
  } catch (err) {
    showError(err.message);
  } finally {
    setLoading(false);
    $("#file-input").value = "";
  }
}

const dropZone = $("#drop-zone");
const fileInput = $("#file-input");
$("#btn-pick-file").addEventListener("click", (e) => {
  e.stopPropagation();
  fileInput.click();
});
dropZone.addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", () => handleFileUpload(fileInput.files[0]));
dropZone.addEventListener("dragover", (e) => {
  e.preventDefault();
  dropZone.classList.add("dragover");
});
dropZone.addEventListener("dragleave", () => dropZone.classList.remove("dragover"));
dropZone.addEventListener("drop", (e) => {
  e.preventDefault();
  dropZone.classList.remove("dragover");
  if (e.dataTransfer.files.length) handleFileUpload(e.dataTransfer.files[0]);
});

// ---------- TAB 2: HISTORY ----------
function renderHistoryList() {
  const listEl = $("#history-list");
  $("#history-badge").textContent = String(state.history.list.length);

  if (state.history.list.length === 0) {
    listEl.innerHTML = `<div class="muted" style="padding:16px 0;">${esc(t("history_empty"))}</div>`;
    $("#history-detail").classList.add("hidden");
    return;
  }

  listEl.innerHTML = state.history.list
    .map(
      (a) => `
      <div class="history-item ${state.history.selectedId === a.id ? "selected" : ""}" data-id="${a.id}">
        <div>
          <div class="history-title">#${a.id}・${esc(a.label)}</div>
          <div class="history-meta">
            ${t("history_meta", {
              time: esc(a.created_at),
              total: a.total_count,
              friends: a.friend_count,
              nonfriends: a.non_friend_count,
              sidebar: a.sidebar_count,
              account: esc(a.account_name || a.account_id || t("unknown")),
            })}
          </div>
        </div>
        <div class="history-actions">
          <button class="btn btn-secondary btn-sm btn-view" data-id="${a.id}">${esc(t("btn_view"))}</button>
          <button class="btn btn-ghost btn-sm btn-rename" data-id="${a.id}" data-label="${esc(a.label)}">${esc(t("btn_rename"))}</button>
          <button class="btn btn-danger btn-sm btn-delete" data-id="${a.id}">${esc(t("btn_delete"))}</button>
        </div>
      </div>
    `
    )
    .join("");

  listEl.querySelectorAll(".history-item").forEach((el) => {
    el.addEventListener("click", (e) => {
      if (e.target.closest("button")) return;
      selectHistory(Number(el.dataset.id));
    });
  });

  listEl.querySelectorAll(".btn-view").forEach((btn) => {
    btn.addEventListener("click", () => selectHistory(Number(btn.dataset.id)));
  });

  listEl.querySelectorAll(".btn-rename").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = Number(btn.dataset.id);
      const next = prompt(t("prompt_rename"), btn.dataset.label);
      if (!next || !next.trim()) return;
      const res = await apiFetch(`/api/analyses/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: next.trim() }),
      });
      if (!res.ok) {
        alert(t("err_action_failed"));
        return;
      }
      await loadHistoryList();
      if (state.history.selectedId === id) {
        await fetchAnalysisPage("history", false);
      }
    });
  });

  listEl.querySelectorAll(".btn-delete").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = Number(btn.dataset.id);
      if (!confirm(t("confirm_delete", { id }))) return;
      const res = await apiFetch(`/api/analyses/${id}`, { method: "DELETE" });
      if (!res.ok) {
        alert(t("err_action_failed"));
        return;
      }
      if (state.history.selectedId === id) {
        state.history.selectedId = null;
        state.history.analysis = null;
        $("#history-detail").classList.add("hidden");
      }
      await loadHistoryList();
    });
  });
}

async function loadHistoryList() {
  const res = await apiFetch("/api/analyses");
  if (!res.ok) return;
  const data = await res.json();
  state.history.list = data.analyses || [];
  renderHistoryList();
}

async function selectHistory(id) {
  state.history.selectedId = id;
  $$("#history-list .history-item").forEach((el) => {
    el.classList.toggle("selected", Number(el.dataset.id) === id);
  });
  await fetchAnalysisPage("history", false);
}

$("#btn-refresh-history").addEventListener("click", loadHistoryList);

// ---------- TAB 3: TRENDS ----------
function renderTrendsTable() {
  const s = state.trends;
  $("#trends-summary").textContent = t("trends_summary", { n: s.totalAnalyses });

  const tbody = $("#trends-tbody");
  const countInfo = $("#trends-count-info");
  const loadMoreBtn = $("#trends-load-more");

  if (s.totalAnalyses === 0) {
    tbody.innerHTML = `<tr><td colspan="9" style="text-align:center; padding:28px;" class="muted">${esc(t("trends_no_history"))}</td></tr>`;
    countInfo.textContent = "";
    loadMoreBtn.classList.add("hidden");
    return;
  }

  if (s.items.length === 0) {
    tbody.innerHTML = `<tr><td colspan="9" style="text-align:center; padding:28px;" class="muted">${esc(t("no_matching_data"))}</td></tr>`;
  } else {
    tbody.innerHTML = s.items
      .map((item, idx) => {
        const relationBadge = item.is_friend
          ? `<span class="badge badge-friend">${esc(t("badge_friend"))}</span>`
          : `<span class="badge badge-nonfriend">${esc(t("badge_nonfriend"))}</span>`;

        let deltaHtml = `<span class="delta-flat">—</span>`;
        if (item.rank_delta !== null && item.rank_delta !== undefined) {
          if (item.rank_delta > 0) deltaHtml = `<span class="delta-up">▲ +${item.rank_delta}</span>`;
          else if (item.rank_delta < 0) deltaHtml = `<span class="delta-down">▼ ${item.rank_delta}</span>`;
          else deltaHtml = `<span class="delta-flat">${esc(t("delta_flat"))}</span>`;
        }

        const profileUrl = safeProfileUrl(item.profile_url, item.fb_id);
        const traceChips = item.history
          .map(
            (h) => `
            <div class="trace-chip">
              <b>#${h.analysis_id}</b> ${esc(h.label)} (${esc(h.created_at.slice(5, 16))}):
              ${esc(t("trace_rank"))} <b>#${h.rank}</b>${h.friend_rank ? ` (${esc(t("rank_friend", { n: h.friend_rank }))})` : ""} · ${esc(t("trace_score"))} <span class="mono">${fmtScore(h.score_16173)}</span>
            </div>
          `
          )
          .join("");

        return `
          <tr>
            <td class="mono muted">${idx + 1}</td>
            <td>
              <div class="user-cell">
                ${renderAvatar(item.name, item.avatar_url, false)}
                <div>
                  <a class="user-name" href="${esc(profileUrl)}" target="_blank" rel="noopener noreferrer">${esc(item.name)}</a>
                  <div class="user-id">${esc(item.fb_id)}</div>
                </div>
              </div>
            </td>
            <td>${relationBadge}</td>
            <td>
              <b>${item.appearances} / ${s.totalAnalyses}</b>
              <div class="rank-sub">${item.appearance_rate}%</div>
            </td>
            <td class="mono"><b>#${item.avg_rank}</b>${item.avg_friend_rank ? `<div class="rank-sub">${esc(t("rank_friend", { n: item.avg_friend_rank }))}</div>` : ""}</td>
            <td class="mono">#${item.best_rank} / #${item.worst_rank}</td>
            <td>
              <span class="mono"><b>#${item.latest_rank}</b></span>
              <div>${deltaHtml}</div>
            </td>
            <td class="mono">
              <div>${fmtScore(item.avg_score)}</div>
              <div class="rank-sub">${esc(t("latest_prefix"))} ${fmtScore(item.latest_score)}</div>
            </td>
            <td>
              <button class="btn btn-ghost btn-sm btn-trace" data-fbid="${esc(item.fb_id)}">${esc(t("btn_trace", { n: item.history.length }))}</button>
            </td>
          </tr>
          <tr class="trace-row hidden" id="trace-${esc(item.fb_id)}">
            <td colspan="9">
              <div class="trace-chips">${traceChips}</div>
            </td>
          </tr>
        `;
      })
      .join("");

    bindAvatarFallbacks(tbody);
    tbody.querySelectorAll(".btn-trace").forEach((btn) => {
      btn.addEventListener("click", () => {
        const row = $(`#trace-${CSS.escape(btn.dataset.fbid)}`);
        if (row) row.classList.toggle("hidden");
      });
    });
  }

  countInfo.textContent = t("showing_count", { shown: s.items.length, total: s.total });
  const remaining = s.total - s.items.length;
  if (remaining > 0) {
    loadMoreBtn.classList.remove("hidden");
    loadMoreBtn.textContent = t("load_more_btn", { step: Math.min(STEP_LIMIT, remaining), rem: remaining });
  } else {
    loadMoreBtn.classList.add("hidden");
  }
}

async function fetchTrendsPage(append = false) {
  const s = state.trends;
  const limit = append ? STEP_LIMIT : INITIAL_LIMIT;
  const offset = append ? s.items.length : 0;

  const params = new URLSearchParams({
    friend_filter: s.filter,
    min_appearances: String(s.minAppearances),
    sort_by: s.sortBy,
    sort_dir: s.sortDir,
    search: s.search,
    offset: String(offset),
    limit: String(limit),
  });

  const res = await apiFetch(`/api/trends?${params}`);
  if (!res.ok) return;
  const data = await res.json();

  s.totalAnalyses = data.total_analyses;
  s.total = data.total;
  s.items = append ? s.items.concat(data.items) : data.items;
  renderTrendsTable();
}

// ---------- SHARED FILTERS, SORT, SEARCH, TABS ----------
$$(".tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const tab = btn.dataset.tab;
    $$(".tab-btn").forEach((b) => b.classList.toggle("active", b === btn));
    $$(".tab-panel").forEach((p) => p.classList.toggle("active", p.id === `tab-${tab}`));
    if (tab === "history") loadHistoryList();
    if (tab === "trends") fetchTrendsPage(false);
  });
});

$$(".filter-pills").forEach((group) => {
  const target = group.dataset.target;
  group.querySelectorAll(".pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      group.querySelectorAll(".pill").forEach((p) => p.classList.toggle("active", p === pill));
      state[target].filter = pill.dataset.filter;
      if (target === "trends") fetchTrendsPage(false);
      else fetchAnalysisPage(target, false);
    });
  });
});

function debounce(fn, ms = 250) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
}

$("#analyze-search").addEventListener("input", debounce((e) => {
  state.analyze.search = e.target.value;
  fetchAnalysisPage("analyze", false);
}));
$("#analyze-sort").addEventListener("change", (e) => {
  state.analyze.sort = e.target.value;
  updateSortIndicators("analyze");
  fetchAnalysisPage("analyze", false);
});
$("#analyze-load-more").addEventListener("click", () => fetchAnalysisPage("analyze", true));

$("#history-search").addEventListener("input", debounce((e) => {
  state.history.search = e.target.value;
  fetchAnalysisPage("history", false);
}));
$("#history-sort").addEventListener("change", (e) => {
  state.history.sort = e.target.value;
  updateSortIndicators("history");
  fetchAnalysisPage("history", false);
});
$("#history-load-more").addEventListener("click", () => fetchAnalysisPage("history", true));

$$("th.sortable").forEach((th) => {
  th.addEventListener("click", () => {
    const target = th.dataset.target;
    const col = th.dataset.sort;
    const curr = parseSortSpec(state[target].sort);
    let nextDir;
    if (curr.sort_by === col) {
      nextDir = curr.sort_dir === "desc" ? "asc" : "desc";
    } else {
      nextDir = col === "score" || col === "last_active" ? "desc" : "asc";
    }
    state[target].sort = `${col}:${nextDir}`;
    updateSortIndicators(target);
    fetchAnalysisPage(target, false);
  });
});

$("#trends-search").addEventListener("input", debounce((e) => {
  state.trends.search = e.target.value;
  fetchTrendsPage(false);
}));
$("#trends-min-app").addEventListener("change", (e) => {
  state.trends.minAppearances = Math.max(1, Number(e.target.value) || 1);
  fetchTrendsPage(false);
});
$("#trends-sort").addEventListener("change", (e) => {
  const [sortBy, sortDir] = e.target.value.split(":");
  state.trends.sortBy = sortBy;
  state.trends.sortDir = sortDir;
  fetchTrendsPage(false);
});
$("#trends-load-more").addEventListener("click", () => fetchTrendsPage(true));

// ---------- STRICT OFFLINE AVATAR TOGGLE ----------
function applyStrictOffline(enabled) {
  state.strictOffline = !!enabled;
  const btn = $("#btn-strict-offline");
  const label = $("#strict-offline-label");
  if (btn) btn.classList.toggle("strict-on", state.strictOffline);
  if (label) label.textContent = t(state.strictOffline ? "strict_offline_mode" : "offline_mode");
  try {
    localStorage.setItem("fb_analyzer_strict_offline", state.strictOffline ? "1" : "0");
  } catch (_) {}
  if (state.analyze.analysis) renderAnalysisTable("analyze");
  if (state.history.analysis) renderAnalysisTable("history");
  if (state.trends.totalAnalyses > 0 || state.trends.items.length > 0) renderTrendsTable();
}

$("#btn-strict-offline").addEventListener("click", () => applyStrictOffline(!state.strictOffline));

// ---------- LANGUAGE SWITCHER (TW / JP / KR / EN / FR) ----------
const HTML_LANG_MAP = { TW: "zh-Hant", JP: "ja", KR: "ko", EN: "en", FR: "fr" };

function applyLang(lang) {
  const valid = ["TW", "JP", "KR", "EN", "FR"].includes(lang) ? lang : "TW";
  state.lang = valid;
  document.documentElement.lang = HTML_LANG_MAP[valid];
  document.title = t("page_title");

  $$(".lang-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.lang === valid);
  });

  $$("[data-i18n]").forEach((el) => {
    el.textContent = t(el.dataset.i18n);
  });
  $$("[data-i18n-placeholder]").forEach((el) => {
    el.placeholder = t(el.dataset.i18nPlaceholder);
  });
  $$("[data-i18n-title]").forEach((el) => {
    el.title = t(el.dataset.i18nTitle);
  });

  const strictLabel = $("#strict-offline-label");
  if (strictLabel) strictLabel.textContent = t(state.strictOffline ? "strict_offline_mode" : "offline_mode");

  updatePasteStatusText();
  if (state.analyze.analysis) renderAnalysisTable("analyze");
  renderHistoryList();
  if (state.history.analysis) renderAnalysisTable("history");
  if (state.trends.totalAnalyses > 0 || state.trends.items.length > 0) renderTrendsTable();

  try {
    localStorage.setItem("fb_analyzer_lang", valid);
  } catch (_) {}
}

$$(".lang-btn").forEach((btn) => {
  btn.addEventListener("click", () => applyLang(btn.dataset.lang));
});

// ---------- THEME SWITCHER (earth / tech / pink) ----------
function applyTheme(theme) {
  const normalized = theme === "claude" ? "earth" : theme;
  const valid = ["earth", "tech", "pink"].includes(normalized) ? normalized : "earth";
  document.documentElement.dataset.theme = valid;
  $$(".theme-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.theme === valid);
  });
  try {
    localStorage.setItem("fb_analyzer_theme", valid);
  } catch (_) {}
}

$$(".theme-btn").forEach((btn) => {
  btn.addEventListener("click", () => applyTheme(btn.dataset.theme));
});

// ---------- BACK TO TOP BUTTON ----------
const backToTopBtn = $("#btn-back-to-top");
if (backToTopBtn) {
  window.addEventListener("scroll", () => {
    backToTopBtn.classList.toggle("visible", window.scrollY > 260);
  }, { passive: true });
  backToTopBtn.addEventListener("click", () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
}

// Init on page load
(async function init() {
  let savedTheme = "earth";
  let savedLang = "TW";
  let savedStrict = false;
  try {
    savedTheme = localStorage.getItem("fb_analyzer_theme") || "earth";
    savedLang = localStorage.getItem("fb_analyzer_lang") || "TW";
    savedStrict = localStorage.getItem("fb_analyzer_strict_offline") === "1";
  } catch (_) {}
  applyTheme(savedTheme);
  state.strictOffline = savedStrict;
  applyLang(savedLang);
  applyStrictOffline(savedStrict);

  await loadHistoryList();
  if (state.history.list.length > 0) {
    state.analyze.analysisId = state.history.list[0].id;
    await fetchAnalysisPage("analyze", false);
  }
})();
