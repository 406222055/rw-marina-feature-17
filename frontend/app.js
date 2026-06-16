const API_BASE = "http://localhost:4100/api";

const stateLabel = {
  available: "可预约",
  occupied: "已占用",
  maintenance: "维护中",
  pending: "待审批",
  approved: "已通过",
  rejected: "已驳回",
  cancelled: "已取消",
  reported: "已报修",
  processing: "处理中",
  done: "已完成",
  normal: "普通",
  important: "重要",
  urgent: "紧急"
};

let berths = [];
let toastTimer = null;

function $(selector) {
  return document.querySelector(selector);
}

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2800);
}

async function request(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: { "Content-Type": "application/json" },
    ...options
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.message || "请求失败");
  }
  return data;
}

function tag(status) {
  return `<span class="tag ${status}">${stateLabel[status] || status}</span>`;
}

function renderSummary(summary) {
  $("#berthTotal").textContent = summary.berthTotal;
  $("#available").textContent = summary.available;
  $("#pendingReservations").textContent = summary.pendingReservations;
  $("#activeMaintenance").textContent = summary.activeMaintenance;
}

function renderBerths(items) {
  berths = items;
  $("#berthHint").textContent = `${items.length} 个泊位`;
  $("#berthGrid").innerHTML = items
    .map(
      (item) => `
        <article class="berth-card" data-berth-id="${item.id}">
          <header>
            <h3>${item.name}</h3>
            ${tag(item.status)}
          </header>
          <p>${item.zone} / 限长 ${item.lengthLimit}m / 水深 ${item.depth}m</p>
          <p>岸电：${item.power}，${item.water ? "供水可用" : "无供水"}</p>
          <p>${item.remark || ""}</p>
        </article>
      `
    )
    .join("");

  const options = items
    .map((item) => `<option value="${item.id}">${item.name}（${stateLabel[item.status]}）</option>`)
    .join("");
  document.querySelectorAll('select[name="berthId"]').forEach((select) => {
    const current = select.value;
    select.innerHTML = options;
    if (current) {
      select.value = current;
    }
  });
}

function renderReservations(items) {
  $("#reservationList").innerHTML =
    items
      .map(
        (item) => `
          <article class="record">
            <header>
              <strong>${item.vesselName} / ${item.berthName}</strong>
              ${tag(item.status)}
            </header>
            <p>${item.vesselType}，${item.ownerName} ${item.phone}</p>
            <p>${item.startDate} 至 ${item.endDate}；${item.serviceNeeds || "无额外服务需求"}</p>
            <div class="actions">
              <button class="small-action" data-reservation="${item.id}" data-status="approved">通过</button>
              <button class="small-action secondary" data-reservation="${item.id}" data-status="rejected">驳回</button>
              <button class="small-action danger" data-reservation="${item.id}" data-status="cancelled">取消</button>
            </div>
          </article>
        `
      )
      .join("") || '<p class="empty">暂无预约记录</p>';
}

function renderMaintenance(items) {
  $("#maintenanceList").innerHTML =
    items
      .map(
        (item) => `
          <article class="record">
            <header>
              <strong>${item.title} / ${item.berthName}</strong>
              ${tag(item.status)}
            </header>
            <p>${tag(item.level)} ${item.reporter} 上报，处理人：${item.handler || "未指定"}</p>
            <p>${item.description}</p>
            <div class="actions">
              <button class="small-action" data-maintenance="${item.id}" data-status="processing">处理中</button>
              <button class="small-action secondary" data-maintenance="${item.id}" data-status="done">完成</button>
            </div>
          </article>
        `
      )
      .join("") || '<p class="empty">暂无维护工单</p>';
}

async function loadData() {
  const [summary, berthItems, reservations, maintenance] = await Promise.all([
    request("/summary"),
    request("/berths"),
    request("/reservations"),
    request("/maintenance")
  ]);
  renderSummary(summary);
  renderBerths(berthItems);
  renderReservations(reservations);
  renderMaintenance(maintenance);
}

let currentBerthId = null;
let currentPage = 1;
const PAGE_SIZE = 20;

function openBerthDetail(berthId) {
  currentBerthId = berthId;
  currentPage = 1;

  const localBerth = berths.find((item) => item.id === berthId);
  if (localBerth) {
    renderBerthParams(localBerth);
  } else {
    $("#modalBerthName").textContent = "泊位详情";
    $("#modalBerthZone").textContent = "";
    $("#berthParams").innerHTML = "";
  }

  $("#historyLoading").classList.remove("hidden");
  $("#historyError").classList.add("hidden");
  $("#historyList").innerHTML = "";
  $("#historyPagination").innerHTML = "";
  $("#historyHint").textContent = "";

  $("#berthDetailModal").classList.remove("hidden");
  loadBerthHistory(berthId, currentPage);
}

