(() => {
  const STORAGE_KEY = 'dt_cart_v1';
  const CART_META_KEY = 'dt_cart_meta_v1';

  function loadCartMeta() {
    try {
      const parsed = JSON.parse(localStorage.getItem(CART_META_KEY) || '{}');
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  function saveCartMeta() {
    try {
      localStorage.setItem(CART_META_KEY, JSON.stringify(state.cartMeta));
    } catch {
      // Ignore storage errors
    }
  }

  const state = {
    categories: [],
    items: [],
    zones: [],
    storeStatus: { is_open: true, hours_mode: 'OPEN_24_7', display_hours: 'Open 24 Hours (24/7)' },
    socialLinks: { tiktok_url: '', instagram_url: '' },
    selectedCategory: 'All',
    searchQuery: '',
    orderType: 'DELIVERY',
    cart: loadCart(),
    cartMeta: loadCartMeta(),
    menuLoaded: false,
  };

  const els = {
    headerActiveOrdersBadge: document.getElementById('headerActiveOrdersBadge'),
    headerStatusPill: document.getElementById('headerStatusPill'),
    headerStatusText: document.getElementById('headerStatusText'),
    categoryTabs: document.getElementById('categoryTabs'),
    menuSearch: document.getElementById('menuSearch'),
    menuContainer: document.getElementById('menuContainer'),
    headerCartCount: document.getElementById('headerCartCount'),
    mobileCartBar: document.getElementById('mobileCartBar'),
    mobileCartText: document.getElementById('mobileCartText'),
    mobileCartTotal: document.getElementById('mobileCartTotal'),
    openCartBtn: document.getElementById('openCartBtn'),
    closeCartBtn: document.getElementById('closeCartBtn'),
    cartBackdrop: document.getElementById('cartBackdrop'),
    cartItemsList: document.getElementById('cartItemsList'),
    cartError: document.getElementById('cartError'),
    checkoutForm: document.getElementById('checkoutForm'),
    deliveryFields: document.getElementById('deliveryFields'),
    zoneSelect: document.getElementById('zoneSelect'),
    landmarkInput: document.getElementById('landmarkInput'),
    subtotalEtb: document.getElementById('subtotalEtb'),
    deliveryFeeEtb: document.getElementById('deliveryFeeEtb'),
    grandTotalEtb: document.getElementById('grandTotalEtb'),
    placeOrderBtn: document.getElementById('placeOrderBtn'),
    footerSocialLinks: document.getElementById('footerSocialLinks'),
    footerHoursNote: document.getElementById('footerHoursNote'),
  };

  function loadCart() {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  function saveCart() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.cart));
  }

  function formatEtb(amount) {
    return `${Number(amount || 0).toLocaleString('en-US')} ETB`;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getItemById(id) {
    return state.items.find((i) => Number(i.id) === Number(id));
  }

  function getCartEntries() {
    const entries = [];
    const unavailable = [];
    for (const [idStr, qty] of Object.entries(state.cart)) {
      const numericQty = Number(qty);
      if (!(numericQty > 0)) continue;
      const item = getItemById(Number(idStr));
      if (item && item.is_available) {
        entries.push({ item, qty: numericQty });
      } else if (state.menuLoaded || (item && !item.is_available)) {
        const cachedName = item?.name || state.cartMeta?.[idStr]?.name || `Item #${idStr}`;
        unavailable.push({ id: Number(idStr), name: cachedName, qty: numericQty });
      }
    }
    return { entries, unavailable };
  }

  function getSelectedZone() {
    const zoneId = Number(els.zoneSelect.value);
    return state.zones.find((z) => Number(z.id) === zoneId) || state.zones[0] || null;
  }

  function isStoreOpen() {
    return state.storeStatus?.is_open !== false;
  }

  function getEffectivePrice(item) {
    return item.discount_active ? Number(item.effective_price_etb ?? item.price_etb) : Number(item.price_etb);
  }

  function computeTotals() {
    const { entries, unavailable } = getCartEntries();
    const subtotal = entries.reduce((sum, e) => sum + getEffectivePrice(e.item) * e.qty, 0);
    const zone = getSelectedZone();
    const deliveryFee = state.orderType === 'DELIVERY' && zone ? zone.fee_etb : 0;
    const grandTotal = subtotal + deliveryFee;
    const totalCount = entries.reduce((sum, e) => sum + e.qty, 0);
    return { entries, unavailable, subtotal, deliveryFee, grandTotal, totalCount };
  }

  function setCartQty(itemId, nextQty) {
    if (nextQty > 0 && !isStoreOpen()) return;
    const item = getItemById(itemId);
    if (nextQty <= 0) {
      delete state.cart[itemId];
      if (state.cartMeta[itemId]) {
        delete state.cartMeta[itemId];
        saveCartMeta();
      }
    } else {
      if (!item || !item.is_available) return;
      state.cart[itemId] = Math.min(50, nextQty);
      state.cartMeta[itemId] = { name: item.name };
      saveCartMeta();
    }
    saveCart();
    renderMenu();
    renderCart();
  }

  function renderStoreStatus() {
    const st = state.storeStatus || {};
    const open = isStoreOpen();
    if (els.headerStatusPill && els.headerStatusText) {
      els.headerStatusPill.classList.toggle('open', open);
      els.headerStatusPill.classList.toggle('closed', !open);
      els.headerStatusPill.title = st.display_hours || 'Open 24 Hours (24/7)';

      if (!open) {
        els.headerStatusText.textContent =
          st.hours_mode === 'CUSTOM' && st.open_time && st.override_mode !== 'FORCE_CLOSED'
            ? `Closed · Opens ${st.open_time}`
            : 'Closed';
      } else if (st.hours_mode === 'OPEN_24_7' && st.override_mode !== 'FORCE_OPEN') {
        els.headerStatusText.textContent = 'Open 24/7';
      } else if (st.hours_mode === 'CUSTOM' && st.close_time) {
        els.headerStatusText.textContent = `Open · until ${st.close_time}`;
      } else {
        els.headerStatusText.textContent = 'Open Now';
      }
    }
    if (els.footerHoursNote) {
      els.footerHoursNote.textContent = `🕒 ${st.display_hours || 'Open 24 Hours (24/7)'}`;
    }
  }

  function isSafeHttpUrl(url) {
    try {
      const parsed = new URL(String(url || '').trim());
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      return false;
    }
  }

  function renderFooterSocials() {
    if (!els.footerSocialLinks) return;
    const links = state.socialLinks || {};
    const pills = [];

    if (isSafeHttpUrl(links.tiktok_url)) {
      pills.push(`
        <a class="social-pill" href="${escapeHtml(links.tiktok_url)}" target="_blank" rel="noopener noreferrer">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1V9.01a6.27 6.27 0 0 0-.79-.05 6.34 6.34 0 0 0-6.34 6.34 6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.34-6.34V8.69a8.18 8.18 0 0 0 4.78 1.52V6.76a4.85 4.85 0 0 1-1.02-.07z"/></svg>
          <span>TikTok</span>
        </a>
      `);
    }

    if (isSafeHttpUrl(links.instagram_url)) {
      pills.push(`
        <a class="social-pill" href="${escapeHtml(links.instagram_url)}" target="_blank" rel="noopener noreferrer">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="5" ry="5"/><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"/><line x1="17.5" y1="6.5" x2="17.51" y2="6.5"/></svg>
          <span>Instagram</span>
        </a>
      `);
    }

    if (pills.length === 0) {
      els.footerSocialLinks.innerHTML = '';
      els.footerSocialLinks.classList.add('hidden');
    } else {
      els.footerSocialLinks.innerHTML = pills.join('');
      els.footerSocialLinks.classList.remove('hidden');
    }
  }

  function renderCategoryTabs() {
    const tabs = ['All', ...state.categories.map((c) => c.name)];
    els.categoryTabs.innerHTML = tabs
      .map(
        (cat) => `
        <button type="button" class="cat-tab ${state.selectedCategory === cat ? 'active' : ''}" data-cat="${escapeHtml(cat)}">
          ${escapeHtml(cat)}
        </button>`
      )
      .join('');
  }

  function matchesSearch(item, q) {
    if (!q) return true;
    return (
      item.name.toLowerCase().includes(q) ||
      item.description.toLowerCase().includes(q) ||
      item.category.toLowerCase().includes(q)
    );
  }

  function syncOfferCarouselButtons() {
    const carousel = document.getElementById('offersCarousel');
    const prevBtn = document.getElementById('offersPrevBtn');
    const nextBtn = document.getElementById('offersNextBtn');
    if (!carousel || !prevBtn || !nextBtn) return;

    const maxScroll = Math.max(0, carousel.scrollWidth - carousel.clientWidth);
    prevBtn.disabled = carousel.scrollLeft <= 2;
    nextBtn.disabled = maxScroll <= 2 || carousel.scrollLeft >= maxScroll - 2;
  }

  function renderMenu() {
    const prevScrollLeft = document.getElementById('offersCarousel')?.scrollLeft || 0;
    const q = state.searchQuery.trim().toLowerCase();
    const availableItems = state.items.filter((item) => Boolean(item.is_available));
    const activeCats =
      state.selectedCategory === 'All'
        ? state.categories.map((c) => c.name)
        : [state.selectedCategory];

    // Also include any custom categories added via Admin (only for available items)
    const extraCats = [...new Set(availableItems.map((i) => i.category))].filter((c) => !activeCats.includes(c));
    const displayCats = state.selectedCategory === 'All' ? [...activeCats, ...extraCats] : activeCats;

    let html = '';

    // Highlight active scheduled discounts in a dedicated Special Offers horizontal carousel
    const offerItems = availableItems.filter(
      (item) =>
        item.discount_active &&
        (state.selectedCategory === 'All' || item.category === state.selectedCategory) &&
        matchesSearch(item, q)
    );
    if (offerItems.length > 0) {
      html += `
        <section class="special-offers-section" aria-label="Special Offers and Discounts">
          <div class="category-heading">
            <h2>🔥 Special Offers / Discounts</h2>
            <div class="offers-header-right">
              <span class="category-count">${offerItems.length} active offer${offerItems.length > 1 ? 's' : ''}</span>
              <div class="offers-arrow-controls">
                <button id="offersPrevBtn" class="offers-arrow-btn" type="button" data-offers-scroll="-1" aria-label="Previous offers">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"/></svg>
                </button>
                <button id="offersNextBtn" class="offers-arrow-btn" type="button" data-offers-scroll="1" aria-label="Next offers">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"/></svg>
                </button>
              </div>
            </div>
          </div>
          <div id="offersCarousel" class="offers-carousel">
            ${offerItems.map((item) => renderFoodCard(item)).join('')}
          </div>
        </section>
      `;
    }

    for (const catName of displayCats) {
      const catItems = availableItems.filter((item) => item.category === catName && matchesSearch(item, q));
      if (catItems.length === 0) continue;

      html += `
        <section class="category-section">
          <div class="category-heading">
            <h2>${escapeHtml(catName)}</h2>
            <span class="category-count">${catItems.length} item${catItems.length > 1 ? 's' : ''}</span>
          </div>
          <div class="menu-grid">
            ${catItems.map((item) => renderFoodCard(item)).join('')}
          </div>
        </section>
      `;
    }

    const emptyMsg = q
      ? `No dishes matched "${escapeHtml(state.searchQuery)}".`
      : 'No dishes are currently available in this category.';
    els.menuContainer.innerHTML =
      html || `<p style="text-align:center;color:var(--dt-muted);padding:40px 0;">${emptyMsg}</p>`;

    const carousel = document.getElementById('offersCarousel');
    if (carousel) {
      if (prevScrollLeft > 0) carousel.scrollLeft = prevScrollLeft;
      carousel.addEventListener('scroll', syncOfferCarouselButtons, { passive: true });
      requestAnimationFrame(syncOfferCarouselButtons);
    }
  }

  function renderFoodCard(item) {
    const qty = state.cart[item.id] || 0;
    const imgSrc = item.image_url || '/images/diamond-logo.jpg';
    const soldOut = !item.is_available;
    const closed = !isStoreOpen();
    const hasDiscount = Boolean(item.discount_active);
    const activePrice = getEffectivePrice(item);

    let actionHtml = '';
    if (soldOut) {
      actionHtml = `<button class="add-btn" type="button" disabled>Sold Out</button>`;
    } else if (closed) {
      actionHtml = `<button class="add-btn" type="button" disabled>Closed</button>`;
    } else if (qty > 0) {
      actionHtml = `
        <div class="qty-control">
          <button class="qty-btn" type="button" data-dec="${item.id}" aria-label="Decrease quantity">-</button>
          <span class="qty-val">${qty}</span>
          <button class="qty-btn" type="button" data-inc="${item.id}" aria-label="Increase quantity">+</button>
        </div>
      `;
    } else {
      actionHtml = `<button class="add-btn" type="button" data-add="${item.id}">+ Add to Cart</button>`;
    }

    const priceHtml = hasDiscount
      ? `<div class="price-stack">
          <span class="price-old">${formatEtb(item.price_etb)}</span>
          <span class="food-price">${formatEtb(activePrice)}</span>
          ${item.discount_label && item.discount_end_at ? `<span class="discount-end-note">${escapeHtml(item.discount_label)}</span>` : ''}
        </div>`
      : `<span class="food-price">${formatEtb(activePrice)}</span>`;

    return `
      <article class="food-card ${soldOut ? 'sold-out' : ''}">
        <div class="food-img-wrap">
          <img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(item.name)}" loading="lazy" onerror="this.src='/images/diamond-logo.jpg'" />
          <span class="cat-pill">${escapeHtml(item.category)}</span>
          ${hasDiscount ? `<span class="discount-badge">-${item.discount_percent}% OFF</span>` : ''}
          ${soldOut ? '<div class="sold-out-overlay"><span class="sold-out-pill">Sold Out</span></div>' : ''}
        </div>
        <div class="food-body">
          <h3 class="food-title">${escapeHtml(item.name)}</h3>
          <p class="food-desc">${escapeHtml(item.description)}</p>
          <div class="food-footer">
            ${priceHtml}
            ${actionHtml}
          </div>
        </div>
      </article>
    `;
  }

  function renderZones() {
    const prev = els.zoneSelect.value;
    els.zoneSelect.innerHTML = state.zones
      .map((z) => `<option value="${z.id}">${escapeHtml(z.name)} — ${formatEtb(z.fee_etb)}</option>`)
      .join('');
    if (prev && state.zones.some((z) => String(z.id) === String(prev))) {
      els.zoneSelect.value = prev;
    }
  }

  function renderCart() {
    const { entries, unavailable, subtotal, deliveryFee, grandTotal, totalCount } = computeTotals();

    els.headerCartCount.textContent = String(totalCount);
    if (totalCount > 0 || unavailable.length > 0) {
      els.mobileCartBar.classList.remove('hidden');
      els.mobileCartText.textContent =
        unavailable.length > 0 && totalCount === 0
          ? `Cart Notice • ${unavailable.length} unavailable item`
          : `View Cart • ${totalCount} item${totalCount > 1 ? 's' : ''} • ETB ${Number(subtotal || 0).toLocaleString('en-US')}`;
      els.mobileCartTotal.textContent = '→';
    } else {
      els.mobileCartBar.classList.add('hidden');
    }

    if (entries.length === 0 && unavailable.length === 0) {
      els.cartItemsList.innerHTML = `
        <div style="text-align:center;padding:24px 12px;color:var(--dt-muted);">
          Your cart is empty. Add your favorite Diamond Table dishes from the menu!
        </div>
      `;
    } else {
      const unavailableHtml = unavailable
        .map(
          (u) => `
          <div class="cart-row" style="background:#fef2f2;border:1px solid #fecaca;border-radius:10px;padding:10px 12px;">
            <div class="cart-row-info">
              <div class="cart-row-name" style="color:#991b1b;">${escapeHtml(u.name)}</div>
              <div style="color:#b91c1c;font-size:0.78rem;font-weight:700;">No longer available — remove to continue</div>
            </div>
            <button class="qty-btn" type="button" data-dec="${u.id}" style="width:auto;padding:0 10px;border-radius:8px;font-size:0.78rem;background:#fee2e2;color:#991b1b;">Remove</button>
          </div>
        `
        )
        .join('');

      const availableHtml = entries
        .map(({ item, qty }) => {
          const unitPrice = getEffectivePrice(item);
          return `
          <div class="cart-row">
            <div class="cart-row-info">
              <div class="cart-row-name">${escapeHtml(item.name)} ${item.discount_active ? `<span style="color:#b91c1c;font-size:0.76rem;">(-${item.discount_percent}%)</span>` : ''}</div>
              <div class="cart-row-price">${formatEtb(unitPrice)} × ${qty} = <strong>${formatEtb(unitPrice * qty)}</strong></div>
            </div>
            <div class="qty-control">
              <button class="qty-btn" type="button" data-dec="${item.id}" ${!isStoreOpen() ? 'disabled' : ''}>-</button>
              <span class="qty-val">${qty}</span>
              <button class="qty-btn" type="button" data-inc="${item.id}" ${!isStoreOpen() ? 'disabled' : ''}>+</button>
            </div>
          </div>
        `;
        })
        .join('');

      els.cartItemsList.innerHTML = unavailableHtml + availableHtml;
    }

    els.subtotalEtb.textContent = formatEtb(subtotal);
    els.deliveryFeeEtb.textContent = state.orderType === 'DELIVERY' ? formatEtb(deliveryFee) : '0 ETB (Takeaway)';
    els.grandTotalEtb.textContent = formatEtb(grandTotal);
    if (!isStoreOpen()) {
      els.placeOrderBtn.disabled = true;
      els.placeOrderBtn.textContent = 'Restaurant Currently Closed';
      showError(state.storeStatus.closed_message || 'Restaurant is currently closed.');
    } else if (unavailable.length > 0) {
      const names = unavailable.map((u) => `"${u.name}"`).join(', ');
      els.placeOrderBtn.disabled = true;
      els.placeOrderBtn.textContent = 'Remove Unavailable Items';
      showError(`${names} ${unavailable.length > 1 ? 'are' : 'is'} no longer available. Please remove ${unavailable.length > 1 ? 'them' : 'it'} from your cart to continue.`);
    } else {
      if (els.cartError.textContent.includes('no longer available')) {
        els.cartError.classList.add('hidden');
      }
      els.placeOrderBtn.disabled = entries.length === 0;
      els.placeOrderBtn.textContent = 'Place Order Now';
    }
  }

  function openCart() {
    els.cartError.classList.add('hidden');
    renderCart();
    els.cartBackdrop.classList.add('open');
  }

  function closeCart() {
    els.cartBackdrop.classList.remove('open');
  }

  function showError(msg) {
    els.cartError.textContent = msg;
    els.cartError.classList.remove('hidden');
  }

  function renderHeaderOrdersBadge() {
    if (!window.DTRecentOrders || !els.headerActiveOrdersBadge) return;
    const recent = window.DTRecentOrders.getTrackableRecentOrders();
    const activeCount = recent.filter((o) => !['COMPLETED', 'REJECTED'].includes(o.status)).length;
    if (activeCount > 0) {
      els.headerActiveOrdersBadge.textContent = String(activeCount);
      els.headerActiveOrdersBadge.classList.remove('hidden');
    } else {
      els.headerActiveOrdersBadge.classList.add('hidden');
    }
  }

  async function refreshRecentOrderStatuses() {
    if (!window.DTRecentOrders) return;
    const recent = window.DTRecentOrders.getTrackableRecentOrders().slice(0, 3);
    if (recent.length === 0) {
      renderHeaderOrdersBadge();
      return;
    }
    await Promise.all(
      recent.map(async (entry) => {
        try {
          const res = await fetch(`/api/orders/${encodeURIComponent(entry.uuid)}`);
          if (res.ok) {
            const data = await res.json();
            if (data.order) window.DTRecentOrders.saveRecentOrder(data.order);
          }
        } catch {
          // Ignore transient offline error
        }
      })
    );
    renderHeaderOrdersBadge();
  }

  async function loadMenuData() {
    const res = await fetch('/api/menu');
    const data = await res.json();
    state.categories = data.categories || [];
    state.items = (data.items || []).filter((item) => Boolean(item.is_available));
    state.zones = data.zones || [];
    state.menuLoaded = true;
    for (const item of state.items) {
      if (state.cart[item.id]) {
        state.cartMeta[item.id] = { name: item.name };
      }
    }
    saveCartMeta();
    if (data.storeStatus) state.storeStatus = data.storeStatus;
    if (data.socialLinks) state.socialLinks = data.socialLinks;
    renderStoreStatus();
    renderFooterSocials();
    renderCategoryTabs();
    renderZones();
    renderMenu();
    renderCart();
  }

  function connectMenuStream() {
    try {
      const es = new EventSource('/api/menu/stream');
      es.addEventListener('menu_updated', (ev) => {
        const { item } = JSON.parse(ev.data);
        const idx = state.items.findIndex((i) => Number(i.id) === Number(item.id));
        if (!item.is_available) {
          if (idx >= 0) state.items.splice(idx, 1);
          if (state.cart[item.id]) {
            state.cartMeta[item.id] = { name: item.name };
            saveCartMeta();
          }
        } else if (idx >= 0) {
          state.items[idx] = item;
        } else {
          state.items.push(item);
        }
        renderMenu();
        renderCart();
      });
      es.addEventListener('store_status_updated', (ev) => {
        const { storeStatus, socialLinks } = JSON.parse(ev.data);
        if (storeStatus) state.storeStatus = storeStatus;
        if (socialLinks) state.socialLinks = socialLinks;
        renderStoreStatus();
        renderFooterSocials();
        renderMenu();
        renderCart();
      });
    } catch {
      // Fallback polling below keeps menu fresh
    }
    setInterval(() => {
      loadMenuData().catch(() => {});
    }, 15000);
  }

  // Event Listeners
  els.categoryTabs.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-cat]');
    if (!btn) return;
    state.selectedCategory = btn.getAttribute('data-cat');
    renderCategoryTabs();
    renderMenu();
  });

  els.menuSearch.addEventListener('input', (e) => {
    state.searchQuery = e.target.value;
    renderMenu();
  });

  document.addEventListener('click', (e) => {
    const scrollBtn = e.target.closest('[data-offers-scroll]');
    if (scrollBtn) {
      const dir = Number(scrollBtn.getAttribute('data-offers-scroll')) || 1;
      const carousel = document.getElementById('offersCarousel');
      if (carousel) {
        const card = carousel.querySelector('.food-card');
        const stepPx = card ? card.getBoundingClientRect().width + 16 : 300;
        carousel.scrollBy({ left: dir * stepPx, behavior: 'smooth' });
      }
      return;
    }
    const addBtn = e.target.closest('[data-add]');
    if (addBtn) {
      const id = Number(addBtn.getAttribute('data-add'));
      setCartQty(id, (state.cart[id] || 0) + 1);
      return;
    }
    const incBtn = e.target.closest('[data-inc]');
    if (incBtn) {
      const id = Number(incBtn.getAttribute('data-inc'));
      setCartQty(id, (state.cart[id] || 0) + 1);
      return;
    }
    const decBtn = e.target.closest('[data-dec]');
    if (decBtn) {
      const id = Number(decBtn.getAttribute('data-dec'));
      setCartQty(id, (state.cart[id] || 0) - 1);
    }
  });

  els.openCartBtn.addEventListener('click', openCart);
  els.mobileCartBar.addEventListener('click', openCart);
  els.closeCartBtn.addEventListener('click', closeCart);
  els.cartBackdrop.addEventListener('click', (e) => {
    if (e.target === els.cartBackdrop) closeCart();
  });

  document.querySelectorAll('[data-order-type]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.orderType = btn.getAttribute('data-order-type');
      document.querySelectorAll('[data-order-type]').forEach((b) => b.classList.toggle('active', b === btn));
      const isDelivery = state.orderType === 'DELIVERY';
      els.deliveryFields.classList.toggle('hidden', !isDelivery);
      els.landmarkInput.required = isDelivery;
      renderCart();
    });
  });

  els.zoneSelect.addEventListener('change', renderCart);

  els.checkoutForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    els.cartError.classList.add('hidden');

    const { entries, unavailable } = computeTotals();
    if (!isStoreOpen()) {
      showError(state.storeStatus.closed_message || 'Restaurant is currently closed.');
      return;
    }
    if (unavailable.length > 0) {
      const names = unavailable.map((u) => `"${u.name}"`).join(', ');
      showError(`${names} ${unavailable.length > 1 ? 'are' : 'is'} no longer available. Please remove ${unavailable.length > 1 ? 'them' : 'it'} from your cart to continue.`);
      return;
    }
    if (entries.length === 0) {
      showError('Please add at least one item to your cart.');
      return;
    }

    const formData = new FormData(els.checkoutForm);
    const payload = {
      customer_name: formData.get('customer_name'),
      customer_phone: formData.get('customer_phone'),
      order_type: state.orderType,
      zone_id: state.orderType === 'DELIVERY' ? Number(formData.get('zone_id')) : null,
      landmark: state.orderType === 'DELIVERY' ? formData.get('landmark') : '',
      payment_method: formData.get('payment_method'),
      order_notes: formData.get('order_notes'),
      items: entries.map((entry) => ({
        menu_item_id: entry.item.id,
        quantity: entry.qty,
      })),
    };

    els.placeOrderBtn.disabled = true;
    els.placeOrderBtn.textContent = 'Submitting Order...';

    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.soldOutItemId) {
          await loadMenuData();
        }
        showError(data.error || 'Could not place order.');
        els.placeOrderBtn.disabled = false;
        els.placeOrderBtn.textContent = 'Place Order Now';
        return;
      }

      if (window.DTRecentOrders && data.order) {
        window.DTRecentOrders.saveRecentOrder(data.order);
      }
      state.cart = {};
      saveCart();
      window.location.href = `/order/${encodeURIComponent(data.order.uuid)}`;
    } catch {
      showError('Network error while placing order. Please try again.');
      els.placeOrderBtn.disabled = false;
      els.placeOrderBtn.textContent = 'Place Order Now';
    }
  });

  renderHeaderOrdersBadge();
  refreshRecentOrderStatuses();
  setInterval(refreshRecentOrderStatuses, 15000);
  loadMenuData().then(connectMenuStream);
})();
