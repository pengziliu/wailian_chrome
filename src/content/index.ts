import { ExtensionMessage, MessageResponse } from '@/types'
import { scanExternalLinks } from './link-scanner'
import { detectForms, extractPageLinks } from './form-detector'
import { fillForm, submitForm } from './form-filler'
import { extractSiteInfo } from './site-info-extractor'
import { detectCaptcha } from './captcha-detector'

// 监听来自 Background / SidePanel 的消息
chrome.runtime.onMessage.addListener(
  (message: ExtensionMessage, _sender, sendResponse) => {
    handleMessage(message)
      .then(sendResponse)
      .catch(error => {
        sendResponse({ success: false, error: String(error) })
      })
    return true // 异步响应
  },
)

async function handleMessage(
  message: ExtensionMessage,
): Promise<MessageResponse> {
  switch (message.type) {
    case 'SCAN_LINKS':
      return handleScanLinks()

    case 'AI_ANALYZE_PAGE':
      return handleAnalyzePage()

    case 'AUTO_SUBMIT':
      return handleAutoSubmit(message.payload)

    case 'AUTO_FILL':
      return handleAutoFill(message.payload)

    case 'SUBMIT_FORM':
      return handleSubmitForm(message.payload)

    case 'CHECK_CAPTCHA':
      return handleCheckCaptcha(message.payload)

    case 'NAVIGATE_TO':
      return handleNavigate(message.payload)

    case 'EXTRACT_SITE_INFO':
      return handleExtractSiteInfo()

    default:
      return { success: false, error: `Content Script: 未知消息类型 ${message.type}` }
  }
}

/** 扫描外链 */
function handleScanLinks(): MessageResponse {
  const result = scanExternalLinks()
  return { success: true, data: result }
}

/** 提取页面结构信息供 AI 分析 */
function handleAnalyzePage(): MessageResponse {
  const forms = detectForms()
  const links = extractPageLinks()

  return {
    success: true,
    data: {
      forms,
      links,
      pageTitle: document.title,
      url: window.location.href,
    },
  }
}

/** 自动填写 + 提交（原有逻辑，保持兼容） */
function handleAutoSubmit(payload: unknown): MessageResponse {
  const { formSelector, mappings } = payload as {
    formSelector: string
    mappings: Array<{ fieldSelector: string; value: string }>
  }

  // 填写表单
  const fillResult = fillForm(formSelector, mappings)

  // 提交表单
  const submitted = submitForm(formSelector)

  return {
    success: true,
    data: {
      filledFields: fillResult.filled,
      submitted,
      errors: fillResult.errors,
    },
  }
}

/** 仅自动填写（不提交） */
function handleAutoFill(payload: unknown): MessageResponse {
  const { formSelector, mappings } = payload as {
    formSelector: string
    mappings: Array<{ fieldSelector: string; value: string }>
  }

  const fillResult = fillForm(formSelector, mappings)

  return {
    success: true,
    data: {
      filledFields: fillResult.filled,
      submitted: false,
      errors: fillResult.errors,
    },
  }
}

/** 仅提交表单 */
function handleSubmitForm(payload: unknown): MessageResponse {
  const { formSelector } = payload as { formSelector: string }
  const submitted = submitForm(formSelector)

  return {
    success: true,
    data: { submitted },
  }
}

/** 检测 CAPTCHA */
function handleCheckCaptcha(payload: unknown): MessageResponse {
  const { formSelector } = (payload || {}) as { formSelector?: string }
  const result = detectCaptcha(formSelector)
  return { success: true, data: result }
}

/** 跳转到指定链接 */
function handleNavigate(payload: unknown): MessageResponse {
  const { url } = payload as { url: string }
  window.location.href = url
  return { success: true }
}

/** 提取当前网站信息 */
function handleExtractSiteInfo(): MessageResponse {
  const info = extractSiteInfo()
  return { success: true, data: info }
}
