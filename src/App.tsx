import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import { v4 as uuidv4 } from 'uuid';
import { format, isToday, isThisWeek, isPast, differenceInMinutes, differenceInHours, differenceInDays, startOfDay, endOfDay } from 'date-fns';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { oneDark } from 'react-syntax-highlighter/dist/esm/styles/prism';

// Template definitions
const NOTE_TEMPLATES = [
  { id: 'blank', name: '空白笔记', icon: '📄', content: '' },
  { id: 'meeting', name: '会议记录', icon: '📋', content: `# 会议记录

## 会议主题
-

## 参会人员
-

## 会议时间
${format(new Date(), 'yyyy年MM月dd日 HH:mm')}

## 议程
1.

## 讨论要点
-

## 行动项
- [ ]

## 备注
- ` },
  { id: 'journal', name: '日记', icon: '📔', content: `# ${format(new Date(), 'yyyy年MM月dd日')} 日记

## 今日总结


## 明日计划


## 心情/状态


` },
  { id: 'study', name: '学习笔记', icon: '📚', content: `# 学习笔记

## 主题


## 学习目标
1.

## 核心内容
### 要点1


### 要点2


## 疑问与思考


## 实践应用


` },
];

// Human-readable time formatting
function formatRelativeTime(timestamp: number): string {
  const now = Date.now();
  const diffMinutes = differenceInMinutes(now, timestamp);
  const diffHours = differenceInHours(now, timestamp);
  const diffDays = differenceInDays(now, timestamp);

  if (diffMinutes < 1) return '刚刚';
  if (diffMinutes < 60) return `${diffMinutes}分钟前`;
  if (diffHours < 24) return `${diffHours}小时前`;
  if (diffDays === 1) return '昨天';
  if (diffDays < 7) return `${diffDays}天前`;
  if (diffDays < 30) return `${Math.floor(diffDays / 7)}周前`;
  if (diffDays < 365) return `${Math.floor(diffDays / 30)}月前`;
  return `${Math.floor(diffDays / 365)}年前`;
}

// Calculate reading time
function getReadingTime(content: string): string {
  const words = content.trim().split(/\s+/).filter(w => w.length > 0).length;
  const minutes = Math.ceil(words / 200);
  return minutes < 1 ? '少于1分钟' : `约${minutes}分钟`;
}

// Count words and characters
function getContentStats(content: string): { words: number; chars: number } {
  const chars = content.length;
  const words = content.trim().split(/\s+/).filter(w => w.length > 0).length;
  return { words, chars };
}

type ContentFormat = 'md' | 'html' | 'plain';
type Priority = 'low' | 'medium' | 'high';
type DueFilter = 'all' | 'overdue' | 'today' | 'week';

