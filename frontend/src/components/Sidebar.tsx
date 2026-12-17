import React from 'react';
import { ShieldCheck, PieChart, Sliders, FolderOpen } from 'lucide-react';

interface SidebarProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ activeTab, setActiveTab }) => {
  const navItems = [
    { id: 'dashboard', label: 'Dashboard', icon: PieChart },
    { id: 'rules', label: 'Compliance Rules', icon: Sliders },
    { id: 'samples', label: 'Sample Library', icon: FolderOpen },
  ];

  return (
    <aside className="w-full lg:w-72 bg-neutral-900 border-b lg:border-b-0 lg:border-r border-neutral-800 flex flex-col justify-between shrink-0 select-none">
      <div>
        {/* Brand */}
        <div className="p-4 lg:p-6 flex items-center gap-3 border-b border-neutral-800">
          <div className="w-10 h-10 rounded-xl bg-rose-900 flex items-center justify-center text-white border border-rose-700/60 shadow-lg shadow-rose-950/50 shrink-0">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h1 className="font-bold text-lg text-white tracking-tight">
              CredenClear
            </h1>
            <span className="text-xs text-rose-400 font-medium">
              AI Compliance Engine
            </span>
          </div>
        </div>

        {/* Responsive Nav Menu: horizontal on mobile, vertical on desktop */}
        <nav className="p-3 lg:p-4 flex lg:flex-col gap-1.5 overflow-x-auto">
          {navItems.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`flex items-center gap-2.5 lg:gap-3 px-4 py-2.5 lg:py-3 rounded-xl font-medium text-sm transition-all cursor-pointer whitespace-nowrap shrink-0 lg:w-full ${
                activeTab === id
                  ? 'bg-rose-900 text-white border border-rose-700/60 shadow-lg shadow-rose-950/40'
                  : 'text-neutral-400 hover:text-white hover:bg-neutral-800/70'
              }`}
            >
              <Icon className="w-5 h-5 shrink-0" />
              {label}
            </button>
          ))}
        </nav>
      </div>
    </aside>
  );
};
