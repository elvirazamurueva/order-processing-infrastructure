/**
 * Модуль работы с Backend API.
 */

/** Ключ для хранения JWT-токена в sessionStorage. */
const TOKEN_STORAGE_KEY = 'vph04_auth_token'

/**
 * Возвращает сохранённый JWT-токен или пустую строку.
 */
export function getToken(): string {
  return sessionStorage.getItem(TOKEN_STORAGE_KEY) ?? ''
}

/**
 * Сохраняет JWT-токен.
 */
export function setToken(token: string): void {
  sessionStorage.setItem(TOKEN_STORAGE_KEY, token)
}

/**
 * Удаляет сохранённый токен (выход из аккаунта).
 */
export function clearToken(): void {
  sessionStorage.removeItem(TOKEN_STORAGE_KEY)
}

/**
 * Формирует заголовки запроса с Bearer-токеном авторизации.
 */
function authHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...extra }
  const token = getToken()
  if (token) {
    headers['Authorization'] = `Bearer ${token}`
  }
  return headers
}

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
  const response = await fetch('/api/admin-settings?limit=500', {
    headers: authHeaders(),
  })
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
    headers: authHeaders(),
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
  const response = await fetch('/api/admin-settings?limit=500', {
    headers: authHeaders(),
  })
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
    headers: authHeaders(),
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
    headers: authHeaders(),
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
    headers: authHeaders(),
  })
  if (!response.ok) {
    throw new Error(await extractError(response, 'Не удалось удалить услугу.'))
  }
}

/* -------------------------------------------------------------------------- */
/* Авторизация администратора                                                  */
/* -------------------------------------------------------------------------- */

/** Ответ GET /api/auth/check. */
export interface AuthCheck {
  admins_exist: boolean;
}

/** Данные администратора из /api/auth/me и /api/auth/register. */
export interface AdminInfo {
  id: number;
  username: string;
  created_at: string;
}

/** Ответ POST /api/auth/login. */
export interface AuthToken {
  access_token: string;
  token_type: string;
}

/**
 * Проверяет наличие администраторов в базе (публичный эндпоинт).
 * Используется для выбора режима: вход или регистрация первого администратора.
 */
export async function checkAdminsExist(): Promise<boolean> {
  const response = await fetch('/api/auth/check')
  if (!response.ok) {
    throw new Error(
      await extractError(response, 'Не удалось проверить состояние системы.'),
    )
  }
  const data = (await response.json()) as AuthCheck
  return data.admins_exist
}

/**
 * Регистрирует первого администратора.
 * Разрешено только пока администраторов в базе нет.
 */
export async function registerAdmin(
  username: string,
  password: string,
): Promise<AdminInfo> {
  const response = await fetch('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  })
  if (!response.ok) {
    throw new Error(
      await extractError(response, 'Не удалось зарегистрировать администратора.'),
    )
  }
  return (await response.json()) as AdminInfo
}

/**
 * Выполняет вход и сохраняет полученный JWT-токен.
 * Возвращает данные администратора.
 */
export async function loginAdmin(
  username: string,
  password: string,
): Promise<AdminInfo> {
  const response = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  })
  if (!response.ok) {
    throw new Error(await extractError(response, 'Не удалось войти.'))
  }
  const token = (await response.json()) as AuthToken
  setToken(token.access_token)
  return await fetchCurrentUser()
}

/**
 * Возвращает данные текущего администратора по сохранённому токену.
 * Бросает ошибку с 401-статусом, если токен недействителен или истёк.
 */
export async function fetchCurrentUser(): Promise<AdminInfo> {
  const response = await fetch('/api/auth/me', {
    headers: authHeaders(),
  })
  if (!response.ok) {
    const err = new Error(
      await extractError(response, 'Сессия недействительна.'),
    )
    // Помечаем ошибку как 401 для обработки на уровне админ-панели.
    ;(err as Error & { status?: number }).status = response.status
    throw err
  }
  return (await response.json()) as AdminInfo
}
