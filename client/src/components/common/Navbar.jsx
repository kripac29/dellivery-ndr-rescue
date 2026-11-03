import React from 'react';
import { MessageSquare, LayoutDashboard, Terminal, CheckCircle2 } from 'lucide-react';

export default function Navbar({ activeTab, setActiveTab, serverHealth }) {
  return (
    <header className="navbar">
      <div className="nav-brand">
        <div className="brand-icon">
          WA
        </div>
        <div className="brand-text">
          <h1>WA.Shop</h1>
          <p>WhatsApp E-commerce Automation Assistant</p>
        </div>
      </div>

      <nav className="nav-tabs">
        <button
          className={`nav-tab-btn ${activeTab === 'chat' ? 'active' : ''}`}
          onClick={() => setActiveTab('chat')}
        >
          <MessageSquare size={16} />
          <span>Customer Simulator</span>
        </button>

        <button
          className={`nav-tab-btn ${activeTab === 'dashboard' ? 'active' : ''}`}
          onClick={() => setActiveTab('dashboard')}
        >
          <LayoutDashboard size={16} />
          <span>Order Dashboard</span>
        </button>

        <button
          className={`nav-tab-btn ${activeTab === 'webhooks' ? 'active' : ''}`}
          onClick={() => setActiveTab('webhooks')}
        >
          <Terminal size={16} />
          <span>Webhook Inspector</span>
        </button>
      </nav>

      <div className="nav-status">
        <div className="badge-mode">
          <CheckCircle2 size={13} color="#10b981" />
          <span>{serverHealth?.integrations?.metaWhatsApp?.mode || 'LOCAL SIMULATOR'}</span>
        </div>
      </div>
    </header>
  );
}
