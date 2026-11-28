/**
 * 输入框连续 3 次空格快捷翻译 (Triple-Space Translation)
 * 支持 input、textarea、Shadow DOM 内部输入框以及 contenteditable 富文本 (ChatGPT/Claude/Notion/Gmail 等)
 * 自动识别中英文互翻（支持同步设置中的目标语言），严格过滤中文输入法选词空格与非连续空格误触
 */

let isTripleSpaceEnabled = false
let configuredTargetLang = 'zh-Hans'
let isInitialized = false
const spaceTimestamps: number[] = []
let lastSpaceTarget: HTMLElement | null = null
let activeToast: HTMLElement | null = null
let toastHideTimer: number | null = null
let toastRemoveTimer: number | null = null

function showFloatingToast(targetEl: HTMLElement, message: string, isError: boolean = false) {
  if (!isTripleSpaceEnabled) return
  if (toastHideTimer) clearTimeout(toastHideTimer)
  if (toastRemoveTimer) clearTimeout(toastRemoveTimer)
  if (activeToast) {
    try {
      activeToast.remove()
    } catch {}
    activeToast = null
  }

  const toast = document.createElement('div')
  toast.setAttribute('data-mytabs-ignore', 'true')
  toast.style.cssText = `
    position: fixed;
    background: ${isError ? 'rgba(127, 29, 29, 0.94)' : 'rgba(17, 24, 39, 0.92)'};
    color: #fff;
    font-size: 12px;
    padding: 5px 11px;
    border-radius: 8px;
    border: 1px solid ${isError ? 'rgba(248, 113, 113, 0.45)' : 'rgba(255, 255, 255, 0.14)'};
    box-shadow: 0 6px 18px rgba(0,0,0,0.28);
    pointer-events: none;
    z-index: 2147483647;
    backdrop-filter: blur(8px);
    transition: opacity 0.2s ease, transform 0.2s ease;
    opacity: 0;
    transform: translateY(4px);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    white-space: nowrap;
  `
  toast.textContent = message
  ;(document.body || document.documentElement).appendChild(toast)

  const rect = targetEl.getBoundingClientRect()
  const toastHeight = toast.offsetHeight || 28
  const toastWidth = toast.offsetWidth || 140
  const top = rect.top - toastHeight - 8 >= 10
    ? rect.top - toastHeight - 8
    : Math.min(window.innerHeight - toastHeight - 10, rect.bottom + 8)
  const left = Math.min(
    Math.max(10, rect.left),
    Math.max(10, window.innerWidth - toastWidth - 12)
  )

  toast.style.top = `${top}px`
  toast.style.left = `${left}px`

  requestAnimationFrame(() => {
    toast.style.opacity = '1'
    toast.style.transform = 'translateY(0)'
  })

  activeToast = toast
  toastHideTimer = window.setTimeout(() => {
    toast.style.opacity = '0'
    toast.style.transform = 'translateY(-4px)'
    toastRemoveTimer = window.setTimeout(() => {
      try {
        toast.remove()
      } catch {}
      if (activeToast === toast) activeToast = null
    }, 250)
  }, isError ? 2400 : 1800)
}

function setNativeValue(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const valueSetter = Object.getOwnPropertyDescriptor(element, 'value')?.set
  const prototype = Object.getPrototypeOf(element)
  const prototypeValueSetter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set

  if (prototypeValueSetter && valueSetter !== prototypeValueSetter) {
    prototypeValueSetter.call(element, value)
  } else if (valueSetter) {
    valueSetter.call(element, value)
  } else {
    element.value = value
  }

  // Move caret to end
  try {
    const len = value.length
    element.setSelectionRange(len, len)
  } catch {}

  // Trigger React/Vue synthetic events
  element.dispatchEvent(new InputEvent('input', { bubbles: true, data: value, inputType: 'insertReplacementText' }))
  element.dispatchEvent(new Event('change', { bubbles: true }))
}

function setContentEditableValue(target: HTMLElement, translated: string) {
  target.focus()
  let replaced = false
  try {
    const selection = window.getSelection()
    if (selection) {
      const range = document.createRange()
      range.selectNodeContents(target)
      selection.removeAllRanges()
      selection.addRange(range)
      replaced = document.execCommand('insertText', false, translated)
    }
  } catch {
    replaced = false
  }

  if (!replaced) {
    target.innerText = translated
    target.dispatchEvent(new InputEvent('input', { bubbles: true, data: translated, inputType: 'insertText' }))
  }
}

function resolveEditableTarget(e: KeyboardEvent): HTMLElement | null {
  const path = typeof e.composedPath === 'function' ? e.composedPath() : []
  const rawTarget = (path[0] || e.target) as HTMLElement | null
  if (!rawTarget || !(rawTarget instanceof HTMLElement)) return null

  // Skip areas explicitly excluded (e.g. Settings modal inputs)
  if (rawTarget.closest('[data-no-selection-translate], [data-no-triple-space]')) {
    return null
  }

  if (rawTarget instanceof HTMLInputElement) {
    if (rawTarget.readOnly || rawTarget.disabled) return null
    const allowedTypes = new Set(['text', 'search', 'url', 'email', 'tel', ''])
    if (!allowedTypes.has((rawTarget.type || '').toLowerCase())) return null
    return rawTarget
  }

  if (rawTarget instanceof HTMLTextAreaElement) {
    if (rawTarget.readOnly || rawTarget.disabled) return null
    return rawTarget
  }

  if (rawTarget.isContentEditable) {
    // Walk up to the root contenteditable host if caret is inside a child <p>/<span>
    let root: HTMLElement = rawTarget
    while (root.parentElement && root.parentElement.isContentEditable) {
      root = root.parentElement
    }
    return root
  }

  return null
}

