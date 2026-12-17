# Tecvol · Reparación de transformadores

Sistema de seguimiento de reparaciones: página pública, portal de clientes y panel del taller.
Contexto del producto en [PRODUCT.md](PRODUCT.md).

Stack: Next.js (App Router) + Tailwind CSS + Firebase plan Spark (Auth y Firestore), deploy en Vercel.

## Desarrollo

```bash
npm install
npm run dev
```

Sin variables de Firebase, en desarrollo la app usa **datos locales de prueba** (`src/lib/datos/local`): dos
empresas ficticias con sus equipos, y una cuenta por rol: administrador, jefe de taller, cliente y comercial (en
`/ingresar`; están en `src/lib/datos/local/autenticacion.ts`). Los códigos para probar la consulta aparecen en el pie del inicio.
Lo que se cambia en el panel se guarda en el navegador, así la consulta
y el portal muestran los mismos cambios; el panel tiene un enlace para volver a los datos de prueba. Las
cuentas que se crean en el panel (de clientes, del personal o comerciales) no reciben email: entran con la contraseña común de
`CLAVE_CUENTAS_NUEVAS` (`src/lib/datos/local/datos.ts`), que el panel y `/ingresar` muestran. En
producción sin Firebase, la consulta y el ingreso muestran que el servicio no está habilitado, salvo que
`NEXT_PUBLIC_DATOS_DE_PRUEBA=true` pida los datos de prueba para publicar una demo.

## Firebase

1. Copiar `.env.example` a `.env.local` y completar la configuración web del proyecto.
2. Publicar las reglas de Firestore (`firestore.rules`), con la consola o con la CLI:
   `firebase deploy --only firestore:rules`.
3. Cargar en Vercel las mismas variables `NEXT_PUBLIC_*`. Hoy están solo en **Production**; en **Preview**
   queda `NEXT_PUBLIC_DATOS_DE_PRUEBA=true`, así los deploys de prueba muestran la demo. Como Next.js fija
   estas variables en el build, después de cambiarlas hay que volver a desplegar.

### Colecciones que usa la página pública

**`seguimiento/{codigo}`**: lectura pública de un código conocido (`get`), sin listado (`list`).
El ID del documento es el código de seguimiento normalizado, sin guion (por ejemplo `K7RM4XPA`).

| Campo | Tipo | Contenido |
|---|---|---|
| `estado` | string | `ingresado`, `diagnostico`, `presupuesto`, `reparacion`, `ensayos`, `listo` o `entregado` |
| `equipo` | string | Descripción básica, p. ej. `Transformador trifásico 315 kVA · 13,2/0,4 kV` |
| `etapas` | map | Fecha (timestamp) de inicio de cada etapa alcanzada, con las mismas claves que `estado` |
| `actualizado` | timestamp | Último cambio |

Solo datos públicos: nada del cliente ni presupuestos. El panel interno actualiza este documento cada vez que
cambia el estado del equipo.

**`consultas/{id}`**: cualquiera crea (las reglas validan campos y largos); solo el personal lee. No se borran.

El código de seguimiento se genera con `generarCodigo()` en `src/lib/dominio/codigo.ts`: 8 caracteres, sin
0/O/1/I/L, mostrado como `XXXX-XXXX`.

### Ingreso (Firebase Auth)

`/ingresar` usa email y contraseña. En la consola de Firebase hay que activar el proveedor
**Correo electrónico/contraseña** (Authentication → Método de acceso). La app no ofrece registro público: las
cuentas las crea un administrador desde el panel (ver más abajo).

Después de ingresar, el cliente va a `/portal`, el personal a `/panel` y el comercial a `/comercial`. El enlace "¿Olvidó su contraseña?"
envía el email de Firebase para elegir una nueva.

