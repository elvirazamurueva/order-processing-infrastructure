/**
 * Админ-панель (/admin): просмотр, добавление, редактирование и удаление
 * услуг через существующий API /api/admin-settings.
 *
 * Услуги определяются записями, ключ которых начинается с "service_".
 * Новые записи создаются только по действию администратора — автоматических
 * дубликатов не создаётся.
 */

import {
  fetchAdminSettings,
  createAdminSetting,
  updateAdminSetting,
  deleteAdminSetting,
  type AdminSetting,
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

  // Закрытие модалки по Escape
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !modal.hidden) closeModal()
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
      showAlert(err instanceof Error ? err.message : 'Ошибка сохранения.', false)
    } finally {
      saveBtn.disabled = false
      saveBtn.textContent = 'Сохранить'
    }
  })

  // Начальная загрузка списка услуг
  loadAndRender()
}