function closeBerthDetail() {
  $("#berthDetailModal").classList.add("hidden");
  currentBerthId = null;
  currentPage = 1;
}

function renderBerthParams(berth) {
  $("#modalBerthName").textContent = berth.name;
  $("#modalBerthZone").textContent = berth.zone;
  $("#berthParams").innerHTML = `
    <div class="param-item">
      <span class="param-label">泊位编号</span>
      <span class="param-value">${berth.id}</span>
    </div>
    <div class="param-item">
      <span class="param-label">状态</span>
      <span class="param-value">${stateLabel[berth.status] || berth.status}</span>
    </div>
    <div class="param-item">
      <span class="param-label">限长</span>
      <span class="param-value">${berth.lengthLimit} m</span>
    </div>
    <div class="param-item">
      <span class="param-label">水深</span>
      <span class="param-value">${berth.depth} m</span>
    </div>
    <div class="param-item">
      <span class="param-label">岸电</span>
      <span class="param-value">${berth.power}</span>
    </div>
    <div class="param-item">
      <span class="param-label">供水</span>
      <span class="param-value">${berth.water ? "可用" : "不可用"}</span>
    </div>
    ${berth.remark ? `
      <div class="param-item" style="grid-column: 1 / -1;">
        <span class="param-label">备注</span>
        <span class="param-value">${berth.remark}</span>
      </div>
    ` : ""}
  `;
}

function renderHistoryRecords(records, isFirstPage) {
  if (!records || records.length === 0) {
    $("#historyList").innerHTML = '<p class="empty">暂无历史靠泊记录</p>';
    return;
  }
  $("#historyList").innerHTML = records
    .map((item, index) => {
      const isLatest = isFirstPage && index === 0;
      return `
        <article class="history-record ${isLatest ? "latest" : ""}">
          <header>
            <div class="vessel-info">
              <span class="vessel-name">${item.vesselName}${isLatest ? '<span class="latest-badge">最近靠泊</span>' : ""}</span>
              <span class="vessel-type">${item.vesselType}</span>
            </div>
          </header>
          <p class="date-range">靠泊时间：${item.startDate} 至 ${item.endDate}</p>
          <p class="service-needs">服务需求：${item.serviceNeeds || "无"}</p>
        </article>
      `;
    })
    .join("");
}

function showHistoryError(message) {
  $("#historyLoading").classList.add("hidden");
  $("#historyList").innerHTML = "";
  $("#historyPagination").innerHTML = "";
  $("#historyHint").textContent = "";
  const errorEl = $("#historyError");
  errorEl.innerHTML = `
    <span>加载历史记录失败：${message || "网络异常"}</span>
    <button class="retry-btn" id="historyRetryBtn">重试</button>
  `;
  errorEl.classList.remove("hidden");
  const retryBtn = document.getElementById("historyRetryBtn");
  if (retryBtn) {
    retryBtn.addEventListener("click", () => {
      if (currentBerthId) {
        loadBerthHistory(currentBerthId, currentPage);
      }
    });
  }
}

function renderPagination(total, page) {
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  $("#historyHint").textContent = `共 ${total} 条记录`;

  if (totalPages <= 1) {
    $("#historyPagination").innerHTML = "";
    return;
  }

  const pages = [];
  const maxVisible = 5;
  let startPage = Math.max(1, page - Math.floor(maxVisible / 2));
  let endPage = Math.min(totalPages, startPage + maxVisible - 1);
  if (endPage - startPage + 1 < maxVisible) {
    startPage = Math.max(1, endPage - maxVisible + 1);
  }

  let html = "";
  html += `<button data-page="${page - 1}" ${page <= 1 ? "disabled" : ""}>上一页</button>`;

  if (startPage > 1) {
    html += `<button data-page="1">1</button>`;
    if (startPage > 2) html += `<span class="page-info">...</span>`;
  }

  for (let p = startPage; p <= endPage; p++) {
    html += `<button data-page="${p}" class="${p === page ? "active" : ""}">${p}</button>`;
  }

  if (endPage < totalPages) {
    if (endPage < totalPages - 1) html += `<span class="page-info">...</span>`;
    html += `<button data-page="${totalPages}">${totalPages}</button>`;
  }

  html += `<button data-page="${page + 1}" ${page >= totalPages ? "disabled" : ""}>下一页</button>`;
  html += `<span class="page-info">第 ${page} / ${totalPages} 页</span>`;

  $("#historyPagination").innerHTML = html;
}

