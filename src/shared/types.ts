export interface BookmarkItem {
  id: string
  title: string
  url: string
  icon?: string
  bgColor?: string
  iconCustomized?: boolean // 用户通过「编辑图标」显式选择过图标/首字模式，自动迁移不得覆盖
  categoryId: string
  itemType?: 'url' | 'app' // 'url' = 网页网址 (默认), 'app' = 本机软件/自定义协议快捷方式
  isPrivate?: boolean
  encryptedData?: string // Ciphertext if sensitive
  openInIncognito?: boolean // Open in private incognito window
  isPinnedToTaskbar?: boolean // 是否钉选常驻到底部任务栏 (Pin to Taskbar Dock)
  notes?: string // 网址备注/备忘信息（仅编辑主页时查看与编辑）
}

export interface CategoryItem {
  id: string
  name: string
  icon?: string
  isPrivate?: boolean
  isLocked?: boolean
}

export interface SearchEngine {
  id: string
  name: string
  url: string
  icon?: string
  placeholder?: string
  isCustom?: boolean
}

export interface WallpaperConfig {
  type: 'bing' | 'color' | 'unsplash' | 'custom'
  value: string
  blur: number
  mask: number
  isPinned?: boolean
  pinnedTitle?: string
  pinnedDate?: string
  pinnedUrl?: string
}

export interface AISettings {
  provider: 'deepseek' | 'openai' | 'moonshot' | 'zhipu' | 'siliconflow' | 'custom'
  apiKey: string
  baseUrl: string
  model: string
  temperature: number
}

export interface PrivacyRule {
  id: string
  pattern: string
  action: 'delete_history' | 'incognito'
  enabled: boolean
}

export interface SniffedResource {
  id: string
  url: string
  tabId: number
  filename: string
  title?: string
  referer?: string
  pageUrl?: string
  type: 'video' | 'audio' | 'image' | 'm3u8' | 'other'
  size?: number
  sizeFormatted?: string
  mime?: string
  timestamp: number
  isChunk?: boolean
}

export interface OneDriveSyncConfig {
  hasDirectory: boolean
  directoryName?: string
  backupFileName?: string // 自定义备份文件名，默认 'mytabs_backup.json'
  lastSyncTime?: number   // 上次同步/备份落盘时间
  lastModifiedTime?: number // 本地配置最后修改时间
  autoSync: boolean
}

export type PetSkin = 'cat' | 'shiba' | 'rabbit' | 'robot'
export type PetStatus = 'idle' | 'focus' | 'reminding' | 'resting' | 'celebrating'

export interface ScheduleItem {
  id: string
  title: string
  startTime: string // "HH:mm" (24-hour format e.g. "09:00")
  endTime: string   // "HH:mm" (24-hour format e.g. "11:30")
  tag?: string      // "专注" | "工作" | "学习" | "休息" | "生活" | "规划" | etc.
  color?: string    // Hex code, e.g. "#6366f1"
  promptMessage?: string // 宠物询问提醒词
  enabled: boolean
  sound?: boolean
  remindMinutesBefore?: number // 0 = 准时, 5 = 提前5分钟
  completedDates?: string[]    // YYYY-MM-DD
}

export interface PetConfig {
  enabled: boolean
  visible: boolean             // 随时显示/隐藏宠物
  name: string                 // 宠物昵称，如 "小布丁"
  skin: PetSkin                // 皮肤外观
  soundEnabled: boolean        // 是否播放提示音
  soundVolume: number          // 音量 0 ~ 100
  notificationEnabled: boolean // 是否发送系统通知（跨标签页提醒）
  position: { x: number; y: number } // 屏幕拖拽坐标
  size: 'small' | 'medium' | 'large' // 尺寸
}

export type FixedReminderRepeat = 'none' | 'half_year' | 'yearly' | 'quarterly' | 'monthly'

