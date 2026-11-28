// Pure In-Page Reader Mode (Shadow DOM isolated, cross-browser compatible)

const READER_HOST_ID = 'mytabs-reader-mode-host'
const READER_PREFS_KEY = 'mytabs_reader_prefs'

type ReaderTheme = 'light' | 'sepia' | 'dark'

interface ReaderPrefs {
  theme: ReaderTheme
  fontSize: number
}

let escHandler: ((e: KeyboardEvent) => void) | null = null
let prevHtmlOverflow = ''
let prevBodyOverflow = ''

const NOISE_SELECTORS = [
  'script', 'style', 'noscript', 'iframe', 'svg', 'canvas', 'form', 'button', 'input', 'select', 'textarea',
  'nav', 'header', 'footer', 'aside',
  '[role="navigation"]', '[role="banner"]', '[role="contentinfo"]', '[role="complementary"]',
  '.ad', '.ads', '.advert', '.advertisement', '.promo', '.sponsor',
  '.sidebar', '.side-bar', '.toc', '.table-of-contents',
  '.comment', '.comments', '#comments', '.reply', '.replies',
  '.share', '.social', '.related', '.recommend', '.recommended', '.breadcrumb', '.breadcrumbs'
]

const ARTICLE_CANDIDATE_SELECTORS = [
  'article',
  '[role="main"] article',
  'main article',
  '.article-content',
  '.article-body',
  '.post-content',
  '.entry-content',
  '.markdown-body',
  '.rich_media_content',
  '#js_content',
  '#article-content',
  '#article',
  'main',
  '[role="main"]'
]

function findBestArticleContainer(): HTMLElement | null {
  for (const selector of ARTICLE_CANDIDATE_SELECTORS) {
    const el = document.querySelector<HTMLElement>(selector)
    if (el && (el.innerText || '').trim().length >= 120) {
      return el
    }
  }

  // Fallback: score block containers by paragraph text density
  const blocks = document.querySelectorAll<HTMLElement>('div, section')
  let bestEl: HTMLElement | null = null
  let bestScore = 0

  blocks.forEach((el) => {
    if (el.closest('nav, header, footer, aside, [role="navigation"]')) return
    const pList = el.querySelectorAll('p')
    if (pList.length < 2) return
    let pTextLen = 0
    pList.forEach((p) => {
      pTextLen += (p.innerText || '').trim().length
    })
    const totalLen = (el.innerText || '').trim().length
    if (totalLen === 0) return
    const score = pTextLen * (pTextLen / totalLen)
    if (score > bestScore) {
      bestScore = score
      bestEl = el
    }
  })

  return bestEl || document.body
}

function sanitizeExtractedNode(root: HTMLElement): HTMLElement {
  const clone = root.cloneNode(true) as HTMLElement

  NOISE_SELECTORS.forEach((sel) => {
    clone.querySelectorAll(sel).forEach((el) => el.remove())
  })

  // Normalize images and strip unsafe/noisy attributes
  const allowedTags = new Set([
    'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
    'P', 'BR', 'HR', 'BLOCKQUOTE', 'PRE', 'CODE',
    'UL', 'OL', 'LI', 'DL', 'DT', 'DD',
    'STRONG', 'B', 'EM', 'I', 'U', 'S', 'DEL', 'MARK', 'SUB', 'SUP',
    'A', 'IMG', 'FIGURE', 'FIGCAPTION',
    'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD',
    'DIV', 'SECTION', 'SPAN'
  ])

  const walker = document.createTreeWalker(clone, NodeFilter.SHOW_ELEMENT)
  const elements: HTMLElement[] = []
  let node = walker.nextNode()
  while (node) {
    elements.push(node as HTMLElement)
    node = walker.nextNode()
  }

  for (const el of elements) {
    if (!allowedTags.has(el.tagName)) {
      el.remove()
      continue
    }

    if (el.tagName === 'IMG') {
      const lazySrc = el.getAttribute('data-src') || el.getAttribute('data-original') || el.getAttribute('src') || ''
      if (!lazySrc || lazySrc.startsWith('data:image/svg')) {
        el.remove()
        continue
      }
      try {
        const absUrl = new URL(lazySrc, window.location.href).href
        el.setAttribute('src', absUrl)
      } catch {
        el.remove()
        continue
      }
      el.setAttribute('loading', 'lazy')
    }

    if (el.tagName === 'A') {
      const href = el.getAttribute('href') || ''
      if (href && !href.startsWith('javascript:')) {
        try {
          el.setAttribute('href', new URL(href, window.location.href).href)
          el.setAttribute('target', '_blank')
          el.setAttribute('rel', 'noopener noreferrer')
        } catch {
          el.removeAttribute('href')
        }
      } else {
        el.removeAttribute('href')
      }
    }

    // Strip all attributes except essential semantic ones
    const keepAttrs = el.tagName === 'IMG'
      ? new Set(['src', 'alt', 'loading'])
      : el.tagName === 'A'
        ? new Set(['href', 'target', 'rel'])
        : new Set<string>()

    Array.from(el.attributes).forEach((attr) => {
      if (!keepAttrs.has(attr.name)) {
        el.removeAttribute(attr.name)
      }
    })
  }

  return clone
}

