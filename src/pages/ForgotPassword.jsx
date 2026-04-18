import { useState } from 'react';
import { Link } from 'react-router-dom';
import './Auth.css';

const API_BASE = 'http://localhost:8080/api';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [resetLink, setResetLink] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!email.trim()) {
      setError('Please enter your email address.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || 'Something went wrong');
      }

      if (data.resetLink) {
        setResetLink(data.resetLink);
      }
      setSent(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="authPage">
      <div className="authCard">
        <div className="authBrand">
          <div className="authLogo">GBH</div>
          <h1>GuravBusinessHub</h1>
          <p>Reset your password</p>
        </div>

        {sent ? (
          <div className="authSuccess">
            {resetLink ? (
              <>
                <div className="successIcon">🔑</div>
                <h3>Password Reset Ready</h3>
                <p>We've generated a secure reset link for your account <strong>{email}</strong>.</p>
                <p>Click the button below to set your new password.</p>
                <a href={resetLink} className="authSubmit" style={{ display: 'block', textAlign: 'center', textDecoration: 'none', marginTop: '1rem' }}>
                  Set New Password
                </a>
                <p className="successHint">This link is valid for 1 hour and can only be used once.</p>
              </>
            ) : (
              <>
                <div className="successIcon">✉️</div>
                <h3>Check Your Inbox</h3>
                <p>We've sent a password reset link to <strong>{email}</strong>.</p>
                <p>Open the email and click the reset button to create a new password.</p>
                <p className="successHint">Didn't receive the email? Check your spam or junk folder, or try again.</p>
                <button className="authSubmit" onClick={() => { setSent(false); setResetLink(''); }}>Try Again</button>
              </>
            )}
            <div className="authFooter">
              <p><Link to="/login">Back to Sign In</Link></p>
            </div>
          </div>
        ) : (
          <>
            <form onSubmit={handleSubmit} className="authForm">
              {error && <div className="authError">{error}</div>}

              <p className="authHint">Enter the email address associated with your account and we'll send you a link to reset your password.</p>

              <label>
                Email Address
                <input
                  type="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                />
              </label>

              <button type="submit" className="authSubmit" disabled={loading}>
                {loading ? 'Sending...' : 'Send Reset Link'}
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
