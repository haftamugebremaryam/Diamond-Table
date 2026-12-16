const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const { evaluateDiscount, evaluateWorkingHours } = require('../utils/addisTime');

/**
 * Database abstraction backed by SQLite (via built-in node:sqlite) for local
 * development and single-node deployments. Structured cleanly behind repository
 * methods so swapping to PostgreSQL (`pg`) in production requires changing
 * only this module while keeping all routes and business logic unchanged.
 */

const DB_PATH = path.resolve(process.cwd(), process.env.SQLITE_PATH || './data/diamond_table.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA busy_timeout = 5000;');
db.exec('PRAGMA foreign_keys = ON;');

function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      slug TEXT NOT NULL UNIQUE,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS menu_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      price_etb INTEGER NOT NULL,
      image_url TEXT NOT NULL DEFAULT '',
      is_available INTEGER NOT NULL DEFAULT 1,
      discount_percent INTEGER NOT NULL DEFAULT 0,
      discount_start_at TEXT DEFAULT NULL,
      discount_end_at TEXT DEFAULT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS restaurant_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      hours_mode TEXT NOT NULL DEFAULT 'OPEN_24_7' CHECK (hours_mode IN ('OPEN_24_7', 'CUSTOM')),
      open_time TEXT NOT NULL DEFAULT '09:00',
      close_time TEXT NOT NULL DEFAULT '21:00',
      override_mode TEXT NOT NULL DEFAULT 'AUTO' CHECK (override_mode IN ('AUTO', 'FORCE_OPEN', 'FORCE_CLOSED')),
      tiktok_url TEXT NOT NULL DEFAULT '',
      instagram_url TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    INSERT OR IGNORE INTO restaurant_settings (id, hours_mode, open_time, close_time, override_mode)
    VALUES (1, 'OPEN_24_7', '09:00', '21:00', 'AUTO');

    CREATE TABLE IF NOT EXISTS delivery_zones (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      fee_etb INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      uuid TEXT NOT NULL UNIQUE,
      short_code TEXT NOT NULL,
      customer_name TEXT NOT NULL,
      customer_phone TEXT NOT NULL,
      order_type TEXT NOT NULL CHECK (order_type IN ('DELIVERY', 'TAKEAWAY')),
      zone_id INTEGER,
      zone_name TEXT NOT NULL DEFAULT '',
      landmark TEXT NOT NULL DEFAULT '',
      payment_method TEXT NOT NULL CHECK (payment_method IN ('CASH', 'TELEBIRR_TRANSFER')),
      order_notes TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'PENDING'
        CHECK (status IN ('PENDING', 'PREPARING', 'READY', 'COMPLETED', 'REJECTED')),
      rejection_reason TEXT NOT NULL DEFAULT '',
      subtotal_etb INTEGER NOT NULL,
      delivery_fee_etb INTEGER NOT NULL DEFAULT 0,
      grand_total_etb INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (zone_id) REFERENCES delivery_zones(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL,
      menu_item_id INTEGER,
      item_name TEXT NOT NULL,
      unit_price_etb INTEGER NOT NULL,
      quantity INTEGER NOT NULL,
      line_total_etb INTEGER NOT NULL,
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
      FOREIGN KEY (menu_item_id) REFERENCES menu_items(id) ON DELETE SET NULL
    );

    CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
    CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at);
    CREATE INDEX IF NOT EXISTS idx_orders_uuid ON orders(uuid);
  `);

  // Safe migrations for existing databases created before scheduled discounts
  const cols = new Set(db.prepare('PRAGMA table_info(menu_items)').all().map((c) => c.name));
  if (!cols.has('discount_percent')) {
    db.exec('ALTER TABLE menu_items ADD COLUMN discount_percent INTEGER NOT NULL DEFAULT 0;');
  }
  if (!cols.has('discount_start_at')) {
    db.exec('ALTER TABLE menu_items ADD COLUMN discount_start_at TEXT DEFAULT NULL;');
  }
  if (!cols.has('discount_end_at')) {
    db.exec('ALTER TABLE menu_items ADD COLUMN discount_end_at TEXT DEFAULT NULL;');
  }

  const settingCols = new Set(db.prepare('PRAGMA table_info(restaurant_settings)').all().map((c) => c.name));
  if (!settingCols.has('tiktok_url')) {
    db.exec("ALTER TABLE restaurant_settings ADD COLUMN tiktok_url TEXT NOT NULL DEFAULT '';");
  }
  if (!settingCols.has('instagram_url')) {
    db.exec("ALTER TABLE restaurant_settings ADD COLUMN instagram_url TEXT NOT NULL DEFAULT '';");
  }

  // Ensure order IDs start at 100001 when the orders table is empty
  const maxOrder = db.prepare('SELECT COALESCE(MAX(id), 0) as max_id FROM orders').get().max_id;
  const seqTableExists = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'sqlite_sequence'")
    .get();
  if (seqTableExists) {
    const seqRow = db.prepare("SELECT seq FROM sqlite_sequence WHERE name = 'orders'").get();
    if (!seqRow) {
      db.prepare("INSERT INTO sqlite_sequence (name, seq) VALUES ('orders', ?)").run(Math.max(100000, maxOrder));
    } else if (seqRow.seq < 100000 && maxOrder < 100000) {
      db.prepare("UPDATE sqlite_sequence SET seq = 100000 WHERE name = 'orders'").run();
    }
  }
}

function hydrateMenuItem(row) {
  if (!row) return null;
  const discount = evaluateDiscount(row);
  return {
    ...row,
    is_available: Boolean(row.is_available),
    ...discount,
  };
}

function hydrateOrder(orderRow) {
  if (!orderRow) return null;
  const items = db
    .prepare(
      `SELECT id, menu_item_id, item_name, unit_price_etb, quantity, line_total_etb
       FROM order_items WHERE order_id = ? ORDER BY id ASC`
    )
    .all(orderRow.id);
  return { ...orderRow, items };
}

const repo = {
  db,
  initSchema,

  listCategories() {
    return db.prepare('SELECT id, name, slug, sort_order FROM categories ORDER BY sort_order ASC, id ASC').all();
  },

  listMenuItems({ includeUnavailable = true } = {}) {
    const sql = includeUnavailable
      ? 'SELECT * FROM menu_items ORDER BY sort_order ASC, id ASC'
      : 'SELECT * FROM menu_items WHERE is_available = 1 ORDER BY sort_order ASC, id ASC';
    return db.prepare(sql).all().map(hydrateMenuItem);
  },

  getMenuItemById(id) {
    const row = db.prepare('SELECT * FROM menu_items WHERE id = ?').get(id);
    return hydrateMenuItem(row);
  },

  createMenuItem({
    category,
    name,
    description,
    price_etb,
    image_url,
    is_available = true,
    discount_percent = 0,
    discount_start_at = null,
    discount_end_at = null,
    sort_order = 100,
  }) {
    const stmt = db.prepare(`
      INSERT INTO menu_items (
        category, name, description, price_etb, image_url, is_available,
        discount_percent, discount_start_at, discount_end_at, sort_order
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const result = stmt.run(
      category.trim(),
      name.trim(),
      (description || '').trim(),
      Number(price_etb),
      (image_url || '').trim(),
      is_available ? 1 : 0,
      Math.max(0, Math.min(90, Math.round(Number(discount_percent || 0)))),
      discount_start_at ? String(discount_start_at).trim() : null,
      discount_end_at ? String(discount_end_at).trim() : null,
      Number(sort_order) || 100
    );
    return repo.getMenuItemById(result.lastInsertRowid);
  },

  updateMenuItem(id, fields) {
    const existing = repo.getMenuItemById(id);
    if (!existing) return null;
    const next = {
      category: fields.category !== undefined ? String(fields.category).trim() : existing.category,
      name: fields.name !== undefined ? String(fields.name).trim() : existing.name,
      description: fields.description !== undefined ? String(fields.description).trim() : existing.description,
      price_etb: fields.price_etb !== undefined ? Number(fields.price_etb) : existing.price_etb,
      image_url: fields.image_url !== undefined ? String(fields.image_url).trim() : existing.image_url,
      is_available: fields.is_available !== undefined ? (fields.is_available ? 1 : 0) : (existing.is_available ? 1 : 0),
      discount_percent:
        fields.discount_percent !== undefined
          ? Math.max(0, Math.min(90, Math.round(Number(fields.discount_percent || 0))))
          : existing.discount_percent,
      discount_start_at:
        fields.discount_start_at !== undefined
          ? (fields.discount_start_at ? String(fields.discount_start_at).trim() : null)
          : existing.discount_start_at,
      discount_end_at:
        fields.discount_end_at !== undefined
          ? (fields.discount_end_at ? String(fields.discount_end_at).trim() : null)
          : existing.discount_end_at,
    };
    db.prepare(`
      UPDATE menu_items
      SET category = ?, name = ?, description = ?, price_etb = ?, image_url = ?, is_available = ?,
          discount_percent = ?, discount_start_at = ?, discount_end_at = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(
      next.category,
      next.name,
      next.description,
      next.price_etb,
      next.image_url,
      next.is_available,
      next.discount_percent,
      next.discount_start_at,
      next.discount_end_at,
      id
    );
    return repo.getMenuItemById(id);
  },

  getSettings() {
    let row = db.prepare('SELECT * FROM restaurant_settings WHERE id = 1').get();
    if (!row) {
      db.prepare(
        "INSERT OR IGNORE INTO restaurant_settings (id, hours_mode, open_time, close_time, override_mode) VALUES (1, 'OPEN_24_7', '09:00', '21:00', 'AUTO')"
      ).run();
      row = db.prepare('SELECT * FROM restaurant_settings WHERE id = 1').get();
    }
    return row;
  },

  updateSettings({ hours_mode, open_time, close_time, override_mode, tiktok_url, instagram_url }) {
    const current = repo.getSettings();
    const next = {
      hours_mode: hours_mode === 'CUSTOM' ? 'CUSTOM' : (hours_mode === 'OPEN_24_7' ? 'OPEN_24_7' : current.hours_mode),
      open_time: open_time !== undefined ? String(open_time).trim() : current.open_time,
      close_time: close_time !== undefined ? String(close_time).trim() : current.close_time,
      override_mode: ['AUTO', 'FORCE_OPEN', 'FORCE_CLOSED'].includes(override_mode)
        ? override_mode
        : current.override_mode,
      tiktok_url: tiktok_url !== undefined ? String(tiktok_url).trim() : (current.tiktok_url || ''),
      instagram_url: instagram_url !== undefined ? String(instagram_url).trim() : (current.instagram_url || ''),
    };
    db.prepare(`
      UPDATE restaurant_settings
      SET hours_mode = ?, open_time = ?, close_time = ?, override_mode = ?, tiktok_url = ?, instagram_url = ?, updated_at = datetime('now')
      WHERE id = 1
    `).run(next.hours_mode, next.open_time, next.close_time, next.override_mode, next.tiktok_url, next.instagram_url);
    return repo.getSettings();
  },

  getStoreStatus(now = new Date()) {
    return evaluateWorkingHours(repo.getSettings(), now);
  },

  toggleMenuItemAvailability(id, isAvailable) {
    const existing = repo.getMenuItemById(id);
    if (!existing) return null;
    const nextVal = isAvailable === undefined ? (existing.is_available ? 0 : 1) : (isAvailable ? 1 : 0);
    db.prepare("UPDATE menu_items SET is_available = ?, updated_at = datetime('now') WHERE id = ?").run(nextVal, id);
    return repo.getMenuItemById(id);
  },

  listZones({ activeOnly = true } = {}) {
    const sql = activeOnly
      ? 'SELECT * FROM delivery_zones WHERE is_active = 1 ORDER BY sort_order ASC, id ASC'
      : 'SELECT * FROM delivery_zones ORDER BY sort_order ASC, id ASC';
    return db.prepare(sql).all().map((row) => ({ ...row, is_active: Boolean(row.is_active) }));
  },

  getZoneById(id) {
    const row = db.prepare('SELECT * FROM delivery_zones WHERE id = ?').get(id);
    return row ? { ...row, is_active: Boolean(row.is_active) } : null;
  },

  createOrderTransaction({
    uuid,
    shortCode,
    customerName,
    customerPhone,
    orderType,
    zoneId,
    zoneName,
    landmark,
    paymentMethod,
    orderNotes,
    subtotalEtb,
    deliveryFeeEtb,
    grandTotalEtb,
    resolvedItems,
  }) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const orderRes = db
        .prepare(`
          INSERT INTO orders (
            uuid, short_code, customer_name, customer_phone, order_type,
            zone_id, zone_name, landmark, payment_method, order_notes,
            status, subtotal_etb, delivery_fee_etb, grand_total_etb
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?, ?)
        `)
        .run(
          uuid,
          shortCode,
          customerName,
          customerPhone,
          orderType,
          zoneId,
          zoneName,
          landmark,
          paymentMethod,
          orderNotes,
          subtotalEtb,
          deliveryFeeEtb,
          grandTotalEtb
        );

      const orderId = Number(orderRes.lastInsertRowid);
      const numericCode = String(orderId);
      db.prepare('UPDATE orders SET short_code = ? WHERE id = ?').run(numericCode, orderId);
      const insertItem = db.prepare(`
        INSERT INTO order_items (order_id, menu_item_id, item_name, unit_price_etb, quantity, line_total_etb)
        VALUES (?, ?, ?, ?, ?, ?)
      `);

      for (const item of resolvedItems) {
        insertItem.run(orderId, item.menu_item_id, item.item_name, item.unit_price_etb, item.quantity, item.line_total_etb);
      }

      db.exec('COMMIT');
      return repo.getOrderById(orderId);
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  },

  getOrderByUuid(uuid) {
    const row = db.prepare('SELECT * FROM orders WHERE uuid = ?').get(uuid);
    return hydrateOrder(row);
  },

  lookupOrders(rawQuery) {
    const q = String(rawQuery || '').trim();
    if (!q) return [];
    const upper = q.toUpperCase();
    const digits = q.replace(/\D/g, '');

    let rows = [];
    if (q.startsWith('ord_')) {
      rows = db.prepare('SELECT * FROM orders WHERE uuid = ? ORDER BY id DESC LIMIT 10').all(q);
    } else if (/^\d{5,8}$/.test(q)) {
      rows = db.prepare('SELECT * FROM orders WHERE short_code = ? OR id = ? ORDER BY id DESC LIMIT 10').all(q, Number(q));
    } else if (/^(DT-)?[A-F0-9]{4}$/i.test(q)) {
      const code = upper.startsWith('DT-') ? upper : `DT-${upper}`;
      rows = db.prepare('SELECT * FROM orders WHERE UPPER(short_code) = ? ORDER BY id DESC LIMIT 10').all(code);
    }

    if (rows.length === 0 && digits.length >= 6) {
      const tail = digits.slice(-9);
      const candidates = db.prepare('SELECT * FROM orders ORDER BY id DESC LIMIT 500').all();
      rows = candidates.filter((r) => {
        const phoneDigits = String(r.customer_phone || '').replace(/\D/g, '');
        return phoneDigits.endsWith(tail) || phoneDigits.includes(digits);
      }).slice(0, 10);
    }

    if (rows.length === 0) return [];
    const orderIds = rows.map((r) => r.id);
    const placeholders = orderIds.map(() => '?').join(',');
    const itemRows = db
      .prepare(`SELECT order_id, item_name, quantity FROM order_items WHERE order_id IN (${placeholders}) ORDER BY id ASC`)
      .all(...orderIds);
    const itemsByOrder = new Map();
    for (const it of itemRows) {
      if (!itemsByOrder.has(it.order_id)) itemsByOrder.set(it.order_id, []);
      itemsByOrder.get(it.order_id).push(`${it.quantity}× ${it.item_name}`);
    }

    return rows.map((r) => ({
      uuid: r.uuid,
      short_code: r.short_code,
      status: r.status,
      order_type: r.order_type,
      grand_total_etb: r.grand_total_etb,
      created_at: r.created_at,
      item_summary: (itemsByOrder.get(r.id) || []).join(', '),
    }));
  },

  getOrderById(id) {
    const row = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
    return hydrateOrder(row);
  },

  listOrders({ limit = 5000 } = {}) {
    const rows = db
      .prepare('SELECT * FROM orders ORDER BY id DESC LIMIT ?')
      .all(limit);
    if (rows.length === 0) return [];
    const orderIds = rows.map((r) => r.id);
    const placeholders = orderIds.map(() => '?').join(',');
    const itemRows = db
      .prepare(
        `SELECT id, order_id, menu_item_id, item_name, unit_price_etb, quantity, line_total_etb
         FROM order_items WHERE order_id IN (${placeholders}) ORDER BY id ASC`
      )
      .all(...orderIds);

    const itemsByOrder = new Map();
    for (const item of itemRows) {
      if (!itemsByOrder.has(item.order_id)) itemsByOrder.set(item.order_id, []);
      itemsByOrder.get(item.order_id).push(item);
    }
    return rows.map((row) => ({ ...row, items: itemsByOrder.get(row.id) || [] }));
  },

  acceptOrder(id, deliveryFeeOverride) {
    const existing = repo.getOrderById(id);
    if (!existing) return null;
    if (existing.status !== 'PENDING') {
      throw new Error(`Cannot accept order in status ${existing.status}`);
    }
    const fee =
      deliveryFeeOverride !== undefined && deliveryFeeOverride !== null && deliveryFeeOverride !== ''
        ? Math.max(0, Math.round(Number(deliveryFeeOverride)))
        : existing.delivery_fee_etb;
    const nextFee = existing.order_type === 'TAKEAWAY' ? 0 : fee;
    const grandTotal = existing.subtotal_etb + nextFee;

    db.prepare(`
      UPDATE orders
      SET status = 'PREPARING',
          delivery_fee_etb = ?,
          grand_total_etb = ?,
          updated_at = datetime('now')
      WHERE id = ?
    `).run(nextFee, grandTotal, id);

    return repo.getOrderById(id);
  },

  rejectOrder(id, reason) {
    const existing = repo.getOrderById(id);
    if (!existing) return null;
    if (existing.status === 'COMPLETED') {
      throw new Error('Cannot reject a completed order');
    }
    db.prepare(`
      UPDATE orders
      SET status = 'REJECTED',
          rejection_reason = ?,
          updated_at = datetime('now')
      WHERE id = ?
    `).run((reason || 'Order declined by restaurant').trim(), id);
    return repo.getOrderById(id);
  },

  advanceOrderStatus(id, targetStatus) {
    const existing = repo.getOrderById(id);
    if (!existing) return null;
    const allowedTransitions = {
      PENDING: ['PREPARING', 'REJECTED'],
      PREPARING: ['READY', 'COMPLETED'],
      READY: ['COMPLETED'],
      COMPLETED: [],
      REJECTED: [],
    };
    const allowed = allowedTransitions[existing.status] || [];
    if (!allowed.includes(targetStatus)) {
      throw new Error(`Invalid status transition from ${existing.status} to ${targetStatus}`);
    }
    db.prepare("UPDATE orders SET status = ?, updated_at = datetime('now') WHERE id = ?").run(targetStatus, id);
    return repo.getOrderById(id);
  },

  getDailySummary() {
    // Uses local server date for today's summary
    const todayRows = db
      .prepare(`
        SELECT status, COUNT(*) as count, COALESCE(SUM(grand_total_etb), 0) as total_etb
        FROM orders
        WHERE date(created_at, 'localtime') = date('now', 'localtime')
        GROUP BY status
      `)
      .all();

    let totalOrdersToday = 0;
    let activeOrdersToday = 0;
    let completedOrdersToday = 0;
    let rejectedOrdersToday = 0;
    let completedRevenueEtb = 0;
    let grossActiveRevenueEtb = 0;

    for (const row of todayRows) {
      totalOrdersToday += row.count;
      if (row.status === 'COMPLETED') {
        completedOrdersToday += row.count;
        completedRevenueEtb += row.total_etb;
        grossActiveRevenueEtb += row.total_etb;
      } else if (row.status === 'REJECTED') {
        rejectedOrdersToday += row.count;
      } else {
        activeOrdersToday += row.count;
        grossActiveRevenueEtb += row.total_etb;
      }
    }

    return {
      totalOrdersToday,
      activeOrdersToday,
      completedOrdersToday,
      rejectedOrdersToday,
      completedRevenueEtb,
      grossActiveRevenueEtb,
    };
  },
};

module.exports = repo;
