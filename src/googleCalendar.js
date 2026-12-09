export const calendarClientId = import.meta.env.VITE_GOOGLE_CALENDAR_CLIENT_ID?.trim()
const scope = 'https://www.googleapis.com/auth/calendar.events.owned'
const endpoint = 'https://www.googleapis.com/calendar/v3/calendars/primary/events'
let cargaGoogle

export function cargarGoogle() {
  if (window.google?.accounts?.oauth2) return Promise.resolve()
  cargaGoogle ??= new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://accounts.google.com/gsi/client'
    script.async = true
    script.onload = resolve
    script.onerror = () => {
      script.remove()
      reject(new Error('No se pudo cargar la autorización de Google.'))
    }
    document.head.append(script)
  }).catch((error) => {
    cargaGoogle = undefined
    throw error
  })
  return cargaGoogle
}

export function autorizarCalendar() {
  return new Promise((resolve, reject) => {
    const oauth = window.google.accounts.oauth2
    const cliente = oauth.initTokenClient({
      client_id: calendarClientId,
      scope,
      callback: (respuesta) => {
        if (!respuesta.access_token || !oauth.hasGrantedAllScopes(respuesta, scope)) {
          reject(new Error('No se concedió acceso a Google Calendar.'))
          return
        }
        resolve(respuesta.access_token)
      },
      error_callback: ({ type }) => reject(new Error(type === 'popup_closed'
        ? 'Se cerró la ventana de autorización de Google.'
        : 'No se pudo abrir la autorización de Google. Revisá la configuración y los permisos del navegador.')),
    })
    cliente.requestAccessToken({ prompt: 'select_account' })
  })
}

export async function insertarEvento(token, uid, pendiente, materia) {
  const clave = new TextEncoder().encode(JSON.stringify([uid, pendiente.id]))
  const hash = await crypto.subtle.digest('SHA-256', clave)
  const id = Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('')
  const fin = new Date(pendiente.fecha + 'T00:00:00Z')
  fin.setUTCDate(fin.getUTCDate() + 1)

  const respuesta = await fetch(endpoint, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      id,
      summary: pendiente.titulo,
      description: 'Materia: ' + materia,
      start: { date: pendiente.fecha },
      end: { date: fin.toISOString().slice(0, 10) },
    }),
  })

  if (respuesta.status === 409) return 'El evento ya está en ese Google Calendar.'
  if (respuesta.status === 401) throw new Error('Volvé a autorizar el acceso a Google Calendar.')
  if (respuesta.status === 403) throw new Error('Google Calendar rechazó el acceso. Revisá la API habilitada y los permisos de tu cuenta.')
  if (!respuesta.ok) throw new Error('Google Calendar no pudo guardar el evento. Probá de nuevo.')
  return 'Evento agregado a Google Calendar.'
}
