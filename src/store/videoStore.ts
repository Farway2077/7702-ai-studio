import { create } from 'zustand';
import type { GeneratedVideo, VideoTaskResponse } from '../types';

export interface VideoTask {
  taskId: string;
  prompt: string;
  mode: string;
  model?: string;
  status: VideoTaskResponse['status'];
  progress: number;
  video?: GeneratedVideo;
  error?: string;
  createdAt: number;
}

interface VideoState {
  tasks: VideoTask[];
  activeTaskId: string | null;
  isGenerating: boolean;

  addTask: (taskId: string, prompt: string, mode: string, model: string) => void;
  updateTask: (taskId: string, updates: Partial<VideoTask>) => void;
  setActiveTask: (taskId: string | null) => void;
  setIsGenerating: (v: boolean) => void;
  removeTask: (taskId: string) => void;
  clearCompletedTasks: () => void;
}

function loadTasks(): VideoTask[] {
  try {
    const raw = localStorage.getItem('ai-chat-video-tasks');
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveTasks(tasks: VideoTask[]) {
  try {
    localStorage.setItem('ai-chat-video-tasks', JSON.stringify(tasks));
  } catch {
    // localStorage 可能配额不足，静默忽略
  }
}

export const useVideoStore = create<VideoState>((set) => ({
  tasks: loadTasks(),
  activeTaskId: null,
  isGenerating: false,

  addTask: (taskId, prompt, mode, model) => {
    const task: VideoTask = {
      taskId,
      prompt,
      mode,
      model,
      status: 'queued',
      progress: 0,
      createdAt: Date.now(),
    };
    set((s) => {
      const newTasks = [task, ...s.tasks];
      saveTasks(newTasks);
      return { tasks: newTasks, activeTaskId: taskId, isGenerating: true };
    });
  },

  updateTask: (taskId, updates) => {
    set((s) => {
      const newTasks = s.tasks.map((t) =>
        t.taskId === taskId ? { ...t, ...updates } : t,
      );
      saveTasks(newTasks);
      const terminal = new Set(['completed', 'failed', 'canceled']);
      const activeTaskId = s.activeTaskId === taskId && terminal.has(String(updates.status))
        ? newTasks.find((task) => !terminal.has(String(task.status)))?.taskId ?? null
        : s.activeTaskId;
      return { tasks: newTasks, activeTaskId };
    });
  },

  setActiveTask: (taskId) => set({ activeTaskId: taskId }),

  setIsGenerating: (v) => set({ isGenerating: v }),

  clearCompletedTasks: () => {
    set((s) => {
      const newTasks = s.tasks.filter((t) => !['completed', 'failed', 'canceled'].includes(String(t.status)));
      saveTasks(newTasks);
      return {
        tasks: newTasks,
        activeTaskId: newTasks.some((task) => task.taskId === s.activeTaskId)
          ? s.activeTaskId
          : newTasks[0]?.taskId ?? null,
      };
    });
  },

  removeTask: (taskId: string) => {
    set((s) => {
      const newTasks = s.tasks.filter((t) => t.taskId !== taskId);
      saveTasks(newTasks);
      return {
        tasks: newTasks,
        activeTaskId: s.activeTaskId === taskId
          ? newTasks[0]?.taskId ?? null
          : s.activeTaskId,
      };
    });
  },
}));
