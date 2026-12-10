import React, { useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import Sidebar from '../Sidebar';
import Navbar from '../Navbar';

const SIDEBAR_STORAGE_KEY = 'solarscope.sidebar.collapsed';

const AMBIENT_MOTES = [
  { left: '12%', top: '26%', size: 5, color: 'rgba(245, 166, 35, 0.30)', duration: '18s', delay: '0s', drift: '18px' },
  { left: '34%', top: '62%', size: 4, color: 'rgba(16, 185, 129, 0.24)', duration: '24s', delay: '2.5s', drift: '-14px' },
  { left: '66%', top: '22%', size: 6, color: 'rgba(255, 200, 87, 0.28)', duration: '21s', delay: '4.1s', drift: '20px' },
  { left: '84%', top: '54%', size: 4, color: 'rgba(245, 166, 35, 0.24)', duration: '17s', delay: '1.2s', drift: '-16px' },
  { left: '52%', top: '82%', size: 5, color: 'rgba(16, 185, 129, 0.22)', duration: '27s', delay: '5.5s', drift: '12px' },
];

const AppLayout = () => {
  const location = useLocation();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [mobileDrawerPath, setMobileDrawerPath] = useState(null);
  const mobileMenuOpen = mobileDrawerPath === location.pathname;

  const handleToggleCollapse = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  return (
    <div className="flex h-screen overflow-hidden bg-[#F5F7FB] font-sans text-[#172033]">
      <Sidebar
        collapsed={sidebarCollapsed}
        onToggleCollapse={handleToggleCollapse}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileDrawerPath(null)}
      />

      <div className="flex h-screen min-w-0 flex-1 flex-col overflow-hidden">
        <Navbar onOpenMobileMenu={() => setMobileDrawerPath(location.pathname)} />
        <main className="relative flex-1 overflow-y-auto overflow-x-hidden bg-[#F5F7FB] p-4 sm:p-6 md:p-8">
          {/* Continuous subtle ambient background washes & floating particles */}
          <div
            className={`pointer-events-none fixed inset-0 z-0 overflow-hidden transition-[left] duration-300 ${
              sidebarCollapsed ? 'md:left-[82px]' : 'md:left-64'
            }`}
            aria-hidden="true"
          >
            <div
              className="animate-dash-ambient absolute -inset-24"
              style={{
                background:
                  'radial-gradient(circle at 82% 14%, rgba(245, 166, 35, 0.08) 0%, transparent 38%), radial-gradient(circle at 18% 78%, rgba(16, 185, 129, 0.06) 0%, transparent 42%)',
              }}
            />
            {AMBIENT_MOTES.map((mote, index) => (
              <span
                key={index}
                className="animate-dash-float absolute rounded-full"
                style={{
                  left: mote.left,
                  top: mote.top,
                  width: `${mote.size}px`,
                  height: `${mote.size}px`,
                  backgroundColor: mote.color,
                  filter: 'blur(0.5px)',
                  '--p-duration': mote.duration,
                  '--p-delay': mote.delay,
                  '--p-drift': mote.drift,
                  '--p-opacity': 0.55,
                }}
              />
            ))}
          </div>

          <div className="relative min-w-0 w-full mx-auto max-w-[1600px]">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
};

export default AppLayout;
