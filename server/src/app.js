
import express from 'express';
import cors from 'cors';

import webhookRoutes from './routes/webhookRoutes.js';
import chatRoutes from './routes/chatRoutes.js';
import orderRoutes from './routes/orderRoutes.js';
import productRoutes from './routes/productRoutes.js';
import inspectorRoutes from './routes/inspectorRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import evalRoutes from './routes/evalRoutes.js';

import { requireAdminAuth } from './middleware/auth.js';
import { storage } from './data/storage.js';
import { config } from './config/env.js';

const app = express();

function normalizeOrigin(value) {
  if (typeof value !== 'string' || !value.trim()) return '';

  try {
    const url = new URL(value.trim());
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.pathname !== '/' ||
      url.search ||
      url.hash
    ) {
      return '';
    }
    return url.origin;
  } catch {
    return '';
  }
}

// Trust reverse proxy (e.g., Render) for accurate client IP
app.set('trust proxy', 1);

// Initialize storage engine
storage.init();

/**
 * Creates environment-aware CORS options.
 * In production, only the configured frontend origin is allowed.
 * In development, local origins are permitted.
 */
export function createCorsOptions(envConfig = config) {
  return {
    origin: (origin, callback) => {
      if (!envConfig.isProduction) {
        return callback(null, true);
      }

      // Allow server-to-server and webhook requests
      if (!origin) {
        return callback(null, true);
      }

      const configuredFrontend = normalizeOrigin(envConfig.frontendUrl);
      if (configuredFrontend && normalizeOrigin(origin) === configuredFrontend) {
        return callback(null, true);
      }

      return callback(null, false);
    },
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Hub-Signature-256'
    ],
    credentials: false,
    optionsSuccessStatus: 204,
    preflightContinue: false
  };
}

// Middleware
app.use(cors(createCorsOptions(config)));

app.use(express.json({
  verify: (req, res, buf) => {
    req.rawBody = buf;
  }
}));

app.use(express.urlencoded({ extended: true }));

// Health check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    service: 'Dellivery NDR Rescue API',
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

// Public routes
app.use('/webhook', webhookRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/products', productRoutes);
app.use('/api/admin', adminRoutes);

// Evaluation routes
app.use('/api/eval', evalRoutes);

// Protected admin routes
app.use('/api/orders', requireAdminAuth, orderRoutes);
app.use('/api/webhooks', requireAdminAuth, inspectorRoutes);

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    error: `Route not found: ${req.method} ${req.originalUrl}`
  });
});

// Global error handler
app.use((err, req, res, next) => {
  console.error('[App Error]', err);

  res.status(500).json({
    error: 'Internal Server Error',
    message: err.message
  });
});

export default app;
