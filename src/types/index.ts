// ========== 外链相关 ==========

/** 页面中扫描到的外链 */
export interface ExternalLink {
  url: string
  text: string
  rel?: string
  isNofollow: boolean
}

/** 外链扫描结果 */
export interface LinkScanResult {
  url: string
  title: string
  links: ExternalLink[]
  totalCount: number
  dofollowCount: number
  nofollowCount: number
}

// ========== 表单检测相关 ==========

/** 表单字段信息 */
export interface FormField {
  /** CSS 选择器，用于定位 */
  selector: string
  /** 字段 label 文本 */
  label: string
  /** input 的 name 属性 */
  name: string
  /** 字段类型 (text, url, email, textarea, select 等) */
  type: string
  /** placeholder 文本 */
  placeholder: string
  /** 是否必填 */
  required: boolean
  /** select/radio 的选项 */
  options?: string[]
}

/** 检测到的表单 */
export interface DetectedForm {
  /** 表单的 CSS 选择器 */
  selector: string
  /** 表单字段列表 */
  fields: FormField[]
  /** 表单 action URL */
  action: string
  /** 表单周围的标题/提示文本 */
  context: string
}

/** 提交入口检测结果 */
export interface SubmissionEntryResult {
  found: boolean
  /** 入口类型 */
  type: 'form' | 'link' | 'none'
  /** 如果是链接，链接的 URL */
  linkUrl?: string
  /** 如果是表单，表单信息 */
  form?: DetectedForm
  /** AI 给出的说明 */
  description: string
}

// ========== AI 填写相关 ==========

/** AI 字段匹配结果 */
export interface FieldMapping {
  fieldSelector: string
  value: string
  confidence: number
}

/** 自动填写结果 */
export interface AutoFillResult {
  success: boolean
  filledFields: FieldMapping[]
  submitted: boolean
  errors: string[]
}

// ========== 模板相关 ==========

/** 外链提交信息模板 */
export interface SubmissionTemplate {
  id: string
  name: string
  /** 适用的目标网站域名，* 表示通用 */
  targetDomain: string
  fields: TemplateField[]
  createdAt: number
  updatedAt: number
}

/** 模板中的字段 */
export interface TemplateField {
  key: string
  label: string
  value: string
  /** 字段类型 */
  type: 'text' | 'url' | 'email' | 'textarea' | 'select'
}

// ========== 任务队列相关 ==========

export type TaskStatus = 'pending' | 'processing' | 'completed' | 'failed'

export interface SubmissionTask {
  id: string
  url: string
  status: TaskStatus
  /** 成功时为提交到的网站地址，失败时为错误原因 */
  result?: string
  createdAt: number
  updatedAt: number
}

// ========== AI 配置相关 ==========

export type AIProvider = 'openai' | 'claude' | 'zhipu' | 'custom'

export interface AIConfig {
  provider: AIProvider
  apiKey: string
  /** 自定义 API endpoint */
  baseUrl?: string
  /** 模型名称 */
  model?: string
}

// ========== 消息通信协议 ==========

export type MessageType =
  | 'SCAN_LINKS'
  | 'DETECT_SUBMISSION_ENTRY'
  | 'AUTO_FILL'
  | 'AUTO_SUBMIT'
  | 'SUBMIT_FORM'
  | 'CHECK_CAPTCHA'
  | 'GET_TAB_INFO'
  | 'AI_ANALYZE_PAGE'
  | 'AI_MATCH_FIELDS'
  | 'NAVIGATE_TO'
  | 'FORWARD_TO_CONTENT'
  | 'EXTRACT_SITE_INFO'

export interface ExtensionMessage<T = unknown> {
  type: MessageType
  payload?: T
}

export interface MessageResponse<T = unknown> {
  success: boolean
  data?: T
  error?: string
}
