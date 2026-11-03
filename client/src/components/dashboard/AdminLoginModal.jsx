import React, { useState } from 'react';
import { Lock, User, KeyRound, AlertCircle, ArrowRight, ShieldCheck, X } from 'lucide-react';
import { loginAdmin } from '../../services/api.js';

export default function AdminLoginModal({ isOpen, onClose, onLoginSuccess }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    if (!username.trim() || !password) {
      setError('Please provide both username and password.');
      return;
    }

    setLoading(true);
    try {
      const res = await loginAdmin(username.trim(), password);
      if (res && res.token) {
        onLoginSuccess(res.user);
      }
    } catch (err) {
      setError(err.message || 'Invalid username or password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-overlay">
      <div className="modal-container admin-login-modal">
        <div className="modal-header">
          <div className="modal-title-group">
            <div className="admin-lock-icon">
              <Lock size={20} color="#10b981" />
            </div>
            <div>
              <h3>Admin Dashboard Access</h3>
              <p className="modal-subtitle">Authenticate to view orders and webhook telemetry</p>
            </div>
          </div>
          <button className="modal-close-btn" onClick={onClose} title="Back to customer simulator">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="admin-login-form">
          {error && (
            <div className="admin-login-error">
              <AlertCircle size={16} />
              <span>{error}</span>
            </div>
          )}

          <div className="form-group">
            <label htmlFor="admin-username">
              <User size={14} />
              <span>Username or Email</span>
            </label>
            <input
              id="admin-username"
              type="text"
              autoFocus
              autoComplete="username"
              placeholder="e.g. admin"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              disabled={loading}
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="admin-password">
              <KeyRound size={14} />
              <span>Password</span>
            </label>
            <input
              id="admin-password"
              type="password"
              autoComplete="current-password"
              placeholder="Enter admin password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={loading}
              required
            />
          </div>

          <div className="admin-login-footer">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onClose}
              disabled={loading}
            >
              Back to Simulator
            </button>
            <button
              type="submit"
              className="btn btn-primary btn-login-submit"
              disabled={loading}
            >
              {loading ? (
                <span>Authenticating...</span>
              ) : (
                <>
                  <span>Sign In</span>
                  <ArrowRight size={16} />
                </>
              )}
            </button>
          </div>

          <div className="admin-login-hint">
            <ShieldCheck size={13} color="#10b981" />
            <span>Protected by signed bearer tokens. No passwords stored in client.</span>
          </div>
        </form>
      </div>
    </div>
  );
}
