import { AIConfig } from '@/types'

interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

/** 从 AI 返回的文本中提取 JSON（处理 markdown 代码块包裹的情况） */
function extractJSON(text: string): string {
  // 尝试提取 ```json ... ``` 代码块
  const jsonMatch = text.match(/```(?:json)?\s*\n?([\s\S]*?)\n?\s*```/)
  if (jsonMatch) return jsonMatch[1].trim()

  // 尝试直接找到 JSON 对象（第一个 { 到最后一个 }）
  const firstBrace = text.indexOf('{')
  const lastBrace = text.lastIndexOf('}')
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return text.slice(firstBrace, lastBrace + 1)
  }

  return text.trim()
}

/** Base64URL 编码 */
function base64url(data: ArrayBuffer): string {
  const bytes = new Uint8Array(data)
  let binary = ''
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** 用 Web Crypto API 生成智谱 AI JWT Token */
async function generateZhipuToken(apiKey: string): Promise<string> {
  // 智谱 API Key 格式: {id}.{secret}
  const parts = apiKey.split('.')
  if (parts.length !== 2) {
    throw new Error('智谱 AI API Key 格式错误，应为 {id}.{secret}，请到 open.bigmodel.cn 获取')
  }

  const [id, secret] = parts
  const now = Date.now()

  // JWT Header
  const header = { alg: 'HS256', sign_type: 'SIGN' }
  // JWT Payload
  const payload = {
    api_key: id,
    exp: now + 3600 * 1000, // 1 小时有效期
    timestamp: now,
  }

  const headerB64 = base64url(new TextEncoder().encode(JSON.stringify(header)))
  const payloadB64 = base64url(new TextEncoder().encode(JSON.stringify(payload)))
  const signInput = `${headerB64}.${payloadB64}`

  // HMAC-SHA256 签名
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(signInput))
  const signatureB64 = base64url(signature)

  return `${signInput}.${signatureB64}`
}

const MAX_RETRIES = 3
const RETRY_BASE_DELAY = 3000 // 首次重试等待 3 秒

export class AIService {
  private config: AIConfig

  constructor(config: AIConfig) {
    this.config = config
  }

