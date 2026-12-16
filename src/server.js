require('dotenv').config();
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const cookieParser = require('cookie-parser');

const repo = require('./db/database');
const { seedIfEmpty } = require('./db/seed');
const auth = require('./middleware/auth');
const hub = require('./realtime/hub');
const { parseAddisDateTimeMs } = require('./utils/addisTime');

function createApp() {
  seedIfEmpty();

  const app = express();
  const VIEWS_DIR = path.join(__dirname, '..', 'views');
  const PUBLIC_DIR = path.join(__dirname, '..', 'public');
  const MENU_UPLOAD_DIR = path.join(PUBLIC_DIR, 'uploads', 'menu');
  fs.mkdirSync(MENU_UPLOAD_DIR, { recursive: true });

  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use(express.static(PUBLIC_DIR));

// ==================== PUBLIC ROUTES ====================

app.get('/', (req, res) => {
  res.sendFile(path.join(VIEWS_DIR, 'index.html'));
});

app.get('/order', (req, res) => {
  res.sendFile(path.join(VIEWS_DIR, 'order.html'));
});

app.get('/order/:uuid', (req, res) => {
  res.sendFile(path.join(VIEWS_DIR, 'order.html'));
});

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', restaurant: 'Diamond Table' });
});

app.get('/api/menu', (req, res) => {
  const categories = repo.listCategories();
  const items = repo.listMenuItems({ includeUnavailable: false });
  const zones = repo.listZones({ activeOnly: true });
  const settings = repo.getSettings();
  const storeStatus = repo.getStoreStatus();
  const socialLinks = {
    tiktok_url: settings.tiktok_url || '',
    instagram_url: settings.instagram_url || '',
  };
  res.json({ categories, items, zones, storeStatus, socialLinks });
});

app.get('/api/menu/stream', (req, res) => {
  hub.subscribeMenu(req, res);
});

app.get('/api/orders/lookup', (req, res) => {
  const q = String(req.query?.query || '').trim();
  if (q.length < 4) {
    return res.status(400).json({ error: 'Enter an Order ID (e.g. DT-8B72) or phone number.' });
  }
  const orders = repo.lookupOrders(q);
  return res.json({ orders });
});

app.get('/api/orders/:uuid', (req, res) => {
  const uuid = String(req.params.uuid || '').trim();
  if (!uuid || uuid.length < 16) {
    return res.status(404).json({ error: 'Order not found' });
  }
  const order = repo.getOrderByUuid(uuid);
  if (!order) {
    return res.status(404).json({ error: 'Order not found' });
  }
  return res.json({ order });
});

app.get('/api/orders/:uuid/stream', (req, res) => {
  const uuid = String(req.params.uuid || '').trim();
  const order = repo.getOrderByUuid(uuid);
  if (!order) {
    return res.status(404).json({ error: 'Order not found' });
  }
  return hub.subscribeOrder(uuid, req, res);
});

