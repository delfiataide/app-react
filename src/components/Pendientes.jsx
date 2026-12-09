import { useEffect, useRef, useState } from 'react'
import { addDoc, doc, onSnapshot, updateDoc } from 'firebase/firestore'
import { claveMateria, coleccionAcademica, guardarMateria } from '../materias'
import { autorizarCalendar, calendarClientId, cargarGoogle, insertarEvento } from '../googleCalendar'

const VACIO = { titulo: '', tipo: 'tp', materiaId: '', fecha: '' }
const TIPOS = { tp: 'Trabajo práctico', examen: 'Examen' }

export default function Pendientes({ uid }) {
  const [materias, setMaterias] = useState([])
  const [pendientes, setPendientes] = useState([])
  const [materiasListas, setMateriasListas] = useState(false)
  const [pendientesListos, setPendientesListos] = useState(false)
  const [errorCarga, setErrorCarga] = useState('')
  const [nombre, setNombre] = useState('')
  const [formulario, setFormulario] = useState(VACIO)
  const [editando, setEditando] = useState(null)
  const [guardando, setGuardando] = useState(false)
  const [aviso, setAviso] = useState(null)
  const [googleListo, setGoogleListo] = useState(false)
  const [calendario, setCalendario] = useState(null)
  const calendarEnCurso = useRef(false)
  const campoTitulo = useRef(null)
  const legacy = pendientes.find((pendiente) => pendiente.id === editando)?.materia

  useEffect(() => {
    if (!uid) return
    const observar = (nombreColeccion, actualizar, listo) => onSnapshot(
      coleccionAcademica(uid, nombreColeccion),
      (resultado) => {
        actualizar(resultado.docs.map((registro) => ({ ...registro.data(), id: registro.id })))
        listo(true)
      },
      () => {
        listo(false)
        setErrorCarga('No se pudo cargar la sección académica. Revisá la conexión y las reglas de Firestore.')
      },
    )
    const cerrarMaterias = observar('materias', setMaterias, setMateriasListas)
    const cerrarPendientes = observar('pendientes', setPendientes, setPendientesListos)
    return () => {
      cerrarMaterias()
      cerrarPendientes()
    }
  }, [uid])

  useEffect(() => {
    if (!calendarClientId) return
    cargarGoogle().then(() => setGoogleListo(true)).catch(() => {})
  }, [])

  function cambiarCampo(evento) {
    const { name, value } = evento.target
    setFormulario((actual) => ({ ...actual, [name]: value }))
  }

  function editar(pendiente) {
    const materia = materias.find((actual) => actual.id === pendiente.materiaId)
      ?? materias.find((actual) => pendiente.materia && claveMateria(actual.nombre) === claveMateria(pendiente.materia))
    setEditando(pendiente.id)
    setFormulario({
      titulo: pendiente.titulo,
      tipo: pendiente.tipo,
      fecha: pendiente.fecha ?? '',
      materiaId: materia?.id ?? '',
    })
    setAviso(null)
    campoTitulo.current?.focus()
  }

  function limpiar() {
    setEditando(null)
    setFormulario(VACIO)
  }

  async function crearMateria(evento) {
    evento.preventDefault()
    if (guardando) return
    setGuardando(true)
    try {
      const { id, creada } = await guardarMateria(uid, nombre)
      setFormulario((actual) => ({ ...actual, materiaId: id }))
      setNombre('')
      setAviso({ texto: creada ? 'Materia guardada.' : 'Esa materia ya existe y quedó seleccionada.' })
    } catch (error) {
      setAviso({ error: true, texto: error.code
        ? 'No se pudo guardar la materia. Revisá la conexión y los permisos.'
        : error.message })
    } finally {
      setGuardando(false)
    }
  }

  async function guardarPendiente(evento) {
    evento.preventDefault()
    const titulo = formulario.titulo.trim()
    if (guardando || !formulario.materiaId) return
    if (!titulo) {
      setAviso({ error: true, texto: 'Escribí el título del pendiente.' })
      return
    }
    setGuardando(true)
    try {
      const coleccion = coleccionAcademica(uid, 'pendientes')
      const datos = { ...formulario, titulo }
      if (editando) {
        await updateDoc(doc(coleccion, editando), datos)
      } else {
        await addDoc(coleccion, datos)
      }
      setAviso({ texto: editando ? 'Pendiente actualizado.' : 'Pendiente guardado.' })
      limpiar()
    } catch {
      setAviso({ error: true, texto: 'No se pudo guardar el pendiente. Revisá la conexión y los permisos.' })
    } finally {
      setGuardando(false)
    }
  }

  async function agregarEvento(pendiente, materia) {
    if (calendarEnCurso.current) return
    calendarEnCurso.current = true
    setCalendario({ id: pendiente.id, ocupado: true, texto: 'Conectando con Google Calendar…' })
    try {
      if (!calendarClientId) throw new Error('Falta configurar el identificador de Google Calendar.')
      if (!googleListo) {
        await cargarGoogle()
        setGoogleListo(true)
        setCalendario({ id: pendiente.id, texto: 'Volvé a presionar el botón para abrir Google.' })
        return
      }
      const token = await autorizarCalendar()
      const texto = await insertarEvento(token, uid, pendiente, materia)
      setCalendario({ id: pendiente.id, texto })
    } catch (error) {
      setCalendario({ id: pendiente.id, error: true, texto: error.message })
    } finally {
      calendarEnCurso.current = false
    }
  }

  return (
    <>
      {errorCarga && <p className="msg err" role="alert">{errorCarga}</p>}
      {aviso && <p className={aviso.error ? 'msg err' : 'msg ok'} role={aviso.error ? 'alert' : 'status'}>{aviso.texto}</p>}
      <section className="card">
        <h2>Materias</h2>
        <form onSubmit={crearMateria}>
          <fieldset className="clases-formulario ancho" disabled={!materiasListas || guardando}>
            <label className="ancho">
              Nombre de la materia
              <input required maxLength={80} value={nombre} onChange={(evento) => setNombre(evento.target.value)} />
            </label>
            <button className="btn ancho" type="submit">Agregar materia</button>
          </fieldset>
        </form>
        {materias.length > 0 && (
          <ul>{materias.map((materia) => <li key={materia.id}>{materia.nombre}</li>)}</ul>
        )}
      </section>

      <section className="card">
        <h2>Trabajos prácticos y exámenes</h2>
        <form onSubmit={guardarPendiente}>
          <fieldset className="clases-formulario ancho" disabled={!materiasListas || !pendientesListos || guardando || !materias.length}>
            <label className="ancho">
              Título
              <input ref={campoTitulo} name="titulo" required maxLength={120} value={formulario.titulo} onChange={cambiarCampo} />
            </label>
            <label>
              Tipo
              <select name="tipo" value={formulario.tipo} onChange={cambiarCampo}>
                {Object.entries(TIPOS).map(([tipo, etiqueta]) => <option key={tipo} value={tipo}>{etiqueta}</option>)}
              </select>
            </label>
            <label>
              Materia
              <select name="materiaId" required value={formulario.materiaId} onChange={cambiarCampo}>
                <option value="">Elegí una materia</option>
                {materias.map((materia) => <option key={materia.id} value={materia.id}>{materia.nombre}</option>)}
              </select>
            </label>
            {legacy && !formulario.materiaId && (
              <p className="nota ancho">Materia anterior: {legacy}. Elegí su materia o creala en el formulario de arriba.</p>
            )}
            <label className="ancho">
              Fecha (opcional)
              <input type="date" name="fecha" min="0001-01-01" max="9999-12-30" value={formulario.fecha} onChange={cambiarCampo} />
            </label>
            <button className="btn ancho" type="submit">{editando ? 'Guardar cambios' : 'Agregar pendiente'}</button>
            {editando && <button className="cuenta-salir ancho" type="button" onClick={limpiar}>Cancelar edición</button>}
          </fieldset>
        </form>
        {materiasListas && !materias.length && <p className="nota">Agregá una materia para guardar un pendiente.</p>}
        {pendientesListos && !pendientes.length && <p className="nota">Todavía no cargaste pendientes.</p>}
        {pendientes.map((pendiente) => {
          const materia = materias.find((actual) => actual.id === pendiente.materiaId)?.nombre
            ?? pendiente.materia ?? 'Materia sin vincular'
          const estado = calendario?.id === pendiente.id ? calendario : null
          return (
            <article className="clase-fila" key={pendiente.id}>
              <div>
                <strong>{pendiente.titulo}</strong>
                <p>{TIPOS[pendiente.tipo]} · {materia}</p>
                {pendiente.fecha && <time dateTime={pendiente.fecha}>{pendiente.fecha.split('-').reverse().join('/')}</time>}
              </div>
              <div className="clase-acciones">
                <button className="cuenta-salir" type="button" disabled={guardando} onClick={() => editar(pendiente)}>Editar</button>
                {pendiente.fecha && (
                  <button className="cuenta-salir" type="button" disabled={calendario?.ocupado} onClick={() => agregarEvento(pendiente, materia)}>
                    Agregar a Google Calendar
                  </button>
                )}
              </div>
              {estado && <p className={estado.error ? 'msg err ancho' : 'msg ok ancho'} role={estado.error ? 'alert' : 'status'}>{estado.texto}</p>}
            </article>
          )
        })}
      </section>
    </>
  )
}
