const INITIAL_LIMIT = 150;
const STEP_LIMIT = 100;

const state = {
  pastedHtml: "",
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

function esc(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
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
  const onlineDot = isActive ? `<span class="online-dot" title="目前在線"></span>` : "";
  if (url) {
    return `
      <div class="avatar-wrap">
        <img class="avatar-img" src="${esc(url)}" alt="${esc(name)}" referrerpolicy="no-referrer" loading="lazy"
          onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';" />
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

function renderStats(containerEl, analysis) {
  containerEl.innerHTML = `
    <div class="stat-card">
      <div class="stat-label">分析對象總數</div>
      <div class="stat-value">${analysis.total_count}</div>
      <div class="stat-sub">記錄 #${analysis.id}・${esc(analysis.created_at)}</div>
    </div>
    <div class="stat-card">
      <div class="stat-label">朋友關係</div>
      <div class="stat-value stat-friend">${analysis.friend_count}</div>
      <div class="stat-sub">direct_nav_result (FRIEND)</div>
    </div>
    <div class="stat-card">
      <div class="stat-label">非朋友（追蹤／創作者）</div>
      <div class="stat-value stat-nonfriend">${analysis.non_friend_count}</div>
      <div class="stat-sub">high_confidence_result</div>
    </div>
    <div class="stat-card">
      <div class="stat-label">右側聯絡人清單</div>
      <div class="stat-value stat-sidebar">${analysis.sidebar_count}</div>
      <div class="stat-sub">帳號：${esc(analysis.account_name || analysis.account_id || "未知")}</div>
    </div>
  `;
}

function renderItemRow(item) {
  const isActive = item.availability_status === "ACTIVE";
  const relationBadge = item.is_friend
    ? `<span class="badge badge-friend">朋友</span>`
    : `<span class="badge badge-nonfriend">非朋友</span>`;

  const signals = [];
  if (item.sidebar_rank) {
    signals.push(`<span class="badge badge-sidebar">右側聯絡人 #${item.sidebar_rank}</span>`);
  }
  if (item.is_recent_search) {
    signals.push(`<span class="badge badge-search">近期搜尋</span>`);
  }
  if (isActive) {
    signals.push(`<span class="badge badge-active">在線中</span>`);
  }
  if (item.snippet && item.snippet !== "朋友") {
    signals.push(`<span class="snippet-text">${esc(item.snippet)}</span>`);
  }

  const rankCellHtml = item.friend_rank
    ? `<div class="rank-num">朋友 #${item.friend_rank}</div><div class="rank-sub">總 #${item.rank}</div>`
    : `<div class="rank-num">#${item.rank}</div>`;
  const profileUrl = item.profile_url || `https://www.facebook.com/${item.fb_id}`;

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

  const res = await fetch(`/api/analyses/${analysisId}?${params}`);
  if (!res.ok) return;
  const data = await res.json();

  s.analysis = data.analysis;
  s.total = data.total;
  s.items = append ? s.items.concat(data.items) : data.items;

  const tbody = $(`#${target}-tbody`);
  const countInfo = $(`#${target}-count-info`);
  const loadMoreBtn = $(`#${target}-load-more`);

  if (target === "analyze") {
    $("#analyze-empty").classList.add("hidden");
    $("#analyze-result").classList.remove("hidden");
    renderStats($("#analyze-stats"), data.analysis);
  } else {
    $("#history-detail").classList.remove("hidden");
    $("#history-detail-title").textContent = `紀錄 #${data.analysis.id}：${data.analysis.label}`;
    renderStats($("#history-stats"), data.analysis);
  }

  if (s.items.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:28px;" class="muted">沒有符合條件的資料</td></tr>`;
  } else {
    tbody.innerHTML = s.items.map(renderItemRow).join("");
  }

  countInfo.textContent = `目前顯示 ${s.items.length} / ${s.total} 筆`;
  const remaining = s.total - s.items.length;
  if (remaining > 0) {
    loadMoreBtn.classList.remove("hidden");
    loadMoreBtn.textContent = `往下顯示更多（+${Math.min(STEP_LIMIT, remaining)} 筆，尚餘 ${remaining} 筆）`;
  } else {
    loadMoreBtn.classList.add("hidden");
  }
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

const textarea = $("#source-textarea");
textarea.addEventListener("paste", (e) => {
  const text = (e.clipboardData || window.clipboardData).getData("text");
  if (text && text.length > 5000) {
    e.preventDefault();
    state.pastedHtml = text;
    textarea.value = text.slice(0, 1500) + `\n\n<!-- 已完整接收 ${(text.length / 1024 / 1024).toFixed(2)} MB 原始碼，預覽已截斷以保持流暢 -->`;
    $("#paste-status").textContent = `已接收完整原始碼：${text.length.toLocaleString()} 字元 (${(text.length / 1024 / 1024).toFixed(2)} MB)`;
  } else {
    setTimeout(() => {
      state.pastedHtml = textarea.value;
      $("#paste-status").textContent = state.pastedHtml
        ? `已輸入：${state.pastedHtml.length.toLocaleString()} 字元`
        : "尚未貼上內容";
    }, 0);
  }
});

textarea.addEventListener("input", () => {
  if (!textarea.value.includes("<!-- 已完整接收")) {
    state.pastedHtml = textarea.value;
    $("#paste-status").textContent = state.pastedHtml
      ? `已輸入：${state.pastedHtml.length.toLocaleString()} 字元`
      : "尚未貼上內容";
  }
});

$("#btn-clear-paste").addEventListener("click", () => {
  state.pastedHtml = "";
  textarea.value = "";
  $("#paste-status").textContent = "尚未貼上內容";
  showError("");
});

$("#btn-analyze-paste").addEventListener("click", async () => {
  const html = state.pastedHtml || textarea.value;
  if (!html.trim()) {
    showError("請先貼上 Facebook 網頁原始碼。");
    return;
  }
  showError("");
  setLoading(true);
  try {
    const res = await fetch("/api/analyze/paste", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        html,
        label: $("#analysis-label").value.trim() || null,
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || "解析失敗");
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

    const res = await fetch("/api/analyze/upload", {
      method: "POST",
      body: fd,
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || "上傳解析失敗");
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
async function loadHistoryList() {
  const res = await fetch("/api/analyses");
  if (!res.ok) return;
  const data = await res.json();
  state.history.list = data.analyses || [];
  $("#history-badge").textContent = String(state.history.list.length);

  const listEl = $("#history-list");
  if (state.history.list.length === 0) {
    listEl.innerHTML = `<div class="muted" style="padding:16px 0;">尚無歷史分析紀錄，請先在「原始碼分析」頁籤上傳或貼上原始碼。</div>`;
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
            ${esc(a.created_at)} ｜ 總計 <b>${a.total_count}</b> 人（朋友 <b class="meta-friend">${a.friend_count}</b> / 非朋友 <b class="meta-nonfriend">${a.non_friend_count}</b> / 右側聯絡人 ${a.sidebar_count}）｜ 帳號：${esc(a.account_name || a.account_id || "未知")}
          </div>
        </div>
        <div class="history-actions">
          <button class="btn btn-secondary btn-sm btn-view" data-id="${a.id}">檢視名單</button>
          <button class="btn btn-ghost btn-sm btn-rename" data-id="${a.id}" data-label="${esc(a.label)}">重新命名</button>
          <button class="btn btn-danger btn-sm btn-delete" data-id="${a.id}">刪除</button>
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
      const next = prompt("請輸入新的紀錄名稱：", btn.dataset.label);
      if (!next || !next.trim()) return;
      await fetch(`/api/analyses/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: next.trim() }),
      });
      await loadHistoryList();
      if (state.history.selectedId === id) {
        await fetchAnalysisPage("history", false);
      }
    });
  });

  listEl.querySelectorAll(".btn-delete").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = Number(btn.dataset.id);
      if (!confirm(`確定要刪除歷史紀錄 #${id} 嗎？`)) return;
      await fetch(`/api/analyses/${id}`, { method: "DELETE" });
      if (state.history.selectedId === id) {
        state.history.selectedId = null;
        $("#history-detail").classList.add("hidden");
      }
      await loadHistoryList();
    });
  });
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

  const res = await fetch(`/api/trends?${params}`);
  if (!res.ok) return;
  const data = await res.json();

  s.totalAnalyses = data.total_analyses;
  s.total = data.total;
  s.items = append ? s.items.concat(data.items) : data.items;

  $("#trends-summary").textContent = `目前共累積 ${s.totalAnalyses} 次歷史分析紀錄`;

  const tbody = $("#trends-tbody");
  const countInfo = $("#trends-count-info");
  const loadMoreBtn = $("#trends-load-more");

  if (s.totalAnalyses === 0) {
    tbody.innerHTML = `<tr><td colspan="9" style="text-align:center; padding:28px;" class="muted">尚無歷史紀錄，請先分析至少一次原始碼。</td></tr>`;
    countInfo.textContent = "";
    loadMoreBtn.classList.add("hidden");
    return;
  }

  if (s.items.length === 0) {
    tbody.innerHTML = `<tr><td colspan="9" style="text-align:center; padding:28px;" class="muted">沒有符合篩選條件的對象</td></tr>`;
  } else {
    tbody.innerHTML = s.items
      .map((item, idx) => {
        const relationBadge = item.is_friend
          ? `<span class="badge badge-friend">朋友</span>`
          : `<span class="badge badge-nonfriend">非朋友</span>`;

        let deltaHtml = `<span class="delta-flat">—</span>`;
        if (item.rank_delta !== null && item.rank_delta !== undefined) {
          if (item.rank_delta > 0) deltaHtml = `<span class="delta-up">▲ +${item.rank_delta}</span>`;
          else if (item.rank_delta < 0) deltaHtml = `<span class="delta-down">▼ ${item.rank_delta}</span>`;
          else deltaHtml = `<span class="delta-flat">● 持平</span>`;
        }

        const profileUrl = item.profile_url || `https://www.facebook.com/${item.fb_id}`;
        const traceChips = item.history
          .map(
            (h) => `
            <div class="trace-chip">
              <b>#${h.analysis_id}</b> ${esc(h.label)} (${esc(h.created_at.slice(5, 16))})：
              排名 <b>#${h.rank}</b>${h.friend_rank ? ` (朋友 #${h.friend_rank})` : ""}・分數 <span class="mono">${fmtScore(h.score_16173)}</span>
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
            <td class="mono"><b>#${item.avg_rank}</b>${item.avg_friend_rank ? `<div class="rank-sub">朋友 #${item.avg_friend_rank}</div>` : ""}</td>
            <td class="mono">#${item.best_rank} / #${item.worst_rank}</td>
            <td>
              <span class="mono"><b>#${item.latest_rank}</b></span>
              <div>${deltaHtml}</div>
            </td>
            <td class="mono">
              <div>${fmtScore(item.avg_score)}</div>
              <div class="rank-sub">最新 ${fmtScore(item.latest_score)}</div>
            </td>
            <td>
              <button class="btn btn-ghost btn-sm btn-trace" data-fbid="${esc(item.fb_id)}">展開 (${item.history.length})</button>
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

    tbody.querySelectorAll(".btn-trace").forEach((btn) => {
      btn.addEventListener("click", () => {
        const row = $(`#trace-${CSS.escape(btn.dataset.fbid)}`);
        if (row) row.classList.toggle("hidden");
      });
    });
  }

  countInfo.textContent = `目前顯示 ${s.items.length} / ${s.total} 筆`;
  const remaining = s.total - s.items.length;
  if (remaining > 0) {
    loadMoreBtn.classList.remove("hidden");
    loadMoreBtn.textContent = `往下顯示更多（+${Math.min(STEP_LIMIT, remaining)} 筆，尚餘 ${remaining} 筆）`;
  } else {
    loadMoreBtn.classList.add("hidden");
  }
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

// ---------- THEME SWITCHER (tech / claude / pink) ----------
function applyTheme(theme) {
  const valid = ["tech", "claude", "pink"].includes(theme) ? theme : "tech";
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

// Init on page load
(async function init() {
  let savedTheme = "tech";
  try {
    savedTheme = localStorage.getItem("fb_analyzer_theme") || "tech";
  } catch (_) {}
  applyTheme(savedTheme);

  await loadHistoryList();
  // If there's already a saved analysis, show the latest one automatically on Tab 1
  if (state.history.list.length > 0) {
    state.analyze.analysisId = state.history.list[0].id;
    await fetchAnalysisPage("analyze", false);
  }
})();