app.post('/api/orders', (req, res) => {
  try {
    const storeStatus = repo.getStoreStatus();
    if (!storeStatus.is_open) {
      return res.status(403).json({
        error: storeStatus.closed_message,
        storeClosed: true,
        storeStatus,
      });
    }

    const {
      customer_name,
      customer_phone,
      order_type,
      zone_id,
      landmark,
      payment_method,
      order_notes,
      items,
    } = req.body || {};

    const cleanName = String(customer_name || '').trim();
    const cleanPhone = String(customer_phone || '').trim();
    const cleanType = String(order_type || '').toUpperCase();
    const cleanPayment = String(payment_method || '').toUpperCase();
    const cleanLandmark = String(landmark || '').trim();
    const cleanNotes = String(order_notes || '').trim();

    if (cleanName.length < 2) {
      return res.status(400).json({ error: 'Please enter your full name.' });
    }
    if (cleanPhone.replace(/\D/g, '').length < 9) {
      return res.status(400).json({ error: 'Please enter a valid Ethiopian phone number.' });
    }
    if (!['DELIVERY', 'TAKEAWAY'].includes(cleanType)) {
      return res.status(400).json({ error: 'Order type must be DELIVERY or TAKEAWAY.' });
    }
    if (!['CASH', 'TELEBIRR_TRANSFER'].includes(cleanPayment)) {
      return res.status(400).json({ error: 'Invalid payment method selected.' });
    }
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'Your cart is empty.' });
    }

    let resolvedZoneId = null;
    let zoneName = 'Takeaway (No Delivery)';
    let deliveryFeeEtb = 0;

    if (cleanType === 'DELIVERY') {
      const zone = repo.getZoneById(Number(zone_id));
      if (!zone || !zone.is_active) {
        return res.status(400).json({ error: 'Please select a valid delivery neighborhood / zone.' });
      }
      if (cleanLandmark.length < 3) {
        return res.status(400).json({ error: 'Please provide your exact address or nearby landmark for delivery.' });
      }
      resolvedZoneId = zone.id;
      zoneName = zone.name;
      deliveryFeeEtb = zone.fee_etb;
    }

    // Recompute all prices server-side and verify real-time item availability
    const resolvedItems = [];
    let subtotalEtb = 0;

    for (const entry of items) {
      const itemId = Number(entry?.menu_item_id);
      const qty = Math.floor(Number(entry?.quantity));
      if (!Number.isFinite(itemId) || !Number.isFinite(qty) || qty < 1 || qty > 50) {
        return res.status(400).json({ error: 'Invalid cart item quantity.' });
      }
      const dbItem = repo.getMenuItemById(itemId);
      if (!dbItem) {
        return res.status(400).json({ error: 'One or more selected menu items could not be found.' });
      }
      if (!dbItem.is_available) {
        return res.status(409).json({
          error: `"${dbItem.name}" is no longer available. Please remove it from your cart to continue.`,
          soldOutItemId: dbItem.id,
        });
      }
      const unitPrice = Number(dbItem.effective_price_etb ?? dbItem.price_etb);
      const lineTotal = unitPrice * qty;
      subtotalEtb += lineTotal;
      resolvedItems.push({
        menu_item_id: dbItem.id,
        item_name: dbItem.name,
        unit_price_etb: unitPrice,
        quantity: qty,
        line_total_etb: lineTotal,
      });
    }

    const grandTotalEtb = subtotalEtb + deliveryFeeEtb;
    const uuid = `ord_${crypto.randomUUID().replace(/-/g, '')}`;

    const order = repo.createOrderTransaction({
      uuid,
      shortCode: '',
      customerName: cleanName,
      customerPhone: cleanPhone,
      orderType: cleanType,
      zoneId: resolvedZoneId,
      zoneName,
      landmark: cleanLandmark,
      paymentMethod: cleanPayment,
      orderNotes: cleanNotes,
      subtotalEtb,
      deliveryFeeEtb,
      grandTotalEtb,
      resolvedItems,
    });

    const summary = repo.getDailySummary();
    hub.broadcastOrderEvent('order_created', order, summary);

    return res.status(201).json({ order });
  } catch (err) {
    console.error('Create order error:', err);
    return res.status(500).json({ error: 'Could not place order. Please try again.' });
  }
});

// ==================== HIDDEN & PROTECTED ADMIN ROUTES ====================

app.get('/admin', (req, res) => {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  if (!auth.isAdminAuthenticated(req)) {
    return res.sendFile(path.join(VIEWS_DIR, 'admin-login.html'));
  }
  return res.sendFile(path.join(VIEWS_DIR, 'admin-dashboard.html'));
});

app.post('/api/admin/login', (req, res) => {
  const rate = auth.checkLoginRateLimit(req);
  if (rate.limited) {
    return res.status(429).json({
      error: `Too many failed login attempts. Try again in ${rate.retryAfterSeconds} seconds.`,
      retryAfterSeconds: rate.retryAfterSeconds,
    });
  }

  const password = String(req.body?.password || '');
  if (!auth.verifyPasswordConstantTime(password)) {
    auth.recordFailedLogin(rate.ip);
    return res.status(401).json({ error: 'Invalid admin password.' });
  }

  auth.clearFailedLogins(rate.ip);
  const token = auth.createSessionToken();
  auth.setSessionCookie(res, token);
  return res.json({ ok: true });
});

app.post('/api/admin/logout', (req, res) => {
  auth.clearSessionCookie(res);
  return res.json({ ok: true });
});

// All remaining /api/admin/* endpoints require valid HTTP-only session cookie
app.use('/api/admin', auth.requireAdminApi);

app.get('/api/admin/bootstrap', (req, res) => {
  const orders = repo.listOrders({ limit: 5000 });
  const menu = repo.listMenuItems({ includeUnavailable: true });
  const categories = repo.listCategories();
  const zones = repo.listZones({ activeOnly: false });
  const summary = repo.getDailySummary();
  const settings = repo.getSettings();
  const storeStatus = repo.getStoreStatus();
  res.json({ orders, menu, categories, zones, summary, settings, storeStatus });
});

app.get('/api/admin/stream', (req, res) => {
  hub.subscribeAdmin(req, res);
});

