/**
 * Lightweight Server-Sent Events (SSE) hub for real-time updates across:
 * 1. Protected Admin Dashboard clients (new orders, status changes, menu edits)
 * 2. Customer order tracking pages (/order/:uuid)
 * 3. Public menu pages (live Sold Out / In Stock availability updates)
 */

const adminClients = new Set();
const menuClients = new Set();
const orderClients = new Map(); // uuid -> Set<res>

function setupSseHeaders(res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.write(': connected\n\n');
}

function sendEvent(res, event, data) {
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(data)}\n\n`);
}

function subscribeAdmin(req, res) {
  setupSseHeaders(res);
  adminClients.add(res);
  req.on('close', () => {
    adminClients.delete(res);
  });
}

function subscribeMenu(req, res) {
  setupSseHeaders(res);
  menuClients.add(res);
  req.on('close', () => {
    menuClients.delete(res);
  });
}

function subscribeOrder(uuid, req, res) {
  setupSseHeaders(res);
  if (!orderClients.has(uuid)) orderClients.set(uuid, new Set());
  const set = orderClients.get(uuid);
  set.add(res);
  req.on('close', () => {
    set.delete(res);
    if (set.size === 0) orderClients.delete(uuid);
  });
}

function broadcastAdmin(event, data) {
  for (const res of adminClients) {
    try {
      sendEvent(res, event, data);
    } catch {
      adminClients.delete(res);
    }
  }
}

function broadcastMenuUpdate(item) {
  const payload = { item };
  for (const res of menuClients) {
    try {
      sendEvent(res, 'menu_updated', payload);
    } catch {
      menuClients.delete(res);
    }
  }
  broadcastAdmin('menu_updated', payload);
}

function broadcastStoreStatus(storeStatus, socialLinks) {
  const payload = { storeStatus, socialLinks };
  for (const res of menuClients) {
    try {
      sendEvent(res, 'store_status_updated', payload);
    } catch {
      menuClients.delete(res);
    }
  }
  broadcastAdmin('store_status_updated', payload);
}

function broadcastOrderEvent(event, order, summary) {
  broadcastAdmin(event, { order, summary });
  const listeners = orderClients.get(order.uuid);
  if (listeners) {
    for (const res of listeners) {
      try {
        sendEvent(res, 'order_updated', { order });
      } catch {
        listeners.delete(res);
      }
    }
  }
}

// Periodic keepalive ping so idle SSE connections stay healthy
setInterval(() => {
  for (const res of adminClients) res.write(': ping\n\n');
  for (const res of menuClients) res.write(': ping\n\n');
  for (const set of orderClients.values()) {
    for (const res of set) res.write(': ping\n\n');
  }
}, 25000).unref();

module.exports = {
  subscribeAdmin,
  subscribeMenu,
  subscribeOrder,
  broadcastMenuUpdate,
  broadcastStoreStatus,
  broadcastOrderEvent,
};
