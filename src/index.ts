import { app, BrowserWindow, ipcMain, dialog, shell, Menu } from 'electron';
import path from 'path';
import fs from 'fs';
import log from 'electron-log';
import archiver from 'archiver';

declare const MAIN_WINDOW_WEBPACK_ENTRY: string;
declare const MAIN_WINDOW_PRELOAD_WEBPACK_ENTRY: string;

// Configure logging
log.transports.file.level = 'info';
log.transports.console.level = 'debug';

// Handle creating/removing shortcuts on Windows when installing/uninstalling.
if (require('electron-squirrel-startup')) {
  app.quit();
}

interface Note {
  id: string;
  title: string;
  content: string;
  category: string;
  is_pinned: number;
  created_at: number;
  updated_at: number;
  sort_order?: number;
  // note_type 移除 - 由内容自动检测
  is_deleted: number;         // 是否在回收站
  deleted_at?: number;         // 删除时间
  is_todo: number;            // 是否是待办事项
  is_completed: number;       // 待办是否已完成
  // 待办增强
  due_date?: number;          // 截止日期时间戳
  priority: 'low' | 'medium' | 'high';  // 优先级
  parent_id?: string;         // 父任务 ID（子任务）
  tags?: string[];            // 标签 ID 数组
}

interface Tag {
  id: string;
  name: string;
  color: string;
}

