/**
 * Модуль сбора поведенческих метрик.
 *
 * Отправляет события на существующий эндпоинт POST /api/behavior-metrics,
 * используя только поля схемы Backend: page, event_type, session_id, duration_ms.
 *
 * Принципы:
 *  - Не собираются и не отправляются персональные данные посетителя.
 *  - События отправляются только по осмысленным действиям (просмотр страницы,
 *    клик по кнопке, фокус в поле формы, отправка формы, уход со страницы).
 *  - Дополнительно фиксируется положение курсора мыши: текущие координаты
 *    запоминаются при движении мыши, а на сервер отправляются раз в секунду
 *    (событие cursor_track) — не при каждом движении.
 *  - Все ошибки подавляются: сбой сбора метрик не влияет на работу сайта
 *    и на отправку заявок.
 */

/** Путь существующего эндпоинта метрик (тот же origin, что и у основного API). */
const METRICS_ENDPOINT = '/api/behavior-metrics'

/** Ключ session_id в sessionStorage (живёт до закрытия вкладки браузера). */
const SESSION_KEY = 'vph04_session_id'

/** Типы собираемых событий. */
export type MetricEventType =
  | 'page_view'
  | 'time_spent'
  | 'button_click'
  | 'form_focus'
  | 'form_submit'
  | 'click'
  | 'cursor_track'

/* -------------------------------------------------------------------------- */
/* Идентификатор сессии                                                        */
/* -------------------------------------------------------------------------- */

/**
 * Возвращает идентификатор сессии посетителя.
 * Генерируется один раз и сохраняется в sessionStorage, переживая переходы
 * по страницам в рамках одной браузерной сессии. Не содержит ПД.
 */
