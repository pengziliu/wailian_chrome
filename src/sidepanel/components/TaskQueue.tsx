import { useState } from 'react'
import { SubmissionTask, TaskStatus } from '@/types'

interface TaskQueueProps {
  tasks: SubmissionTask[]
  autoExecuteEnabled: boolean
  isRunning: boolean
  onImport: (urls: string[]) => void
  onExecuteTask: (taskId: string) => void
  onDeleteTask: (taskId: string) => void
  onClearCompleted: () => void
  onToggleAutoExecute: (enabled: boolean) => void
  onCancel: () => void
}

const statusConfig: Record<TaskStatus, { label: string; color: string; bg: string }> = {
  pending: { label: '待处理', color: 'text-gray-500', bg: 'bg-gray-100' },
  processing: { label: '处理中', color: 'text-blue-600', bg: 'bg-blue-50' },
  completed: { label: '已完成', color: 'text-green-600', bg: 'bg-green-50' },
  failed: { label: '失败', color: 'text-red-500', bg: 'bg-red-50' },
}

export default function TaskQueue({
  tasks,
  autoExecuteEnabled,
  isRunning,
  onImport,
  onExecuteTask,
  onDeleteTask,
  onClearCompleted,
  onToggleAutoExecute,
  onCancel,
}: TaskQueueProps) {
  const [importText, setImportText] = useState('')
  const [showImport, setShowImport] = useState(false)
  const [expandedId, setExpandedId] = useState<string | null>(null)

  const pendingCount = tasks.filter(t => t.status === 'pending').length
  const completedCount = tasks.filter(t => t.status === 'completed').length
  const failedCount = tasks.filter(t => t.status === 'failed').length

  const handleImport = () => {
    const urls = importText
      .split('\n')
      .map(line => line.trim())
      .filter(line => {
        if (!line) return false
        try { new URL(line); return true } catch { return false }
      })
    if (urls.length === 0) return
    onImport(urls)
    setImportText('')
    setShowImport(false)
  }

  return (
    <div className="p-4 space-y-3">
      {/* 头部 */}
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-medium">外链提交任务</h2>
        <div className="flex gap-2">
          <button
            onClick={() => setShowImport(!showImport)}
            className="px-3 py-1.5 bg-blue-600 text-white text-xs rounded-lg hover:bg-blue-700"
          >
            {showImport ? '收起' : '导入地址'}
          </button>
          {(completedCount > 0 || failedCount > 0) && (
            <button
              onClick={onClearCompleted}
              className="px-3 py-1.5 bg-gray-100 text-gray-600 text-xs rounded-lg hover:bg-gray-200"
            >
              清除已结束
            </button>
          )}
        </div>
      </div>

      {/* 导入区域 */}
      {showImport && (
        <div className="space-y-2">
          <textarea
            value={importText}
            onChange={e => setImportText(e.target.value)}
            placeholder={'每行一个外链地址，例如：\nhttps://example.com/submit\nhttps://another-site.com/add-link'}
            rows={4}
            className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm resize-none focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
          <button
            onClick={handleImport}
            disabled={!importText.trim()}
            className="w-full px-3 py-2 bg-blue-600 text-white text-sm rounded-lg hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            导入
          </button>
        </div>
      )}

      {/* 自动执行开关 */}
      <div className="flex items-center justify-between px-3 py-2 bg-white rounded-lg border border-gray-200">
        <div>
          <p className="text-sm font-medium text-gray-700">自动执行任务</p>
          <p className="text-xs text-gray-400">
            {pendingCount > 0 ? `${pendingCount} 个待处理` : '无待处理任务'}
          </p>
        </div>
        <button
          onClick={() => {
            if (autoExecuteEnabled && isRunning) {
              onCancel()
            }
            onToggleAutoExecute(!autoExecuteEnabled)
          }}
          className={`relative w-10 h-5 rounded-full transition-colors ${
            autoExecuteEnabled ? 'bg-blue-600' : 'bg-gray-300'
          }`}
        >
          <span
            className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${
              autoExecuteEnabled ? 'translate-x-5' : 'translate-x-0'
            }`}
          />
        </button>
      </div>

      {/* 统计 */}
      {tasks.length > 0 && (
        <div className="flex gap-2 text-xs">
          <span className="px-2 py-1 bg-gray-100 rounded text-gray-600">待处理 {pendingCount}</span>
          <span className="px-2 py-1 bg-green-50 rounded text-green-600">已完成 {completedCount}</span>
          <span className="px-2 py-1 bg-red-50 rounded text-red-500">失败 {failedCount}</span>
        </div>
      )}

      {/* 任务列表 */}
      {tasks.length === 0 ? (
        <div className="text-center py-8">
          <p className="text-sm text-gray-400">暂无任务</p>
          <p className="text-xs text-gray-300 mt-1">点击"导入地址"添加外链提交任务</p>
        </div>
      ) : (
        <div className="space-y-1">
          {tasks.map(task => {
            const config = statusConfig[task.status]
            const isExpanded = expandedId === task.id
            return (
              <div key={task.id} className="bg-white rounded-lg border border-gray-200 overflow-hidden">
                <div
                  className="flex items-center gap-2 px-3 py-2.5 cursor-pointer hover:bg-gray-50"
                  onClick={() => setExpandedId(isExpanded ? null : task.id)}
                >
                  {/* 状态标签 */}
                  <span className={`flex-shrink-0 px-1.5 py-0.5 rounded text-[10px] font-medium ${config.bg} ${config.color} ${
                    task.status === 'processing' ? 'animate-pulse' : ''
                  }`}>
                    {config.label}
                  </span>

                  {/* URL */}
                  <p className="flex-1 text-xs text-gray-700 truncate min-w-0">{task.url}</p>

                  {/* 操作按钮 */}
                  <div className="flex items-center gap-1 flex-shrink-0" onClick={e => e.stopPropagation()}>
                    {(task.status === 'pending' || task.status === 'failed') && (
                      <button
                        onClick={() => onExecuteTask(task.id)}
                        disabled={isRunning}
                        className="px-2 py-1 text-xs text-blue-600 hover:bg-blue-50 rounded disabled:opacity-40 disabled:cursor-not-allowed"
                        title="执行此任务"
                      >
                        ▶
                      </button>
                    )}
                    <button
                      onClick={() => onDeleteTask(task.id)}
                      className="px-2 py-1 text-xs text-red-400 hover:bg-red-50 rounded"
                      title="删除"
                    >
                      ✕
                    </button>
                  </div>
                </div>

                {/* 展开详情 */}
                {isExpanded && (
                  <div className="px-3 py-2 border-t border-gray-100 bg-gray-50">
                    <p className="text-xs text-gray-500">
                      <span className="text-gray-400">URL:</span>{' '}
                      <span className="break-all">{task.url}</span>
                    </p>
                    {task.result && (
                      <p className={`text-xs mt-1 ${
                        task.status === 'completed' ? 'text-green-600' : 'text-red-500'
                      }`}>
                        <span className="text-gray-400">{task.status === 'completed' ? '结果:' : '失败原因:'}</span>{' '}
                        <span className="break-all">{task.result}</span>
                      </p>
                    )}
                    <p className="text-[10px] text-gray-300 mt-1">
                      创建: {new Date(task.createdAt).toLocaleString()}
                      {task.updatedAt !== task.createdAt && (
                        <> | 更新: {new Date(task.updatedAt).toLocaleString()}</>
                      )}
                    </p>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
