import { useNavigate, useLocation } from 'react-router-dom';
import { Menu, X } from 'lucide-react';

interface SidebarProps {
  sidebarOpen: boolean;
  setSidebarOpen: (open: boolean) => void;
}

const navItems = [
  { id: 'lineal', path: '/', label: 'Programación Lineal', icon: '📈' },
  { id: 'networks', path: '/redes', label: 'Redes (Grafos)', icon: '🔗' },
  { id: 'inventory', path: '/inventario', label: 'Gestión de Inventario', icon: '📦' },
];

export default function Sidebar({ sidebarOpen, setSidebarOpen }: SidebarProps) {
  const navigate = useNavigate();
  const location = useLocation();

  return (
    <>
      {/* Mobile Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/60 z-30 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside
        className={`fixed left-0 top-0 h-screen bg-[#0E1322] lg:bg-gray-900/50 backdrop-blur-md border-r border-gray-700/50 transition-all duration-300 z-40 ${
          sidebarOpen ? 'w-80 translate-x-0' : 'w-24 -translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="flex flex-col h-full p-6">
          {/* Logo Section */}
          <div className="flex items-center gap-3 mb-8">
            <div className="w-12 h-12 rounded-lg bg-gradient-to-br from-emerald-500 to-emerald-600 flex items-center justify-center flex-shrink-0">
              <span className="text-white font-bold text-lg">IO</span>
            </div>
            {sidebarOpen && (
              <div>
                <h1 className="text-white font-bold text-lg">Solver Pro</h1>
                <p className="text-gray-400 text-xs">Optimización</p>
              </div>
            )}
          </div>

          {/* Toggle Button */}
          <button
            onClick={() => setSidebarOpen(!sidebarOpen)}
            className="mb-8 p-2 hover:bg-gray-800/50 rounded-lg transition-colors text-gray-300 w-fit"
            title={sidebarOpen ? 'Contraer' : 'Expandir'}
          >
            {sidebarOpen ? <X size={20} /> : <Menu size={20} />}
          </button>

          {/* Navigation */}
          <nav className="flex-1 space-y-2">
            {navItems.map((item) => {
              const isActive = location.pathname === item.path;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    navigate(item.path);
                    // Close sidebar on mobile after clicking
                    if (window.innerWidth <= 1024) {
                      setSidebarOpen(false);
                    }
                  }}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-all duration-200 text-left ${
                    isActive
                      ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                      : 'text-gray-400 hover:bg-gray-800/30 hover:text-gray-300'
                  }`}
                >
                  <span className="text-xl flex-shrink-0">{item.icon}</span>
                  {sidebarOpen && <span className="text-sm font-medium">{item.label}</span>}
                </button>
              );
            })}
          </nav>

          {/* Footer */}
          {sidebarOpen && (
            <div className="pt-4 border-t border-gray-700/50 text-xs text-gray-500">
              <p>v1.0.0</p>
            </div>
          )}
        </div>
      </aside>
    </>
  );
}
