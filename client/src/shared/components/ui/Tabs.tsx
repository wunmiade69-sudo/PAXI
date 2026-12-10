import React, { useRef, useState } from 'react';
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
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleTabChange = (tabId: string) => {
    setActiveTab(tabId);
    onChange?.(tabId);
  };

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    if (tabs.length === 0) return;
    let nextIndex = currentIndex;
    if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % tabs.length;
    else if (event.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = tabs.length - 1;
    else return;
    event.preventDefault();
    const nextTab = tabs[nextIndex];
    if (nextTab) {
      handleTabChange(nextTab.id);
      tabRefs.current[nextIndex]?.focus();
    }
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
  const activeContent = tabs.find((tab) => tab.id === activeTab)?.content ?? null;

  return (
    <div className="space-y-4">
      {/* Tab List */}
      <div role="tablist" aria-label="Page sections" className={clsx('flex min-w-0 flex-wrap gap-2', variant === 'underline' && 'border-b border-slate-700')}>
        {tabs.map((tab, index) => (
          <button
            key={tab.id}
            ref={(element) => { tabRefs.current[index] = element; }}
            type="button"
            role="tab"
            id={`paxi-tab-${tab.id}`}
            aria-selected={activeTab === tab.id}
            aria-controls={`paxi-panel-${tab.id}`}
            tabIndex={activeTab === tab.id ? 0 : -1}
            onClick={() => handleTabChange(tab.id)}
            onKeyDown={(event) => handleTabKeyDown(event, index)}
            className={clsx(
              'min-h-11 shrink-0 whitespace-nowrap',
              styles.tab,
              activeTab === tab.id ? styles.active : styles.inactive
            )}
          >
            <span className="flex min-w-0 items-center gap-2">
              {tab.icon}
              {tab.label}
              {tab.badge !== undefined && tab.badge !== null && tab.badge !== '' && (
                <span className="ml-2 inline-flex h-5 w-5 items-center justify-center rounded-full bg-red-600 text-xs font-bold">
                  {tab.badge}
                </span>
              )}
            </span>
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div role="tabpanel" id={`paxi-panel-${activeTab}`} aria-labelledby={`paxi-tab-${activeTab}`} tabIndex={0} className="min-w-0 animate-in fade-in duration-200 focus:outline-none">
        {activeContent}
      </div>
    </div>
  );
};

export default Tabs;
