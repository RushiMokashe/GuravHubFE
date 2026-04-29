import { useState, useRef, useEffect } from 'react';
import { NavLink, Route, Routes, useNavigate, useLocation, Navigate } from 'react-router-dom';
import './App.css';
import './pages/Page.css';
import Dashboard from './pages/Dashboard';
import ProductCatalog from './pages/ProductCatalog';
import NewBill from './pages/NewBill';
import BusinessSettings from './pages/BusinessSettings';
import TrackKeeper from './pages/TrackKeeper';
import HelpCenter from './pages/HelpCenter';
import UserProfile from './pages/UserProfile';
import CategoryManagement from './pages/CategoryManagement';
import ProductManagement from './pages/ProductManagement';
import CustomerManagement from './pages/CustomerManagement';
import Login from './pages/Login';
import Signup from './pages/Signup';
import ForgotPassword from './pages/ForgotPassword';
import ResetPassword from './pages/ResetPassword';
import GlobalSearch from './components/GlobalSearch';
import Notifications from './components/Notifications';
import VoiceAssistant from './voice/VoiceAssistant';

const sidebarItems = [
  { name: 'Sales Terminal', to: '/' },
  { name: 'Product Catalog', to: '/catalog' },
  { name: 'Manage Products', to: '/products' },
  { name: 'Manage Categories', to: '/categories' },
  { name: 'Customers', to: '/customers' }
];

function App() {
  const navigate = useNavigate();
  const location = useLocation();
  const [profileOpen, setProfileOpen] = useState(false);
  const profileRef = useRef(null);

  const [user, setUser] = useState(() => {
    const saved = localStorage.getItem('user');
    return saved ? JSON.parse(saved) : null;
  });

  const handleLogin = (userData) => {
    setUser(userData);
    navigate('/');
  };

  const handleLogout = () => {
    setUser(null);
    localStorage.removeItem('user');
    setProfileOpen(false);
    navigate('/login');
  };

  useEffect(() => {
    function handleClickOutside(e) {
      if (profileRef.current && !profileRef.current.contains(e.target)) {
        setProfileOpen(false);
      }
    }
    function handleUserUpdated() {
      const saved = localStorage.getItem('user');
      if (saved) setUser(JSON.parse(saved));
    }
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('userUpdated', handleUserUpdated);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('userUpdated', handleUserUpdated);
    };
  }, []);

  // If not logged in, show login/signup pages only
  if (!user) {
    return (
      <Routes>
        <Route path="/login" element={<Login onLogin={handleLogin} />} />
        <Route path="/signup" element={<Signup onLogin={handleLogin} />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }

  const initials = user.fullName
    ? user.fullName.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)
    : 'U';

  // Show only the first word of fullName, falling back to the email's local part
  const firstName = (() => {
    if (user.fullName && user.fullName.trim()) {
      const first = user.fullName.trim().split(/\s+/)[0];
      // If "fullName" was entered as the email, prefer the email's local part
      if (first.includes('@') && user.email) {
        const local = user.email.split('@')[0];
        return local.charAt(0).toUpperCase() + local.slice(1);
      }
      return first;
    }
    if (user.email) {
      const local = user.email.split('@')[0];
      return local.charAt(0).toUpperCase() + local.slice(1);
    }
    return 'User';
  })();

  return (
    <div className="appShell">
      <aside className="sideNav">
        <div className="brand">
          <div className="brandLogo">GBH</div>
          <div>
            <h3>GuravBusinessHub</h3>
            <small>Management Suite</small>
          </div>
        </div>

        <div className="menu">
          {sidebarItems.map((item) => {
            const isActive = item.to === location.pathname + location.search
              || (item.to === '/' && location.pathname === '/')
              || (item.to === '/catalog' && location.pathname === '/catalog' && !location.search);
            return (
              <NavLink
                key={item.name}
                to={item.to}
                className={isActive ? 'menuItem active' : 'menuItem'}
              >
                {item.name}
              </NavLink>
            );
          })}
        </div>

        <div className="footerNav">
          <NavLink to="/new-bill" className="newBillButton">+ New Bill</NavLink>
          <NavLink to="/help-center" className="helpButton">Help Center</NavLink>
        </div>
      </aside>

      <div className="mainArea">
        <header className="topBar">
          <div className="topLeft">
            <h2>GuravBusinessHub</h2>
            <nav className="topTabs">
              <NavLink to="/" end className={({ isActive }) => (isActive ? 'tab active' : 'tab')}>Dashboard</NavLink>
              <NavLink to="/catalog" className={({ isActive }) => (isActive ? 'tab active' : 'tab')}>Inventory</NavLink>
              <NavLink to="/track-keeper" className={({ isActive }) => (isActive ? 'tab active' : 'tab')}>Reports</NavLink>
            </nav>
          </div>
          <div className="topRight">
            <GlobalSearch />
            <Notifications user={user} />
            <button className="iconBtn" onClick={() => navigate('/settings')} title="Settings">⚙️</button>
            <div className="profileWrapper" ref={profileRef}>
              {user.avatar ? (
                <img
                  src={user.avatar}
                  alt={firstName}
                  className="avatar avatarPhoto"
                  onClick={() => setProfileOpen(!profileOpen)}
                  title="Profile"
                />
              ) : (
                <span className="avatar" onClick={() => setProfileOpen(!profileOpen)} title="Profile">{initials}</span>
              )}
              {profileOpen && (
                <div className="profileDropdown">
                  <div className="profileHeader">
                    {user.avatar ? (
                      <img src={user.avatar} alt={firstName} className="profileAvatar profileAvatarPhoto" />
                    ) : (
                      <div className="profileAvatar">{initials}</div>
                    )}
                    <div>
                      <strong title={firstName}>{firstName}</strong>
                      <small title={user.email}>{user.email}</small>
                    </div>
                  </div>
                  <hr />
                  <button onClick={() => { navigate('/profile'); setProfileOpen(false); }}>👤 My Profile</button>
                  <button onClick={() => { navigate('/settings'); setProfileOpen(false); }}>🏢 Business Settings</button>
                  <hr />
                  <button className="logoutBtn" onClick={handleLogout}>Logout</button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="content">
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/catalog" element={<ProductCatalog />} />
            <Route path="/new-bill" element={<NewBill />} />
            <Route path="/settings" element={<BusinessSettings />} />
            <Route path="/profile" element={<UserProfile />} />
            <Route path="/track-keeper" element={<TrackKeeper />} />
            <Route path="/help-center" element={<HelpCenter />} />
            <Route path="/products" element={<ProductManagement />} />
            <Route path="/categories" element={<CategoryManagement />} />
            <Route path="/customers" element={<CustomerManagement />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </div>

      <VoiceAssistant onLogout={handleLogout} />
    </div>
  );
}

export default App;
