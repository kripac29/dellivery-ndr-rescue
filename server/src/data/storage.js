import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Data files directory
const DATA_DIR = path.resolve(__dirname, '../../data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const PRODUCTS_SEED_FILE = path.join(__dirname, 'products.json');

class StorageEngine {
  constructor() {
    this.data = {
      products: [],
      orders: [],
      sessions: {},
      webhookEvents: []
    };
    this.initialized = false;
  }

  /**
   * Initializes storage directory and loads or seeds the database
   */
  init() {
    if (this.initialized) return;

    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }

    if (fs.existsSync(DB_FILE)) {
      try {
        const fileContent = fs.readFileSync(DB_FILE, 'utf8');
        this.data = JSON.parse(fileContent);
        // Ensure all required collections exist
        if (!Array.isArray(this.data.products)) this.data.products = [];
        if (!Array.isArray(this.data.orders)) this.data.orders = [];
        if (!this.data.sessions || typeof this.data.sessions !== 'object') this.data.sessions = {};
        if (!Array.isArray(this.data.webhookEvents)) this.data.webhookEvents = [];
      } catch (err) {
        console.error('Error reading db.json, re-seeding products:', err);
        this.seedProducts();
      }
    } else {
      this.seedProducts();
    }

    // If products were empty for some reason, re-seed
    if (this.data.products.length === 0) {
      this.seedProducts();
    }

    this.initialized = true;
  }

  seedProducts() {
    try {
      const seedContent = fs.readFileSync(PRODUCTS_SEED_FILE, 'utf8');
      this.data.products = JSON.parse(seedContent);
    } catch (err) {
      console.error('Failed to load seed products.json:', err);
      this.data.products = [];
    }
    this.persist();
  }

  /**
   * Atomically persists data to disk to avoid data corruption
   */
  persist() {
    try {
      const tmpFile = `${DB_FILE}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`;
      fs.writeFileSync(tmpFile, JSON.stringify(this.data, null, 2), 'utf8');
      try {
        fs.renameSync(tmpFile, DB_FILE);
      } catch (renameErr) {
        // Fallback for transient Windows file locks
        fs.copyFileSync(tmpFile, DB_FILE);
        if (fs.existsSync(tmpFile)) {
          fs.unlinkSync(tmpFile);
        }
      }
    } catch (err) {
      console.error('Error writing to storage db.json:', err);
    }
  }

  // --- Product Methods ---
  getProducts() {
    this.init();
    return [...this.data.products];
  }

  getProductById(id) {
    this.init();
    return this.data.products.find(p => p.id === id || String(p.number) === String(id));
  }

  getProductByNumber(number) {
    this.init();
    return this.data.products.find(p => Number(p.number) === Number(number));
  }

  decrementProductStock(id, quantity) {
    this.init();
    const product = this.data.products.find(p => p.id === id);
    if (!product) return false;
    if (product.stock < quantity) return false;

    product.stock -= quantity;
    this.persist();
    return true;
  }

  // --- Order Methods ---
  getOrders() {
    this.init();
    // Return sorted newest first
    return [...this.data.orders].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }

  getOrderById(orderId) {
    this.init();
    if (!orderId) return null;
    const cleanId = String(orderId).trim().toUpperCase();
    return this.data.orders.find(o => o.id.toUpperCase() === cleanId);
  }

  /**
   * Creates an order with duplicate confirmation protection
   * @param {Object} orderData Order details
   * @param {string} [idempotencyKey] Optional unique key to prevent duplicate creation
   */
  createOrder(orderData, idempotencyKey = null) {
    this.init();

    // Check for duplicate by idempotency key
    if (idempotencyKey) {
      const existing = this.data.orders.find(o => o.idempotencyKey === idempotencyKey);
      if (existing) {
        return { order: existing, isDuplicate: true };
      }
    }

    // Verify stock availability
    const product = this.getProductById(orderData.productId);
    if (!product) {
      throw new Error(`Product not found: ${orderData.productId}`);
    }

    if (product.stock < orderData.quantity) {
      throw new Error(`Insufficient stock for ${product.name}. Available: ${product.stock}, requested: ${orderData.quantity}`);
    }

    // Decrement stock
    this.decrementProductStock(product.id, orderData.quantity);

    // Generate a guaranteed unique Order ID
    let orderId = orderData.id;
    if (!orderId) {
      let attempts = 0;
      do {
        orderId = `WA-${Math.floor(1000 + Math.random() * 9000)}`;
        attempts++;
      } while (this.data.orders.some(o => o.id.toUpperCase() === orderId.toUpperCase()) && attempts < 100);

      if (attempts >= 100) {
        orderId = `WA-${Date.now().toString().slice(-6)}`;
      }
    }

    const newOrder = {
      id: orderId,
      idempotencyKey: idempotencyKey || orderId,
      customer: {
        name: orderData.customer.name.trim(),
        phone: orderData.customer.phone.trim(),
        address: orderData.customer.address.trim()
      },
      product: {
        id: product.id,
        name: product.name,
        unitPrice: product.price,
        currency: product.currency || 'USD'
      },
      quantity: Number(orderData.quantity),
      total: Number((product.price * orderData.quantity).toFixed(2)),
      status: orderData.status || 'PENDING', // PENDING, PROCESSING, SHIPPED, DELIVERED, CANCELLED
      stockRestored: false,
      notes: orderData.notes || '',
      createdAt: orderData.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    this.data.orders.push(newOrder);
    this.persist();

    return { order: newOrder, isDuplicate: false };
  }

  updateOrderStatus(orderId, newStatus) {
    this.init();
    const cleanId = String(orderId).trim().toUpperCase();
    const order = this.data.orders.find(o => o.id.toUpperCase() === cleanId);
    if (!order) return null;

    const validStatuses = ['PENDING', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED'];
    const uppercaseStatus = newStatus.toUpperCase();
    if (!validStatuses.includes(uppercaseStatus)) {
      throw new Error(`Invalid status: ${newStatus}. Allowed: ${validStatuses.join(', ')}`);
    }

    // Restore stock if changing to CANCELLED and stock has not yet been restored
    if (uppercaseStatus === 'CANCELLED' && order.status !== 'CANCELLED' && !order.stockRestored) {
      const product = this.data.products.find(p => p.id === order.product?.id);
      if (product) {
        product.stock += Number(order.quantity) || 0;
      }
      order.stockRestored = true;
    }

    order.status = uppercaseStatus;
    order.updatedAt = new Date().toISOString();
    this.persist();
    return order;
  }

  getOrderStats() {
    this.init();
    const orders = this.data.orders;
    const totalOrders = orders.length;
    const pendingOrders = orders.filter(o => o.status === 'PENDING').length;
    const processingOrders = orders.filter(o => o.status === 'PROCESSING').length;
    const shippedOrders = orders.filter(o => o.status === 'SHIPPED').length;
    const deliveredOrders = orders.filter(o => o.status === 'DELIVERED').length;
    const cancelledOrders = orders.filter(o => o.status === 'CANCELLED').length;
    const completedOrders = deliveredOrders; // or delivered + shipped

    const totalRevenue = orders
      .filter(o => o.status !== 'CANCELLED')
      .reduce((sum, o) => sum + (Number(o.total) || 0), 0);

    return {
      totalOrders,
      pendingOrders,
      processingOrders,
      shippedOrders,
      deliveredOrders,
      cancelledOrders,
      completedOrders,
      totalRevenue: Number(totalRevenue.toFixed(2))
    };
  }

  // --- Session Methods (Conversation State) ---
  getSession(sessionId) {
    this.init();
    if (!this.data.sessions[sessionId]) {
      this.data.sessions[sessionId] = {
        sessionId,
        state: 'GREETING',
        draftOrder: {},
        lastConfirmedOrderId: null,
        history: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      this.persist();
    }
    return { ...this.data.sessions[sessionId] };
  }

  saveSession(sessionId, sessionData) {
    this.init();
    this.data.sessions[sessionId] = {
      ...this.data.sessions[sessionId],
      ...sessionData,
      updatedAt: new Date().toISOString()
    };
    this.persist();
    return this.data.sessions[sessionId];
  }

  resetSession(sessionId) {
    this.init();
    this.data.sessions[sessionId] = {
      sessionId,
      state: 'GREETING',
      draftOrder: {},
      lastConfirmedOrderId: null,
      history: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    this.persist();
    return this.data.sessions[sessionId];
  }

  // --- Webhook Log Methods ---
  logWebhookEvent(event) {
    this.init();
    const logEntry = {
      id: `wh_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      timestamp: new Date().toISOString(),
      method: event.method || 'POST',
      headers: event.headers || {},
      body: event.body || null,
      status: event.status || 200,
      details: event.details || ''
    };

    this.data.webhookEvents.unshift(logEntry);
    // Keep last 100 webhook events to prevent unbounded growth
    if (this.data.webhookEvents.length > 100) {
      this.data.webhookEvents = this.data.webhookEvents.slice(0, 100);
    }
    this.persist();
    return logEntry;
  }

  getWebhookEvents(limit = 50) {
    this.init();
    return this.data.webhookEvents.slice(0, limit);
  }

  clearWebhookEvents() {
    this.init();
    this.data.webhookEvents = [];
    this.persist();
    return true;
  }

  // --- Reset/Clear for testing ---
  resetAll() {
    this.data = {
      products: [],
      orders: [],
      sessions: {},
      webhookEvents: []
    };
    this.seedProducts();
  }
}

export const storage = new StorageEngine();
