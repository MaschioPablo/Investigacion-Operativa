import { useState } from 'react';
import { Outlet } from 'react-router-dom';
import Sidebar from './Sidebar';

export default function Layout() {
  const [sidebarOpen, setSidebarOpen] = useState(true);

  return (
    <div className="min-h-screen bg-[#0B0F19]">
      <Sidebar sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />
      <main
        className={`transition-all duration-300 ${sidebarOpen ? 'ml-80' : 'ml-24'}`}
      >
        <div className="min-h-screen p-8">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
