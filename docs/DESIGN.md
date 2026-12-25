# NOTUM — Diseño de interfaz

## Principios

Interfaz profesional, moderna, responsive y en modo oscuro. Clara, rápida e intuitiva para trabajadores no técnicos. Tema neutro con variables en un solo archivo, donde se incorporará la marca, contraste legible, componentes consistentes y una acción principal por pantalla. Evitar adornos y pasos innecesarios.

Letra Nunito, servida por la propia aplicación. Paneles en relieve sobre fondo oscuro; lo que es documento va en papel claro. El **renglón** es la señal de avance en toda la interfaz: continuo, hecho; a guiones, falta. Colores y relieves: `src/web/tema.css`.

## Pantallas por rol

- **Desarrollador:** tabla de notarías, configuración de acceso, límites, API Key y consumo; gestión del catálogo.
- **Notario:** panel de supervisión con cifras, actividad, estados de trámites y gestión de trabajadores. Sin bandejas de aprobación.
- **Trabajador:** un solo buscador para empezar una minuta o encontrar una solicitud; debajo, las minutas frecuentes, las categorías y las solicitudes recientes.

## Nueva solicitud

Se empieza al elegir el tipo de minuta en el inicio. Después, tres pasos siempre a la vista, a los que se puede volver:

1. **Documentos:** actos que admite la minuta, requisitos visibles, cámara y carga múltiple de fotos o PDF sin clasificación manual.
2. **Preguntas:** de a una, con su imagen y sus opciones. Sin preguntas, el paso se salta.
3. **Minuta:** edición por cláusula, sobre papel claro y con la letra del documento final; al lado, los datos con su origen, y el que se mira queda marcado en la minuta. Descarga en Word o PDF, también como borrador con pendientes.

La **tarifa** va en una pestaña junto a la minuta: cada valor con su norma y el total; lo que dependa del otorgamiento, aparte y sin sumar.

Mostrar progreso real, estados claros, guardado de borradores y reintentos accesibles. Mantener el flujo en una misma vista cuando sea práctico. No usar chat como interfaz principal ni desplegar cientos de variantes simultáneamente.
