import {createContext, useContext, useEffect, useState} from 'react'
import {calendarClientId, cargarGoogle} from '../googleCalendar'
import {leerEventos, leerTareas} from '../googleImport'

import './googleAgenda.css'

const Agenda = createContext(null)
const permisos = ['calendar.events.owned.readonly','tasks.readonly'].map(p=>'https://www.googleapis.com/auth/'+p)

export function GoogleAgenda({inicio, visible, children}) {
  const [sesion, conectar] = useState(null)
  const [estado, avisar] = useState(calendarClientId ? '' : 'Falta configurar Google en Vercel.')
  const [filas, mostrar] = useState([])
  const [listo, preparar] = useState(false)
  const [revision, actualizar] = useState(0)

  useEffect(()=>{
    if (!calendarClientId) return
    cargarGoogle().then(()=>preparar(true)).catch(()=>avisar('Recargá la página para conectar Google.'))
  },[])

  function autorizar() {
    const oauth = window.google.accounts.oauth2
    avisar('Elegí tu cuenta de Google…')
    oauth.initTokenClient({
      client_id:calendarClientId, scope:permisos.join(' '),
      callback:r=>{
        if (!r.access_token) return avisar('No se autorizó el acceso.')
        const acceso = permisos.map(p=>oauth.hasGrantedAllScopes(r,p))
        if (!acceso.some(Boolean)) return avisar('Faltan permisos de lectura.')
        conectar({token:r.access_token,acceso})
      },
      error_callback:()=>avisar('No se completó la conexión. Volvé a intentar.')
    }).requestAccessToken({prompt:'select_account'})
  }

  useEffect(()=>{
    if (!visible || !sesion) return
    const control = new AbortController()
    const {token,acceso} = sesion
    async function sincronizar(){
      avisar('Actualizando…')
      mostrar([])
      const resultados = await Promise.allSettled([
        acceso[0] ? leerEventos(token,inicio,control.signal) : Promise.reject(new Error('Falta permiso.')),
        acceso[1] ? leerTareas(token,control.signal) : Promise.reject(new Error('Falta permiso.'))
      ])
      if (control.signal.aborted) return
      mostrar(resultados.flatMap(r=>r.value || []))
      avisar(resultados.map((r,i)=>r.status==='fulfilled' ? '' :
        (i?'Tasks · ':'Calendar · ')+(r.reason.message || 'Error de conexión')).filter(Boolean).join(' · ') ||
        'Actualizado a las '+new Date().toLocaleTimeString('es-AR'))
    }
    sincronizar()
    const alVolver = ()=>actualizar(n=>n+1)
    window.addEventListener('focus',alVolver)
    return ()=>{
      control.abort()
      window.removeEventListener('focus',alVolver)
    }
  },[inicio,visible,sesion,revision])

  return <Agenda.Provider value={{visible,filas,estado,listo,sesion,autorizar,
    refrescar:()=>actualizar(n=>n+1), salir:()=>{conectar(null);mostrar([]);avisar('')}}}>
    {children}
  </Agenda.Provider>
}

export function GooglePanel(){
  const g = useContext(Agenda)
  if (!g.visible) return null
  return <section className="card conexion-google" style={{marginBottom:16,display:'flex',flexWrap:'wrap',alignItems:'center',gap:12}}>
    <div style={{flex:'1 1 220px'}}>
      <strong>Tu agenda de Google</strong>
      <p className="nota">Calendario principal y tareas pendientes con fecha. Solo lectura durante esta sesión.</p>
      <small role="status">{g.estado}</small>
    </div>
    {g.sesion && <button type="button" onClick={g.salir}>Desconectar</button>}
    <button type="button" disabled={!g.listo || g.estado==='Actualizando…'}
      onClick={g.sesion ? g.refrescar : g.autorizar}>{g.sesion?'Actualizar':'Conectar Google'}</button>
  </section>
}

export function GoogleDia({fecha}){
  const {filas} = useContext(Agenda)
  const diarias = filas.filter(f=>f.dia===fecha)
  if (!diarias.length) return null
  return <div className="agenda-google">{diarias.map(f=>
    <div key={f.id} style={{borderLeft:'3px solid var(--brand)',padding:'8px 12px',margin:'8px 0',background:'var(--soft)',borderRadius:8,overflowWrap:'anywhere'}}>
      <small>{f.origen}{f.hora && ' · '+f.hora}</small>
      <div>{f.titulo}</div>
    </div>)}</div>
}
