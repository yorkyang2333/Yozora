import { proxy } from 'valtio/vanilla'
import type { Locale } from '@yozora/contracts'
export const languages: Locale[] = ['zh-CN', 'zh-TW', 'en', 'ja']
export const labels = ['简体中文', '繁體中文', 'English', '日本語']
export const embedded = new URLSearchParams(location.search).get('embed') === '1'
export const isStatic = import.meta.env.MODE === 'static'
export function read<T>(key: string, fallback: T): T {
  try {
    return embedded ? fallback : (JSON.parse(localStorage.getItem('yozora.' + key) ?? 'null') ?? fallback)
  } catch {
    return fallback
  }
}
export function save(key: string, value: unknown) {
  if (!embedded)
    try {
      localStorage.setItem('yozora.' + key, JSON.stringify(value))
    } catch {
      /* private mode */
    }
}
export function matchLanguage(tag: string): Locale {
  if (/^zh/i.test(tag)) return /tw|hk|hant|mo/i.test(tag) ? 'zh-TW' : 'zh-CN'
  return tag.startsWith('ja') ? 'ja' : tag.startsWith('en') ? 'en' : 'zh-CN'
}
export const locale = proxy({ current: read<Locale>('locale', matchLanguage(navigator.language)) })
export function setLanguage(language: Locale) {
  if (!languages.includes(language)) return
  locale.current = language
  document.documentElement.lang = language
  save('locale', language)
}
const messages = {
  companion: ['陪伴角色', '陪伴角色', 'Companion', 'パートナー'],
  view: ['朝向', '朝向', 'View', '向き'],
  front: ['正面', '正面', 'Front', '正面'],
  side: ['侧身', '側身', 'Side', '横向き'],
  rear: ['背影', '背影', 'Back', '後ろ姿'],
  authorCredits: ['素材与署名', '素材與署名', 'Artwork credits', '素材とクレジット'],
  artMissing: [
    '立绘暂时无法加载，恢复连接后会自动重试。',
    '立繪暫時無法載入，恢復連線後會自動重試。',
    'Portrait unavailable. We’ll retry when you’re back online.',
    '立ち絵を読み込めません。再接続後に自動で再試行します。',
  ],
  sceneSnow: ['山城雪景', '山城雪景', 'Snowy valley', '雪の山里'],
  viewMode: ['显示方式', '顯示方式', 'View mode', '表示形式'],
  audioHeading: ['混音', '混音', 'Mixer', 'ミキサー'],
  general: ['偏好设置', '偏好設定', 'Preferences', '環境設定'],
  sending: ['发送中…', '傳送中…', 'Sending…', '送信中…'],
  charging: ['蓄力中', '蓄力中', 'Charging', 'チャージ中'],
  choose: ['选择角色', '選擇角色', 'Select companion', 'キャラクターを選択'],
  plus: ['放大', '放大', 'Zoom in', '拡大'],
  minus: ['缩小', '縮小', 'Zoom out', '縮小'],
  air: [
    '天色晴好，一起去看看远山吧。',
    '天色晴好，一起去看看遠山吧。',
    'A clear sky. Shall we look beyond the hills?',
    '晴れたね。遠くの山を見に行こう。',
  ],
  retryImage: ['重新加载', '重新載入', 'Retry', '再読み込み'],
  greetingTitle: ['Happy New Year', 'Happy New Year', 'Happy New Year', 'Happy New Year'],
  messageLabel: ['祝福内容', '祝福內容', 'Greeting text', 'メッセージ本文'],
  portraitNames: [
    '智谱,千问,混元,豆包',
    '智譜,千問,混元,豆包',
    'GLM,Qwen,Hunyuan,Doubao',
    'GLM,Qwen,Hunyuan,Doubao',
  ],
  until: ['距离 {0} 年还有', '距離 {0} 年還有', 'Until {0}', '{0} 年まであと'],
  day: ['天', '天', 'days', '日'],
  // The four uppercase markers are part of the dial in every locale.
  days: ['days', 'days', 'days', 'days'],
  hours: ['hours', 'hours', 'hours', 'hours'],
  minutes: ['minutes', 'minutes', 'minutes', 'minutes'],
  seconds: ['seconds', 'seconds', 'seconds', 'seconds'],
  thanks: ['这一年，辛苦了。', '這一年，辛苦了。', 'You’ve come a long way.', '今年も、おつかれさま。'],
  snowline: [
    '愿每一份期待，都如期而至。',
    '願每一份期待，都如期而至。',
    'May your wishes find their way.',
    '願いが届きますように。',
  ],
  last: [
    '一起，等新年的第一束光。',
    '一起，等新年的第一束光。',
    'Let’s wait for the first light.',
    '新しい光を、一緒に。',
  ],
  newyear: ['新年快乐', '新年快樂', 'Happy New Year', 'あけましておめでとう'],
  holiday: [
    '圣诞快乐，今夜有你。',
    '聖誕快樂，今夜有你。',
    'Merry Christmas, under one sky.',
    '星空のメリークリスマス。',
  ],
  ended: ['活动已结束', '活動已結束', 'Event ended', 'イベントは終了しました'],
  online: ['{0} 人在线', '{0} 人在線', '{0} online', '{0} 人が参加中'],
  compact: ['{0} 在线', '{0} 在線', '{0} online', '{0} 人'],
  offline: ['离线', '離線', 'Offline', 'オフライン'],
  device: ['设备时间', '裝置時間', 'Device time', '端末時刻'],
  server: ['服务器时间', '伺服器時間', 'Server time', 'サーバー時刻'],
  holdover: ['上次校时', '上次校時', 'Last sync', '前回の同期'],
  beijing: ['北京时间', '北京時間', 'Beijing', '北京時間'],
  winter: ['山城冬夜', '山城冬夜', 'Snowy valley', '山の街の冬夜'],
  coast: ['海边小镇', '海邊小鎮', 'Seaside town', '海辺の街'],
  sound: ['声音', '聲音', 'Audio', 'サウンド'],
  scene: ['场景', '場景', 'Scene', 'シーン'],
  settings: ['设置', '設定', 'Settings', '設定'],
  full: ['全屏', '全螢幕', 'Fullscreen', '全画面'],
  blessing: ['发送祝福', '傳送祝福', 'Send a greeting', 'メッセージ'],
  wishes: ['许愿星图', '許願星圖', 'Wish map', '願いの星図'],
  wish: ['许下心愿', '許下心願', 'Make a wish', '星に願いを'],
  first: ['点亮第一颗心愿星', '點亮第一顆心願星', 'Light the first star', '最初の星を灯そう'],
  starCount: ['共 {0} 颗心愿星', '共 {0} 顆心願星', '{0} wish stars', '願いの星 {0} 個'],
  starMap: ['星图', '星圖', 'Map', '星図'],
  list: ['列表', '清單', 'List', 'リスト'],
  back: ['返回', '返回', 'Back', '戻る'],
  close: ['关闭', '關閉', 'Close', '閉じる'],
  center: ['定位', '定位', 'Center', '中央に戻す'],
  more: ['加载更多', '載入更多', 'Load more', 'もっと見る'],
  like: ['喜欢', '喜歡', 'Like', 'いいね'],
  report: ['举报', '檢舉', 'Report', '報告'],
  reported: ['已提交审核', '已提交審核', 'Sent to moderation', '審査に送りました'],
  remove: ['删除', '刪除', 'Delete', '削除'],
  alias: ['昵称', '暱稱', 'Nickname', 'ニックネーム'],
  anonymous: ['匿名', '匿名', 'Anonymous', '匿名'],
  sent: ['已送往夜空', '已送往夜空', 'Sent to the stars', '星空に届けました'],
  pending: ['等待审核，暂未公开', '等待審核，暫未公開', 'Awaiting review, still private', '審査中・非公開'],
  retry: [
    '发送失败，草稿已保留',
    '傳送失敗，草稿已保留',
    'Couldn’t send. Draft saved.',
    '送信できません。下書きを保存しました',
  ],
  busy: ['请稍后再试', '請稍後再試', 'Try again shortly', '少し待ってお試しください'],
  paused: ['互动已暂停', '互動已暫停', 'Interaction paused', '交流は一時停止中です'],
  preview: ['仅自己可见', '僅自己可見', 'Private preview', '自分だけのプレビュー'],
  replay: ['回放演出', '重播演出', 'Replay show', 'もう一度見る'],
  rehearse: [
    '预演跨年 · 从最后 12 秒开始',
    '預演跨年 · 從最後 12 秒開始',
    'Rehearse the last 12 seconds',
    '残り12秒からリハーサル',
  ],
  zone: ['时区', '時區', 'Time zone', 'タイムゾーン'],
  language: ['语言', '語言', 'Language', '言語'],
  auto: ['自动', '自動', 'Auto', '自動'],
  weather: ['天气', '天氣', 'Weather', '天気'],
  clear: ['晴', '晴', 'Clear', '晴れ'],
  snow: ['飘雪', '飄雪', 'Snow', '雪'],
  rain: ['细雨', '細雨', 'Rain', '雨'],
  character: ['夜空陪伴', '夜空陪伴', 'Companion', '夜空と一緒に'],
  reduced: ['减少动态', '減少動態', 'Reduce motion', '動きを減らす'],
  projection: ['投影模式', '投影模式', 'Projector mode', '投影モード'],
  follow: ['跟随导演', '跟隨導演', 'Follow director', '演出に合わせる'],
  quiet: ['静谧', '靜謐', 'Quiet', '静か'],
  standard: ['标准', '標準', 'Standard', '標準'],
  lively: ['热闹', '熱鬧', 'Lively', 'にぎやか'],
  activity: ['互动模式', '互動模式', 'Activity', '交流モード'],
  quality: ['画质', '畫質', 'Quality', '画質'],
  low: ['省电', '省電', 'Eco', '省電力'],
  high: ['高', '高', 'High', '高'],
  ultra: ['极致', '極致', 'Ultra', '最高'],
  firework: ['烟花', '煙火', 'Fireworks', '花火'],
  chrysanthemum: ['菊花', '菊花', 'Chrysanthemum', '菊'],
  heart: ['爱心', '愛心', 'Heart', 'ハート'],
  willow: ['金柳', '金柳', 'Willow', '柳'],
  star: ['星星', '星星', 'Star', '星'],
  fireHint: [
    '轻触天空发射，长按蓄力',
    '輕觸天空發射，長按蓄力',
    'Tap the sky or hold to charge',
    '空をタップ、長押しで大きく',
  ],
  ambient: ['环境', '環境', 'Ambience', '環境音'],
  effects: ['音效', '音效', 'Effects', '効果音'],
  countdown: ['倒数', '倒數', 'Countdown', 'カウントダウン'],
  music: ['音乐', '音樂', 'Music', '音楽'],
  localMusic: ['选择本机音乐', '選擇本機音樂', 'Choose local music', '端末の音楽を選択'],
  climax: ['高潮位置（秒）', '高潮位置（秒）', 'Climax (s)', 'サビの位置（秒）'],
  memory: ['年度回忆', '年度回憶', 'Memories', '一年の思い出'],
  happy: ['开心', '開心', 'Joy', '喜び'],
  regret: ['遗憾', '遺憾', 'Regret', '心残り'],
  grateful: ['感谢', '感謝', 'Gratitude', '感謝'],
  next: ['来年愿望', '來年願望', 'Next year', '来年の願い'],
  private: [
    '仅保存在本机，投影与分享时隐藏',
    '僅儲存在本機，投影與分享時隱藏',
    'On this device only. Hidden when projecting or sharing.',
    'この端末のみに保存。投影・共有時は非表示',
  ],
  remember: ['在演出中显示', '在演出中顯示', 'Show during countdown', '演出で表示'],
  save: ['保存', '儲存', 'Save', '保存'],
  clearAll: ['全部清除', '全部清除', 'Clear all', 'すべて消去'],
  saved: ['已保存', '已儲存', 'Saved', '保存しました'],
  pack: ['离线包', '離線包', 'Offline pack', 'オフラインパック'],
  cache: ['保存当前场景', '儲存目前場景', 'Save current scene', 'このシーンを保存'],
  share: ['分享', '分享', 'Share', '共有'],
  video: ['录制 15 秒无声场景', '錄製 15 秒無聲場景', 'Record 15s · silent', '15 秒録画・音声なし'],
  download: ['下载', '下載', 'Download', 'ダウンロード'],
  card: ['贺卡', '賀卡', 'Card', 'カード'],
  wallpaper: ['壁纸', '桌布', 'Wallpaper', '壁紙'],
  poster: ['海报', '海報', 'Poster', 'ポスター'],
  signature: ['署名', '署名', 'Signature', '署名'],
  watermark: ['水印', '浮水印', 'Watermark', '透かし'],
  awake: ['防止熄屏', '防止熄屏', 'Keep screen awake', '画面を常時点灯'],
  tilt: ['倾斜视差', '傾斜視差', 'Tilt to look around', '傾きで視点移動'],
  unsupported: [
    '当前设备或网络暂不可用',
    '目前裝置或網路暫不可用',
    'Unavailable on this device or network',
    '端末またはネットワークで利用不可',
  ],
  source: ['源代码', '原始碼', 'Source code', 'ソースコード'],
  previous: ['上一个场景', '上一個場景', 'Previous scene', '前のシーン'],
  following: ['下一个场景', '下一個場景', 'Next scene', '次のシーン'],
  time: ['时间', '時間', 'Time', '時刻'],
  progress: ['今年已过 {0}%', '今年已過 {0}%', '{0}% of this year', '今年の {0}% が経過'],
  extras: ['彩蛋', '彩蛋', 'Surprises', 'お楽しみ'],
  birthday: ['生日（月日）', '生日（月日）', 'Birthday (MM-DD)', '誕生日（月日）'],
  celebrate: ['生日快乐', '生日快樂', 'Happy birthday', '誕生日おめでとう'],
  trajectory: ['轨迹', '軌跡', 'Path', '軌道'],
  left: ['向左', '向左', 'Left', '左へ'],
  right: ['向右', '向右', 'Right', '右へ'],
  hear: ['点击开启声音', '點擊開啟聲音', 'Tap for sound', 'タップで音をオン'],
  snowTouch: [
    '接住了。今年的最后一片雪，送给你。',
    '接住了。今年的最後一片雪，送給你。',
    'Caught one. The last snowflake of the year is yours.',
    'つかまえた。今年最後の雪を、君に。',
  ],
  rainy: [
    '听，屋檐也在数着时间。',
    '聽，屋簷也在數著時間。',
    'Listen. The rain is counting with us.',
    'ほら、雨も一緒に数えてる。',
  ],
  waves: [
    '下一班车来之前，再听一会儿海吧。',
    '下一班車來之前，再聽一會兒海吧。',
    'Let’s listen to the waves until the next train.',
    '次の電車まで、波の音を聴こう。',
  ],
  night: [
    '夜深了，陪你再看一会儿星星。',
    '夜深了，陪你再看一會兒星星。',
    'It’s late. Let’s watch a few more stars.',
    'もう遅いね。あと少しだけ星を見よう。',
  ],
  morning: [
    '天亮以前，许个愿吧。',
    '天亮以前，許個願吧。',
    'Make a wish before daybreak.',
    '夜が明ける前に願いごとを。',
  ],
  history: ['祝福列表', '祝福清單', 'Greetings', 'メッセージ一覧'],
}
export type Key = keyof typeof messages
export const t = (key: Key, v: string | number = '') =>
  messages[key][languages.indexOf(locale.current)].replace('{0}', String(v))
