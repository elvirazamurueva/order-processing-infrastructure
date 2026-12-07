/**
 * Админ-панель (/admin): авторизация через JWT и управление услугами
 * (просмотр, добавление, редактирование и удаление) через API /api/admin-settings.
 *
 * Услуги определяются записями, ключ которых начинается с "service_".
 * Новые записи создаются только по действию администратора — автоматических
 * дубликатов не создаётся.
 *
 * При отсутствии авторизации показывается форма входа (или регистрации первого
 * администратора). После успешного входа открывается панель управления услугами.
 */

import {
  fetchAdminSettings,
  createAdminSetting,
  updateAdminSetting,
  deleteAdminSetting,
  checkAdminsExist,
  registerAdmin,
  loginAdmin,
  fetchCurrentUser,
  clearToken,
  getToken,
  fetchApplications,
  updateApplicationStatus,
  fetchAnalyticsSummary,
  fetchPageStats,
  fetchHeatmap,
  type AdminSetting,
  type ApplicationFull,
  type HeatmapPoint,
} from './api'

/* -------------------------------------------------------------------------- */
/* Утилиты                                                                    */
/* -------------------------------------------------------------------------- */

/** Возвращает элемент по CSS-селектору с проверкой типа. */
function q<T extends Element>(selector: string): T {
  const el = document.querySelector(selector)
  if (!el) throw new Error(`Элемент не найден: ${selector}`)
  return el as T
}

/** Экранирует HTML для безопасной вставки текста. */
function escapeHtml(text: string): string {
  const div = document.createElement('div')
  div.textContent = text
  return div.innerHTML
}

/**
 * Генерирует уникальный ключ услуги на основе названия (транслитерация +
 * суффикс времени), чтобы избежать коллизий и дублей.
 */
function generateServiceKey(name: string): string {
  const translit: Record<string, string> = {
    а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh',
    з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o',
    п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts',
    ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu',
    я: 'ya',
  }
  const base = name
    .toLowerCase()
    .split('')
    .map((ch) => translit[ch] ?? ch)
    .join('')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40)
  const suffix = Date.now().toString(36)
  return `service_${base || 'new'}_${suffix}`
}

/* -------------------------------------------------------------------------- */
/* Состояние                                                                  */
/* -------------------------------------------------------------------------- */

/** id редактируемой услуги (null — режим добавления). */
let editingId: number | null = null

/* -------------------------------------------------------------------------- */
/* Уведомления                                                                */
/* -------------------------------------------------------------------------- */

let alertTimer: number | undefined

/** Показывает уведомление в админ-панели (успех/ошибка). */
function showAlert(text: string, success: boolean): void {
  const alertEl = q<HTMLElement>('#admin-alert')
  alertEl.textContent = text
  alertEl.className = `alert ${success ? 'alert-success' : 'alert-error'}`
  alertEl.hidden = false

  if (alertTimer) window.clearTimeout(alertTimer)
  alertTimer = window.setTimeout(() => {
    alertEl.hidden = true
  }, 4000)
}

/* -------------------------------------------------------------------------- */
/* Авторизация                                                                */
/* -------------------------------------------------------------------------- */

/**
 * Показывает форму авторизации и скрывает панель управления услугами.
 * При adminsExist=false показывает блок регистрации первого администратора.
 */
async function showAuthView(): Promise<void> {
  q<HTMLElement>('#admin-panel').hidden = true
  q<HTMLElement>('#auth-view').hidden = false

  const adminsExist = await checkAdminsExist().catch(() => true)

  const registerSection = q<HTMLElement>('#auth-register')
  const loginSection = q<HTMLElement>('#auth-login')
  const title = q<HTMLElement>('#auth-title')
  const subtitle = q<HTMLElement>('#auth-subtitle')

  if (!adminsExist) {
    // Регистрация первого администратора.
    title.textContent = 'Создание первого администратора'
    subtitle.textContent =
      'В базе ещё нет администраторов. Создайте учётную запись — после этого публичная регистрация будет закрыта.'
    registerSection.hidden = false
    loginSection.hidden = true
  } else {
    title.textContent = 'Вход в админ-панель'
    subtitle.textContent = 'Введите логин и пароль администратора.'
    registerSection.hidden = true
    loginSection.hidden = false
  }
}

