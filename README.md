# Tecvol · Reparación de transformadores

Sistema de seguimiento de reparaciones: página pública, portal de clientes y panel del taller.
Contexto del producto en [PRODUCT.md](PRODUCT.md).

Stack: Next.js (App Router) + Tailwind CSS + Supabase plan Free (Postgres, Auth y Storage), deploy en Vercel.

> **Migración en curso.** La base y las cuentas pasan de Firebase a Supabase. Stage ya está en Supabase; el sitio real sigue
> en Firebase hasta el pase: `firestore.rules` y `firebase.json` quedan en el repo mientras sea el respaldo.

## Desarrollo

```bash
npm install
npm run dev
```

Sin variables de Supabase, en desarrollo la app usa **datos locales de prueba** (`src/lib/datos/local`): dos
empresas ficticias con sus equipos, y una cuenta por rol: administrador, jefe de taller, cliente y comercial (en
`/ingresar`; están en `src/lib/datos/local/autenticacion.ts`). Los códigos para probar la consulta aparecen en el pie del inicio.
Lo que se cambia en el panel se guarda en el navegador, así la consulta
y el portal muestran los mismos cambios; el panel tiene un enlace para volver a los datos de prueba. Las
cuentas que se crean en el panel (de clientes, del personal o comerciales) no reciben email: entran con la contraseña común de
`CLAVE_CUENTAS_NUEVAS` (`src/lib/datos/local/datos.ts`), que el panel y `/ingresar` muestran. En
producción sin Supabase, la consulta y el ingreso muestran que el servicio no está habilitado, salvo que
`NEXT_PUBLIC_DATOS_DE_PRUEBA=true` pida los datos de prueba para publicar una demo.

## Supabase

1. Copiar `.env.example` a `.env.local` y completar la URL, la clave pública y, para crear cuentas, la secreta.
2. Aplicar en orden las migraciones de `supabase/migrations` (tablas, permisos, funciones y el bucket de los PDF).
   `supabase/tests/permisos.sql` prueba los permisos de cada rol: se corre en el editor SQL del proyecto de stage y
   termina siempre con un error a propósito, que deshace todo y cuenta cuántas pruebas salieron bien.
