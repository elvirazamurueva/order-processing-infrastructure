/**
 * Точка входа Frontend. Роутинг между клиентской страницей (/) и
 * административной панелью (/admin).
 */

import './index.css'
import { initClient } from './client'
import { initAdmin } from './admin'

document.addEventListener('DOMContentLoaded', () => {
  const isAdmin = window.location.pathname.startsWith('/admin')

  const clientEl = document.getElementById('page-client')
  const adminEl = document.getElementById('page-admin')

  if (isAdmin) {
    if (clientEl) clientEl.hidden = true
    if (adminEl) adminEl.hidden = false
    initAdmin()
  } else {
    if (clientEl) clientEl.hidden = false
    if (adminEl) adminEl.hidden = true
    initClient()
  }
})
