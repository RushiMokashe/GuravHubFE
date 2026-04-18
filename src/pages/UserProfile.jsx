import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { getPhoneError, sanitizePhoneInput } from '../utils/validation';
import { fileToCompressedDataUrl } from '../utils/image';
import './Page.css';

const API_BASE = 'http://localhost:8080/api';

export default function UserProfile() {
  const navigate = useNavigate();
  const stored = JSON.parse(localStorage.getItem('user') || '{}');

  const [user, setUser] = useState(stored);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({
    fullName: stored.fullName || '',
    email: stored.email || '',
    phone: stored.phone || ''
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const fileInputRef = useRef(null);

  useEffect(() => {
    if (!stored.id) return;
    fetch(`${API_BASE}/auth/me/${stored.id}`)
      .then((res) => res.ok ? res.json() : null)
      .then((data) => {
        if (data) {
          setUser(data);
          setForm({
            fullName: data.fullName || '',
            email: data.email || '',
            phone: data.phone || ''
          });
        }
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const initials = user.fullName
    ? user.fullName.split(' ').map((n) => n[0]).join('').toUpperCase().slice(0, 2)
    : 'U';

  const handleSave = async () => {
    setError('');
    setSuccess('');

    if (!form.fullName.trim()) {
      setError('Full name is required.');
      return;
    }

    const phoneErr = getPhoneError(form.phone);
    if (phoneErr) {
      setError(phoneErr);
      return;
    }

    setSaving(true);
    try {
      const res = await fetch(`${API_BASE}/auth/me/${user.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form)
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || 'Failed to update profile');
      }
      const updated = await res.json();
      const merged = { ...user, ...updated };
      setUser(merged);
      localStorage.setItem('user', JSON.stringify(merged));
      setSuccess('Profile updated successfully.');
      setEditing(false);
      setTimeout(() => setSuccess(''), 3000);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    setEditing(false);
    setError('');
    setForm({
      fullName: user.fullName || '',
      email: user.email || '',
      phone: user.phone || ''
    });
  };

  const persistAvatarChange = async (avatarValue) => {
    setUploadingAvatar(true);
    setError('');
    try {
      const res = await fetch(`${API_BASE}/auth/me/${user.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ avatar: avatarValue })
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || 'Failed to update photo');
      }
      const updated = await res.json();
      const merged = { ...user, ...updated };
      setUser(merged);
      localStorage.setItem('user', JSON.stringify(merged));
      window.dispatchEvent(new CustomEvent('userUpdated'));
      setSuccess(avatarValue ? 'Profile photo updated.' : 'Profile photo removed.');
      setTimeout(() => setSuccess(''), 3000);
    } catch (err) {
      setError(err.message);
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleAvatarUpload = async (e) => {
    setError('');
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setError('Image must be smaller than 5 MB.');
      return;
    }
    try {
      const dataUrl = await fileToCompressedDataUrl(file, { maxWidth: 400, maxHeight: 400, quality: 0.85 });
      await persistAvatarChange(dataUrl);
    } catch (err) {
      setError(err.message || 'Could not read image');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRemoveAvatar = () => {
    if (!confirm('Remove your profile photo?')) return;
    persistAvatarChange('');
  };

  const roleLabel = (() => {
    switch ((user.role || '').toUpperCase()) {
      case 'ADMIN': return '👑 Admin';
      case 'MANAGER': return '📊 Manager';
      case 'CASHIER': return '💰 Cashier';
      case 'STAFF': return '🧑 Staff';
      default: return user.role || 'User';
    }
  })();

  return (
    <div className="pageContainer">
      <div className="pageHeader pmHeader">
        <div>
          <h1>My Profile</h1>
          <p>Your account details and preferences.</p>
        </div>
        {!editing && (
          <button className="primaryBtn" onClick={() => setEditing(true)}>
            <span>✎</span> Edit Profile
          </button>
        )}
      </div>

      {success && (
        <div className="helpSuccess" style={{ marginBottom: '1rem' }}>{success}</div>
      )}

      <section className="card profileBanner">
        <div className="profileAvatarWrap">
          {user.avatar ? (
            <img src={user.avatar} alt={user.fullName || 'Profile'} className="profileBigPhoto" />
          ) : (
            <div className="profileBigAvatar">{initials}</div>
          )}
          <button
            type="button"
            className="profileAvatarEditBtn"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploadingAvatar}
            title="Upload new photo"
          >
            {uploadingAvatar ? '...' : '📷'}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleAvatarUpload}
            style={{ display: 'none' }}
          />
        </div>
        <div className="profileBannerInfo">
          <h2>{user.fullName || '—'}</h2>
          <p title={user.email}>{user.email || '—'}</p>
          <span className="profileRoleBadge">{roleLabel}</span>
          <div className="profileAvatarActions">
            <button
              type="button"
              className="ghostBtn"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploadingAvatar}
              style={{ marginLeft: 0, padding: '0.4rem 0.8rem', fontSize: '0.8rem' }}
            >
              {user.avatar ? 'Change Photo' : 'Upload Photo'}
            </button>
            {user.avatar && (
              <button
                type="button"
                className="ghostBtn"
                onClick={handleRemoveAvatar}
                disabled={uploadingAvatar}
                style={{ marginLeft: '0.5rem', padding: '0.4rem 0.8rem', fontSize: '0.8rem', color: '#d32f2f', borderColor: '#d32f2f' }}
              >
                Remove
              </button>
            )}
          </div>
        </div>
      </section>

      <section className="card pmTableCard" style={{ padding: '1.5rem', marginTop: '1rem' }}>
        <h3 style={{ marginTop: 0, marginBottom: '1rem', color: '#0a2246', fontSize: '1.05rem' }}>
          Account Information
        </h3>

        {error && <div className="authError" style={{ marginBottom: '1rem' }}>{error}</div>}

        {editing ? (
          <div className="pmFormGrid">
            <label className="pmField">
              <span>Full Name <em>*</em></span>
              <input
                type="text"
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              />
            </label>

            <label className="pmField">
              <span>Email Address</span>
              <input
                type="email"
                value={form.email}
                disabled
                title="Email cannot be changed"
                style={{ cursor: 'not-allowed' }}
              />
              <span className="fieldHint">Email cannot be changed.</span>
            </label>

            <label className="pmField pmFieldFull">
              <span>Phone Number</span>
              <input
                type="tel"
                inputMode="numeric"
                placeholder="10-digit number"
                maxLength={10}
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: sanitizePhoneInput(e.target.value) })}
              />
              <span className="fieldHint" style={{ color: form.phone && form.phone.length !== 10 ? '#d32f2f' : undefined }}>
                {form.phone && form.phone.length !== 10
                  ? `Need 10 digits (currently ${form.phone.length})`
                  : 'Optional — must be 10 digits if provided'}
              </span>
            </label>
          </div>
        ) : (
          <div className="profileInfoGrid">
            <div className="profileInfoRow">
              <span className="profileInfoLabel">Full Name</span>
              <span className="profileInfoValue">{user.fullName || '—'}</span>
            </div>
            <div className="profileInfoRow">
              <span className="profileInfoLabel">Email Address</span>
              <span className="profileInfoValue">{user.email || '—'}</span>
            </div>
            <div className="profileInfoRow">
              <span className="profileInfoLabel">Phone Number</span>
              <span className="profileInfoValue">{user.phone || '—'}</span>
            </div>
            <div className="profileInfoRow">
              <span className="profileInfoLabel">Role</span>
              <span className="profileInfoValue">{roleLabel}</span>
            </div>
          </div>
        )}

        <div className="pmFormActions" style={{ marginTop: editing ? '1.5rem' : '1rem' }}>
          {editing ? (
            <>
              <button className="ghostBtn" onClick={handleCancel}>Cancel</button>
              <button className="primaryBtn" onClick={handleSave} disabled={saving}>
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
            </>
          ) : (
            <button className="ghostBtn" onClick={() => navigate('/settings')}>
              Go to Business Settings
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
