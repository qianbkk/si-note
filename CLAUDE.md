# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 项目概述

思记笔记 (SiNote) v3.5.1 - 轻量级本地笔记工具，基于 Electron + React + TypeScript 构建，使用 JSON 文件存储笔记数据。

**最新功能**：左右分栏对比模式 - 支持同时打开两篇笔记进行对比编辑（双方均可独立编辑）

## 详细项目文档

项目详情（包括架构、命令、数据结构、约束等）请参考项目目录内的文件：

- **项目目录**：`D:\AI\Claude code workspace\claude test1\si-note-fresh`
- **详细指南**：`D:\AI\Claude code workspace\claude test1\si-note-fresh\CLAUDE.md`
- **用户手册**：`D:\AI\Claude code workspace\claude test1\si-note-fresh\README.md`
- **项目索引**：`D:\AI\Claude code workspace\claude test1\si-note-fresh\index.md`


## 重要约束

1. **修改 IPC 后必须同步更新 preload.ts 和 App.tsx 的类型声明**
2. **任何功能变更必须同步更新 README.md、CLAUDE.md 和 index.md和`src/index.ts` 中的欢迎笔记内容（约第 114-187 行）符合最新功能**
3. **不要在代码中硬编码中文 UI 文本（已在 App.tsx 中）**
4. **MenuItem 类型在 electron.d.ts 中声明为 `any[]`，避免类型冲突**
5. **主题设置保存在 localStorage，键名为 `sinote-theme`**


**代理设置**（网络问题或 GitHub 超时时使用）：
```bash
export HTTP_PROXY=http://127.0.0.1:7897
export HTTPS_PROXY=http://127.0.0.1:7897
npm run make
```
或可参考proxy-helper skill

