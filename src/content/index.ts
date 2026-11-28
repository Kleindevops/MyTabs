// Content script: DOM Media Detector, Webpage Article Text Extractor, Smart Popup Interceptor & Immersive Translator
import { initImmersiveTranslation, togglePageBilingualTranslation, updateImmersiveConfig } from './immersive'
import { toggleReaderMode } from './reader-mode'

// ==========================================
// 1. Media Detection (Deduplicated & Debounced)
// ==========================================
const reportedMediaUrls = new Set<string>()
let mediaScanTimer: number | null = null

function scanDOMMedia() {
  const mediaEls = document.querySelectorAll<HTMLVideoElement | HTMLAudioElement>('video, audio')
  mediaEls.forEach((el) => {
    const src = el.currentSrc || el.src
    if (!src || src.startsWith('blob:') || !src.startsWith('http') || reportedMediaUrls.has(src)) {
      return
    }
    if (reportedMediaUrls.size > 200) reportedMediaUrls.clear()
    reportedMediaUrls.add(src)
    chrome.runtime.sendMessage({
      type: 'DOM_MEDIA_DETECTED',
      data: {
        url: src,
        type: el.tagName.toLowerCase() === 'audio' ? 'audio' : 'video',
        filename: document.title || (el.tagName.toLowerCase() === 'audio' ? '网页音频' : '网页视频')
      }
    }).catch(() => {})
  })
}

function scheduleMediaScan() {
  if (mediaScanTimer) clearTimeout(mediaScanTimer)
  mediaScanTimer = window.setTimeout(() => {
    mediaScanTimer = null
    scanDOMMedia()
  }, 1000)
}

// ==========================================
// 2. Article Text Extraction for AI Sidebar
// ==========================================
function extractReadablePageText(): string {
  const mainCandidate = document.querySelector('article') || document.querySelector('main') || document.body
  if (!mainCandidate) return ''

  const clone = mainCandidate.cloneNode(true) as HTMLElement
  const noiseSelectors = ['script', 'style', 'nav', 'header', 'footer', 'noscript', 'iframe', 'svg', '.ads', '#comments']
  noiseSelectors.forEach((sel) => {
    clone.querySelectorAll(sel).forEach((el) => el.remove())
  })

  const rawText = clone.innerText || clone.textContent || ''
  return rawText
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .join('\n')
    .slice(0, 15000)
}

// ==========================================
// 3. Smart Popup & In-Page Overlay Blocker
// ==========================================
let popupBlockerEnabled = true
let blockModalOverlays = true
let blockClickjacking = true
let restoreScroll = true
let isCurrentSiteWhitelisted = false

function checkHostnameWhitelisted(whitelist: string[]): boolean {
  try {
    const host = window.location.hostname.toLowerCase()
    return (whitelist || []).some((item) => {
      const clean = item.trim().toLowerCase()
      return clean && (host === clean || host.endsWith('.' + clean))
    })
  } catch {
    return false
  }
}

function injectWindowOpenHook() {
  if (!popupBlockerEnabled || isCurrentSiteWhitelisted) return
  try {
    const script = document.createElement('script')
    script.setAttribute('data-mytabs', 'guard')
    script.textContent = `
      (function() {
        if (window.__mytabs_open_guarded) return;
        window.__mytabs_open_guarded = true;
        const _origOpen = window.open;
        let _lastOpen = 0;
        const _suspiciousPatterns = [
          /popads/i, /popcash/i, /adsterra/i, /exoclick/i, /trafficjunky/i,
          /propellerads/i, /trafficstars/i, /juicyads/i, /bet365/i, /1xbet/i,
          /popunder/i, /[?&](pop|popunder|ad_id|aff_id|click_id)=/i
        ];

        window.open = function(url, target, features) {
          const now = Date.now();
          const urlStr = String(url || '');
          const isKnownAd = urlStr && _suspiciousPatterns.some(p => p.test(urlStr));

          if (isKnownAd) {
            console.warn('[MyTabs 弹窗拦截] 阻止恶意广告网址外弹:', urlStr);
            window.dispatchEvent(new CustomEvent('mytabs_blocked_popup', { detail: { url: urlStr } }));
            return null;
          }

          if (now - _lastOpen < 1200) {
            console.warn('[MyTabs 弹窗拦截] 阻止高频恶意弹窗炸弹:', urlStr);
            window.dispatchEvent(new CustomEvent('mytabs_blocked_popup', { detail: { url: urlStr } }));
            return null;
          }
          _lastOpen = now;
          return _origOpen.apply(this, arguments);
        };
      })();
    `
    ;(document.head || document.documentElement).appendChild(script)
    script.remove()
  } catch {}
}

window.addEventListener('mytabs_blocked_popup', (e: any) => {
  chrome.runtime.sendMessage({
    type: 'POPUP_INTERCEPTED_BY_CONTENT',
    url: e.detail?.url || 'window.open-spam'
  }).catch(() => {})
  showBlockedToast()
})

