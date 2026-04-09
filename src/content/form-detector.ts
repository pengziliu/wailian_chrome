import { FormField } from '@/types'

/**
 * 检测页面中的所有表单及其字段
 */
export function detectForms(): Array<{
  selector: string
  action: string
  method: string
  fields: FormField[]
  context: string
}> {
  const forms = document.querySelectorAll('form')
  const result: Array<{
    selector: string
    action: string
    method: string
    fields: FormField[]
    context: string
  }> = []

  forms.forEach((form, index) => {
    const selector = buildFormSelector(form, index)
    const action = form.getAttribute('action') || ''
    const method = form.getAttribute('method') || 'GET'
    const context = getFormContext(form)
    const fields = extractFormFields(form)

    result.push({ selector, action, method, fields, context })
  })

  return result
}

/**
 * 获取页面中可能有意义的链接（用于 AI 判断是否是提交入口）
 */
export function extractPageLinks(): Array<{ text: string; href: string }> {
  const links: Array<{ text: string; href: string }> = []
  const keywords = [
    '提交', '申请', '收录', '友链', '友情链接', '外链', 'add', 'submit',
    '申请友链', '网站提交', '网址提交', '链接提交', 'add url', 'submit url',
    'add site', 'submit site', 'suggest', 'recommend',
  ]

  document.querySelectorAll('a[href]').forEach(anchor => {
    const text = anchor.textContent?.trim() || ''
    const href = anchor.getAttribute('href') || ''

    if (!text || !href) return

    const lowerText = text.toLowerCase()
    const lowerHref = href.toLowerCase()

    // 匹配关键词
    const isRelevant = keywords.some(kw =>
      lowerText.includes(kw) || lowerHref.includes(kw)
    )

    if (isRelevant) {
      try {
        const fullUrl = new URL(href, window.location.href).href
        links.push({ text, href: fullUrl })
      } catch {
        // 忽略无效 URL
      }
    }
  })

  return links
}

/**
 * 为表单构建 CSS 选择器
 */
function buildFormSelector(form: HTMLFormElement, index: number): string {
  if (form.id) return `form#${CSS.escape(form.id)}`
  if (form.className) {
    const classes = form.className.trim().split(/\s+/).map(c => `.${CSS.escape(c)}`).join('')
    return `form${classes}`
  }
  return `form:nth-of-type(${index + 1})`
}

/**
 * 提取表单周围的上下文文本
 */
function getFormContext(form: HTMLFormElement): string {
  const contextParts: string[] = []

  // 向上查找 3 层，获取周围的标题和文本
  let element: HTMLElement | null = form.parentElement
  let depth = 0
  while (element && depth < 3) {
    const headings = element.querySelectorAll('h1, h2, h3, h4, h5, h6')
    headings.forEach(h => {
      const text = h.textContent?.trim()
      if (text) contextParts.push(text)
    })
    element = element.parentElement
    depth++
  }

  // 获取紧邻的前一个兄弟元素
  const prevSibling = form.previousElementSibling
  if (prevSibling) {
    const text = prevSibling.textContent?.trim()
    if (text && text.length < 200) contextParts.push(text)
  }

  return contextParts.join(' | ')
}

/**
 * 提取表单中的所有可填写字段
 */
function extractFormFields(form: HTMLFormElement): FormField[] {
  const fields: FormField[] = []
  const elements = form.querySelectorAll('input, textarea, select')

  elements.forEach((el, index) => {
    const tag = el.tagName.toLowerCase()

    // 跳过隐藏字段和按钮
    if (tag === 'input') {
      const inputType = (el as HTMLInputElement).type
      if (['hidden', 'submit', 'button', 'reset', 'image', 'file'].includes(inputType)) return
    }

    const label = findLabel(el, form)
    const name = el.getAttribute('name') || `field_${index}`
    const placeholder = el.getAttribute('placeholder') || ''
    const required = el.hasAttribute('required')

    let type = 'text'
    let options: string[] | undefined

    if (tag === 'textarea') {
      type = 'textarea'
    } else if (tag === 'select') {
      type = 'select'
      options = Array.from((el as HTMLSelectElement).options).map(opt => opt.text)
    } else if (tag === 'input') {
      type = (el as HTMLInputElement).type || 'text'
    }

    fields.push({
      selector: buildFieldSelector(el, form, index),
      label,
      name,
      type,
      placeholder,
      required,
      options,
    })
  })

  return fields
}

/**
 * 查找字段的 label
 */
function findLabel(el: Element, form: HTMLFormElement): string {
  // 通过 for/id 关联的 label
  if (el.id) {
    const label = form.querySelector(`label[for="${CSS.escape(el.id)}"]`)
    if (label?.textContent?.trim()) return label.textContent.trim()
  }

  // 父级 label
  const parentLabel = el.closest('label')
  if (parentLabel?.textContent?.trim()) {
    // 去掉字段自身的文本
    const text = parentLabel.textContent.trim()
    const elText = el.textContent?.trim() || ''
    return text.replace(elText, '').trim() || text
  }

  // 前一个兄弟元素
  const prev = el.previousElementSibling
  if (prev && ['LABEL', 'SPAN', 'DIV', 'P'].includes(prev.tagName)) {
    const text = prev.textContent?.trim()
    if (text && text.length < 100) return text
  }

  return ''
}

/**
 * 为字段构建 CSS 选择器
 */
function buildFieldSelector(el: Element, form: HTMLFormElement, index: number): string {
  const formSelector = form.id ? `form#${CSS.escape(form.id)}` : 'form'

  if (el.id) return `${formSelector} #${CSS.escape(el.id)}`
  if (el.getAttribute('name')) return `${formSelector} [name="${el.getAttribute('name')}"]`

  const tag = el.tagName.toLowerCase()
  return `${formSelector} ${tag}:nth-of-type(${index + 1})`
}