/**
 * Показывает панель управления и скрывает форму авторизации.
 * Открывает вкладку «Услуги» и загружает данные.
 */
function showAdminView(username: string): void {
  q<HTMLElement>('#auth-view').hidden = true
  q<HTMLElement>('#admin-panel').hidden = false
  q<HTMLElement>('#admin-username').textContent = username
  switchTab('services')
}

/**
 * Выход из аккаунта: удаляет токен и возвращает форму входа.
 */
function logout(): void {
  clearToken()
  showAlert('Вы вышли из аккаунта.', true)
  showAuthView()
}

/**
 * Обрабатывает ошибку 401: очищает токен и возвращает форму входа.
 * Возвращает true, если ошибка обработана как 401.
 */
function handleUnauthorized(err: unknown): boolean {
  const status = (err as Error & { status?: number })?.status
  if (status === 401) {
    clearToken()
    showAuthView()
    return true
  }
  return false
}

/**
 * Инициализация обработчиков форм входа и регистрации.
 */
function initAuthForms(): void {
  // Форма входа.
  q<HTMLFormElement>('#login-form').addEventListener('submit', async (e) => {
    e.preventDefault()
    const username = q<HTMLInputElement>('#login-username').value.trim()
    const password = q<HTMLInputElement>('#login-password').value

    const btn = q<HTMLButtonElement>('#login-btn')
    btn.disabled = true
    btn.textContent = 'Вход…'

    try {
      const admin = await loginAdmin(username, password)
      q<HTMLInputElement>('#login-password').value = ''
      showAdminView(admin.username)
    } catch (err) {
      showAlert(err instanceof Error ? err.message : 'Ошибка входа.', false)
    } finally {
      btn.disabled = false
      btn.textContent = 'Войти'
    }
  })

  // Форма регистрации первого администратора.
  q<HTMLFormElement>('#register-form').addEventListener('submit', async (e) => {
    e.preventDefault()
    const username = q<HTMLInputElement>('#register-username').value.trim()
    const password = q<HTMLInputElement>('#register-password').value
    const confirm = q<HTMLInputElement>('#register-password-confirm').value

    if (password !== confirm) {
      showAlert('Пароли не совпадают.', false)
      return
    }

    const btn = q<HTMLButtonElement>('#register-btn')
    btn.disabled = true
    btn.textContent = 'Создание…'

    try {
      await registerAdmin(username, password)
      const admin = await loginAdmin(username, password)
      q<HTMLInputElement>('#register-password').value = ''
      q<HTMLInputElement>('#register-password-confirm').value = ''
      showAdminView(admin.username)
    } catch (err) {
      showAlert(err instanceof Error ? err.message : 'Ошибка регистрации.', false)
      // Возможно, первый админ уже создан — обновляем состояние.
      showAuthView()
    } finally {
      btn.disabled = false
      btn.textContent = 'Создать администратора'
    }
  })

  // Выход из аккаунта.
  q<HTMLButtonElement>('#admin-logout-btn').addEventListener('click', logout)
}

/**
 * Проверяет сохранённый токен: если он валиден — открывает панель,
 * иначе показывает форму авторизации.
 */
