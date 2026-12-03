# Libreta maestra · Gestión Primaria

Libreta digital para docentes de primaria. Funciona en el navegador, sin instalar nada y sin internet: se abre `index.html` con doble clic.

## Qué hace

- **Alumnos:** padrón con DNI, número, grado y datos de contacto.
- **Notas y faltas:** notas por materia y trimestre (numéricas de 0 a 10 o conceptuales E/MB/B/R/I), nota final y promedio general. Faltas de T1, T2 y T3 por separado.
- **Asistencia:** pase de lista diario con presente, llegó tarde, faltó y falta justificada, más un resumen mensual.
- **Boletines:** boletín de cada alumno con notas, inasistencias y observaciones, listo para imprimir o guardar como PDF.
- **Configuración:** datos de la escuela, materias, tipo de nota, cuánto vale una llegada tarde y copias de seguridad.
- **Descargas** para Excel y Word.

## Dónde se guardan los datos

Todo queda guardado en el navegador de la computadora donde se usa. Ningún dato se envía a internet.
Por eso conviene guardar una **copia de seguridad** (Configuración → Copias de seguridad) y pasarla a un pendrive o al mail. La libreta avisa cuando pasaron varios días sin copia.

## Archivos

| Archivo | Para qué es |
|---|---|
| `index.html` | Menú principal |
| `alumnos.html`, `notas.html`, `asistencia.html`, `boletin.html`, `configuracion.html`, `ayuda.html` | Secciones |
| `app.js` | Toda la lógica |
| `estilos.css` | Diseño (modo oscuro e impresión) |
