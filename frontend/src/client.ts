/**
 * Клиентская страница (/): загрузка услуг и обработка формы заявки.
 */

import { fetchServices, submitApplication, type ServiceItem } from './api'
import { initAnalytics } from './analytics'

/* -------------------------------------------------------------------------- */
/* Типы DOM-элементов                                                          */
/* -------------------------------------------------------------------------- */
interface FormElements {
  form: HTMLFormElement
  client_name: HTMLInputElement
  client_surname: HTMLInputElement
  client_patronymic: HTMLInputElement
  client_email: HTMLInputElement
  client_phone: HTMLInputElement
  company_name: HTMLInputElement
  business_niche: HTMLInputElement
  company_size: HTMLSelectElement
  client_role: HTMLSelectElement
  product_type: HTMLSelectElement
  task_volume: HTMLTextAreaElement
  budget: HTMLInputElement
  desired_deadline: HTMLInputElement
  preferred_contact_method: HTMLSelectElement
  preferred_contact_time: HTMLInputElement
  message: HTMLTextAreaElement
  submitBtn: HTMLButtonElement
}

/* -------------------------------------------------------------------------- */
/* Утилиты                                                                    */
/* -------------------------------------------------------------------------- */

/** Возвращает элемент по CSS-селектору с проверкой типа. */
function q<T extends Element>(selector: string): T {
  const el = document.querySelector(selector)
  if (!el) throw new Error(`Элемент не найден: ${selector}`)
  return el as T
}

/** Собирает ссылки на все поля формы. */
function getForm(): FormElements {
  return {
    form: q<HTMLFormElement>('#order-form'),
    client_name: q<HTMLInputElement>('#client_name'),
    client_surname: q<HTMLInputElement>('#client_surname'),
    client_patronymic: q<HTMLInputElement>('#client_patronymic'),
    client_email: q<HTMLInputElement>('#client_email'),
    client_phone: q<HTMLInputElement>('#client_phone'),
    company_name: q<HTMLInputElement>('#company_name'),
    business_niche: q<HTMLInputElement>('#business_niche'),
    company_size: q<HTMLSelectElement>('#company_size'),
    client_role: q<HTMLSelectElement>('#client_role'),
    product_type: q<HTMLSelectElement>('#product_type'),
    task_volume: q<HTMLTextAreaElement>('#task_volume'),
    budget: q<HTMLInputElement>('#budget'),
    desired_deadline: q<HTMLInputElement>('#desired_deadline'),
    preferred_contact_method: q<HTMLSelectElement>('#preferred_contact_method'),
    preferred_contact_time: q<HTMLInputElement>('#preferred_contact_time'),
    message: q<HTMLTextAreaElement>('#message'),
    submitBtn: q<HTMLButtonElement>('#submit-btn'),
  }
}

/** Форматирует число как сумму в рублях с пробелами-разделителями. */
function formatRub(value: number): string {
  return `${value.toLocaleString('ru-RU')} ₽`
}

/** Синхронизирует подпись и состояние ползунка бюджета. */
function syncBudgetLabel(): void {
  const budget = q<HTMLInputElement>('#budget')
  const label = q<HTMLElement>('#budget-value')
  const provided = q<HTMLInputElement>('#budget_provided')
  label.textContent = formatRub(Number(budget.value))
  provided.value = '1'
}

/** Экранирует HTML для безопасной вставки текста. */
function escapeHtml(text: string): string {
  const div = document.createElement('div')
  div.textContent = text
  return div.innerHTML
}

/* -------------------------------------------------------------------------- */
/* Загрузка услуг                                                             */
/* -------------------------------------------------------------------------- */

/** Отображает карточки услуг в секции #services-list. */
function renderServices(services: ServiceItem[]): void {
  const container = q<HTMLElement>('#services-list')
  const select = q<HTMLSelectElement>('#product_type')
  const emptyHint = q<HTMLElement>('#services-empty')

  if (services.length === 0) {
    container.innerHTML = ''
    emptyHint.hidden = false
    return
  }

  emptyHint.hidden = true

  container.innerHTML = services
    .map(
      (s, i) => `
      <div class="service-card" style="animation-delay: ${i * 0.1}s">
        <div class="service-name">${escapeHtml(s.name)}</div>
        ${s.description ? `<p class="service-desc">${escapeHtml(s.description)}</p>` : ''}
      </div>`,
    )
    .join('')

  for (const s of services) {
    const opt = document.createElement('option')
    opt.value = s.name
    opt.textContent = s.name
    select.appendChild(opt)
  }
}

