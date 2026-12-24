import { useEffect, useMemo, useState } from 'react';
import { useCanvasStore } from '../../store/canvasStore';
import { useSettingsStore } from '../../store/settingsStore';
import { useAppPreferencesStore } from '../../store/appPreferencesStore';
import { useUIStore } from '../../store/uiStore';
import { clearGenerationLogs, loadGenerationLogs } from '../../api/canvasAPI';
import { importCanvasFromJson } from '../../utils/canvasExport';
import { getDesktopAPI, isDesktopApp, saveFileWithDialog } from '../../utils/desktop';
import { resolveCanvasEdges } from '../../utils/canvasGeometry';
import { SettingsRow, SettingsSection } from './SettingsControls';

export function DataSettingsTab() {
  const { canvases, importCanvas } = useCanvasStore();
  const { relays } = useSettingsStore();
  const { prefs, resetPrefs } = useAppPreferencesStore();
  const pushToast = useUIStore((s) => s.pushToast);

  const [dataDir, setDataDir] = useState<string>('');
  const [logCount, setLogCount] = useState(() => loadGenerationLogs().length);
  const [confirmReset, setConfirmReset] = useState(false);

  const desktop = isDesktopApp();

  useEffect(() => {
    if (!desktop) return;
    let active = true;
    void getDesktopAPI()
      ?.storage.getDir()
      .then((dir) => {
        if (active) setDataDir(dir);
      });
    return () => {
      active = false;
    };
  }, [desktop]);

  const stats = useMemo(() => {
    let totalNodes = 0;
    let totalEdges = 0;
    for (const cv of canvases) {
      totalNodes += cv.nodes.length;
      totalEdges += resolveCanvasEdges(cv.nodes, cv.edges).length;
    }
    return { totalNodes, totalEdges };
  }, [canvases]);

  const handleBackupWorkspace = async () => {
    try {
      const payload = {
        schema: '7702-studio-workspace-backup/v1',
        exportedAt: new Date().toISOString(),
        preferences: prefs,
        canvases,
      };
      const res = await saveFileWithDialog({
        defaultName: `7702-studio-backup-${new Date().toISOString().slice(0, 10)}.json`,
        filters: [{ name: '工作区备份 JSON', extensions: ['json'] }],
        content: JSON.stringify(payload, null, 2),
        encoding: 'utf8',
      });
      if (res.saved) {
        pushToast('已导出全量工作区备份（不含 API Key）', 'success');
      }
    } catch (e) {
      pushToast(e instanceof Error ? e.message : '备份失败', 'error');
    }
  };

  const handleImportCanvas = async () => {
    try {
      const parsed = await importCanvasFromJson();
      if (!parsed) return;
      importCanvas(parsed);
      pushToast(`已导入画布「${parsed.title || '导入画布'}」`, 'success');
    } catch (e) {
      pushToast(e instanceof Error ? e.message : '导入失败', 'error');
    }
  };

  const handleClearLogs = () => {
    clearGenerationLogs();
    setLogCount(0);
    pushToast('已清理全部生图历史日志', 'info', 2000);
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Stats cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        {[
          { label: '无限画布', value: canvases.length },
          { label: '节点总数', value: stats.totalNodes },
          { label: '连线总数', value: stats.totalEdges },
          { label: 'API 服务', value: relays.length },
        ].map((item) => (
          <div
            key={item.label}
            className="rounded-[12px] border border-default bg-[var(--bg-subtle)] px-3.5 py-3"
          >
            <div className="text-[11px] text-tertiary">{item.label}</div>
            <div className="text-xl font-bold text-primary tabular-nums mt-0.5">{item.value}</div>
          </div>
        ))}
      </div>

      <SettingsSection title="本地持久化与工作区备份" description="桌面端画布与高清生成图均无损保存在本地磁盘">
        {desktop && (
          <SettingsRow
            title="本地数据存储目录"
            description={dataDir || '正在读取目录路径…'}
            control={
              <button
                type="button"
                onClick={() => void getDesktopAPI()?.storage.openDir()}
                className="btn btn-ghost py-1.5 px-3 text-xs"
              >
                打开文件夹
              </button>
            }
          />
        )}

        <SettingsRow
          title="导出全量工作区备份"
          description="打包导出所有画布与应用偏好设置（为保障安全，不含 API 密钥）"
          control={
            <button type="button" onClick={() => void handleBackupWorkspace()} className="btn btn-primary py-1.5 px-3 text-xs">
              导出备份
            </button>
          }
        />

        <SettingsRow
          title="导入单个画布文件"
          description="从本地导入 .canvas.json 画布并加入到画布列表"
          control={
            <button type="button" onClick={() => void handleImportCanvas()} className="btn btn-ghost py-1.5 px-3 text-xs">
              选择文件
            </button>
          }
        />
      </SettingsSection>

      <SettingsSection title="清理与重置">
        <SettingsRow
          title="清理生图调用日志"
          description={`当前缓存了 ${logCount} 条本地生成记录元数据`}
          control={
            <button
              type="button"
              onClick={handleClearLogs}
              disabled={logCount === 0}
              className="btn btn-ghost py-1.5 px-3 text-xs disabled:opacity-40"
            >
              立即清理
            </button>
          }
        />

        <SettingsRow
          title="恢复默认应用设置"
          description="仅重置外观、画布清晰度与 Agent 偏好，不会删除你的画布与 API 中转站"
          control={
            confirmReset ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="btn btn-ghost py-1 px-2.5 text-xs"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={() => {
                    resetPrefs();
                    setConfirmReset(false);
                    pushToast('已恢复默认应用设置', 'success');
                  }}
                  className="btn py-1 px-2.5 text-xs text-white"
                  style={{ background: 'var(--error)' }}
                >
                  确认重置
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="btn btn-ghost py-1.5 px-3 text-xs text-error"
              >
                恢复默认
              </button>
            )
          }
        />
      </SettingsSection>
    </div>
  );
}