export interface FixedReminderItem {
  id: string
  title: string
  targetDate: string // "YYYY-MM-DD"
  repeat: FixedReminderRepeat
  promptMessage?: string // 宠物提醒词
  url?: string // 相关快捷网址（可选，例如域名管理控制台）
  enabled: boolean
  lastNotifiedDate?: string // 上次提醒日期 "YYYY-MM-DD"，防止同一天内打开多个标签页反复弹窗打扰
  completedAt?: string // 上次标记完成时间
}

export interface PopupBlockerStats {
  totalBlocked: number
  todayBlocked: number
  lastDate: string // YYYY-MM-DD
}

export interface PopupBlockerConfig {
  enabled: boolean
  blockNewTabPopups: boolean       // 拦截未经许可的后台标签与弹出式广告 (Pop-ups & Pop-unders)
  blockModalOverlays: boolean      // 拦截页面内流氓遮罩与强制弹窗 (In-Page Modal Overlays)
  blockClickjacking: boolean       // 拦截透明全屏点击劫持 (Clickjacking)
  restoreScroll: boolean           // 页面被弹窗锁死时自动恢复滚动条
  whitelist: string[]              // 允许弹窗的站点域名白名单
  stats: PopupBlockerStats         // 拦截计数统计
}

export type SelectionTriggerMode = 'bubble' | 'direct' // 'bubble': 弹窗翻译(图标触发) | 'direct': 直接翻译(选中文本立即自动弹窗卡片)

export interface ImmersiveTranslateConfig {
  enabled: boolean
  targetLang: string // 默认 'zh-Hans'
  bilingualStyle: 'dashed' | 'block' | 'highlight'
  selectionTranslate: boolean // 划词翻译功能总开关
  selectionTriggerMode?: SelectionTriggerMode // 划词触发方式：'bubble' 弹窗翻译(悬浮图标) 或 'direct' 直接翻译
  selectionAdaptiveSize?: boolean // 弹窗自适应开关（根据长短句智能调整宽高并折叠长原文）
  selectionResizable?: boolean // 支持手动拉伸（允许拖拽右下角自由改变窗口大小）
  tripleSpaceTranslate: boolean // 输入框 3 次空格翻译
  grammarHighlight?: boolean // 划选英文段落自动以颜色标记英语语法 (默认开启)
  grammarDisplayMode?: 'syntax' | 'pos' | 'plain' // 默认语法标记模式：'syntax'(句子主干成分) 或 'pos'(词性分类) 或 'plain'(纯文本)
}

export interface VaultNoteItem {
  id: string
  title: string
  content: string
  category?: string // 便签类别/标签，如 "备忘", "工作", "私密", "灵感", "凭据"
  color?: string // 便签背景卡片主题色，Hex 格式，如 #f59e0b
  isPinned?: boolean // 是否置顶便签
  createdAt: number // 创建时间戳
  updatedAt: number // 最后更新时间戳
}

export interface AppSettings {
  version: string
  categories: CategoryItem[]
  bookmarks: BookmarkItem[]
  wallpaper: WallpaperConfig
  ai: AISettings
  privacyRules: PrivacyRule[]
  oneDrive: OneDriveSyncConfig
  popupBlocker?: PopupBlockerConfig
  immersiveTranslate?: ImmersiveTranslateConfig
  showHotNews?: boolean
  salt?: string // PBKDF2 salt for private vault
  vaultVerifier?: string // Encrypted test string to verify unlock password
  vaultAutoLockMinutes?: number // 个人空间解开后再次自动锁上的时间限制 (分钟，0为不自动上锁)
  showVaultCountdown?: boolean // 是否在个人空间显示自动锁定倒计时 (默认开启)
  enableVaultUrlChecker?: boolean // 是否在个人空间底部显示网址可用性检查工具
  vaultNotes?: VaultNoteItem[] // 个人空间专属私密记事本独立存储区 (备份文件独立划分区域)
  pet?: PetConfig
  schedules?: ScheduleItem[]
  fixedReminders?: FixedReminderItem[]
  searchEngines?: SearchEngine[]
  defaultSearchEngineId?: string
}