async function initAuth(): Promise<void> {
  if (!getToken()) {
    await showAuthView()
    return
  }
  try {
    const admin = await fetchCurrentUser()
    showAdminView(admin.username)
  } catch (err) {
    clearToken()
    await showAuthView()
    if (err instanceof Error && !(err as Error & { status?: number }).status) {
      console.error(err)
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Модальная форма                                                            */
/* -------------------------------------------------------------------------- */

/** Открывает модалку в режиме добавления новой услуги. */
function openAddModal(): void {
  editingId = null
  q<HTMLInputElement>('#admin-service-name').value = ''
  q<HTMLTextAreaElement>('#admin-service-desc').value = ''
  q<HTMLElement>('#admin-modal-title').textContent = 'Добавить услугу'
  q<HTMLElement>('#admin-modal').hidden = false
  q<HTMLInputElement>('#admin-service-name').focus()
}

/** Открывает модалку в режиме редактирования существующей услуги. */
function openEditModal(item: AdminSetting): void {
  editingId = item.id
  q<HTMLInputElement>('#admin-service-name').value = item.value
  q<HTMLTextAreaElement>('#admin-service-desc').value = item.description ?? ''
  q<HTMLElement>('#admin-modal-title').textContent = 'Редактировать услугу'
  q<HTMLElement>('#admin-modal').hidden = false
  q<HTMLInputElement>('#admin-service-name').focus()
}

/** Закрывает модальное окно. */
function closeModal(): void {
  q<HTMLElement>('#admin-modal').hidden = true
  editingId = null
}

/* -------------------------------------------------------------------------- */
/* Список услуг                                                               */
/* -------------------------------------------------------------------------- */

/** Отображает таблицу услуг и привязывает кнопки действий. */
function renderServices(settings: AdminSetting[]): void {
  const container = q<HTMLElement>('#admin-services-list')
  const services = settings.filter((s) => s.key.startsWith('service_'))

  if (services.length === 0) {
    container.innerHTML =
      '<p class="hint">Услуги пока не добавлены. Нажмите «Добавить услугу».</p>'
    return
  }

  container.innerHTML = `
    <div class="admin-table-wrap">
      <table class="admin-table">
        <thead>
          <tr>
            <th>Название</th>
            <th>Описание</th>
            <th>Ключ</th>
            <th>Действия</th>
          </tr>
        </thead>
        <tbody>
          ${services
            .map(
              (s) => `
            <tr>
              <td>${escapeHtml(s.value)}</td>
              <td>${escapeHtml(s.description ?? '—')}</td>
              <td><code>${escapeHtml(s.key)}</code></td>
              <td class="admin-actions">
                <button type="button" class="btn btn-sm btn-secondary" data-edit="${s.id}">
                  Редактировать
                </button>
                <button type="button" class="btn btn-sm btn-danger" data-delete="${s.id}">
                  Удалить
                </button>
              </td>
            </tr>`,
            )
            .join('')}
        </tbody>
      </table>
    </div>
  `

  // Кнопки редактирования
  container.querySelectorAll<HTMLButtonElement>('[data-edit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number(btn.getAttribute('data-edit'))
      const item = services.find((s) => s.id === id)
      if (item) openEditModal(item)
    })
  })

  // Кнопки удаления
  container.querySelectorAll<HTMLButtonElement>('[data-delete]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = Number(btn.getAttribute('data-delete'))
      const item = services.find((s) => s.id === id)
      if (!item) return
      if (!window.confirm(`Удалить услугу «${item.value}»?`)) return

      btn.disabled = true
      try {
        await deleteAdminSetting(id)
        showAlert('Услуга удалена.', true)
        await loadAndRender()
      } catch (err) {
        btn.disabled = false
        showAlert(err instanceof Error ? err.message : 'Ошибка удаления.', false)
      }
    })
  })
}

/** Загружает услуги с Backend и перерисовывает таблицу. */
async function loadAndRender(): Promise<void> {
  const container = q<HTMLElement>('#admin-services-list')
  container.innerHTML = '<div class="loading">Загрузка…</div>'
  try {
    const settings = await fetchAdminSettings()
    renderServices(settings)
  } catch (err) {
    container.innerHTML =
      '<p class="hint">Не удалось загрузить услуги. Попробуйте обновить страницу.</p>'
    console.error(err)
  }
}

/* -------------------------------------------------------------------------- */
/* Вкладки админ-панели                                                       */
/* -------------------------------------------------------------------------- */

type TabName = 'services' | 'applications' | 'analytics'