interface ShortcutConfig {
  [action: string]: string;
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

interface Scratchpad {
  notes: ScratchpadNote[];
}

interface Category {
  id: string;
  name: string;
  color: string;
  sort_order: number;
}

interface DataStore {
  notes: Note[];
  scratchpad: Scratchpad;
  categories: Category[];
  recycleBin: Note[];  // 回收站
  tags: Tag[];         // 标签
  shortcuts: ShortcutConfig;  // 快捷键配置
}

let mainWindow: BrowserWindow | null = null;
let dataStore: DataStore = { notes: [], scratchpad: { notes: [] }, categories: [], recycleBin: [], tags: [], shortcuts: {} };

// Batch save queue for debouncing saves
let batchSaveTimer: NodeJS.Timeout | null = null;
let isDirty = false;
const BATCH_SAVE_DELAY = 500; // 500ms debounce

// Get user data path
const userDataPath = app.getPath('userData');
const dataPath = path.join(userDataPath, 'notes-data.json');
const shortcutsPath = path.join(userDataPath, 'shortcuts.json');
const assetsPath = path.join(userDataPath, 'assets', 'images');

// Ensure assets directory exists
function ensureAssetsDir() {
  if (!fs.existsSync(assetsPath)) {
    fs.mkdirSync(assetsPath, { recursive: true });
  }
}

// Load data from file
function loadData(): DataStore {
  try {
    if (fs.existsSync(dataPath)) {
      const content = fs.readFileSync(dataPath, 'utf-8');
      const data = JSON.parse(content) as DataStore;
      log.info('Data loaded successfully');

      // Ensure data structure
      if (!data.scratchpad) data.scratchpad = { notes: [] };
      if (!data.recycleBin) data.recycleBin = [];
      if (!data.tags) data.tags = [];
      if (!data.shortcuts) data.shortcuts = {};

      // Create welcome note if notes array is empty and no welcome note exists
      const hasWelcome = data.notes.some(n => n.id.startsWith('welcome-'));
      if (data.notes.length === 0 && !hasWelcome) {
        const now = Date.now();
        const welcomeNote: Note = {
          id: 'welcome-' + now,
          title: '欢迎使用思记笔记',
          content: `# 欢迎使用思记笔记！

这是一份**入门指南**，帮助你快速上手：

## 四大模块

- **📝 速记** - 默认面板，快速记录临时想法
- **📓 笔记** - 长期保存的笔记内容
- **☑️ 待办** - 任务管理，支持子任务嵌套
- **🗑️ 回收站** - 误删恢复，最多保留 30 天

## 新功能一览（v3.4.0）

### 1. 笔记模板
- 新建笔记时可以选择模板：空白笔记、会议记录、日记、学习笔记
- 点击 **"+ 新建笔记"** 按钮选择模板开始

### 2. 今日日记
- 点击工具栏的 **📔 今日日记** 快速打开今日日记
- 自动以当天日期命名，如 "2026年04月09日 日记"

### 3. 增强搜索
- 支持日期范围筛选
- 开启 **🎨 高亮** 模式，搜索结果更加醒目
- 支持按标签筛选笔记

### 4. 笔记统计
- 笔记卡片显示阅读时间估算
- 编辑器内显示字数、字符数、预计阅读时长

## 特色功能

### 左右分栏（笔记对比）
- 在笔记列表中，点击笔记卡片的 **⇿** 按钮，可在侧边打开另一篇笔记
- 点击编辑器顶部的 **➕ 侧边笔记** 按钮，可新建笔记到侧边
- 分栏模式下，两篇笔记**均可独立编辑**，方便左右对比

### 双栏编辑
- 点击工具栏的 **📗 双栏** 按钮可同时显示编辑器和预览

### 链接与反向链接
- 使用 **[[笔记标题]]** 语法链接到其他笔记
- 笔记底部显示 **🔗 反向链接**，方便查看哪些笔记引用了当前笔记

### 丰富的内容支持
- **Mermaid 流程图**：使用 \`\`\`mermaid 代码块
- **LaTeX 数学公式**：支持行内 $公式$ 和块级 $$公式$$
- **代码高亮**：自动识别多种编程语言
- **任务列表**：- [ ] 待办事项

### 批量操作
- 速记支持 **💾 批量保存** 为正式笔记
- 笔记支持 **📦 批量导出** 为 ZIP 文件

### 导入导出
- 支持导入 **.md** 和 **.txt** 文件
- 支持导出为 **MD / HTML / PDF / TXT** 格式

### 主题切换
- 点击右上角 ⚙️ 设置
- 支持 3 种主题颜色：白色、绿色、深色

## 基本操作

### 创建笔记
- 点击左侧的 **📓 笔记** 进入笔记板块
- 点击 **"+ 新建笔记"** 选择模板创建新笔记
- 笔记会自动保存在本地

### Markdown 格式示例

**加粗文本** - 使用 **文字**
*斜体文本* - 使用 *文字*
~~删除线~~ - 使用 ~~文字~~
\`行内代码\` - 使用 \`代码\`
> 引用 - 使用 > 文字

### 待办事项
- 在 **☑️ 待办** 板块创建待办
- 支持优先级（高/中/低）和截止日期
- 点击圆圈标记完成，已完成事项会自动移到底部
- 点击待办右侧的 **+** 按钮可添加**子任务**

> 祝你使用愉快！`,
          category: '默认',
          is_pinned: 1,
          created_at: now,
          updated_at: now,
          is_deleted: 0,
          is_todo: 0,
          is_completed: 0,
          priority: 'medium',
        };
        data.notes.push(welcomeNote);
        forceSaveData(); // Welcome note needs immediate save
        log.info('Welcome note created');
      }

      return data;
    }
  } catch (error) {
    log.error('Failed to load data:', error);
  }
  // Return default data
  return {
    notes: [],
    scratchpad: { notes: [] },
    categories: [{ id: 'default', name: '默认', color: '#6366f1', sort_order: 0 }],
    recycleBin: [],
    tags: [],
    shortcuts: {},
  };
}

// Batch save data with debouncing
function batchSaveData() {
  isDirty = true;
  if (batchSaveTimer) {
    clearTimeout(batchSaveTimer);
  }
  batchSaveTimer = setTimeout(() => {
    saveData();
    isDirty = false;
    batchSaveTimer = null;
  }, BATCH_SAVE_DELAY);
}

// Force immediate save (for critical operations)
function forceSaveData() {
  if (batchSaveTimer) {
    clearTimeout(batchSaveTimer);
    batchSaveTimer = null;
  }
  saveData();
  isDirty = false;
}

// Save data to file
function saveData() {
  try {
    fs.writeFileSync(dataPath, JSON.stringify(dataStore, null, 2), 'utf-8');
    log.info('Data saved successfully');
  } catch (error) {
    log.error('Failed to save data:', error);
  }
}

// Scratchpad now persists - no longer cleared on app close
// Kept for manual clear if needed via IPC
function clearScratchpad() {
  dataStore.scratchpad.notes = [];
  saveData();
  log.info('Scratchpad manually cleared');
}

// Cleanup recycle bin (delete items older than 30 days)
function cleanupRecycleBin() {
  const thirtyDaysAgo = Date.now() - (30 * 24 * 60 * 60 * 1000);
  const beforeCount = dataStore.recycleBin.length;
  dataStore.recycleBin = dataStore.recycleBin.filter(n => {
    if (n.deleted_at && n.deleted_at < thirtyDaysAgo) {
      log.info(`Auto-deleting note from recycle bin: ${n.id}`);
      return false;
    }
    return true;
  });
  if (dataStore.recycleBin.length !== beforeCount) {
    saveData();
  }
}

// Create application menu in Chinese
function createMenu() {
  const template: any[] = [
    {
      label: '文件',
      submenu: [
        { label: '新建笔记', accelerator: 'CmdOrCtrl+N', click: () => mainWindow?.webContents.send('menu:newNote') },
        { label: '新建待办', accelerator: 'CmdOrCtrl+T', click: () => mainWindow?.webContents.send('menu:newTodo') },
        { type: 'separator' },
        { label: '导出笔记', accelerator: 'CmdOrCtrl+E', click: () => mainWindow?.webContents.send('menu:export') },
        { type: 'separator' },
        { label: '退出', accelerator: 'CmdOrCtrl+Q', click: () => app.quit() },
      ],
    },
    {
      label: '编辑',
      submenu: [
        { label: '撤销', accelerator: 'CmdOrCtrl+Z', role: 'undo' },
        { label: '重做', accelerator: 'CmdOrCtrl+Shift+Z', role: 'redo' },
        { type: 'separator' },
        { label: '剪切', accelerator: 'CmdOrCtrl+X', role: 'cut' },
        { label: '复制', accelerator: 'CmdOrCtrl+C', role: 'copy' },
        { label: '粘贴', accelerator: 'CmdOrCtrl+V', role: 'paste' },
        { label: '全选', accelerator: 'CmdOrCtrl+A', role: 'selectAll' },
      ],
    },
    {
      label: '查看',
      submenu: [
        { label: '刷新', accelerator: 'CmdOrCtrl+R', role: 'reload' },
        { label: '开发者工具', accelerator: 'F12', role: 'toggleDevTools' },
        { type: 'separator' },
        { label: '放大', accelerator: 'CmdOrCtrl+Plus', role: 'zoomIn' },
        { label: '缩小', accelerator: 'CmdOrCtrl+-', role: 'zoomOut' },
        { label: '重置缩放', accelerator: 'CmdOrCtrl+0', role: 'resetZoom' },
      ],
    },
    {
      label: '帮助',
      submenu: [
        { label: '关于', click: () => mainWindow?.webContents.send('menu:about') },
      ],
    },
  ];

  const menu = Menu.buildFromTemplate(template as any);
  Menu.setApplicationMenu(menu);
}

const createWindow = (): void => {
  log.info('Creating main window');

  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 800,
    minHeight: 600,
    title: '思记笔记',
    webPreferences: {
      preload: MAIN_WINDOW_PRELOAD_WEBPACK_ENTRY,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  createMenu();
  mainWindow.loadURL(MAIN_WINDOW_WEBPACK_ENTRY);

  // Open DevTools in development
  if (process.env.NODE_ENV === 'development') {
    mainWindow.webContents.openDevTools();
  }

  // Handle window close - scratchpad now persists

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
};

// IPC Handlers
function setupIpcHandlers() {
  // Notes CRUD
  ipcMain.handle('notes:getAll', (_event: any, sortBy: string = 'created_at', sortOrder: 'asc' | 'desc' = 'desc', filter: string = 'all') => {
    let filteredNotes = dataStore.notes.filter(n => n.is_deleted === 0);

    // Filter by type: 'notes' = regular notes, 'todo' = todo items
    if (filter === 'notes') {
      filteredNotes = filteredNotes.filter(n => n.is_todo === 0);
    } else if (filter === 'todo') {
      filteredNotes = filteredNotes.filter(n => n.is_todo === 1);
    }

    const sorted = [...filteredNotes].sort((a, b) => {
      // Pinned first
      if (b.is_pinned !== a.is_pinned) {
        return b.is_pinned - a.is_pinned;
      }
      // For todos: incomplete first, then by created_at
      if (a.is_todo === 1 && b.is_todo === 1) {
        if (a.is_completed !== b.is_completed) {
          return a.is_completed - b.is_completed; // incomplete first
        }
      }
      // Then by selected field
      let aVal: string | number, bVal: string | number;
      switch (sortBy) {
        case 'title':
          aVal = a.title.toLowerCase();
          bVal = b.title.toLowerCase();
          break;
        case 'category':
          aVal = a.category;
          bVal = b.category;
          break;
        case 'updated_at':
          aVal = a.updated_at;
          bVal = b.updated_at;
          break;
        default:
          aVal = a.created_at;
          bVal = b.created_at;
      }
      if (sortOrder === 'asc') {
        return aVal > bVal ? 1 : -1;
      }
      return aVal < bVal ? 1 : -1;
    });
    return sorted;
  });

  ipcMain.handle('notes:getById', (_event: any, id: string) => {
    return dataStore.notes.find(n => n.id === id) || null;
  });

  ipcMain.handle('notes:create', (_event: any, note: { id: string; title: string; content: string; category: string; is_todo?: number; due_date?: number; priority?: 'low' | 'medium' | 'high'; parent_id?: string }) => {
    const now = Date.now();
    const newNote: Note = {
      id: note.id,
      title: note.title || (note.is_todo ? '待办事项' : ''),
      content: note.content || '',
      category: note.category || '默认',
      is_pinned: 0,
      created_at: now,
      updated_at: now,
      is_deleted: 0,
      is_todo: note.is_todo || 0,
      is_completed: 0,
      due_date: note.due_date,
      priority: note.priority || 'medium',
      parent_id: note.parent_id,
    };
    dataStore.notes.push(newNote);
    batchSaveData(); // Debounced save
    return newNote;
  });

  ipcMain.handle('notes:update', (_event: any, note: { id: string; title?: string; content?: string; category?: string; is_pinned?: number; is_completed?: number; due_date?: number; priority?: 'low' | 'medium' | 'high'; parent_id?: string; tags?: string[] }) => {
    const index = dataStore.notes.findIndex(n => n.id === note.id);
    if (index === -1) return null;
    const now = Date.now();
    dataStore.notes[index] = {
      ...dataStore.notes[index],
      ...note,
      updated_at: now,
    };
    batchSaveData(); // Debounced save
    return dataStore.notes[index];
  });

  ipcMain.handle('notes:delete', (_event: any, id: string) => {
    const index = dataStore.notes.findIndex(n => n.id === id);
    if (index !== -1) {
      // Move to recycle bin instead of deleting
      dataStore.notes[index].is_deleted = 1;
      dataStore.notes[index].deleted_at = Date.now();
      forceSaveData(); // Critical operation - immediate save
    }
    return true;
  });

  ipcMain.handle('notes:togglePin', (_event: any, id: string) => {
    const note = dataStore.notes.find(n => n.id === id);
    if (!note) return null;
    note.is_pinned = note.is_pinned ? 0 : 1;
    note.updated_at = Date.now();
    batchSaveData(); // Debounced save
    return note;
  });

  ipcMain.handle('notes:toggleTodoComplete', (_event: any, id: string) => {
    const note = dataStore.notes.find(n => n.id === id);
    if (!note) return null;
    note.is_completed = note.is_completed ? 0 : 1;
    note.updated_at = Date.now();
    batchSaveData(); // Debounced save
    return note;
  });

  ipcMain.handle('notes:restore', (_event: any, id: string) => {
    const note = dataStore.recycleBin.find(n => n.id === id);
    if (note) {
      note.is_deleted = 0;
      note.deleted_at = undefined;
      dataStore.notes.push(note);
      dataStore.recycleBin = dataStore.recycleBin.filter(n => n.id !== id);
      forceSaveData(); // Critical operation - immediate save
      return note;
    }
    return null;
  });

  ipcMain.handle('notes:permanentDelete', (_event: any, id: string) => {
    dataStore.recycleBin = dataStore.recycleBin.filter(n => n.id !== id);
    forceSaveData(); // Critical operation - immediate save
    return true;
  });

  ipcMain.handle('notes:emptyRecycleBin', () => {
    dataStore.recycleBin = [];
    forceSaveData(); // Critical operation - immediate save
    return true;
  });

  // Recycle bin
  ipcMain.handle('recycleBin:getAll', () => {
    return dataStore.recycleBin;
  });

  // Scratchpad
  ipcMain.handle('scratchpad:getAll', () => {
    return dataStore.scratchpad.notes;
  });

  ipcMain.handle('scratchpad:create', (_event: any, note: { id: string; title: string; content: string; category?: string }) => {
    const now = Date.now();
    const newNote: ScratchpadNote = {
      id: note.id,
      title: note.title || '',
      content: note.content || '',
      category: note.category || '默认',
      is_pinned: 0,
      created_at: now,
      updated_at: now,
    };
    dataStore.scratchpad.notes.push(newNote);
    batchSaveData(); // Debounced save
    return newNote;
  });

  ipcMain.handle('scratchpad:update', (_event: any, note: { id: string; title?: string; content?: string; category?: string; is_pinned?: number }) => {
    const index = dataStore.scratchpad.notes.findIndex(n => n.id === note.id);
    if (index === -1) return null;
    dataStore.scratchpad.notes[index] = {
      ...dataStore.scratchpad.notes[index],
      ...note,
      updated_at: Date.now(),
    };
    batchSaveData(); // Debounced save
    return dataStore.scratchpad.notes[index];
  });

  ipcMain.handle('scratchpad:togglePin', (_event: any, id: string) => {
    const note = dataStore.scratchpad.notes.find(n => n.id === id);
    if (!note) return null;
    note.is_pinned = note.is_pinned ? 0 : 1;
    note.updated_at = Date.now();
    batchSaveData(); // Debounced save
    return note;
  });

  ipcMain.handle('scratchpad:delete', (_event: any, id: string) => {
    dataStore.scratchpad.notes = dataStore.scratchpad.notes.filter(n => n.id !== id);
    forceSaveData(); // Critical operation - immediate save
    return true;
  });

  ipcMain.handle('scratchpad:clear', () => {
    dataStore.scratchpad.notes = [];
    forceSaveData(); // Critical operation - immediate save
    return true;
  });

  // Categories
  ipcMain.handle('categories:getAll', () => {
    return dataStore.categories;
  });

  ipcMain.handle('categories:create', (_event: any, category: { id: string; name: string; color: string }) => {
    const maxOrder = dataStore.categories.length > 0 ? Math.max(...dataStore.categories.map(c => c.sort_order)) : 0;
    const newCategory: Category = {
      ...category,
      sort_order: maxOrder + 1,
    };
    dataStore.categories.push(newCategory);
    forceSaveData(); // Critical operation - immediate save
    return newCategory;
  });

  ipcMain.handle('categories:delete', (_event: any, id: string) => {
    if (id === 'default') return false;
    const index = dataStore.categories.findIndex(c => c.id === id);
    if (index !== -1) {
      dataStore.categories.splice(index, 1);
      dataStore.notes.forEach(note => {
        if (note.category === id) {
          note.category = '默认';
        }
      });
      forceSaveData(); // Critical operation - immediate save
    }
    return true;
  });

  // Tags
  ipcMain.handle('tags:getAll', () => {
    return dataStore.tags;
  });

  ipcMain.handle('tags:create', (_event: any, tag: { id: string; name: string; color: string }) => {
    const newTag: Tag = { ...tag };
    dataStore.tags.push(newTag);
    forceSaveData(); // Critical operation - immediate save
    return newTag;
  });

  ipcMain.handle('tags:delete', (_event: any, id: string) => {
    const index = dataStore.tags.findIndex(t => t.id === id);
    if (index !== -1) {
      dataStore.tags.splice(index, 1);
      // Remove tag from all notes
      dataStore.notes.forEach(note => {
        if (note.tags) {
          note.tags = note.tags.filter(tid => tid !== id);
        }
      });
      forceSaveData(); // Critical operation - immediate save
    }
    return true;
  });

  // Shortcuts
  ipcMain.handle('shortcuts:get', () => {
    return dataStore.shortcuts;
  });

  ipcMain.handle('shortcuts:update', (_event: any, shortcuts: ShortcutConfig) => {
    dataStore.shortcuts = shortcuts;
    saveData();
    return true;
  });

  // Scratchpad batch save as notes
  ipcMain.handle('scratchpad:batchSaveAsNotes', (_event: any, ids: string[]) => {
    const saved = [];
    for (const id of ids) {
      const scratch = dataStore.scratchpad.notes.find(n => n.id === id);
      if (scratch) {
        const now = Date.now();
        const newNote: Note = {
          id: 'note-' + now + '-' + Math.random().toString(36).substr(2, 9),
          title: scratch.title || '从速记保存',
          content: scratch.content,
          category: scratch.category || '默认',
          is_pinned: 0,
          created_at: now,
          updated_at: now,
          is_deleted: 0,
          is_todo: 0,
          is_completed: 0,
          priority: 'medium',
        };
        dataStore.notes.push(newNote);
        dataStore.scratchpad.notes = dataStore.scratchpad.notes.filter(n => n.id !== id);
        saved.push(newNote);
      }
    }
    forceSaveData(); // Critical operation - immediate save
    return saved;
  });

  // Export note as PDF
  ipcMain.handle('notes:exportPdf', async (_event: any, noteId: string) => {
    const note = dataStore.notes.find(n => n.id === noteId);
    if (!note || !mainWindow) return null;

    const result = await dialog.showSaveDialog(mainWindow, {
      title: '导出为 PDF',
      defaultPath: `${note.title || '无标题'}.pdf`,
      filters: [{ name: 'PDF', extensions: ['pdf'] }],
    });

    if (result.canceled || !result.filePath) return null;

    try {
      // Create a temporary HTML content for PDF generation
      const htmlContent = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>${note.title || '无标题'}</title>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.0/dist/katex.min.css">
  <style>
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      max-width: 800px;
      margin: 40px auto;
      padding: 20px;
      line-height: 1.6;
      font-size: 14px;
    }
    pre {
      background: #f4f4f4;
      padding: 16px;
      border-radius: 8px;
      overflow-x: auto;
    }
    code {
      background: #f4f4f4;
      padding: 2px 6px;
      border-radius: 4px;
    }
    pre code {
      background: none;
      padding: 0;
    }
    table {
      border-collapse: collapse;
      width: 100%;
      margin: 16px 0;
    }
    th, td {
      border: 1px solid #e5e7eb;
      padding: 8px 12px;
      text-align: left;
    }
    th {
      background: #f9fafb;
    }
    blockquote {
      border-left: 4px solid #e5e7eb;
      margin: 16px 0;
      padding-left: 16px;
      color: #6b7280;
    }
    img {
      max-width: 100%;
      height: auto;
    }
  </style>
</head>
<body>
${note.content}
</body>
</html>`;

      // Load HTML in a hidden window and print to PDF
      const pdfWindow = new BrowserWindow({ width: 800, height: 600, show: false });
      await pdfWindow.loadURL(`data:text/html;charset=UTF-8,${encodeURIComponent(htmlContent)}`);

      const pdfData = await pdfWindow.webContents.printToPDF({
        printBackground: true,
        pageSize: 'A4',
        margins: {
          marginType: 'custom',
          top: 20,
          bottom: 20,
          left: 20,
          right: 20,
        },
      });

      pdfWindow.close();
      fs.writeFileSync(result.filePath, pdfData);
      log.info(`PDF exported: ${result.filePath}`);
      return result.filePath;
    } catch (error) {
      log.error('Failed to export PDF:', error);
      return null;
    }
  });

  // Batch export notes as ZIP
  ipcMain.handle('notes:batchExportZip', async (_event: any, noteIds: string[]) => {
    const result = await dialog.showSaveDialog({
      title: '批量导出笔记',
      defaultPath: 'notes-export.zip',
      filters: [{ name: 'ZIP', extensions: ['zip'] }],
    });

    if (result.canceled || !result.filePath) return null;

    return new Promise((resolve, reject) => {
      const output = fs.createWriteStream(result.filePath!);
      const archive = archiver('zip', { zlib: { level: 9 } });

      output.on('close', () => {
        log.info(`Batch export completed: ${archive.pointer()} bytes`);
        resolve(result.filePath);
      });

      archive.on('error', (err: Error) => {
        log.error('Batch export failed:', err);
        reject(err);
      });

      archive.pipe(output);

      for (const id of noteIds) {
        const note = dataStore.notes.find(n => n.id === id);
        if (note) {
          const filename = `${note.title || '无标题'}.md`.replace(/[\\/:*?"<>|]/g, '_');
          archive.append(note.content, { name: filename });
        }
      }

      archive.finalize();
    });
  });

  // Assets (images)
  ipcMain.handle('assets:saveImage', async (_event: any, base64Data: string, filename: string) => {
    try {
      ensureAssetsDir();
      const filePath = path.join(assetsPath, filename);
      const buffer = Buffer.from(base64Data, 'base64');
      fs.writeFileSync(filePath, buffer);
      return filePath;
    } catch (error) {
      log.error('Failed to save image:', error);
      return null;
    }
  });

  ipcMain.handle('assets:getImagePath', (_event: any, filename: string) => {
    const filePath = path.join(assetsPath, filename);
    if (fs.existsSync(filePath)) {
      return filePath;
    }
    return null;
  });

  // App info
  ipcMain.handle('app:getPath', (_event: any, name: 'userData' | 'home' | 'desktop') => {
    return app.getPath(name);
  });

  ipcMain.handle('app:openExternal', (_event: any, url: string) => {
    shell.openExternal(url);
  });

  // Dialog
  ipcMain.handle('dialog:showSaveDialog', async (_event: any, options: any) => {
    if (!mainWindow) return null;
    const result = await dialog.showSaveDialog(mainWindow, options);
    return result;
  });

  // File system
  ipcMain.handle('fs:writeFile', async (_event: any, filePath: string, content: string) => {
    try {
      fs.writeFileSync(filePath, content, 'utf-8');
      return true;
    } catch (error) {
      log.error('Failed to write file:', error);
      return false;
    }
  });

  // Import files
  ipcMain.handle('fs:readFile', async (_event: any, filePath: string) => {
    try {
      const content = fs.readFileSync(filePath, 'utf-8');
      const filename = path.basename(filePath);
      return { content, filename };
    } catch (error) {
      log.error('Failed to read file:', error);
      return null;
    }
  });

  // Dialog - show open dialog
  ipcMain.handle('dialog:showOpenDialog', async (_event: any, options: any) => {
    if (!mainWindow) return null;
    const result = await dialog.showOpenDialog(mainWindow, options);
    return result;
  });
}

app.on('ready', () => {
  log.info('App ready');
  dataStore = loadData();
  ensureAssetsDir();
  cleanupRecycleBin(); // Clean up old items on startup
  setupIpcHandlers();
  createWindow();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

app.on('before-quit', () => {
  // Cleanup recycle bin one more time before quit
  cleanupRecycleBin();
});
