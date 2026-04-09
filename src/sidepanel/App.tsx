import { useState, useEffect, useCallback, useRef } from 'react'
import { LinkScanResult, SubmissionEntryResult, SubmissionTemplate, SubmissionTask, AIConfig, ExtensionMessage } from '@/types'
import Header from './components/Header'
import LinkList from './components/LinkList'
import ActionBar from './components/ActionBar'
import FormPreview from './components/FormPreview'
import TemplateManager from './components/TemplateManager'
import TaskQueue from './components/TaskQueue'
import Settings from './components/Settings'
import OperationLog from './components/OperationLog'

type TabKey = 'scanner' | 'tasks' | 'templates' | 'settings'

interface LogEntry {
  id: string
  time: string
  message: string
  type: 'info' | 'success' | 'error'
}

/** 通过 Background 转发消息到 Content Script，可指定 tabId */
async function sendToContentScript<T = unknown>(message: ExtensionMessage, tabId?: number): Promise<{ success: boolean; data?: T; error?: string }> {
  return chrome.runtime.sendMessage({
    type: 'FORWARD_TO_CONTENT',
    payload: { message, tabId },
  })
}

const MAX_RETRY = 3
const RETRY_DELAY_MS = 2000

/** 通用重试包装：对异步操作进行最多 maxRetries 次重试 */
async function retry<T>(
  fn: () => Promise<T>,
  opts: {
    maxRetries?: number
    delayMs?: number
    /** 返回 true 表示该结果需要重试（如 success=false） */
    shouldRetry?: (result: T) => boolean
    /** 检查是否已取消 */
    isCancelled?: () => boolean
    /** 日志回调 */
    onRetry?: (attempt: number, reason: string) => void
  } = {},
): Promise<T> {
  const { maxRetries = MAX_RETRY, delayMs = RETRY_DELAY_MS, shouldRetry, isCancelled, onRetry } = opts
  let lastResult: T
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (isCancelled?.()) return lastResult!
    try {
      lastResult = await fn()
      if (attempt < maxRetries && shouldRetry?.(lastResult)) {
        const reason = String((lastResult as { error?: string })?.error || '未知错误')
        onRetry?.(attempt + 1, reason)
        await new Promise(r => setTimeout(r, delayMs * (attempt + 1)))
        continue
      }
      return lastResult
    } catch (error) {
      if (attempt >= maxRetries || isCancelled?.()) throw error
      onRetry?.(attempt + 1, String(error))
      await new Promise(r => setTimeout(r, delayMs * (attempt + 1)))
    }
  }
  return lastResult!
}