app.get('/api/admin/orders', (req, res) => {
  const orders = repo.listOrders({ limit: 5000 });
  const summary = repo.getDailySummary();
  res.json({ orders, summary });
});

app.post('/api/admin/orders/:id/accept', (req, res) => {
  try {
    const id = Number(req.params.id);
    const { delivery_fee_etb } = req.body || {};
    const order = repo.acceptOrder(id, delivery_fee_etb);
    if (!order) return res.status(404).json({ error: 'Order not found' });
    const summary = repo.getDailySummary();
    hub.broadcastOrderEvent('order_updated', order, summary);
    return res.json({ order, summary });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.post('/api/admin/orders/:id/reject', (req, res) => {
  try {
    const id = Number(req.params.id);
    const { reason } = req.body || {};
    const order = repo.rejectOrder(id, reason);
    if (!order) return res.status(404).json({ error: 'Order not found' });
    const summary = repo.getDailySummary();
    hub.broadcastOrderEvent('order_updated', order, summary);
    return res.json({ order, summary });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.post('/api/admin/orders/:id/status', (req, res) => {
  try {
    const id = Number(req.params.id);
    const status = String(req.body?.status || '').toUpperCase();
    const order = repo.advanceOrderStatus(id, status);
    if (!order) return res.status(404).json({ error: 'Order not found' });
    const summary = repo.getDailySummary();
    hub.broadcastOrderEvent('order_updated', order, summary);
    return res.json({ order, summary });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.patch('/api/admin/menu/:id/availability', (req, res) => {
  const id = Number(req.params.id);
  const { is_available } = req.body || {};
  const item = repo.toggleMenuItemAvailability(id, is_available);
  if (!item) return res.status(404).json({ error: 'Menu item not found' });
  hub.broadcastMenuUpdate(item);
  return res.json({ item });
});

const IMAGE_MIME_EXT = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

function hasValidImageSignature(buf, mime) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return false;
  if (mime === 'image/jpeg' || mime === 'image/jpg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mime === 'image/png') {
    return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (mime === 'image/gif') {
    const hdr = buf.subarray(0, 6).toString('ascii');
    return hdr === 'GIF87a' || hdr === 'GIF89a';
  }
  if (mime === 'image/webp') {
    return buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
  }
  return false;
}

app.post(
  '/api/admin/upload',
  express.raw({ type: Object.keys(IMAGE_MIME_EXT), limit: '5mb' }),
  (req, res) => {
    const mime = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    const ext = IMAGE_MIME_EXT[mime];
    if (!ext) {
      return res.status(400).json({ error: 'Unsupported image type. Please upload JPG, PNG, WebP, or GIF.' });
    }
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      return res.status(400).json({ error: 'No image data received.' });
    }
    if (!hasValidImageSignature(req.body, mime)) {
      return res.status(400).json({ error: 'Uploaded file is not a valid image.' });
    }
    const filename = `dish-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`;
    fs.writeFileSync(path.join(MENU_UPLOAD_DIR, filename), req.body);
    return res.status(201).json({ image_url: `/uploads/menu/${filename}` });
  }
);

function parseAndValidateDiscount(fields) {
  const pct = fields.discount_percent !== undefined ? Number(fields.discount_percent) : 0;
  if (!Number.isFinite(pct) || pct < 0 || pct > 90) {
    return { error: 'Discount percentage must be between 0 and 90.' };
  }
  const startRaw = fields.discount_start_at ? String(fields.discount_start_at).trim() : null;
  const endRaw = fields.discount_end_at ? String(fields.discount_end_at).trim() : null;
  const startMs = startRaw ? parseAddisDateTimeMs(startRaw) : null;
  const endMs = endRaw ? parseAddisDateTimeMs(endRaw) : null;
  if (startRaw && startMs === null) {
    return { error: 'Invalid Discount Start Date & Time format.' };
  }
  if (endRaw && endMs === null) {
    return { error: 'Invalid Discount End Date & Time format.' };
  }
  if (startMs !== null && endMs !== null && endMs <= startMs) {
    return { error: 'Discount End Date & Time must be after Start Date & Time.' };
  }
  return {
    discount_percent: Math.round(pct),
    discount_start_at: startRaw,
    discount_end_at: endRaw,
  };
}

function validateSocialUrl(raw, label) {
  const val = String(raw || '').trim();
  if (!val) return { value: '' };
  try {
    const parsed = new URL(val);
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      return { error: `${label} must start with https:// or http://` };
    }
    return { value: parsed.toString() };
  } catch {
    return { error: `Please enter a valid ${label} (including https://).` };
  }
}

app.put('/api/admin/settings/hours', (req, res) => {
  const { hours_mode, open_time, close_time, override_mode, tiktok_url, instagram_url } = req.body || {};
  if (!['OPEN_24_7', 'CUSTOM'].includes(hours_mode)) {
    return res.status(400).json({ error: 'hours_mode must be OPEN_24_7 or CUSTOM.' });
  }
  if (!['AUTO', 'FORCE_OPEN', 'FORCE_CLOSED'].includes(override_mode)) {
    return res.status(400).json({ error: 'override_mode must be AUTO, FORCE_OPEN, or FORCE_CLOSED.' });
  }
  const timeRe = /^([01]\d|2[0-3]):([0-5]\d)$/;
  const cleanOpen = String(open_time || '09:00').trim();
  const cleanClose = String(close_time || '21:00').trim();
  if (hours_mode === 'CUSTOM' && (!timeRe.test(cleanOpen) || !timeRe.test(cleanClose))) {
    return res.status(400).json({ error: 'Opening and Closing times must be in HH:mm format.' });
  }

  let cleanTiktok;
  if (tiktok_url !== undefined) {
    const tCheck = validateSocialUrl(tiktok_url, 'TikTok Profile URL');
    if (tCheck.error) return res.status(400).json({ error: tCheck.error });
    cleanTiktok = tCheck.value;
  }

  let cleanInstagram;
  if (instagram_url !== undefined) {
    const iCheck = validateSocialUrl(instagram_url, 'Instagram Profile URL');
    if (iCheck.error) return res.status(400).json({ error: iCheck.error });
    cleanInstagram = iCheck.value;
  }

  const settings = repo.updateSettings({
    hours_mode,
    open_time: cleanOpen,
    close_time: cleanClose,
    override_mode,
    tiktok_url: cleanTiktok,
    instagram_url: cleanInstagram,
  });
  const storeStatus = repo.getStoreStatus();
  const socialLinks = {
    tiktok_url: settings.tiktok_url || '',
    instagram_url: settings.instagram_url || '',
  };
  hub.broadcastStoreStatus(storeStatus, socialLinks);
  return res.json({ settings, storeStatus, socialLinks });
});

app.post('/api/admin/menu', (req, res) => {
  const { category, name, description, price_etb, image_url, is_available } = req.body || {};
  if (!category || !name || !Number.isFinite(Number(price_etb)) || Number(price_etb) <= 0) {
    return res.status(400).json({ error: 'Category, name, and valid positive price (ETB) are required.' });
  }
  const disc = parseAndValidateDiscount(req.body || {});
  if (disc.error) return res.status(400).json({ error: disc.error });

  const item = repo.createMenuItem({
    category,
    name,
    description,
    price_etb: Math.round(Number(price_etb)),
    image_url,
    is_available: is_available !== false,
    ...disc,
  });
  hub.broadcastMenuUpdate(item);
  return res.status(201).json({ item });
});

app.put('/api/admin/menu/:id', (req, res) => {
  const id = Number(req.params.id);
  const fields = req.body || {};
  if (fields.price_etb !== undefined && (!Number.isFinite(Number(fields.price_etb)) || Number(fields.price_etb) <= 0)) {
    return res.status(400).json({ error: 'Price (ETB) must be a positive number.' });
  }
  const discountUpdates = {};
  if (
    fields.discount_percent !== undefined ||
    fields.discount_start_at !== undefined ||
    fields.discount_end_at !== undefined
  ) {
    const disc = parseAndValidateDiscount(fields);
    if (disc.error) return res.status(400).json({ error: disc.error });
    Object.assign(discountUpdates, disc);
  }

  const item = repo.updateMenuItem(id, {
    ...fields,
    ...discountUpdates,
    price_etb: fields.price_etb !== undefined ? Math.round(Number(fields.price_etb)) : undefined,
  });
  if (!item) return res.status(404).json({ error: 'Menu item not found' });
  hub.broadcastMenuUpdate(item);
  return res.json({ item });
  });

  app.use((err, req, res, next) => {
    if (err && err.type === 'entity.too.large') {
      return res.status(413).json({ error: 'Image file is too large (max 5MB).' });
    }
    return next(err);
  });

  return app;
}

if (require.main === module) {
  const PORT = Number(process.env.PORT) || 3000;
  const app = createApp();
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Diamond Table Ordering Server running at http://localhost:${PORT} (LAN: 0.0.0.0:${PORT})`);
  });
}

module.exports = { createApp };
