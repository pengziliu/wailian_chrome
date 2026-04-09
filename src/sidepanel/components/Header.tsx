interface HeaderProps {
  currentUrl: string
}

export default function Header({ currentUrl }: HeaderProps) {
  const domain = currentUrl ? (() => {
    try { return new URL(currentUrl).hostname } catch { return '' }
  })() : ''

  return (
    <div className="px-4 py-3 bg-gradient-to-r from-blue-600 to-blue-500 text-white">
      <h1 className="text-lg font-bold">外链助手</h1>
      {domain && (
        <p className="text-xs text-blue-100 mt-0.5 truncate" title={currentUrl}>
          {domain}
        </p>
      )}
    </div>
  )
}
