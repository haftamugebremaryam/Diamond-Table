const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const TEST_DB = path.resolve(__dirname, '..', 'data', 'test_verify.db');
for (const suffix of ['', '-wal', '-shm']) {
  if (fs.existsSync(TEST_DB + suffix)) fs.unlinkSync(TEST_DB + suffix);
}

process.env.SQLITE_PATH = TEST_DB;
process.env.ADMIN_PASSWORD = 'test-password-123';
process.env.SESSION_SECRET = 'test-session-secret-32-chars-long!';

const { createApp } = require('../src/server');
const repo = require('../src/db/database');
const { evaluateDiscount, evaluateWorkingHours, formatEthiopianTime } = require('../src/utils/addisTime');

async function run() {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    console.log('1. Health & public page security check...');
    const homeHtml = await (await fetch(`${baseUrl}/`)).text();
    assert.ok(homeHtml.includes('DIAMOND TABLE'), 'Public home includes Diamond Table brand');
    assert.ok(!homeHtml.toLowerCase().includes('/admin'), 'Public home contains zero /admin links');
    assert.ok(homeHtml.includes('google.com/maps/search/'), 'Public footer includes Google Maps link');
    assert.ok(homeHtml.includes('© 2026 Diamond Table'), 'Public footer includes copyright sub-line');
    assert.ok(!homeHtml.includes('id="trackOrderBar"'), 'Horizontal Track Order banner removed from menu');
    assert.ok(homeHtml.includes('id="headerMyOrdersBtn"'), 'My Orders header button preserved');

    console.log('2. Menu & Delivery Zones seed check...');
    const menuData = await (await fetch(`${baseUrl}/api/menu`)).json();
    assert.equal(menuData.items.length, 26, 'All 26 Diamond Table dishes seeded');
    assert.equal(menuData.categories.length, 7, 'All 7 categories seeded (including Sides and Drinks)');
    assert.ok(menuData.categories.some((c) => c.name === 'Sides'), 'Sides category exists');
    assert.ok(menuData.categories.some((c) => c.name === 'Drinks'), 'Drinks category exists');
    assert.equal(menuData.zones.length, 6, 'All 6 Addis Ababa delivery zones seeded');

    console.log('3. Admin protection & rate-limiting check...');
    const unauthOrders = await fetch(`${baseUrl}/api/admin/orders`);
    assert.equal(unauthOrders.status, 401, 'Unauthenticated /api/admin/orders returns 401');

    const adminLoginHtml = await (await fetch(`${baseUrl}/admin`)).text();
    assert.ok(adminLoginHtml.includes('Staff Login'), 'Unauthenticated /admin shows login screen');
    assert.ok(!adminLoginHtml.includes('Enable Sound Alerts'), 'Dashboard UI not leaked before login');

    for (let i = 0; i < 5; i++) {
      const bad = await fetch(`${baseUrl}/api/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: 'wrong' }),
      });
      assert.equal(bad.status, 401);
    }
    const rateLimited = await fetch(`${baseUrl}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'wrong' }),
    });
    assert.equal(rateLimited.status, 429, '6th failed login attempt is rate-limited (429)');

    const goodLogin = await fetch(`${baseUrl}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.0.0.55' },
      body: JSON.stringify({ password: 'test-password-123' }),
    });
    assert.equal(goodLogin.status, 200, 'Valid admin password succeeds');
    const setCookie = goodLogin.headers.get('set-cookie') || '';
    assert.ok(setCookie.includes('dt_admin_session='), 'Sets session cookie');
    assert.ok(setCookie.toLowerCase().includes('httponly'), 'Session cookie is HttpOnly');
    const cookieHeader = setCookie.split(';')[0];

    const authedAdminHtml = await (await fetch(`${baseUrl}/admin`, { headers: { Cookie: cookieHeader } })).text();
    assert.ok(authedAdminHtml.includes('Enable Sound Alerts'), 'Authenticated /admin serves dashboard');
    assert.ok(authedAdminHtml.includes('id="itemImgFile"'), 'Admin dish modal uses file upload instead of Image URL text');
    assert.ok(authedAdminHtml.includes('id="ordersPagination"'), 'Admin dashboard includes pagination controls');

    const initialBoot = await (await fetch(`${baseUrl}/api/admin/bootstrap`, { headers: { Cookie: cookieHeader } })).json();
    assert.equal(initialBoot.orders.length, 0, 'Fresh /admin starts with 0 orders');
    assert.equal(initialBoot.summary.totalOrdersToday, 0, 'Fresh /admin starts with 0 orders today');
    assert.equal(initialBoot.summary.grossActiveRevenueEtb, 0, 'Fresh /admin starts with 0 ETB revenue');

    console.log('4. Customer order creation & live tracking check...');
    const burger = menuData.items.find((i) => i.name === 'Diamond Special Burger');
    const chechebsa = menuData.items.find((i) => i.name === 'Special Chechebsa');
    const bole = menuData.zones.find((z) => z.name === 'Bole');
    assert.ok(burger && chechebsa && bole);

    const createRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customer_name: 'Abebe Bikila',
        customer_phone: '0911223344',
        order_type: 'DELIVERY',
        zone_id: bole.id,
        landmark: 'Bole Atlas near Edna Mall',
        payment_method: 'CASH',
        order_notes: 'No onions',
        items: [
          { menu_item_id: burger.id, quantity: 1 },
          { menu_item_id: chechebsa.id, quantity: 2 },
        ],
      }),
    });
    assert.equal(createRes.status, 201);
    const { order } = await createRes.json();
    assert.equal(order.id, 100001, 'First order starts at ID 100001');
    assert.equal(order.short_code, '100001', 'First order short_code is 100001');
    assert.ok(order.uuid.startsWith('ord_') && order.uuid.length >= 24, 'Non-sequential UUID assigned');
    assert.equal(order.subtotal_etb, 970 + 300 * 2, 'Server calculates subtotal = 1570 ETB');
    assert.equal(order.delivery_fee_etb, 100, 'Bole delivery fee = 100 ETB');
    assert.equal(order.grand_total_etb, 1670, 'Grand total = 1670 ETB');
    assert.equal(order.status, 'PENDING');

    console.log('5. Admin fee adjustment, accept, status progression & summary check...');
    const acceptRes = await fetch(`${baseUrl}/api/admin/orders/${order.id}/accept`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieHeader },
      body: JSON.stringify({ delivery_fee_etb: 120 }),
    });
    assert.equal(acceptRes.status, 200);
    const accepted = (await acceptRes.json()).order;
    assert.equal(accepted.status, 'PREPARING');
    assert.equal(accepted.delivery_fee_etb, 120);
    assert.equal(accepted.grand_total_etb, 1690);

    const readyRes = await fetch(`${baseUrl}/api/admin/orders/${order.id}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieHeader },
      body: JSON.stringify({ status: 'READY' }),
    });
    assert.equal((await readyRes.json()).order.status, 'READY');

    const completedRes = await fetch(`${baseUrl}/api/admin/orders/${order.id}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieHeader },
      body: JSON.stringify({ status: 'COMPLETED' }),
    });
    assert.equal((await completedRes.json()).order.status, 'COMPLETED');

    const tracked = await (await fetch(`${baseUrl}/api/orders/${order.uuid}`)).json();
    assert.equal(tracked.order.status, 'COMPLETED');
    assert.equal(tracked.order.grand_total_etb, 1690);

    const orderHubHtml = await (await fetch(`${baseUrl}/order`)).text();
    assert.ok(orderHubHtml.includes('recent-orders.js'), '/order route serves order hub');

    const byCode = await (await fetch(`${baseUrl}/api/orders/lookup?query=${encodeURIComponent(order.short_code)}`)).json();
    assert.equal(byCode.orders.length, 1, 'Lookup by 6-digit Order ID 100001 finds order');
    assert.equal(byCode.orders[0].uuid, order.uuid);
    assert.equal(byCode.orders[0].short_code, '100001');

    const byPhone = await (await fetch(`${baseUrl}/api/orders/lookup?query=0911223344`)).json();
    assert.ok(byPhone.orders.some((o) => o.uuid === order.uuid), 'Lookup by phone finds order');

    console.log('6. Sold Out toggle, menu edit & order rejection check...');
    const fries = menuData.items.find((i) => i.name === 'French Fries');
    const toggleRes = await fetch(`${baseUrl}/api/admin/menu/${fries.id}/availability`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: cookieHeader },
      body: JSON.stringify({ is_available: false }),
    });
    assert.equal((await toggleRes.json()).item.is_available, false);

    const hiddenMenu = await (await fetch(`${baseUrl}/api/menu`)).json();
    assert.ok(!hiddenMenu.items.some((i) => i.id === fries.id), 'OFF item is hidden from customer /api/menu query');

    const soldOutOrderRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customer_name: 'Late Buyer',
        customer_phone: '0911998877',
        order_type: 'TAKEAWAY',
        payment_method: 'TELEBIRR_TRANSFER',
        items: [{ menu_item_id: fries.id, quantity: 1 }],
      }),
    });
    assert.equal(soldOutOrderRes.status, 409, 'Ordering a Sold Out item is blocked with 409');

    const takeawayRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customer_name: 'Selam Tadesse',
        customer_phone: '0973103721',
        order_type: 'TAKEAWAY',
        payment_method: 'TELEBIRR_TRANSFER',
        items: [{ menu_item_id: chechebsa.id, quantity: 1 }],
      }),
    });
    const takeawayOrder = (await takeawayRes.json()).order;
    assert.equal(takeawayOrder.id, 100002, 'Second order increments by +1 to 100002');
    assert.equal(takeawayOrder.short_code, '100002', 'Second order short_code is 100002');
    assert.equal(takeawayOrder.delivery_fee_etb, 0, 'Takeaway has 0 delivery fee');

    const rejectRes = await fetch(`${baseUrl}/api/admin/orders/${takeawayOrder.id}/reject`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieHeader },
      body: JSON.stringify({ reason: 'Out of Stock' }),
    });
    const rejected = (await rejectRes.json()).order;
    assert.equal(rejected.status, 'REJECTED');
    assert.equal(rejected.rejection_reason, 'Out of Stock');

    const bootRes = await (await fetch(`${baseUrl}/api/admin/bootstrap`, { headers: { Cookie: cookieHeader } })).json();
    assert.equal(bootRes.summary.completedOrdersToday, 1);
    assert.equal(bootRes.summary.completedRevenueEtb, 1690);
    assert.equal(bootRes.summary.rejectedOrdersToday, 1);

    console.log('7. Admin dish image upload & preservation check...');
    const unauthUpload = await fetch(`${baseUrl}/api/admin/upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'image/png' },
      body: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]),
    });
    assert.equal(unauthUpload.status, 401, 'Unauthenticated upload returns 401');

    const badUpload = await fetch(`${baseUrl}/api/admin/upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'image/png', Cookie: cookieHeader },
      body: Buffer.from('not-actually-a-png-file'),
    });
    assert.equal(badUpload.status, 400, 'Fake image payload is rejected with 400');

    // Minimal valid 1x1 PNG bytes
    const pngBytes = Buffer.from(
      '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
      'hex'
    );
    const uploadRes = await fetch(`${baseUrl}/api/admin/upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'image/png', Cookie: cookieHeader },
      body: pngBytes,
    });
    assert.equal(uploadRes.status, 201, 'Valid PNG upload succeeds');
    const uploaded = await uploadRes.json();
    assert.ok(uploaded.image_url.startsWith('/uploads/menu/'), 'Returns /uploads/menu/... URL');

    const servedImg = await fetch(`${baseUrl}${uploaded.image_url}`);
    assert.equal(servedImg.status, 200, 'Uploaded image is served statically');

    const uploadedFilePath = path.resolve(__dirname, '..', 'public', uploaded.image_url.replace(/^\//, ''));
    try {
      const createdDish = await (
        await fetch(`${baseUrl}/api/admin/menu`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: cookieHeader },
          body: JSON.stringify({
            category: 'Burger',
            name: 'Uploaded Photo Burger',
            description: 'Freshly uploaded photo test',
            price_etb: 790,
            image_url: uploaded.image_url,
            is_available: true,
          }),
        })
      ).json();
      assert.equal(createdDish.item.image_url, uploaded.image_url);

      const updatedDish = await (
        await fetch(`${baseUrl}/api/admin/menu/${createdDish.item.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', Cookie: cookieHeader },
          body: JSON.stringify({
            category: 'Burger',
            name: 'Uploaded Photo Burger Updated',
            description: 'Still keeps uploaded photo',
            price_etb: 810,
            image_url: createdDish.item.image_url,
            is_available: true,
          }),
        })
      ).json();
      assert.equal(updatedDish.item.image_url, uploaded.image_url, 'Editing dish preserves existing image');
    } finally {
      if (fs.existsSync(uploadedFilePath)) fs.unlinkSync(uploadedFilePath);
    }

    console.log('8. Addis Ababa scheduled discounts & working hours check...');
    // Unit checks for Africa/Addis_Ababa (UTC+3) evaluation
    assert.equal(formatEthiopianTime('09:00'), '3:00 LT');
    assert.equal(formatEthiopianTime('21:00'), '3:00 LT');

    const fixedEatNoon = new Date('2026-12-08T09:00:00Z'); // 12:00 EAT
    const schedDisc = evaluateDiscount(
      { price_etb: 1000, discount_percent: 20, discount_start_at: '2026-12-08T13:00', discount_end_at: '2026-12-08T18:00' },
      fixedEatNoon
    );
    assert.equal(schedDisc.discount_status, 'SCHEDULED');
    assert.equal(schedDisc.discount_active, false);
    assert.equal(schedDisc.effective_price_etb, 1000);

    const activeDisc = evaluateDiscount(
      { price_etb: 1000, discount_percent: 20, discount_start_at: '2026-12-08T11:00', discount_end_at: '2026-12-08T15:00' },
      fixedEatNoon
    );
    assert.equal(activeDisc.discount_status, 'ACTIVE');
    assert.equal(activeDisc.discount_active, true);
    assert.equal(activeDisc.effective_price_etb, 800);

    const expiredDisc = evaluateDiscount(
      { price_etb: 1000, discount_percent: 20, discount_start_at: null, discount_end_at: '2026-12-08T11:30' },
      fixedEatNoon
    );
    assert.equal(expiredDisc.discount_status, 'EXPIRED');
    assert.equal(expiredDisc.discount_active, false);
    assert.equal(expiredDisc.effective_price_etb, 1000);

    // Working hours evaluation in EAT (12:00 EAT = open for 09:00-21:00, closed for 14:00-22:00)
    assert.equal(evaluateWorkingHours({ hours_mode: 'OPEN_24_7', override_mode: 'AUTO' }, fixedEatNoon).is_open, true);
    assert.equal(
      evaluateWorkingHours({ hours_mode: 'CUSTOM', open_time: '09:00', close_time: '21:00', override_mode: 'AUTO' }, fixedEatNoon).is_open,
      true
    );
    assert.equal(
      evaluateWorkingHours({ hours_mode: 'CUSTOM', open_time: '14:00', close_time: '22:00', override_mode: 'AUTO' }, fixedEatNoon).is_open,
      false
    );
    assert.equal(
      evaluateWorkingHours({ hours_mode: 'CUSTOM', open_time: '14:00', close_time: '22:00', override_mode: 'FORCE_OPEN' }, fixedEatNoon).is_open,
      true
    );

    // HTTP check: active discount applies at checkout; expired discount reverts to regular price
    const margarita = menuData.items.find((i) => i.name === 'Margarita');
    const setActiveRes = await fetch(`${baseUrl}/api/admin/menu/${margarita.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: cookieHeader },
      body: JSON.stringify({
        discount_percent: 20,
        discount_start_at: '2020-01-01T00:00',
        discount_end_at: '2099-12-31T23:59',
      }),
    });
    const activeItem = (await setActiveRes.json()).item;
    assert.equal(activeItem.discount_status, 'ACTIVE');
    assert.equal(activeItem.effective_price_etb, 560); // 700 * 0.8 = 560

    const discOrder = (
      await (
        await fetch(`${baseUrl}/api/orders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            customer_name: 'Discount Buyer',
            customer_phone: '0911001122',
            order_type: 'TAKEAWAY',
            payment_method: 'CASH',
            items: [{ menu_item_id: margarita.id, quantity: 1 }],
          }),
        })
      ).json()
    );
    assert.equal(discOrder.order.id, 100003, 'Third order increments by +1 to 100003');
    assert.equal(discOrder.order.short_code, '100003');
    assert.equal(discOrder.order.subtotal_etb, 560, 'Active discount price applied at checkout');

    const adminOrdersList = await (await fetch(`${baseUrl}/api/admin/orders`, { headers: { Cookie: cookieHeader } })).json();
    assert.deepEqual(
      adminOrdersList.orders.map((o) => o.short_code),
      ['100003', '100002', '100001'],
      'Admin orders are sorted newest-first'
    );

    const setExpiredRes = await fetch(`${baseUrl}/api/admin/menu/${margarita.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: cookieHeader },
      body: JSON.stringify({
        discount_percent: 20,
        discount_start_at: '2020-01-01T00:00',
        discount_end_at: '2020-02-01T00:00',
      }),
    });
    const expiredItem = (await setExpiredRes.json()).item;
    assert.equal(expiredItem.discount_status, 'EXPIRED');
    assert.equal(expiredItem.effective_price_etb, 700, 'Expired discount reverts to regular price');

    // HTTP check: Force Closed blocks checkout with 403, Force Open / 24-7 re-enables it
    const forceCloseRes = await fetch(`${baseUrl}/api/admin/settings/hours`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: cookieHeader },
      body: JSON.stringify({
        hours_mode: 'CUSTOM',
        open_time: '09:00',
        close_time: '21:00',
        override_mode: 'FORCE_CLOSED',
      }),
    });
    assert.equal(forceCloseRes.status, 200);
    assert.equal((await forceCloseRes.json()).storeStatus.is_open, false);

    const closedOrderRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customer_name: 'Closed Buyer',
        customer_phone: '0911001122',
        order_type: 'TAKEAWAY',
        payment_method: 'CASH',
        items: [{ menu_item_id: margarita.id, quantity: 1 }],
      }),
    });
    assert.equal(closedOrderRes.status, 403, 'Closed mode blocks checkout on backend API');
    assert.equal((await closedOrderRes.json()).storeClosed, true);

    const badSocialRes = await fetch(`${baseUrl}/api/admin/settings/hours`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: cookieHeader },
      body: JSON.stringify({
        hours_mode: 'OPEN_24_7',
        open_time: '09:00',
        close_time: '21:00',
        override_mode: 'AUTO',
        tiktok_url: 'javascript:alert(1)',
      }),
    });
    assert.equal(badSocialRes.status, 400, 'Rejects non-HTTP social URLs');

    const reopenRes = await fetch(`${baseUrl}/api/admin/settings/hours`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: cookieHeader },
      body: JSON.stringify({
        hours_mode: 'OPEN_24_7',
        open_time: '09:00',
        close_time: '21:00',
        override_mode: 'AUTO',
        tiktok_url: 'https://www.tiktok.com/@diamondtable',
        instagram_url: 'https://www.instagram.com/diamondtable',
      }),
    });
    const reopenJson = await reopenRes.json();
    assert.equal(reopenJson.storeStatus.is_open, true);
    assert.equal(reopenJson.socialLinks.tiktok_url, 'https://www.tiktok.com/@diamondtable');
    assert.equal(reopenJson.socialLinks.instagram_url, 'https://www.instagram.com/diamondtable');

    const menuWithSocials = await (await fetch(`${baseUrl}/api/menu`)).json();
    assert.equal(menuWithSocials.socialLinks.tiktok_url, 'https://www.tiktok.com/@diamondtable');
    assert.equal(menuWithSocials.socialLinks.instagram_url, 'https://www.instagram.com/diamondtable');

    console.log('ALL TESTS PASSED!');
  } finally {
    server.close();
    repo.db.close();
    for (const suffix of ['', '-wal', '-shm']) {
      if (fs.existsSync(TEST_DB + suffix)) fs.unlinkSync(TEST_DB + suffix);
    }
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