const SHORTCUT_GROUPS: { title: string; items: [string, string][] }[] = [
  {
    title: '全局与窗口',
    items: [
      ['打开应用总设置', 'Ctrl + ,'],
      ['展开 / 收起原生 Canvas Agent 面板', 'Ctrl + J'],
      ['全局搜索节点与命令面板', 'Ctrl + K'],
      ['展开 / 收起左侧画布列表', 'Ctrl + B'],
    ],
  },
  {
    title: '画布导航与选择',
    items: [
      ['拖动画布（惯性平滑移动）', '鼠标左键拖拽空白'],
      ['拉框批量多选卡片', 'Shift + 左键拖拽 / 按 V 切换'],
      ['切换拖动画布 / 框选工具', 'H / V'],
      ['指针居中平滑缩放', '鼠标滚轮'],
      ['右键上下文菜单', '鼠标右键'],
      ['适应全部内容到视野 / 重置 100%', 'Ctrl + 0 / Ctrl + 1'],
      ['放大 / 缩小', 'Ctrl + + / Ctrl + -'],
      ['拖动卡片时临时关闭对齐吸附', '按住 Alt'],
    ],
  },
  {
    title: '节点创建与编辑',
    items: [
      ['新建 笔记 / 便签 / 图片 / 链接 / 分组', 'N / S / I / L / F'],
      ['新建 AI 对话 / AI 生图 / AI 视频节点', 'A / G / M'],
      ['撤销 / 重做（60 步历史）', 'Ctrl + Z / Ctrl + Shift + Z'],
      ['打包选中卡片为分组容器', 'Ctrl + G'],
      ['克隆选中 / 全选 / 删除选中', 'Ctrl + D / Ctrl + A / Delete'],
    ],
  },
];

export function ShortcutsAndAboutTab() {
  const api = getDesktopAPI();

  return (
    <div className="space-y-6 animate-fade-in">
      {SHORTCUT_GROUPS.map((group) => (
        <SettingsSection key={group.title} title={group.title}>
          {group.items.map(([label, keys]) => (
            <div key={label} className="px-4 py-2.5 flex items-center justify-between gap-4">
              <span className="text-[12.5px] text-primary">{label}</span>
              <kbd className="px-2 py-0.5 rounded-[7px] border border-default bg-[var(--surface-elevated)] text-[11px] font-semibold text-secondary shrink-0">
                {keys}
              </kbd>
            </div>
          ))}
        </SettingsSection>
      ))}

      <SettingsSection title="关于 7702 Studio">
        <div className="px-4 py-3.5 space-y-2 text-xs text-secondary">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-primary">7702 Studio（原生 Agent + 无限画布桌面版）</span>
            <span className="chip text-[10.5px]">v1.0.0</span>
          </div>
          <p className="text-[11px] text-tertiary leading-relaxed">
            基于 Electron、React 19、TypeScript、Vite 8 与 Tailwind CSS v4 构建，支持多模型协议、本地磁盘无损存储与 60/120fps 物理画布引擎。
          </p>
          {api && (
            <div className="flex flex-wrap gap-2 pt-1 text-[11px] text-tertiary">
              <span className="chip">Electron {api.versions.electron}</span>
              <span className="chip">Chromium {api.versions.chrome}</span>
              <span className="chip">Node {api.versions.node}</span>
              <span className="chip">平台 {api.platform}</span>
            </div>
          )}
        </div>
      </SettingsSection>
    </div>
  );
}
