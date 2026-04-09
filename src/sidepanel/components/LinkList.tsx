import { LinkScanResult, ExternalLink } from '@/types'

interface LinkListProps {
  scanResult: LinkScanResult
}

function LinkItem({ link }: { link: ExternalLink }) {
  return (
    <div className="flex items-start gap-2 py-2 px-2 rounded hover:bg-gray-50 text-sm">
      <span className={`shrink-0 mt-0.5 w-2 h-2 rounded-full ${link.isNofollow ? 'bg-orange-400' : 'bg-green-500'}`} />
      <div className="min-w-0 flex-1">
        <p className="text-gray-700 truncate" title={link.text}>{link.text || '(无文字)'}</p>
        <p className="text-xs text-gray-400 truncate" title={link.url}>{link.url}</p>
      </div>
      <span className={`shrink-0 text-xs px-1.5 py-0.5 rounded ${
        link.isNofollow ? 'bg-orange-100 text-orange-600' : 'bg-green-100 text-green-600'
      }`}>
        {link.isNofollow ? 'nofollow' : 'dofollow'}
      </span>
    </div>
  )
}

export default function LinkList({ scanResult }: LinkListProps) {
  return (
    <div className="bg-white rounded-lg border border-gray-200">
      <div className="px-3 py-2 border-b border-gray-100">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium">外链列表</span>
          <span className="text-xs text-gray-400">
            共 {scanResult.totalCount} 个
            （dofollow {scanResult.dofollowCount} / nofollow {scanResult.nofollowCount}）
          </span>
        </div>
      </div>
      <div className="max-h-[300px] overflow-y-auto divide-y divide-gray-50">
        {scanResult.links.map((link, i) => (
          <LinkItem key={i} link={link} />
        ))}
      </div>
    </div>
  )
}