function getArticleTitle(container: HTMLElement): string {
  const h1 = container.querySelector('h1') || document.querySelector('h1')
  const h1Text = h1?.innerText?.trim()
  if (h1Text && h1Text.length >= 2 && h1Text.length <= 160) {
    return h1Text
  }
  return document.title || window.location.hostname
}

function loadPrefs(): Promise<ReaderPrefs> {
  return new Promise((resolve) => {
    const defaults: ReaderPrefs = { theme: 'dark', fontSize: 18 }
    try {
      if (typeof chrome !== 'undefined' && chrome.storage?.local) {
        chrome.storage.local.get([READER_PREFS_KEY], (res) => {
          const saved = res?.[READER_PREFS_KEY]
          if (saved) {
            resolve({
              theme: (['light', 'sepia', 'dark'].includes(saved.theme) ? saved.theme : 'dark') as ReaderTheme,
              fontSize: typeof saved.fontSize === 'number' ? Math.min(24, Math.max(15, saved.fontSize)) : 18
            })
          } else {
            resolve(defaults)
          }
        })
        return
      }
    } catch {}
    resolve(defaults)
  })
}

function savePrefs(prefs: ReaderPrefs) {
  try {
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      chrome.storage.local.set({ [READER_PREFS_KEY]: prefs })
    }
  } catch {}
}

export function closeReaderMode() {
  const existing = document.getElementById(READER_HOST_ID)
  if (existing) {
    existing.remove()
    document.documentElement.style.overflow = prevHtmlOverflow
    document.body.style.overflow = prevBodyOverflow
  }
  if (escHandler) {
    window.removeEventListener('keydown', escHandler)
    escHandler = null
  }
}

