const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:5001';

const state = {
  statuses: ['pending', 'processing', 'shipped', 'delivered', 'cancelled'],
};

const els = {
  apiStatus: document.getElementById('api-status'),
  statusText: document.querySelector('#api-status .status-text'),
  metaApiUrl: document.getElementById('meta-api-url'),
  metaDatabase: document.getElementById('meta-database'),
  metaTimestamp: document.getElementById('meta-timestamp'),
  ordersBody: document.getElementById('orders-table-body'),
  feedback: document.getElementById('orders-feedback'),
  openOrderModal: document.getElementById('open-order-modal'),
  closeOrderModal: document.getElementById('close-order-modal'),
  cancelOrderModal: document.getElementById('cancel-order-modal'),
  orderModal: document.getElementById('order-modal'),
  createOrderForm: document.getElementById('create-order-form'),
};

function setApiStatus(stateName, payload = {}, latencyMs = null) {
  els.apiStatus.classList.remove('is-online', 'is-offline');
  els.apiStatus.classList.add(stateName === 'online' ? 'is-online' : 'is-offline');

  const timestampText = payload.timestamp
    ? new Date(payload.timestamp).toLocaleString()
    : new Date().toLocaleString();
  const latencyText = Number.isFinite(latencyMs) ? ` • ${Math.round(latencyMs)}ms` : '';

  if (stateName === 'online') {
    els.statusText.textContent = 'API online';
    els.metaApiUrl.textContent = `${API_BASE}/api/health`;
    els.metaDatabase.textContent = payload?.database?.connected ? 'connected' : 'ready';
    els.metaTimestamp.textContent = `${timestampText}${latencyText}`;
  } else {
    els.statusText.textContent = 'API offline';
    els.metaApiUrl.textContent = `${API_BASE}/api/health`;
    els.metaDatabase.textContent = 'unreachable';
    els.metaTimestamp.textContent = `${timestampText}${latencyText}`;
  }
}

function setFeedback(message, type = 'info') {
  els.feedback.textContent = message;
  els.feedback.className = `feedback ${type}`.trim();
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatDate(value) {
  if (!value) return '—';
  return new Date(value).toLocaleString();
}

function toCurrency(value) {
  return `$${Number(value || 0).toFixed(2)}`;
}

function titleCase(value) {
  return String(value || '').replace(/(^|\s)(\w)/g, (match, space, char) => space + char.toUpperCase());
}

function getStatusClass(status) {
  return String(status || 'pending').toLowerCase();
}

async function requestJson(url, options = {}) {
  const response = await fetch(url, options);
  const payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(payload.error || payload.message || `HTTP ${response.status}`);
  }

  return payload;
}

function renderStats(stats) {
  const statMap = {
    customers: stats.customers ?? 0,
    products: stats.products ?? 0,
    orders: stats.orders ?? 0,
    pending: stats.pending ?? 0,
  };

  Object.entries(statMap).forEach(([key, value]) => {
    const node = document.querySelector(`[data-stat="${key}"]`);
    if (node) {
      node.textContent = value;
    }
  });
}

function renderOrders(orders) {
  if (!orders.length) {
    els.ordersBody.innerHTML = '<tr><td colspan="6" class="empty-state">No orders yet.</td></tr>';
    return;
  }

  els.ordersBody.innerHTML = orders
    .map((order) => {
      const selectedStatuses = state.statuses.length ? state.statuses : ['pending', 'processing', 'shipped', 'delivered', 'cancelled'];
      const options = selectedStatuses
        .map((status) => `<option value="${status}" ${status === order.status ? 'selected' : ''}>${titleCase(status)}</option>`)
        .join('');

      return `
        <tr>
          <td>#${order.id}</td>
          <td>${escapeHtml(order.customerName || 'Unknown customer')}</td>
          <td><span class="status-pill ${getStatusClass(order.status)}">${titleCase(order.status || 'pending')}</span></td>
          <td>${toCurrency(order.totalAmount)}</td>
          <td>${formatDate(order.createdAt)}</td>
          <td>
            <select class="status-select" data-order-id="${order.id}" data-current-status="${order.status}">
              ${options}
            </select>
          </td>
        </tr>
      `;
    })
    .join('');

  document.querySelectorAll('.status-select').forEach((select) => {
    select.addEventListener('change', async (event) => {
      const target = event.currentTarget;
      const orderId = target.dataset.orderId;
      const previousStatus = target.dataset.currentStatus;
      const nextStatus = target.value;

      try {
        await requestJson(`${API_BASE}/api/orders/${orderId}/status`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: nextStatus }),
        });

        target.dataset.currentStatus = nextStatus;
        setFeedback('Order status updated.', 'success');
        await refreshDashboard();
      } catch (error) {
        target.value = previousStatus;
        setFeedback(error.message, 'error');
      }
    });
  });
}

async function loadStats() {
  try {
    const stats = await requestJson(`${API_BASE}/api/stats`);
    renderStats(stats);
  } catch (error) {
    console.warn('[dashboard] Stats load failed:', error.message);
  }
}

async function loadOrders() {
  try {
    const orders = await requestJson(`${API_BASE}/api/orders`);
    renderOrders(orders);
  } catch (error) {
    console.warn('[dashboard] Orders load failed:', error.message);
    els.ordersBody.innerHTML = '<tr><td colspan="6" class="empty-state">Unable to load orders.</td></tr>';
  }
}

async function refreshDashboard() {
  await Promise.all([loadStats(), loadOrders()]);
}

async function checkHealth() {
  const startedAt = performance.now();

  try {
    const response = await fetch(`${API_BASE}/api/health`);
    const data = await response.json().catch(() => ({}));
    const latencyMs = performance.now() - startedAt;

    if (!response.ok) {
      throw new Error(data.error || data.message || `HTTP ${response.status}`);
    }

    state.statuses = Array.isArray(data.orderStatuses) ? data.orderStatuses : state.statuses;
    setApiStatus('online', data, latencyMs);
    await refreshDashboard();
  } catch (error) {
    const latencyMs = performance.now() - startedAt;
    console.warn('[dashboard] Health check failed:', error.message);
    setApiStatus('offline', {}, latencyMs);
  }
}

function openModal() {
  els.orderModal.classList.add('is-open');
  els.orderModal.setAttribute('aria-hidden', 'false');
}

function closeModal() {
  els.orderModal.classList.remove('is-open');
  els.orderModal.setAttribute('aria-hidden', 'true');
  els.createOrderForm.reset();
}

els.openOrderModal.addEventListener('click', openModal);
els.closeOrderModal.addEventListener('click', closeModal);
els.cancelOrderModal.addEventListener('click', closeModal);
els.orderModal.addEventListener('click', (event) => {
  if (event.target === els.orderModal) {
    closeModal();
  }
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && els.orderModal.classList.contains('is-open')) {
    closeModal();
  }
});

els.createOrderForm.addEventListener('submit', async (event) => {
  event.preventDefault();

  setFeedback('Creating order…', 'info');

  const formData = new FormData(els.createOrderForm);
  const payload = Object.fromEntries(formData.entries());
  payload.quantity = Number(payload.quantity || 1);

  try {
    await requestJson(`${API_BASE}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    setFeedback('Test order created successfully.', 'success');
    await refreshDashboard();
    closeModal();
    els.createOrderForm.reset();
  } catch (error) {
    setFeedback(error.message || 'Unable to create order.', 'error');
  }
});

function init() {
  els.metaApiUrl.textContent = `${API_BASE}/api/health`;
  checkHealth();
  setInterval(checkHealth, 30_000);
}

init();
