import express from 'express';
import { storage } from '../data/storage.js';

const router = express.Router();

/**
 * GET /api/products
 * Returns product catalogue list
 */
router.get('/', (req, res) => {
  try {
    const products = storage.getProducts();
    return res.json(products);
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

/**
 * GET /api/products/:id
 * Returns single product details
 */
router.get('/:id', (req, res) => {
  try {
    const product = storage.getProductById(req.params.id);
    if (!product) {
      return res.status(404).json({ error: 'Product not found' });
    }
    return res.json(product);
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

export default router;
