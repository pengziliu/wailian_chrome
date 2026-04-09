import { ExternalLink, LinkScanResult } from '@/types'

/**
 * 扫描页面中的外部链接
 */
export function scanExternalLinks(): LinkScanResult {
  const currentUrl = window.location.href
  const currentHost = window.location.hostname
  const links: ExternalLink[] = []
  const seenUrls = new Set<string>()

  const anchors = document.querySelectorAll('a[href]')

  anchors.forEach(anchor => {
    const href = anchor.getAttribute('href')
    if (!href) return

    try {
      const url = new URL(href, currentUrl)

      // 排除非 http(s) 协议
      if (!['http:', 'https:'].includes(url.protocol)) return

      // 排除当前域名的内部链接
      if (url.hostname === currentHost) return

      // 去重
      if (seenUrls.has(url.href)) return
      seenUrls.add(url.href)

      const rel = anchor.getAttribute('rel') || ''
      const isNofollow = rel.includes('nofollow')

      links.push({
        url: url.href,
        text: anchor.textContent?.trim() || '',
        rel,
        isNofollow,
      })
    } catch {
      // 无效 URL 忽略
    }
  })

  return {
    url: currentUrl,
    title: document.title,
    links,
    totalCount: links.length,
    dofollowCount: links.filter(l => !l.isNofollow).length,
    nofollowCount: links.filter(l => l.isNofollow).length,
  }
}
