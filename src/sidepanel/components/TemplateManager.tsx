import { useState, useEffect, useCallback } from 'react'
import { SubmissionTemplate, TemplateField } from '@/types'

interface TemplateManagerProps {
  currentDomain: string
}

const DEFAULT_FIELDS: TemplateField[] = [
  { key: 'siteName', label: '网站名称', value: '', type: 'text' },
  { key: 'siteUrl', label: '网站 URL', value: '', type: 'url' },
  { key: 'description', label: '网站描述', value: '', type: 'textarea' },
  { key: 'keywords', label: '关键词（逗号分隔）', value: '', type: 'text' },
  { key: 'email', label: '联系邮箱', value: '', type: 'email' },
  { key: 'contactName', label: '联系人', value: '', type: 'text' },
  { key: 'category', label: '网站分类', value: '', type: 'text' },
]

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8)
}

/** 通过 Background 转发消息到 Content Script */
async function sendToContentScript<T = unknown>(message: { type: string; payload?: unknown }): Promise<{ success: boolean; data?: T; error?: string }> {
  return chrome.runtime.sendMessage({
    type: 'FORWARD_TO_CONTENT',
    payload: { message },
  })
}

export default function TemplateManager({ currentDomain }: TemplateManagerProps) {
  const [templates, setTemplates] = useState<SubmissionTemplate[]>([])
  const [editingTemplate, setEditingTemplate] = useState<SubmissionTemplate | null>(null)
  const [isCreating, setIsCreating] = useState(false)
  const [isExtracting, setIsExtracting] = useState(false)
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null)

  const domain = currentDomain ? (() => {
    try { return new URL(currentDomain).hostname } catch { return '' }
  })() : ''

  useEffect(() => {
    chrome.storage.local.get(['templates', 'selectedTemplateId'], (result) => {
      if (result.templates) setTemplates(result.templates)
      if (result.selectedTemplateId) setSelectedTemplateId(result.selectedTemplateId)
    })
  }, [])

  const saveTemplates = useCallback((newTemplates: SubmissionTemplate[]) => {
    setTemplates(newTemplates)
    chrome.storage.local.set({ templates: newTemplates })
  }, [])

  const handleCreate = () => {
    const newTemplate: SubmissionTemplate = {
      id: generateId(),
      name: '新模板',
      targetDomain: domain || '*',
      fields: DEFAULT_FIELDS.map(f => ({ ...f })),
      createdAt: Date.now(),
      updatedAt: Date.now(),
    }
    setEditingTemplate(newTemplate)
    setIsCreating(true)
  }

  const handleSave = () => {
    if (!editingTemplate) return
    const updated = { ...editingTemplate, updatedAt: Date.now() }
    if (isCreating) {
      saveTemplates([...templates, updated])
    } else {
      saveTemplates(templates.map(t => t.id === updated.id ? updated : t))
    }
    setEditingTemplate(null)
    setIsCreating(false)
  }

  const handleDelete = (id: string) => {
    saveTemplates(templates.filter(t => t.id !== id))
    // 如果删除的是选中的模板，清除选中状态
    if (selectedTemplateId === id) {
      setSelectedTemplateId(null)
      chrome.storage.local.set({ selectedTemplateId: null })
    }
  }

  const handleSelectTemplate = (id: string) => {
    const newId = selectedTemplateId === id ? null : id
    setSelectedTemplateId(newId)
    chrome.storage.local.set({ selectedTemplateId: newId })
  }

  const updateField = (key: string, value: string) => {
    if (!editingTemplate) return
    setEditingTemplate({
      ...editingTemplate,
      fields: editingTemplate.fields.map(f => f.key === key ? { ...f, value } : f),
    })
  }

  const updateMeta = (field: 'name' | 'targetDomain', value: string) => {
    if (!editingTemplate) return
    setEditingTemplate({ ...editingTemplate, [field]: value })
  }

  const addCustomField = () => {
    if (!editingTemplate) return
    const newField: TemplateField = {
      key: `custom_${generateId()}`,
      label: '自定义字段',
      value: '',
      type: 'text',
    }
    setEditingTemplate({ ...editingTemplate, fields: [...editingTemplate.fields, newField] })
  }

  const removeField = (key: string) => {
    if (!editingTemplate) return
    setEditingTemplate({
      ...editingTemplate,
      fields: editingTemplate.fields.filter(f => f.key !== key),
    })
  }

  /** 一键提取当前网站信息 */
  const handleExtract = useCallback(async () => {
    if (!editingTemplate) return
    setIsExtracting(true)
    try {
      const response = await sendToContentScript<Record<string, string>>({ type: 'EXTRACT_SITE_INFO' })
      if (response?.success && response.data) {
        const siteInfo = response.data
        // 从实际页面 URL 提取正确的域名
        let actualDomain = ''
        if (siteInfo.siteUrl) {
          try { actualDomain = new URL(siteInfo.siteUrl).hostname } catch { /* 忽略 */ }
        }
        // 将提取到的信息填入模板字段
        setEditingTemplate(prev => {
          if (!prev) return prev
          return {
            ...prev,
            name: siteInfo.siteName || prev.name,
            targetDomain: actualDomain || prev.targetDomain,
            fields: prev.fields.map(f => ({
              ...f,
              value: siteInfo[f.key] !== undefined ? siteInfo[f.key] : f.value,
            })),
          }
        })
      }
    } catch {
      // 提取失败不影响使用
    } finally {
      setIsExtracting(false)
    }
  }, [editingTemplate])

  // 编辑模式
  if (editingTemplate) {
    return (
      <div className="p-4 space-y-4">
        <div className="flex items-center justify-between">
          <button
            onClick={() => { setEditingTemplate(null); setIsCreating(false) }}
            className="text-sm text-gray-500 hover:text-gray-700"
          >
            &larr; 返回列表
          </button>
          <div className="flex gap-2">
            <button
              onClick={handleExtract}
              disabled={isExtracting}
              className="px-3 py-1.5 bg-amber-500 text-white text-sm rounded-lg hover:bg-amber-600 disabled:opacity-50"
            >
              {isExtracting ? '提取中...' : '一键提取'}
            </button>
            <button
              onClick={handleSave}
              className="px-3 py-1.5 bg-blue-600 text-white text-sm rounded-lg hover:bg-blue-700"
            >
              保存模板
            </button>
          </div>
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-xs text-gray-500 mb-1">模板名称</label>
            <input
              type="text"
              value={editingTemplate.name}
              onChange={e => updateMeta('name', e.target.value)}
              className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">适用域名（* 表示通用）</label>
            <input
              type="text"
              value={editingTemplate.targetDomain}
              onChange={e => updateMeta('targetDomain', e.target.value)}
              className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm"
            />
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">填写信息</span>
            <button
              onClick={addCustomField}
              className="text-xs text-blue-600 hover:text-blue-700"
            >
              + 添加自定义字段
            </button>
          </div>
          {editingTemplate.fields.map(field => (
            <div key={field.key} className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-xs text-gray-500">{field.label}</label>
                <div className="flex items-center gap-2">
                  {field.value && (
                    <span className="text-xs text-green-500">已填写</span>
                  )}
                  {field.key.startsWith('custom_') && (
                    <button
                      onClick={() => removeField(field.key)}
                      className="text-xs text-red-400 hover:text-red-600"
                    >
                      删除
                    </button>
                  )}
                </div>
              </div>
              {field.type === 'textarea' ? (
                <textarea
                  value={field.value}
                  onChange={e => updateField(field.key, e.target.value)}
                  rows={3}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm resize-none"
                />
              ) : (
                <input
                  type={field.type}
                  value={field.value}
                  onChange={e => updateField(field.key, e.target.value)}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm"
                />
              )}
            </div>
          ))}
        </div>
      </div>
    )
  }

  // 列表模式
  return (
    <div className="p-4 space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-medium">提交信息模板</h2>
        <button
          onClick={handleCreate}
          className="px-3 py-1.5 bg-blue-600 text-white text-sm rounded-lg hover:bg-blue-700"
        >
          + 新建模板
        </button>
      </div>

      {templates.length === 0 ? (
        <div className="text-center py-8">
          <p className="text-sm text-gray-400">暂无模板</p>
          <p className="text-xs text-gray-300 mt-1">点击上方按钮创建第一个模板</p>
        </div>
      ) : (
        <div className="space-y-2">
          {templates.map(template => {
            const filledCount = template.fields.filter(f => f.value.trim()).length
            const isSelected = selectedTemplateId === template.id
            return (
              <div
                key={template.id}
                onClick={() => handleSelectTemplate(template.id)}
                className={`bg-white rounded-lg border p-3 cursor-pointer transition-colors ${
                  isSelected
                    ? 'border-blue-500 bg-blue-50 ring-1 ring-blue-500'
                    : 'border-gray-200 hover:border-gray-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className={`flex-shrink-0 w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                      isSelected ? 'border-blue-500 bg-blue-500' : 'border-gray-300'
                    }`}>
                      {isSelected && (
                        <svg className="w-3 h-3 text-white" fill="currentColor" viewBox="0 0 20 20">
                          <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                        </svg>
                      )}
                    </span>
                    <div className="min-w-0">
                      <p className={`text-sm font-medium truncate ${isSelected ? 'text-blue-700' : ''}`}>{template.name}</p>
                      <p className={`text-xs ${isSelected ? 'text-blue-500' : 'text-gray-400'}`}>
                        适用: {template.targetDomain === '*' ? '通用' : template.targetDomain}
                        <span className="ml-2">已填 {filledCount}/{template.fields.length} 项</span>
                      </p>
                    </div>
                  </div>
                  <div className="flex gap-2 flex-shrink-0" onClick={e => e.stopPropagation()}>
                    <button
                      onClick={() => setEditingTemplate({ ...template })}
                      className="text-xs text-blue-600 hover:text-blue-700"
                    >
                      编辑
                    </button>
                    <button
                      onClick={() => handleDelete(template.id)}
                      className="text-xs text-red-400 hover:text-red-600"
                    >
                      删除
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
