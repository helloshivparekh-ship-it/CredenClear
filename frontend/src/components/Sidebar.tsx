import React from 'react';
import { ShieldCheck, PieChart, Sliders, FolderOpen } from 'lucide-react';

interface SidebarProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ activeTab, setActiveTab }) => {
  return (
    <aside className="w-72 bg-neutral-900 border-r border-neutral-800 flex flex-col justify-between shrink-0 select-none">
      <div>
        {/* Brand */}
        <div className="p-6 flex items-center gap-3 border-b border-neutral-800">
          <div className="w-10 h-10 rounded-xl bg-rose-900 flex items-center justify-center text-white border border-rose-700/60 shadow-lg shadow-rose-950/50">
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

        {/* Nav Menu */}
        <nav className="p-4 space-y-1">
          <button
            type="button"
            onClick={() => setActiveTab('dashboard')}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl font-medium text-sm transition-all cursor-pointer ${
              activeTab === 'dashboard'
                ? 'bg-rose-900 text-white border border-rose-700/60 shadow-lg shadow-rose-950/40'
                : 'text-neutral-400 hover:text-white hover:bg-neutral-800/70'
            }`}
          >
            <PieChart className="w-5 h-5" /> Dashboard
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('rules')}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl font-medium text-sm transition-all cursor-pointer ${
              activeTab === 'rules'
                ? 'bg-rose-900 text-white border border-rose-700/60 shadow-lg shadow-rose-950/40'
                : 'text-neutral-400 hover:text-white hover:bg-neutral-800/70'
            }`}
          >
            <Sliders className="w-5 h-5" /> Compliance Rules
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('samples')}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl font-medium text-sm transition-all cursor-pointer ${
              activeTab === 'samples'
                ? 'bg-rose-900 text-white border border-rose-700/60 shadow-lg shadow-rose-950/40'
                : 'text-neutral-400 hover:text-white hover:bg-neutral-800/70'
            }`}
          >
            <FolderOpen className="w-5 h-5" /> Sample Library
          </button>
        </nav>
      </div>
    </aside>
  );
};
