import React, { useState, useEffect } from 'react';
import Navbar from './components/common/Navbar.jsx';
import ChatSimulator from './components/chat/ChatSimulator.jsx';
import MetricsCards from './components/dashboard/MetricsCards.jsx';
import OrdersTable from './components/dashboard/OrdersTable.jsx';
import OrderDetailsModal from './components/dashboard/OrderDetailsModal.jsx';
import WebhookInspector from './components/dashboard/WebhookInspector.jsx';
import { getOrders, getOrderStats, updateOrderStatus, checkServerHealth } from './services/api.js';

export default function App() {
  const [activeTab, setActiveTab] = useState('chat'); // 'chat' | 'dashboard' | 'webhooks'
  const [serverHealth, setServerHealth] = useState(null);

  // Orders State
  const [orders, setOrders] = useState([]);
  const [stats, setStats] = useState(null);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [selectedOrder, setSelectedOrder] = useState(null);

  // Check health on mount
  useEffect(() => {
    checkServerHealth()
      .then(setServerHealth)
      .catch((err) => console.warn('Backend offline:', err.message));
  }, []);

  // Fetch orders and statistics
  const fetchDashboardData = async () => {
    setLoadingOrders(true);
    try {
      const [ordersData, statsData] = await Promise.all([
        getOrders(statusFilter, searchTerm),
        getOrderStats()
      ]);
      setOrders(ordersData.orders || []);
      setStats(statsData);
    } catch (err) {
      console.error('Failed to load dashboard data:', err);
    } finally {
      setLoadingOrders(false);
    }
  };

  useEffect(() => {
    fetchDashboardData();
  }, [statusFilter, searchTerm]);

  // Handle status update
  const handleUpdateStatus = async (orderId, newStatus) => {
    try {
      const updated = await updateOrderStatus(orderId, newStatus);
      // Update local state
      setOrders((prev) => prev.map((o) => (o.id === orderId ? updated.order : o)));
      if (selectedOrder && selectedOrder.id === orderId) {
        setSelectedOrder(updated.order);
      }
      // Refresh stats
      getOrderStats().then(setStats);
    } catch (err) {
      alert(`Failed to update status: ${err.message}`);
    }
  };

  const handleOrderCreated = (orderId) => {
    fetchDashboardData();
  };

  return (
    <div className="app-container">
      <Navbar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        serverHealth={serverHealth}
      />

      <main className="main-content">
        {activeTab === 'chat' && (
          <ChatSimulator onOrderCreated={handleOrderCreated} />
        )}

        {activeTab === 'dashboard' && (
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
        )}

        {activeTab === 'webhooks' && (
          <WebhookInspector />
        )}
      </main>

      {/* Order Details Modal */}
      <OrderDetailsModal
        order={selectedOrder}
        onClose={() => setSelectedOrder(null)}
        onUpdateStatus={handleUpdateStatus}
      />
    </div>
  );
}
