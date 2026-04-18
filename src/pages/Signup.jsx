import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { getPhoneError, sanitizePhoneInput } from '../utils/validation';
import './Auth.css';

const API_BASE = 'http://localhost:8080/api';

export default function Signup({ onLogin }) {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [role, setRole] = useState('');
  const [availableRoles, setAvailableRoles] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  useEffect(() => {
    fetch(`${API_BASE}/auth/roles`)
      .then((res) => res.json())
      .then((data) => setAvailableRoles(data))
      .catch(() => setAvailableRoles(['ADMIN', 'MANAGER', 'CASHIER', 'STAFF']));
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!fullName.trim() || !email.trim() || !password.trim()) {
      setError('Please fill in all required fields.');
      return;
    }

    const phoneErr = getPhoneError(phone);
    if (phoneErr) {
      setError(phoneErr);
      return;
    }

    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/auth/signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fullName, email, phone, password, role: role || undefined })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || 'Signup failed');
      }

      localStorage.setItem('user', JSON.stringify(data));
      onLogin(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const roleLabels = {
    ADMIN: '👑 Admin — Full system access',
    MANAGER: '📊 Manager — Reports, inventory, billing',
    CASHIER: '💰 Cashier — Create bills only',
    STAFF: '🧑 Staff — View access'
  };

  return (
    <div className="authPage">
      <div className="authCard authCardWide">
        <div className="authBrand">
          <div className="authLogo">GBH</div>
          <h1>GuravBusinessHub</h1>
          <p>Create your account</p>
        </div>

        <form onSubmit={handleSubmit} className="authForm">
          {error && <div className="authError">{error}</div>}

          <label>
            Full Name *
            <input
              type="text"
              placeholder="Someshwar Gurav"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              autoComplete="name"
            />
          </label>

          <div className="authFormRow">
            <label>
              Email *
              <input
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
              />
            </label>

            <label>
              Phone
              <input
                type="tel"
                inputMode="numeric"
                placeholder="10-digit number"
                maxLength={10}
                value={phone}
                onChange={(e) => setPhone(sanitizePhoneInput(e.target.value))}
                autoComplete="tel"
              />
              <span className="fieldHint" style={{ color: phone && phone.length !== 10 ? '#d32f2f' : undefined }}>
                {phone && phone.length !== 10
                  ? `Need 10 digits (currently ${phone.length})`
                  : 'Optional — must be 10 digits if provided'}
              </span>
            </label>
          </div>

          <label>
            Role
            <select value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="">Auto-assign (first user becomes Admin)</option>
              {availableRoles.map((r) => (
                <option key={r} value={r}>{roleLabels[r] || r}</option>
              ))}
            </select>
            <span className="fieldHint">
              {role
                ? `Selected role: ${role}`
                : 'Leave blank to auto-assign based on signup order.'}
            </span>
          </label>

          <div className="authFormRow">
            <label>
              Password *
              <div className="passwordField">
                <input
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Min 6 characters"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="new-password"
                />
                <button type="button" className="eyeToggle" onClick={() => setShowPassword(!showPassword)} tabIndex={-1}>
                  {showPassword ? '🙈' : '👁️'}
                </button>
              </div>
            </label>

            <label>
              Confirm Password *
              <div className="passwordField">
                <input
                  type={showConfirm ? 'text' : 'password'}
                  placeholder="Re-enter password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  autoComplete="new-password"
                />
                <button type="button" className="eyeToggle" onClick={() => setShowConfirm(!showConfirm)} tabIndex={-1}>
                  {showConfirm ? '🙈' : '👁️'}
                </button>
              </div>
            </label>
          </div>

          <button type="submit" className="authSubmit" disabled={loading}>
            {loading ? 'Creating Account...' : 'Create Account'}
          </button>
        </form>

        <div className="authFooter">
          <p>Already have an account? <Link to="/login">Sign In</Link></p>
        </div>
      </div>
    </div>
  );
}
