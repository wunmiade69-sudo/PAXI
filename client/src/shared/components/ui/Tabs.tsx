import React, { useState } from 'react';
import clsx from 'clsx';

export interface TabItem {
  id: string;
  label: string;
  content: React.ReactNode;
  icon?: React.ReactNode;
  badge?: string | number;
}

interface TabsProps {
  tabs: TabItem[];
  defaultTab?: string;
  onChange?: (tabId: string) => void;
  variant?: 'default' | 'pills' | 'underline';
}

export const Tabs: React.FC<TabsProps> = ({ tabs, defaultTab, onChange, variant = 'default' }) => {
  const [activeTab, setActiveTab] = useState(defaultTab || tabs[0]?.id);

  const handleTabChange = (tabId: string) => {
    setActiveTab(tabId);
    onChange?.(tabId);
  };

  const tabVariants = {
    default: {
      tab: 'px-4 py-2.5 rounded-lg font-medium transition-all duration-200',
      active: 'bg-blue-600 text-white',
      inactive: 'text-slate-400 hover:text-slate-300 hover:bg-slate-800',
    },
    pills: {
      tab: 'px-3 py-1.5 rounded-full text-sm font-medium transition-all duration-200',
      active: 'bg-blue-600 text-white',
      inactive: 'text-slate-400 hover:text-slate-300',
    },
    underline: {
      tab: 'px-4 py-2.5 font-medium transition-all duration-200 border-b-2',
      active: 'border-blue-600 text-white',
      inactive: 'border-transparent text-slate-400 hover:text-slate-300',
    },
  };

  const styles = tabVariants[variant];

  return (
    <div className="space-y-4">
      {/* Tab List */}
      <div className={clsx('flex gap-2', variant === 'underline' && 'border-b border-slate-700')}>
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => handleTabChange(tab.id)}
            className={clsx(
              styles.tab,
              activeTab === tab.id ? styles.active : styles.inactive
            )}
          >
            <span className="flex items-center gap-2">
              {tab.icon}
              {tab.label}
              {tab.badge && (
                <span className="ml-2 inline-flex h-5 w-5 items-center justify-center rounded-full bg-red-600 text-xs font-bold">
                  {tab.badge}
                </span>
              )}
            </span>
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div className="animate-in fade-in duration-200">
        {tabs.find((tab) => tab.id === activeTab)?.content}
      </div>
    </div>
  );
};

export default Tabs;