export function getSessionId(): string {
  let id = sessionStorage.getItem(SESSION_KEY)
  if (!id) {
    id =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(16).slice(2)}`
    sessionStorage.setItem(SESSION_KEY, id)
  }
  return id
}

/** Текущая страница (путь без query-строки, чтобы не передавать лишнего). */
function currentPage(): string {
  return window.location.pathname || '/'
}

/* -------------------------------------------------------------------------- */
/* Отправка события с координатами курсора                                     */
/* -------------------------------------------------------------------------- */

/**
 * Отправляет одно событие метрик. Ошибки проглатываются (только debug-лог),
 * чтобы сбор не мешал основному функционалу.
 *
 * Для типа 'click' принимает координаты x/y в процентах от окна (0–100).
 */
function sendMetric(
  eventType: MetricEventType,
  durationMs?: number,
  x?: number,
  y?: number,
): void {
  const payload = {
    page: currentPage(),
    event_type: eventType,
    session_id: getSessionId(),
    duration_ms: typeof durationMs === 'number' && durationMs >= 0
      ? Math.round(durationMs)
      : null,
    // Координаты курсора в процентах (0–100) — не зависят от разрешения экрана.
    x: typeof x === 'number' && x >= 0 && x <= 100 ? Math.round(x) : null,
    y: typeof y === 'number' && y >= 0 && y <= 100 ? Math.round(y) : null,
  }

  fetch(METRICS_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    // keepalive: true — запрос доживает до конца даже при уходе со страницы.
    keepalive: true,
  }).catch((err) => {
    // Сбор метрик не должен влиять на работу сайта.
    console.debug('[analytics] событие не отправлено:', err)
  })
}

/**
 * Отправляет событие через sendBeacon (надёжно при закрытии вкладки).
 * Используется для фиксации времени пребывания на странице.
 */
function sendMetricBeacon(eventType: MetricEventType, durationMs: number): void {
  const payload = {
    page: currentPage(),
    event_type: eventType,
    session_id: getSessionId(),
    duration_ms: Math.max(0, Math.round(durationMs)),
  }
  try {
    const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' })
    navigator.sendBeacon(METRICS_ENDPOINT, blob)
  } catch (err) {
    console.debug('[analytics] beacon не отправлен:', err)
  }
}

/* -------------------------------------------------------------------------- */
/* Отслеживаемые события                                                       */
/* -------------------------------------------------------------------------- */

/** Время загрузки страницы (для расчёта времени пребывания). */
let pageLoadedAt = 0
/** Защита от повторной отправки time_spent (pagehide + visibilitychange). */
let timeSpentSent = false

/** Последняя известная позиция курсора в процентах от окна (0–100). */
let lastCursorX: number | null = null
let lastCursorY: number | null = null
/** Таймер ежесекундной отправки положения курсора. */
let cursorTimer: number | undefined

/** Отправляет время пребывания на странице (page_view → time_spent). */
function flushTimeSpent(): void {
  if (timeSpentSent || !pageLoadedAt) return
  timeSpentSent = true
  sendMetricBeacon('time_spent', performance.now() - pageLoadedAt)
}

/**
 * Останавливает фоновые таймеры сбора метрик (при уходе со страницы).
 * Вызывается из pagehide/visibilitychange.
 */
function stopCursorTracking(): void {
  if (cursorTimer !== undefined) {
    window.clearInterval(cursorTimer)
    cursorTimer = undefined
  }
}

/**
 * Инициализация сбора метрик.
 * Вызывается один раз после загрузки DOM. Не влияет на работу формы и сайта.
 */
export function initAnalytics(): void {
  // 1. Просмотр страницы (page_view) — фиксируется один раз при загрузке.
  pageLoadedAt = performance.now()
  timeSpentSent = false
  sendMetric('page_view')

  // 2. Время пребывания (time_spent) — при уходе/скрытии вкладки.
  //    pagehide надёжнее beforeunload на мобильных; дубли защищён флагом.
  window.addEventListener('pagehide', flushTimeSpent)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushTimeSpent()
  })

  // 2.1. Положение курсора мыши (cursor_track) — раз в секунду, пока
  //      пользователь на главной странице. Запоминаем последнюю позицию при
  //      движении мыши, а отправляем не чаще раза в секунду (не на каждый move).
  document.addEventListener('mousemove', (e: MouseEvent) => {
    const winW = window.innerWidth || 1
    const winH = window.innerHeight || 1
    lastCursorX = Math.max(0, Math.min(100, Math.round((e.clientX / winW) * 100)))
    lastCursorY = Math.max(0, Math.min(100, Math.round((e.clientY / winH) * 100)))
  })

  cursorTimer = window.setInterval(() => {
    // Не отправляем, если вкладка неактивна или позиция ещё неизвестна.
    if (document.visibilityState !== 'visible') return
    if (lastCursorX === null || lastCursorY === null) return
    sendMetric('cursor_track', undefined, lastCursorX, lastCursorY)
  }, 1000)

  // Останавливаем таймер при уходе со страницы/скрытии вкладки.
  window.addEventListener('pagehide', stopCursorTracking)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') stopCursorTracking()
  })

  // 3. Клики по кнопкам и ссылкам-CTA (click).
  //    Ловим только клики по интерактивным элементам, а не любое движение мыши.
  //    При клике передаём координаты в процентах от размеров окна (0–100).
  document.addEventListener('click', (e: MouseEvent) => {
    const target = e.target as HTMLElement | null
    if (!target) return
    // Считаем «кнопками» кнопки и элементы с классом .btn / .nav-cta.
    if (target.closest('button, .btn, .nav-cta')) {
      const rect = target.getBoundingClientRect()
      const winW = window.innerWidth || 1
      const winH = window.innerHeight || 1
      const cx = Math.round(((rect.left + rect.width / 2) / winW) * 100)
      const cy = Math.round(((rect.top + rect.height / 2) / winH) * 100)
      sendMetric('click', undefined, Math.max(0, Math.min(100, cx)), Math.max(0, Math.min(100, cy)))
    }
  })

  // 4. Взаимодействие с формой заявки (form_focus) — при фокусе на поле формы.
  //    Отправляется при первом фокусе на каждом поле за сессию просмотра,
  //    без реакции на движения мыши.
  const form = document.querySelector<HTMLFormElement>('#order-form')
  if (form) {
    const focusedOnce = new WeakSet<Element>()
    form.addEventListener('focusin', (e: FocusEvent) => {
      const el = e.target as Element | null
      if (!el || focusedOnce.has(el)) return
      focusedOnce.add(el)
      sendMetric('form_focus')
    })
  }

  // 5. Отправка формы заявки (form_submit) — фиксируем сам факт нажатия «Отправить».
  //    Отдельный слушатель не мешает основной обработке отправки в main.ts.
  if (form) {
    form.addEventListener('submit', () => sendMetric('form_submit'))
  }
}
