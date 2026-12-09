import { collection, doc, runTransaction } from 'firebase/firestore'
import { db } from './firebase'

export function coleccionAcademica(uid, nombre) {
  return collection(db, 'usuarios', uid, nombre)
}

export function normalizarMateria(nombre) {
  return nombre.normalize('NFC').trim().replace(/\s+/g, ' ')
}

export function claveMateria(nombre) {
  return normalizarMateria(nombre).toLowerCase()
}

export function materiaVinculada(materias, registro) {
  return materias.find(({ id }) => id === registro.materiaId)
    ?? materias.find(({ nombre }) => typeof registro.materia === 'string'
      && claveMateria(nombre) === claveMateria(registro.materia))
}

export async function guardarMateria(uid, texto) {
  const nombre = normalizarMateria(texto)
  if (!nombre || nombre.length > 80) {
    throw new Error('Escribí un nombre de materia de hasta 80 caracteres.')
  }

  const bytes = new TextEncoder().encode(claveMateria(nombre))
  const id = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  const referencia = doc(coleccionAcademica(uid, 'materias'), id)

  return runTransaction(db, async (transaccion) => {
    const existente = await transaccion.get(referencia)
    if (existente.exists()) return { id, creada: false }
    transaccion.set(referencia, { nombre })
    return { id, creada: true }
  })
}
