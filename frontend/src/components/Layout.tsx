import { useState, useEffect } from 'react';
import { Outlet } from 'react-router-dom';
import Sidebar from './Sidebar';
import { Menu } from 'lucide-react';

export default function Layout() {
  const [sidebarOpen, setSidebarOpen] = useState(window.innerWidth > 1024);

  useEffect(() => {
    const handleResize = () => {
      // Keep it open on desktop, closed on mobile/tablet
      setSidebarOpen(window.innerWidth > 1024);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  return (
    <div className="min-h-screen bg-[#0B0F19]">
      <Sidebar sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />
      
      {/* Mobile Toggle Button */}
      {!sidebarOpen && (
        <button
          onClick={() => setSidebarOpen(true)}
          className="lg:hidden fixed top-4 left-4 z-30 p-2.5 bg-gray-800/80 hover:bg-gray-700 border border-gray-700/50 rounded-lg text-white shadow-lg backdrop-blur-sm transition-all"
        >
          <Menu size={20} />
        </button>
      )}

      <main
        className={`transition-all duration-300 min-w-0 ${
          sidebarOpen ? 'lg:ml-80' : 'lg:ml-24'
        }`}
      >
        <div className="min-h-screen p-4 sm:p-8">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
