import React from 'react';
import { MessageSquare, LayoutDashboard, Terminal, CheckCircle2, ShieldCheck, LogOut, Lock } from 'lucide-react';

export default function Navbar({ activeTab, setActiveTab, serverHealth, adminUser, onLogout, onOpenLogin }) {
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
          {!adminUser && <Lock size={12} className="tab-lock-icon" />}
        </button>

        <button
          className={`nav-tab-btn ${activeTab === 'webhooks' ? 'active' : ''}`}
          onClick={() => setActiveTab('webhooks')}
        >
          <Terminal size={16} />
          <span>Webhook Inspector</span>
          {!adminUser && <Lock size={12} className="tab-lock-icon" />}
        </button>
      </nav>

      <div className="nav-status">
        <div className="badge-mode">
          <CheckCircle2 size={13} color="#10b981" />
          <span>{serverHealth?.integrations?.metaWhatsApp?.mode || 'LOCAL SIMULATOR'}</span>
        </div>

        {adminUser ? (
          <div className="admin-session-controls">
            <div className="badge-admin" title="Signed in as Administrator">
              <ShieldCheck size={13} color="#10b981" />
              <span>Admin: {adminUser.username}</span>
            </div>
            <button className="btn-nav-logout" onClick={onLogout} title="Log out of admin">
              <LogOut size={13} />
              <span>Logout</span>
            </button>
          </div>
        ) : (
          <button className="btn-nav-login" onClick={onOpenLogin} title="Admin login">
            <Lock size={13} />
            <span>Admin Login</span>
          </button>
        )}
      </div>
    </header>
  );
}
