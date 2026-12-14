const tasks = 'https://tasks.googleapis.com/tasks/v1'
const events = 'https://www.googleapis.com/calendar/v3/calendars/primary/events'

async function paginas(url, token, signal) {
  const lista = new Map()
  let pagina
  do {
    if (pagina) url.searchParams.set('pageToken', pagina)
    const res = await fetch(url, {signal, headers: {Authorization: 'Bearer ' + token}})
    if (!res.ok) {
      const error = await res.json().catch(() => ({}))
      const disabled = error.error?.details?.some(d => d.reason === 'SERVICE_DISABLED')
      throw new Error(disabled ? 'Habilitá la API en Google Cloud.' :
        res.status === 401 ? 'La sesión venció. Volvé a conectar.' :
        res.status === 403 ? 'Revisá los permisos de Google.' : 'No se pudo actualizar. Reintentá.')
    }
    const data = await res.json()
    for (const item of data.items || []) lista.set(item.id, item)
    pagina = data.nextPageToken
  } while (pagina)
  return [...lista.values()]
}

export async function leerTareas(token, signal) {
  const listas = await paginas(new URL(tasks + '/users/@me/lists'), token, signal)
  const filas = []
  for (const lista of listas) {
    const url = new URL(tasks + '/lists/' + encodeURIComponent(lista.id) + '/tasks')
    url.search = 'showCompleted=false&showAssigned=true&maxResults=100'
    for (const t of await paginas(url, token, signal)) {
      if (!t.due || t.deleted || t.status === 'completed') continue
      filas.push({id: lista.id + ':' + t.id, titulo: t.title, dia: t.due.slice(0,10), origen:'Google Tasks'})
    }
  }
  return filas
}

export function sumar(fecha, n) {
  const d = new Date(fecha + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate()+n)
  return d.toISOString().slice(0,10)
}

export async function leerEventos(token, inicio, signal) {
  const url = new URL(events)
  const medianoche = dia => new Date(dia+'T00:00:00').toISOString()
  url.search = new URLSearchParams({singleEvents:'true', timeMin:medianoche(inicio), timeMax:medianoche(sumar(inicio,7))})
  const filas = []
  for (const e of await paginas(url, token, signal)) {
    if (e.status === 'cancelled') continue
    for (let i=0; i<7; i++) {
      const dia = sumar(inicio,i)
      const desde = new Date(dia+'T00:00:00')
      const hasta = new Date(sumar(dia,1)+'T00:00:00')
      const hora = new Date(e.start.dateTime)
      if (e.start.date ? dia < e.start.date || dia >= e.end.date :
          hora >= hasta || new Date(e.end.dateTime) <= desde) continue
      filas.push({id:e.id, dia, titulo:e.summary || 'Sin título', origen:'Google Calendar',
        hora:e.start.date ? 'Todo el día' : hora < desde ? 'Continúa' :
          hora.toLocaleTimeString('es-AR',{hour:'2-digit', minute:'2-digit',hourCycle:'h23'})})
    }
  }
  return filas.sort((a,b)=>a.hora.localeCompare(b.hora))
}