async function loadBerthHistory(berthId, page) {
  $("#historyLoading").classList.remove("hidden");
  $("#historyError").classList.add("hidden");
  $("#historyList").innerHTML = "";
  $("#historyPagination").innerHTML = "";

  try {
    const data = await request(`/berths/${encodeURIComponent(berthId)}/history?page=${page}&pageSize=${PAGE_SIZE}`);

    if (data.berth) {
      renderBerthParams(data.berth);
    }
    $("#historyLoading").classList.add("hidden");
    renderHistoryRecords(data.records, page === 1);
    renderPagination(data.total, data.page);
  } catch (error) {
    showHistoryError(error.message);
  }
}

function handleBerthCardClick(event) {
  const card = event.target.closest(".berth-card");
  if (!card) return;
  const berthId = card.dataset.berthId;
  if (berthId) {
    openBerthDetail(berthId);
  }
}

function handleModalClose(event) {
  if (event.target.dataset.closeModal !== undefined) {
    closeBerthDetail();
  }
}

function handlePaginationClick(event) {
  const pageBtn = event.target.closest("button[data-page]");
  if (!pageBtn || pageBtn.disabled) return;
  const page = parseInt(pageBtn.dataset.page, 10);
  if (!isNaN(page) && currentBerthId) {
    currentPage = page;
    loadBerthHistory(currentBerthId, page);
  }
}

function handleEscapeKey(event) {
  if (event.key === "Escape" && !$("#berthDetailModal").classList.contains("hidden")) {
    closeBerthDetail();
  }
}

function formDataToObject(form) {
  return Object.fromEntries(new FormData(form).entries());
}

async function submitReservation(event) {
  event.preventDefault();
  const form = event.currentTarget;
  try {
    await request("/reservations", {
      method: "POST",
      body: JSON.stringify(formDataToObject(form))
    });
    form.reset();
    await loadData();
    showToast("预约已提交");
  } catch (error) {
    showToast(error.message);
  }
}

async function submitMaintenance(event) {
  event.preventDefault();
  const form = event.currentTarget;
  try {
    await request("/maintenance", {
      method: "POST",
      body: JSON.stringify(formDataToObject(form))
    });
    form.reset();
    await loadData();
    showToast("维护单已提交");
  } catch (error) {
    showToast(error.message);
  }
}

async function handleListAction(event) {
  const reservationId = event.target.dataset.reservation;
  const maintenanceId = event.target.dataset.maintenance;
  const status = event.target.dataset.status;
  if (!status) {
    return;
  }

  try {
    if (reservationId) {
      await request(`/reservations/${encodeURIComponent(reservationId)}`, {
        method: "PATCH",
        body: JSON.stringify({ status })
      });
      showToast("预约状态已更新");
    }
    if (maintenanceId) {
      await request(`/maintenance/${encodeURIComponent(maintenanceId)}`, {
        method: "PATCH",
        body: JSON.stringify({ status })
      });
      showToast("维护状态已更新");
    }
    await loadData();
  } catch (error) {
    showToast(error.message);
  }
}

function setDefaultDates() {
  const today = new Date();
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);
  const format = (date) => date.toISOString().slice(0, 10);
  document.querySelector('[name="startDate"]').value = format(today);
  document.querySelector('[name="endDate"]').value = format(tomorrow);
}

document.addEventListener("DOMContentLoaded", async () => {
  $("#reservationForm").addEventListener("submit", submitReservation);
  $("#maintenanceForm").addEventListener("submit", submitMaintenance);
  $("#reservationList").addEventListener("click", handleListAction);
  $("#maintenanceList").addEventListener("click", handleListAction);
  $("#refreshBtn").addEventListener("click", () => loadData().then(() => showToast("数据已刷新")));
  $("#berthGrid").addEventListener("click", handleBerthCardClick);
  $("#berthDetailModal").addEventListener("click", handleModalClose);
  $("#historyPagination").addEventListener("click", handlePaginationClick);
  document.addEventListener("keydown", handleEscapeKey);
  setDefaultDates();

  try {
    await loadData();
  } catch (error) {
    showToast(`无法连接后端：${error.message}`);
  }
});
