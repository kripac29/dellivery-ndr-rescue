import React from 'react';
import { X, Calendar, User, Phone, MapPin, Package, DollarSign, ShieldCheck } from 'lucide-react';
import StatusBadge from '../common/StatusBadge.jsx';

export default function OrderDetailsModal({ order, onClose, onUpdateStatus }) {
  if (!order) return null;

  const formattedDate = new Date(order.createdAt).toLocaleString('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short'
  });

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '600px' }}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <span className="order-id-badge" style={{ fontSize: '1.1rem' }}>{order.id}</span>
            <StatusBadge status={order.status} />
          </div>
          <button
            onClick={onClose}
            style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: '#64748b' }}
          >
            <X size={20} />
          </button>
        </div>

        <div className="modal-body">
          {/* Order Meta Info */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '0.75rem',
            backgroundColor: '#f8fafc',
            padding: '0.85rem',
            borderRadius: '8px',
            fontSize: '0.82rem'
          }}>
            <div>
              <span style={{ color: '#64748b' }}>Created Date:</span>
              <div style={{ fontWeight: '600', marginTop: '0.15rem' }}>{formattedDate}</div>
            </div>
            <div>
              <span style={{ color: '#64748b' }}>Idempotency Key:</span>
              <div style={{ fontFamily: 'monospace', fontSize: '0.75rem', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {order.idempotencyKey || 'N/A'}
              </div>
            </div>
          </div>

          {/* Customer Details */}
          <div className="card" style={{ padding: '0.85rem' }}>
            <h4 style={{ fontSize: '0.85rem', fontWeight: '700', marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <User size={15} /> Customer Details
            </h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.85rem' }}>
              <div><strong>Name:</strong> {order.customer?.name}</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <Phone size={13} color="#64748b" />
                <span>{order.customer?.phone}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <MapPin size={13} color="#64748b" />
                <span>{order.customer?.address}</span>
              </div>
            </div>
          </div>

          {/* Product Items */}
          <div className="card" style={{ padding: '0.85rem' }}>
            <h4 style={{ fontSize: '0.85rem', fontWeight: '700', marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <Package size={15} /> Purchased Product
            </h4>
            <div style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '0.5rem 0',
              borderBottom: '1px solid #f1f5f9'
            }}>
              <div>
                <div style={{ fontWeight: '600', fontSize: '0.9rem' }}>{order.product?.name}</div>
                <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
                  {order.quantity} x ${order.product?.unitPrice?.toFixed(2)}
                </div>
              </div>
              <div style={{ fontWeight: '700', fontSize: '1rem', color: '#0f172a' }}>
                ${order.total?.toFixed(2)}
              </div>
            </div>
          </div>

          {/* Status Changer */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '0.5rem' }}>
            <span style={{ fontSize: '0.85rem', fontWeight: '600' }}>Update Fulfillment Status:</span>
            <select
              className="status-select"
              value={order.status}
              onChange={(e) => onUpdateStatus(order.id, e.target.value)}
              style={{ padding: '0.45rem 0.75rem' }}
            >
              <option value="PENDING">PENDING</option>
              <option value="PROCESSING">PROCESSING</option>
              <option value="SHIPPED">SHIPPED</option>
              <option value="DELIVERED">DELIVERED</option>
              <option value="CANCELLED">CANCELLED</option>
            </select>
          </div>
        </div>

        <div className="modal-footer">
          <button className="btn-secondary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
