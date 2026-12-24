import { useEffect, useState, type ReactNode } from 'react';
import { useUIStore, type SettingsTab } from '../../store/uiStore';
import GeneralSettingsTab from './GeneralSettingsTab';
import CanvasSettingsTab from './CanvasSettingsTab';
import AgentSettingsTab from './AgentSettingsTab';
import ApiModelsSettingsTab from './ApiModelsSettingsTab';
import { DataSettingsTab, ShortcutsAndAboutTab } from './DataAndShortcutsTabs';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
}

const NAV_ITEMS: { id: SettingsTab; label: string; subtitle: string; icon: ReactNode }[] = [
  {
    id: 'general',
    label: '通用与外观',
    subtitle: '启动页、主题色、清晰度与动效',
    icon: (
      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.9} d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4" />
      </svg>
    ),
  },
  {
    id: 'canvas',
    label: '无限画布',
    subtitle: '高清渲染、字号、滚轮与吸附',
    icon: (
      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.9} d="M4 5a1 1 0 011-1h5v5H4V5zm10 0h5a1 1 0 011 1v5h-6V5zM4 14h6v6H5a1 1 0 01-1-1v-5zm10 0h6v5a1 1 0 01-1 1h-5v-6z" />
      </svg>
    ),
  },
  {
    id: 'agent',
    label: '原生 Agent',
    subtitle: '编排规模、动效节奏与系统偏好',
    icon: (
      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
      </svg>
    ),
  },
  {
    id: 'api',
    label: 'API 与模型',
    subtitle: '中转站连接、默认模型与协议覆盖',
    icon: (
      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.9} d="M5 12h14M5 12a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v4a2 2 0 01-2 2M5 12a2 2 0 00-2 2v4a2 2 0 002 2h14a2 2 0 002-2v-4a2 2 0 00-2-2" />
      </svg>
    ),
  },
  {
    id: 'data',
    label: '数据与存储',
    subtitle: '本地磁盘目录、备份恢复与清理',
    icon: (
      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.9} d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z" />
      </svg>
    ),
  },
  {
    id: 'shortcuts',
    label: '快捷键与关于',
    subtitle: '效率键位速查与运行环境信息',
    icon: (
      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.9} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
      </svg>
    ),
  },
];

export default function SettingsModal({ open, onClose }: SettingsModalProps) {
  const { settingsTab, setSettingsTab } = useUIStore();
  const [hasNestedModal, setHasNestedModal] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !hasNestedModal) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [hasNestedModal, onClose, open]);

  if (!open) return null;

  const activeMeta = NAV_ITEMS.find((i) => i.id === settingsTab) ?? NAV_ITEMS[0];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 animate-fade-in"
      style={{ background: 'rgba(6, 8, 18, 0.56)', backdropFilter: 'blur(8px)' }}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="应用总设置"
    >
      <div
        className="w-full max-w-4xl h-[82vh] max-h-[720px] surface-elevated rounded-[18px] overflow-hidden animate-scale-in flex"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Left Navigation Rail */}
        <aside className="w-[204px] shrink-0 border-r border-default bg-[var(--bg-subtle)] flex flex-col p-3 gap-1">
          <div className="px-2.5 pt-1 pb-3">
            <div className="text-sm font-bold text-primary tracking-tight">设置中心</div>
            <div className="text-[11px] text-tertiary mt-0.5">7702 Studio 偏好配置</div>
          </div>

          <nav className="flex-1 space-y-1">
            {NAV_ITEMS.map((item) => {
              const active = settingsTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSettingsTab(item.id)}
                  className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-[10px] text-xs font-medium transition-all text-left ${
                    active
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                      : 'text-secondary hover:bg-[var(--surface-muted)] hover:text-primary'
                  }`}
                >
                  <span className="shrink-0">{item.icon}</span>
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="px-2.5 pt-2 border-t border-default text-[10.5px] text-tertiary flex items-center justify-between">
            <span>随时按</span>
            <kbd className="px-1.5 py-0.5 rounded border border-default bg-[var(--surface-elevated)] font-semibold text-secondary">
              Ctrl + ,
            </kbd>
          </div>
        </aside>

        {/* Right Content Area */}
        <div className="flex-1 min-w-0 flex flex-col">
          {/* Header */}
          <div className="shrink-0 px-6 py-4 border-b border-default flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-primary tracking-tight">{activeMeta.label}</h2>
              <p className="text-xs text-tertiary mt-0.5">{activeMeta.subtitle}</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="icon-btn w-8 h-8 surface-muted rounded-[9px] hover:surface-hover shrink-0"
              aria-label="关闭设置"
              title="关闭 (Esc)"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          {/* Scrollable tab body */}
          <div className="flex-1 overflow-y-auto px-6 py-5">
            {settingsTab === 'general' && <GeneralSettingsTab />}
            {settingsTab === 'canvas' && <CanvasSettingsTab />}
            {settingsTab === 'agent' && <AgentSettingsTab />}
            {settingsTab === 'api' && (
              <ApiModelsSettingsTab onSubModalChange={setHasNestedModal} />
            )}
            {settingsTab === 'data' && <DataSettingsTab />}
            {settingsTab === 'shortcuts' && <ShortcutsAndAboutTab />}
          </div>
        </div>
      </div>
    </div>
  );
}
