import { TemplateField } from '@/types'

/**
 * 从当前页面提取网站基本信息，用于预填充模板
 */
export function extractSiteInfo(): Record<string, string> {
  const info: Record<string, string> = {}

  // 网站名称：优先取 <meta og:site_name>，其次 <title>
  info.siteName = getMeta('og:site_name')
    || document.title.split(/[-–—|·]/)[0]?.trim()
    || ''

  // 网站 URL：当前页面 URL
  info.siteUrl = window.location.href

  // 网站描述：优先取 <meta description>，其次 <meta og:description>
  info.description = getMeta('description')
    || getMeta('og:description')
    || ''

  // 关键词：<meta keywords>
  info.keywords = getMeta('keywords') || ''

  // 联系邮箱：从页面中查找 mailto 链接
  info.email = findEmail() || ''

  // 联系人：暂时无法自动提取
  info.contactName = ''

  // 网站分类：优先取 <meta article:section> 或面包屑
  info.category = getMeta('article:section') || findBreadcrumb() || ''

  return info
}

/** 获取 <meta> 标签内容 */
function getMeta(name: string): string {
  // 尝试 name 属性
  const byName = document.querySelector(`meta[name="${name}"]`)?.getAttribute('content')
  if (byName) return byName.trim()

  // 尝试 property 属性（如 og:*）
  const byProperty = document.querySelector(`meta[property="${name}"]`)?.getAttribute('content')
  if (byProperty) return byProperty.trim()

  return ''
}

/** 从页面中查找邮箱地址 */
function findEmail(): string {
  // 从 mailto: 链接
  const mailtoLink = document.querySelector('a[href^="mailto:"]') as HTMLAnchorElement | null
  if (mailtoLink) {
    const href = mailtoLink.getAttribute('href') || ''
    const match = href.match(/mailto:([^?&\s]+)/)
    if (match) return match[1]
  }

  // 从页面文本中用正则查找（取第一个匹配）
  const bodyText = document.body.innerText || ''
  const emailMatch = bodyText.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/)
  if (emailMatch) return emailMatch[0]

  return ''
}

/** 从面包屑导航提取分类 */
function findBreadcrumb(): string {
  // 常见面包屑选择器
  const selectors = [
    '[itemtype*="BreadcrumbList"] [itemprop="name"]',
    '.breadcrumb span',
    '.breadcrumbs span',
    'nav[aria-label="breadcrumb"] span',
  ]

  for (const selector of selectors) {
    const items = document.querySelectorAll(selector)
    if (items.length > 0) {
      // 取倒数第二级作为分类
      const texts = Array.from(items).map(el => el.textContent?.trim()).filter(Boolean)
      if (texts.length > 1) return texts[texts.length - 2]
    }
  }

  return ''
}
