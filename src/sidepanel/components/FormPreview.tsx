import { SubmissionEntryResult } from '@/types'

interface FormPreviewProps {
  result: SubmissionEntryResult
}

export default function FormPreview({ result }: FormPreviewProps) {
  if (!result.found) {
    return (
      <div className="bg-gray-50 rounded-lg border border-gray-200 p-4 text-center">
        <p className="text-sm text-gray-500">未发现外链提交入口</p>
        <p className="text-xs text-gray-400 mt-1">{result.description}</p>
      </div>
    )
  }

  return (
    <div className="bg-white rounded-lg border border-gray-200">
      <div className="px-3 py-2 border-b border-gray-100">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-green-500" />
          <span className="text-sm font-medium">发现提交入口</span>
          <span className="text-xs px-1.5 py-0.5 rounded bg-blue-100 text-blue-600">
            {result.type === 'form' ? '表单' : '链接'}
          </span>
        </div>
      </div>
      <div className="p-3 space-y-2">
        <p className="text-sm text-gray-600">{result.description}</p>
        {result.type === 'link' && result.linkUrl && (
          <p className="text-xs text-blue-500 break-all">{result.linkUrl}</p>
        )}
        {result.type === 'form' && result.form && (
          <div className="space-y-1">
            <p className="text-xs text-gray-400">检测到 {result.form.fields.length} 个字段：</p>
            {result.form.fields.map((field, i) => (
              <div key={i} className="flex items-center gap-2 text-xs">
                <span className="text-gray-600 font-medium">{field.label || field.name}</span>
                <span className="text-gray-400">({field.type})</span>
                {field.required && <span className="text-red-400">*必填</span>}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
