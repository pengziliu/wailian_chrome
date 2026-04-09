import { AIService } from '@/services/ai-service'
import { AIConfig, ExtensionMessage, MessageResponse } from '@/types'

// 点击图标时打开 Side Panel
chrome.action.onClicked.addListener((tab) => {
  if (tab.id) {
    chrome.sidePanel.open({ tabId: tab.id })
  }
})

// 消息处理
chrome.runtime.onMessage.addListener(
  (message: ExtensionMessage, sender, sendResponse) => {
    handleMessage(message, sender).then(sendResponse)
    return true // 保持消息通道开放（异步响应）
  },
)

async function handleMessage(
  message: ExtensionMessage,
  sender: chrome.runtime.MessageSender,
): Promise<MessageResponse> {
  try {
    switch (message.type) {
      case 'AI_ANALYZE_PAGE':
        return await handleAIAnalyzePage(message.payload)

      case 'AI_MATCH_FIELDS':
        return await handleAIMatchFields(message.payload)

      // SidePanel -> Background -> Content Script 的转发
      case 'FORWARD_TO_CONTENT':
        return await handleForwardToContent(message.payload)

      default:
        return { success: false, error: `未知消息类型: ${message.type}` }
    }
  } catch (error) {
    return { success: false, error: String(error) }
  }
}

/** 转发消息到指定标签页（优先用 tabId，否则 fallback 到当前活动标签）的 Content Script */
async function handleForwardToContent(payload: unknown): Promise<MessageResponse> {
  const { message, tabId } = payload as { message: ExtensionMessage; tabId?: number }

  let targetTabId = tabId

  // 如果没有指定 tabId，fallback 到当前活动标签
  if (!targetTabId) {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
    targetTabId = tab?.id
  }

  if (!targetTabId) {
    return { success: false, error: '找不到目标标签页' }
  }

  // 检查标签是否还存在
  try {
    const tab = await chrome.tabs.get(targetTabId)
    const url = tab.url || ''
    if (url.startsWith('chrome://') || url.startsWith('chrome-extension://') || url.startsWith('edge://') || url.startsWith('about:')) {
      return { success: false, error: '目标页面不支持内容脚本注入，请打开普通网页后重试' }
    }
  } catch {
    return { success: false, error: '目标标签页已关闭' }
  }

  try {
    const response = await chrome.tabs.sendMessage(targetTabId, message)
    return response || { success: false, error: 'Content Script 未响应' }
  } catch {
    // Content Script 可能未注入，尝试动态注入
    try {
      await chrome.scripting.executeScript({
        target: { tabId: targetTabId },
        files: ['content.js'],
      })
      const response = await chrome.tabs.sendMessage(targetTabId, message)
      return response || { success: false, error: 'Content Script 未响应' }
    } catch (injectError) {
      return { success: false, error: `无法注入 Content Script，请刷新页面后重试 (${injectError})` }
    }
  }
}

async function getAIService(): Promise<AIService> {
  const result = await chrome.storage.local.get(['aiConfig'])
  const config = result.aiConfig as AIConfig | undefined

  if (!config?.apiKey) {
    throw new Error('请先在设置中配置 AI API Key')
  }

  return new AIService(config)
}

async function handleAIAnalyzePage(payload: unknown): Promise<MessageResponse> {
  const { pageInfo } = payload as { pageInfo: unknown }
  const ai = await getAIService()
  const result = await ai.analyzePageForSubmission(
    pageInfo as Parameters<typeof ai.analyzePageForSubmission>[0],
  )
  return { success: true, data: result }
}

async function handleAIMatchFields(payload: unknown): Promise<MessageResponse> {
  const { formFields, templateFields } = payload as {
    formFields: Array<{ selector: string; name: string; type: string; label: string; placeholder: string; required: boolean }>
    templateFields: Array<{ key: string; label: string; value: string; type: string }>
  }
  const ai = await getAIService()
  const mappings = await ai.matchFields(formFields, templateFields)
  return { success: true, data: mappings }
}
