import express from 'express';
import cors from 'cors';
import webhookRoutes from './routes/webhookRoutes.js';
import chatRoutes from './routes/chatRoutes.js';
import orderRoutes from './routes/orderRoutes.js';
import productRoutes from './routes/productRoutes.js';
import inspectorRoutes from './routes/inspectorRoutes.js';
import { storage } from './data/storage.js';
import { config } from './config/env.js';

const app = express();

// Initialize storage engine & seed products if first run
storage.init();

// Middleware
app.use(cors());
app.use(express.json({
  verify: (req, res, buf) => {
    req.rawBody = buf;
  }
}));
app.use(express.urlencoded({ extended: true }));

// Health Check Endpoint
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    service: 'WA.Shop API',
    integrations: {
      metaWhatsApp: {
        configured: config.meta.isLiveConfigured(),
        mode: config.meta.isLiveConfigured() ? 'LIVE' : 'SIMULATION'
      },
      googleSheets: {
        configured: config.googleSheets.isConfigured(),
        mode: config.googleSheets.isConfigured() ? 'LIVE' : 'LOCAL_FALLBACK'
      }
    }
  });
});

// Mount Routes
app.use('/webhook', webhookRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/products', productRoutes);
app.use('/api/webhooks', inspectorRoutes);

// 404 Handler
app.use((req, res) => {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
});

// Global Error Handler
app.use((err, req, res, next) => {
  console.error('[App Error]', err);
  res.status(500).json({
    error: 'Internal Server Error',
    message: err.message
  });
});

export default app;