/** Загружает услуги из Backend. */
async function loadServices(): Promise<void> {
  try {
    const services = await fetchServices()
    renderServices(services)
  } catch (err) {
    const container = q<HTMLElement>('#services-list')
    container.innerHTML = `<p class="hint">Не удалось загрузить услуги. Попробуйте обновить страницу.</p>`
    console.error(err)
  }
}

/* -------------------------------------------------------------------------- */
/* Валидация формы                                                            */
/* -------------------------------------------------------------------------- */

/** Проверяет обязательные поля; подсвечивает невалидные. */
function validateFields(f: FormElements): boolean {
  let valid = true

  for (const el of [f.client_name, f.client_email, f.product_type]) {
    el.classList.remove('invalid')
  }

  if (!f.client_name.value.trim()) {
    f.client_name.classList.add('invalid')
    valid = false
  }
  if (!f.client_email.value.trim() || !f.client_email.checkValidity()) {
    f.client_email.classList.add('invalid')
    valid = false
  }
  if (!f.product_type.value) {
    f.product_type.classList.add('invalid')
    valid = false
  }

  return valid
}

/* -------------------------------------------------------------------------- */
/* Обработка отправки формы                                                   */
/* -------------------------------------------------------------------------- */

/** Показывает сообщение об успехе или ошибке. */
function showFeedback(success: boolean, message?: string): void {
  const successEl = q<HTMLElement>('#form-success')
  const errorEl = q<HTMLElement>('#form-error')

  if (success) {
    // Текст успеха задаём явно, чтобы он гарантированно отображался
    // сразу после подтверждённого успешного ответа API.
    successEl.textContent = 'Заявка успешно отправлена!'
    successEl.hidden = false
    errorEl.hidden = true
    return
  }

  // Ошибка: показываем текст и НЕ трогаем заполненные поля.
  successEl.hidden = true
  errorEl.textContent = message || 'Не удалось отправить заявку. Попробуйте ещё раз.'
  errorEl.hidden = false
}

/** Скрывает оба блока обратной связи. */
function hideFeedback(): void {
  q<HTMLElement>('#form-success').hidden = true
  q<HTMLElement>('#form-error').hidden = true
}

/** Считывает строковое значение поля (обрезает пробелы) или null, если пусто. */
function val(el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement): string | null {
  const v = el.value.trim()
  return v === '' ? null : v
}

/** Отправляет форму на Backend. */
async function handleSubmit(e: SubmitEvent): Promise<void> {
  e.preventDefault()
  const f = getForm()
  hideFeedback()

  if (!validateFields(f)) {
    showFeedback(false, 'Пожалуйста, заполните обязательные поля корректно.')
    return
  }

  f.submitBtn.disabled = true
  f.submitBtn.textContent = 'Отправка…'

  const budgetValue = Number(f.budget.value)
  const budgetStr = budgetValue > 0 ? formatRub(budgetValue) : null

  try {
    await submitApplication({
      client_name: f.client_name.value.trim(),
      client_email: f.client_email.value.trim(),
      client_phone: val(f.client_phone),
      product_type: f.product_type.value,
      message: val(f.message),

      client_surname: val(f.client_surname),
      client_patronymic: val(f.client_patronymic),
      company_name: val(f.company_name),
      business_niche: val(f.business_niche),
      company_size: val(f.company_size),
      task_volume: val(f.task_volume),
      client_role: val(f.client_role),
      budget: budgetStr,
      desired_deadline: val(f.desired_deadline),
      preferred_contact_method: val(f.preferred_contact_method),
      preferred_contact_time: val(f.preferred_contact_time),
    })

    showFeedback(true)
    f.form.reset()
    syncBudgetLabel()
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Неизвестная ошибка.'
    showFeedback(false, msg)
  } finally {
    f.submitBtn.disabled = false
    f.submitBtn.textContent = 'Отправить заявку'
  }
}

/* -------------------------------------------------------------------------- */
/* Инициализация клиентской страницы                                          */
/* -------------------------------------------------------------------------- */

/** Инициализация клиентской страницы. Вызывается из main.ts для пути /. */
export function initClient(): void {
  // Текущий год в подвале
  const yearEl = q<HTMLSpanElement>('#year')
  yearEl.textContent = String(new Date().getFullYear())

  // Загрузка услуг из Backend
  loadServices()

  // Инициализация сбора поведенческих метрик (не влияет на работу формы)
  initAnalytics()

  // Ползунок бюджета: инициализация подписи и синхронизация при движении
  const budget = q<HTMLInputElement>('#budget')
  syncBudgetLabel()
  budget.addEventListener('input', syncBudgetLabel)

  // Привязка формы
  const f = getForm()
  f.form.addEventListener('submit', handleSubmit)
}
