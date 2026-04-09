/** 统一的消息发送封装 */
export async function sendMessage<T = unknown>(
  type: string,
  payload?: unknown,
): Promise<{ success: boolean; data?: T; error?: string }> {
  return chrome.runtime.sendMessage({ type, payload })
}

export async function sendTabMessage<T = unknown>(
  tabId: number,
  type: string,
  payload?: unknown,
): Promise<{ success: boolean; data?: T; error?: string }> {
  return chrome.tabs.sendMessage(tabId, { type, payload })
}