/** Переключает вкладку и загружает данные соответствующего раздела. */
function switchTab(name: TabName): void {
  document.querySelectorAll<HTMLButtonElement>('.admin-tab').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.tab === name)
  })

  const tabs: TabName[] = ['services', 'applications', 'analytics']
  for (const tab of tabs) {
    const panel = document.getElementById(`tab-${tab}`)
    if (panel) panel.hidden = tab !== name
  }

  if (name === 'services') {
    loadAndRender()
  } else if (name === 'applications') {
    loadApplications()
  } else {
    loadAnalytics()
  }
}

/* -------------------------------------------------------------------------- */
/* Заявки                                                                     */
/* -------------------------------------------------------------------------- */

/** Человекочитаемые подписи статусов заявки. */
const STATUS_LABELS: Record<string, string> = {
  created: 'Новая',
  in_progress: 'В работе',
  completed: 'Завершена',
  cancelled: 'Отменена',
}

/** Форматирует дату ISO в локальный вид. */
function formatDate(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

/** Возвращает HTML-бейдж приоритета заявки. */
function priorityBadge(app: ApplicationFull): string {
  const label = app.priority_label
  const score = app.priority ?? 0
  if (label === 'hot') {
    return `<span class="priority-badge priority-hot">Высокий · ${score}</span>`
  }
  if (label === 'warm') {
    return `<span class="priority-badge priority-warm">Средний · ${score}</span>`
  }
  return `<span class="priority-badge priority-cold">Низкий · ${score}</span>`
}

/** Возвращает HTML-бейдж статуса заявки. */
function statusBadge(status: string): string {
  return `<span class="status-badge">${escapeHtml(
    STATUS_LABELS[status] ?? status,
  )}</span>`
}

/** Загружает список заявок и отображает таблицу. */
async function loadApplications(): Promise<void> {
  const container = q<HTMLElement>('#admin-applications-list')
  container.innerHTML = '<div class="loading">Загрузка…</div>'
  try {
    const apps = await fetchApplications(0, 200)
    renderApplications(apps)
  } catch (err) {
    if (handleUnauthorized(err)) return
    container.innerHTML =
      '<p class="hint">Не удалось загрузить заявки. Попробуйте обновить страницу.</p>'
    console.error(err)
  }
}

/** Отображает таблицу заявок с кнопками просмотра подробностей. */
function renderApplications(apps: ApplicationFull[]): void {
  const container = q<HTMLElement>('#admin-applications-list')

  if (apps.length === 0) {
    container.innerHTML = '<p class="hint">Заявок пока нет.</p>'
    return
  }

  container.innerHTML = `
    <div class="admin-table-wrap">
      <table class="admin-table">
        <thead>
          <tr>
            <th>№</th>
            <th>Дата</th>
            <th>Клиент</th>
            <th>Услуга</th>
            <th>Бюджет</th>
            <th>Приоритет</th>
            <th>Статус</th>
            <th>Действия</th>
          </tr>
        </thead>
        <tbody>
          ${apps
            .map((a) => {
              const client =
                [a.client_surname, a.client_name].filter(Boolean).join(' ') ||
                a.client_name
              const company = a.company_name ? ` · ${a.company_name}` : ''
              return `
              <tr>
                <td>${a.id}</td>
                <td>${escapeHtml(formatDate(a.created_at))}</td>
                <td>${escapeHtml(client + company)}</td>
                <td>${escapeHtml(a.product_type)}</td>
                <td>${escapeHtml(a.budget ?? '—')}</td>
                <td>${priorityBadge(a)}</td>
                <td>${statusBadge(a.status)}</td>
                <td class="admin-actions">
                  <button type="button" class="btn btn-sm btn-secondary" data-view="${a.id}">
                    Подробнее
                  </button>
                </td>
              </tr>`
            })
            .join('')}
        </tbody>
      </table>
    </div>
  `

  container.querySelectorAll<HTMLButtonElement>('[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number(btn.getAttribute('data-view'))
      const app = apps.find((a) => a.id === id)
      if (app) openApplicationModal(app)
    })
  })
}

