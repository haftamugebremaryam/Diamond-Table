(() => {
  const STORAGE_KEY = 'dt_recent_orders_v1';
  const MAX_RECENT = 10;

  function loadRecentOrders() {
    try {
      const arr = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
      return Array.isArray(arr) ? arr.filter((o) => o && o.uuid) : [];
    } catch {
      return [];
    }
  }

  function persistRecentOrders(list) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, MAX_RECENT)));
    } catch {
      // Ignore storage quota errors
    }
  }

  function saveRecentOrder(order) {
    if (!order || !order.uuid) return loadRecentOrders();
    const record = {
      uuid: order.uuid,
      short_code: order.short_code || '',
      status: order.status || 'PENDING',
      order_type: order.order_type || 'DELIVERY',
      grand_total_etb: Number(order.grand_total_etb || 0),
      created_at: order.created_at || new Date().toISOString(),
    };
    const existing = loadRecentOrders().filter((o) => o.uuid !== record.uuid);
    const updated = [record, ...existing].slice(0, MAX_RECENT);
    persistRecentOrders(updated);
    return updated;
  }

  function parseOrderDateMs(iso) {
    if (!iso) return 0;
    const d = new Date(iso.includes('T') ? iso : iso.replace(' ', 'T') + 'Z');
    return Number.isNaN(d.getTime()) ? 0 : d.getTime();
  }

  function isPlacedTodayAddis(iso) {
    const ms = parseOrderDateMs(iso);
    if (!ms) return false;
    const eatOffset = 3 * 60 * 60 * 1000;
    const orderDay = new Date(ms + eatOffset).toISOString().slice(0, 10);
    const todayDay = new Date(Date.now() + eatOffset).toISOString().slice(0, 10);
    return orderDay === todayDay;
  }

  function getTrackableRecentOrders() {
    return loadRecentOrders().filter(
      (o) => !['COMPLETED', 'REJECTED'].includes(o.status) || isPlacedTodayAddis(o.created_at)
    );
  }

  function formatStatusLabel(status, orderType) {
    switch (status) {
      case 'PENDING':
        return 'Order Received';
      case 'PREPARING':
        return 'Preparing';
      case 'READY':
        return orderType === 'DELIVERY' ? 'Out for Delivery' : 'Ready for Pickup';
      case 'COMPLETED':
        return 'Completed';
      case 'REJECTED':
        return 'Declined';
      default:
        return status || 'Pending';
    }
  }

  window.DTRecentOrders = {
    loadRecentOrders,
    saveRecentOrder,
    getTrackableRecentOrders,
    formatStatusLabel,
  };
})();