export async function toggleReaderMode(): Promise<{ active: boolean; title?: string; error?: string }> {
  const existing = document.getElementById(READER_HOST_ID)
  if (existing) {
    closeReaderMode()
    return { active: false }
  }

  const container = findBestArticleContainer()
  if (!container) {
    return { active: false, error: 'no_content' }
  }

  const cleaned = sanitizeExtractedNode(container)
  const plainText = (cleaned.innerText || '').trim()
  const hasImages = cleaned.querySelectorAll('img').length > 0

  if (plainText.length < 40 && !hasImages) {
    return { active: false, error: 'no_content' }
  }

  const title = getArticleTitle(container)
  const wordCount = plainText.replace(/\s+/g, '').length
  const readMinutes = Math.max(1, Math.round(wordCount / 400))
  const prefs = await loadPrefs()

  prevHtmlOverflow = document.documentElement.style.overflow
  prevBodyOverflow = document.body.style.overflow
  document.documentElement.style.overflow = 'hidden'
  document.body.style.overflow = 'hidden'

  const host = document.createElement('div')
  host.id = READER_HOST_ID
  host.setAttribute('data-mytabs-ignore', 'true')
  host.style.cssText = 'position:fixed;inset:0;z-index:2147483647;'

  const shadow = host.attachShadow({ mode: 'open' })

  const style = document.createElement('style')
  style.textContent = `
    :host { all: initial; }
    .reader-root {
      position: fixed;
      inset: 0;
      overflow-y: auto;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
      transition: background-color 0.2s ease, color 0.2s ease;
      line-height: 1.8;
    }
    .reader-root[data-theme="dark"] {
      background: #0f172a;
      color: #e2e8f0;
      --toolbar-bg: rgba(15, 23, 42, 0.9);
      --toolbar-border: rgba(148, 163, 184, 0.2);
      --muted: #94a3b8;
      --accent: #60a5fa;
      --code-bg: #1e293b;
      --quote-bg: rgba(51, 65, 85, 0.45);
      --btn-bg: #1e293b;
      --btn-hover: #334155;
    }
    .reader-root[data-theme="light"] {
      background: #ffffff;
      color: #1e293b;
      --toolbar-bg: rgba(255, 255, 255, 0.92);
      --toolbar-border: rgba(15, 23, 42, 0.1);
      --muted: #64748b;
      --accent: #2563eb;
      --code-bg: #f1f5f9;
      --quote-bg: #f8fafc;
      --btn-bg: #f1f5f9;
      --btn-hover: #e2e8f0;
    }
    .reader-root[data-theme="sepia"] {
      background: #f4ecd8;
      color: #3d3123;
      --toolbar-bg: rgba(244, 236, 216, 0.94);
      --toolbar-border: rgba(92, 71, 44, 0.16);
      --muted: #78654d;
      --accent: #b45309;
      --code-bg: #ebe0c6;
      --quote-bg: rgba(226, 213, 185, 0.6);
      --btn-bg: #e8dcc0;
      --btn-hover: #ddd0b0;
    }
    .toolbar {
      position: sticky;
      top: 0;
      z-index: 10;
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 10px 24px;
      background: var(--toolbar-bg);
      border-bottom: 1px solid var(--toolbar-border);
      backdrop-filter: blur(12px);
      font-size: 13px;
    }
    .toolbar-meta {
      color: var(--muted);
      display: flex;
      align-items: center;
      gap: 10px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .toolbar-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
    }
    .btn {
      border: 1px solid var(--toolbar-border);
      background: var(--btn-bg);
      color: inherit;
      padding: 5px 10px;
      border-radius: 8px;
      cursor: pointer;
      font-size: 12px;
      font-weight: 500;
      transition: background 0.15s ease;
    }
    .btn:hover { background: var(--btn-hover); }
    .btn.active {
      border-color: var(--accent);
      color: var(--accent);
    }
    .article-wrap {
      max-width: 740px;
      margin: 0 auto;
      padding: 40px 24px 80px;
    }
    .article-title {
      font-size: 1.85em;
      font-weight: 700;
      line-height: 1.35;
      margin: 0 0 12px;
    }
    .article-subtitle {
      font-size: 13px;
      color: var(--muted);
      padding-bottom: 24px;
      margin-bottom: 28px;
      border-bottom: 1px solid var(--toolbar-border);
    }
    .article-body {
      word-break: break-word;
    }
    .article-body h1, .article-body h2, .article-body h3, .article-body h4 {
      margin: 1.5em 0 0.6em;
      line-height: 1.4;
      font-weight: 600;
    }
    .article-body p {
      margin: 0 0 1.15em;
    }
    .article-body img {
      max-width: 100%;
      height: auto;
      border-radius: 10px;
      margin: 16px auto;
      display: block;
    }
    .article-body a {
      color: var(--accent);
      text-decoration: underline;
      text-underline-offset: 3px;
    }
    .article-body blockquote {
      margin: 1.2em 0;
      padding: 10px 16px;
      border-left: 4px solid var(--accent);
      background: var(--quote-bg);
      border-radius: 0 8px 8px 0;
    }
    .article-body pre {
      background: var(--code-bg);
      padding: 14px 16px;
      border-radius: 10px;
      overflow-x: auto;
      font-size: 0.88em;
      line-height: 1.55;
      margin: 1.2em 0;
    }
    .article-body code {
      background: var(--code-bg);
      padding: 2px 5px;
      border-radius: 4px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 0.9em;
    }
    .article-body pre code {
      background: transparent;
      padding: 0;
    }
    .article-body ul, .article-body ol {
      padding-left: 1.5em;
      margin: 0 0 1.15em;
    }
    .article-body table {
      width: 100%;
      border-collapse: collapse;
      margin: 1.2em 0;
      font-size: 0.92em;
    }
    .article-body th, .article-body td {
      border: 1px solid var(--toolbar-border);
      padding: 8px 10px;
      text-align: left;
    }
  `

  const root = document.createElement('div')
  root.className = 'reader-root'
  root.setAttribute('data-theme', prefs.theme)
  root.style.fontSize = `${prefs.fontSize}px`

  const toolbar = document.createElement('div')
  toolbar.className = 'toolbar'

  const meta = document.createElement('div')
  meta.className = 'toolbar-meta'
  meta.textContent = `MyTabs 阅读模式 · ${window.location.hostname} · 约 ${readMinutes} 分钟`

  const actions = document.createElement('div')
  actions.className = 'toolbar-actions'

  const themeOptions: { key: ReaderTheme; label: string }[] = [
    { key: 'light', label: '浅色' },
    { key: 'sepia', label: '护眼' },
    { key: 'dark', label: '深色' }
  ]

  const themeBtns: HTMLButtonElement[] = []
  themeOptions.forEach(({ key, label }) => {
    const btn = document.createElement('button')
    btn.className = `btn${prefs.theme === key ? ' active' : ''}`
    btn.textContent = label
    btn.addEventListener('click', () => {
      prefs.theme = key
      root.setAttribute('data-theme', key)
      themeBtns.forEach((b, i) => {
        b.classList.toggle('active', themeOptions[i].key === key)
      })
      savePrefs(prefs)
    })
    themeBtns.push(btn)
    actions.appendChild(btn)
  })

  const decBtn = document.createElement('button')
  decBtn.className = 'btn'
  decBtn.textContent = 'A-'
  decBtn.title = '缩小字号'
  decBtn.addEventListener('click', () => {
    prefs.fontSize = Math.max(15, prefs.fontSize - 1)
    root.style.fontSize = `${prefs.fontSize}px`
    savePrefs(prefs)
  })

  const incBtn = document.createElement('button')
  incBtn.className = 'btn'
  incBtn.textContent = 'A+'
  incBtn.title = '增大字号'
  incBtn.addEventListener('click', () => {
    prefs.fontSize = Math.min(24, prefs.fontSize + 1)
    root.style.fontSize = `${prefs.fontSize}px`
    savePrefs(prefs)
  })

  const closeBtn = document.createElement('button')
  closeBtn.className = 'btn'
  closeBtn.textContent = '退出阅读 (Esc)'
  closeBtn.addEventListener('click', closeReaderMode)

  actions.appendChild(decBtn)
  actions.appendChild(incBtn)
  actions.appendChild(closeBtn)

  toolbar.appendChild(meta)
  toolbar.appendChild(actions)

  const articleWrap = document.createElement('main')
  articleWrap.className = 'article-wrap'

  const titleEl = document.createElement('h1')
  titleEl.className = 'article-title'
  titleEl.textContent = title

  const subEl = document.createElement('div')
  subEl.className = 'article-subtitle'
  subEl.textContent = `原文链接：${window.location.href}`

  const bodyEl = document.createElement('div')
  bodyEl.className = 'article-body'
  while (cleaned.firstChild) {
    bodyEl.appendChild(cleaned.firstChild)
  }

  articleWrap.appendChild(titleEl)
  articleWrap.appendChild(subEl)
  articleWrap.appendChild(bodyEl)

  root.appendChild(toolbar)
  root.appendChild(articleWrap)

  shadow.appendChild(style)
  shadow.appendChild(root)
  document.documentElement.appendChild(host)

  escHandler = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      closeReaderMode()
    }
  }
  window.addEventListener('keydown', escHandler)

  return { active: true, title }
}