**Enlace para elegir la contraseña.** Vence en poco tiempo y cada email nuevo anula el anterior; Firebase no
deja alargar el plazo. Para que el cliente vea qué pasó y pida otro en el mismo lugar, el enlace lleva a
`/ingresar/clave`, una página propia: hay que configurarlo en la consola, en Authentication → Plantillas →
Restablecimiento de contraseña → editar (lápiz) → **Personalizar la URL de acción**, con
`https://<dominio de producción>/ingresar/clave`. Esa URL vale para todas las plantillas; la app solo usa la
de la contraseña. Primero hay que desplegar la página, después cambiar la URL. Con datos de prueba,
`/ingresar/clave?oobCode=VENCIDO` (o `USADO`) muestra un enlace que no sirve y cualquier otro código, uno que
sirve. Además, el administrador puede **reenviar el email de acceso** desde cada cuenta del panel.

### Personal del taller y roles

Es personal quien tenga un documento en `personal/{uid}` (el UID de su usuario de Authentication) con
`rol` y `email`, sin `baja`. Hay dos roles (`src/lib/dominio/roles.ts`; las reglas aplican lo mismo):

| Rol (`rol`) | Puede |
|---|---|
| `administrador` | Todo: equipos (alta, edición, estado, informe, baja), transformadores (alta, edición, baja y su comercial), empresas, cuentas de clientes, comerciales y cuentas del personal |
| `jefe-taller` | Registrar equipos y actualizarlos (datos, estado e informe), dar de baja transformadores y crear empresas con solo el nombre. No da de baja O.T. ni entra a "Empresas y cuentas": no ve ni cambia los datos de facturación, ni maneja cuentas |

Las cuentas de clientes solo leen los equipos de su empresa, en el portal.

**Comerciales.** Un comercial es una persona de afuera del taller que consigue transformadores y quiere
seguirlos. No es personal: tiene un documento en `comerciales/{uid}` (`nombre`, `email`, `creada` y `baja`) y
entra a `/comercial`, donde ve solo los transformadores que el administrador le asignó: el trafo, su empresa, el
estado de la O.T. más nueva con la fecha de cada etapa, y las veces que pasó antes por el taller. No ve el N.º
de O.T., el compromiso, los PDF, los informes ni los datos de facturación, y no cambia nada. Para eso el
comercial va copiado: el transformador lleva `comercial` (su UID) y `nombreEmpresa`, y cada
`seguimiento/{codigo}` de ese trafo lleva `comercial` y `trafo`; así las reglas le dejan leer esos documentos y
nada de `ordenes` ni de `empresas`.

**El primer administrador se crea a mano** en la consola: el usuario en Authentication → Usuarios → Agregar
usuario, y en Firestore el documento `personal/{UID}` con `rol: "administrador"` y `email`. Desde ahí, ese
administrador da de alta al resto del personal en `/panel/personal`. Un documento de `personal` sin un `rol`
válido no entra al panel.

**Nada se borra.** Las bajas son lógicas: el documento queda con `baja` (fecha) y se puede reactivar. Un
equipo de baja desaparece del portal y de la consulta pública; una cuenta de baja no puede ingresar; una
empresa se da de baja después de dar de baja (o mover) sus cuentas. Las reglas no permiten `delete`.

### Panel del taller

En `/panel` el personal (los dos roles):

- **Asigna el estado** de cada equipo, con la fecha del cambio (hoy, si no indica otra). Puede saltear etapas
  (quedan sin fecha) o volver atrás para corregir (se borran las fechas de las etapas posteriores). Un cambio
  se puede deshacer desde el aviso que aparece abajo.
- **Corrige las fechas** de cualquier etapa ya pasada, desde la misma ventana, sin cambiar el estado ni borrar
  las otras. Las etapas salteadas pueden quedar sin fecha; el ingreso y la etapa actual, no. Las fechas tienen
  que seguir el orden del taller (dos etapas pueden empezar el mismo día), también al cambiar el estado.