function getLangDisplayLabel(langCode: string): string {
  if (langCode === 'en') return '英文'
  if (langCode === 'zh-Hant') return '繁体中文'
  if (langCode === 'ja') return '日文'
  if (langCode === 'ko') return '韩文'
  if (langCode === 'fr') return '法文'
  return '中文'
}

async function handleTripleSpaceTrigger(target: HTMLElement) {
  if (!isTripleSpaceEnabled) return

  let sourceText = ''
  const isInputOrTextarea = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement
  const isContentEditable = target.isContentEditable

  if (isInputOrTextarea) {
    sourceText = (target as HTMLInputElement | HTMLTextAreaElement).value
  } else if (isContentEditable) {
    sourceText = target.innerText || target.textContent || ''
  }

  // Strip the 2 trailing spaces inserted by the first two spacebar presses
  sourceText = sourceText.trim()
  if (sourceText.length === 0) return

  // 智能识别翻译方向：中文多则翻为英文（或非中文目标语），否则翻为当前设置的目标语（默认简体中文）
  const chineseChars = sourceText.match(/[\u4e00-\u9fa5]/g) || []
  const isChineseDominant = chineseChars.length / sourceText.length > 0.35
  const nonZhTarget = configuredTargetLang && !configuredTargetLang.startsWith('zh') && configuredTargetLang !== 'en'
    ? configuredTargetLang
    : 'en'
  const zhTarget = configuredTargetLang && configuredTargetLang.startsWith('zh')
    ? configuredTargetLang
    : 'zh-Hans'
  const targetLang = isChineseDominant ? nonZhTarget : zhTarget
  const directionLabel = getLangDisplayLabel(targetLang)

  showFloatingToast(target, `正在翻译为${directionLabel}...`)

  try {
    chrome.runtime.sendMessage(
      {
        type: 'TRANSLATE_SINGLE_TEXT',
        text: sourceText,
        targetLang
      },
      (res) => {
        if (!isTripleSpaceEnabled) return

        if (chrome.runtime?.lastError) {
          showFloatingToast(target, '扩展已更新，请刷新网页后使用', true)
          return
        }

        if (res?.success && res.translated) {
          if (isInputOrTextarea) {
            setNativeValue(target as HTMLInputElement | HTMLTextAreaElement, res.translated)
          } else if (isContentEditable) {
            setContentEditableValue(target, res.translated)
          }
          showFloatingToast(target, `🌹 已快速翻译为${directionLabel}`)
        } else if (res?.error === 'TRANSLATION_DISABLED') {
          showFloatingToast(target, '翻译功能已在设置中关闭', true)
        } else {
          showFloatingToast(target, '翻译失败，请检查网络', true)
        }
      }
    )
  } catch {
    showFloatingToast(target, '翻译服务暂不可用，请刷新页面', true)
  }
}

export function initTripleSpaceTranslator(enabled: boolean = false, targetLang: string = 'zh-Hans') {
  isTripleSpaceEnabled = enabled
  configuredTargetLang = targetLang || 'zh-Hans'

  if (isInitialized) return
  isInitialized = true

  document.addEventListener('keydown', (e) => {
    if (!isTripleSpaceEnabled) {
      spaceTimestamps.length = 0
      lastSpaceTarget = null
      return
    }

    // Ignore IME composition keystrokes (e.g. pressing space to select a Chinese word) or modifier combinations
    if (e.isComposing || e.key === 'Process' || e.keyCode === 229 || e.ctrlKey || e.metaKey || e.altKey) {
      spaceTimestamps.length = 0
      lastSpaceTarget = null
      return
    }

    const isSpaceKey = e.key === ' ' || e.code === 'Space'
    if (!isSpaceKey) {
      // Any other key resets the consecutive-space sequence so fast normal typing ("a b c ") never false-triggers
      spaceTimestamps.length = 0
      lastSpaceTarget = null
      return
    }

    const target = resolveEditableTarget(e)
    if (!target) {
      spaceTimestamps.length = 0
      lastSpaceTarget = null
      return
    }

    // Reset if user switched focus to a different input field
    if (lastSpaceTarget && lastSpaceTarget !== target) {
      spaceTimestamps.length = 0
    }
    lastSpaceTarget = target

    const now = Date.now()
    // If pause since last space > 800ms, restart sequence cleanly
    if (spaceTimestamps.length > 0 && now - spaceTimestamps[spaceTimestamps.length - 1] > 800) {
      spaceTimestamps.length = 0
    }
    spaceTimestamps.push(now)

    if (spaceTimestamps.length > 3) {
      spaceTimestamps.shift()
    }

    // Require 3 consecutive spacebars with total span within 850ms
    if (spaceTimestamps.length === 3) {
      const diff = spaceTimestamps[2] - spaceTimestamps[0]
      if (diff <= 850) {
        e.preventDefault()
        spaceTimestamps.length = 0
        lastSpaceTarget = null
        handleTripleSpaceTrigger(target)
      }
    }
  }, true)
}

export function updateTripleSpaceConfig(enabled: boolean, targetLang?: string) {
  isTripleSpaceEnabled = enabled
  if (targetLang) {
    configuredTargetLang = targetLang
  }
  spaceTimestamps.length = 0
  lastSpaceTarget = null
  if (!enabled && activeToast) {
    try {
      activeToast.remove()
    } catch {}
    activeToast = null
  }
}