/** Открывает модальное окно с подробностями заявки. */
function openApplicationModal(app: ApplicationFull): void {
  const detail = q<HTMLElement>('#application-detail')

  const fio =
    [app.client_surname, app.client_name, app.client_patronymic]
      .filter(Boolean)
      .join(' ') || app.client_name

  const roleText =
    app.client_role === 'manager'
      ? 'Руководитель'
      : app.client_role === 'employee'
        ? 'Сотрудник'
        : app.client_role

  const item = (label: string, value: string | null, full = false): string => `
    <div class="detail-item${full ? ' full' : ''}">
      <span class="detail-label">${escapeHtml(label)}</span>
      <span class="detail-value">${escapeHtml(value && value !== '' ? value : '—')}</span>
    </div>`

  const statusOptions = Object.entries(STATUS_LABELS)
    .map(
      ([value, label]) =>
        `<option value="${value}"${value === app.status ? ' selected' : ''}>${label}</option>`,
    )
    .join('')

  detail.innerHTML = `
    <div class="detail-grid">
      ${item('Клиент', fio)}
      ${item('Email', app.client_email)}
      ${item('Телефон', app.client_phone)}
      ${item('Компания', app.company_name)}
      ${item('Ниша бизнеса', app.business_niche)}
      ${item('Размер компании', app.company_size)}
      ${item('Роль клиента', roleText)}
      ${item('Услуга', app.product_type)}
      ${item('Бюджет', app.budget)}
      ${item('Желаемый срок', app.desired_deadline)}
      ${item('Способ связи', app.preferred_contact_method)}
      ${item('Время связи', app.preferred_contact_time)}
      ${item('Создана', formatDate(app.created_at))}
      <div class="detail-item">
        <span class="detail-label">Приоритет</span>
        <span class="detail-value">${priorityBadge(app)}</span>
      </div>
      ${item('Объём задачи', app.task_volume, true)}
      ${item('Сообщение', app.message, true)}
    </div>
    <div class="detail-status-row">
      <label for="application-status-select"><strong>Статус:</strong></label>
      <select id="application-status-select">${statusOptions}</select>
      <button type="button" class="btn btn-sm btn-primary" id="application-save-status">
        Сохранить статус
      </button>
    </div>
  `

  const modal = q<HTMLElement>('#application-modal')
  modal.hidden = false

  const saveBtn = q<HTMLButtonElement>('#application-save-status')
  const select = q<HTMLSelectElement>('#application-status-select')
  saveBtn.addEventListener('click', async () => {
    saveBtn.disabled = true
    saveBtn.textContent = 'Сохранение…'
    try {
      await updateApplicationStatus(app.id, select.value)
      showAlert('Статус заявки обновлён.', true)
      modal.hidden = true
      await loadApplications()
    } catch (err) {
      if (handleUnauthorized(err)) return
      showAlert(
        err instanceof Error ? err.message : 'Ошибка сохранения статуса.',
        false,
      )
    } finally {
      saveBtn.disabled = false
      saveBtn.textContent = 'Сохранить статус'
    }
  })
}

/* -------------------------------------------------------------------------- */
/* Аналитика поведения                                                        */
/* -------------------------------------------------------------------------- */

/** Загружает и отображает сводную статистику, страницы и тепловую карту. */
async function loadAnalytics(): Promise<void> {
  try {
    const [summary, pages] = await Promise.all([
      fetchAnalyticsSummary(),
      fetchPageStats(),
    ])
    renderAnalyticsSummary(summary)
    renderPageStats(pages)
  } catch (err) {
    if (handleUnauthorized(err)) return
    q<HTMLElement>('#analytics-summary').innerHTML =
      '<p class="hint">Не удалось загрузить аналитику.</p>'
    console.error(err)
  }

  try {
    const heat = await fetchHeatmap()
    drawHeatmap(heat.points)
    q<HTMLElement>('#heatmap-hint').textContent =
      heat.total_points > 0
        ? `Всего событий активности (движение курсора и клики): ${heat.total_points}`
        : 'Пока нет данных о движении курсора. Они появятся после активности посетителей.'
  } catch (err) {
    if (handleUnauthorized(err)) return
    console.error(err)
  }
}

