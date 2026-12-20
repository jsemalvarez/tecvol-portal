# Pase a producción: de Firebase a Supabase

Guía para una sola vez. Se borra con el resto de esta carpeta cuando el pase queda firme (parte 5).

- **Usted**: lo que hace el dueño del sitio. Son las claves, los ingresos y las decisiones.
- **Claude**: lo demás. Cada parte que toca producción se hace recién con un OK para esa parte.

| | Hoy | Después del pase |
|---|---|---|
| Código en `main` | `d472467` | la rama `migracion-supabase` |
| Base y cuentas | Firebase `tecvol-portal` | Supabase `farzgxarvlbikxyglcib` |
| PDF | Supabase `farzgxarvlbikxyglcib`, bucket `ordenes` | el mismo, no se mueven |
| Versión publicada en Vercel | `dpl_HeJYZoyW5AccC9dhPbxgDyK9ZFxe` | la nueva; la de hoy queda para volver |

**Qué nota la gente.** Misma dirección, mismo email y misma contraseña. Hay media hora en la que se puede mirar pero no
guardar, ni el taller ni el formulario de consultas de la página pública; va fuera del horario del taller. Después, cada uno tiene que recargar la página e ingresar de nuevo una vez. En el
panel del administrador aparece además el perfil comercial, que ya estaba en stage.

**Ensayado** el 2026-12-20 con una copia de los datos reales en la base local: 183 comparaciones, 0 distintas. Bajar
tardó 24 s, cargar 11 s y comparar 11 s. Entran 18 cuentas; las 2 que no tienen perfil en Firebase no se pasan.

Los comandos son para Git Bash, desde la raíz del repo, con
`export NODE_EXTRA_CA_CERTS="C:/ProgramData/Avast Software/Avast/wscert.pem"`.

## 1. Stage primero

El sitio de stage pasa a Supabase con los mismos pasos que después se usan en producción, incluida la vuelta atrás. Desde
acá `stage` ya no sirve para un arreglo urgente del sitio real (saldría de `main`), así que conviene hacerlo pocos días
antes del pase o el mismo día.

1. **Usted**: en Vercel, proyecto `tecvol-transformadores-stage`, cambiar `SUPABASE_SECRET_KEY` de Production por la clave
   secreta del proyecto **de stage**. La que está ahora es la de producción, porque los PDF de stage iban a ese proyecto.
2. **Claude**: cargar en Production de ese proyecto `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
3. **Claude**: en `supabase/config.jsonc`, poner en `remotes.stage` la dirección `https://tecvol-transformadores-stage.vercel.app`,
   y `config push --remote=zitmxsgwkmsmpjlfgpdg`.
4. **Claude**: publicar como en los pasos 6 a 8 de la parte 3, con `git push origin migracion-supabase:stage`.
5. **Claude**: ensayar la vuelta atrás: volver a la versión anterior, ver que el sitio quede en Firebase, y otra vez a la nueva.
6. **Claude**: ensayar el cierre de la carga en el Firebase de stage, que ya no usa nadie (`reglas/cerrar.json`, con
   `--project tecvol-transformadores-stage`).
7. **Claude**: volver el Ignored Build Step de stage a `[ "$VERCEL_GIT_COMMIT_REF" != "stage" ]`.

## 2. Preparar producción, sin que se note

El sitio publicado no usa nada de esto, así que se puede hacer días antes.

1. **Usted**: en Resend, crear una clave nueva para producción: permiso *Sending access*, dominio `tecvol.com.ar`.
2. **Usted**: pegarla en Supabase, proyecto de producción → Authentication → Emails → SMTP Settings:

   | Campo | Valor |
   |---|---|
   | Sender email | `no-responder@tecvol.com.ar` |
   | Sender name | `Tecvol Transformadores` |
   | Host | `smtp.resend.com` |
   | Port | `465` |
   | Username | `resend` |
   | Password | la clave nueva |

   Va antes que el paso 5: en el plan gratis, sin SMTP propio no se puede cambiar el email.
3. **Usted**: cambiar la cuenta del CLI, que está con la de stage. En el navegador, tener abierta la cuenta de Supabase de
   producción; en la terminal (PowerShell), uno por vez:

   ```powershell
   npx.cmd supabase@3.7.0 logout
   ```

   ```powershell
   $env:NODE_EXTRA_CA_CERTS="C:/ProgramData/Avast Software/Avast/wscert.pem"; npx.cmd supabase@3.7.0 login
   ```

4. **Claude**: las tablas y los permisos. La primera línea tiene que listar solo `base_del_taller` y `enlace_de_clave`; si
   aparece otra, parar.

   ```bash
   npx supabase@3.7.0 db push --dry-run --remote=farzgxarvlbikxyglcib
   npx supabase@3.7.0 db push --yes --remote=farzgxarvlbikxyglcib
   ```

5. **Claude**: registro cerrado, contraseña de 8, dirección del sitio y el email. Primero se mira qué cambia.

   ```bash
   npx supabase@3.7.0 config diff --remote=farzgxarvlbikxyglcib
   npx supabase@3.7.0 config push --yes --remote=farzgxarvlbikxyglcib
   ```