// Listen to capture-phase clicks on links to prevent transparent clickjacking redirects
document.addEventListener('click', (e) => {
  if (!popupBlockerEnabled || isCurrentSiteWhitelisted) return
  const target = e.target as HTMLElement
  if (!target) return
  const anchor = target.tagName?.toLowerCase() === 'a' ? (target as HTMLAnchorElement) : target.closest('a')
  if (anchor) {
    const href = anchor.href || ''
    if (href && (/popads/i.test(href) || /popcash/i.test(href) || /adsterra/i.test(href) || /exoclick/i.test(href) || /trafficjunky/i.test(href))) {
      e.preventDefault()
      e.stopPropagation()
      chrome.runtime.sendMessage({
        type: 'POPUP_INTERCEPTED_BY_CONTENT',
        url: href
      }).catch(() => {})
      showBlockedToast()
    }
  }
}, true)

function showBlockedToast(isIncognito?: boolean) {
  try {
    const existing = document.getElementById('mytabs-blocked-toast')
    if (existing) existing.remove()

    const toast = document.createElement('div')
    toast.id = 'mytabs-blocked-toast'
    toast.setAttribute('style', `
      position: fixed;
      top: 18px;
      right: 18px;
      z-index: 2147483647;
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px 14px;
      background: rgba(15, 23, 42, 0.88);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      border: 1px solid rgba(59, 130, 246, 0.4);
      border-radius: 9999px;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35);
      color: #ffffff;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      font-size: 12px;
      font-weight: 500;
      pointer-events: none;
      opacity: 0;
      transform: translateY(-8px);
      transition: opacity 0.25s ease, transform 0.25s ease;
    `)
    toast.innerHTML = `
      <span style="font-size: 14px;">🛡️</span>
      <span>MyTabs 已为你拦截 1 个恶意${isIncognito ? '隐私' : ''}弹窗</span>
    `
    document.body.appendChild(toast)

    requestAnimationFrame(() => {
      toast.style.opacity = '1'
      toast.style.transform = 'translateY(0)'
    })

    setTimeout(() => {
      toast.style.opacity = '0'
      toast.style.transform = 'translateY(-8px)'
      setTimeout(() => toast.remove(), 300)
    }, 2400)
  } catch {}
}

const checkedAnchors = new WeakSet<HTMLElement>()
const checkedModals = new WeakSet<HTMLElement>()

const AD_OVERLAY_KEYWORDS = [
  'login-modal', 'login-overlay', 'app-download', 'guide-overlay',
  'ad-modal', 'popup-ad', 'pop-overlay', 'backdrop-ad', 'wall-dialog'
]

function cleanClickjackingTraps() {
  if (!popupBlockerEnabled || !blockClickjacking || isCurrentSiteWhitelisted) return

  const viewportW = window.innerWidth
  const viewportH = window.innerHeight

  // Only inspect <a> tags that could act as full-viewport transparent clickjacking traps
  const candidates = document.querySelectorAll<HTMLAnchorElement>('a')
  candidates.forEach((el) => {
    if (checkedAnchors.has(el)) return
    checkedAnchors.add(el)

    const style = window.getComputedStyle(el)
    if (style.position !== 'fixed' && style.position !== 'absolute') return

    const zIndex = parseInt(style.zIndex, 10)
    if (isNaN(zIndex) || zIndex < 999) return

    const isTransparent =
      style.opacity === '0' ||
      style.visibility === 'hidden' ||
      (style.backgroundColor && style.backgroundColor.includes('rgba') && style.backgroundColor.includes(', 0)'))
    if (!isTransparent) return

    const rect = el.getBoundingClientRect()
    if (rect.width >= viewportW * 0.4 && rect.height >= viewportH * 0.4) {
      el.remove()
      chrome.runtime.sendMessage({
        type: 'POPUP_INTERCEPTED_BY_CONTENT',
        url: el.href || 'clickjack-transparent-overlay'
      }).catch(() => {})
    }
  })
}

function cleanInPageModals() {
  if (!popupBlockerEnabled || !blockModalOverlays || isCurrentSiteWhitelisted) return

  const fixedEls = document.querySelectorAll<HTMLElement>('div, section, aside')
  let cleanedAny = false

  fixedEls.forEach((el) => {
    if (checkedModals.has(el)) return
    checkedModals.add(el)

    // Cheap string check BEFORE expensive getComputedStyle / getBoundingClientRect reflows
    const className = typeof el.className === 'string' ? el.className.toLowerCase() : ''
    const id = (el.id || '').toLowerCase()
    if (!className && !id) return

    const combined = `${className} ${id}`
    if (!AD_OVERLAY_KEYWORDS.some((kw) => combined.includes(kw))) return

    const style = window.getComputedStyle(el)
    if (style.position !== 'fixed') return

    const zIndex = parseInt(style.zIndex, 10)
    if (isNaN(zIndex) || zIndex < 1000) return

    const rect = el.getBoundingClientRect()
    if (rect.width >= window.innerWidth * 0.75 && rect.height >= window.innerHeight * 0.75) {
      el.style.display = 'none'
      cleanedAny = true
      chrome.runtime.sendMessage({
        type: 'POPUP_INTERCEPTED_BY_CONTENT',
        url: `overlay:${combined.slice(0, 50)}`
      }).catch(() => {})
    }
  })

  // Restore scrollbars if blocked by in-page modal
  if (restoreScroll && cleanedAny) {
    document.body.style.setProperty('overflow', 'auto', 'important')
    document.documentElement.style.setProperty('overflow', 'auto', 'important')
  }
}