/** Отображает карточки сводной статистики. */
function renderAnalyticsSummary(s: {
  sessions: number
  page_views: number
  clicks: number
  form_submits: number
  avg_time_seconds: number
  avg_time_day_seconds: number
  avg_time_week_seconds: number
  avg_time_month_seconds: number
  total_events: number
}): void {
  const cards: Array<[string, string]> = [
    ['Сессии', String(s.sessions)],
    ['Просмотры страниц', String(s.page_views)],
    ['Клики', String(s.clicks)],
    ['Отправки формы', String(s.form_submits)],
    ['Среднее время', `${s.avg_time_seconds} с`],
    ['Всего событий', String(s.total_events)],
    ['Ср. время за сутки', `${s.avg_time_day_seconds} с`],
    ['Ср. время за неделю', `${s.avg_time_week_seconds} с`],
    ['Ср. время за месяц', `${s.avg_time_month_seconds} с`],
  ]

  q<HTMLElement>('#analytics-summary').innerHTML = cards
    .map(
      ([label, value]) => `
      <div class="stat-card">
        <div class="stat-value">${escapeHtml(value)}</div>
        <div class="stat-label">${escapeHtml(label)}</div>
      </div>`,
    )
    .join('')
}

/** Отображает статистику по страницам. */
function renderPageStats(
  pages: Array<{
    page: string
    views: number
    clicks: number
    avg_time_seconds: number
  }>,
): void {
  const container = q<HTMLElement>('#analytics-pages')

  if (pages.length === 0) {
    container.innerHTML = '<p class="hint">Пока нет данных о посещениях.</p>'
    return
  }

  container.innerHTML = `
    <div class="admin-table-wrap">
      <table class="admin-table">
        <thead>
          <tr>
            <th>Страница</th>
            <th>Просмотры</th>
            <th>Клики</th>
            <th>Среднее время</th>
          </tr>
        </thead>
        <tbody>
          ${pages
            .map(
              (p) => `
            <tr>
              <td><code>${escapeHtml(p.page)}</code></td>
              <td>${p.views}</td>
              <td>${p.clicks}</td>
              <td>${p.avg_time_seconds} с</td>
            </tr>`,
            )
            .join('')}
        </tbody>
      </table>
    </div>
  `
}

/**
 * Преобразует нормированную интенсивность (0–1) в цвет тепловой карты:
 * синий → зелёный → жёлтый → красный.
 */
function heatColor(t: number): [number, number, number] {
  const stops: Array<[number, [number, number, number]]> = [
    [0.0, [59, 130, 246]],
    [0.35, [34, 197, 94]],
    [0.65, [234, 179, 8]],
    [1.0, [239, 68, 68]],
  ]
  for (let i = 0; i < stops.length - 1; i++) {
    const [t0, c0] = stops[i]
    const [t1, c1] = stops[i + 1]
    if (t <= t1) {
      const k = t1 === t0 ? 0 : (t - t0) / (t1 - t0)
      return [
        Math.round(c0[0] + (c1[0] - c0[0]) * k),
        Math.round(c0[1] + (c1[1] - c0[1]) * k),
        Math.round(c0[2] + (c1[2] - c0[2]) * k),
      ]
    }
  }
  return stops[stops.length - 1][1]
}

/**
 * Рисует тепловую карту кликов на canvas.
 *
 * Координаты точек заданы в процентах (0–100) от окна посетителя.
 * Сначала накапливается интенсивность на оффскрин-канвасе, затем она
 * раскрашивается по цветовой шкале.
 */
