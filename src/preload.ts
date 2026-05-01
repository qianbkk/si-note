import { contextBridge, ipcRenderer } from 'electron';

interface Note {
  id: string;
  title: string;
  content: string;
  category: string;
  is_pinned: number;
  created_at: number;
  updated_at: number;
  sort_order?: number;
  // note_type removed - auto-detected from content
  is_deleted: number;
  deleted_at?: number;
  is_todo: number;
  is_completed: number;
  // 待办增强
  due_date?: number;
  priority: 'low' | 'medium' | 'high';
  parent_id?: string;
  tags?: string[];
}

interface ScratchpadNote {
  id: string;
  title: string;
  content: string;
  category: string;
  is_pinned: number;
  created_at: number;
  updated_at: number;
}

interface Category {
  id: string;
  name: string;
  color: string;
  sort_order: number;
}

interface Tag {
  id: string;
  name: string;
  color: string;
}

interface ShortcutConfig {
  [action: string]: string;
}

contextBridge.exposeInMainWorld('electronAPI', {
  notes: {
    getAll: (sortBy?: string, sortOrder?: 'asc' | 'desc', filter?: string): Promise<Note[]> =>
      ipcRenderer.invoke('notes:getAll', sortBy, sortOrder, filter),
    getById: (id: string): Promise<Note | null> =>
      ipcRenderer.invoke('notes:getById', id),
    create: (note: { id: string; title: string; content: string; category: string; is_todo?: number; due_date?: number; priority?: 'low' | 'medium' | 'high'; parent_id?: string }): Promise<Note | null> =>
      ipcRenderer.invoke('notes:create', note),
    update: (note: { id: string; title?: string; content?: string; category?: string; is_pinned?: number; is_completed?: number; due_date?: number; priority?: 'low' | 'medium' | 'high'; parent_id?: string; tags?: string[] }): Promise<Note | null> =>
      ipcRenderer.invoke('notes:update', note),
    delete: (id: string): Promise<boolean> =>
      ipcRenderer.invoke('notes:delete', id),
    togglePin: (id: string): Promise<Note | null> =>
      ipcRenderer.invoke('notes:togglePin', id),
    toggleTodoComplete: (id: string): Promise<Note | null> =>
      ipcRenderer.invoke('notes:toggleTodoComplete', id),
    restore: (id: string): Promise<Note | null> =>
      ipcRenderer.invoke('notes:restore', id),
    permanentDelete: (id: string): Promise<boolean> =>
      ipcRenderer.invoke('notes:permanentDelete', id),
    emptyRecycleBin: (): Promise<boolean> =>
      ipcRenderer.invoke('notes:emptyRecycleBin'),
    exportPdf: (noteId: string): Promise<string | null> =>
      ipcRenderer.invoke('notes:exportPdf', noteId),
    batchExportZip: (noteIds: string[]): Promise<string | null> =>
      ipcRenderer.invoke('notes:batchExportZip', noteIds),
  },

  recycleBin: {
    getAll: (): Promise<Note[]> =>
      ipcRenderer.invoke('recycleBin:getAll'),
  },

  scratchpad: {
    getAll: (): Promise<ScratchpadNote[]> =>
      ipcRenderer.invoke('scratchpad:getAll'),
    create: (note: { id: string; title: string; content: string; category?: string }): Promise<ScratchpadNote | null> =>
      ipcRenderer.invoke('scratchpad:create', note),
    update: (note: { id: string; title?: string; content?: string; category?: string; is_pinned?: number }): Promise<ScratchpadNote | null> =>
      ipcRenderer.invoke('scratchpad:update', note),
    togglePin: (id: string): Promise<ScratchpadNote | null> =>
      ipcRenderer.invoke('scratchpad:togglePin', id),
    delete: (id: string): Promise<boolean> =>
      ipcRenderer.invoke('scratchpad:delete', id),
    clear: (): Promise<boolean> =>
      ipcRenderer.invoke('scratchpad:clear'),
    batchSaveAsNotes: (ids: string[]): Promise<Note[]> =>
      ipcRenderer.invoke('scratchpad:batchSaveAsNotes', ids),
  },

  categories: {
    getAll: (): Promise<Category[]> =>
      ipcRenderer.invoke('categories:getAll'),
    create: (category: { id: string; name: string; color: string }): Promise<Category | null> =>
      ipcRenderer.invoke('categories:create', category),
    delete: (id: string): Promise<boolean> =>
      ipcRenderer.invoke('categories:delete', id),
  },

  tags: {
    getAll: (): Promise<Tag[]> =>
      ipcRenderer.invoke('tags:getAll'),
    create: (tag: { id: string; name: string; color: string }): Promise<Tag | null> =>
      ipcRenderer.invoke('tags:create', tag),
    delete: (id: string): Promise<boolean> =>
      ipcRenderer.invoke('tags:delete', id),
  },

  shortcuts: {
    get: (): Promise<ShortcutConfig> =>
      ipcRenderer.invoke('shortcuts:get'),
    update: (shortcuts: ShortcutConfig): Promise<boolean> =>
      ipcRenderer.invoke('shortcuts:update', shortcuts),
  },

  assets: {
    saveImage: (base64Data: string, filename: string): Promise<string | null> =>
      ipcRenderer.invoke('assets:saveImage', base64Data, filename),
    getImagePath: (filename: string): Promise<string | null> =>
      ipcRenderer.invoke('assets:getImagePath', filename),
  },

  app: {
    getPath: (name: 'userData' | 'home' | 'desktop'): Promise<string> =>
      ipcRenderer.invoke('app:getPath', name),
    openExternal: (url: string): Promise<void> =>
      ipcRenderer.invoke('app:openExternal', url),
  },

  dialog: {
    showSaveDialog: (options: { title?: string; defaultPath?: string; filters?: { name: string; extensions: string[] }[] }): Promise<{ canceled: boolean; filePath?: string } | null> =>
      ipcRenderer.invoke('dialog:showSaveDialog', options),
    showOpenDialog: (options: { title?: string; filters?: { name: string; extensions: string[] }[]; properties?: string[] }): Promise<{ canceled: boolean; filePaths?: string[] } | null> =>
      ipcRenderer.invoke('dialog:showOpenDialog', options),
  },

  fs: {
    writeFile: (filePath: string, content: string): Promise<boolean> =>
      ipcRenderer.invoke('fs:writeFile', filePath, content),
    readFile: (filePath: string): Promise<{ content: string; filename: string } | null> =>
      ipcRenderer.invoke('fs:readFile', filePath),
  },

  on: (channel: string, callback: (...args: any[]) => void) => {
    ipcRenderer.on(channel, (_event, ...args) => callback(...args));
  },
});