- Crea **órdenes de trabajo** ("+ Nueva O.T."): cada ingreso al taller es una O.T. de un **transformador**, y
  se carga en la hoja de la O.T. (ver abajo), paso por paso. El paso 1 es la orden: el cliente, el N.º de O.T.
  (obligatorio: lo genera el sistema de gestión de la empresa y se usa para facturar; si todavía no llegó, el
  botón "Usar N.º temporal" pone uno, `TEMP-0001`, que queda marcado como temporal hasta que se escribe el
  verdadero; si ya está en otra O.T. avisa pero deja seguir, porque varias se facturan juntas), la fecha de
  recepción, la de compromiso (opcional: el portal no la muestra), la referencia y el motivo del ingreso. Al guardarlo se genera el código de seguimiento y se crea
  `ordenes/{codigo}` con `faltaTrafo`: la O.T. queda en el panel como "Falta el transformador", el cliente no
  la ve y el código no sirve en la consulta pública, porque todavía no existe `seguimiento/{codigo}`. Si la
  empresa no está en la lista, el enlace "Crear una empresa nueva" de abajo la crea y la deja elegida: el jefe
  de taller escribe solo el nombre, y los datos de facturación los completa después el administrador. El paso 2
  es el transformador: se busca entre los del cliente por N.º de trafo o N.º T (también uno que tuvo antes); si
  ya pasó por el taller se elige, y si llegó con otro N.º T se le cambia ahí mismo; si no, se da de alta con su
  chapa. Al guardarlo se crea `seguimiento/{codigo}`, el cliente ve la O.T. como «Ingresado» y ya se pueden
  imprimir las **etiquetas**: la **externa** (50 × 64 mm), para pegar en el transformador, con TECVOL S.R.L., un
  QR que abre `/seguimiento/{codigo}` y el código; y la **interna** (a todo el ancho de la hoja), para el taller cuando lo
  desarma, según la nota del jefe de taller: N.º de O.T. (si es temporal, en blanco), marca, potencia, N.º de
  fábrica, N.º T, fechas de ingreso y de compromiso y empresa, más las mediciones de aislación y de relación de
  transformación para completar a mano. Las que quedan sin transformador siguen en la lista hasta completarlas o darlas de baja.
- Cada **transformador** (`transformadores/{id}`) es de un solo cliente y no cambia de dueño. Tiene su
  **N.º de trafo** (el de fábrica; obligatorio, y si no lo tiene o no se ve en la chapa, el botón "Usar N.º
  temporal" pone uno, `NT-0001`, marcado como temporal hasta que se corrige), su **N.º T** (el interno del
  cliente, opcional) y su chapa. El N.º T no se repite entre los transformadores activos de un cliente: si se
  le pone a uno el que tiene otro, se pregunta qué pasó (el cliente se lo pasó a este y aquel queda sin N.º T;
  aquel se destruyó y se da de baja; o es un error). Cada orden copia la empresa y el
  N.º de trafo (`serie`), que el portal del cliente lee sin acceder a `transformadores`, y guarda el N.º T con
  el que ingresó (`numeroTIngreso`), que no cambia aunque después se lo cambien al transformador; el
  transformador anota los N.º T que tuvo y hasta cuándo (`cambiosT`). Con eso se sigue un N.º T de un
  transformador a otro. Las órdenes cargadas antes reciben su transformador al abrir el panel
  (`migrarTransformadores`): el N.º de fabricación pasa a ser el N.º de trafo y el N.º de trafo de antes
  (`numeroTrafo`), el N.º T y el N.º T con el que ingresaron.
