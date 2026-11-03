import React, { useState, useEffect } from 'react';
import Navbar from './components/common/Navbar.jsx';
import ChatSimulator from './components/chat/ChatSimulator.jsx';
import MetricsCards from './components/dashboard/MetricsCards.jsx';
import OrdersTable from './components/dashboard/OrdersTable.jsx';
import OrderDetailsModal from './components/dashboard/OrderDetailsModal.jsx';
import WebhookInspector from './components/dashboard/WebhookInspector.jsx';
import AdminLoginModal from './components/dashboard/AdminLoginModal.jsx';
import { Lock } from 'lucide-react';
import {
  getOrders,
  getOrderStats,
  updateOrderStatus,
  checkServerHealth,
  getAdminProfile,
  logoutAdmin,
  getAdminToken
} from './services/api.js';

export default function App() {
  const [activeTab, setActiveTab] = useState('chat'); // 'chat' | 'dashboard' | 'webhooks'
  const [serverHealth, setServerHealth] = useState(null);

  // Admin Auth State
  const [adminUser, setAdminUser] = useState(null);
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);

  // Orders State
  const [orders, setOrders] = useState([]);
  const [stats, setStats] = useState(null);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [selectedOrder, setSelectedOrder] = useState(null);

  // Check health and existing admin session on mount
  useEffect(() => {
    checkServerHealth()
      .then(setServerHealth)
      .catch((err) => console.warn('Backend offline:', err.message));

    getAdminProfile()
      .then((user) => {
        if (user) setAdminUser(user);
      })
      .catch(() => setAdminUser(null));

    const handleUnauthorized = () => {
      setAdminUser(null);
      setIsLoginModalOpen(true);
    };

    window.addEventListener('auth:unauthorized', handleUnauthorized);
    return () => window.removeEventListener('auth:unauthorized', handleUnauthorized);
  }, []);

  // Fetch orders and statistics if authenticated
  const fetchDashboardData = async () => {
    if (!adminUser && !getAdminToken()) {
      return;
    }

    setLoadingOrders(true);
    try {
      const [ordersData, statsData] = await Promise.all([
        getOrders(statusFilter, searchTerm),
        getOrderStats()
      ]);
      setOrders(ordersData.orders || []);
      setStats(statsData);
    } catch (err) {
      if (err.message !== 'UNAUTHORIZED') {
        console.error('Failed to load dashboard data:', err);
      }
    } finally {
      setLoadingOrders(false);
    }
  };

  useEffect(() => {
    if (adminUser) {
      fetchDashboardData();
    }
  }, [adminUser, statusFilter, searchTerm]);

  // Tab navigation guard
  const handleTabChange = (tab) => {
    if ((tab === 'dashboard' || tab === 'webhooks') && !adminUser) {
      setIsLoginModalOpen(true);
    }
    setActiveTab(tab);
  };

  // Login & Logout Handlers
  const handleLoginSuccess = (user) => {
    setAdminUser(user);
    setIsLoginModalOpen(false);
    fetchDashboardData();
  };

  const handleLogout = async () => {
    await logoutAdmin();
    setAdminUser(null);
    setOrders([]);
    setStats(null);
    setActiveTab('chat');
  };

  // Handle status update
  const handleUpdateStatus = async (orderId, newStatus) => {
    try {
      const updated = await updateOrderStatus(orderId, newStatus);
      setOrders((prev) => prev.map((o) => (o.id === orderId ? updated.order : o)));
      if (selectedOrder && selectedOrder.id === orderId) {
        setSelectedOrder(updated.order);
      }
      getOrderStats().then(setStats);
    } catch (err) {
      alert(`Failed to update status: ${err.message}`);
    }
  };

  const handleOrderCreated = () => {
    if (adminUser) {
      fetchDashboardData();
    }
  };

  return (
    <div className="app-container">
      <Navbar
        activeTab={activeTab}
        setActiveTab={handleTabChange}
        serverHealth={serverHealth}
        adminUser={adminUser}
        onLogout={handleLogout}
        onOpenLogin={() => setIsLoginModalOpen(true)}
      />

      <main className="main-content">
        {activeTab === 'chat' && (
          <ChatSimulator onOrderCreated={handleOrderCreated} />
        )}

        {activeTab === 'dashboard' && (
          adminUser ? (
            <div className="dashboard-layout">
              <MetricsCards stats={stats} />

              <OrdersTable
                orders={orders}
                loading={loadingOrders}
                searchTerm={searchTerm}
                setSearchTerm={setSearchTerm}
                statusFilter={statusFilter}
                setStatusFilter={setStatusFilter}
                onUpdateStatus={handleUpdateStatus}
                onSelectOrder={setSelectedOrder}
                onRefresh={fetchDashboardData}
              />
            </div>
          ) : (
            <div className="admin-locked-container">
              <div className="admin-locked-card">
                <div className="locked-icon-wrapper">
                  <Lock size={36} color="#10b981" />
                </div>
                <h2>Administrator Authentication Required</h2>
                <p>Sign in with your admin credentials to view orders, metrics, and manage fulfillment.</p>
                <button
                  className="btn btn-primary btn-lock-login"
                  onClick={() => setIsLoginModalOpen(true)}
                >
                  <Lock size={16} />
                  <span>Sign In as Admin</span>
                </button>
              </div>
            </div>
          )
        )}

        {activeTab === 'webhooks' && (
          adminUser ? (
            <WebhookInspector />
          ) : (
            <div className="admin-locked-container">
              <div className="admin-locked-card">
                <div className="locked-icon-wrapper">
                  <Lock size={36} color="#10b981" />
                </div>
                <h2>Administrator Authentication Required</h2>
                <p>Sign in with your admin credentials to inspect incoming webhooks and telemetry events.</p>
                <button
                  className="btn btn-primary btn-lock-login"
                  onClick={() => setIsLoginModalOpen(true)}
                >
                  <Lock size={16} />
                  <span>Sign In as Admin</span>
                </button>
              </div>
            </div>
          )
        )}
      </main>

      {/* Admin Login Modal */}
      <AdminLoginModal
        isOpen={isLoginModalOpen}
        onClose={() => setIsLoginModalOpen(false)}
        onLoginSuccess={handleLoginSuccess}
      />

      {/* Order Details Modal */}
      <OrderDetailsModal
        order={selectedOrder}
        onClose={() => setSelectedOrder(null)}
        onUpdateStatus={handleUpdateStatus}
      />
    </div>
  );
}