function drawHeatmap(points: HeatmapPoint[]): void {
  const canvas = q<HTMLCanvasElement>('#heatmap-canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  const W = canvas.width
  const H = canvas.height
  ctx.clearRect(0, 0, W, H)

  if (points.length === 0) return

  const off = document.createElement('canvas')
  off.width = W
  off.height = H
  const octx = off.getContext('2d')
  if (!octx) return

  const maxCount = Math.max(...points.map((p) => p.count), 1)
  const radius = Math.round(Math.min(W, H) * 0.1)

  for (const p of points) {
    const px = (p.x / 100) * W
    const py = (p.y / 100) * H
    // Логарифмическая шкала, чтобы одиночные клики тоже были заметны.
    const weight = Math.log(1 + p.count) / Math.log(1 + maxCount)
    const grad = octx.createRadialGradient(px, py, 0, px, py, radius)
    grad.addColorStop(0, `rgba(0,0,0,${(0.3 + 0.6 * weight).toFixed(3)})`)
    grad.addColorStop(1, 'rgba(0,0,0,0)')
    octx.fillStyle = grad
    octx.beginPath()
    octx.arc(px, py, radius, 0, Math.PI * 2)
    octx.fill()
  }

  // Раскрашиваем накопленную альфу по цветовой шкале.
  const img = octx.getImageData(0, 0, W, H)
  const data = img.data
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3]
    if (alpha === 0) continue
    const [r, g, b] = heatColor(alpha / 255)
    data[i] = r
    data[i + 1] = g
    data[i + 2] = b
    data[i + 3] = Math.min(255, Math.round(alpha * 1.4))
  }
  ctx.putImageData(img, 0, 0)
}

/* -------------------------------------------------------------------------- */
/* Инициализация админ-панели                                                 */
/* -------------------------------------------------------------------------- */

/** Инициализация админ-панели. Вызывается из main.ts для пути /admin. */
export function initAdmin(): void {
  // Год в подвале
  q<HTMLSpanElement>('#admin-year').textContent = String(
    new Date().getFullYear(),
  )

  // Кнопка «Добавить услугу»
  q<HTMLButtonElement>('#admin-add-btn').addEventListener('click', openAddModal)

  // Кнопка «Отмена»
  q<HTMLButtonElement>('#admin-cancel-btn').addEventListener('click', closeModal)

  // Закрытие модалки по клику на затемнённый фон
  const modal = q<HTMLElement>('#admin-modal')
  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeModal()
  })

  // Закрытие модалки услуги по Escape и модалки заявки.
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return
    if (!modal.hidden) closeModal()
    const appModal = document.getElementById('application-modal')
    if (appModal && !appModal.hidden) appModal.hidden = true
  })

  // Сохранение (добавление или редактирование)
  q<HTMLFormElement>('#admin-form').addEventListener('submit', async (e) => {
    e.preventDefault()

    const name = q<HTMLInputElement>('#admin-service-name').value.trim()
    const description =
      q<HTMLTextAreaElement>('#admin-service-desc').value.trim() || null

    if (!name) {
      showAlert('Укажите название услуги.', false)
      return
    }

    const saveBtn = q<HTMLButtonElement>('#admin-save-btn')
    saveBtn.disabled = true
    saveBtn.textContent = 'Сохранение…'

    try {
      if (editingId === null) {
        await createAdminSetting(generateServiceKey(name), name, description)
        showAlert('Услуга добавлена.', true)
      } else {
        await updateAdminSetting(editingId, name, description)
        showAlert('Услуга обновлена.', true)
      }
      closeModal()
      await loadAndRender()
    } catch (err) {
      if (handleUnauthorized(err)) return
      showAlert(err instanceof Error ? err.message : 'Ошибка сохранения.', false)
    } finally {
      saveBtn.disabled = false
      saveBtn.textContent = 'Сохранить'
    }
  })

  // Переключение вкладок админ-панели.
  document.querySelectorAll<HTMLButtonElement>('.admin-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.tab as TabName | undefined
      if (tab) switchTab(tab)
    })
  })

  // Закрытие модалки заявки (кнопка и клик по фону).
  const appModal = q<HTMLElement>('#application-modal')
  q<HTMLButtonElement>('#application-close-btn').addEventListener('click', () => {
    appModal.hidden = true
  })
  appModal.addEventListener('click', (e) => {
    if (e.target === appModal) appModal.hidden = true
  })

  // Инициализация форм авторизации и проверка токена.
  initAuthForms()
  initAuth()
}