function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('scanner')
  const [scanResult, setScanResult] = useState<LinkScanResult | null>(null)
  const [submissionResult, setSubmissionResult] = useState<SubmissionEntryResult | null>(null)
  const [isScanning, setIsScanning] = useState(false)
  const [isDetecting, setIsDetecting] = useState(false)
  const [isFilling, setIsFilling] = useState(false)
  const [currentUrl, setCurrentUrl] = useState('')
  const [logs, setLogs] = useState<LogEntry[]>([])
  const [aiConfig, setAiConfig] = useState<AIConfig | null>(null)
  const [autoFillEnabled, setAutoFillEnabled] = useState(false)
  const autoFillRef = useRef(autoFillEnabled)
  autoFillRef.current = autoFillEnabled

  // 等待用户完成 CAPTCHA 验证的状态
  const [waitingForCaptcha, setWaitingForCaptcha] = useState(false)
  const [captchaTypes, setCaptchaTypes] = useState<string[]>([])
  // 缓存待提交的表单选择器
  const pendingFormRef = useRef<string | null>(null)

  // 取消标志
  const cancelledRef = useRef(false)

  // 任务队列
  const [tasks, setTasks] = useState<SubmissionTask[]>([])
  const [autoExecuteEnabled, setAutoExecuteEnabled] = useState(false)
  const autoExecuteRef = useRef(autoExecuteEnabled)
  autoExecuteRef.current = autoExecuteEnabled

  // 防抖锁：防止多个流程同时跑
  const runningRef = useRef(false)

  // 锁定的 tabId：流程开始时绑定，中途切换标签不影响
  const lockedTabIdRef = useRef<number | null>(null)

  // 当前标签页的 tabId（用于切换检测）
  const prevTabIdRef = useRef<number | null>(null)

  const addLog = useCallback((message: string, type: LogEntry['type'] = 'info') => {
    const entry: LogEntry = {
      id: Date.now().toString(),
      time: new Date().toLocaleTimeString(),
      message,
      type,
    }
    setLogs(prev => [entry, ...prev].slice(0, 50))
  }, [])

  // 获取当前标签页信息（轮询更新）+ 检测标签切换
  useEffect(() => {
    const updateUrl = () => {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        const tab = tabs[0]
        if (tab?.url) {
          setCurrentUrl(tab.url)
        }
        // 检测标签切换
        if (tab?.id && tab.id !== prevTabIdRef.current) {
          // 标签已切换，清除上一次的扫描结果（避免脏数据）
          if (prevTabIdRef.current !== null && !runningRef.current) {
            setScanResult(null)
            setSubmissionResult(null)
          }
          prevTabIdRef.current = tab.id
        }
      })
    }
    updateUrl()
    const timer = setInterval(updateUrl, 1500)
    return () => clearInterval(timer)
  }, [])

  // 加载 AI 配置 + 开关状态 + 任务列表
  useEffect(() => {
    chrome.storage.local.get(['aiConfig', 'autoFillEnabled', 'tasks', 'autoExecuteEnabled'], (result) => {
      if (result.aiConfig) setAiConfig(result.aiConfig)
      if (typeof result.autoFillEnabled === 'boolean') setAutoFillEnabled(result.autoFillEnabled)
      if (result.tasks) setTasks(result.tasks)
      if (typeof result.autoExecuteEnabled === 'boolean') setAutoExecuteEnabled(result.autoExecuteEnabled)
    })
  }, [])

  // 取消操作
  const handleCancel = useCallback(() => {
    cancelledRef.current = true
    setIsScanning(false)
    setIsDetecting(false)
    setIsFilling(false)
    setWaitingForCaptcha(false)
    runningRef.current = false
    pendingFormRef.current = null
    addLog('操作已取消', 'info')
  }, [addLog])

  // 是否正在执行任何操作
  const isBusy = isScanning || isDetecting || isFilling

  // 开关切换
  const handleToggleAutoFill = useCallback((enabled: boolean) => {
    setAutoFillEnabled(enabled)
    chrome.storage.local.set({ autoFillEnabled: enabled })
    addLog(enabled ? '已开启外链自动填写' : '已关闭外链自动填写', 'info')
  }, [addLog])

  // 获取匹配的模板（优先使用用户选中的模板）
  const getMatchedTemplate = useCallback(async (): Promise<SubmissionTemplate | null> => {
    const result = await new Promise<{ templates: SubmissionTemplate[]; selectedId: string | null }>((resolve) => {
      chrome.storage.local.get(['templates', 'selectedTemplateId'], (r) => {
        resolve({
          templates: r.templates || [],
          selectedId: r.selectedTemplateId || null,
        })
      })
    })
    const { templates, selectedId } = result

    if (templates.length === 0) return null

    // 优先使用选中的模板
    if (selectedId) {
      const selected = templates.find(t => t.id === selectedId)
      if (selected) return selected
    }

    // 没有选中或选中的已不存在，按域名匹配
    const domain = currentUrl ? (() => { try { return new URL(currentUrl).hostname } catch { return '' } })() : ''
    return templates.find(t => t.targetDomain === domain)
      || templates.find(t => t.targetDomain === '*')
      || templates[0]
      || null
  }, [currentUrl])

  // 检查模板是否有有效数据
  const templateHasData = useCallback((template: SubmissionTemplate): boolean => {
    return template.fields.some(f => f.value.trim() !== '')
  }, [])

  // 自动填写核心逻辑（填写 → 检测 CAPTCHA → 按需提交）
  const executeAutoFill = useCallback(async (form: SubmissionEntryResult['form']) => {
    if (!form) return
    setIsFilling(true)
    setWaitingForCaptcha(false)
    addLog('自动填写已触发...')
    try {
      const matchedTemplate = await getMatchedTemplate()
      if (cancelledRef.current) return
      if (!matchedTemplate || !templateHasData(matchedTemplate)) {
        addLog('模板中没有有效数据，跳过自动填写', 'info')
        return
      }

      // AI 字段匹配（带重试）
      const matchResponse = await retry(
        () => chrome.runtime.sendMessage({
          type: 'AI_MATCH_FIELDS',
          payload: {
            formFields: form.fields,
            templateFields: matchedTemplate.fields,
          },
        }) as Promise<{ success: boolean; data?: unknown; error?: string }>,
        {
          shouldRetry: r => !r.success,
          isCancelled: () => cancelledRef.current,
          onRetry: (n, reason) => addLog(`AI 字段匹配失败，第 ${n} 次重试... (${reason})`, 'info'),
        },
      )

      if (cancelledRef.current) return
      if (!matchResponse?.success) {
        addLog(`AI 字段匹配失败: ${matchResponse?.error}`, 'error')
        return
      }

      // 步骤 1：只填写，不提交（带重试）
      const fillResponse = await retry(
        () => sendToContentScript({
          type: 'AUTO_FILL',
          payload: {
            formSelector: form.selector,
            mappings: matchResponse.data,
          },
        }, lockedTabIdRef.current ?? undefined),
        {
          shouldRetry: r => !r.success,
          isCancelled: () => cancelledRef.current,
          onRetry: (n, reason) => addLog(`表单填写失败，第 ${n} 次重试... (${reason})`, 'info'),
        },
      )

      if (cancelledRef.current) return
      if (!fillResponse?.success) {
        addLog(`表单填写失败: ${fillResponse?.error}`, 'error')
        return
      }

      addLog(`表单已填写完成（${fillResponse.data?.filledFields || 0} 个字段）`, 'success')

      // 步骤 2：检测 CAPTCHA
      const captchaResponse = await sendToContentScript<{
        hasCaptcha: boolean; types: string[]
      }>({
        type: 'CHECK_CAPTCHA',
        payload: { formSelector: form.selector },
      }, lockedTabIdRef.current ?? undefined)

      if (cancelledRef.current) return
      if (captchaResponse?.success && captchaResponse.data?.hasCaptcha) {
        const types = captchaResponse.data.types
        setCaptchaTypes(types)
        setWaitingForCaptcha(true)
        pendingFormRef.current = form.selector
        addLog(`检测到人机验证: ${types.join(', ')}，请在页面中完成验证后点击"继续提交"`, 'info')
        return // 暂停，等待用户操作
      }

      // 步骤 3：无 CAPTCHA，直接提交（带重试）
      const submitResponse = await retry(
        () => sendToContentScript({
          type: 'SUBMIT_FORM',
          payload: { formSelector: form.selector },
        }, lockedTabIdRef.current ?? undefined),
        {
          shouldRetry: r => !r.success,
          isCancelled: () => cancelledRef.current,
          onRetry: (n, reason) => addLog(`表单提交失败，第 ${n} 次重试... (${reason})`, 'info'),
        },
      )

      if (cancelledRef.current) return
      if (submitResponse?.success) {
        addLog('表单已自动提交！', 'success')
      } else {
        addLog(`自动提交失败: ${submitResponse?.error}`, 'error')
      }
    } catch (error) {
      if (!cancelledRef.current) {
        addLog(`自动填写失败: ${error}`, 'error')
      }
    } finally {
      setIsFilling(false)
    }
  }, [addLog, getMatchedTemplate, templateHasData])

  // 扫描外链
  const handleScanLinks = useCallback(async () => {
    setIsScanning(true)
    cancelledRef.current = false
    // 锁定当前 tabId
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
    const tabId = tab?.id
    if (!tabId) { setIsScanning(false); return }
    lockedTabIdRef.current = tabId

    addLog('开始扫描外链...')
    try {
      const response = await sendToContentScript<LinkScanResult>({ type: 'SCAN_LINKS' }, tabId)
      if (cancelledRef.current) return
      if (response?.success) {
        setScanResult(response.data!)
        addLog(`扫描完成，发现 ${response.data!.totalCount} 个外链`, 'success')
      } else {
        addLog(`扫描失败: ${response?.error}`, 'error')
      }
    } catch (error) {
      if (!cancelledRef.current) {
        addLog(`扫描失败: ${error}`, 'error')
      }
    } finally {
      setIsScanning(false)
    }
  }, [addLog])

  // 检测提交入口（含自动二次检测的完整流程）
  const handleDetectEntry = useCallback(async () => {
    // 防抖锁
    if (runningRef.current) {
      addLog('上一个流程仍在执行中，请稍候...', 'info')
      return
    }
    // 锁定当前 tabId
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
    const tabId = tab?.id
    if (!tabId) { addLog('找不到当前标签页', 'error'); return }
    lockedTabIdRef.current = tabId

    cancelledRef.current = false
    runningRef.current = true
    setIsDetecting(true)
    setSubmissionResult(null)
    addLog('正在检测外链提交入口...')
    try {
      const result = await detectOnCurrentPage(currentUrl)
      if (cancelledRef.current) return
      if (!result) return // 检测失败

      setSubmissionResult(result)

      if (!result.found) {
        addLog('未发现外链提交入口', 'info')
        return
      }

      addLog(`发现提交入口: ${result.description}`, 'success')

      // 情况 1：直接找到表单
      if (result.type === 'form' && result.form) {
        if (autoFillRef.current) {
          if (cancelledRef.current) return
          const matchedTemplate = await getMatchedTemplate()
          if (cancelledRef.current) return
          if (matchedTemplate && templateHasData(matchedTemplate)) {
            await executeAutoFill(result.form)
          } else {
            addLog('自动填写已开启，但未找到有效模板数据', 'info')
          }
        }
        return
      }

      // 情况 2：找到链接入口 → 跳转后在新页面继续检测
      if (result.type === 'link' && result.linkUrl) {
        if (!autoFillRef.current) {
          await sendToContentScript({ type: 'NAVIGATE_TO', payload: { url: result.linkUrl } }, lockedTabIdRef.current ?? undefined)
          addLog(`已跳转到 ${result.linkUrl}，请手动点击检测`, 'info')
          return
        }

        addLog(`发现链接入口，正在跳转到 ${result.linkUrl}...`, 'info')
        await sendToContentScript({ type: 'NAVIGATE_TO', payload: { url: result.linkUrl } }, lockedTabIdRef.current ?? undefined)

        if (cancelledRef.current) return
        addLog('等待新页面加载...', 'info')
        const pageReady = await waitForNewPage(5000)
        if (cancelledRef.current) return
        if (!pageReady) {
          addLog('新页面加载超时，请刷新后手动检测', 'error')
          return
        }

        // 更新 URL
        await updateCurrentUrl()

        if (cancelledRef.current) return
        addLog('新页面已就绪，开始检测提交表单...', 'info')
        const newResult = await detectOnCurrentPage(result.linkUrl)
        if (cancelledRef.current) return
        if (!newResult) return

        setSubmissionResult(newResult)

        if (newResult.found && newResult.type === 'form' && newResult.form) {
          addLog('在新页面发现提交表单！', 'success')
          if (cancelledRef.current) return
          await executeAutoFill(newResult.form)
        } else if (newResult.found && newResult.type === 'link' && newResult.linkUrl) {
          addLog('新页面仍然是链接类型入口，请手动操作避免循环', 'info')
        } else {
          addLog('新页面未检测到提交表单。可能页面需要登录或使用了动态加载', 'info')
          addLog('提示：你可以在该页面手动点击检测提交入口再试', 'info')
        }
      }
    } catch (error) {
      if (!cancelledRef.current) {
        addLog(`检测失败: ${error}`, 'error')
      }
    } finally {
      setIsDetecting(false)
      runningRef.current = false
    }
  }, [addLog, currentUrl, getMatchedTemplate, templateHasData, executeAutoFill])

  /** 在当前页面执行一次 AI 检测（含重试） */
  async function detectOnCurrentPage(url: string): Promise<SubmissionEntryResult | null> {
    // 步骤 1：提取页面信息（带重试）
    const pageInfo = await retry(
      () => sendToContentScript<{ forms: Array<{ selector: string; action: string; method: string; fields: Array<{ selector: string; name: string; type: string; label: string; placeholder: string; required: boolean }>; context: string }>; links: Array<{ text: string; href: string }>; pageTitle: string; url: string }>({ type: 'AI_ANALYZE_PAGE' }, lockedTabIdRef.current ?? undefined),
      {
        shouldRetry: r => !r.success,
        isCancelled: () => cancelledRef.current,
        onRetry: (n, reason) => addLog(`页面信息提取失败，第 ${n} 次重试... (${reason})`, 'info'),
      },
    )

    if (cancelledRef.current) return null
    if (!pageInfo?.success) {
      addLog(`页面信息提取失败: ${pageInfo?.error}`, 'error')
      return null
    }

    addLog(`提取到 ${pageInfo.data?.forms?.length || 0} 个表单，${pageInfo.data?.links?.length || 0} 个相关链接，正在 AI 分析...`, 'info')

    // 步骤 2：AI 分析（带重试，AI 层已有重试，这里额外兜底）
    const response = await retry(
      () => chrome.runtime.sendMessage({
        type: 'AI_ANALYZE_PAGE',
        payload: { pageInfo: pageInfo.data, url },
      }) as Promise<{ success: boolean; data?: unknown; error?: string }>,
      {
        shouldRetry: r => !r.success,
        isCancelled: () => cancelledRef.current,
        onRetry: (n, reason) => addLog(`AI 分析失败，第 ${n} 次重试... (${reason})`, 'info'),
      },
    )

    if (cancelledRef.current) return null
    if (!response?.success) {
      addLog(`AI 分析失败: ${response?.error}`, 'error')
      return null
    }

    const result = response.data as SubmissionEntryResult

    // 如果 AI 判断为表单类型并返回了 formIndex，从 pageInfo 中组装完整 form 对象
    if (result.type === 'form' && !result.form && pageInfo.data?.forms) {
      const formIndex = (result as { formIndex?: number }).formIndex
      if (formIndex !== undefined && pageInfo.data.forms[formIndex]) {
        const rawForm = pageInfo.data.forms[formIndex]
        result.form = {
          selector: rawForm.selector,
          fields: rawForm.fields,
          action: rawForm.action,
          context: rawForm.context,
        }
      }
    }

    return result
  }

  /** 等待新页面 Content Script 就绪 */
  async function waitForNewPage(maxWaitMs: number): Promise<boolean> {
    const start = Date.now()
    await new Promise(resolve => setTimeout(resolve, Math.min(3000, maxWaitMs)))

    while (Date.now() - start < maxWaitMs) {
      if (cancelledRef.current) return false
      try {
        const resp = await sendToContentScript({ type: 'SCAN_LINKS' }, lockedTabIdRef.current ?? undefined)
        if (resp?.success) return true
      } catch { /* 还没好 */ }
      await new Promise(resolve => setTimeout(resolve, 1500))
    }
    return false
  }

  /** 更新当前 URL（优先使用锁定的 tabId） */
  async function updateCurrentUrl() {
    return new Promise<void>((resolve) => {
      const tid = lockedTabIdRef.current
      if (tid) {
        chrome.tabs.get(tid, (tab) => {
          if (tab?.url) setCurrentUrl(tab.url)
          resolve()
        })
      } else {
        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
          if (tabs[0]?.url) setCurrentUrl(tabs[0].url)
          resolve()
        })
      }
    })
  }

  // 手动自动填写
  const handleAutoFill = useCallback(async () => {
    if (!submissionResult?.form) {
      addLog('没有可填写的表单', 'error')
      return
    }
    await executeAutoFill(submissionResult.form)
  }, [submissionResult, executeAutoFill])

  // 继续提交（CAPTCHA 验证完成后）
  const handleContinueSubmit = useCallback(async () => {
    const formSelector = pendingFormRef.current
    if (!formSelector) {
      addLog('没有待提交的表单', 'error')
      return
    }
    setWaitingForCaptcha(false)
    setIsFilling(true)
    addLog('正在提交表单...')
    try {
      const submitResponse = await sendToContentScript({
        type: 'SUBMIT_FORM',
        payload: { formSelector },
      }, lockedTabIdRef.current ?? undefined)

      if (submitResponse?.success) {
        addLog('表单已提交！', 'success')
      } else {
        addLog(`提交失败: ${submitResponse?.error}`, 'error')
      }
    } catch (error) {
      addLog(`提交失败: ${error}`, 'error')
    } finally {
      setIsFilling(false)
      pendingFormRef.current = null
    }
  }, [addLog])

  // 一键填充（只填写，不提交，供用户手动介入）
  const handleQuickFill = useCallback(async () => {
    if (!submissionResult?.form) {
      addLog('没有可填写的表单', 'error')
      return
    }
    setIsFilling(true)
    setWaitingForCaptcha(false)
    cancelledRef.current = false
    addLog('一键填充已触发...')
    try {
      const matchedTemplate = await getMatchedTemplate()
      if (!matchedTemplate || !templateHasData(matchedTemplate)) {
        addLog('模板中没有有效数据，请先填写模板', 'info')
        return
      }

      // AI 字段匹配（带重试）
      const matchResponse = await retry(
        () => chrome.runtime.sendMessage({
          type: 'AI_MATCH_FIELDS',
          payload: {
            formFields: submissionResult.form.fields,
            templateFields: matchedTemplate.fields,
          },
        }) as Promise<{ success: boolean; data?: unknown; error?: string }>,
        {
          shouldRetry: r => !r.success,
          isCancelled: () => cancelledRef.current,
          onRetry: (n, reason) => addLog(`AI 字段匹配失败，第 ${n} 次重试... (${reason})`, 'info'),
        },
      )

      if (cancelledRef.current) return
      if (!matchResponse?.success) {
        addLog(`AI 字段匹配失败: ${matchResponse?.error}`, 'error')
        return
      }

      // 填写表单（带重试）
      const fillResponse = await retry(
        () => sendToContentScript({
          type: 'AUTO_FILL',
          payload: {
            formSelector: submissionResult.form.selector,
            mappings: matchResponse.data,
          },
        }, lockedTabIdRef.current ?? undefined),
        {
          shouldRetry: r => !r.success,
          isCancelled: () => cancelledRef.current,
          onRetry: (n, reason) => addLog(`表单填写失败，第 ${n} 次重试... (${reason})`, 'info'),
        },
      )

      if (cancelledRef.current) return
      if (fillResponse?.success) {
        addLog(`一键填充完成（${fillResponse.data?.filledFields || 0} 个字段），请检查后手动提交`, 'success')
      } else {
        addLog(`填充失败: ${fillResponse?.error}`, 'error')
      }
    } catch (error) {
      if (!cancelledRef.current) {
        addLog(`一键填充失败: ${error}`, 'error')
      }
    } finally {
      setIsFilling(false)
    }
  }, [submissionResult, addLog, getMatchedTemplate, templateHasData])

  // 保存 AI 配置
  const handleSaveAIConfig = useCallback((config: AIConfig) => {
    chrome.storage.local.set({ aiConfig: config })
    setAiConfig(config)
    addLog('AI 配置已保存', 'success')
  }, [addLog])

  // ========== 任务队列逻辑 ==========

  /** 持久化任务列表到 storage */
  const saveTasks = useCallback((updated: SubmissionTask[]) => {
    setTasks(updated)
    chrome.storage.local.set({ tasks: updated })
  }, [])

  /** 导入外链地址为待处理任务 */
  const handleImportTasks = useCallback((urls: string[]) => {
    const now = Date.now()
    const newTasks: SubmissionTask[] = urls.map((url, i) => ({
      id: `${now}-${i}`,
      url,
      status: 'pending' as const,
      createdAt: now + i,
      updatedAt: now + i,
    }))
    saveTasks([...tasks, ...newTasks])
    addLog(`已导入 ${newTasks.length} 个任务`, 'success')
  }, [tasks, saveTasks, addLog])

  /** 更新单个任务 */
  const updateTask = useCallback((taskId: string, patch: Partial<SubmissionTask>) => {
    const updated = tasks.map(t =>
      t.id === taskId ? { ...t, ...patch, updatedAt: Date.now() } : t
    )
    saveTasks(updated)
    return updated
  }, [tasks, saveTasks])

  /** 删除任务 */
  const handleDeleteTask = useCallback((taskId: string) => {
    saveTasks(tasks.filter(t => t.id !== taskId))
  }, [tasks, saveTasks])

  /** 清除已完成/失败的任务 */
  const handleClearCompleted = useCallback(() => {
    saveTasks(tasks.filter(t => t.status === 'pending' || t.status === 'processing'))
  }, [tasks, saveTasks])

  /** 执行单个任务 */
  const handleExecuteTask = useCallback(async (taskId: string) => {
    if (runningRef.current) {
      addLog('上一个流程仍在执行中，请稍候...', 'info')
      return
    }

    const task = tasks.find(t => t.id === taskId)
    if (!task) return

    // 锁定 tabId
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
    const tabId = tab?.id
    if (!tabId) { addLog('找不到当前标签页', 'error'); return }
    lockedTabIdRef.current = tabId

    cancelledRef.current = false
    runningRef.current = true
    updateTask(taskId, { status: 'processing' })
    addLog(`开始执行任务: ${task.url}`, 'info')

    try {
      // 跳转到目标 URL
      await chrome.tabs.update(tabId, { url: task.url })
      addLog('等待页面加载...', 'info')

      // 等待页面就绪
      const pageReady = await waitForNewPage(10000)
      if (cancelledRef.current) {
        updateTask(taskId, { status: 'failed', result: '已取消' })
        return
      }
      if (!pageReady) {
        updateTask(taskId, { status: 'failed', result: '页面加载超时' })
        addLog(`任务失败: 页面加载超时 - ${task.url}`, 'error')
        return
      }

      // 更新当前 URL
      await updateCurrentUrl()

      // 更新锁定的 tabId（页面跳转后 tabId 不变，但 content script 需要重新注入）
      lockedTabIdRef.current = tabId

      // 执行检测+提交流程
      setCurrentUrl(task.url)
      const detectResult = await detectOnCurrentPage(task.url)
      if (cancelledRef.current) {
        updateTask(taskId, { status: 'failed', result: '已取消' })
        return
      }

      if (!detectResult || !detectResult.found) {
        updateTask(taskId, { status: 'failed', result: detectResult?.description || '未发现提交入口' })
        addLog(`任务失败: 未发现提交入口 - ${task.url}`, 'error')
        return
      }

      if (detectResult.type === 'form' && detectResult.form) {
        // 直接填写并提交
        const matchedTemplate = await getMatchedTemplate()
        if (!matchedTemplate || !templateHasData(matchedTemplate)) {
          updateTask(taskId, { status: 'failed', result: '未找到有效模板数据' })
          addLog(`任务失败: 无有效模板 - ${task.url}`, 'error')
          return
        }

        // AI 字段匹配
        const matchResponse = await retry(
          () => chrome.runtime.sendMessage({
            type: 'AI_MATCH_FIELDS',
            payload: { formFields: detectResult.form!.fields, templateFields: matchedTemplate.fields },
          }) as Promise<{ success: boolean; data?: unknown; error?: string }>,
          {
            shouldRetry: r => !r.success,
            isCancelled: () => cancelledRef.current,
            onRetry: (n, reason) => addLog(`AI 匹配失败，第 ${n} 次重试... (${reason})`, 'info'),
          },
        )
        if (cancelledRef.current) { updateTask(taskId, { status: 'failed', result: '已取消' }); return }
        if (!matchResponse?.success) {
          updateTask(taskId, { status: 'failed', result: `AI 匹配失败: ${matchResponse?.error}` })
          return
        }

        // 填写
        const fillResponse = await retry(
          () => sendToContentScript({
            type: 'AUTO_FILL',
            payload: { formSelector: detectResult.form!.selector, mappings: matchResponse.data },
          }, tabId),
          {
            shouldRetry: r => !r.success,
            isCancelled: () => cancelledRef.current,
            onRetry: (n, reason) => addLog(`填写失败，第 ${n} 次重试... (${reason})`, 'info'),
          },
        )
        if (cancelledRef.current) { updateTask(taskId, { status: 'failed', result: '已取消' }); return }
        if (!fillResponse?.success) {
          updateTask(taskId, { status: 'failed', result: `填写失败: ${fillResponse?.error}` })
          return
        }

        // 检测 CAPTCHA
        const captchaResp = await sendToContentScript<{ hasCaptcha: boolean; types: string[] }>({
          type: 'CHECK_CAPTCHA',
          payload: { formSelector: detectResult.form!.selector },
        }, tabId)
        if (captchaResp?.success && captchaResp.data?.hasCaptcha) {
          updateTask(taskId, { status: 'failed', result: `检测到人机验证: ${captchaResp.data.types.join(', ')}，需手动处理` })
          addLog(`任务暂停: 检测到人机验证 - ${task.url}`, 'info')
          return
        }

        // 提交
        const submitResponse = await retry(
          () => sendToContentScript({
            type: 'SUBMIT_FORM',
            payload: { formSelector: detectResult.form!.selector },
          }, tabId),
          {
            shouldRetry: r => !r.success,
            isCancelled: () => cancelledRef.current,
            onRetry: (n, reason) => addLog(`提交失败，第 ${n} 次重试... (${reason})`, 'info'),
          },
        )
        if (cancelledRef.current) { updateTask(taskId, { status: 'failed', result: '已取消' }); return }
        if (submitResponse?.success) {
          updateTask(taskId, { status: 'completed', result: task.url })
          addLog(`任务完成: ${task.url}`, 'success')
        } else {
          updateTask(taskId, { status: 'failed', result: `提交失败: ${submitResponse?.error}` })
        }
      } else if (detectResult.type === 'link' && detectResult.linkUrl) {
        updateTask(taskId, { status: 'failed', result: `发现链接入口: ${detectResult.linkUrl}，需手动操作` })
        addLog(`任务暂停: 需要手动跳转 - ${task.url}`, 'info')
      } else {
        updateTask(taskId, { status: 'failed', result: '未检测到可提交的表单' })
      }
    } catch (error) {
      updateTask(taskId, { status: 'failed', result: String(error) })
      if (!cancelledRef.current) {
        addLog(`任务执行出错: ${error}`, 'error')
      }
    } finally {
      runningRef.current = false
    }
  }, [tasks, addLog, updateTask, getMatchedTemplate, templateHasData])

  /** 自动执行开关切换 */
  const handleToggleAutoExecute = useCallback((enabled: boolean) => {
    setAutoExecuteEnabled(enabled)
    chrome.storage.local.set({ autoExecuteEnabled: enabled })
    addLog(enabled ? '已开启自动执行任务' : '已关闭自动执行任务', 'info')
  }, [addLog])

  /** 自动执行循环 */
  useEffect(() => {
    if (!autoExecuteEnabled || tasks.length === 0) return

    const pendingTask = tasks.find(t => t.status === 'pending')
    if (!pendingTask) return
    if (runningRef.current) return

    const timer = setTimeout(() => {
      handleExecuteTask(pendingTask.id)
    }, 2000)

    return () => clearTimeout(timer)
  }, [autoExecuteEnabled, tasks, handleExecuteTask])

  const tabs: { key: TabKey; label: string }[] = [
    { key: 'scanner', label: '扫描' },
    { key: 'tasks', label: '任务' },
    { key: 'templates', label: '模板' },
    { key: 'settings', label: '设置' },
  ]

  return (
    <div className="w-[380px] min-h-[500px] bg-gray-50 text-gray-900 flex flex-col">
      <Header currentUrl={currentUrl} />

      <div className="flex border-b border-gray-200 bg-white">
        {tabs.map(tab => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`flex-1 py-2.5 text-sm font-medium transition-colors ${
              activeTab === tab.key
                ? 'text-blue-600 border-b-2 border-blue-600'
                : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto">
        {activeTab === 'scanner' && (
          <div className="p-4 space-y-4">
            <ActionBar
              onScan={handleScanLinks}
              onDetect={handleDetectEntry}
              onAutoFill={handleAutoFill}
              onContinueSubmit={handleContinueSubmit}
              onQuickFill={handleQuickFill}
              onCancel={handleCancel}
              isScanning={isScanning}
              isDetecting={isDetecting}
              isFilling={isFilling}
              isBusy={isBusy}
              hasForm={!!submissionResult?.form}
              autoFillEnabled={autoFillEnabled}
              onToggleAutoFill={handleToggleAutoFill}
              waitingForCaptcha={waitingForCaptcha}
              captchaTypes={captchaTypes}
            />
            {scanResult && <LinkList scanResult={scanResult} />}
            {submissionResult && <FormPreview result={submissionResult} />}
            <OperationLog logs={logs} />
          </div>
        )}
        {activeTab === 'tasks' && (
          <TaskQueue
            tasks={tasks}
            autoExecuteEnabled={autoExecuteEnabled}
            isRunning={runningRef.current}
            onImport={handleImportTasks}
            onExecuteTask={handleExecuteTask}
            onDeleteTask={handleDeleteTask}
            onClearCompleted={handleClearCompleted}
            onToggleAutoExecute={handleToggleAutoExecute}
            onCancel={handleCancel}
          />
        )}
        {activeTab === 'templates' && <TemplateManager currentDomain={currentUrl} />}
        {activeTab === 'settings' && (
          <Settings config={aiConfig} onSave={handleSaveAIConfig} />
        )}
      </div>
    </div>
  )
}

export default App