- La sección **Transformadores** (`/panel/transformadores`) los lista con su última O.T. y un botón **"Ver trafo"** (debajo de 1024 px, tarjetas que se tocan enteras) y los busca también
  por un N.º T que tuvieron antes o por el N.º de cualquiera de sus O.T. Se dan de alta desde el paso 2 de la hoja
  de la O.T. La página `/panel/transformador/nuevo`, que da de alta uno sin O.T. (el cliente, el N.º de trafo o uno
  temporal, el N.º T y la chapa, con aviso si el cliente ya tiene uno con el mismo N.º de trafo), quedó en el código
  sin ningún botón que la abra. La **ficha del transformador**
  (`/panel/transformador?id=`), en una sola columna, muestra arriba **"Datos y chapa"**, un desplegable como los
  pasos de la hoja (`transformador/DatosYChapa.tsx`): cerrado dice cuántos de los 17 datos de la chapa tiene
  cargados; abierto, todos, agrupados como en la chapa. Al final, **"Editar datos de chapa"** abre ahí mismo el
  formulario de "Corregir la chapa" del paso 2 y lleva al comienzo; lo que se cambia se ve en todas sus O.T. La página `/panel/transformador/editar`
  quedó en el código sin ningún botón que la abra. Debajo van todas
  sus O.T. (cada una con el N.º T con el que ingresó, si era otro), la **trazabilidad de cada N.º T** que tuvo
  (qué transformadores lo tuvieron, hasta cuándo y con qué O.T. ingresaron con él), el botón para crear su O.T.
  nueva cuando vuelve al taller y la baja (los dos roles). Por ahora la ve solo el taller.
- Abre cada **orden de trabajo** en una sola página, la **hoja de la O.T.** (`/panel/equipo`, tocando su N.º de
  O.T. en la lista; `?paso=` abre uno en particular): siete pasos desplegables en el orden de carga (orden,
  transformador, diagnóstico, presupuesto, reparación, ensayos finales y entrega). Cada uno se guarda por su cuenta
  y "Guardar y seguir" abre el próximo sin completar (`lib/dominio/pasos.ts`). Al abrir una O.T. ya empezada, la página
  baja sola hasta el paso en el que se sigue, y la barra con "Guardar" queda fija abajo de la pantalla. Un paso tiene
  tilde solo con todos sus datos; si la O.T. ya pasó esa etapa sin ellos, dice "Sin cargar" o "A medias", no cuenta
  en el avance y no frena nada. Se bloquea solo lo que no se puede
  cargar: sin orden no hay transformador, sin transformador no hay lo demás; lo que simplemente va después avisa
  pero deja cargarlo. **La fecha de cada etapa se carga en su paso** y el estado pasa a ser la última etapa con
  fecha. Los pasos con datos la completan solos con la de hoy, si está vacía y ninguna etapa posterior tiene fecha:
  el 3 y el 6 apenas se carga el informe o una lectura del protocolo (a la vista, se puede cambiar), y el 5 al guardar
  sus datos, como la aprobación del paso 4. Los pasos 4 y 7 son solo fechas y se cargan a mano. Para saltear una etapa
  se carga la fecha de la que sigue; para volver atrás se borra la fecha. Abajo, los PDF, el **recorrido** con la duración
  de cada etapa, las demás O.T. del transformador y la baja. `/panel/editar`, `/panel/informe` y
  `/panel/datos-taller` redirigen a su paso.
- Carga el **protocolo de ensayo eléctrico** en el paso 6: es el Excel del taller (`referencias/taller/Giorno 315KVA.xlsx`)
  tal cual, con las mismas celdas para completar y las mismas cuentas (`lib/dominio/protocolo.ts`, celda por celda; el
  taller pidió no corregir ninguna), y sale en PDF con el formato de esa hoja. Lo ve solo el personal: para que lo vea la
  empresa, se sube el PDF a los archivos de la orden. Arriba de la planilla se elige el conmutador, de **5 o 3 posiciones**,
  según la cantidad de puntos cargados en la chapa: la de 3 es `Coema 25KVA Nro 5844.xlsx`, con las mismas fórmulas, sin las
  columnas 2 y 4 y con las tensiones de los extremos calculadas (±5 %). La fila POSICION se puede cambiar, porque en la de 3
  el taller la numera de distintas maneras.
