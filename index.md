# 思记笔记 (SiNote) - 项目索引

本文档说明本项目目录下各文件的作用。

## 项目结构

```
si-note-fresh/
├── src/                    # 源代码目录
│   ├── index.ts            # Electron 主进程入口
│   ├── preload.ts         # contextBridge API 暴露层
│   ├── App.tsx            # React 主组件（UI 逻辑）
│   ├── renderer.tsx       # React 渲染入口
│   └── index.css         # 全局样式
├── out/                    # 打包输出目录
│   ├── make/              # 安装程序（Windows Squirrel）
│   └── si-notename-x64/  # 便携版程序
├── index.md               # 本文件 - 项目索引
├── README.md              # 用户使用指南
├── CLAUDE.md              # Claude Code AI 助手指南
├── package.json           # npm 配置文件
├── tsconfig.json          # TypeScript 配置
├── forge.config.ts        # Electron Forge 打包配置
└── webpack.*.ts           # Webpack 构建配置
```

## 核心文件说明

### 源代码 (src/)

| 文件 | 作用 |
|------|------|
| `index.ts` | Electron 主进程：IPC 处理器、数据加载/保存、窗口管理、菜单创建 |
| `preload.ts` | 安全桥接层：通过 contextBridge 暴露主进程 API 给渲染进程 |
| `App.tsx` | React UI：所有界面组件、状态管理、事件处理 |
| `renderer.tsx` | React DOM 渲染入口 |
| `index.css` | 全局样式：CSS 变量定义、组件样式、主题系统 |

### 配置文件

| 文件 | 作用 |
|------|------|
| `package.json` | npm 包管理、脚本命令（start/make/package） |
| `tsconfig.json` | TypeScript 编译器选项 |
| `forge.config.ts` | Electron Forge 打包器配置 |
| `webpack.*.ts` | Webpack 构建配置（主进程/渲染进程/规则/插件） |
| `.eslintrc.json` | ESLint 代码检查规则 |

### 文档

| 文件 | 作用 |
|------|------|
| `README.md` | 用户使用指南（功能介绍、使用说明、快捷键等） |
| `CLAUDE.md` | Claude Code AI 助手指南（架构、约束、注意事项） |
| `index.md` | 本文件 - 项目文件索引说明 |

### 构建输出 (out/)

| 文件夹 | 作用 |
|--------|------|
| `make/squirrel.windows/x64/` | Windows 安装程序（Setup.exe） |
| `si-note-fresh-win32-x64/` | Windows 便携版（无需安装） |

## 常用命令

```bash
# 开发模式运行
npm run start

# 打包生成安装程序
npm run make

# 仅打包不生成安装程序
npm run package

# 代码检查
npm run lint
```

## 数据存储

- 笔记数据：`%APPDATA%/si-note-fresh/notes-data.json`
- 快捷键配置：`%APPDATA%/si-note-fresh/shortcuts.json`
- 图片附件：`%APPDATA%/si-note-fresh/assets/images/`

## 版本历史

- v3.5.1 - 左右分栏对比：支持同时打开两篇笔记进行对比编辑（双方均可编辑）
- v3.4.0 - 笔记模板、今日日记、增强搜索（日期筛选/高亮）、笔记统计（字数/阅读时间）、标签显示
- v3.3.1 - 速记优化：置顶功能、主题精简、输入修复
- v3.3 - 速记模块重构：默认面板、持久化、排序、分类
- v3.2 - 待办内联编辑、主题切换
- v3.0 - 待办增强、标签、链接、导出
- v2.0 - Markdown/纯文本融合、双栏编辑
