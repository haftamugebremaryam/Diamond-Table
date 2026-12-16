(() => {
  const container = document.getElementById('trackContent');
  const rawPath = window.location.pathname.replace(/\/+$/, '');
  const uuid = rawPath === '/order' ? '' : decodeURIComponent(rawPath.split('/').pop() || '');

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatEtb(amount) {
    return `${Number(amount || 0).toLocaleString('en-US')} ETB`;
  }

  function formatTime(iso) {
    if (!iso) return '';
    const d = new Date(iso.includes('T') ? iso : iso.replace(' ', 'T') + 'Z');
    return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
  }

  function statusPillStyle(status) {
    const map = {
      PENDING: 'background:#fef3c7;color:#b45309;',
      PREPARING: 'background:#dbeafe;color:#1d4ed8;',
      READY: 'background:#ccfbf1;color:#0f766e;',
      COMPLETED: 'background:#dcfce7;color:#166534;',
      REJECTED: 'background:#fee2e2;color:#b91c1c;',
    };
    return map[status] || 'background:#f3f4f6;color:#374151;';
  }

  // ==================== /order HUB & LOOKUP MODE ====================
  function renderHubRows(list, emptyText) {
    if (!list || list.length === 0) {
      return `<p style="color:var(--dt-muted);margin:0;font-size:0.9rem;">${escapeHtml(emptyText)}</p>`;
    }
    return list
      .map((o) => {
        const label = window.DTRecentOrders
          ? window.DTRecentOrders.formatStatusLabel(o.status, o.order_type)
          : o.status;
        return `
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;padding:12px 14px;border:1px solid var(--dt-border);border-radius:14px;background:var(--dt-bg);">
            <div>
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                <strong style="font-size:1.02rem;color:var(--dt-green);">${escapeHtml(o.short_code || 'Order')}</strong>
                <span style="padding:3px 10px;border-radius:999px;font-size:0.75rem;font-weight:800;${statusPillStyle(o.status)}">${escapeHtml(label)}</span>
              </div>
              <div style="font-size:0.8rem;color:var(--dt-muted);margin-top:3px;">
                ${escapeHtml(formatTime(o.created_at))} · <strong>${formatEtb(o.grand_total_etb)}</strong>
                ${o.item_summary ? ` · ${escapeHtml(o.item_summary)}` : ''}
              </div>
            </div>
            <a href="/order/${encodeURIComponent(o.uuid)}" class="back-menu-btn" style="padding:8px 14px;font-size:0.86rem;">Track Live →</a>
          </div>
        `;
      })
      .join('');
  }

  async function renderOrderHub() {
    let recent = window.DTRecentOrders ? window.DTRecentOrders.loadRecentOrders() : [];

    // Refresh live statuses for saved recent orders
    if (recent.length > 0) {
      await Promise.all(
        recent.slice(0, 6).map(async (entry) => {
          try {
            const res = await fetch(`/api/orders/${encodeURIComponent(entry.uuid)}`);
            if (res.ok) {
              const data = await res.json();
              if (data.order && window.DTRecentOrders) {
                window.DTRecentOrders.saveRecentOrder(data.order);
              }
            }
          } catch {
            // Keep cached entry on network error
          }
        })
      );
      recent = window.DTRecentOrders.loadRecentOrders();
    }

    container.innerHTML = `
      <div>
        <h2 style="margin:0 0 6px;color:var(--dt-green);">📦 My Recent Orders</h2>
        <p style="margin:0;color:var(--dt-muted);font-size:0.88rem;">Quickly return to your live order tracking page anytime.</p>
      </div>

      <div id="recentOrdersList" style="display:flex;flex-direction:column;gap:10px;">
        ${renderHubRows(recent, 'No recent orders saved in this browser yet.')}
      </div>

      <div style="border-top:2px solid var(--dt-border);padding-top:18px;">
        <h3 style="margin:0 0 8px;color:var(--dt-green);font-size:1.05rem;">🔎 Look Up an Order</h3>
        <p style="margin:0 0 10px;color:var(--dt-muted);font-size:0.84rem;">Enter your Order ID (e.g. <strong>100001</strong>) or phone number (e.g. <strong>0911223344</strong>).</p>
        <form id="lookupForm" style="display:flex;gap:8px;flex-wrap:wrap;">
          <input id="lookupInput" type="text" required minlength="4" placeholder="Order ID (e.g. 100001) or Phone Number..." style="flex:1;min-width:210px;min-height:46px;padding:10px 12px;border-radius:10px;border:1px solid #d7cebc;font-size:16px;" />
          <button id="lookupBtn" type="submit" class="back-menu-btn" style="border:none;cursor:pointer;min-height:46px;">Find Order</button>
        </form>
        <div id="lookupResults" style="display:flex;flex-direction:column;gap:10px;margin-top:12px;"></div>
      </div>
    `;

    const lookupForm = document.getElementById('lookupForm');
    const lookupInput = document.getElementById('lookupInput');
    const lookupResults = document.getElementById('lookupResults');

    lookupForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const q = lookupInput.value.trim();
      lookupResults.innerHTML = `<p style="color:var(--dt-muted);font-size:0.86rem;">Searching...</p>`;
      try {
        const res = await fetch(`/api/orders/lookup?query=${encodeURIComponent(q)}`);
        const data = await res.json();
        if (!res.ok) {
          lookupResults.innerHTML = `<div class="error-banner">${escapeHtml(data.error || 'Search failed.')}</div>`;
          return;
        }
        lookupResults.innerHTML = renderHubRows(data.orders, `No orders found matching "${q}".`);
      } catch {
        lookupResults.innerHTML = `<div class="error-banner">Network error while searching. Please try again.</div>`;
      }
    });
  }

  // ==================== /order/:uuid LIVE TRACKING MODE ====================
  function renderOrder(order) {
    if (window.DTRecentOrders) {
      window.DTRecentOrders.saveRecentOrder(order);
    }

    const steps = [
      { key: 'PENDING', icon: '🕒', label: 'Order Received' },
      { key: 'PREPARING', icon: '🍳', label: 'Preparing' },
      {
        key: 'READY',
        icon: order.order_type === 'DELIVERY' ? '🛵' : '🛍️',
        label: order.order_type === 'DELIVERY' ? 'Out for Delivery' : 'Ready for Pickup',
      },
      { key: 'COMPLETED', icon: '✅', label: 'Completed' },
    ];

    const statusIndex = steps.findIndex((s) => s.key === order.status);
    const isRejected = order.status === 'REJECTED';

    let statusBanner = '';
    if (isRejected) {
      statusBanner = `
        <div class="rejected-box">
          <div style="font-weight:800;font-size:1.08rem;margin-bottom:4px;">❌ Order Declined</div>
          <div>Reason: <strong>${escapeHtml(order.rejection_reason || 'Unavailable at the moment')}</strong></div>
          <div style="margin-top:8px;font-size:0.88rem;">Questions? Call us at <a href="tel:0911789468" style="text-decoration:underline;font-weight:700;">09 11 78 94 68</a> or <a href="tel:0973103721" style="text-decoration:underline;font-weight:700;">09 73 10 37 21</a>.</div>
        </div>
      `;
    } else {
      statusBanner = `
        <div class="stepper">
          ${steps
            .map((s, idx) => {
              const cls = idx < statusIndex ? 'done' : idx === statusIndex ? 'current' : '';
              return `
                <div class="step-item ${cls}">
                  <span class="step-icon">${s.icon}</span>
                  <span>${escapeHtml(s.label)}</span>
                </div>
              `;
            })
            .join('')}
        </div>
      `;
    }

    const paymentLabel =
      order.payment_method === 'TELEBIRR_TRANSFER' ? 'Telebirr / Bank Transfer' : 'Cash on Delivery / Pickup';

    container.innerHTML = `
      <div class="track-top">
        <div>
          <div class="order-code">Order ${escapeHtml(order.short_code)}</div>
          <div style="font-size:0.83rem;color:var(--dt-muted);">Placed: ${escapeHtml(formatTime(order.created_at))}</div>
        </div>
        <div class="live-pill">
          <span class="live-dot"></span>
          <span>Live Updates Active</span>
        </div>
      </div>

      ${statusBanner}

      <div class="meta-grid">
        <div>
          <div class="meta-label">Customer</div>
          <div><strong>${escapeHtml(order.customer_name)}</strong> (${escapeHtml(order.customer_phone)})</div>
        </div>
        <div>
          <div class="meta-label">Order Type &amp; Zone</div>
          <div><strong>${escapeHtml(order.order_type)}</strong> · ${escapeHtml(order.zone_name)}</div>
        </div>
        ${
          order.order_type === 'DELIVERY'
            ? `<div>
                <div class="meta-label">Landmark / Address</div>
                <div>${escapeHtml(order.landmark)}</div>
              </div>`
            : ''
        }
        <div>
          <div class="meta-label">Payment Method</div>
          <div>${escapeHtml(paymentLabel)}</div>
        </div>
      </div>

      ${
        order.order_notes
          ? `<div style="background:var(--dt-gold-soft);border:1px solid #e7d4af;padding:10px 14px;border-radius:12px;font-size:0.9rem;">
              <strong>Notes:</strong> ${escapeHtml(order.order_notes)}
            </div>`
          : ''
      }

      <div>
        <h3 style="margin:0 0 8px;color:var(--dt-green);font-size:1rem;">Order Items</h3>
        <table class="items-table">
          <thead>
            <tr>
              <th>Item</th>
              <th>Qty</th>
              <th>Total</th>
            </tr>
          </thead>
          <tbody>
            ${order.items
              .map(
                (item) => `
              <tr>
                <td>${escapeHtml(item.item_name)} <span style="color:var(--dt-muted);font-size:0.82rem;">(${formatEtb(item.unit_price_etb)})</span></td>
                <td>×${item.quantity}</td>
                <td><strong>${formatEtb(item.line_total_etb)}</strong></td>
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>
      </div>

      <div class="totals-box">
        <div class="totals-row">
          <span>Food Subtotal</span>
          <strong>${formatEtb(order.subtotal_etb)}</strong>
        </div>
        <div class="totals-row">
          <span>Delivery Fee</span>
          <strong>${formatEtb(order.delivery_fee_etb)}</strong>
        </div>
        <div class="totals-row grand">
          <span>Grand Total</span>
          <span>${formatEtb(order.grand_total_etb)}</span>
        </div>
      </div>

      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;">
        <span style="font-size:0.84rem;color:var(--dt-muted);">Diamond Table · Hayahulet in front of Tesheab Mall · <a href="tel:0911789468" style="color:var(--dt-green);font-weight:700;">09 11 78 94 68</a></span>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <a href="/order" class="my-orders-pill">📦 My Recent Orders</a>
          <a href="/" class="back-menu-btn">Order More Food</a>
        </div>
      </div>
    `;
  }

  async function fetchOrder() {
    const res = await fetch(`/api/orders/${encodeURIComponent(uuid)}`);
    if (!res.ok) {
      container.innerHTML = `
        <h2 style="margin:0;color:var(--dt-danger);">Order Not Found</h2>
        <p style="color:var(--dt-muted);">Please check your tracking link or search for your order below.</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <a href="/order" class="my-orders-pill">🔎 Find My Order</a>
          <a href="/" class="back-menu-btn">Return to Menu</a>
        </div>
      `;
      return null;
    }
    const data = await res.json();
    renderOrder(data.order);
    return data.order;
  }

  function startRealtime() {
    try {
      const es = new EventSource(`/api/orders/${encodeURIComponent(uuid)}/stream`);
      es.addEventListener('order_updated', (ev) => {
        const { order } = JSON.parse(ev.data);
        if (order) renderOrder(order);
      });
    } catch {
      // Fallback polling runs regardless
    }
    setInterval(() => {
      fetchOrder().catch(() => {});
    }, 3000);
  }

  if (!uuid) {
    renderOrderHub();
  } else {
    fetchOrder().then((order) => {
      if (order) startRealtime();
    });
  }
})();
