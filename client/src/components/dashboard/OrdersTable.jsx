import React, { useState } from 'react';
import { Search, Eye, Filter, RefreshCw } from 'lucide-react';
import StatusBadge from '../common/StatusBadge.jsx';

export default function OrdersTable({
  orders,
  loading,
  searchTerm,
  setSearchTerm,
  statusFilter,
  setStatusFilter,
  onUpdateStatus,
  onSelectOrder,
  onRefresh
}) {
  const filterOptions = ['ALL', 'PENDING', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED'];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      {/* Search and Filters */}
      <div className="filter-search-bar">
        <div className="search-box">
          <Search size={16} color="#94a3b8" />
          <input
            type="text"
            placeholder="Search by Order ID, customer, phone, or product..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>

        <div className="status-filter-pills">
          {filterOptions.map((f) => (
            <button
              key={f}
              className={`filter-pill ${statusFilter === f ? 'active' : ''}`}
              onClick={() => setStatusFilter(f)}
            >
              {f}
            </button>
          ))}
        </div>

        <button
          className="btn-secondary"
          onClick={onRefresh}
          title="Refresh orders"
          style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', padding: '0.4rem 0.75rem' }}
        >
          <RefreshCw size={14} className={loading ? 'spin' : ''} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Orders Table */}
      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th>Order ID</th>
              <th>Customer</th>
              <th>Product</th>
              <th>Qty</th>
              <th>Total</th>
              <th>Date</th>
              <th>Status</th>
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan="8" style={{ textAlign: 'center', padding: '3rem' }}>
                  <div style={{ color: '#64748b' }}>Loading orders...</div>
                </td>
              </tr>
            ) : orders.length === 0 ? (
              <tr>
                <td colSpan="8">
                  <div className="empty-state">
                    <p style={{ fontWeight: '600', fontSize: '1rem', color: '#0f172a' }}>No orders found</p>
                    <p style={{ fontSize: '0.82rem', marginTop: '0.25rem' }}>
                      {searchTerm || statusFilter !== 'ALL'
                        ? 'Try adjusting your search query or status filter.'
                        : 'Place an order through the WhatsApp Customer Simulator to see it appear here!'}
                    </p>
                  </div>
                </td>
              </tr>
            ) : (
              orders.map((order) => {
                const date = new Date(order.createdAt).toLocaleDateString([], {
                  month: 'short',
                  day: 'numeric'
                });

                return (
                  <tr key={order.id}>
                    <td>
                      <span className="order-id-badge">{order.id}</span>
                    </td>
                    <td>
                      <div style={{ fontWeight: '600', color: '#0f172a' }}>{order.customer?.name}</div>
                      <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{order.customer?.phone}</div>
                    </td>
                    <td>
                      <div style={{ fontWeight: '500' }}>{order.product?.name}</div>
                    </td>
                    <td>
                      <span style={{ fontWeight: '600' }}>{order.quantity}</span>
                    </td>
                    <td>
                      <span style={{ fontWeight: '700', color: '#0f172a' }}>
                        ${order.total?.toFixed(2)}
                      </span>
                    </td>
                    <td style={{ fontSize: '0.8rem', color: '#64748b' }}>
                      {date}
                    </td>
                    <td>
                      <select
                        className="status-select"
                        value={order.status}
                        onChange={(e) => onUpdateStatus(order.id, e.target.value)}
                      >
                        <option value="PENDING">PENDING</option>
                        <option value="PROCESSING">PROCESSING</option>
                        <option value="SHIPPED">SHIPPED</option>
                        <option value="DELIVERED">DELIVERED</option>
                        <option value="CANCELLED">CANCELLED</option>
                      </select>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        className="btn-secondary"
                        onClick={() => onSelectOrder(order)}
                        style={{ padding: '0.35rem 0.6rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                      >
                        <Eye size={13} />
                        <span>View</span>
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