  async chat(messages: ChatMessage[]): Promise<string> {
    // 带重试的调用包装
    let lastError: Error | null = null
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      try {
        return await this.doChat(messages)
      } catch (error) {
        lastError = error as Error
        const isRetryable = this.isRetryableError(lastError)
        if (!isRetryable || attempt === MAX_RETRIES) break

        const delay = RETRY_BASE_DELAY * (attempt + 1) // 递增等待：3s, 6s, 9s
        console.log(`AI 请求失败 (${attempt + 1}/${MAX_RETRIES})，${delay / 1000} 秒后重试: ${lastError.message}`)
        await new Promise(resolve => setTimeout(resolve, delay))
      }
    }
    throw lastError
  }

  /** 判断是否为可重试的错误（限流、服务端临时错误） */
  private isRetryableError(error: Error): boolean {
    const msg = error.message
    // 429 限流
    if (msg.includes('429')) return true
    // 服务端错误 5xx
    if (/5\d{2}/.test(msg) && (msg.includes('API 错误') || msg.includes('API业务错误'))) return true
    // 智谱特有的限流错误码
    if (msg.includes('访问量过大')) return true
    if (msg.includes('rate limit') || msg.includes('Rate limit')) return true
    return false
  }

  private async doChat(messages: ChatMessage[]): Promise<string> {
    switch (this.config.provider) {
      case 'openai':
        return this.openaiChat(messages)
      case 'claude':
        return this.claudeChat(messages)
      case 'zhipu':
        return this.zhipuChat(messages)
      case 'custom':
        return this.openaiChat(messages)
      default:
        throw new Error(`不支持的 AI 提供商: ${this.config.provider}`)
    }
  }

  private async openaiChat(messages: ChatMessage[]): Promise<string> {
    const baseUrl = this.config.baseUrl || 'https://api.openai.com/v1'
    const model = this.config.model || 'gpt-4o'

    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.config.apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages,
        temperature: 0.1,
        response_format: { type: 'json_object' },
      }),
    })

    if (!response.ok) {
      const error = await response.text()
      throw new Error(`OpenAI API 错误: ${response.status} - ${error}`)
    }

    const data = await response.json()
    const content = data?.choices?.[0]?.message?.content
    if (!content) {
      throw new Error(`OpenAI API 返回格式异常: ${JSON.stringify(data).slice(0, 200)}`)
    }
    return content
  }

  private async claudeChat(messages: ChatMessage[]): Promise<string> {
    const baseUrl = this.config.baseUrl || 'https://api.anthropic.com/v1'
    const model = this.config.model || 'claude-sonnet-4-20250514'

    const systemMessage = messages.find(m => m.role === 'system')?.content || ''
    const chatMessages = messages.filter(m => m.role !== 'system')

    const response = await fetch(`${baseUrl}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': this.config.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model,
        max_tokens: 4096,
        system: systemMessage,
        messages: chatMessages,
      }),
    })

    if (!response.ok) {
      const error = await response.text()
      throw new Error(`Claude API 错误: ${response.status} - ${error}`)
    }

    const data = await response.json()
    const content = data?.content?.[0]?.text
    if (!content) {
      throw new Error(`Claude API 返回格式异常: ${JSON.stringify(data).slice(0, 200)}`)
    }
    return content
  }

  /** 智谱 AI（GLM 系列），API 兼容 OpenAI 格式 */
  private async zhipuChat(messages: ChatMessage[]): Promise<string> {
    const baseUrl = this.config.baseUrl || 'https://open.bigmodel.cn/api/paas/v4'
    const model = this.config.model || 'glm-4-flash'

    // 智谱 API Key 格式为 {id}.{secret}，需要生成 JWT Token
    const token = await generateZhipuToken(this.config.apiKey)

    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
      body: JSON.stringify({
        model,
        messages,
        temperature: 0.1,
      }),
    })

    if (!response.ok) {
      const errorText = await response.text()
      throw new Error(`智谱 AI API 错误: ${response.status} - ${errorText}`)
    }

    const data = await response.json()

    // 智谱可能在 200 响应体中返回业务错误
    if (data.error) {
      throw new Error(`智谱 AI API 业务错误: ${data.error.message || JSON.stringify(data.error)}`)
    }
    if (data.code && data.code !== 200) {
      throw new Error(`智谱 AI API 错误[${data.code}]: ${data.msg || data.message || JSON.stringify(data).slice(0, 200)}`)
    }

    const content = data?.choices?.[0]?.message?.content
    if (!content) {
      throw new Error(`智谱 AI API 返回格式异常: ${JSON.stringify(data).slice(0, 200)}`)
    }
    return content
  }

  /** 分析页面是否包含外链提交入口 */
  async analyzePageForSubmission(pageStructure: {
    forms: Array<{ action: string; method: string; fields: Array<{ name: string; type: string; label: string; placeholder: string; required: boolean; options?: string[] }>; context: string }>
    links: Array<{ text: string; href: string }>
    pageTitle: string
    url: string
  }): Promise<{
    found: boolean
    type: 'form' | 'link' | 'none'
    linkUrl?: string
    formIndex?: number
    description: string
  }> {
    const prompt = `你是一个专业的网页分析助手。请分析以下页面结构，判断该页面是否包含"外链提交"或"友情链接提交"或"网站收录提交"入口。

分析以下页面信息：
URL: ${pageStructure.url}
页面标题: ${pageStructure.pageTitle}

页面中的表单:
${JSON.stringify(pageStructure.forms, null, 2)}

页面中的链接:
${JSON.stringify(pageStructure.links, null, 2)}

请判断该页面是否有外链提交入口。注意区分：
- 外链提交入口可能是一个包含 URL、网站名称、描述等字段的表单
- 也可能是指向"提交链接"、"申请友链"、"网站收录"等页面的链接
- 不要将搜索框、登录表单、评论框等误判为外链提交入口

请以纯 JSON 格式返回结果（不要包含 markdown 代码块标记）：
{
  "found": true/false,
  "type": "form" 或 "link" 或 "none",
  "linkUrl": "如果是链接类型，给出完整的链接 URL",
  "formIndex": 如果是表单类型，给出表单在列表中的索引（从0开始）,
  "description": "简要描述你的判断依据"
}`

    const result = await this.chat([
      { role: 'system', content: '你是一个专业的网页结构分析助手，擅长识别网页中的表单和提交入口。请始终返回纯 JSON 格式，不要使用 markdown 代码块。' },
      { role: 'user', content: prompt },
    ])

    try {
      return JSON.parse(extractJSON(result))
    } catch {
      return { found: false, type: 'none', description: `AI 返回结果解析失败，原始内容: ${result.slice(0, 100)}` }
    }
  }

  /** 智能匹配表单字段与用户数据 */
  async matchFields(
    formFields: Array<{ selector: string; name: string; type: string; label: string; placeholder: string; required: boolean }>,
    templateFields: Array<{ key: string; label: string; value: string; type: string }>,
  ): Promise<Array<{ fieldSelector: string; value: string; confidence: number }>> {
    const prompt = `你是一个智能表单填写助手。请将用户的网站信息匹配到表单字段中。

表单字段:
${JSON.stringify(formFields, null, 2)}

用户填写信息:
${JSON.stringify(templateFields.filter(f => f.value), null, 2)}

请智能匹配每个表单字段应该填入哪个用户信息。返回纯 JSON 格式（不要包含 markdown 代码块标记）：
{
  "mappings": [
    {
      "fieldSelector": "表单字段的 CSS 选择器",
      "value": "应该填入的值",
      "confidence": 0.0-1.0 的置信度
    }
  ]
}

注意：
- 根据 label、name、placeholder、type 等信息进行智能匹配
- 如果某个字段无法匹配，不要包含在结果中
- confidence 低于 0.5 的匹配应排除`

    const result = await this.chat([
      { role: 'system', content: '你是一个智能表单字段匹配助手。请始终返回纯 JSON 格式，不要使用 markdown 代码块。' },
      { role: 'user', content: prompt },
    ])

    try {
      const parsed = JSON.parse(extractJSON(result))
      return parsed.mappings || []
    } catch {
      return []
    }
  }
}