3. Configurar las cuentas y los emails en la consola (ver [Ingreso](#ingreso-supabase-auth)).
4. Cargar las mismas variables en Vercel. Como Next.js fija las `NEXT_PUBLIC_*` en el build, después de cambiarlas
   hay que volver a desplegar. `SUPABASE_SECRET_KEY` va sin `NEXT_PUBLIC_`: pasa por encima de todos los permisos y
   solo la usa el servidor, en `/api/cuentas`.

El navegador habla directo con la base. Quién puede leer o cambiar cada cosa lo deciden las políticas de la base
(RLS), no la app; `src/lib/datos/supabase/base.ts` tiene la forma de las tablas para que TypeScript revise los pedidos,
y hay que actualizarlo si cambian.

### Base local

Para desarrollar sin tocar stage, la base, las cuentas, los PDF y los emails corren en esta máquina con Docker:

```bash
npx supabase@3.7.0 start             # la primera vez baja unos 3 GB de imágenes
npx supabase@3.7.0 db reset --local  # la vacía, aplica las migraciones y carga supabase/seed.sql
npx supabase@3.7.0 stop              # la apaga; los datos quedan
```

`start` muestra la URL y las claves locales: van en `.env.local` en lugar de las de stage, y la app se abre en el puerto
3700 (`npm run dev -- --port 3700`), que es adonde llevan los enlaces de los emails. Los emails no salen: se leen en
`http://localhost:54324`. Hay una cuenta por rol, las mismas de la demo. Nunca usar `db reset` con `--linked`: borra la
base del proyecto de la nube.

### De stage a producción

Cada cambio de la base es un archivo nuevo en `supabase/migrations`; uno ya aplicado no se edita. Se prueba en local y
después en stage, siempre, porque ahí aparecen la latencia y los problemas de red. Stage no tiene datos críticos: para
ensayar un cambio grande se puede pisar con una copia de producción, cambiando antes los emails de las cuentas por
ficticios, y correr encima las migraciones pendientes. En producción: primero una copia, después las mismas migraciones
(`supabase db push`) y al final el código. Como la base cambia antes, cada migración tiene que andar también con el código
que está publicado.

### Traer los datos de Firestore

Se usa una vez por ambiente, en el pase a Supabase; después se puede borrar `scripts/importar-firestore`. Trae todos los
datos y las cuentas con su contraseña. Lee de Firebase y no le cambia nada:

```bash
node scripts/importar-firestore/bajar.mjs <proyecto de Firebase> supabase/.temp/importar
node scripts/importar-firestore/convertir.mjs supabase/.temp/importar    # arma importar.sql, o dice qué hay que resolver antes
npx supabase@3.7.0 db reset --local --no-seed
npx supabase@3.7.0 db query --file supabase/.temp/importar/importar.sql
node scripts/importar-firestore/comparar.mjs supabase/.temp/importar     # con SUPABASE_PUBLICA y SUPABASE_SECRETA, las locales
```

`comparar` lee lo bajado con el código anterior y la base local con el nuevo, como lo ve cada cuenta: tiene que dar cero
diferencias. Recién entonces se corre el mismo `importar.sql` en el proyecto de la nube (`db query --remote=<ref>`), que
tiene que estar vacío. El archivo entra entero o no entra. La carpeta tiene datos de clientes y contraseñas cifradas: no se
comparte y se borra al terminar. Los PDF no se mueven: en producción quedan en el mismo bucket.

Con Avast, Node necesita `NODE_EXTRA_CA_CERTS` con su certificado para conectarse a Firebase.

El pase del sitio real, paso por paso y con la vuelta atrás, está en
[scripts/importar-firestore/PASE.md](scripts/importar-firestore/PASE.md).

### Lo que usa la página pública

**Consulta por código**: la función `seguimiento_publico(código)` devuelve el estado, la descripción del equipo, la
fecha de cada etapa y el último cambio de una O.T. activa con transformador, más el N.º de trafo (si no es temporal)
y el N.º T, para que el cliente sepa cuál es. Nada de la empresa ni de presupuestos, y sin forma de listar: quien no
tiene cuenta no puede leer ninguna tabla.

**`consultas`**: cualquiera crea (la base valida campos y largos); solo el personal lee. No se borran.

El código de seguimiento se genera con `generarCodigo()` en `src/lib/dominio/codigo.ts`: 8 caracteres, sin
0/O/1/I/L, mostrado como `XXXX-XXXX`.

### Ingreso (Supabase Auth)

`/ingresar` usa email y contraseña. La app no ofrece registro público: las cuentas las crea un administrador desde el
panel (ver más abajo). Después de ingresar, el cliente va a `/portal`, el personal a `/panel` y el comercial a
`/comercial`; con qué rol entra cada uno lo dice la función `mi_rol`.

**Enlace para elegir la contraseña.** Lo reciben las cuentas nuevas y quien usa "¿Olvidó su contraseña?". Lleva a
`/ingresar/clave?codigo=…`, vence en una hora, sirve una sola vez y cada email nuevo anula el anterior. Abrirlo no lo
gasta (la función `enlace_de_clave` solo lo mira): se usa al guardar la contraseña. Si ya no sirve, la página dice qué
pasó y deja pedir otro en el mismo lugar. Con datos de prueba, `/ingresar/clave?codigo=VENCIDO` (o `USADO`) muestra
un enlace que no sirve y cualquier otro código, uno que sirve. Además, el administrador puede **reenviar el email de
acceso** desde cada cuenta del panel.

**Lo que se configura en cada proyecto de Supabase.** El SMTP va primero y a mano, en la consola. Lo demás sale de
`supabase/config.jsonc` (lo propio de cada proyecto, en `remotes`): `npx supabase@3.7.0 config diff --remote=<ref>` muestra
qué cambiaría y `config push --remote=<ref>` lo aplica.

- Authentication → Sign In / Providers: desactivar **Allow new users to sign up** (las cuentas las crea el servidor) y
  poner 8 como largo mínimo de la contraseña.
- Authentication → URL Configuration → **Site URL**: el dominio del sitio, sin barra al final. Con él se arma el enlace.
- Authentication → Emails → **SMTP Settings**: un servidor de correo propio. El que trae Supabase es solo para probar:
  manda muy pocos emails por hora y solo a los miembros del equipo. Va antes que la plantilla: en el plan gratis, sin
  SMTP propio no deja cambiarla.
- Authentication → Emails → **Reset password**: el asunto y el contenido de `supabase/plantillas/elegir-clave.html`.

### Personal del taller y roles

Es personal quien tenga una fila en `personal` (con el UID de su usuario de Authentication), sin `baja`. Hay dos
roles (`src/lib/dominio/roles.ts`; los permisos de la base aplican lo mismo):

| Rol (`rol`) | Puede |
|---|---|
| `administrador` | Todo: equipos (alta, edición, estado, informe, baja), transformadores (alta, edición, baja y su comercial), empresas, cuentas de clientes, comerciales y cuentas del personal |
| `jefe-taller` | Registrar equipos y actualizarlos (datos, estado e informe), dar de baja transformadores y crear empresas con solo el nombre. No da de baja O.T. ni entra a "Empresas y cuentas": no ve ni cambia los datos de facturación, ni maneja cuentas |

Las cuentas de clientes solo leen los equipos de su empresa, en el portal.

**Comerciales.** Un comercial es una persona de afuera del taller que consigue transformadores y quiere
seguirlos. No es personal: tiene una fila en `comerciales` y
entra a `/comercial`, donde ve solo los transformadores que el administrador le asignó: el trafo, su empresa, el
estado de la O.T. más nueva con la fecha de cada etapa, y las veces que pasó antes por el taller. No ve el N.º
de O.T., el compromiso, los PDF, los informes ni los datos de facturación, y no cambia nada: no lee ninguna tabla,
solo lo que le arma la función `mis_transformadores` con los que lo tienen en `comercial`.

**El primer administrador se crea a mano** en la consola: el usuario en Authentication → Users → Add user, y en el
editor SQL su fila en `personal`:

```sql
insert into public.personal (uid, email, rol)
select id, email, 'administrador' from auth.users where email = 'administrador@ejemplo.com';
```

Desde ahí, ese administrador da de alta al resto del personal en `/panel/personal`.

**Nada se borra.** Las bajas son lógicas: la fila queda con `baja` (fecha) y se puede reactivar. Un
equipo de baja desaparece del portal y de la consulta pública; una cuenta de baja no puede ingresar; una
empresa se da de baja después de dar de baja (o mover) sus cuentas. La base no le permite borrar a nadie.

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
  la O.T. sin transformador: queda en el panel como "Falta el transformador", el cliente no
  la ve y el código todavía no sirve en la consulta pública. Si la
  empresa no está en la lista, el enlace "Crear una empresa nueva" de abajo la crea y la deja elegida: el jefe
  de taller escribe solo el nombre, y los datos de facturación los completa después el administrador. El paso 2
  es el transformador: se busca entre los del cliente por N.º de trafo o N.º T (también uno que tuvo antes); si
  ya pasó por el taller se elige, y si llegó con otro N.º T se le cambia ahí mismo; si no, se da de alta con su
  chapa. Al guardarlo, el cliente ve la O.T. como «Ingresado» y ya se pueden
  imprimir las **etiquetas**: la **externa** (50 × 64 mm), para pegar en el transformador, con TECVOL S.R.L., un
  QR que abre `/seguimiento/{codigo}` y el código; y la **interna** (a todo el ancho de la hoja), para el taller cuando lo
  desarma, según la nota del jefe de taller: N.º de O.T. (si es temporal, en blanco), marca, potencia, N.º de
  fábrica, N.º T, fechas de ingreso y de compromiso y empresa, más las mediciones de aislación y de relación de
  transformación para completar a mano. Las que quedan sin transformador siguen en la lista hasta completarlas o darlas de baja.
- Cada **transformador** (tabla `transformadores`) es de un solo cliente y no cambia de dueño. Tiene su
  **N.º de trafo** (el de fábrica; obligatorio, y si no lo tiene o no se ve en la chapa, el botón "Usar N.º
  temporal" pone uno, `NT-0001`, marcado como temporal hasta que se corrige), su **N.º T** (el interno del
  cliente, opcional) y su chapa. El N.º T no se repite entre los transformadores activos de un cliente: si se
  le pone a uno el que tiene otro, se pregunta qué pasó (el cliente se lo pasó a este y aquel queda sin N.º T;
  aquel se destruyó y se da de baja; o es un error). Cada orden guarda el N.º T con
  el que ingresó (`numero_t_ingreso`), que no cambia aunque después se lo cambien al transformador; los N.º T que tuvo
  cada transformador, y hasta cuándo, quedan en `cambios_t`. Las dos cosas las anota la base sola. Con eso se sigue un
  N.º T de un transformador a otro.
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
  sus datos, como la aprobación del paso 4. Los pasos 4 y 7 son solo dos fechas:
  guardar anota sola la segunda (aprobado, entregado) con la de hoy, y el botón lo dice ("Marcar aprobado", "Marcar
  entregado"); si lo que se guarda es la primera (enviado, listo), queda solo esa, y así se ve cuánto se tardó en
  aprobar. Para saltear una etapa se carga la fecha de la que sigue; para volver atrás se borra la fecha. Abajo, los
  PDF, el **recorrido** con la duración de cada etapa, las demás O.T. del transformador y la baja. `/panel/editar`, `/panel/informe` y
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
  en `limites_avisos`. Los avisos se ven solo en el panel: no hay emails.
- Carga los **datos del taller** de cada reparación (paso 5 de la hoja): lo que anota el taller y no va en
  el informe. Hoy, por bobina de alta y de baja, el material y la medida del alambre, las espiras y el peso del
  conductor; el aislamiento de prespan (medidas y peso), las derivaciones y los materiales. Si se suman otros
  datos del taller, van en este mismo paso. En un reingreso, puede copiar los de una orden anterior del mismo
  transformador. Como el informe, solo lo ve el personal.

Solo el administrador:

- **Da de baja un equipo** desde "Editar", y lo reactiva desde la vista "Dados de baja" de la lista.
- En `/panel/empresas`, **crea, renombra y da de baja empresas y cuentas de clientes**, carga y cambia los
  **datos de facturación** de cada empresa (también de las que creó el jefe de taller), y pasa una cuenta a
  otra empresa. La cuenta se crea con una contraseña que nadie conoce y el cliente recibe el email
  para elegir la suya.
- En `/panel/personal`, **crea cuentas del personal** con su rol, les cambia el rol o las da de baja. Su
  propia cuenta no la puede tocar, para no quedarse sin acceso por error.
- En `/panel/comerciales`, **crea comerciales** (nombre y email; reciben el email para elegir la contraseña),
  les cambia el nombre, reenvía el email de acceso, los da de baja o los reactiva. En la ficha de cada
  transformador, la sección **Comercial** elige quién lo consiguió (o ninguno).

Las cuentas las crea el servidor (`POST /api/cuentas`), que comprueba en la base que quien pide sea administrador y usa
`SUPABASE_SECRET_KEY`; sin esa variable, el panel avisa que falta configurarla. Después sale el email. Si la cuenta se
creó pero el email no salió, el panel lo dice y hay que reenviarlo desde la lista.

### Tablas

| Tabla | Quién lee | Quién cambia | Contenido |
|---|---|---|---|
| `personal` | El administrador | El administrador (no su propia fila) | `rol`, `email` y `baja` |
| `empresas` | El personal | El administrador; el jefe de taller solo la crea, con el nombre | El nombre, como lo ve el cliente en su portal, los datos de facturación y `baja` |
| `clientes` | El administrador | El administrador | `empresa`, `email` y `baja` |
| `comerciales` | El administrador | El administrador | `nombre`, `email` y `baja` |
| `transformadores` | El personal | El personal; solo el administrador cambia `comercial` | La empresa, el N.º de trafo, el N.º T, la chapa, `comercial` y `baja` |
| `cambios_t` | El personal | La base, al cambiar un N.º T | Los N.º T que tuvo cada transformador y hasta cuándo |
| `ordenes` | El personal | El personal; solo el administrador pone o saca `baja` | El código, la empresa, el transformador, el estado y la fecha de cada etapa, el N.º de O.T., el N.º T de ingreso, el compromiso, la referencia y el motivo |
| `archivos` | El personal | El personal | Los PDF de cada orden (ver abajo) |
| `informes`, `datos_taller`, `protocolos` | El personal | El personal | Los pasos 3, 5 y 6 de la hoja: una fila por orden, con quién la guardó y cuándo. En el protocolo, las celdas van por su referencia en el Excel (`H5`, `C25`…) |
| `limites_avisos` | El personal | El administrador | Días (de 1 a 365) antes del aviso de demora |
| `consultas` | El personal | Cualquiera crea | Lo que llega del formulario público |

El cliente no lee ninguna tabla: la función `mi_portal` le arma los equipos activos de su empresa, sin el compromiso ni lo
que es solo del taller.

El portal es de consulta: el cliente ve los equipos de su empresa, el estado de cada uno, la fecha de cada
etapa y los entregados. Con "Compartir seguimiento" le pasa un equipo a otra persona (un operario, por
ejemplo): una tarjeta con el QR y los datos del equipo, y el enlace a `/seguimiento/{codigo}`, que en el celular se
manda con el menú de compartir del teléfono. No aprueba presupuestos ni manda mensajes desde la app; eso se arregla con el taller.
Una cuenta sin fila en `clientes` entra al portal y ve el aviso de que todavía no está asociada a una empresa.

## PDF de las órdenes (Supabase Storage)

En la ficha de cada O.T., el personal (los dos roles) arrastra PDF a un recuadro o los elige; el cliente de
la empresa los ve y los abre en su portal, dentro de la O.T. Hasta 50 MB cada uno, el máximo del plan gratis.
Uno subido por error se da de baja: el cliente deja de verlo y el archivo queda guardado.

Van al bucket privado `ordenes`, del mismo proyecto que la base (plan Free: 1 GB en total). El navegador los sube y los
abre directo en Supabase con un enlace firmado que vence a los 10 minutos; quién puede lo deciden las políticas del
bucket: el personal, todos; el cliente, los activos de las órdenes de su empresa. La tabla `archivos` guarda el nombre,
el tamaño, quién lo subió, la fecha, la ruta en el bucket (`{codigo}/{id}/{nombre}.pdf`) y la baja.

Cuidados del plan Free: el proyecto se pausa si pasa una semana casi sin actividad (Supabase avisa por email
una semana antes; se reactiva desde el panel de Supabase), la cuenta admite dos proyectos activos gratis y **no hay
copias de seguridad automáticas**. Con datos de prueba, los PDF quedan en IndexedDB de ese navegador.

## Ambiente de pruebas (stage)

Para que el cliente pruebe antes de pasar a producción, con datos y cuentas propios. Se ve igual que el sitio
real, salvo por el cartel de `NEXT_PUBLIC_AMBIENTE=stage`.

| Pieza | Producción | Stage |
|---|---|---|
| Código | rama `main` | rama `stage` |
| Sitio | Vercel `tecvol-transformadores` | Vercel `tecvol-transformadores-stage` |
| Datos, cuentas y PDF | Supabase `tecvol-transformadores` | Supabase `tecvol-transformadores-stage` (en otra cuenta) |

**Cómo se trabaja.** Los cambios van a `stage`; cada push ahí publica en el sitio de pruebas. Un push a `main`
publica directo en producción, así que `main` recibe solo lo que el cliente ya aprobó. Para pasar a producción:

1. Si hay migraciones nuevas en `supabase/migrations`, aplicarlas primero en el proyecto de producción.
2. Unir `stage` a `main` y subir `main`.

**Variables en Vercel** (proyecto de stage, en Production, porque ahí `stage` es la rama de producción): las tres de
Supabase con los valores del proyecto de stage y `NEXT_PUBLIC_AMBIENTE=stage`. Cada proyecto de Vercel saltea el build
de la rama del otro (Settings → Git → Ignored Build Step).

Lo que se configura a mano en la consola no se copia de producción: hay que repetirlo en stage (ver
[Ingreso](#ingreso-supabase-auth)), igual que crear el primer administrador (ver
[Personal del taller y roles](#personal-del-taller-y-roles)).

Los datos no se copian de producción: stage arranca vacío y lo carga quien prueba. Las etiquetas y los enlaces
para compartir usan el dominio donde se generan, así que una etiqueta impresa en stage lleva a stage: no hay que
pegarla en un transformador real. En local, `.env.local` apunta a stage, para no escribir datos reales.

## Acceso a datos

Los componentes no usan Supabase directamente: pasan por los repositorios de `src/lib/datos/repositorios.ts`, con dos
implementaciones: `src/lib/datos/supabase` y los datos de prueba, `src/lib/datos/local`.
