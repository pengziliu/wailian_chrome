import { FieldMapping } from '@/types'

/**
 * 自动填写表单
 */
export function fillForm(
  formSelector: string,
  mappings: FieldMapping[],
): { filled: number; errors: string[] } {
  const form = document.querySelector(formSelector)
  if (!form) {
    return { filled: 0, errors: [`找不到表单: ${formSelector}`] }
  }

  let filled = 0
  const errors: string[] = []

  mappings.forEach(mapping => {
    try {
      const el = document.querySelector(mapping.fieldSelector) as
        | HTMLInputElement
        | HTMLTextAreaElement
        | HTMLSelectElement
        | null

      if (!el) {
        errors.push(`找不到字段: ${mapping.fieldSelector}`)
        return
      }

      // 触发填写
      setFieldValue(el, mapping.value)
      filled++
    } catch (error) {
      errors.push(`填写失败 (${mapping.fieldSelector}): ${error}`)
    }
  })

  return { filled, errors }
}

/**
 * 提交表单
 */
export function submitForm(formSelector: string): boolean {
  const form = document.querySelector(formSelector) as HTMLFormElement | null
  if (!form) return false

  // 查找提交按钮并点击
  const submitBtn = form.querySelector(
    'input[type="submit"], button[type="submit"], button:not([type])'
  ) as HTMLElement | null

  if (submitBtn) {
    submitBtn.click()
    return true
  }

  // 没有找到提交按钮，尝试 form.submit()
  try {
    form.submit()
    return true
  } catch {
    return false
  }
}

/**
 * 设置表单字段的值并触发事件
 */
function setFieldValue(
  el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
  value: string,
): void {
  const tag = el.tagName.toLowerCase()

  if (tag === 'select') {
    setSelectValue(el as HTMLSelectElement, value)
  } else if (tag === 'input') {
    const input = el as HTMLInputElement
    if (['checkbox', 'radio'].includes(input.type)) {
      setCheckboxRadioValue(input, value)
    } else {
      // 使用 native input value setter 来绕过 React 等框架的保护
      const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        'value',
      )?.set
      if (nativeInputValueSetter) {
        nativeInputValueSetter.call(input, value)
      } else {
        input.value = value
      }
    }
  } else if (tag === 'textarea') {
    const textarea = el as HTMLTextAreaElement
    const nativeTextareaValueSetter = Object.getOwnPropertyDescriptor(
      window.HTMLTextAreaElement.prototype,
      'value',
    )?.set
    if (nativeTextareaValueSetter) {
      nativeTextareaValueSetter.call(textarea, value)
    } else {
      textarea.value = value
    }
  }

  // 触发事件以确保框架能感知到变化
  triggerEvents(el)
}

/**
 * 设置 select 元素的值
 */
function setSelectValue(select: HTMLSelectElement, value: string): void {
  const options = Array.from(select.options)

  // 精确匹配
  let matched = options.find(opt =>
    opt.value === value || opt.text.trim() === value
  )

  // 模糊匹配
  if (!matched) {
    const lowerValue = value.toLowerCase()
    matched = options.find(opt =>
      opt.value.toLowerCase().includes(lowerValue) ||
      opt.text.toLowerCase().includes(lowerValue)
    )
  }

  if (matched) {
    select.value = matched.value
  }
}

/**
 * 设置 checkbox/radio 的值
 */
function setCheckboxRadioValue(input: HTMLInputElement, value: string): void {
  input.checked = value === 'true' || value === input.value
}

/**
 * 触发原生事件
 */
function triggerEvents(el: Element): void {
  const events = ['input', 'change', 'blur']
  events.forEach(eventType => {
    const event = new Event(eventType, { bubbles: true, cancelable: true })
    el.dispatchEvent(event)
  })
}
