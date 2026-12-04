/**
 * Модуль работы с Backend API.
 */

/** Тип услуги (извлекается из admin_settings с префиксом ключа "service_"). */
export interface ServiceItem {
  /** Название услуги (value из admin_settings). */
  name: string;
  /** Описание (description из admin_settings). */
  description: string;
}

/** Полная запись настройки из admin_settings (используется в админ-панели). */
export interface AdminSetting {
  /** Идентификатор записи. */
  id: number;
  /** Уникальный ключ (для услуг начинается с "service_"). */
  key: string;
  /** Название услуги (value). */
  value: string;
  /** Описание (может отсутствовать). */
  description: string | null;
  /** Время последнего обновления. */
  updated_at: string;
}

/** Тело заявки, отправляемое на POST /api/applications. */
export interface ApplicationPayload {
  client_name: string;
  client_email: string;
  client_phone: string | null;
  product_type: string;
  message: string | null;

  // Расширенные поля (соответствуют схеме Backend ApplicationCreate).
  client_surname: string | null;
  client_patronymic: string | null;
  company_name: string | null;
  business_niche: string | null;
  company_size: string | null;
  task_volume: string | null;
  client_role: string | null;
  budget: string | null;
  desired_deadline: string | null;
  preferred_contact_method: string | null;
  preferred_contact_time: string | null;
}

/** Ответ Backend при валидации (FastAPI отдаёт массив объектов с detail). */
interface ValidationDetail {
  loc?: (string | number)[]
  msg?: string
}

/**
 * Загружает список услуг из Backend.
 * Использует GET /api/admin-settings и фильтрует записи с ключом "service_*".
 */
export async function fetchServices(): Promise<ServiceItem[]> {
  const response = await fetch('/api/admin-settings?limit=500')
  if (!response.ok) {
    throw new Error(`Ошибка загрузки услуг: ${response.status}`)
  }
  const settings: Array<{ key: string; value: string; description: string | null }> =
    await response.json()

  // Отбираем настройки, начинающиеся с "service_"
  return settings
    .filter((s) => s.key.startsWith('service_'))
    .map((s) => ({
      name: s.value,
      description: s.description ?? '',
    }))
}

/**
 * Отправляет заявку на Backend через POST /api/applications.
 * Возвращает id созданной заявки при успехе.
 */
export async function submitApplication(
  payload: ApplicationPayload,
): Promise<{ id: number }> {
  const response = await fetch('/api/applications', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })

  if (!response.ok) {
    // Пытаемся извлечь понятное сообщение об ошибке
    let message = 'Не удалось отправить заявку. Попробуйте ещё раз.'
    try {
      const body = await response.json()
      if (typeof body.detail === 'string') {
        message = body.detail
      } else if (Array.isArray(body.detail)) {
        // FastAPI validation errors
        const details = (body.detail as ValidationDetail[])
          .map((d) => {
            const field = d.loc?.slice(-1)[0] ?? ''
            return `${field}: ${d.msg ?? ''}`.trim()
          })
          .join('; ')
        if (details) message = details
      }
    } catch {
      // body не JSON — оставляем стандартное сообщение
    }
    throw new Error(message)
  }

  const data = await response.json()
  return { id: data.id }
}

/* -------------------------------------------------------------------------- */
/* Админ-панель: CRUD услуг через /api/admin-settings                          */
/* -------------------------------------------------------------------------- */

/** Извлекает понятное сообщение об ошибке из ответа FastAPI. */
async function extractError(
  response: Response,
  fallback: string,
): Promise<string> {
  let message = fallback
  try {
    const body = await response.json()
    if (typeof body.detail === 'string') {
      message = body.detail
    } else if (Array.isArray(body.detail)) {
      const details = (body.detail as ValidationDetail[])
        .map((d) => {
          const field = d.loc?.slice(-1)[0] ?? ''
          return `${field}: ${d.msg ?? ''}`.trim()
        })
        .join('; ')
      if (details) message = details
    }
  } catch {
    // Тело не JSON — оставляем сообщение по умолчанию.
  }
  return message
}

/**
 * Загружает все настройки из admin_settings (с пагинацией до 500 записей).
 * Возвращает как записи с префиксом "service_", так и прочие — фильтрацию
 * выполняет вызывающий код.
 */
export async function fetchAdminSettings(): Promise<AdminSetting[]> {
  const response = await fetch('/api/admin-settings?limit=500')
  if (!response.ok) {
    throw new Error(
      await extractError(response, `Ошибка загрузки услуг: ${response.status}`),
    )
  }
  return (await response.json()) as AdminSetting[]
}

/** Создаёт новую услугу (настройку с ключом service_*). */
export async function createAdminSetting(
  key: string,
  value: string,
  description: string | null,
): Promise<AdminSetting> {
  const response = await fetch('/api/admin-settings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key, value, description }),
  })
  if (!response.ok) {
    throw new Error(
      await extractError(response, 'Не удалось добавить услугу.'),
    )
  }
  return (await response.json()) as AdminSetting
}

/** Обновляет название и описание существующей услуги по её id. */
export async function updateAdminSetting(
  id: number,
  value: string,
  description: string | null,
): Promise<AdminSetting> {
  const response = await fetch(`/api/admin-settings/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ value, description }),
  })
  if (!response.ok) {
    throw new Error(
      await extractError(response, 'Не удалось сохранить изменения.'),
    )
  }
  return (await response.json()) as AdminSetting
}

/** Удаляет услугу по её id. */
export async function deleteAdminSetting(id: number): Promise<void> {
  const response = await fetch(`/api/admin-settings/${id}`, {
    method: 'DELETE',
  })
  if (!response.ok) {
    throw new Error(await extractError(response, 'Не удалось удалить услугу.'))
  }
}
