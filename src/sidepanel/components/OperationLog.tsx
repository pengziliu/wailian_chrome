interface LogEntry {
  id: string
  time: string
  message: string
  type: 'info' | 'success' | 'error'
}

interface OperationLogProps {
  logs: LogEntry[]
}

export default function OperationLog({ logs }: OperationLogProps) {
  if (logs.length === 0) return null

  const typeStyles = {
    info: 'text-gray-500',
    success: 'text-green-600',
    error: 'text-red-500',
  }

  return (
    <div className="bg-white rounded-lg border border-gray-200">
      <div className="px-3 py-2 border-b border-gray-100">
        <span className="text-sm font-medium text-gray-700">操作日志</span>
      </div>
      <div className="max-h-[200px] overflow-y-auto p-2 space-y-1">
        {logs.map(log => (
          <div key={log.id} className="flex items-start gap-2 text-xs">
            <span className="text-gray-300 shrink-0">{log.time}</span>
            <span className={typeStyles[log.type]}>{log.message}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
