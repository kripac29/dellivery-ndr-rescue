import express from 'express';
import { storage } from '../data/storage.js';
import { googleSheetsService } from '../services/googleSheets.js';

const router = express.Router();

/**
 * GET /api/orders
 * Returns orders with optional search and status filtering
 */
router.get('/', (req, res) => {
  try {
    let orders = storage.getOrders();
    const { status, search } = req.query;

    if (status && status !== 'ALL') {
      const targetStatus = String(status).toUpperCase();
      orders = orders.filter(o => o.status === targetStatus);
    }

    if (search && search.trim() !== '') {
      const query = search.trim().toLowerCase();
      orders = orders.filter(o => {
        const idMatch = o.id.toLowerCase().includes(query);
        const nameMatch = o.customer?.name?.toLowerCase().includes(query);
        const phoneMatch = o.customer?.phone?.includes(query);
        const productMatch = o.product?.name?.toLowerCase().includes(query);
        return idMatch || nameMatch || phoneMatch || productMatch;
      });
    }

    return res.json({ orders, count: orders.length });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

/**
 * GET /api/orders/stats
 * Returns high-level order statistics for the Admin Dashboard KPIs
 */
router.get('/stats', (req, res) => {
  try {
    const stats = storage.getOrderStats();
    return res.json(stats);
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

/**
 * GET /api/orders/:id
 * Returns single order details
 */
router.get('/:id', (req, res) => {
  try {
    const order = storage.getOrderById(req.params.id);
    if (!order) {
      return res.status(404).json({ error: `Order not found with ID ${req.params.id}` });
    }
    return res.json(order);
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

/**
 * PATCH /api/orders/:id/status
 * Updates the fulfillment status of an order
 */
router.patch('/:id/status', async (req, res) => {
  try {
    const { status } = req.body;
    if (!status) {
      return res.status(400).json({ error: 'New status is required' });
    }

    const updated = storage.updateOrderStatus(req.params.id, status);
    if (!updated) {
      return res.status(404).json({ error: `Order not found with ID ${req.params.id}` });
    }

    // Attempt Google Sheets sync in the background
    // Google Sheets failure must not undo the local order update or make dashboard status update fail
    let sheetsSync = null;
    try {
      sheetsSync = await googleSheetsService.updateOrderStatus(updated.id, updated.status);
    } catch (sheetErr) {
      console.error('[GoogleSheets] Status sync error:', sheetErr.message);
      sheetsSync = {
        success: false,
        status: 'ERROR',
        message: sheetErr.message,
        fallback: true
      };
    }

    return res.json({
      message: 'Order status updated successfully',
      order: updated,
      sheetsSync
    });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

export default router;
