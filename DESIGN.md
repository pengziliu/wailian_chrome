# 外链助手 - 项目设计文档

## 概述

AI 驱动的 Chrome 浏览器插件，自动识别网站外链、检测外链提交入口、智能填写并自动提交外链表单。

## 技术栈

| 层面 | 选型 |
|------|------|
| 扩展框架 | Chrome Extension Manifest V3 |
| UI 框架 | React 19 + TypeScript |
| 构建工具 | Vite 5 |
| CSS | Tailwind CSS 4 |
| AI 模型 | 支持 OpenAI / Claude / 智谱 / 自定义 API |
| 存储 | Chrome Storage API |

## 架构

```
Chrome Extension (Manifest V3)
├── Side Panel (React UI)
│   ├── 扫描页 - 外链扫描、提交入口检测、自动填写
│   ├── 任务页 - 批量导入外链地址、自动/手动逐个执行
│   ├── 模板页 - 提交信息模板 CRUD + 模板选择
│   └── 设置页 - AI API 配置
├── Background Service Worker
│   ├── AI API 调用 (页面分析/字段匹配)
│   ├── 数据管理 (Chrome Storage)
│   └── 消息路由 (SidePanel ↔ Content Script)
└── Content Script (注入页面)
    ├── DOM 扫描 (外链识别)
    ├── 表单检测与定位
    ├── CAPTCHA 检测 (reCAPTCHA/hCaptcha/Turnstile/滑块)
    ├── 自动填写 (触发原生事件)
    └── 表单提交
```

## 消息通信协议

| 消息类型 | 发送方 | 接收方 | 说明 |
|---------|--------|--------|------|
| SCAN_LINKS | SidePanel | Content Script | 扫描页面外链 |
| AI_ANALYZE_PAGE | SidePanel → Content → Background | Content 提取页面结构，Background 调 AI | 检测提交入口 |
| AI_MATCH_FIELDS | SidePanel → Background | Background 调 AI | 匹配表单字段 |
| AUTO_FILL | SidePanel | Content Script | 仅填写表单（不提交） |
| SUBMIT_FORM | SidePanel | Content Script | 仅提交表单 |
| AUTO_SUBMIT | SidePanel | Content Script | 填写并提交表单（兼容旧逻辑） |
| CHECK_CAPTCHA | SidePanel | Content Script | 检测表单内人机验证 |
| NAVIGATE_TO | SidePanel | Content Script | 跳转到提交页面 |
| FORWARD_TO_CONTENT | SidePanel → Background → Content | Background 转发 | 支持指定 tabId |

## AI 工作流

### 提交入口检测
1. Content Script 提取页面所有 `<form>` 和相关链接
2. Background 将结构化数据发给 AI 分析
3. AI 判断是否存在外链提交入口（表单或链接）
4. 如果是链接，自动跳转后在新页面继续检测；如果是表单，准备填写

### 智能填写
1. 提取表单字段信息（label, name, type, placeholder 等）
2. 结合用户选中或按域名匹配的提交信息模板
3. AI 智能匹配每个字段应填入的值
4. Content Script 自动填入并触发原生事件
5. 检测 CAPTCHA → 如有则暂停等待用户完成 → 继续提交

## 数据模型

### 提交信息模板
```typescript
interface SubmissionTemplate {
  id: string
  name: string
  targetDomain: string  // * 表示通用
  fields: TemplateField[]
  createdAt: number
  updatedAt: number
}

interface TemplateField {
  key: string
  label: string
  value: string
  type: 'text' | 'url' | 'email' | 'textarea' | 'select'
}
```

### 任务队列
```typescript
type TaskStatus = 'pending' | 'processing' | 'completed' | 'failed'

interface SubmissionTask {
  id: string
  url: string           // 待提交的外链地址
  status: TaskStatus
  result?: string       // 成功时为提交到的网站地址，失败时为错误原因
  createdAt: number
  updatedAt: number
}
```

