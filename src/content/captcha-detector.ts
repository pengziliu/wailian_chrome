/**
 * 检测页面中常见的人机验证（CAPTCHA）组件
 */

export interface CaptchaInfo {
  hasCaptcha: boolean
  types: string[]
  /** 包含 CAPTCHA 的表单选择器（如果有） */
  formSelector?: string
}

/**
 * 检测指定表单（或整个页面）中是否存在 CAPTCHA
 */
export function detectCaptcha(formSelector?: string): CaptchaInfo {
  const root: ParentNode = formSelector
    ? (document.querySelector(formSelector) ?? document)
    : document

  const types: string[] = []

  // Google reCAPTCHA v2 / v3
  if (root.querySelector('.g-recaptcha') || root.querySelector('[data-sitekey]')) {
    types.push('reCAPTCHA')
  }
  // reCAPTCHA iframe
  if (root.querySelector('iframe[src*="recaptcha"]')) {
    types.push('reCAPTCHA')
  }

  // hCaptcha
  if (root.querySelector('.h-captcha') || root.querySelector('[data-hcaptcha-sitekey]')) {
    types.push('hCaptcha')
  }
  if (root.querySelector('iframe[src*="hcaptcha"]')) {
    types.push('hCaptcha')
  }

  // Cloudflare Turnstile
  if (
    root.querySelector('.cf-turnstile') ||
    root.querySelector('[data-turnstile-sitekey]') ||
    root.querySelector('iframe[src*="challenges.cloudflare.com"]')
  ) {
    types.push('Cloudflare Turnstile')
  }

  // 常见滑块验证（国内站点）
  const sliderPatterns = [
    '[class*="slider"]', '[class*="slide-verify"]',
    '[class*="captcha"]', '[id*="captcha"]',
    '[class*="verify"]', '[id*="verify"]',
    '.nc_wrapper', // 阿里滑块
    '.tcaptcha-iframe', // 腾讯验证码
    'iframe[src*="captcha"]',
  ]
  for (const pattern of sliderPatterns) {
    if (root.querySelector(pattern)) {
      // 避免重复添加
      if (!types.some(t => t.includes('验证码'))) {
        types.push('滑块/图片验证')
      }
      break
    }
  }

  // 去重
  const uniqueTypes = [...new Set(types)]

  return {
    hasCaptcha: uniqueTypes.length > 0,
    types: uniqueTypes,
    formSelector,
  }
}