function detectContentFormat(content: string): ContentFormat {
  if (!content?.trim()) return 'plain';

  if (/<[a-z][\s\S]*>/i.test(content) && /<\/?[a-z]/i.test(content)) {
    return 'html';
  }

  const mdPatterns = [
    /^#{1,6}\s+\S/m,
    /\*\*[^\s]+[^\*]+\*\*/,
    /__[^\s]+[^_]+__/,
    /(?<!\*)\*[^\s\*]+\*(?!\*)/,
    /(?<!_)_[^\s_]+_(?!_)/,
    /~~[^\s~]+~~/,
    /^>\s+\S/m,
    /^[-*+]\s+\S/m,
    /^\[[ xX]\]\s+\S/m,
    /```[\s\S]*?```/,
    /\|[^\n]+\|[^\n]+\|/m,
  ];

  let matchCount = 0;
  for (const p of mdPatterns) {
    if (p.test(content)) matchCount++;
    if (matchCount >= 2) return 'md';
  }

  return 'plain';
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
  is_deleted: number;
  deleted_at?: number;
  is_todo: number;
  is_completed: number;
  due_date?: number;
  priority: Priority;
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

type ActiveTab = 'notes' | 'todo' | 'scratchpad' | 'recycle';
type SortType = 'created_at' | 'updated_at' | 'title' | 'category';

declare global {
  interface Window {
    electronAPI: {
      notes: {
        getAll: (sortBy?: string, sortOrder?: 'asc' | 'desc', filter?: string) => Promise<Note[]>;
        getById: (id: string) => Promise<Note | null>;
        create: (note: { id: string; title: string; content: string; category: string; is_todo?: number; due_date?: number; priority?: Priority; parent_id?: string }) => Promise<Note | null>;
        update: (note: { id: string; title?: string; content?: string; category?: string; is_pinned?: number; is_completed?: number; due_date?: number; priority?: Priority; parent_id?: string; tags?: string[] }) => Promise<Note | null>;
        delete: (id: string) => Promise<boolean>;
        togglePin: (id: string) => Promise<Note | null>;
        toggleTodoComplete: (id: string) => Promise<Note | null>;
        restore: (id: string) => Promise<Note | null>;
        permanentDelete: (id: string) => Promise<boolean>;
        emptyRecycleBin: () => Promise<boolean>;
        exportPdf: (noteId: string) => Promise<string | null>;
        batchExportZip: (noteIds: string[]) => Promise<string | null>;
      };
      recycleBin: { getAll: () => Promise<Note[]>; };
      scratchpad: {
        getAll: () => Promise<ScratchpadNote[]>;
        create: (note: { id: string; title: string; content: string; category?: string }) => Promise<ScratchpadNote | null>;
        update: (note: { id: string; title?: string; content?: string; category?: string; is_pinned?: number }) => Promise<ScratchpadNote | null>;
        togglePin: (id: string) => Promise<ScratchpadNote | null>;
        delete: (id: string) => Promise<boolean>;
        batchSaveAsNotes: (ids: string[]) => Promise<Note[]>;
      };
      categories: {
        getAll: () => Promise<Category[]>;
        create: (category: { id: string; name: string; color: string }) => Promise<Category | null>;
        delete: (id: string) => Promise<boolean>;
      };
      tags: {
        getAll: () => Promise<Tag[]>;
        create: (tag: { id: string; name: string; color: string }) => Promise<Tag | null>;
        delete: (id: string) => Promise<boolean>;
      };
      shortcuts: {
        get: () => Promise<ShortcutConfig>;
        update: (shortcuts: ShortcutConfig) => Promise<boolean>;
      };
      assets: {
        saveImage: (base64Data: string, filename: string) => Promise<string | null>;
        getImagePath: (filename: string) => Promise<string | null>;
      };
      app: { getPath: (name: 'userData' | 'home' | 'desktop') => Promise<string>; openExternal: (url: string) => Promise<void>; };
      dialog: { showSaveDialog: (options: { title?: string; defaultPath?: string; filters?: { name: string; extensions: string[] }[] }) => Promise<{ canceled: boolean; filePath?: string } | null>; showOpenDialog: (options: { title?: string; filters?: { name: string; extensions: string[] }[]; properties?: string[] }) => Promise<{ canceled: boolean; filePaths?: string[] } | null>; };
      fs: { writeFile: (filePath: string, content: string) => Promise<boolean>; readFile: (filePath: string) => Promise<{ content: string; filename: string } | null>; };
    };
  }
}

const CATEGORY_COLORS = ['#6366f1', '#8b5cf6', '#ec4899', '#ef4444', '#f97316', '#f59e0b', '#84cc16', '#22c55e', '#14b8a6', '#06b6d4', '#0ea5e9', '#6b7280'];
const TAG_COLORS = ['#fef3c7', '#fce7f3', '#e0e7ff', '#dcfce7', '#fef9c3', '#ffedd5', '#f0fdf4', '#ecfeff', '#fdf4ff', '#fafafa'];
const PRIORITY_CONFIG: Record<Priority, { label: string; color: string; icon: string }> = {
  high: { label: '高', color: '#ef4444', icon: '🔴' },
  medium: { label: '中', color: '#f59e0b', icon: '🟡' },
  low: { label: '低', color: '#22c55e', icon: '🟢' },
};

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('scratchpad');
  const [notes, setNotes] = useState<Note[]>([]);
  const [todoNotes, setTodoNotes] = useState<Note[]>([]);
  const [scratchpadNotes, setScratchpadNotes] = useState<ScratchpadNote[]>([]);
  const [recycleBin, setRecycleBin] = useState<Note[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [shortcuts, setShortcuts] = useState<ShortcutConfig>({});
  const [selectedNote, setSelectedNote] = useState<Note | null>(null);
  const [selectedScratchpadNote, setSelectedScratchpadNote] = useState<ScratchpadNote | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortType>('created_at');
  const [isPreview, setIsPreview] = useState(false);
  const [isSplitMode, setIsSplitMode] = useState(false);
  const [showSortMenu, setShowSortMenu] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [showTableWizard, setShowTableWizard] = useState(false);
  const [showTagModal, setShowTagModal] = useState(false);
  const [showBacklinks, setShowBacklinks] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategoryColor, setNewCategoryColor] = useState(CATEGORY_COLORS[0]);
  const [newTagName, setNewTagName] = useState('');
  const [newTagColor, setNewTagColor] = useState(TAG_COLORS[0]);
  const [editingTitle, setEditingTitle] = useState('');
  const [editingCategory, setEditingCategory] = useState('');
  const [editingContent, setEditingContent] = useState('');
  const [editingTags, setEditingTags] = useState<string[]>([]);
  const [editingDueDate, setEditingDueDate] = useState('');
  const [editingPriority, setEditingPriority] = useState<Priority>('medium');
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [redoStack, setRedoStack] = useState<string[]>([]);
  const [hideCompleted, setHideCompleted] = useState(false);
  const [dueFilter, setDueFilter] = useState<DueFilter>('all');
  const [selectedScratchpadIds, setSelectedScratchpadIds] = useState<Set<string>>(new Set());
  const [scratchpadSortBy, setScratchpadSortBy] = useState<SortType>('created_at');
  const [scratchpadSortOrder, setScratchpadSortOrder] = useState<'asc' | 'desc'>('desc');
  const [scratchpadCategoryFilter, setScratchpadCategoryFilter] = useState<string>('all');
  const [scratchpadLocalTitles, setScratchpadLocalTitles] = useState<Record<string, string>>({});
  const [scratchpadLocalContents, setScratchpadLocalContents] = useState<Record<string, string>>({});
  const [showScratchpadCategoryModal, setShowScratchpadCategoryModal] = useState(false);
  const [newScratchpadCategoryName, setNewScratchpadCategoryName] = useState('');
  const [newScratchpadCategoryColor, setNewScratchpadCategoryColor] = useState(CATEGORY_COLORS[0]);
  const [selectedNoteIds, setSelectedNoteIds] = useState<Set<string>>(new Set());
  const [isBatchSelectMode, setIsBatchSelectMode] = useState(false);
  const [tableRows, setTableRows] = useState(3);
  const [tableCols, setTableCols] = useState(3);
  const [theme, setTheme] = useState<'white' | 'green' | 'dark'>('white');
  // Inline todo editing
  const [showNewTodoInline, setShowNewTodoInline] = useState(false);
  const [newTodoContent, setNewTodoContent] = useState('');
  const [newTodoPriority, setNewTodoPriority] = useState<Priority>('medium');
  const [newTodoDueDate, setNewTodoDueDate] = useState('');
  // New: Template modal
  const [showTemplateModal, setShowTemplateModal] = useState(false);
  // New: Date range filter for search
  const [searchDateFrom, setSearchDateFrom] = useState('');
  const [searchDateTo, setSearchDateTo] = useState('');
  const [isSearchHighlight, setIsSearchHighlight] = useState(false);
  // New: Tag filter
  const [tagFilter, setTagFilter] = useState<string>('all');

  // Split pane state - for side-by-side note editing
  const [splitPaneNote, setSplitPaneNote] = useState<Note | null>(null);
  const [splitPaneTitle, setSplitPaneTitle] = useState('');
  const [splitPaneContent, setSplitPaneContent] = useState('');
  const splitPaneSaveTimeout = useRef<NodeJS.Timeout | null>(null);

  const noteSaveTimeout = useRef<NodeJS.Timeout | null>(null);
  const contentRef = useRef<HTMLTextAreaElement>(null);

  const contentFormat = detectContentFormat(editingContent);

  const loadAllData = useCallback(async () => {
    const [notesData, todoData, scratchpadData, recycleBinData, categoriesData, tagsData] = await Promise.all([
      window.electronAPI.notes.getAll(sortBy, 'asc', 'notes'),
      window.electronAPI.notes.getAll('created_at', 'asc', 'todo'),
      window.electronAPI.scratchpad.getAll(),
      window.electronAPI.recycleBin.getAll(),
      window.electronAPI.categories.getAll(),
      window.electronAPI.tags.getAll(),
    ]);
    const shortcutsData = await window.electronAPI.shortcuts.get();
    setNotes(notesData || []);
    setTodoNotes(todoData || []);
    setScratchpadNotes(scratchpadData || []);
    setRecycleBin(recycleBinData || []);
    setCategories(categoriesData || []);
    setTags(tagsData || []);
    setShortcuts(shortcutsData || {});
  }, [sortBy]);

  useEffect(() => { loadAllData(); }, [loadAllData]);

  // Load saved theme from localStorage
  useEffect(() => {
    const savedTheme = localStorage.getItem('sinote-theme') as 'white' | 'green' | 'dark' | null;
    if (savedTheme) setTheme(savedTheme);
  }, []);

  // Apply theme and save to localStorage
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('sinote-theme', theme);
  }, [theme]);

  // Inline todo creation
  const startNewTodo = () => {
    setShowNewTodoInline(true);
    setNewTodoContent('');
    setNewTodoPriority('medium');
    setNewTodoDueDate('');
  };

  const finalizeNewTodo = async () => {
    if (!newTodoContent.trim() && !newTodoDueDate) {
      setShowNewTodoInline(false);
      return;
    }
    await window.electronAPI.notes.create({
      id: uuidv4(),
      title: '',
      content: newTodoContent.trim(),
      category: '默认',
      is_todo: 1,
      priority: newTodoPriority,
      due_date: newTodoDueDate ? new Date(newTodoDueDate).getTime() : undefined,
    });
    setShowNewTodoInline(false);
    setNewTodoContent('');
    setNewTodoPriority('medium');
    setNewTodoDueDate('');
    await loadAllData();
  };

  const createNote = async () => {
    const newNote = await window.electronAPI.notes.create({
      id: uuidv4(), title: '', content: '', category: '默认', is_todo: 0,
    });
    if (newNote) {
      await loadAllData();
      setSelectedNote(newNote);
      setEditingTitle('');
      setEditingCategory('默认');
      setEditingContent('');
      setEditingTags([]);
      setUndoStack([]);
      setRedoStack([]);
    }
  };

  // Create note from template
  const createNoteFromTemplate = async (templateId: string) => {
    const template = NOTE_TEMPLATES.find(t => t.id === templateId);
    const content = template ? template.content : '';
    const title = template?.id === 'journal'
      ? format(new Date(), 'yyyy年MM月dd日') + ' 日记'
      : template?.name || '';

    const newNote = await window.electronAPI.notes.create({
      id: uuidv4(), title, content, category: '默认', is_todo: 0,
    });
    if (newNote) {
      await loadAllData();
      setSelectedNote(newNote);
      setEditingTitle(newNote.title);
      setEditingCategory('默认');
      setEditingContent(newNote.content);
      setEditingTags([]);
      setUndoStack([]);
      setRedoStack([]);
    }
    setShowTemplateModal(false);
  };

  // Open or create today's daily note
  const openDailyNote = async () => {
    const todayTitle = format(new Date(), 'yyyy年MM月dd日') + ' 日记';
    const todayStart = startOfDay(new Date()).getTime();
    const todayEnd = endOfDay(new Date()).getTime();

    // Check if today's daily note already exists
    const existingDailyNote = notes.find(n =>
      n.title === todayTitle &&
      n.created_at >= todayStart &&
      n.created_at <= todayEnd &&
      n.is_todo === 0
    );

    if (existingDailyNote) {
      selectNote(existingDailyNote);
    } else {
      // Create today's daily note
      const dailyNote = await window.electronAPI.notes.create({
        id: uuidv4(),
        title: todayTitle,
        content: `# ${todayTitle}\n\n## 今日总结\n\n\n## 明日计划\n\n\n`,
        category: '日记',
        is_todo: 0,
      });
      if (dailyNote) {
        await loadAllData();
        selectNote(dailyNote);
      }
    }
  };

  const createTodo = async (parentId?: string) => {
    const newNote = await window.electronAPI.notes.create({
      id: uuidv4(), title: '', content: '', category: '默认', is_todo: 1, priority: 'medium', parent_id: parentId,
    });
    if (newNote) {
      await loadAllData();
      setSelectedNote(newNote);
      setEditingContent('');
      setEditingPriority('medium');
      setEditingDueDate('');
    }
  };

  const createScratchpadNote = async () => {
    const newNote = await window.electronAPI.scratchpad.create({ id: uuidv4(), title: '', content: '', category: scratchpadCategoryFilter !== 'all' ? scratchpadCategoryFilter : '默认' });
    if (newNote) {
      await loadAllData();
      setSelectedScratchpadNote(newNote);
    }
  };

  const updateNote = useCallback(async (updates: Partial<Note>, skipHistory = false) => {
    if (!selectedNote) return;
    if (noteSaveTimeout.current) clearTimeout(noteSaveTimeout.current);
    noteSaveTimeout.current = setTimeout(async () => {
      if (!skipHistory && updates.content !== undefined) {
        setUndoStack(prev => [...prev.slice(-50), selectedNote.content]);
        setRedoStack([]);
      }
      const updated = await window.electronAPI.notes.update({ id: selectedNote.id, ...updates });
      if (updated) {
        setSelectedNote(updated);
        await loadAllData();
      }
    }, 300);
  }, [selectedNote?.id]);

  const undo = useCallback(() => {
    if (undoStack.length === 0 || !selectedNote) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack(prev => prev.slice(0, -1));
    setRedoStack(prev => [...prev, selectedNote.content]);
    setEditingContent(prev);
    window.electronAPI.notes.update({ id: selectedNote.id, content: prev });
    setSelectedNote({ ...selectedNote, content: prev });
  }, [undoStack, selectedNote?.id, selectedNote?.content]);

  const redo = useCallback(() => {
    if (redoStack.length === 0 || !selectedNote) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack(prev => prev.slice(0, -1));
    setUndoStack(prev => [...prev, selectedNote.content]);
    setEditingContent(next);
    window.electronAPI.notes.update({ id: selectedNote.id, content: next });
    setSelectedNote({ ...selectedNote, content: next });
  }, [redoStack, selectedNote?.id, selectedNote?.content]);

  const updateScratchpadNote = useCallback(async (updates: Partial<ScratchpadNote>) => {
    if (!selectedScratchpadNote) return;
    const updated = await window.electronAPI.scratchpad.update({ id: selectedScratchpadNote.id, ...updates });
    if (updated) {
      setSelectedScratchpadNote(updated);
      await loadAllData();
    }
  }, [selectedScratchpadNote?.id]);

  const deleteNote = async (id: string) => {
    await window.electronAPI.notes.delete(id);
    if (selectedNote?.id === id) { setSelectedNote(null); closeSplitPane(); }
    await loadAllData();
  };

  const restoreNote = async (id: string) => {
    await window.electronAPI.notes.restore(id);
    await loadAllData();
  };

  const permanentDeleteNote = async (id: string) => {
    await window.electronAPI.notes.permanentDelete(id);
    await loadAllData();
  };

  const emptyRecycleBin = async () => {
    await window.electronAPI.notes.emptyRecycleBin();
    await loadAllData();
  };

  const toggleTodoComplete = async (id: string) => {
    await window.electronAPI.notes.toggleTodoComplete(id);
    await loadAllData();
  };

  const deleteScratchpadNote = async (id: string) => {
    await window.electronAPI.scratchpad.delete(id);
    if (selectedScratchpadNote?.id === id) setSelectedScratchpadNote(null);
    setSelectedScratchpadIds(prev => { const next = new Set(prev); next.delete(id); return next; });
    await loadAllData();
  };

  const batchSaveScratchpad = async () => {
    if (selectedScratchpadIds.size === 0) return;
    const ids = Array.from(selectedScratchpadIds);
    await window.electronAPI.scratchpad.batchSaveAsNotes(ids);
    setSelectedScratchpadIds(new Set());
    await loadAllData();
  };

  const toggleScratchpadSelection = (id: string) => {
    setSelectedScratchpadIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleScratchpadPin = async (id: string) => {
    await window.electronAPI.scratchpad.togglePin(id);
    await loadAllData();
  };

  // Import notes
  const importNote = async () => {
    const result = await window.electronAPI.dialog.showOpenDialog({
      title: '导入笔记',
      filters: [
        { name: '支持的格式', extensions: ['md', 'txt'] },
        { name: 'Markdown', extensions: ['md'] },
        { name: '文本', extensions: ['txt'] },
      ],
      properties: ['openFile'],
    });
    if (result && !result.canceled && result.filePaths?.[0]) {
      const fileData = await window.electronAPI.fs.readFile(result.filePaths[0]);
      if (fileData) {
        const title = fileData.filename.replace(/\.(md|txt)$/i, '');
        const newNote = await window.electronAPI.notes.create({
          id: uuidv4(),
          title: title,
          content: fileData.content,
          category: '默认',
          is_todo: 0,
        });
        if (newNote) {
          await loadAllData();
          setSelectedNote(newNote);
          setEditingTitle(newNote.title);
          setEditingCategory(newNote.category);
          setEditingContent(newNote.content);
        }
      }
    }
  };

  // Export note (MD format - default)
  const exportNote = async () => {
    if (!selectedNote) return;
    const result = await window.electronAPI.dialog.showSaveDialog({ title: '导出笔记', defaultPath: `${selectedNote.title || '无标题'}.md`, filters: [{ name: 'Markdown', extensions: ['md'] }] });
    if (result && !result.canceled && result.filePath) await window.electronAPI.fs.writeFile(result.filePath, selectedNote.content);
  };

  // Export as HTML
  const exportAsHtml = async () => {
    if (!selectedNote) return;
    const result = await window.electronAPI.dialog.showSaveDialog({ title: '导出为 HTML', defaultPath: `${selectedNote.title || '无标题'}.html`, filters: [{ name: 'HTML', extensions: ['html'] }] });
    if (result && !result.canceled && result.filePath) {
      const htmlContent = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>${selectedNote.title || '无标题'}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 800px; margin: 40px auto; padding: 20px; line-height: 1.6; }
    pre { background: #f4f4f4; padding: 16px; border-radius: 8px; overflow-x: auto; }
    code { background: #f4f4f4; padding: 2px 6px; border-radius: 4px; }
    pre code { background: none; padding: 0; }
  </style>
</head>
<body>
${selectedNote.content}
</body>
</html>`;
      await window.electronAPI.fs.writeFile(result.filePath, htmlContent);
    }
  };

  // Export as TXT
  const exportAsTxt = async () => {
    if (!selectedNote) return;
    const txtContent = selectedNote.content
      .replace(/^#{1,6}\s+/gm, '')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/__([^_]+)__/g, '$1')
      .replace(/\*([^*]+)\*/g, '$1')
      .replace(/_([^_]+)_/g, '$1')
      .replace(/~~([^~]+)~~/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/```[\s\S]*?```/g, '')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/^>\s+/gm, '')
      .replace(/^[-*+]\s+/gm, '')
      .trim();
    const result = await window.electronAPI.dialog.showSaveDialog({ title: '导出为文本', defaultPath: `${selectedNote.title || '无标题'}.txt`, filters: [{ name: '文本文件', extensions: ['txt'] }] });
    if (result && !result.canceled && result.filePath) await window.electronAPI.fs.writeFile(result.filePath, txtContent);
  };

  // Export as PDF
  const exportAsPdf = async () => {
    if (!selectedNote) return;
    await window.electronAPI.notes.exportPdf(selectedNote.id);
    setShowExportMenu(false);
  };

  // Batch export notes as ZIP
  const batchExportNotesZip = async () => {
    if (selectedNoteIds.size === 0) return;
    const ids = Array.from(selectedNoteIds);
    await window.electronAPI.notes.batchExportZip(ids);
    setIsBatchSelectMode(false);
    setSelectedNoteIds(new Set());
  };

  // Toggle note batch selection
  const toggleNoteSelection = (id: string) => {
    setSelectedNoteIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  // Save single scratchpad as note
  const saveScratchpadAsNote = async (scratchpadNote: ScratchpadNote) => {
    const newNote = await window.electronAPI.notes.create({
      id: uuidv4(),
      title: scratchpadNote.title || '从速记保存',
      content: scratchpadNote.content,
      category: scratchpadNote.category || '默认',
      is_todo: 0,
    });
    if (newNote) {
      await window.electronAPI.scratchpad.delete(scratchpadNote.id);
      await loadAllData();
      setSelectedNote(newNote);
      setEditingTitle(newNote.title);
      setEditingCategory(newNote.category);
      setEditingContent(newNote.content);
    }
  };

  const createCategory = async () => {
    if (!newCategoryName.trim()) return;
    const created = await window.electronAPI.categories.create({ id: uuidv4(), name: newCategoryName.trim(), color: newCategoryColor });
    if (created) { await loadAllData(); setShowCategoryModal(false); setNewCategoryName(''); setNewCategoryColor(CATEGORY_COLORS[0]); }
  };

  const createScratchpadCategory = async () => {
    if (!newScratchpadCategoryName.trim()) return;
    const created = await window.electronAPI.categories.create({ id: uuidv4(), name: newScratchpadCategoryName.trim(), color: newScratchpadCategoryColor });
    if (created) { await loadAllData(); setShowScratchpadCategoryModal(false); setNewScratchpadCategoryName(''); setNewScratchpadCategoryColor(CATEGORY_COLORS[0]); }
  };

  const deleteCategory = async (id: string) => { await window.electronAPI.categories.delete(id); await loadAllData(); };

  const createTag = async () => {
    if (!newTagName.trim()) return;
    const created = await window.electronAPI.tags.create({ id: uuidv4(), name: newTagName.trim(), color: newTagColor });
    if (created) { await loadAllData(); setShowTagModal(false); setNewTagName(''); }
  };

  const deleteTag = async (id: string) => { await window.electronAPI.tags.delete(id); await loadAllData(); };

  const toggleTagOnNote = (tagId: string) => {
    const newTags = editingTags.includes(tagId)
      ? editingTags.filter(t => t !== tagId)
      : [...editingTags, tagId];
    setEditingTags(newTags);
    updateNote({ tags: newTags });
  };

  const selectNote = (note: Note) => {
    setSelectedNote(note);
    setEditingTitle(note.title);
    setEditingCategory(note.category);
    setEditingContent(note.content);
    setEditingTags(note.tags || []);
    setEditingPriority(note.priority || 'medium');
    setEditingDueDate(note.due_date ? format(note.due_date, 'yyyy-MM-dd') : '');
    setUndoStack([]);
    setRedoStack([]);
    setIsPreview(false);
    setShowBacklinks(false);
  };

  const handleContentChange = (value: string) => {
    setEditingContent(value);
    updateNote({ content: value });
  };

  const handleDueDateChange = (value: string) => {
    setEditingDueDate(value);
    const dueDate = value ? new Date(value).getTime() : undefined;
    updateNote({ due_date: dueDate });
  };

  const handlePriorityChange = (priority: Priority) => {
    setEditingPriority(priority);
    updateNote({ priority });
  };

  // Update split pane note
  const updateSplitPaneNote = useCallback(async (updates: Partial<Note>) => {
    if (!splitPaneNote) return;
    if (splitPaneSaveTimeout.current) clearTimeout(splitPaneSaveTimeout.current);
    splitPaneSaveTimeout.current = setTimeout(async () => {
      const updated = await window.electronAPI.notes.update({ id: splitPaneNote.id, ...updates });
      if (updated) {
        setSplitPaneNote(updated);
        await loadAllData();
      }
    }, 300);
  }, [splitPaneNote?.id]);

  // Open an existing note in split pane
  const openNoteInSplitPane = (note: Note) => {
    setSplitPaneNote(note);
    setSplitPaneTitle(note.title);
    setSplitPaneContent(note.content);
  };

  // Create a new note in split pane
  const createNoteInSplitPane = async () => {
    const newNote = await window.electronAPI.notes.create({
      id: uuidv4(), title: '', content: '', category: '默认', is_todo: 0,
    });
    if (newNote) {
      await loadAllData();
      setSplitPaneNote(newNote);
      setSplitPaneTitle('');
      setSplitPaneContent('');
    }
  };

  // Close split pane
  const closeSplitPane = () => {
    setSplitPaneNote(null);
    setSplitPaneTitle('');
    setSplitPaneContent('');
  };

  const filterNotes = useCallback((notes: Note[]) => {
    let filtered = notes;

    // Filter by search query
    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(n => n.title.toLowerCase().includes(query) || n.content.toLowerCase().includes(query));
    }

    // Filter by date range
    if (searchDateFrom) {
      const fromDate = startOfDay(new Date(searchDateFrom)).getTime();
      filtered = filtered.filter(n => n.updated_at >= fromDate);
    }
    if (searchDateTo) {
      const toDate = endOfDay(new Date(searchDateTo)).getTime();
      filtered = filtered.filter(n => n.updated_at <= toDate);
    }

    // Filter by tag
    if (tagFilter !== 'all') {
      filtered = filtered.filter(n => n.tags?.includes(tagFilter));
    }

    return filtered;
  }, [searchQuery, searchDateFrom, searchDateTo, tagFilter]);

  // Memoize filtered notes count for performance
  const filteredNotesCount = useMemo(() => filterNotes(notes).length, [notes, filterNotes]);

  const filterTodos = useCallback((todos: Note[]) => {
    let filtered = filterNotes(todos);
    if (hideCompleted) {
      filtered = filtered.filter(t => !t.is_completed);
    }
    if (dueFilter !== 'all') {
      filtered = filtered.filter(t => {
        if (!t.due_date) return false;
        if (dueFilter === 'overdue') return isPast(t.due_date) && !isToday(t.due_date);
        if (dueFilter === 'today') return isToday(t.due_date);
        if (dueFilter === 'week') return isThisWeek(t.due_date, { weekStartsOn: 1 });
        return true;
      });
    }
    return filtered;
  }, [filterNotes, hideCompleted, dueFilter]);

  // Memoize filtered todos count
  const filteredTodosCount = useMemo(() => filterTodos(todoNotes).length, [todoNotes, filterTodos]);

  const getRootTodos = (todos: Note[]) => todos.filter(t => !t.parent_id);
  const getSubTodos = (parentId: string, allTodos: Note[]) => allTodos.filter(t => t.parent_id === parentId);

  const getDaysUntilDeletion = (deletedAt: number) => Math.max(0, Math.ceil((deletedAt + 30 * 24 * 60 * 60 * 1000 - Date.now()) / (24 * 60 * 60 * 1000)));

  // Filter and sort scratchpad notes
  const filterAndSortScratchpad = (notes: ScratchpadNote[]) => {
    let filtered = notes;
    // Filter by category
    if (scratchpadCategoryFilter !== 'all') {
      filtered = filtered.filter(n => n.category === scratchpadCategoryFilter);
    }
    // Sort - pinned first, then by selected field
    const sorted = [...filtered].sort((a, b) => {
      // Pinned first (unpinned goes to bottom)
      if (b.is_pinned !== a.is_pinned) {
        return b.is_pinned - a.is_pinned;
      }
      let aVal: string | number, bVal: string | number;
      switch (scratchpadSortBy) {
        case 'title':
          aVal = a.title.toLowerCase();
          bVal = b.title.toLowerCase();
          break;
        case 'updated_at':
          aVal = a.updated_at;
          bVal = b.updated_at;
          break;
        default:
          aVal = a.created_at;
          bVal = b.created_at;
      }
      if (scratchpadSortOrder === 'asc') {
        return aVal > bVal ? 1 : -1;
      }
      return aVal < bVal ? 1 : -1;
    });
    return sorted;
  };

  // Get unique categories from scratchpad notes
  const getScratchpadCategories = () => {
    const cats = new Set(scratchpadNotes.map(n => n.category).filter(Boolean));
    return Array.from(cats);
  };

  // sortOptions moved to useMemo below

  const insertTable = () => {
    let table = '\n| ';
    for (let c = 0; c < tableCols; c++) table += `列${c + 1} | `;
    table += '\n| ';
    for (let c = 0; c < tableCols; c++) table += `--- | `;
    for (let r = 0; r < tableRows; r++) {
      table += '\n| ';
      for (let c = 0; c < tableCols; c++) table += `单元格 | `;
    }
    table += '\n';
    setEditingContent(prev => prev + table);
    updateNote({ content: editingContent + table });
    setShowTableWizard(false);
  };

  const highlightText = useCallback((text: string, query: string) => {
    if (!query || !isSearchHighlight) return text.substring(0, 100);
    const idx = text.toLowerCase().indexOf(query.toLowerCase());
    if (idx === -1) return text.substring(0, 100);
    const start = Math.max(0, idx - 20);
    const end = Math.min(text.length, idx + query.length + 40);
    return (start > 0 ? '...' : '') + text.substring(start, end) + (end < text.length ? '...' : '');
  }, [isSearchHighlight]);

  // Memoize getBacklinks
  const getBacklinks = useCallback((noteId: string) => {
    const note = notes.find(n => n.id === noteId);
    if (!note) return [];
    return notes.filter(n => n.id !== noteId && n.content.includes(`[[${note.title}]]`));
  }, [notes]);

  // Memoize sort options to avoid recreation
  const sortOptions: { label: string; value: SortType }[] = useMemo(() => [
    { label: '创建时间', value: 'created_at' },
    { label: '修改时间', value: 'updated_at' },
    { label: '标题', value: 'title' },
  ], []);

  const sortOptions2: { label: string; value: SortType }[] = useMemo(() => [
    { label: '创建时间', value: 'created_at' },
    { label: '修改时间', value: 'updated_at' },
    { label: '名称', value: 'title' },
  ], []);

  const preprocessWikiLinks = (content: string) => {
    return content.replace(/\[\[([^\]]+)\]\]/g, (_, title) => {
      const linkedNote = notes.find(n => n.title === title);
      if (linkedNote) {
        return `[${title}](note:${linkedNote.id})`;
      }
      return `<span class="wiki-link-broken">${title}</span>`;
    });
  };

  const renderMarkdownWithExtras = (content: string) => {
    const processed = preprocessWikiLinks(content);
    return processed;
  };

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="app-header-left">
          <span className="app-title">思记笔记</span>
        </div>
        <div className="app-header-right">
          {(activeTab === 'notes' || activeTab === 'todo') && (
            <div className="toolbar-group">
              <button className="toolbar-btn" onClick={undo} disabled={undoStack.length === 0} title="撤销 (Ctrl+Z)">↩️</button>
              <button className="toolbar-btn" onClick={redo} disabled={redoStack.length === 0} title="重做 (Ctrl+Y)">↪️</button>
              <span className="toolbar-divider" />
            </div>
          )}
          <div className="search-input">
            <span>🔍</span>
            <input type="text" placeholder="搜索..." value={searchQuery} onChange={e => setSearchQuery(e.target.value)} />
          </div>
          {activeTab === 'notes' && (
            <div className="search-filters">
              <input type="date" className="search-date-input" value={searchDateFrom} onChange={e => setSearchDateFrom(e.target.value)} title="开始日期" placeholder="从" />
              <span style={{ color: 'var(--text-muted)', fontSize: '12px' }}>-</span>
              <input type="date" className="search-date-input" value={searchDateTo} onChange={e => setSearchDateTo(e.target.value)} title="结束日期" placeholder="到" />
              <button
                className={`btn btn-ghost btn-icon ${isSearchHighlight ? 'active' : ''}`}
                onClick={() => setIsSearchHighlight(!isSearchHighlight)}
                title="高亮搜索结果"
                style={isSearchHighlight ? { background: 'var(--primary-color)', color: 'white' } : {}}
              >
                🎨
              </button>
            </div>
          )}
          <button className="btn btn-ghost btn-icon" onClick={() => setShowSettings(true)}>⚙️</button>
          <button className="btn btn-ghost btn-icon" onClick={() => setShowShortcuts(true)} title="快捷键">⌨️</button>
        </div>
      </header>

      <main className="app-main">
        {(activeTab === 'notes' || activeTab === 'todo') && (
          <div className="single-column-layout">
            <div className="content-toolbar">
              <div className="toolbar-left">
                {activeTab === 'notes' && (
                  <>
                    {isBatchSelectMode ? (
                      <>
                        <button className="btn btn-ghost" onClick={() => { setIsBatchSelectMode(false); setSelectedNoteIds(new Set()); }}>取消</button>
                        <span className="note-count-badge">已选择 {selectedNoteIds.size} 项</span>
                        {selectedNoteIds.size > 0 && (
                          <button className="btn btn-primary" onClick={batchExportNotesZip}>📦 导出 ZIP</button>
                        )}
                      </>
                    ) : (
                      <>
                        <button className="btn btn-primary" onClick={() => setShowTemplateModal(true)}>+ 新建笔记 <span style={{ fontSize: '11px', opacity: 0.7 }}>Ctrl+N</span></button>
                        <button className="btn btn-ghost" onClick={openDailyNote} title="打开今日日记">📔 今日日记</button>
                        <button className="btn btn-ghost" onClick={() => { importNote(); }} title="导入 .md 或 .txt 文件">⬆️ 导入</button>
                        <button className="btn btn-ghost" onClick={() => setIsBatchSelectMode(true)} title="批量选择">☐ 多选</button>
                        <div className="sort-dropdown" style={{ position: 'relative' }}>
                          <button className="btn btn-ghost" onClick={() => setShowSortMenu(!showSortMenu)}>⇅ {sortOptions2.find(o => o.value === sortBy)?.label}</button>
                          {showSortMenu && (
                            <div className="sort-dropdown-menu" style={{ position: 'absolute', top: '100%', left: 0, zIndex: 100 }}>
                              {sortOptions2.map(opt => (
                                <div key={opt.value} className={`sort-dropdown-item ${sortBy === opt.value ? 'active' : ''}`} onClick={() => { setSortBy(opt.value); setShowSortMenu(false); }}>{opt.label}</div>
                              ))}
                            </div>
                          )}
                        </div>
                      </>
                    )}
                  </>
                )}
                {activeTab === 'todo' && (
                  showNewTodoInline ? (
                    <button className="btn btn-ghost" onClick={() => setShowNewTodoInline(false)}>取消</button>
                  ) : (
                    <button className="btn btn-primary" onClick={startNewTodo}>+ 新建待办</button>
                  )
                )}
              </div>
              <div className="toolbar-right">
                {activeTab === 'notes' && tags.length > 0 && (
                  <select
                    className="todo-filter-select"
                    value={tagFilter}
                    onChange={e => setTagFilter(e.target.value)}
                    title="按标签筛选"
                  >
                    <option value="all">全部标签</option>
                    {tags.map(tag => (
                      <option key={tag.id} value={tag.id}>{tag.name}</option>
                    ))}
                  </select>
                )}
                <span className="note-count-badge">{activeTab === 'notes' ? filterNotes(notes).length : filterTodos(todoNotes).length} 项</span>
              </div>
            </div>

            <div className="content-area">
              {activeTab === 'notes' ? (
                <div className="notes-grid">
                  {filterNotes(notes).map(note => {
                    // Highlight search query in content
                    const highlightText = (text: string, query: string) => {
                      if (!query || !isSearchHighlight) return text.substring(0, 100);
                      const idx = text.toLowerCase().indexOf(query.toLowerCase());
                      if (idx === -1) return text.substring(0, 100);
                      const start = Math.max(0, idx - 20);
                      const end = Math.min(text.length, idx + query.length + 40);
                      return (start > 0 ? '...' : '') + text.substring(start, end) + (end < text.length ? '...' : '');
                    };
                    return (
                    <div
                      key={note.id}
                      className={`note-card ${selectedNote?.id === note.id ? 'active' : ''} ${isBatchSelectMode ? 'selectable' : ''} ${selectedNoteIds.has(note.id) ? 'selected' : ''}`}
                      onClick={() => isBatchSelectMode ? toggleNoteSelection(note.id) : selectNote(note)}
                    >
                      <div className="note-card-header">
                        {isBatchSelectMode && (
                          <input
                            type="checkbox"
                            className="note-checkbox"
                            checked={selectedNoteIds.has(note.id)}
                            onChange={() => toggleNoteSelection(note.id)}
                            onClick={e => e.stopPropagation()}
                          />
                        )}
                        <span className="note-card-title">{note.title || '无标题'}</span>
                        {note.is_pinned === 1 && <span>📌</span>}
                      </div>
                      <div className="note-card-preview">{highlightText(note.content, searchQuery) || '空白笔记'}</div>
                      {note.tags && note.tags.length > 0 && (
                        <div className="note-card-tags">
                          {note.tags.slice(0, 3).map(tagId => {
                            const tag = tags.find(t => t.id === tagId);
                            return tag ? (
                              <span key={tagId} className="tag-chip" style={{ backgroundColor: tag.color, fontSize: '10px', padding: '1px 6px' }}>
                                {tag.name}
                              </span>
                            ) : null;
                          })}
                        </div>
                      )}
                      <div className="note-card-footer">
                        <span className="note-card-date">{formatRelativeTime(note.updated_at)}</span>
                        <span className="note-card-stats" style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                          {getReadingTime(note.content)}
                        </span>
                        {!isBatchSelectMode && (
                          <>
                            <button className="note-card-split" onClick={(e) => { e.stopPropagation(); openNoteInSplitPane(note); }} title="左右分栏">⇿</button>
                            <button className="note-card-delete" onClick={(e) => { e.stopPropagation(); deleteNote(note.id); }}>🗑️</button>
                          </>
                        )}
                      </div>
                    </div>
                    );
                  })}
                  {filterNotes(notes).length === 0 && (
                    <div className="empty-state">
                      <div className="empty-state-icon">📝</div>
                      <div className="empty-state-title">暂无笔记</div>
                      <div className="empty-state-desc">点击上方按钮创建</div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="todo-list">
                  <div className="todo-filters">
                    <label className="todo-filter-item">
                      <input type="checkbox" checked={hideCompleted} onChange={e => setHideCompleted(e.target.checked)} />
                      隐藏已完成
                    </label>
                    <select className="todo-filter-select" value={dueFilter} onChange={e => setDueFilter(e.target.value as DueFilter)}>
                      <option value="all">全部日期</option>
                      <option value="overdue">已过期</option>
                      <option value="today">今日</option>
                      <option value="week">本周</option>
                    </select>
                  </div>
                  {showNewTodoInline && (
                    <div className={`todo-item todo-item-new priority-${newTodoPriority}`}>
                      <div className="todo-item-main">
                        <span className="todo-checkbox">⚪</span>
                        <span className="todo-priority">{PRIORITY_CONFIG[newTodoPriority].icon}</span>
                        <input
                          type="text"
                          className="todo-new-input"
                          placeholder="输入待办内容..."
                          value={newTodoContent}
                          onChange={e => setNewTodoContent(e.target.value)}
                          onKeyDown={e => { if (e.key === 'Enter') finalizeNewTodo(); }}
                          autoFocus
                        />
                        <input
                          type="date"
                          className="todo-new-date"
                          value={newTodoDueDate}
                          onChange={e => setNewTodoDueDate(e.target.value)}
                        />
                        <select
                          className="todo-new-priority"
                          value={newTodoPriority}
                          onChange={e => setNewTodoPriority(e.target.value as Priority)}
                        >
                          <option value="high">🔴 高</option>
                          <option value="medium">🟡 中</option>
                          <option value="low">🟢 低</option>
                        </select>
                        <button className="todo-confirm" onClick={finalizeNewTodo} title="确认添加">✓</button>
                      </div>
                    </div>
                  )}
                  {filterTodos(getRootTodos(todoNotes)).map(todo => (
                    <div key={todo.id} className={`todo-item ${todo.is_completed ? 'completed' : ''} priority-${todo.priority}`}>
                      <div className="todo-item-main">
                        <span className="todo-checkbox" onClick={(e) => { e.stopPropagation(); toggleTodoComplete(todo.id); }}>
                          {todo.is_completed ? '✅' : '⚪'}
                        </span>
                        <span className="todo-priority" title={`优先级: ${PRIORITY_CONFIG[todo.priority].label}`}>{PRIORITY_CONFIG[todo.priority].icon}</span>
                        <span className="todo-content" onClick={() => selectNote(todo)}>{todo.content || '待办事项'}</span>
                        {todo.due_date && (
                          <span className={`todo-due-date ${isPast(todo.due_date) && !isToday(todo.due_date) && !todo.is_completed ? 'overdue' : ''}`}>
                            {format(todo.due_date, 'MM/dd')}
                          </span>
                        )}
                        <button className="todo-sub-add" onClick={(e) => { e.stopPropagation(); createTodo(todo.id); }} title="添加子任务">+</button>
                        <button className="todo-delete" onClick={(e) => { e.stopPropagation(); deleteNote(todo.id); }}>🗑️</button>
                      </div>
                      {getSubTodos(todo.id, todoNotes).length > 0 && (
                        <div className="todo-sub-list">
                          {getSubTodos(todo.id, todoNotes).map(sub => (
                            <div key={sub.id} className={`todo-item todo-sub-item ${sub.is_completed ? 'completed' : ''}`}>
                              <span className="todo-checkbox" onClick={(e) => { e.stopPropagation(); toggleTodoComplete(sub.id); }}>
                                {sub.is_completed ? '✅' : '⚪'}
                              </span>
                              <span className="todo-content" onClick={() => selectNote(sub)}>{sub.content || '子任务'}</span>
                              <button className="todo-delete" onClick={(e) => { e.stopPropagation(); deleteNote(sub.id); }}>🗑️</button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                  {filterTodos(todoNotes).length === 0 && (
                    <div className="empty-state">
                      <div className="empty-state-icon">☑️</div>
                      <div className="empty-state-title">暂无待办事项</div>
                      <div className="empty-state-desc">点击上方按钮创建</div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'scratchpad' && (
          <div className="single-column-layout">
            <div className="content-toolbar">
              <button className="btn btn-primary" onClick={createScratchpadNote}>+ 新建速记</button>
              {selectedScratchpadIds.size > 0 && (
                <button className="btn btn-primary" onClick={batchSaveScratchpad}>💾 批量保存 ({selectedScratchpadIds.size})</button>
              )}
              <span className="note-count-badge">{scratchpadNotes.length} 条</span>
              <div className="sort-dropdown" style={{ position: 'relative' }}>
                <button className="btn btn-ghost" onClick={() => setShowSortMenu(!showSortMenu)}>⇅ {sortOptions2.find(o => o.value === scratchpadSortBy)?.label}</button>
                {showSortMenu && (
                  <div className="sort-dropdown-menu" style={{ position: 'absolute', top: '100%', left: 0, zIndex: 100 }}>
                    {sortOptions2.map(opt => (
                      <div key={opt.value} className={`sort-dropdown-item ${scratchpadSortBy === opt.value ? 'active' : ''}`} onClick={() => { setScratchpadSortBy(opt.value); setShowSortMenu(false); }}>{opt.label}</div>
                    ))}
                    <div className="sort-dropdown-divider" />
                    <div className="sort-dropdown-item" onClick={() => { setScratchpadSortOrder(scratchpadSortOrder === 'asc' ? 'desc' : 'asc'); setShowSortMenu(false); }}>
                      {scratchpadSortOrder === 'asc' ? '⬆️ 升序' : '⬇️ 降序'}
                    </div>
                  </div>
                )}
              </div>
              {getScratchpadCategories().length > 0 && (
                <select
                  className="todo-filter-select"
                  value={scratchpadCategoryFilter}
                  onChange={e => setScratchpadCategoryFilter(e.target.value)}
                >
                  <option value="all">全部分类</option>
                  {getScratchpadCategories().map(cat => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
              )}
              <button className="btn btn-ghost" onClick={() => setShowScratchpadCategoryModal(true)}>+ 分类</button>
            </div>
            <div className="content-area">
              <div className="scratchpad-grid">
                {filterAndSortScratchpad(scratchpadNotes).map(note => (
                  <div key={note.id} className={`scratchpad-card ${selectedScratchpadNote?.id === note.id ? 'active' : ''}`}>
                    <div className="scratchpad-card-header">
                      <input
                        type="checkbox"
                        className="scratchpad-checkbox"
                        checked={selectedScratchpadIds.has(note.id)}
                        onChange={() => toggleScratchpadSelection(note.id)}
                        onMouseDown={e => e.stopPropagation()}
                      />
                      <input
                        type="text"
                        className="scratchpad-title-input"
                        placeholder="标题"
                        value={scratchpadLocalTitles[note.id] ?? note.title}
                        onChange={e => {
                          const newVal = e.target.value;
                          setScratchpadLocalTitles(prev => ({ ...prev, [note.id]: newVal }));
                          updateScratchpadNote({ title: newVal });
                        }}
                        onClick={() => setSelectedScratchpadNote(note)}
                      />
                      <select
                        className="scratchpad-category-select"
                        value={note.category}
                        onChange={e => { updateScratchpadNote({ category: e.target.value }); }}
                        onClick={e => e.stopPropagation()}
                      >
                        {categories.map(cat => (
                          <option key={cat.id} value={cat.name}>{cat.name}</option>
                        ))}
                      </select>
                      <div className="scratchpad-actions">
                        <button className="scratchpad-pin" onClick={() => toggleScratchpadPin(note.id)} title={note.is_pinned ? '取消置顶' : '置顶'}>{note.is_pinned ? '📌' : '📍'}</button>
                        <button className="scratchpad-delete" onClick={() => deleteScratchpadNote(note.id)}>✕</button>
                      </div>
                    </div>
                    <textarea
                      className="scratchpad-content-input"
                      placeholder="速记内容..."
                      value={scratchpadLocalContents[note.id] ?? note.content}
                      onChange={e => {
                        const newVal = e.target.value;
                        setScratchpadLocalContents(prev => ({ ...prev, [note.id]: newVal }));
                        updateScratchpadNote({ content: newVal });
                      }}
                      onClick={() => setSelectedScratchpadNote(note)}
                    />
                  </div>
                ))}
                {filterAndSortScratchpad(scratchpadNotes).length === 0 && (
                  <div className="empty-state">
                    <div className="empty-state-icon">⚡</div>
                    <div className="empty-state-title">暂无速记</div>
                    <div className="empty-state-desc">点击上方按钮创建速记</div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'recycle' && (
          <div className="single-column-layout">
            <div className="content-toolbar">
              <span style={{ fontWeight: 600 }}>🗑️ 回收站</span>
              <span className="note-count-badge">{recycleBin.length} 项</span>
              {recycleBin.length > 0 && <button className="btn btn-danger" style={{ marginLeft: 'auto' }} onClick={emptyRecycleBin}>清空回收站</button>}
            </div>
            <div className="content-area">
              <div className="recycle-list">
                {recycleBin.map(note => (
                  <div key={note.id} className="recycle-item">
                    <div className="recycle-item-info">
                      <span className="recycle-item-title">{note.title || '无标题'}</span>
                      <span className="recycle-item-days">{note.deleted_at && `${getDaysUntilDeletion(note.deleted_at)}天后自动删除`}</span>
                    </div>
                    <div className="recycle-item-actions">
                      <button className="btn btn-ghost" onClick={() => restoreNote(note.id)}>↩️ 恢复</button>
                      <button className="btn btn-danger" onClick={() => permanentDeleteNote(note.id)}>🗑️ 彻底删除</button>
                    </div>
                  </div>
                ))}
                {recycleBin.length === 0 && (
                  <div className="empty-state">
                    <div className="empty-state-icon">🗑️</div>
                    <div className="empty-state-title">回收站是空的</div>
                    <div className="empty-state-desc">删除的笔记将出现在这里</div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </main>

      <nav className="bottom-nav">
        <button className={`nav-item ${activeTab === 'notes' ? 'active' : ''}`} onClick={() => setActiveTab('notes')}>
          <span className="nav-icon">📝</span>
          <span className="nav-label">笔记</span>
        </button>
        <button className={`nav-item ${activeTab === 'todo' ? 'active' : ''}`} onClick={() => setActiveTab('todo')}>
          <span className="nav-icon">☑️</span>
          <span className="nav-label">待办</span>
        </button>
        <button className={`nav-item ${activeTab === 'scratchpad' ? 'active' : ''}`} onClick={() => setActiveTab('scratchpad')}>
          <span className="nav-icon">⚡</span>
          <span className="nav-label">速记</span>
        </button>
        <button className={`nav-item ${activeTab === 'recycle' ? 'active' : ''}`} onClick={() => setActiveTab('recycle')}>
          <span className="nav-icon">🗑️</span>
          <span className="nav-label">回收站</span>
          {recycleBin.length > 0 && <span className="nav-badge">{recycleBin.length}</span>}
        </button>
      </nav>

      {selectedNote && (activeTab === 'notes' || activeTab === 'todo') && (
        <div className="modal-overlay" onClick={() => { setSelectedNote(null); closeSplitPane(); }}>
          <div className="editor-modal editor-modal-wide" onClick={e => e.stopPropagation()}>
            <div className="editor-modal-header">
              <input type="text" className="editor-title-input" placeholder="标题" value={editingTitle} onChange={e => { setEditingTitle(e.target.value); window.electronAPI.notes.update({ id: selectedNote.id, title: e.target.value }); }} />
              <div className="editor-modal-actions">
                {splitPaneNote ? (
                  <button className="btn btn-ghost" onClick={closeSplitPane} title="关闭分栏">⇥ 关闭侧边</button>
                ) : (
                  <button className="btn btn-ghost" onClick={createNoteInSplitPane} title="新建笔记到侧边">➕ 侧边笔记</button>
                )}
                {activeTab === 'notes' && (
                  <>
                    <button className="toolbar-btn" onClick={undo} disabled={undoStack.length === 0}>↩️</button>
                    <button className="toolbar-btn" onClick={redo} disabled={redoStack.length === 0}>↪️</button>
                    <button className="btn btn-ghost" onClick={() => setShowTableWizard(true)} title="插入表格">📊</button>
                    <button className="btn btn-ghost" onClick={() => setIsSplitMode(!isSplitMode)} title="双栏编辑">
                      {isSplitMode ? '📕 单栏' : '📗 双栏'}
                    </button>
                    <button className="btn btn-ghost" onClick={() => setIsPreview(!isPreview)}>
                      {isPreview ? '✏️ 编辑' : '👁️ 预览'}
                    </button>
                  </>
                )}
                {activeTab === 'todo' && (
                  <>
                    <div className="priority-selector">
                      <button className={`priority-btn priority-high ${editingPriority === 'high' ? 'active' : ''}`} onClick={() => handlePriorityChange('high')}>🔴</button>
                      <button className={`priority-btn priority-medium ${editingPriority === 'medium' ? 'active' : ''}`} onClick={() => handlePriorityChange('medium')}>🟡</button>
                      <button className={`priority-btn priority-low ${editingPriority === 'low' ? 'active' : ''}`} onClick={() => handlePriorityChange('low')}>🟢</button>
                    </div>
                    <input type="date" className="due-date-input" value={editingDueDate} onChange={e => handleDueDateChange(e.target.value)} />
                    <button className={`btn ${selectedNote.is_completed ? 'btn-primary' : 'btn-ghost'}`} onClick={() => toggleTodoComplete(selectedNote.id)}>
                      {selectedNote.is_completed ? '✅ 已完成' : '⚪ 标记完成'}
                    </button>
                  </>
                )}
                {activeTab === 'notes' && (
                  <div className="tag-list-inline">
                    {tags.map(tag => (
                      <span
                        key={tag.id}
                        className={`tag-chip ${editingTags.includes(tag.id) ? 'selected' : ''}`}
                        style={{ backgroundColor: editingTags.includes(tag.id) ? tag.color : undefined }}
                        onClick={() => toggleTagOnNote(tag.id)}
                      >
                        {tag.name}
                      </span>
                    ))}
                    <button className="btn btn-ghost btn-icon" onClick={() => setShowTagModal(true)}>+</button>
                  </div>
                )}
                <button className="btn btn-ghost" onClick={() => setShowBacklinks(!showBacklinks)} title="反向链接">🔗</button>
                <div className="export-dropdown" style={{ position: 'relative' }}>
                  <button className="btn btn-ghost" onClick={() => setShowExportMenu(!showExportMenu)}>⬇️ 导出 ▾</button>
                  {showExportMenu && (
                    <div className="sort-dropdown-menu" style={{ position: 'absolute', top: '100%', right: 0, zIndex: 100 }}>
                      <div className="sort-dropdown-item" onClick={() => { exportNote(); setShowExportMenu(false); }}>📄 导出 Markdown (.md)</div>
                      <div className="sort-dropdown-item" onClick={() => { exportAsPdf(); setShowExportMenu(false); }}>📕 导出 PDF (.pdf)</div>
                      <div className="sort-dropdown-item" onClick={() => { exportAsHtml(); setShowExportMenu(false); }}>🌐 导出 HTML (.html)</div>
                      <div className="sort-dropdown-item" onClick={() => { exportAsTxt(); setShowExportMenu(false); }}>📝 导出 文本 (.txt)</div>
                    </div>
                  )}
                </div>
                <button className="btn btn-danger" onClick={() => deleteNote(selectedNote.id)}>🗑️ 删除</button>
                <button className="btn btn-ghost" onClick={() => { setSelectedNote(null); closeSplitPane(); }}>✕ 关闭</button>
              </div>
            </div>
            <div className={`editor-modal-content ${isSplitMode ? 'split-mode' : ''} ${splitPaneNote ? 'dual-note-mode' : ''}`}>
              {splitPaneNote ? (
                <>
                  {/* Left pane - main note */}
                  <div className="dual-note-pane dual-note-left">
                    <div className="dual-note-header">
                      <span className="dual-note-title">{selectedNote?.title || '无标题'}</span>
                    </div>
                    <textarea
                      ref={contentRef}
                      className="editor-textarea"
                      placeholder="输入内容..."
                      value={editingContent}
                      onChange={e => handleContentChange(e.target.value)}
                    />
                  </div>
                  {/* Right pane - split pane note (editable) */}
                  <div className="dual-note-pane dual-note-right">
                    <div className="dual-note-header">
                      <input
                        type="text"
                        className="editor-title-input"
                        style={{ flex: 1, fontSize: '14px' }}
                        placeholder="标题"
                        value={splitPaneTitle}
                        onChange={e => {
                          setSplitPaneTitle(e.target.value);
                          updateSplitPaneNote({ title: e.target.value });
                        }}
                      />
                      <button className="btn btn-ghost btn-icon" onClick={closeSplitPane}>✕</button>
                    </div>
                    <textarea
                      className="editor-textarea"
                      placeholder="输入内容..."
                      value={splitPaneContent}
                      onChange={e => {
                        setSplitPaneContent(e.target.value);
                        updateSplitPaneNote({ content: e.target.value });
                      }}
                    />
                  </div>
                </>
              ) : (
                <>
                  {activeTab === 'notes' && (isPreview || isSplitMode) && (
                    <>
                      {isSplitMode && (
                        <div className="editor-pane">
                          <textarea
                            ref={contentRef}
                            className="editor-textarea"
                            placeholder="输入内容..."
                            value={editingContent}
                            onChange={e => handleContentChange(e.target.value)}
                          />
                        </div>
                      )}
                      <div className="preview-pane">
                        {showBacklinks && getBacklinks(selectedNote.id).length > 0 && (
                          <div className="backlinks-panel">
                            <div className="backlinks-title">🔗 反向链接 ({getBacklinks(selectedNote.id).length})</div>
                            {getBacklinks(selectedNote.id).map(bl => (
                              <div key={bl.id} className="backlink-item" onClick={() => selectNote(bl)}>{bl.title || '无标题'}</div>
                            ))}
                          </div>
                        )}
                        <div className="markdown-preview">
                          {contentFormat === 'md' ? (
                            <ReactMarkdown
                              remarkPlugins={[remarkGfm, remarkMath]}
                              rehypePlugins={[rehypeKatex]}
                              components={{
                                code: ({node, inline, className, children, ...props}: any) => {
                                  const match = /language-(\w+)/.exec(className || '');
                                  if (!inline && match?.[1] === 'mermaid') {
                                    return <pre className="mermaid-code">{children}</pre>;
                                  }
                                  return !inline && match ? (
                                    <SyntaxHighlighter style={oneDark} language={match[1]} PreTag="div" {...props}>
                                      {String(children).replace(/\n$/, '')}
                                    </SyntaxHighlighter>
                                  ) : (
                                    <code className={className} {...props}>{children}</code>
                                  );
                                },
                                input: ({node, ...props}: any) => {
                                  if (props.type === 'checkbox') {
                                    return <input {...props} onChange={(e) => {
                                      const checkboxIndex = editingContent.split('\n').findIndex(line => line.includes('- [ ]') || line.includes('- [x]'));
                                      if (checkboxIndex >= 0) {
                                        const lines = editingContent.split('\n');
                                        lines[checkboxIndex] = lines[checkboxIndex].replace(/\[ \]/, '[x]').replace(/\[x\]/, '[ ]');
                                        handleContentChange(lines.join('\n'));
                                      }
                                    }} />;
                                  }
                                  return <input {...props} />;
                                },
                                a: ({node, href, children, ...props}: any) => {
                                  if (href?.startsWith('note:')) {
                                    const noteId = href.replace('note:', '');
                                    const linkedNote = notes.find(n => n.id === noteId);
                                    if (linkedNote) {
                                      return <a {...props} href="#" onClick={(e) => { e.preventDefault(); selectNote(linkedNote); }}>{children}</a>;
                                    }
                                  }
                                  return <a {...props} href={href} target="_blank" rel="noopener noreferrer">{children}</a>;
                                },
                              }}
                            >
                              {renderMarkdownWithExtras(editingContent) || '*空白笔记*'}
                            </ReactMarkdown>
                          ) : contentFormat === 'html' ? (
                            <pre className="html-code">{editingContent}</pre>
                          ) : (
                            <div className="plain-text">{editingContent || '空白笔记'}</div>
                          )}
                        </div>
                        {activeTab === 'notes' && editingContent && (
                          <div className="editor-stats">
                            <span>{getContentStats(editingContent).words} 字</span>
                            <span>·</span>
                            <span>{getContentStats(editingContent).chars} 字符</span>
                            <span>·</span>
                            <span>{getReadingTime(editingContent)}阅读</span>
                          </div>
                        )}
                      </div>
                    </>
                  )}
                  {(!isPreview && !isSplitMode) && (
                    <textarea
                      ref={contentRef}
                      className="editor-textarea"
                      placeholder={activeTab === 'todo' ? '输入待办内容...' : '输入内容...\n支持 [[笔记标题]] 链接语法'}
                      value={editingContent}
                      onChange={e => handleContentChange(e.target.value)}
                    />
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {showCategoryModal && (
        <div className="modal-overlay" onClick={() => setShowCategoryModal(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-title">新建分类</div>
            <input type="text" className="modal-input" placeholder="分类名称" value={newCategoryName} onChange={e => setNewCategoryName(e.target.value)} autoFocus />
            <div className="settings-label">颜色</div>
            <div className="color-picker">
              {CATEGORY_COLORS.map(color => (
                <div key={color} className={`color-option ${newCategoryColor === color ? 'selected' : ''}`} style={{ backgroundColor: color }} onClick={() => setNewCategoryColor(color)} />
              ))}
            </div>
            <div className="modal-actions">
              <button className="btn btn-ghost" onClick={() => setShowCategoryModal(false)}>取消</button>
              <button className="btn btn-primary" onClick={createCategory}>创建</button>
            </div>
          </div>
        </div>
      )}

      {showScratchpadCategoryModal && (
        <div className="modal-overlay" onClick={() => setShowScratchpadCategoryModal(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-title">新建速记分类</div>
            <input type="text" className="modal-input" placeholder="分类名称" value={newScratchpadCategoryName} onChange={e => setNewScratchpadCategoryName(e.target.value)} autoFocus />
            <div className="settings-label">颜色</div>
            <div className="color-picker">
              {CATEGORY_COLORS.map(color => (
                <div key={color} className={`color-option ${newScratchpadCategoryColor === color ? 'selected' : ''}`} style={{ backgroundColor: color }} onClick={() => setNewScratchpadCategoryColor(color)} />
              ))}
            </div>
            <div className="modal-actions">
              <button className="btn btn-ghost" onClick={() => setShowScratchpadCategoryModal(false)}>取消</button>
              <button className="btn btn-primary" onClick={createScratchpadCategory}>创建</button>
            </div>
          </div>
        </div>
      )}

      {showTagModal && (
        <div className="modal-overlay" onClick={() => setShowTagModal(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-title">🏷️ 标签管理</div>
            <div className="tag-manager-list">
              {tags.map(tag => (
                <div key={tag.id} className="tag-manager-item">
                  <span className="tag-chip" style={{ backgroundColor: tag.color }}>{tag.name}</span>
                  <button className="btn btn-ghost btn-icon" onClick={() => deleteTag(tag.id)}>✕</button>
                </div>
              ))}
            </div>
            <div className="tag-create-form">
              <input type="text" className="modal-input" placeholder="新标签名称" value={newTagName} onChange={e => setNewTagName(e.target.value)} />
              <div className="color-picker">
                {TAG_COLORS.map(color => (
                  <div key={color} className={`color-option ${newTagColor === color ? 'selected' : ''}`} style={{ backgroundColor: color }} onClick={() => setNewTagColor(color)} />
                ))}
              </div>
              <button className="btn btn-primary" onClick={createTag}>添加标签</button>
            </div>
            <div className="modal-actions">
              <button className="btn btn-primary" onClick={() => setShowTagModal(false)}>关闭</button>
            </div>
          </div>
        </div>
      )}

      {showTableWizard && (
        <div className="modal-overlay" onClick={() => setShowTableWizard(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-title">📊 插入表格</div>
            <div className="table-wizard-form">
              <div className="form-group">
                <label>行数</label>
                <input type="number" min="1" max="20" value={tableRows} onChange={e => setTableRows(parseInt(e.target.value) || 3)} />
              </div>
              <div className="form-group">
                <label>列数</label>
                <input type="number" min="1" max="10" value={tableCols} onChange={e => setTableCols(parseInt(e.target.value) || 3)} />
              </div>
            </div>
            <div className="modal-actions">
              <button className="btn btn-ghost" onClick={() => setShowTableWizard(false)}>取消</button>
              <button className="btn btn-primary" onClick={insertTable}>插入</button>
            </div>
          </div>
        </div>
      )}

      {showTemplateModal && (
        <div className="modal-overlay" onClick={() => setShowTemplateModal(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-title">选择模板</div>
            <div className="template-grid">
              {NOTE_TEMPLATES.map(template => (
                <div
                  key={template.id}
                  className="template-card"
                  onClick={() => createNoteFromTemplate(template.id)}
                >
                  <span className="template-icon">{template.icon}</span>
                  <span className="template-name">{template.name}</span>
                </div>
              ))}
            </div>
            <div className="modal-actions">
              <button className="btn btn-ghost" onClick={() => setShowTemplateModal(false)}>取消</button>
            </div>
          </div>
        </div>
      )}

      {showSettings && (
        <div className="modal-overlay" onClick={() => setShowSettings(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-title">设置</div>
            <div className="settings-section">
              <div className="settings-label">🎨 主题颜色</div>
              <div className="theme-selector">
                <div className={`theme-option theme-white ${theme === 'white' ? 'active' : ''}`} onClick={() => setTheme('white')} title="白色"></div>
                <div className={`theme-option theme-green ${theme === 'green' ? 'active' : ''}`} onClick={() => setTheme('green')} title="绿色"></div>
                <div className={`theme-option theme-dark ${theme === 'dark' ? 'active' : ''}`} onClick={() => setTheme('dark')} title="深色"></div>
              </div>
            </div>
            <div className="settings-section">
              <div className="settings-label">关于</div>
              <p style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>思记笔记 v3.4.0<br />轻量级本地笔记工具</p>
            </div>
            <div className="modal-actions">
              <button className="btn btn-primary" onClick={() => setShowSettings(false)}>关闭</button>
            </div>
          </div>
        </div>
      )}

      {showShortcuts && (
        <div className="modal-overlay" onClick={() => setShowShortcuts(false)}>
          <div className="modal modal-wide" onClick={e => e.stopPropagation()}>
            <div className="modal-title">⌨️ 快捷键设置</div>
            <div className="shortcuts-section">
              <div className="shortcuts-group">
                <div className="shortcuts-group-title">通用</div>
                <div className="shortcut-item">
                  <input
                    type="text"
                    className="shortcut-input"
                    defaultValue={shortcuts['newNote'] || 'Ctrl+N'}
                    onBlur={e => {
                      const newShortcuts = { ...shortcuts, newNote: e.target.value };
                      setShortcuts(newShortcuts);
                      window.electronAPI.shortcuts.update(newShortcuts);
                    }}
                  />
                  <span>新建笔记</span>
                </div>
                <div className="shortcut-item">
                  <input
                    type="text"
                    className="shortcut-input"
                    defaultValue={shortcuts['newTodo'] || 'Ctrl+T'}
                    onBlur={e => {
                      const newShortcuts = { ...shortcuts, newTodo: e.target.value };
                      setShortcuts(newShortcuts);
                      window.electronAPI.shortcuts.update(newShortcuts);
                    }}
                  />
                  <span>新建待办</span>
                </div>
                <div className="shortcut-item">
                  <input
                    type="text"
                    className="shortcut-input"
                    defaultValue={shortcuts['undo'] || 'Ctrl+Z'}
                    onBlur={e => {
                      const newShortcuts = { ...shortcuts, undo: e.target.value };
                      setShortcuts(newShortcuts);
                      window.electronAPI.shortcuts.update(newShortcuts);
                    }}
                  />
                  <span>撤销</span>
                </div>
                <div className="shortcut-item">
                  <input
                    type="text"
                    className="shortcut-input"
                    defaultValue={shortcuts['redo'] || 'Ctrl+Y'}
                    onBlur={e => {
                      const newShortcuts = { ...shortcuts, redo: e.target.value };
                      setShortcuts(newShortcuts);
                      window.electronAPI.shortcuts.update(newShortcuts);
                    }}
                  />
                  <span>重做</span>
                </div>
                <div className="shortcut-item">
                  <input
                    type="text"
                    className="shortcut-input"
                    defaultValue={shortcuts['export'] || 'Ctrl+E'}
                    onBlur={e => {
                      const newShortcuts = { ...shortcuts, export: e.target.value };
                      setShortcuts(newShortcuts);
                      window.electronAPI.shortcuts.update(newShortcuts);
                    }}
                  />
                  <span>导出笔记</span>
                </div>
              </div>
              <div className="shortcuts-group">
                <div className="shortcuts-group-title">编辑器</div>
                <div className="shortcut-item">
                  <input
                    type="text"
                    className="shortcut-input"
                    defaultValue={shortcuts['bold'] || 'Ctrl+B'}
                    onBlur={e => {
                      const newShortcuts = { ...shortcuts, bold: e.target.value };
                      setShortcuts(newShortcuts);
                      window.electronAPI.shortcuts.update(newShortcuts);
                    }}
                  />
                  <span>加粗</span>
                </div>
                <div className="shortcut-item">
                  <input
                    type="text"
                    className="shortcut-input"
                    defaultValue={shortcuts['italic'] || 'Ctrl+I'}
                    onBlur={e => {
                      const newShortcuts = { ...shortcuts, italic: e.target.value };
                      setShortcuts(newShortcuts);
                      window.electronAPI.shortcuts.update(newShortcuts);
                    }}
                  />
                  <span>斜体</span>
                </div>
                <div className="shortcut-item">
                  <input
                    type="text"
                    className="shortcut-input"
                    defaultValue={shortcuts['save'] || 'Ctrl+S'}
                    onBlur={e => {
                      const newShortcuts = { ...shortcuts, save: e.target.value };
                      setShortcuts(newShortcuts);
                      window.electronAPI.shortcuts.update(newShortcuts);
                    }}
                  />
                  <span>保存</span>
                </div>
              </div>
            </div>
            <div className="modal-hint">提示：点击输入框修改快捷键，输入格式如 Ctrl+N、Alt+S 等</div>
            <div className="modal-actions">
              <button className="btn btn-ghost" onClick={() => setShortcuts({})}>恢复默认</button>
              <button className="btn btn-primary" onClick={() => setShowShortcuts(false)}>关闭</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