### AI 配置
```typescript
type AIProvider = 'openai' | 'claude' | 'zhipu' | 'custom'

interface AIConfig {
  provider: AIProvider
  apiKey: string
  baseUrl?: string
  model?: string
}
```

## 核心功能

### 扫描页
- **扫描外链**：识别当前页面的所有外链，统计 dofollow/nofollow 数量
- **检测提交入口**：AI 分析页面结构，识别外链提交表单或链接入口
- **一键填充**：仅填写表单数据，不提交，供用户手动检查
- **自动填写 + 提交**：填写表单 → 检测 CAPTCHA → 自动提交（如有 CAPTCHA 则暂停等待用户验证）
- **取消操作**：随时可取消正在进行的扫描/检测/填写
- **重试机制**：关键异步操作自动重试（最多 3 次），失败不会中断流程

### 任务页
- **批量导入**：支持粘贴多行 URL 批量导入为待处理任务
- **手动执行**：每个任务右侧有执行按钮，点击后自动跳转目标网站完成检测+填写+提交
- **自动执行**：开启开关后，自动逐个处理待处理任务，每个任务间隔 2 秒
- **状态追踪**：任务状态实时更新（待处理 → 处理中 → 已完成/失败）
- **详情展开**：点击任务行可查看成功结果或失败原因
- **数据持久化**：任务列表和开关状态持久化到 Chrome Storage

### 模板页
- 模板 CRUD（创建、编辑、删除）
- 模板选择：优先使用选中的模板，否则按域名自动匹配，再 fallback 到通用模板
- 支持多种字段类型（text / url / email / textarea / select）

### 设置页
- 配置 AI Provider（OpenAI / Claude / 智谱 / 自定义）
- 配置 API Key、Base URL、模型名称

## 使用流程

### 单次提交
1. 安装插件，在设置页配置 AI API Key
2. 在模板页创建提交信息模板
3. 打开目标网站，点击「扫描外链」查看外链情况
4. 点击「检测提交入口」AI 自动查找
5. 开启「外链自动填写」或手动点击「一键填充」/「自动填写 + 提交」

### 批量提交
1. 切换到任务页
2. 点击「导入地址」，粘贴多个外链提交页面 URL
3. 确保有有效的提交模板数据
4. 开启「自动执行任务」开关，或逐个点击执行按钮
5. 查看执行结果，点击任务行展开查看详情

## 构建

```bash
npm run dev    # 开发模式
npm run build  # 生产构建
```

构建产物在 `dist/` 目录，在 Chrome 中加载「已解压的扩展程序」即可使用。

## 项目结构

```
src/
├── types/index.ts              # 类型定义
├── background/index.ts         # Background Service Worker（消息路由、AI 调用）
├── content/
│   ├── index.ts                # Content Script 入口（消息分发）
│   ├── link-scanner.ts         # 外链扫描
│   ├── form-detector.ts        # 表单检测 + 链接提取
│   ├── form-filler.ts          # 表单填写 + 提交
│   ├── captcha-detector.ts     # CAPTCHA 检测
│   └── site-info-extractor.ts  # 站点信息提取
├── services/
│   └── ai-service.ts           # AI API 调用（支持多 Provider + 重试）
├── sidepanel/
│   ├── App.tsx                 # 主应用（状态管理、核心流程编排）
│   ├── index.tsx               # 入口
│   └── components/
│       ├── Header.tsx          # 顶部栏（当前 URL 显示）
│       ├── ActionBar.tsx       # 操作按钮区（扫描/检测/填写/取消/CAPTCHA）
│       ├── LinkList.tsx        # 外链列表展示
│       ├── FormPreview.tsx     # 表单预览
│       ├── TemplateManager.tsx # 模板管理（CRUD + 选择）
│       ├── TaskQueue.tsx       # 任务队列（导入/执行/自动执行/详情）
│       ├── Settings.tsx        # AI 配置
│       └── OperationLog.tsx    # 操作日志
└── manifest.json               # Chrome Extension 配置
```
