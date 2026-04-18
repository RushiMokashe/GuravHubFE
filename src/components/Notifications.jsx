import { useState, useRef, useEffect } from 'react';

const API_BASE = 'http://localhost:8080/api';

export default function Notifications({ user }) {
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const wrapperRef = useRef(null);

  const isAdmin = user?.role === 'ADMIN';

  useEffect(() => {
    if (!isAdmin) return;

    fetchUnreadCount();
    const interval = setInterval(fetchUnreadCount, 15000);
    return () => clearInterval(interval);
  }, [isAdmin]);

  useEffect(() => {
    function handleClickOutside(e) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const fetchUnreadCount = async () => {
    try {
      const res = await fetch(`${API_BASE}/help-requests/unread/count`);
      if (res.ok) {
        const data = await res.json();
        setUnreadCount(data.count || 0);
      }
    } catch (err) {
      console.error('Failed to fetch unread count:', err);
    }
  };

  const fetchNotifications = async () => {
    try {
      const res = await fetch(`${API_BASE}/help-requests`);
      if (res.ok) {
        const data = await res.json();
        setNotifications(data || []);
      }
    } catch (err) {
      console.error('Failed to fetch notifications:', err);
    }
  };

  const handleBellClick = () => {
    if (!isAdmin) return;
    if (!open) fetchNotifications();
    setOpen(!open);
  };

  const handleMarkAsRead = async (id) => {
    try {
      await fetch(`${API_BASE}/help-requests/${id}/read`, { method: 'PUT' });
      fetchUnreadCount();
      fetchNotifications();
    } catch (err) {
      console.error('Failed to mark as read:', err);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await fetch(`${API_BASE}/help-requests/read-all`, { method: 'PUT' });
      fetchUnreadCount();
      fetchNotifications();
    } catch (err) {
      console.error('Failed to mark all as read:', err);
    }
  };

  const formatTime = (dateStr) => {
    if (!dateStr) return '';
    const date = new Date(dateStr);
    const now = new Date();
    const diff = Math.floor((now - date) / 1000);
    if (diff < 60) return 'just now';
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    return date.toLocaleDateString();
  };

  return (
    <div className="notificationsWrapper" ref={wrapperRef}>
      <button className="iconBtn bellBtn" onClick={handleBellClick} title={isAdmin ? 'Notifications' : 'Notifications (admin only)'}>
        🔔
        {isAdmin && unreadCount > 0 && (
          <span className="notifBadge">{unreadCount > 9 ? '9+' : unreadCount}</span>
        )}
      </button>

      {open && isAdmin && (
        <div className="notifDropdown">
          <div className="notifHeader">
            <strong>Notifications</strong>
            {unreadCount > 0 && (
              <button className="notifMarkAll" onClick={handleMarkAllRead}>Mark all read</button>
            )}
          </div>

          {notifications.length === 0 ? (
            <div className="notifEmpty">No help requests yet</div>
          ) : (
            <div className="notifList">
              {notifications.map((notif) => (
                <div
                  key={notif.id}
                  className={`notifItem ${!notif.read ? 'unread' : ''}`}
                  onClick={() => !notif.read && handleMarkAsRead(notif.id)}
                >
                  <div className="notifTitle">
                    {!notif.read && <span className="notifDot"></span>}
                    {notif.subject}
                  </div>
                  <div className="notifMeta">
                    <span>{notif.userName || 'Unknown'}</span>
                    <span>{formatTime(notif.createdAt)}</span>
                  </div>
                  <div className="notifMessage">{notif.message}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