- En la lista, el número de cada O.T. lleva a la hoja en el próximo paso pendiente; solo las dadas de baja
  tienen un botón, "Reactivar". Debajo de 1024 px, cada O.T. es una tarjeta que se
  toca entera. El resumen de arriba (en el taller, esperan a la empresa, con aviso, entregados) filtra la lista al tocarlo. Las etiquetas se imprimen desde la grilla de arriba de la hoja. La ventana "Cambiar estado"
  (`FormularioEstado.tsx`) quedó en el código sin ningún botón que la abra, mientras el cliente prueba sin ella.
- **Edita los datos** de un equipo y carga su **informe de diagnóstico** en los pasos 1 y 3 de la hoja.
- **Lleva el orden de los trabajos**: la lista muestra cuántos días lleva cada equipo en el taller (desde el
  ingreso, hasta que está listo) y desde la aprobación del presupuesto (el inicio de "Reparación", mientras está
  en reparación o en ensayos). Pasado el límite, lo marca en rojo y lo cuenta arriba ("con aviso de demora"); hay
  una vista con solo esos. De entrada ordena por ingreso, el más antiguo primero; también por aprobación o por
  último cambio. Los límites (30 y 15 días por defecto) los cambia el administrador desde la lista y se guardan
  en `ajustes/avisos`. Los avisos se ven solo en el panel: no hay emails.
- Carga los **datos del taller** de cada reparación (paso 5 de la hoja): lo que anota el taller y no va en
  el informe. Hoy, por bobina de alta y de baja, el material y la medida del alambre, las espiras y el peso del
  conductor; el aislamiento de prespan (medidas y peso), las derivaciones y los materiales. Si se suman otros
  datos del taller, van en este mismo paso. En un reingreso, puede copiar los de una orden anterior del mismo
  transformador. Como el informe, solo lo ve el personal.

Solo el administrador:

- **Da de baja un equipo** desde "Editar", y lo reactiva desde la vista "Dados de baja" de la lista.
- En `/panel/empresas`, **crea, renombra y da de baja empresas y cuentas de clientes**, carga y cambia los
  **datos de facturación** de cada empresa (también de las que creó el jefe de taller), y pasa una cuenta a
  otra empresa. La cuenta se crea con una contraseña que nadie conoce y el cliente recibe el email de
  Firebase para elegir la suya.
- En `/panel/personal`, **crea cuentas del personal** con su rol, les cambia el rol o las da de baja. Su
  propia cuenta no la puede tocar, para no quedarse sin acceso por error.
- En `/panel/comerciales`, **crea comerciales** (nombre y email; reciben el email para elegir la contraseña),
  les cambia el nombre, reenvía el email de acceso, los da de baja o los reactiva. En la ficha de cada
  transformador, la sección **Comercial** elige quién lo consiguió (o ninguno): el panel copia el comercial
  al transformador y a sus O.T., y las O.T. nuevas de ese trafo lo copian solas. Si se renombra la empresa,
  el nombre copiado en sus transformadores con comercial se actualiza en el mismo guardado.

Para que el alta de cuentas funcione, Firebase tiene que permitir crear cuentas desde la app: en Authentication
→ Configuración → Acciones del usuario, dejar marcada **Habilitar la creación (registro)**. Es gratis. La app
no muestra registro público, pero esa opción también permitiría crear una cuenta a quien use la API
directamente: esa cuenta no tendría empresa ni sería personal ni comercial, así que no vería datos.

### Colecciones del portal y del panel

