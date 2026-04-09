interface ActionBarProps {
  onScan: () => void
  onDetect: () => void
  onAutoFill: () => void
  onContinueSubmit: () => void
  onQuickFill: () => void
  onCancel: () => void
  isScanning: boolean
  isDetecting: boolean
  isFilling: boolean
  isBusy: boolean
  hasForm: boolean
  autoFillEnabled: boolean
  onToggleAutoFill: (enabled: boolean) => void
  waitingForCaptcha: boolean
  captchaTypes: string[]
}

export default function ActionBar({
  onScan,
  onDetect,
  onAutoFill,
  onContinueSubmit,
  onQuickFill,
  onCancel,
  isScanning,
  isDetecting,
  isFilling,
  isBusy,
  hasForm,
  autoFillEnabled,
  onToggleAutoFill,
  waitingForCaptcha,
  captchaTypes,
}: ActionBarProps) {
  return (
    <div className="space-y-2">
      {/* 自动填写开关 */}
      <div className="flex items-center justify-between px-3 py-2 bg-white rounded-lg border border-gray-200">
        <div>
          <p className="text-sm font-medium text-gray-700">外链自动填写</p>
          <p className="text-xs text-gray-400">检测到表单后自动填写并提交</p>
        </div>
        <button
          onClick={() => onToggleAutoFill(!autoFillEnabled)}
          className={`relative w-10 h-5 rounded-full transition-colors ${
            autoFillEnabled ? 'bg-blue-600' : 'bg-gray-300'
          }`}
        >
          <span
            className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${
              autoFillEnabled ? 'translate-x-5' : 'translate-x-0'
            }`}
          />
        </button>
      </div>

      {/* 操作按钮 / 取消按钮 */}
      {isBusy ? (
        <button
          onClick={onCancel}
          className="w-full px-3 py-2.5 bg-red-500 text-white rounded-lg text-sm font-medium
            hover:bg-red-600 transition-colors"
        >
          {isDetecting ? '取消检测...' : isScanning ? '取消扫描...' : '取消操作...'}
        </button>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={onScan}
            className="px-3 py-2 bg-white border border-gray-200 rounded-lg text-sm font-medium
              hover:bg-gray-50 transition-colors"
          >
            扫描外链
          </button>
          <button
            onClick={onDetect}
            className="px-3 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium
              hover:bg-blue-700 transition-colors"
          >
            检测提交入口
          </button>
        </div>
      )}

      {/* 等待 CAPTCHA 验证提示 */}
      {waitingForCaptcha && (
        <div className="px-3 py-3 bg-amber-50 border border-amber-200 rounded-lg space-y-2">
          <div className="flex items-start gap-2">
            <svg className="w-4 h-4 text-amber-500 mt-0.5 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
              <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
            </svg>
            <div>
              <p className="text-sm font-medium text-amber-700">
                检测到人机验证
              </p>
              <p className="text-xs text-amber-600 mt-0.5">
                {captchaTypes.join(', ')}
              </p>
              <p className="text-xs text-amber-600 mt-1">
                请在页面中完成验证，然后点击下方按钮继续提交
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            <button
              onClick={onCancel}
              className="flex-1 px-3 py-2 bg-gray-200 text-gray-700 rounded-lg text-sm font-medium
                hover:bg-gray-300 transition-colors"
            >
              取消
            </button>
            <button
              onClick={onContinueSubmit}
              disabled={isFilling}
              className="flex-1 px-3 py-2 bg-amber-500 text-white rounded-lg text-sm font-medium
                hover:bg-amber-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {isFilling ? '提交中...' : '继续提交'}
            </button>
          </div>
        </div>
      )}

      {/* 一键填充按钮（检测到表单时显示） */}
      {hasForm && !waitingForCaptcha && !isBusy && !autoFillEnabled && (
        <div className="space-y-2">
          <button
            onClick={onQuickFill}
            className="w-full px-3 py-2.5 bg-emerald-600 text-white rounded-lg text-sm font-medium
              hover:bg-emerald-700 transition-colors"
          >
            一键填充
          </button>
          <button
            onClick={onAutoFill}
            className="w-full px-3 py-2.5 bg-green-600 text-white rounded-lg text-sm font-medium
              hover:bg-green-700 transition-colors"
          >
            自动填写 + 提交
          </button>
        </div>
      )}
    </div>
  )
}
