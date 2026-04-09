import { useState, useEffect } from 'react'
import { AIConfig, AIProvider } from '@/types'

interface SettingsProps {
  config: AIConfig | null
  onSave: (config: AIConfig) => void
}

const PROVIDERS: { value: AIProvider; label: string; defaultBaseUrl: string; defaultModel: string }[] = [
  { value: 'zhipu', label: '智谱 AI', defaultBaseUrl: 'https://open.bigmodel.cn/api/paas/v4', defaultModel: 'glm-4-flash' },
  { value: 'openai', label: 'OpenAI', defaultBaseUrl: 'https://api.openai.com/v1', defaultModel: 'gpt-4o' },
  { value: 'claude', label: 'Claude', defaultBaseUrl: 'https://api.anthropic.com/v1', defaultModel: 'claude-sonnet-4-20250514' },
  { value: 'custom', label: '自定义', defaultBaseUrl: '', defaultModel: '' },
]

export default function Settings({ config, onSave }: SettingsProps) {
  const [provider, setProvider] = useState<AIProvider>(config?.provider || 'zhipu')
  const [apiKey, setApiKey] = useState(config?.apiKey || '')
  const [baseUrl, setBaseUrl] = useState(config?.baseUrl || '')
  const [model, setModel] = useState(config?.model || '')
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    if (config) {
      setProvider(config.provider)
      setApiKey(config.apiKey)
      setBaseUrl(config.baseUrl || '')
      setModel(config.model || '')
    }
  }, [config])

  const handleProviderChange = (p: AIProvider) => {
    setProvider(p)
    const info = PROVIDERS.find(x => x.value === p)
    if (info) {
      setBaseUrl(prev => prev || info.defaultBaseUrl)
      setModel(prev => prev || info.defaultModel)
    }
  }

  const handleSave = () => {
    const newConfig: AIConfig = {
      provider,
      apiKey,
      baseUrl: baseUrl || undefined,
      model: model || undefined,
    }
    onSave(newConfig)
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
  }

  return (
    <div className="p-4 space-y-4">
      <h2 className="text-sm font-medium">AI 模型配置</h2>

      <div className="space-y-3">
        <div>
          <label className="block text-xs text-gray-500 mb-1">模型提供商</label>
          <select
            value={provider}
            onChange={e => handleProviderChange(e.target.value as AIProvider)}
            className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white"
          >
            {PROVIDERS.map(p => (
              <option key={p.value} value={p.value}>{p.label}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs text-gray-500 mb-1">API Key</label>
          <input
            type="password"
            value={apiKey}
            onChange={e => setApiKey(e.target.value)}
            placeholder="sk-..."
            className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm"
          />
        </div>

        <div>
          <label className="block text-xs text-gray-500 mb-1">API Base URL（可选）</label>
          <input
            type="text"
            value={baseUrl}
            onChange={e => setBaseUrl(e.target.value)}
            placeholder="https://api.openai.com/v1"
            className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm"
          />
        </div>

        <div>
          <label className="block text-xs text-gray-500 mb-1">模型名称（可选）</label>
          <input
            type="text"
            value={model}
            onChange={e => setModel(e.target.value)}
            placeholder="gpt-4o"
            className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm"
          />
        </div>

        <button
          onClick={handleSave}
          className="w-full py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors"
        >
          {saved ? '已保存 ✓' : '保存配置'}
        </button>
      </div>

      <div className="border-t border-gray-200 pt-4">
        <h3 className="text-sm font-medium mb-2">使用说明</h3>
        <ol className="text-xs text-gray-500 space-y-1 list-decimal list-inside">
          <li>选择 AI 模型提供商并填写 API Key</li>
          <li>在「模板」页创建外链提交信息模板</li>
          <li>打开目标网站，点击「扫描外链」查看外链情况</li>
          <li>点击「检测提交入口」自动查找提交表单</li>
          <li>点击「自动填写 + 提交」完成全自动提交</li>
        </ol>
      </div>
    </div>
  )
}