| Colección | Quién lee | Quién escribe | Contenido |
|---|---|---|---|
| `personal/{uid}` | El administrador; cada uno, el suyo | El administrador (no el suyo) | `rol`, `email` y `baja` (opcional) |
| `empresas/{id}` | El personal; cada cliente, la suya | El administrador; el jefe de taller solo la crea, con `nombre` y `creada` | `nombre`: como lo ve el cliente en su portal; `facturacion` (razón social, CUIT, domicilio, teléfonos, inicio de actividades); `creada`; `baja` |
| `clientes/{uid}` | El administrador; cada cliente, la suya | El administrador | `empresa` (el ID de `empresas`), `email` y `baja` |
| `comerciales/{uid}` | El administrador; cada comercial, el suyo | El administrador | `nombre`, `email`, `creada` y `baja` |
| `transformadores/{id}` | El personal; cada comercial, los suyos | El personal; solo el administrador cambia `comercial` y `nombreEmpresa` | `empresa`, `numero`, `numeroT`, chapa…, `comercial` (UID) y `nombreEmpresa` (la copia que lee el comercial), y `baja` |
| `ordenes/{codigo}` | El personal; cada cliente, las de su empresa | El personal | `empresa`, `trafo`, `referencia`, `serie`, `numeroOrden`, `numeroOrdenTemporal`, `numeroTIngreso` (antes `numeroTrafo`), `compromiso`, chapa, `archivos` (los PDF, ver abajo)… y `baja` |
| `informes/{codigo}` | El personal | El personal | Informe de diagnóstico |
| `datosTaller/{codigo}` | El personal | El personal | Datos del taller: bobinado (alambre, espiras, peso), prespan, derivaciones y materiales |
| `protocolos/{codigo}` | El personal | El personal | Protocolo de ensayo eléctrico: las celdas que se completan en el Excel del taller, por su referencia (`H5`, `C25`…), y las `posiciones` del conmutador (3 o 5; sin el campo, 5) |
| `ajustes/avisos` | El personal | El administrador | `ingreso` y `aprobacion`: días (enteros, de 1 a 365) antes del aviso de demora |

El estado y las etapas viven solo en `seguimiento/{codigo}`: el panel lo escribe y el portal y la consulta
pública lo leen. Solo el personal recorre `seguimiento` entera (el comercial, solo los documentos con su
`comercial`); las reglas validan que el estado sea uno de la lista. En `seguimiento` y `ordenes`, solo el
administrador pone o saca `baja`; en `transformadores`, los dos roles. En `seguimiento`, solo el administrador
cambia `comercial` y `trafo`; al crear uno, las reglas comprueban que el comercial copiado sea el del
transformador.

El portal es de consulta: el cliente ve los equipos de su empresa, el estado de cada uno, la fecha de cada
etapa y los entregados. Con "Compartir seguimiento" le pasa un equipo a otra persona (un operario, por
ejemplo): una tarjeta con el QR y los datos del equipo, y el enlace a `/seguimiento/{codigo}`, que en el celular se
manda con el menú de compartir del teléfono. No aprueba presupuestos ni manda mensajes desde la app; eso se arregla con el taller.
Una cuenta sin `clientes/{uid}` entra al portal y ve el aviso de que todavía no está asociada a una empresa.

### App Check (opcional)

Si `NEXT_PUBLIC_RECAPTCHA_SITE_KEY` tiene una clave de reCAPTCHA v3, la app inicializa App Check. Protege
la cuota gratuita de lecturas frente a bots. **Pendiente:** registrar la clave y activar la verificación
obligatoria de Firestore en la consola. En localhost, `NEXT_PUBLIC_APPCHECK_DEBUG=true` imprime un token de
depuración en la consola del navegador.

## PDF de las órdenes (Supabase Storage)

En la ficha de cada O.T., el personal (los dos roles) arrastra PDF a un recuadro o los elige; el cliente de
la empresa los ve y los abre en su portal, dentro de la O.T. Hasta 50 MB cada uno, el máximo del plan gratis.
Uno subido por error se da de baja: el cliente deja de verlo y el archivo queda guardado.