6. **Claude**: en Vercel, proyecto `tecvol-transformadores`, agregar en Production `NEXT_PUBLIC_SUPABASE_URL` y
   `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. `SUPABASE_SECRET_KEY` ya está y es la misma. **Las de Firebase y `SUPABASE_URL` no
   se tocan**: son las que usa la versión de hoy si hay que volver a armarla. No se vuelve a desplegar.
7. **Claude**: revisar los avisos de seguridad de la base, y que en el sitio se siga abriendo un PDF.

## 3. El día del pase

Con el taller cerrado, y con tiempo por delante para probar. **Usted** tiene que estar para ingresar y decidir.

**Antes de empezar**: el proyecto de Supabase está activo y no en pausa; Docker está abierto; `stage` y `migracion-supabase`
son el mismo commit y está probado; `main` sigue en `d472467`; el jefe de taller está avisado.

| | Paso | Tarda |
|---|---|---|
| 1 | Cerrar la carga en Firebase | 2 min |
| 2 | Bajar y convertir | 1 min |
| 3 | Comprobar en la base local | 3 min |
| 4 | Cargar en producción | 1 min |
| 5 | Ver que nada cambió mientras tanto | 1 min |
| 6 | Armar la versión nueva, sin mostrarla | 2 min |
| 7 | Probarla con los datos reales | 10 min |
| 8 | Mostrarla | 1 min |
| 9 | Probar el sitio real | 10 min |

1. **Cerrar la carga.** Todo se sigue viendo, pero nadie puede guardar. También protege después: una pestaña que quedó
   abierta con la versión anterior sigue escribiendo en Firebase, y así da error en vez de perderse en silencio. Antes, ver
   en la consola de Firebase → Firestore → Reglas que las vigentes sean iguales a `reglas/abiertas.rules`.

   ```bash
   firebase deploy --only firestore:rules --config scripts/importar-firestore/reglas/cerrar.json --project tecvol-portal
   ```

   Esperar dos minutos: las reglas tardan en llegar a todos lados.

2. **Bajar y convertir.** Si `convertir` encuentra algo que no conoce, no arma el archivo y dice qué es.

   ```bash
   node scripts/importar-firestore/bajar.mjs tecvol-portal supabase/.temp/importar
   node scripts/importar-firestore/convertir.mjs supabase/.temp/importar
   ```

3. **Comprobar en la base local.** Tiene que dar **0 distintas**. Si no, parar: se reabre la carga y se arregla otro día.

   ```bash
   npx supabase@3.7.0 db reset --local --no-seed
   npx supabase@3.7.0 db query --file supabase/.temp/importar/importar.sql
   node scripts/importar-firestore/comparar.mjs supabase/.temp/importar   # con SUPABASE_PUBLICA y SUPABASE_SECRETA, las locales
   ```

4. **Cargar en producción** el mismo archivo. Entra entero o no entra, y cuenta las filas al final.

   ```bash
   npx supabase@3.7.0 db query --yes --remote=farzgxarvlbikxyglcib --file supabase/.temp/importar/importar.sql
   ```

   Después, que esté cada PDF. Tiene que dar vacío:

   ```sql
   select ruta from public.archivos a
   where not exists (select 1 from storage.objects o where o.bucket_id = 'ordenes' and o.name = a.ruta);
   ```

5. **Ver que nada cambió mientras tanto.** Se baja otra vez y se compara. Si cambió algo, se vacía la base (parte 4) y se
   repite desde el paso 2.

   ```bash
   node scripts/importar-firestore/bajar.mjs tecvol-portal supabase/.temp/importar-2
   node -e "const l=c=>JSON.parse(require('fs').readFileSync('supabase/.temp/'+c+'/firestore.json')).colecciones; require('assert').deepStrictEqual(l('importar-2'), l('importar')); console.log('Sin cambios')"
   ```

6. **Armar la versión nueva sin mostrarla.** En Vercel se apaga *Auto-assign Custom Production Domains* y se sube `main`:

   ```bash
   git push origin migracion-supabase:main
   ```

   Queda lista en su propia dirección `…vercel.app`, y el sitio sigue con la de antes. Comprobar las dos cosas.

7. **Probarla con los datos reales**, en esa dirección, que pide la cuenta de Vercel. **Usted** ingresa con su contraseña de siempre y se mira: el
   tablero, tres O.T. con sus pasos, un PDF, las empresas, las cuentas y una consulta por código. Solo mirar, no guardar nada.
   `/api/cuentas` sin sesión tiene que dar 401; un 503 es que falta la clave secreta.

   **Acá se decide.** Hasta este punto nadie vio nada y volver es reabrir la carga.

8. **Mostrarla.** En Vercel, *Promote* de esa versión. Volver a encender *Auto-assign Custom Production Domains*, y ver que
   `www.tecvoltransformadores.com.ar` y `trafos.tecvol.com.ar` abran la nueva.

9. **Probar el sitio real.** **Usted**: ingresar, guardar un cambio chico y recargar, subir un PDF, y pedir «¿Olvidó su
   contraseña?» para ver que el email llegue, si cae en spam y que el enlace abra el sitio. **Claude**: los errores en los
   registros de Supabase y de Vercel.

10. **Avisar** al taller y a los comerciales: «Recargue la página e ingrese de nuevo, con el mismo email y la misma
    contraseña».

La carga en Firebase queda cerrada.

## 4. Volver a Firebase

Firebase queda entero, con todo lo que había hasta el cierre. Lo que decide si volver es fácil es **si el taller ya cargó
algo en la versión nueva**.

**Motivos para volver**: no se puede ingresar, faltan datos o están mal, no se puede guardar, o el sitio no abre. Un texto,
un detalle de pantalla o un email en spam se arreglan sin volver. Decide **usted**.

### Antes de mostrarla (pasos 1 a 7)

1. Reabrir la carga:

   ```bash
   firebase deploy --only firestore:rules --config scripts/importar-firestore/reglas/abrir.json --project tecvol-portal
   ```

2. Encender otra vez *Auto-assign Custom Production Domains*. `main` quedó adelantada: hasta el próximo intento, no subir
   nada ahí, o se publica la versión nueva.
3. Para repetir el pase, la base tiene que estar vacía. Borra todo lo importado y no toca los PDF. **Solo si la versión
   nueva nunca se mostró**, y con un OK aparte:

   ```sql
   begin;
   truncate public.empresas, public.personal, public.clientes, public.comerciales, public.transformadores, public.cambios_t,
     public.ordenes, public.archivos, public.informes, public.datos_taller, public.protocolos, public.consultas;
   delete from auth.users;
   commit;
   ```

### Ya mostrada, y nadie cargó nada

Tarda unos minutos y no se pierde nada.

1. En Vercel, *Instant Rollback* a `dpl_HeJYZoyW5AccC9dhPbxgDyK9ZFxe`. El plan gratis solo deja volver a la versión
   **inmediatamente anterior**: por eso, hasta que el pase quede firme, no se sube ningún otro cambio a `main` sin pensarlo. Si
   ya se subió alguno, se despliega de nuevo el commit `d472467` en Production, que usa las variables de Firebase.
2. Reabrir la carga, como arriba.
3. Ver que el sitio abra, ingresar y guardar algo. Avisar que recarguen y vuelvan a ingresar.

Después de un *Instant Rollback*, Vercel no publica lo que se suba a `main` hasta que se haga *Promote* de una versión.

### Ya mostrada, y el taller cargó datos

Lo cargado está solo en Supabase y no hay un camino de vuelta automático. **Lo normal es arreglar la versión nueva, no
volver.** Si igual hace falta, antes de volver se saca la lista de lo que cambió y después se carga a mano en la versión
anterior. Poner la hora en que se mostró:

```sql
select * from (
  select 'empresa' as que, nombre as cual, creada as cuando from public.empresas
  union all select 'transformador', numero, creado from public.transformadores
  union all select 'N.º T cambiado', transformador, hasta from public.cambios_t
  union all select 'O.T. nueva', codigo, creada from public.ordenes
  union all select 'estado de la O.T.', codigo, actualizado from public.ordenes
  union all select 'informe', orden, actualizado from public.informes
  union all select 'datos del taller', orden, actualizado from public.datos_taller
  union all select 'protocolo', orden, actualizado from public.protocolos
  union all select 'PDF', ruta, subido from public.archivos
  union all select 'consulta', empresa, creada from public.consultas
  union all select 'cuenta (alta, ingreso o contraseña)', email, updated_at from auth.users
) t where cuando > '2026-01-01 00:00-03' order by cuando;
```

No muestra todo: la referencia, el motivo, la fecha comprometida, la chapa y las bajas no guardan cuándo cambiaron. Eso sale
de comparar la base con `importar.sql`, que por eso se guarda hasta la parte 5. Las contraseñas elegidas después del pase
tampoco vuelven: en Firebase queda la anterior.

## 5. Cuando queda firme

Después de una semana de uso sin problemas. Cada punto que borra algo lleva su OK.

1. Borrar `supabase/.temp/importar` e `importar-2` (datos de clientes y contraseñas cifradas) y vaciar la base local.
2. Borrar esta carpeta, `firestore.rules`, `firebase.json`, `.firebaserc` y la nota «Migración en curso» del README.
3. En Vercel, sacar las variables de Firebase y `SUPABASE_URL` del proyecto de producción.
4. Cerrar la sesión del CLI: `npx.cmd supabase@3.7.0 logout`.
5. El proyecto de Firebase queda cerrado y guardado. Borrarlo es otra decisión, sin apuro.

**Dos cuidados del plan gratis**, que desde el pase valen para todo el sitio y no solo para los PDF:

- **La pausa.** Con una semana de poca actividad Supabase pausa el proyecto, y entonces no anda ni el ingreso ni la consulta
  pública. Con el taller trabajando no debería pasar; en vacaciones, sí puede. Se reactiva desde Supabase y tarda unos 7
  minutos.
- **Las copias.** El plan gratis no hace copias de seguridad automáticas. Firebase tampoco las hacía. Hay que decidir cada
  cuánto se saca una.
