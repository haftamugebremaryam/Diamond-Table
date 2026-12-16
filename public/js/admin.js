(() => {
  const SOUND_STORAGE_KEY = 'dt_admin_sound_enabled_v1';

  function loadSoundPreference() {
    try {
      return localStorage.getItem(SOUND_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  }

  function saveSoundPreference(enabled) {
    try {
      localStorage.setItem(SOUND_STORAGE_KEY, enabled ? '1' : '0');
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }

  const state = {
    orders: [],
    menu: [],
    summary: {},
    settings: { hours_mode: 'OPEN_24_7', open_time: '09:00', close_time: '21:00', override_mode: 'AUTO' },
    storeStatus: { is_open: true, hours_mode: 'OPEN_24_7', display_hours: 'Open 24 Hours (24/7)' },
    activeNav: 'ALL',
    orderSearch: '',
    paymentFilter: 'ALL',
    dateFilter: 'ALL',
    page: 1,
    pageSize: 25,
    menuSearch: '',
    soundEnabled: loadSoundPreference(),
    audioUnlocked: false,
    audioCtx: null,
    audioMasterGain: null,
    soundRingTimer: null,
    knownOrderIds: new Set(),
    hasInitializedOrders: false,
    pendingRejectOrderId: null,
    detailOrderId: null,
    feeDrafts: {},
    lastOrdersSig: '',
  };

  const els = {
    adminSidebar: document.getElementById('adminSidebar'),
    mobileMenuBtn: document.getElementById('mobileMenuBtn'),
    sidebarClock: document.getElementById('sidebarClock'),
    topbarHoursBadge: document.getElementById('topbarHoursBadge'),
    soundToggleBtn: document.getElementById('soundToggleBtn'),
    audioUnlockBanner: document.getElementById('audioUnlockBanner'),
    refreshBtn: document.getElementById('refreshBtn'),
    logoutBtn: document.getElementById('logoutBtn'),
    kpiPending: document.getElementById('kpiPending'),
    kpiTotalToday: document.getElementById('kpiTotalToday'),
    kpiCompletedToday: document.getElementById('kpiCompletedToday'),
    kpiRevenueToday: document.getElementById('kpiRevenueToday'),
    activeQueuePanel: document.getElementById('activeQueuePanel'),
    activeQueueCount: document.getElementById('activeQueueCount'),
    activeQueueList: document.getElementById('activeQueueList'),
    ordersPanel: document.getElementById('ordersPanel'),
    ordersTableTitle: document.getElementById('ordersTableTitle'),
    ordersTableCount: document.getElementById('ordersTableCount'),
    orderSearchInput: document.getElementById('orderSearchInput'),
    paymentFilterSelect: document.getElementById('paymentFilterSelect'),
    dateFilterSelect: document.getElementById('dateFilterSelect'),
    exportCsvBtn: document.getElementById('exportCsvBtn'),
    ordersTableBody: document.getElementById('ordersTableBody'),
    ordersPagination: document.getElementById('ordersPagination'),
    menuPanel: document.getElementById('menuPanel'),
    settingsPanel: document.getElementById('settingsPanel'),
    hoursForm: document.getElementById('hoursForm'),
    hoursModeSelect: document.getElementById('hoursModeSelect'),
    hoursOpenTime: document.getElementById('hoursOpenTime'),
    hoursCloseTime: document.getElementById('hoursCloseTime'),
    customOpenWrap: document.getElementById('customOpenWrap'),
    customCloseWrap: document.getElementById('customCloseWrap'),
    hoursOverrideSelect: document.getElementById('hoursOverrideSelect'),
    settingsTiktokUrl: document.getElementById('settingsTiktokUrl'),
    settingsInstagramUrl: document.getElementById('settingsInstagramUrl'),
    hoursPreviewText: document.getElementById('hoursPreviewText'),
    hoursStatusSummary: document.getElementById('hoursStatusSummary'),
    hoursSaveStatus: document.getElementById('hoursSaveStatus'),
    saveHoursBtn: document.getElementById('saveHoursBtn'),
    adminMenuSearch: document.getElementById('adminMenuSearch'),
    adminMenuTableBody: document.getElementById('adminMenuTableBody'),
    addMenuItemBtn: document.getElementById('addMenuItemBtn'),
    orderDetailModal: document.getElementById('orderDetailModal'),
    detailTitle: document.getElementById('detailTitle'),
    detailTimestamp: document.getElementById('detailTimestamp'),
    detailStatusPill: document.getElementById('detailStatusPill'),
    detailBody: document.getElementById('detailBody'),
    closeDetailBtn: document.getElementById('closeDetailBtn'),
    rejectModal: document.getElementById('rejectModal'),
    rejectOrderCode: document.getElementById('rejectOrderCode'),
    rejectCustomReason: document.getElementById('rejectCustomReason'),
    cancelRejectBtn: document.getElementById('cancelRejectBtn'),
    confirmRejectBtn: document.getElementById('confirmRejectBtn'),
    menuModal: document.getElementById('menuModal'),
    menuModalTitle: document.getElementById('menuModalTitle'),
    menuModalError: document.getElementById('menuModalError'),
    menuItemForm: document.getElementById('menuItemForm'),
    editItemId: document.getElementById('editItemId'),
    itemNameInput: document.getElementById('itemNameInput'),
    itemCategoryInput: document.getElementById('itemCategoryInput'),
    itemPriceInput: document.getElementById('itemPriceInput'),
    itemDiscountPct: document.getElementById('itemDiscountPct'),
    itemDiscountStart: document.getElementById('itemDiscountStart'),
    itemDiscountEnd: document.getElementById('itemDiscountEnd'),
    itemDescInput: document.getElementById('itemDescInput'),
    itemImgFile: document.getElementById('itemImgFile'),
    itemImgPreview: document.getElementById('itemImgPreview'),
    itemImgHint: document.getElementById('itemImgHint'),
    itemImgCurrentUrl: document.getElementById('itemImgCurrentUrl'),
    itemAvailInput: document.getElementById('itemAvailInput'),
    cancelMenuModalBtn: document.getElementById('cancelMenuModalBtn'),
    menuSaveBtn: document.getElementById('menuSaveBtn'),
    printTicketRoot: document.getElementById('printTicketRoot'),
  };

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

  function formatEtbDecimal(amount) {
    return `ETB ${Number(amount || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  function parseDate(iso) {
    if (!iso) return new Date();
    return new Date(iso.includes('T') ? iso : iso.replace(' ', 'T') + 'Z');
  }

  function formatAddisDateLines(iso) {
    const d = parseDate(iso);
    const eat = new Date(d.getTime() + 3 * 60 * 60 * 1000);
    const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
    const day = String(eat.getUTCDate()).padStart(2, '0');
    const mon = months[eat.getUTCMonth()];
    const year = eat.getUTCFullYear();
    const h24 = eat.getUTCHours();
    const min = String(eat.getUTCMinutes()).padStart(2, '0');
    const ampm = h24 >= 12 ? 'PM' : 'AM';
    const h12 = String(h24 % 12 || 12).padStart(2, '0');
    return {
      dateLine: `${day} ${mon} ${year}`,
      timeLine: `${h12}:${min} ${ampm}`,
      eatDateKey: `${year}-${String(eat.getUTCMonth() + 1).padStart(2, '0')}-${day}`,
    };
  }

  function updateSidebarClock() {
    const now = new Date(Date.now() + 3 * 60 * 60 * 1000);
    const hh = String(now.getUTCHours()).padStart(2, '0');
    const mm = String(now.getUTCMinutes()).padStart(2, '0');
    els.sidebarClock.textContent = `${hh}:${mm} EAT (${toEthiopianTime(`${hh}:${mm}`)})`;
  }

  // ==================== AUDIO CHIME ALERT (NEW ORDERS ONLY) ====================
  function ensureAudioOutput() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!state.audioCtx) {
      state.audioCtx = new AudioCtx();
    }
    if (!state.audioMasterGain) {
      const compressor = state.audioCtx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-10, state.audioCtx.currentTime);
      compressor.knee.setValueAtTime(6, state.audioCtx.currentTime);
      compressor.ratio.setValueAtTime(12, state.audioCtx.currentTime);
      compressor.attack.setValueAtTime(0.002, state.audioCtx.currentTime);
      compressor.release.setValueAtTime(0.15, state.audioCtx.currentTime);

      const masterGain = state.audioCtx.createGain();
      masterGain.gain.setValueAtTime(1.0, state.audioCtx.currentTime);

      compressor.connect(masterGain);
      masterGain.connect(state.audioCtx.destination);
      state.audioMasterGain = compressor;
    }
    return state.audioCtx;
  }

  function syncSoundButtonUi() {
    if (state.soundEnabled) {
      els.soundToggleBtn.classList.add('enabled');
      els.soundToggleBtn.setAttribute('aria-pressed', 'true');
      els.soundToggleBtn.textContent = '🔊 Sound Alerts ON';
    } else {
      els.soundToggleBtn.classList.remove('enabled', 'ringing');
      els.soundToggleBtn.setAttribute('aria-pressed', 'false');
      els.soundToggleBtn.textContent = '🔔 Enable Sound Alerts';
    }
    if (els.audioUnlockBanner) {
      els.audioUnlockBanner.classList.toggle('hidden', !state.soundEnabled || state.audioUnlocked);
    }
  }

  function unlockAudioOnGesture() {
    const ctx = ensureAudioOutput();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    // Play a 1-sample silent buffer so iOS/Android browsers allow future new-order alerts
    try {
      const silentBuffer = ctx.createBuffer(1, 1, 22050);
      const src = ctx.createBufferSource();
      src.buffer = silentBuffer;
      src.connect(ctx.destination);
      src.start(0);
    } catch {
      // Ignore if not supported
    }
    state.audioUnlocked = true;
    syncSoundButtonUi();
  }

  function handleFirstGestureUnlock() {
    if (!state.soundEnabled || state.audioUnlocked) return;
    unlockAudioOnGesture();
    detachGestureUnlockListeners();
  }

  function attachGestureUnlockListeners() {
    document.addEventListener('pointerdown', handleFirstGestureUnlock, { capture: true, passive: true });
    document.addEventListener('touchstart', handleFirstGestureUnlock, { capture: true, passive: true });
    document.addEventListener('click', handleFirstGestureUnlock, { capture: true, passive: true });
    document.addEventListener('keydown', handleFirstGestureUnlock, { capture: true, passive: true });
  }

  function detachGestureUnlockListeners() {
    document.removeEventListener('pointerdown', handleFirstGestureUnlock, true);
    document.removeEventListener('touchstart', handleFirstGestureUnlock, true);
    document.removeEventListener('click', handleFirstGestureUnlock, true);
    document.removeEventListener('keydown', handleFirstGestureUnlock, true);
  }

  function initPersistedSoundState() {
    if (state.soundEnabled) {
      const ctx = ensureAudioOutput();
      state.audioUnlocked = Boolean(ctx && ctx.state === 'running');
      if (!state.audioUnlocked) {
        attachGestureUnlockListeners();
      }
    }
    syncSoundButtonUi();
  }

  function playKitchenChime() {
    if (!state.soundEnabled) return;
    const ctx = ensureAudioOutput();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const outputNode = state.audioMasterGain || ctx.destination;
    const now = ctx.currentTime;
    // Two crisp, high-gain kitchen bell bursts so alerts cut through busy kitchen noise
    const notes = [
      { freq: 1046.5, offset: 0.0, dur: 0.24 },
      { freq: 1318.51, offset: 0.14, dur: 0.24 },
      { freq: 1567.98, offset: 0.28, dur: 0.32 },
      { freq: 1046.5, offset: 0.62, dur: 0.24 },
      { freq: 1318.51, offset: 0.76, dur: 0.24 },
      { freq: 2093.0, offset: 0.9, dur: 0.42 },
    ];

    notes.forEach(({ freq, offset, dur }) => {
      const start = now + offset;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(1.6, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
      gain.connect(outputNode);

      const primaryOsc = ctx.createOscillator();
      primaryOsc.type = 'triangle';
      primaryOsc.frequency.setValueAtTime(freq, start);
      primaryOsc.connect(gain);
      primaryOsc.start(start);
      primaryOsc.stop(start + dur + 0.02);

      const harmonicOsc = ctx.createOscillator();
      harmonicOsc.type = 'square';
      harmonicOsc.frequency.setValueAtTime(freq * 2, start);
      const harmonicGain = ctx.createGain();
      harmonicGain.gain.setValueAtTime(0.35, start);
      harmonicOsc.connect(harmonicGain);
      harmonicGain.connect(gain);
      harmonicOsc.start(start);
      harmonicOsc.stop(start + dur + 0.02);
    });
  }

  function triggerNewOrderAlert() {
    if (!state.soundEnabled) return;
    playKitchenChime();
    els.soundToggleBtn.classList.add('ringing');
    if (state.soundRingTimer) clearTimeout(state.soundRingTimer);
    state.soundRingTimer = setTimeout(() => {
      els.soundToggleBtn.classList.remove('ringing');
      state.soundRingTimer = null;
    }, 3500);
  }

  if (els.audioUnlockBanner) {
    els.audioUnlockBanner.addEventListener('click', () => {
      unlockAudioOnGesture();
      detachGestureUnlockListeners();
    });
  }

  els.soundToggleBtn.addEventListener('click', () => {
    if (!state.soundEnabled) {
      state.soundEnabled = true;
      saveSoundPreference(true);
      unlockAudioOnGesture();
      detachGestureUnlockListeners();
    } else {
      state.soundEnabled = false;
      saveSoundPreference(false);
      detachGestureUnlockListeners();
      if (state.soundRingTimer) {
        clearTimeout(state.soundRingTimer);
        state.soundRingTimer = null;
      }
      syncSoundButtonUi();
    }
  });

  initPersistedSoundState();

  // ==================== WORKING HOURS ====================
  function toEthiopianTime(hhmm) {
    const m = String(hhmm || '').match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return '';
    const hour24 = Number(m[1]) % 24;
    const ethHour = ((hour24 - 6 + 12) % 12) || 12;
    return `${ethHour}:${m[2]} LT`;
  }

  function formatHoursPreview() {
    const mode = els.hoursModeSelect.value;
    const isCustom = mode === 'CUSTOM';
    els.customOpenWrap.style.opacity = isCustom ? '1' : '0.5';
    els.customCloseWrap.style.opacity = isCustom ? '1' : '0.5';
    els.hoursOpenTime.disabled = !isCustom;
    els.hoursCloseTime.disabled = !isCustom;

    if (!isCustom) {
      els.hoursPreviewText.textContent = 'Schedule: Open 24 Hours (24/7) — Africa/Addis_Ababa (EAT)';
    } else {
      const o = els.hoursOpenTime.value || '09:00';
      const c = els.hoursCloseTime.value || '21:00';
      els.hoursPreviewText.textContent = `Custom Hours (EAT): ${o}–${c} (${toEthiopianTime(o)}–${toEthiopianTime(c)})`;
    }
  }

  function renderStoreHours() {
    const st = state.storeStatus || {};
    const cfg = state.settings || {};
    els.hoursModeSelect.value = cfg.hours_mode || 'OPEN_24_7';
    els.hoursOpenTime.value = cfg.open_time || '09:00';
    els.hoursCloseTime.value = cfg.close_time || '21:00';
    els.hoursOverrideSelect.value = cfg.override_mode || 'AUTO';
    els.settingsTiktokUrl.value = cfg.tiktok_url || '';
    els.settingsInstagramUrl.value = cfg.instagram_url || '';
    formatHoursPreview();

    const open = st.is_open !== false;
    els.topbarHoursBadge.className = `hours-pill ${open ? 'open' : 'closed'}`;
    els.topbarHoursBadge.textContent = open
      ? st.hours_mode === 'OPEN_24_7' && st.override_mode !== 'FORCE_OPEN'
        ? '🟢 Open 24/7'
        : '🟢 Store Open'
      : '🔴 Store Closed';

    els.hoursStatusSummary.textContent = open
      ? `Currently OPEN for ordering · ${st.display_hours || 'Open 24 Hours'} · Addis Ababa: ${st.current_eat_time || ''}`
      : `Currently CLOSED · ${st.display_hours || ''} · Addis Ababa: ${st.current_eat_time || ''}`;
  }

  // ==================== FILTERING & RENDERING ====================
  function getFilteredOrders() {
    const q = state.orderSearch.trim().toLowerCase();
    const todayKey = formatAddisDateLines(new Date().toISOString()).eatDateKey;
    const sevenDaysAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;

    return state.orders.filter((o) => {
      if (state.activeNav !== 'ALL' && o.status !== state.activeNav) return false;
      if (state.paymentFilter !== 'ALL' && o.payment_method !== state.paymentFilter) return false;

      if (state.dateFilter === 'TODAY') {
        if (formatAddisDateLines(o.created_at).eatDateKey !== todayKey) return false;
      } else if (state.dateFilter === 'LAST7') {
        if (parseDate(o.created_at).getTime() < sevenDaysAgoMs) return false;
      }

      if (q) {
        const hay = `${o.id} ${o.short_code} ${o.uuid} ${o.customer_name} ${o.customer_phone} ${o.zone_name}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    }).sort((a, b) => Number(b.id) - Number(a.id));
  }

  function renderSummary() {
    const counts = {
      ALL: state.orders.length,
      PENDING: 0,
      PREPARING: 0,
      READY: 0,
      COMPLETED: 0,
      REJECTED: 0,
    };
    for (const o of state.orders) {
      if (counts[o.status] !== undefined) counts[o.status] += 1;
    }

    for (const key of Object.keys(counts)) {
      const el = document.getElementById(`cnt${key}`);
      if (el) el.textContent = counts[key];
    }

    els.kpiPending.textContent = counts.PENDING;
    els.kpiTotalToday.textContent = state.summary.totalOrdersToday ?? 0;
    els.kpiCompletedToday.textContent = state.summary.completedOrdersToday ?? 0;
    els.kpiRevenueToday.textContent = formatEtb(state.summary.grossActiveRevenueEtb ?? 0);
  }

  function statusDisplayLabel(status) {
    const map = {
      PENDING: 'Pending',
      PREPARING: 'Preparing',
      READY: 'Ready',
      COMPLETED: 'Completed',
      REJECTED: 'Rejected',
    };
    return map[status] || status;
  }

  function nextStatusTarget(order) {
    if (order.status === 'PENDING') return { status: 'PREPARING', title: 'Accept & Move to Preparing' };
    if (order.status === 'PREPARING') return { status: 'READY', title: 'Mark Ready / Out for Delivery' };
    if (order.status === 'READY') return { status: 'COMPLETED', title: 'Mark Completed' };
    return null;
  }

  function renderActiveQueue() {
    if (!els.activeQueuePanel || !els.activeQueueList) return;
    // Hide the prioritized queue strip only when already inside the dedicated Pending tab
    if (state.activeNav === 'PENDING') {
      els.activeQueuePanel.classList.add('hidden');
      return;
    }
    els.activeQueuePanel.classList.remove('hidden');

    const priorityWeight = { PENDING: 0, PREPARING: 1, READY: 2 };
    const activeOrders = state.orders
      .filter((o) => priorityWeight[o.status] !== undefined)
      .sort((a, b) => {
        const pwDiff = priorityWeight[a.status] - priorityWeight[b.status];
        return pwDiff !== 0 ? pwDiff : Number(b.id) - Number(a.id);
      });

    els.activeQueueCount.textContent = activeOrders.length;

    if (activeOrders.length === 0) {
      els.activeQueueList.innerHTML =
        '<div class="active-queue-empty">No incoming or active orders right now. New orders appear here first automatically.</div>';
      return;
    }

    els.activeQueueList.innerHTML = activeOrders
      .map((order) => {
        const dt = formatAddisDateLines(order.created_at);
        const itemsSummary = (order.items || []).map((i) => `${i.quantity}× ${i.item_name}`).join(', ');
        const zoneLine =
          order.order_type === 'DELIVERY'
            ? `${order.zone_name}${order.landmark ? ` · ${order.landmark}` : ''}`
            : 'Takeaway Pickup';
        const displayId = order.short_code || String(order.id);
        const nextAction = nextStatusTarget(order);
        const cardMod =
          order.status === 'PENDING' ? 'queue-pending' : order.status === 'READY' ? 'queue-ready' : '';
        const primaryBtnLabel =
          order.status === 'PENDING'
            ? '✓ Accept'
            : order.status === 'PREPARING'
            ? '🛵 Mark Ready'
            : '✅ Complete';

        return `
          <article class="queue-order-card ${cardMod}">
            <div class="queue-card-top">
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                <button type="button" class="order-id-link" data-view-order="${order.id}">#${escapeHtml(displayId)}</button>
                <span class="status-pill status-${escapeHtml(order.status)}">${escapeHtml(statusDisplayLabel(order.status))}</span>
              </div>
              <strong style="font-size:0.86rem;color:var(--ad-green);">${escapeHtml(formatEtbDecimal(order.grand_total_etb))}</strong>
            </div>
            <div class="queue-card-cust">
              ${escapeHtml(order.customer_name)}
              <a href="tel:${escapeHtml(order.customer_phone)}">📞 ${escapeHtml(order.customer_phone)}</a>
            </div>
            <div class="queue-card-items">
              ${escapeHtml(itemsSummary)}
              ${order.order_notes ? `<span class="note-chip">📝 Note</span>` : ''}
            </div>
            <div class="queue-card-meta">
              <span>${escapeHtml(zoneLine)}</span>
              <span>${escapeHtml(dt.timeLine)}</span>
            </div>
            <div class="queue-card-actions">
              ${
                nextAction
                  ? `<button type="button" class="btn ${order.status === 'PENDING' ? 'btn-success' : 'btn-primary'} btn-sm" data-advance-row="${order.id}">${primaryBtnLabel}</button>`
                  : ''
              }
              <button type="button" class="btn btn-ghost btn-sm" data-view-order="${order.id}">👁 Details</button>
              ${
                order.status === 'PENDING' || order.status === 'PREPARING'
                  ? `<button type="button" class="btn btn-danger btn-sm" data-reject="${order.id}">✕ Reject</button>`
                  : ''
              }
              <button type="button" class="btn btn-ghost btn-sm" data-print="${order.id}" title="Print 80mm Receipt">🖨</button>
            </div>
          </article>
        `;
      })
      .join('');
  }

  function renderActiveView() {
    renderActiveQueue();
    const isMenu = state.activeNav === 'MENU';
    const isSettings = state.activeNav === 'SETTINGS';
    const isOrders = !isMenu && !isSettings;

    els.ordersPanel.classList.toggle('hidden', !isOrders);
    els.menuPanel.classList.toggle('hidden', !isMenu);
    els.settingsPanel.classList.toggle('hidden', !isSettings);

    if (isMenu) {
      renderAdminMenu();
      return;
    }
    if (isSettings) {
      renderStoreHours();
      return;
    }

    const titles = {
      ALL: 'All Orders',
      PENDING: 'New (Pending) Orders',
      PREPARING: 'Preparing Orders',
      READY: 'Ready / Out for Delivery',
      COMPLETED: 'Completed Orders',
      REJECTED: 'Rejected Orders',
    };
    const filtered = getFilteredOrders();
    els.ordersTableTitle.textContent = titles[state.activeNav] || 'Orders';
    els.ordersTableCount.textContent = filtered.length;

    if (filtered.length === 0) {
      els.ordersTableBody.innerHTML = `
        <tr>
          <td colspan="8" class="orders-empty-cell" style="text-align:center;padding:42px 16px;color:var(--ad-muted);">
            No orders match the current filter.
          </td>
        </tr>
      `;
      els.ordersPagination.innerHTML = '';
      els.ordersPagination.classList.add('hidden');
      return;
    }
    els.ordersPagination.classList.remove('hidden');

    const totalPages = Math.max(1, Math.ceil(filtered.length / state.pageSize));
    if (state.page > totalPages) state.page = totalPages;
    if (state.page < 1) state.page = 1;
    const startIdx = (state.page - 1) * state.pageSize;
    const pageRows = filtered.slice(startIdx, startIdx + state.pageSize);

    els.ordersTableBody.innerHTML = pageRows
      .map((order, index) => {
        const dt = formatAddisDateLines(order.created_at);
        const itemsSummary = (order.items || []).map((i) => `${i.quantity}× ${i.item_name}`).join(', ');
        const zoneLine =
          order.order_type === 'DELIVERY'
            ? `${order.zone_name}${order.landmark ? ` · ${order.landmark}` : ''}`
            : 'Takeaway Pickup';
        const isPaid = order.payment_method === 'TELEBIRR_TRANSFER';
        const deliveryLabel = order.order_type === 'DELIVERY' ? 'Home Delivery' : 'Takeaway';
        const nextAction = nextStatusTarget(order);
        const displayId = order.short_code || String(order.id);

        return `
          <tr>
            <td class="cell-sl">${startIdx + index + 1}</td>
            <td class="cell-id">
              <button type="button" class="order-id-link" data-view-order="${order.id}">${escapeHtml(displayId)}</button>
            </td>
            <td class="cell-date">
              <div class="cell-primary">${escapeHtml(dt.dateLine)}</div>
              <div class="cell-secondary">${escapeHtml(dt.timeLine)}</div>
            </td>
            <td class="cell-customer">
              <div class="cell-primary">${escapeHtml(order.customer_name)}</div>
              <div class="cell-secondary"><a href="tel:${escapeHtml(order.customer_phone)}" style="color:inherit;">${escapeHtml(order.customer_phone)}</a></div>
            </td>
            <td class="cell-items">
              <div class="cell-primary items-summary-text" title="${escapeHtml(itemsSummary)}">
                ${escapeHtml(itemsSummary)}
              </div>
              <div class="cell-secondary">
                ${escapeHtml(zoneLine)}
                ${order.order_notes ? `<span class="note-chip" title="${escapeHtml(order.order_notes)}">📝 Note</span>` : ''}
              </div>
            </td>
            <td class="cell-total">
              <div class="cell-primary">${escapeHtml(formatEtbDecimal(order.grand_total_etb))}</div>
              <div class="${isPaid ? 'pay-status-paid' : 'pay-status-unpaid'}">
                ${isPaid ? 'Paid · Telebirr/Transfer' : 'Unpaid / Cash'}
              </div>
            </td>
            <td class="cell-status">
              <span class="status-pill status-${escapeHtml(order.status)}">${escapeHtml(statusDisplayLabel(order.status))}</span>
              <div class="cell-secondary">${escapeHtml(deliveryLabel)}</div>
            </td>
            <td class="cell-actions">
              <div class="action-icons">
                <button type="button" class="icon-btn" data-view-order="${order.id}" title="View Order Details" aria-label="View Order Details">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                </button>
                <button type="button" class="icon-btn" data-print="${order.id}" title="Print 80mm Receipt" aria-label="Print Receipt">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>
                </button>
                <button type="button" class="icon-btn advance" ${nextAction ? `data-advance-row="${order.id}" title="${escapeHtml(nextAction.title)}"` : 'disabled title="No further transition"'} aria-label="Advance Order">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><polyline points="20 6 9 17 4 12"/></svg>
                </button>
              </div>
            </td>
          </tr>
        `;
      })
      .join('');

    renderPagination(totalPages);
  }

  function renderPagination(totalPages) {
    const pages = [];
    for (let p = 1; p <= totalPages; p++) {
      if (p === 1 || p === totalPages || Math.abs(p - state.page) <= 1) {
        pages.push(p);
      } else if (pages[pages.length - 1] !== '...') {
        pages.push('...');
      }
    }

    els.ordersPagination.innerHTML = `
      <div class="page-buttons">
        <button type="button" class="page-btn" data-page="${state.page - 1}" ${state.page <= 1 ? 'disabled' : ''}>‹ Prev</button>
        ${pages
          .map((p) =>
            p === '...'
              ? `<span style="padding:0 4px;">…</span>`
              : `<button type="button" class="page-btn ${p === state.page ? 'active' : ''}" data-page="${p}">${p}</button>`
          )
          .join('')}
        <button type="button" class="page-btn" data-page="${state.page + 1}" ${state.page >= totalPages ? 'disabled' : ''}>Next ›</button>
      </div>
    `;
  }

  // ==================== ORDER DETAILS MODAL ====================
  function openOrderDetails(orderId) {
    const order = state.orders.find((o) => Number(o.id) === Number(orderId));
    if (!order) return;
    state.detailOrderId = order.id;

    const dt = formatAddisDateLines(order.created_at);
    const isPending = order.status === 'PENDING';
    const isDelivery = order.order_type === 'DELIVERY';
    const draftFee = state.feeDrafts[order.id];
    const shownFee = draftFee !== undefined ? draftFee : order.delivery_fee_etb;
    const previewGrand = order.subtotal_etb + (isDelivery ? Math.max(0, Math.round(Number(shownFee || 0))) : 0);

    els.detailTitle.textContent = `Order ${order.short_code}`;
    els.detailTimestamp.textContent = `${dt.dateLine} · ${dt.timeLine} (EAT) · ${order.uuid}`;
    els.detailStatusPill.className = `status-pill status-${order.status}`;
    els.detailStatusPill.textContent = statusDisplayLabel(order.status);

    let actionButtonsHtml = '';
    if (isPending) {
      actionButtonsHtml = `
        <button class="btn btn-success" type="button" data-accept="${order.id}">✓ Accept &amp; Mark Preparing</button>
        <button class="btn btn-danger" type="button" data-reject="${order.id}">✕ Reject Order</button>
      `;
    } else if (order.status === 'PREPARING') {
      actionButtonsHtml = `
        <button class="btn btn-blue" type="button" data-status="${order.id}" data-next="READY">🛵 Mark Ready / Out for Delivery</button>
        <button class="btn btn-danger" type="button" data-reject="${order.id}">✕ Reject Order</button>
      `;
    } else if (order.status === 'READY') {
      actionButtonsHtml = `
        <button class="btn btn-primary" type="button" data-status="${order.id}" data-next="COMPLETED">✅ Complete Order</button>
      `;
    }
    actionButtonsHtml += `<button class="btn btn-ghost" type="button" data-print="${order.id}">🖨 Print Receipt</button>`;

    els.detailBody.innerHTML = `
      <div class="detail-grid">
        <div>
          <div style="font-size:0.74rem;color:var(--ad-muted);font-weight:700;">CUSTOMER</div>
          <div><strong>${escapeHtml(order.customer_name)}</strong></div>
          <div><a href="tel:${escapeHtml(order.customer_phone)}" style="color:#1d4ed8;font-weight:700;">📞 ${escapeHtml(order.customer_phone)}</a></div>
        </div>
        <div>
          <div style="font-size:0.74rem;color:var(--ad-muted);font-weight:700;">ORDER TYPE &amp; ZONE</div>
          <div><strong>${isDelivery ? 'Home Delivery' : 'Takeaway'}</strong></div>
          <div>${escapeHtml(order.zone_name)}</div>
          ${isDelivery && order.landmark ? `<div style="color:var(--ad-muted);">${escapeHtml(order.landmark)}</div>` : ''}
        </div>
        <div>
          <div style="font-size:0.74rem;color:var(--ad-muted);font-weight:700;">PAYMENT</div>
          <div><strong>${order.payment_method === 'TELEBIRR_TRANSFER' ? 'Telebirr / Bank Transfer' : 'Cash on Delivery'}</strong></div>
          <div class="${order.payment_method === 'TELEBIRR_TRANSFER' ? 'pay-status-paid' : 'pay-status-unpaid'}">
            ${order.payment_method === 'TELEBIRR_TRANSFER' ? 'Paid / Transfer' : 'Unpaid / Cash'}
          </div>
        </div>
      </div>

      ${order.order_notes ? `<div style="background:#fffbeb;border:1px solid #fde68a;color:#92400e;border-radius:10px;padding:10px 12px;font-size:0.86rem;font-weight:600;">📝 Customer Note: ${escapeHtml(order.order_notes)}</div>` : ''}
      ${order.status === 'REJECTED' && order.rejection_reason ? `<div style="background:var(--ad-red-bg);border:1px solid #fca5a5;color:var(--ad-red);border-radius:10px;padding:10px 12px;font-size:0.86rem;font-weight:700;">❌ Rejection Reason: ${escapeHtml(order.rejection_reason)}</div>` : ''}
      ${
        order.payment_proof_url
          ? `<div style="border:1px solid var(--ad-border);border-radius:10px;padding:10px;">
              <div style="font-size:0.78rem;font-weight:700;color:var(--ad-muted);margin-bottom:6px;">PAYMENT PROOF SCREENSHOT</div>
              <img src="${escapeHtml(order.payment_proof_url)}" alt="Payment Proof" style="max-width:100%;max-height:220px;border-radius:8px;object-fit:contain;" />
            </div>`
          : ''
      }

      <table class="detail-items-table">
        <thead>
          <tr><th>Dish</th><th>Qty</th><th>Unit Price</th><th>Line Total</th></tr>
        </thead>
        <tbody>
          ${(order.items || [])
            .map(
              (item) => `
            <tr>
              <td><strong>${escapeHtml(item.item_name)}</strong></td>
              <td>×${item.quantity}</td>
              <td>${formatEtb(item.unit_price_etb)}</td>
              <td><strong>${formatEtb(item.line_total_etb)}</strong></td>
            </tr>
          `
            )
            .join('')}
        </tbody>
      </table>

      <div style="background:#f6f3eb;border-radius:12px;padding:12px;display:flex;flex-direction:column;gap:6px;font-size:0.88rem;">
        <div class="fee-edit-row">
          <span>Food Subtotal</span>
          <strong>${formatEtb(order.subtotal_etb)}</strong>
        </div>
        <div class="fee-edit-row">
          <span>Delivery Fee (ETB)</span>
          ${
            isPending && isDelivery
              ? `<input class="fee-input" type="number" min="0" value="${escapeHtml(shownFee)}" data-fee-input="${order.id}" />`
              : `<strong>${formatEtb(order.delivery_fee_etb)}</strong>`
          }
        </div>
        <div class="fee-edit-row" style="font-size:1rem;font-weight:800;color:var(--ad-green);border-top:1px solid #dfd6c3;padding-top:6px;">
          <span>Grand Total</span>
          <span data-grand-total="${order.id}">${formatEtbDecimal(previewGrand)}</span>
        </div>
      </div>

      <div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end;">
        ${actionButtonsHtml}
      </div>
    `;

    els.orderDetailModal.classList.remove('hidden');
  }

  // ==================== MENU TABLE ====================
  function renderDiscountCell(item) {
    const status = item.discount_status || 'NONE';
    const pct = Number(item.discount_percent || 0);
    if (status === 'NONE' || pct <= 0) {
      return '<span class="disc-badge none">—</span>';
    }
    if (status === 'ACTIVE') {
      return `<span class="disc-badge active">-${pct}% · ${escapeHtml(item.discount_label || 'Active')}</span>`;
    }
    if (status === 'SCHEDULED') {
      return `<span class="disc-badge scheduled">-${pct}% · ${escapeHtml(item.discount_label || 'Scheduled')}</span>`;
    }
    return `<span class="disc-badge expired">-${pct}% · Expired</span>`;
  }

  function renderAdminMenu() {
    const q = state.menuSearch.trim().toLowerCase();
    const rows = state.menu.filter(
      (m) => !q || m.name.toLowerCase().includes(q) || m.category.toLowerCase().includes(q)
    );
    els.adminMenuTableBody.innerHTML = rows
      .map(
        (item) => `
      <tr>
        <td>
          <div style="display:flex;align-items:center;gap:10px;">
            <img src="${escapeHtml(item.image_url || '/images/diamond-logo.jpg')}" alt="${escapeHtml(item.name)}" style="width:44px;height:44px;object-fit:cover;border-radius:8px;border:1px solid var(--ad-border);flex-shrink:0;" onerror="this.src='/images/diamond-logo.jpg'" />
            <div>
              <strong>${escapeHtml(item.name)}</strong>
              <div style="font-size:0.78rem;color:var(--ad-muted);max-width:300px;">${escapeHtml(item.description)}</div>
            </div>
          </div>
        </td>
        <td>${escapeHtml(item.category)}</td>
        <td>
          ${
            item.discount_active
              ? `<div style="text-decoration:line-through;font-size:0.76rem;color:var(--ad-muted);">${formatEtb(item.price_etb)}</div>
                 <strong style="color:#15803d;">${formatEtb(item.effective_price_etb)}</strong>`
              : `<strong>${formatEtb(item.price_etb)}</strong>`
          }
        </td>
        <td>${renderDiscountCell(item)}</td>
        <td style="white-space:nowrap;">
          <button
            type="button"
            class="stock-pill ${item.is_available ? 'on' : 'off'}"
            data-toggle-stock="${item.id}"
            role="switch"
            aria-checked="${item.is_available ? 'true' : 'false'}"
            aria-label="${escapeHtml(item.name)}: ${item.is_available ? 'ON (In Stock)' : 'OFF (Sold Out)'}"
            title="${item.is_available ? 'ON · In Stock (tap to turn OFF)' : 'OFF · Sold Out (tap to turn ON)'}"
          >
            <span>${item.is_available ? 'ON' : 'OFF'}</span>
            <span class="stock-pill-knob" aria-hidden="true"></span>
          </button>
        </td>
        <td style="white-space:nowrap;">
          <button type="button" class="btn btn-ghost" data-edit-item="${item.id}" style="padding:6px 10px;font-size:0.8rem;">Edit</button>
        </td>
      </tr>
    `
      )
      .join('');
  }

  // ==================== CSV EXPORT ====================
  function exportFilteredOrdersCsv() {
    const filtered = getFilteredOrders();
    const headers = ['SL', 'Order ID', 'Date (EAT)', 'Time (EAT)', 'Customer Name', 'Phone', 'Order Type', 'Zone', 'Landmark', 'Items', 'Payment Method', 'Subtotal (ETB)', 'Delivery Fee (ETB)', 'Grand Total (ETB)', 'Status', 'Notes'];
    const csvCell = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;

    const lines = [headers.map(csvCell).join(',')];
    filtered.forEach((o, i) => {
      const dt = formatAddisDateLines(o.created_at);
      const itemsStr = (o.items || []).map((it) => `${it.quantity}x ${it.item_name}`).join('; ');
      lines.push(
        [
          i + 1,
          o.short_code,
          dt.dateLine,
          dt.timeLine,
          o.customer_name,
          o.customer_phone,
          o.order_type,
          o.zone_name,
          o.landmark,
          itemsStr,
          o.payment_method,
          o.subtotal_etb,
          o.delivery_fee_etb,
          o.grand_total_etb,
          o.status,
          o.order_notes,
        ]
          .map(csvCell)
          .join(',')
      );
    });

    const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `diamond-table-orders-${state.activeNav.toLowerCase()}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  // ==================== 80mm THERMAL RECEIPT PRINT ====================
  function printKitchenTicket(orderId) {
    const order = state.orders.find((o) => Number(o.id) === Number(orderId));
    if (!order) return;
    const draftFee = state.feeDrafts[order.id];
    const fee = draftFee !== undefined ? Math.max(0, Math.round(Number(draftFee || 0))) : order.delivery_fee_etb;
    const grandTotal = order.subtotal_etb + (order.order_type === 'TAKEAWAY' ? 0 : fee);

    els.printTicketRoot.innerHTML = `
      <div class="ticket-center">
        <div style="font-size:16px;font-weight:bold;">DIAMOND TABLE</div>
        <div>Hayahulet, in front of Tesheab Mall</div>
        <div>Tel: 0911789468 / 0973103721</div>
      </div>
      <div class="ticket-divider"></div>
      <div><strong>ORDER:</strong> ${escapeHtml(order.short_code)} (${escapeHtml(order.order_type)})</div>
      <div><strong>TIME:</strong> ${escapeHtml(parseDate(order.created_at).toLocaleString())}</div>
      <div><strong>CUST:</strong> ${escapeHtml(order.customer_name)}</div>
      <div><strong>TEL:</strong> ${escapeHtml(order.customer_phone)}</div>
      <div><strong>ZONE:</strong> ${escapeHtml(order.zone_name)}</div>
      ${order.landmark ? `<div><strong>ADDR:</strong> ${escapeHtml(order.landmark)}</div>` : ''}
      <div><strong>PAY:</strong> ${escapeHtml(order.payment_method)}</div>
      <div class="ticket-divider"></div>
      ${(order.items || [])
        .map(
          (it) => `
        <div class="ticket-row">
          <span>${it.quantity}x ${escapeHtml(it.item_name)}</span>
          <span>${it.line_total_etb} ETB</span>
        </div>
      `
        )
        .join('')}
      ${order.order_notes ? `<div class="ticket-divider"></div><div><strong>NOTE:</strong> ${escapeHtml(order.order_notes)}</div>` : ''}
      <div class="ticket-divider"></div>
      <div class="ticket-row"><span>Subtotal:</span><span>${order.subtotal_etb} ETB</span></div>
      <div class="ticket-row"><span>Delivery:</span><span>${order.order_type === 'TAKEAWAY' ? 0 : fee} ETB</span></div>
      <div class="ticket-row" style="font-size:14px;font-weight:bold;"><span>TOTAL:</span><span>${grandTotal} ETB</span></div>
      <div class="ticket-divider"></div>
      <div class="ticket-center">Trust our recipes!</div>
    `;
    window.print();
  }

  // ==================== API & REALTIME ====================
  async function apiJson(url, options = {}) {
    const res = await fetch(url, {
      ...options,
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    });
    if (res.status === 401) {
      window.location.reload();
      return null;
    }
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Request failed');
    return data;
  }

  function ordersSignature(orders) {
    return JSON.stringify((orders || []).map((o) => [o.id, o.status, o.updated_at, o.delivery_fee_etb]));
  }

  async function loadBootstrap() {
    const data = await apiJson('/api/admin/bootstrap');
    if (!data) return;
    state.orders = data.orders || [];
    state.knownOrderIds = new Set(state.orders.map((o) => Number(o.id)));
    state.hasInitializedOrders = true;
    state.menu = data.menu || [];
    state.summary = data.summary || {};
    if (data.settings) state.settings = data.settings;
    if (data.storeStatus) state.storeStatus = data.storeStatus;
    state.lastOrdersSig = ordersSignature(state.orders);
    renderStoreHours();
    renderSummary();
    renderActiveView();
  }

  function upsertOrder(order, summary) {
    const idx = state.orders.findIndex((o) => Number(o.id) === Number(order.id));
    if (idx >= 0) state.orders[idx] = order;
    else state.orders.unshift(order);
    if (summary) state.summary = summary;
    state.lastOrdersSig = ordersSignature(state.orders);
    renderSummary();
    renderActiveView();
    if (!els.orderDetailModal.classList.contains('hidden') && Number(state.detailOrderId) === Number(order.id)) {
      if (!document.activeElement?.hasAttribute('data-fee-input')) {
        openOrderDetails(order.id);
      }
    }
  }

  function startRealtime() {
    try {
      const es = new EventSource('/api/admin/stream');
      es.addEventListener('order_created', (ev) => {
        const { order, summary } = JSON.parse(ev.data);
        const orderId = Number(order.id);
        const isBrandNew = state.hasInitializedOrders && !state.knownOrderIds.has(orderId);
        state.knownOrderIds.add(orderId);
        upsertOrder(order, summary);
        if (isBrandNew) {
          triggerNewOrderAlert();
        }
      });
      es.addEventListener('order_updated', (ev) => {
        const { order, summary } = JSON.parse(ev.data);
        state.knownOrderIds.add(Number(order.id));
        upsertOrder(order, summary);
      });
      es.addEventListener('menu_updated', (ev) => {
        const { item } = JSON.parse(ev.data);
        const idx = state.menu.findIndex((m) => Number(m.id) === Number(item.id));
        if (idx >= 0) state.menu[idx] = item;
        else state.menu.push(item);
        if (state.activeNav === 'MENU') renderAdminMenu();
      });
      es.addEventListener('store_status_updated', (ev) => {
        const { storeStatus } = JSON.parse(ev.data);
        if (storeStatus) {
          state.storeStatus = storeStatus;
          state.settings = {
            hours_mode: storeStatus.hours_mode,
            open_time: storeStatus.open_time,
            close_time: storeStatus.close_time,
            override_mode: storeStatus.override_mode,
          };
          renderStoreHours();
        }
      });
    } catch {
      // Fallback polling runs below
    }

    setInterval(async () => {
      try {
        const data = await apiJson('/api/admin/orders');
        if (!data) return;
        const incomingOrders = data.orders || [];
        const newOrders = state.hasInitializedOrders
          ? incomingOrders.filter((o) => !state.knownOrderIds.has(Number(o.id)))
          : [];
        incomingOrders.forEach((o) => state.knownOrderIds.add(Number(o.id)));
        state.hasInitializedOrders = true;

        const nextSig = ordersSignature(incomingOrders);
        state.orders = incomingOrders;
        state.summary = data.summary;
        renderSummary();
        if (nextSig !== state.lastOrdersSig) {
          state.lastOrdersSig = nextSig;
          renderActiveView();
        }
        if (newOrders.length > 0) {
          triggerNewOrderAlert();
        }
      } catch {
        // Ignore transient offline error
      }
    }, 3000);
  }

  // ==================== UI EVENT HANDLERS ====================
  document.querySelectorAll('[data-nav]').forEach((navBtn) => {
    navBtn.addEventListener('click', () => {
      state.activeNav = navBtn.getAttribute('data-nav');
      state.page = 1;
      document.querySelectorAll('[data-nav]').forEach((b) => b.classList.toggle('active', b === navBtn));
      els.adminSidebar.classList.remove('open');
      renderActiveView();
    });
  });

  els.mobileMenuBtn.addEventListener('click', () => {
    els.adminSidebar.classList.toggle('open');
  });

  els.orderSearchInput.addEventListener('input', (e) => {
    state.orderSearch = e.target.value;
    state.page = 1;
    renderActiveView();
  });

  els.paymentFilterSelect.addEventListener('change', (e) => {
    state.paymentFilter = e.target.value;
    state.page = 1;
    renderActiveView();
  });

  els.dateFilterSelect.addEventListener('change', (e) => {
    state.dateFilter = e.target.value;
    state.page = 1;
    renderActiveView();
  });

  els.ordersPagination.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-page]');
    if (!btn || btn.disabled) return;
    state.page = Number(btn.getAttribute('data-page')) || 1;
    renderActiveView();
  });

  els.exportCsvBtn.addEventListener('click', exportFilteredOrdersCsv);
  els.refreshBtn.addEventListener('click', () => loadBootstrap());

  els.logoutBtn.addEventListener('click', async () => {
    await fetch('/api/admin/logout', { method: 'POST' });
    window.location.reload();
  });

  els.closeDetailBtn.addEventListener('click', () => {
    els.orderDetailModal.classList.add('hidden');
    state.detailOrderId = null;
  });

  els.orderDetailModal.addEventListener('click', (e) => {
    if (e.target === els.orderDetailModal) {
      els.orderDetailModal.classList.add('hidden');
      state.detailOrderId = null;
    }
  });

  document.addEventListener('input', (e) => {
    const feeInput = e.target.closest('[data-fee-input]');
    if (!feeInput) return;
    const id = Number(feeInput.getAttribute('data-fee-input'));
    state.feeDrafts[id] = feeInput.value;
    const order = state.orders.find((o) => Number(o.id) === id);
    const totalEl = document.querySelector(`[data-grand-total="${id}"]`);
    if (order && totalEl) {
      const feeVal = Math.max(0, Math.round(Number(feeInput.value || 0)));
      totalEl.textContent = formatEtbDecimal(order.subtotal_etb + feeVal);
    }
  });

  document.addEventListener('click', async (e) => {
    const viewBtn = e.target.closest('[data-view-order]');
    if (viewBtn) {
      openOrderDetails(Number(viewBtn.getAttribute('data-view-order')));
      return;
    }

    const advanceBtn = e.target.closest('[data-advance-row]');
    if (advanceBtn) {
      const id = Number(advanceBtn.getAttribute('data-advance-row'));
      const order = state.orders.find((o) => Number(o.id) === id);
      if (!order) return;
      const next = nextStatusTarget(order);
      if (!next) return;
      const data =
        order.status === 'PENDING'
          ? await apiJson(`/api/admin/orders/${id}/accept`, {
              method: 'POST',
              body: JSON.stringify({ delivery_fee_etb: order.delivery_fee_etb }),
            })
          : await apiJson(`/api/admin/orders/${id}/status`, {
              method: 'POST',
              body: JSON.stringify({ status: next.status }),
            });
      if (data) upsertOrder(data.order, data.summary);
      return;
    }

    const acceptBtn = e.target.closest('[data-accept]');
    if (acceptBtn) {
      const id = Number(acceptBtn.getAttribute('data-accept'));
      const feeInput = document.querySelector(`[data-fee-input="${id}"]`);
      const draftVal = state.feeDrafts[id];
      const fee = draftVal !== undefined ? Number(draftVal) : (feeInput ? Number(feeInput.value) : undefined);
      const data = await apiJson(`/api/admin/orders/${id}/accept`, {
        method: 'POST',
        body: JSON.stringify({ delivery_fee_etb: fee }),
      });
      delete state.feeDrafts[id];
      if (data) upsertOrder(data.order, data.summary);
      return;
    }

    const statusBtn = e.target.closest('[data-status]');
    if (statusBtn) {
      const id = Number(statusBtn.getAttribute('data-status'));
      const next = statusBtn.getAttribute('data-next');
      const data = await apiJson(`/api/admin/orders/${id}/status`, {
        method: 'POST',
        body: JSON.stringify({ status: next }),
      });
      if (data) upsertOrder(data.order, data.summary);
      return;
    }

    const printBtn = e.target.closest('[data-print]');
    if (printBtn) {
      printKitchenTicket(Number(printBtn.getAttribute('data-print')));
      return;
    }

    const rejectBtn = e.target.closest('[data-reject]');
    if (rejectBtn) {
      const id = Number(rejectBtn.getAttribute('data-reject'));
      const order = state.orders.find((o) => Number(o.id) === id);
      state.pendingRejectOrderId = id;
      els.rejectOrderCode.textContent = order ? order.short_code : '';
      els.rejectCustomReason.value = '';
      els.rejectModal.classList.remove('hidden');
      return;
    }

    const toggleStockBtn = e.target.closest('[data-toggle-stock]');
    if (toggleStockBtn) {
      const id = Number(toggleStockBtn.getAttribute('data-toggle-stock'));
      const currentItem = state.menu.find((m) => Number(m.id) === id);
      const nextAvailable = currentItem ? !Boolean(currentItem.is_available) : undefined;
      toggleStockBtn.disabled = true;
      try {
        const data = await apiJson(`/api/admin/menu/${id}/availability`, {
          method: 'PATCH',
          body: JSON.stringify(nextAvailable !== undefined ? { is_available: nextAvailable } : {}),
        });
        if (data) {
          const idx = state.menu.findIndex((m) => Number(m.id) === id);
          if (idx >= 0) state.menu[idx] = data.item;
          renderAdminMenu();
        }
      } finally {
        toggleStockBtn.disabled = false;
      }
      return;
    }

    const editItemBtn = e.target.closest('[data-edit-item]');
    if (editItemBtn) {
      const id = Number(editItemBtn.getAttribute('data-edit-item'));
      const item = state.menu.find((m) => Number(m.id) === id);
      if (!item) return;
      openMenuModal(item);
    }
  });

  document.querySelectorAll('.reason-preset').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!state.pendingRejectOrderId) return;
      const reason = btn.getAttribute('data-reason');
      const data = await apiJson(`/api/admin/orders/${state.pendingRejectOrderId}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      });
      els.rejectModal.classList.add('hidden');
      if (data) upsertOrder(data.order, data.summary);
    });
  });

  els.confirmRejectBtn.addEventListener('click', async () => {
    if (!state.pendingRejectOrderId) return;
    const reason = els.rejectCustomReason.value.trim() || 'Order declined by restaurant';
    const data = await apiJson(`/api/admin/orders/${state.pendingRejectOrderId}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
    els.rejectModal.classList.add('hidden');
    if (data) upsertOrder(data.order, data.summary);
  });

  els.cancelRejectBtn.addEventListener('click', () => {
    els.rejectModal.classList.add('hidden');
  });

  els.adminMenuSearch.addEventListener('input', (e) => {
    state.menuSearch = e.target.value;
    renderAdminMenu();
  });

  // ==================== MENU ITEM MODAL (FILE UPLOAD + DISCOUNTS) ====================
  let activePreviewObjectUrl = null;

  function revokePreviewObjectUrl() {
    if (activePreviewObjectUrl) {
      URL.revokeObjectURL(activePreviewObjectUrl);
      activePreviewObjectUrl = null;
    }
  }

  function showMenuModalError(msg) {
    if (!msg) {
      els.menuModalError.textContent = '';
      els.menuModalError.classList.add('hidden');
    } else {
      els.menuModalError.textContent = msg;
      els.menuModalError.classList.remove('hidden');
    }
  }

  function openMenuModal(item) {
    revokePreviewObjectUrl();
    showMenuModalError('');
    els.itemImgFile.value = '';
    if (item) {
      els.menuModalTitle.textContent = `Edit ${item.name}`;
      els.editItemId.value = item.id;
      els.itemNameInput.value = item.name;
      els.itemCategoryInput.value = item.category;
      els.itemPriceInput.value = item.price_etb;
      els.itemDiscountPct.value = Number(item.discount_percent || 0);
      els.itemDiscountStart.value = item.discount_start_at ? String(item.discount_start_at).slice(0, 16) : '';
      els.itemDiscountEnd.value = item.discount_end_at ? String(item.discount_end_at).slice(0, 16) : '';
      els.itemDescInput.value = item.description;
      els.itemImgCurrentUrl.value = item.image_url || '';
      els.itemImgPreview.src = item.image_url || '/images/diamond-logo.jpg';
      els.itemImgHint.textContent = item.image_url
        ? 'Leave empty to keep the existing photo.'
        : 'Choose a JPG, PNG, or WebP photo (max 5MB).';
      els.itemAvailInput.checked = Boolean(item.is_available);
    } else {
      els.menuModalTitle.textContent = 'Add New Dish';
      els.editItemId.value = '';
      els.itemNameInput.value = '';
      els.itemCategoryInput.value = 'Burger';
      els.itemPriceInput.value = '';
      els.itemDiscountPct.value = '0';
      els.itemDiscountStart.value = '';
      els.itemDiscountEnd.value = '';
      els.itemDescInput.value = '';
      els.itemImgCurrentUrl.value = '';
      els.itemImgPreview.src = '/images/diamond-logo.jpg';
      els.itemImgHint.textContent = 'Optional: upload a JPG, PNG, or WebP photo (max 5MB).';
      els.itemAvailInput.checked = true;
    }
    els.menuModal.classList.remove('hidden');
  }

  els.hoursModeSelect.addEventListener('change', formatHoursPreview);
  els.hoursOpenTime.addEventListener('input', formatHoursPreview);
  els.hoursCloseTime.addEventListener('input', formatHoursPreview);

  els.hoursForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    els.hoursSaveStatus.textContent = 'Saving...';
    els.saveHoursBtn.disabled = true;
    try {
      const data = await apiJson('/api/admin/settings/hours', {
        method: 'PUT',
        body: JSON.stringify({
          hours_mode: els.hoursModeSelect.value,
          open_time: els.hoursOpenTime.value || '09:00',
          close_time: els.hoursCloseTime.value || '21:00',
          override_mode: els.hoursOverrideSelect.value,
          tiktok_url: els.settingsTiktokUrl.value.trim(),
          instagram_url: els.settingsInstagramUrl.value.trim(),
        }),
      });
      if (data) {
        state.settings = data.settings;
        state.storeStatus = data.storeStatus;
        renderStoreHours();
        els.hoursSaveStatus.style.color = '#15803d';
        els.hoursSaveStatus.textContent = '✓ Saved & live on website';
        setTimeout(() => {
          els.hoursSaveStatus.textContent = '';
        }, 3000);
      }
    } catch (err) {
      els.hoursSaveStatus.style.color = '#b91c1c';
      els.hoursSaveStatus.textContent = err.message || 'Save failed';
    } finally {
      els.saveHoursBtn.disabled = false;
    }
  });

  els.addMenuItemBtn.addEventListener('click', () => openMenuModal(null));

  els.cancelMenuModalBtn.addEventListener('click', () => {
    revokePreviewObjectUrl();
    els.menuModal.classList.add('hidden');
  });

  els.itemImgFile.addEventListener('change', () => {
    showMenuModalError('');
    revokePreviewObjectUrl();
    const file = els.itemImgFile.files[0];
    if (!file) {
      els.itemImgPreview.src = els.itemImgCurrentUrl.value || '/images/diamond-logo.jpg';
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showMenuModalError('Selected image exceeds the 5MB limit. Please choose a smaller file.');
      els.itemImgFile.value = '';
      els.itemImgPreview.src = els.itemImgCurrentUrl.value || '/images/diamond-logo.jpg';
      return;
    }
    activePreviewObjectUrl = URL.createObjectURL(file);
    els.itemImgPreview.src = activePreviewObjectUrl;
  });

  async function uploadDishImage(file) {
    const res = await fetch('/api/admin/upload', {
      method: 'POST',
      headers: { 'Content-Type': file.type || 'application/octet-stream' },
      body: file,
    });
    if (res.status === 401) {
      window.location.reload();
      return null;
    }
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Image upload failed');
    return data.image_url;
  }

  els.menuItemForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    showMenuModalError('');
    els.menuSaveBtn.disabled = true;
    els.menuSaveBtn.textContent = 'Saving...';

    try {
      const id = els.editItemId.value;
      let imageUrl = els.itemImgCurrentUrl.value.trim();
      const chosenFile = els.itemImgFile.files[0];
      if (chosenFile) {
        const uploadedUrl = await uploadDishImage(chosenFile);
        if (uploadedUrl) imageUrl = uploadedUrl;
      }

      const payload = {
        name: els.itemNameInput.value.trim(),
        category: els.itemCategoryInput.value,
        price_etb: Number(els.itemPriceInput.value),
        discount_percent: Number(els.itemDiscountPct.value || 0),
        discount_start_at: els.itemDiscountStart.value || null,
        discount_end_at: els.itemDiscountEnd.value || null,
        description: els.itemDescInput.value.trim(),
        image_url: imageUrl,
        is_available: els.itemAvailInput.checked,
      };

      const data = id
        ? await apiJson(`/api/admin/menu/${id}`, { method: 'PUT', body: JSON.stringify(payload) })
        : await apiJson('/api/admin/menu', { method: 'POST', body: JSON.stringify(payload) });

      if (data) {
        const idx = state.menu.findIndex((m) => Number(m.id) === Number(data.item.id));
        if (idx >= 0) state.menu[idx] = data.item;
        else state.menu.push(data.item);
        revokePreviewObjectUrl();
        els.menuModal.classList.add('hidden');
        renderAdminMenu();
      }
    } catch (err) {
      showMenuModalError(err.message || 'Could not save dish.');
    } finally {
      els.menuSaveBtn.disabled = false;
      els.menuSaveBtn.textContent = 'Save Dish';
    }
  });

  updateSidebarClock();
  setInterval(updateSidebarClock, 30000);
  loadBootstrap().then(startRealtime);
})();
