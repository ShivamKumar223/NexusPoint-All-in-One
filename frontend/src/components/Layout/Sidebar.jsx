import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useMenu } from '../../context/MenuContext';
import { IoGridOutline, IoGrid, IoPeopleOutline, IoPeople, IoFolderOutline, IoFolder, IoPeopleCircleOutline, IoPeopleCircle, IoLayersOutline, IoLayers, IoCheckboxOutline, IoCheckbox, IoCalendarOutline, IoCalendar, IoLogOutOutline, IoCodeSlash, IoClose, IoChatbubblesOutline, IoChatbubbles } from 'react-icons/io5';
import { useChat } from '../../context/ChatContext';
import './Sidebar.css';

const navConfig = {
  'master-Admin': [
    { key: 'dashboard', label: 'Dashboard', icon: IoGridOutline, activeIcon: IoGrid, path: '/dashboard' },
    { key: 'members', label: 'Members', icon: IoPeopleOutline, activeIcon: IoPeople, path: '/members' },
    { key: 'projects', label: 'Projects', icon: IoFolderOutline, activeIcon: IoFolder, path: '/projects' },
    { key: 'teams', label: 'Teams', icon: IoPeopleCircleOutline, activeIcon: IoPeopleCircle, path: '/teams' },
    { key: 'chat', label: 'Chat', icon: IoChatbubblesOutline, activeIcon: IoChatbubbles, path: '/chat' },
  ],
  'admin': [
    { key: 'dashboard', label: 'Dashboard', icon: IoGridOutline, activeIcon: IoGrid, path: '/dashboard' },
    { key: 'members', label: 'Members', icon: IoPeopleOutline, activeIcon: IoPeople, path: '/members' },
    { key: 'projects', label: 'Projects', icon: IoFolderOutline, activeIcon: IoFolder, path: '/projects' },
    { key: 'teams', label: 'Teams', icon: IoPeopleCircleOutline, activeIcon: IoPeopleCircle, path: '/teams' },
    { key: 'chat', label: 'Chat', icon: IoChatbubblesOutline, activeIcon: IoChatbubbles, path: '/chat' },
  ],
  'project-manager': [
    { key: 'dashboard', label: 'Dashboard', icon: IoGridOutline, activeIcon: IoGrid, path: '/dashboard' },
    { key: 'projects', label: 'Projects', icon: IoFolderOutline, activeIcon: IoFolder, path: '/projects' },
    { key: 'teams', label: 'Teams', icon: IoPeopleCircleOutline, activeIcon: IoPeopleCircle, path: '/teams' },
    { key: 'modules', label: 'Modules', icon: IoLayersOutline, activeIcon: IoLayers, path: '/modules' },
    { key: 'chat', label: 'Chat', icon: IoChatbubblesOutline, activeIcon: IoChatbubbles, path: '/chat' },
    { key: 'todo', label: 'Todo', icon: IoCalendarOutline, activeIcon: IoCalendar, path: '/todo' },
  ],
  'team-owner': [
    { key: 'dashboard', label: 'Dashboard', icon: IoGridOutline, activeIcon: IoGrid, path: '/dashboard' },
    { key: 'modules', label: 'Modules', icon: IoLayersOutline, activeIcon: IoLayers, path: '/modules' },
    { key: 'tasks', label: 'Tasks', icon: IoCheckboxOutline, activeIcon: IoCheckbox, path: '/tasks' },
    { key: 'chat', label: 'Chat', icon: IoChatbubblesOutline, activeIcon: IoChatbubbles, path: '/chat' },
    { key: 'todo', label: 'Todo', icon: IoCalendarOutline, activeIcon: IoCalendar, path: '/todo' },
  ],
  'developer': [
    { key: 'dashboard', label: 'Dashboard', icon: IoGridOutline, activeIcon: IoGrid, path: '/dashboard' },
    { key: 'tasks', label: 'Tasks', icon: IoCheckboxOutline, activeIcon: IoCheckbox, path: '/tasks' },
    { key: 'chat', label: 'Chat', icon: IoChatbubblesOutline, activeIcon: IoChatbubbles, path: '/chat' },
    { key: 'todo', label: 'Todo', icon: IoCalendarOutline, activeIcon: IoCalendar, path: '/todo' },
  ],
};

const Sidebar = () => {
  const { user, logout, getRole } = useAuth();
  const { activeMenu, setActiveMenu, sidebarOpen, closeSidebar } = useMenu();
  const { totalUnread } = useChat();
  const navigate = useNavigate();
  const location = useLocation();
  const role = getRole();
  const navItems = navConfig[role] || [];

  const handleNav = (item) => {
    setActiveMenu(item.key);
    navigate(item.path);
    if (window.innerWidth <= 1024) closeSidebar();
  };

  const handleLogout = () => { logout(); navigate('/'); };

  const displayName = user?.ownerName || user?.name || 'User';
  const displayRole = role === 'master-Admin' ? 'Master Admin' : role?.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');

  return (
    <>
      {sidebarOpen && <div className="sidebar-overlay" onClick={closeSidebar} />}
      <aside className={`sidebar ${sidebarOpen ? 'sidebar-open' : ''}`}>
        <div className="sidebar-brand">
          <img src="/icon3.png" alt="" style={{ height:"50px"}} /><span className="brand-text">NexusPoint</span>
          <button className="sidebar-close-btn" onClick={closeSidebar}><IoClose size={20} /></button>
        </div>
        <nav className="sidebar-nav">
          {navItems.map(item => {
            const isActive = location.pathname.startsWith(item.path) || activeMenu === item.key;
            const Icon = isActive ? item.activeIcon : item.icon;
            return (
              <button key={item.key} className={`nav-item ${isActive ? 'nav-item-active' : ''}`} onClick={() => handleNav(item)} title={item.label} style={{ position: 'relative' }}>
                <Icon className="nav-icon" />
                <span className="nav-label">{item.label}</span>
                {item.key === 'chat' && totalUnread > 0 && (
                  <span style={{ position: 'absolute', top: 6, right: 10, background: 'var(--danger, #ef4444)', color: '#fff', fontSize: '0.6rem', fontWeight: 700, minWidth: 16, height: 16, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 4px' }}>
                    {totalUnread > 99 ? '99+' : totalUnread}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
        <div className="sidebar-footer">
          <div className="sidebar-user">
            <div className="user-avatar">{displayName.charAt(0).toUpperCase()}</div>
            <div className="user-info">
              <p className="user-name">{displayName}</p>
              <span className="user-role-badge">{displayRole}</span>
            </div>
          </div>
          <button className="nav-item nav-logout" onClick={handleLogout}>
            <IoLogOutOutline className="nav-icon" />
            <span className="nav-label">Logout</span>
          </button>
        </div>
      </aside>
    </>
  );
};

export default Sidebar;
