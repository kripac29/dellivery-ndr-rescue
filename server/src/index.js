import app from './app.js';
import { config } from './config/env.js';

const PORT = config.port;

app.listen(PORT, () => {
  console.log(`===============================================`);
  console.log(`🚀 WA.Shop Automation Server running on port ${PORT}`);
  console.log(`📱 WhatsApp Webhook URL: http://localhost:${PORT}/webhook`);
  console.log(`📊 Admin API:            http://localhost:${PORT}/api/orders`);
  console.log(`⚡ Meta Integration:     ${config.meta.isLiveConfigured() ? 'LIVE' : 'SIMULATION MODE'}`);
  console.log(`📄 Sheets Integration:   ${config.googleSheets.isConfigured() ? 'LIVE' : 'LOCAL FALLBACK'}`);
  console.log(`===============================================`);
});