function runBlockerCycle() {
  if (!popupBlockerEnabled || isCurrentSiteWhitelisted) return
  cleanClickjackingTraps()
  cleanInPageModals()
}

// Fetch initial config from background service worker
try {
  chrome.runtime.sendMessage({ type: 'GET_POPUP_BLOCKER_CONFIG' }, (response) => {
    if (response?.config) {
      popupBlockerEnabled = response.config.enabled
      blockModalOverlays = response.config.blockModalOverlays
      blockClickjacking = response.config.blockClickjacking
      restoreScroll = response.config.restoreScroll
      isCurrentSiteWhitelisted = checkHostnameWhitelisted(response.config.whitelist)
      if (popupBlockerEnabled && !isCurrentSiteWhitelisted) {
        injectWindowOpenHook()
        runBlockerCycle()
      }
    }
  })
} catch {}

// Sync settings updates in real time
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === 'local' && changes.mytabs_app_settings?.newValue) {
    const newSettings = changes.mytabs_app_settings.newValue
    if (newSettings.popupBlocker) {
      const config = newSettings.popupBlocker
      popupBlockerEnabled = config.enabled
      blockModalOverlays = config.blockModalOverlays
      blockClickjacking = config.blockClickjacking
      restoreScroll = config.restoreScroll
      isCurrentSiteWhitelisted = checkHostnameWhitelisted(config.whitelist)
      if (popupBlockerEnabled && !isCurrentSiteWhitelisted) {
        injectWindowOpenHook()
        runBlockerCycle()
      }
    }
    if (newSettings.immersiveTranslate) {
      updateImmersiveConfig(newSettings.immersiveTranslate)
    }
  }
})

// Initialize DOM media scan & immersive translator (popup blocker runs once config is fetched)
scanDOMMedia()

try {
  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    chrome.storage.local.get(['mytabs_app_settings'], (res) => {
      if (chrome.runtime?.lastError) return
      const settings = res?.mytabs_app_settings
      if (settings?.immersiveTranslate) {
        initImmersiveTranslation(settings.immersiveTranslate)
      } else {
        initImmersiveTranslation({
          enabled: true,
          selectionTranslate: true,
          tripleSpaceTranslate: true
        })
      }
    })
  }
} catch {}

let debounceTimer: number | null = null
const observer = new MutationObserver((mutations) => {
  // Fast-skip mutations that only affect MyTabs' own injected UI
  let hasRelevantChange = false
  for (let i = 0; i < mutations.length; i++) {
    const target = mutations[i].target as HTMLElement | null
    if (!target?.closest?.('[data-mytabs-ignore]')) {
      hasRelevantChange = true
      break
    }
  }
  if (!hasRelevantChange) return

  scheduleMediaScan()
  if (popupBlockerEnabled && !isCurrentSiteWhitelisted) {
    if (debounceTimer) clearTimeout(debounceTimer)
    debounceTimer = window.setTimeout(() => {
      debounceTimer = null
      runBlockerCycle()
    }, 600)
  }
})

observer.observe(document.documentElement, { childList: true, subtree: true })

// Runtime message listener for content script
chrome.runtime.onMessage.addListener((request, _sender, sendResponse) => {
  if (request.type === 'EXTRACT_PAGE_CONTENT') {
    const content = extractReadablePageText()
    sendResponse({
      title: document.title,
      url: window.location.href,
      content
    })
    return true
  }

  if (request.type === 'MANUAL_CLEAN_PAGE_OVERLAYS') {
    cleanClickjackingTraps()
    cleanInPageModals()
    document.body.style.setProperty('overflow', 'auto', 'important')
    document.documentElement.style.setProperty('overflow', 'auto', 'important')
    sendResponse({ success: true })
    return true
  }

  if (request.type === 'TOGGLE_PAGE_BILINGUAL') {
    const state = togglePageBilingualTranslation()
    sendResponse({ success: true, state })
    return true
  }

  if (request.type === 'TOGGLE_READER_MODE') {
    toggleReaderMode()
      .then((res) => sendResponse({ success: true, ...res }))
      .catch(() => sendResponse({ success: false, error: 'failed' }))
    return true
  }

  if (request.type === 'POPUP_BLOCKED_NOTICE') {
    showBlockedToast(request.isIncognito)
    sendResponse({ success: true })
    return true
  }

  if (request.type === 'UPDATE_IMMERSIVE_CONFIG' && request.config) {
    updateImmersiveConfig(request.config)
    sendResponse({ success: true })
    return true
  }
})
