/**
 * Early MAIN-world Popup Guard (runs at document_start before page scripts).
 * Intercepts window.open, programmatic anchor.click(), and relay/ad link clicks
 * BEFORE Chrome spawns a new tab.
 */
;(function () {
  if ((window as any).__mytabs_open_guarded) return
  ;(window as any).__mytabs_open_guarded = true

  let enabled = true
  let blockNewTabPopups = true
  let blockClickjacking = true
  let isWhitelisted = false

  // Listen for config sync from isolated content script
  window.addEventListener('mytabs_popup_config', (e: any) => {
    const cfg = e?.detail
    if (!cfg) return
    enabled = cfg.enabled !== false
    blockNewTabPopups = cfg.blockNewTabPopups !== false
    blockClickjacking = cfg.blockClickjacking !== false
    isWhitelisted = !!cfg.isWhitelisted
  })

  const SUSPICIOUS_PATTERNS: RegExp[] = [
    /popads/i,
    /popcash/i,
    /adsterra/i,
    /exoclick/i,
    /propellerads/i,
    /trafficjunky/i,
    /trafficstars/i,
    /juicyads/i,
    /plugrush/i,
    /doubleclick/i,
    /googleadservices/i,
    /adservice/i,
    /adclick/i,
    /adnxs/i,
    /adroll/i,
    /clickserve/i,
    /zeroredirect/i,
    /bet365/i,
    /1xbet/i,
    /adcolony/i,
    /clickbank/i,
    /popunder/i,
    /revenuehits/i,
    /hilltopads/i,
    /clickadu/i,
    /bidvertiser/i,
    /douytmvbf/i,
    /[?&](pop|popunder|ad_id|aff_id|click_id|sub_id|clickid)=/i,
    /[?&]utm_(source|medium)=pop/i,
    /\/pop-?up\//i,
    /\/pop-?under\//i,
    /\/click-?tracker\//i,
    /\/affiliate-?redirect/i,
    // Same-origin or external relay redirectors (e.g. /addons/s/wd/link.php?go=1&URL=...)
    /\/addons\/s\/wd\/link\.php/i,
    /\/link\.php\?.*(?:go=|url=)/i,
    /\/(?:go|jump|out)\.php\?.*(?:url|target|to)=/i
  ]

  function isSuspiciousUrl(urlStr: string): boolean {
    if (!urlStr) return false
    return SUSPICIOUS_PATTERNS.some((p) => p.test(urlStr))
  }

  function notifyBlocked(url: string) {
    try {
      window.dispatchEvent(new CustomEvent('mytabs_blocked_popup', { detail: { url } }))
    } catch {}
  }

  function isActive(): boolean {
    return enabled && !isWhitelisted
  }

  // 1. Intercept window.open before any page script can cache or call it
  const _origOpen = window.open
  let _lastOpen = 0

  const guardedOpen = function (this: any, url?: string | URL, target?: string, features?: string) {
    if (!isActive() || !blockNewTabPopups) {
      return _origOpen.apply(this, arguments as any)
    }

    const now = Date.now()
    const urlStr = String(url || '')

    if (isSuspiciousUrl(urlStr)) {
      notifyBlocked(urlStr)
      return null
    }

    // Block rapid popup floods (< 1200ms)
    if (now - _lastOpen < 1200) {
      notifyBlocked(urlStr || 'rapid-window.open')
      return null
    }

    _lastOpen = now
    return _origOpen.apply(this, arguments as any)
  }

  try {
    Object.defineProperty(window, 'open', {
      value: guardedOpen,
      writable: true,
      configurable: true
    })
  } catch {
    window.open = guardedOpen as any
  }

  // 2. Intercept programmatic anchor.click() used by popunder scripts
  const _origAnchorClick = HTMLAnchorElement.prototype.click
  HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
    if (isActive() && blockNewTabPopups) {
      const href = this.getAttribute('href') || this.href || ''
      if (isSuspiciousUrl(href)) {
        notifyBlocked(href)
        return
      }
      // Block detached off-screen synthetic <a target="_blank"> clicks
      if (!this.isConnected && this.target === '_blank' && href) {
        notifyBlocked(href)
        return
      }
    }
    return _origAnchorClick.apply(this, arguments as any)
  }

  // 3. Capture-phase click/touchstart guard (runs before jQuery/site handlers)
  window.addEventListener(
    'click',
    (e: MouseEvent) => {
      if (!isActive()) return
      const target = e.target as HTMLElement | null
      if (!target) return

      const anchor = target.closest?.('a') as HTMLAnchorElement | null
      if (anchor) {
        const href = anchor.getAttribute('href') || anchor.href || ''
        if (isSuspiciousUrl(href)) {
          e.preventDefault()
          e.stopImmediatePropagation()
          notifyBlocked(href)
          return
        }
        // Block clickjacking transparent full-screen/large <a> overlays before navigation
        if (blockClickjacking) {
          try {
            const style = window.getComputedStyle(anchor)
            if (
              (style.position === 'fixed' || style.position === 'absolute') &&
              parseInt(style.zIndex || '0', 10) >= 999 &&
              (style.opacity === '0' || style.visibility === 'hidden')
            ) {
              const rect = anchor.getBoundingClientRect()
              if (rect.width >= window.innerWidth * 0.4 && rect.height >= window.innerHeight * 0.4) {
                e.preventDefault()
                e.stopImmediatePropagation()
                anchor.remove()
                notifyBlocked(href || 'clickjack-overlay')
                return
              }
            }
          } catch {}
        }
      }
    },
    true
  )
})()