Firebase Storage necesita el plan Blaze (con tarjeta), así que los archivos van al bucket privado `ordenes`
del proyecto `tecvol-transformadores` de Supabase (São Paulo, plan Free: 1 GB en total). El bucket se crea con
`supabase/migrations/20261101213900_bucket_ordenes.sql` y no tiene políticas: nadie llega con la clave
pública. Las rutas `/api/archivos/subida` y `/api/archivos/enlace` (`src/lib/servidor/archivos.ts`) leen la
orden de Firestore con el token del usuario, así deciden las mismas reglas, y con la clave secreta entregan un
enlace firmado: el navegador sube y abre el PDF directo en Supabase. La orden guarda en `archivos` el id, el
nombre, el tamaño, quién lo subió, la fecha, la ruta en el bucket (`{codigo}/{id}/{nombre}.pdf`) y la baja.

Variables, solo del servidor (en Vercel, en Production; en local, en `.env.local`):

- `SUPABASE_URL`: Supabase → Project Settings → Data API → Project URL.
- `SUPABASE_SECRET_KEY`: Supabase → Project Settings → API Keys → Secret keys. Nunca con `NEXT_PUBLIC_`.

Cuidados del plan Free: el proyecto se pausa si pasa una semana casi sin actividad (Supabase avisa por email
una semana antes; se reactiva desde el panel de Supabase) y la cuenta admite dos proyectos activos gratis. Si
algún día se activa la verificación obligatoria de App Check en Firestore, las rutas dejan de poder leer las
órdenes: habría que mandarles también el token de App Check. Con datos de prueba, los PDF quedan en IndexedDB
de ese navegador.

## Ambiente de pruebas (stage)

Para que el cliente pruebe antes de pasar a producción, con datos y cuentas propios. Se ve igual que el sitio
real, salvo por el cartel de `NEXT_PUBLIC_AMBIENTE=stage`.

| Pieza | Producción | Stage |
|---|---|---|
| Código | rama `main` | rama `stage` |
| Sitio | Vercel `tecvol-transformadores` | Vercel `tecvol-transformadores-stage` |
| Datos y cuentas | Firebase `tecvol-portal` | Firebase `tecvol-transformadores-stage` |
| PDF | Supabase, bucket `ordenes` | el mismo proyecto, bucket `ordenes-stage` |

El ID del proyecto de Firebase de producción sigue siendo `tecvol-portal`: Firebase no deja cambiarlo.

**Cómo se trabaja.** Los cambios van a `stage`; cada push ahí publica en el sitio de pruebas. Un push a `main`
publica directo en producción, así que `main` recibe solo lo que el cliente ya aprobó. Para pasar a producción:

1. Si cambió `firestore.rules`, publicarlas primero en producción: `firebase deploy --only firestore:rules --project default`.
2. Unir `stage` a `main` y subir `main`.

En stage las reglas se publican con `firebase deploy --only firestore:rules --project stage`.

**Variables en Vercel** (proyecto de stage, en Production, porque ahí `stage` es la rama de producción): las seis
`NEXT_PUBLIC_FIREBASE_*` del proyecto de stage, `SUPABASE_URL` y `SUPABASE_SECRET_KEY` (las mismas de producción,
no hay otro proyecto gratis disponible), `SUPABASE_BUCKET=ordenes-stage` y `NEXT_PUBLIC_AMBIENTE=stage`. Cada
proyecto de Vercel saltea el build de la rama del otro (Settings → Git → Ignored Build Step).

**Lo que se configura a mano en la consola de Firebase de stage**, porque no se copia de producción: activar
**Correo electrónico/contraseña**, crear el primer administrador (ver [Personal del taller y roles](#personal-del-taller-y-roles))
y poner la URL de acción de los emails en `https://<dominio de stage>/ingresar/clave`.

Los datos no se copian de producción: stage arranca vacío y lo carga quien prueba. Las etiquetas y los enlaces
para compartir usan el dominio donde se generan, así que una etiqueta impresa en stage lleva a stage: no hay que
pegarla en un transformador real. En local, `.env.local` apunta a stage, para no escribir datos reales.

## Acceso a datos

Los componentes no usan Firebase directamente: pasan por los repositorios de `src/lib/datos/repositorios.ts`.
Para migrar a Supabase/Postgres alcanza con una nueva implementación de esas interfaces.
