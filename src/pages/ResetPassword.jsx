import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import './Auth.css';

const API_BASE = 'http://localhost:8080/api';

export default function ResetPassword() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!password.trim()) {
      setError('Please enter a new password.');
      return;
    }

    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    if (!token) {
      setError('Invalid reset link. Please request a new one.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, newPassword: password })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || 'Reset failed');
      }

      setSuccess(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  if (!token) {
    return (
      <div className="authPage">
        <div className="authCard">
          <div className="authBrand">
            <div className="authLogo">GBH</div>
            <h1>GuravBusinessHub</h1>
          </div>
          <div className="authError">Invalid reset link. The link may have expired or already been used.</div>
          <div className="authFooter">
            <p><Link to="/forgot-password">Request a new reset link</Link></p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="authPage">
      <div className="authCard">
        <div className="authBrand">
          <div className="authLogo">GBH</div>
          <h1>GuravBusinessHub</h1>
          <p>Set your new password</p>
        </div>

        {success ? (
          <div className="authSuccess">
            <div className="successIcon">✅</div>
            <h3>Password Reset Successfully</h3>
            <p>Your password has been updated. You can now sign in with your new password.</p>
            <Link to="/login" className="authSubmit" style={{ display: 'block', textAlign: 'center', textDecoration: 'none', marginTop: '1rem' }}>
              Go to Sign In
            </Link>
          </div>
        ) : (
          <>
            <form onSubmit={handleSubmit} className="authForm">
              {error && <div className="authError">{error}</div>}

              <label>
                New Password
                <input
                  type="password"
                  placeholder="Min 6 characters"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="new-password"
                />
              </label>

              <label>
                Confirm New Password
                <input
                  type="password"
                  placeholder="Re-enter password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  autoComplete="new-password"
                />
              </label>

              <button type="submit" className="authSubmit" disabled={loading}>
                {loading ? 'Resetting...' : 'Reset Password'}
              </button>
            </form>

            <div className="authFooter">
              <p>Remember your password? <Link to="/login">Sign In</Link></p>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
