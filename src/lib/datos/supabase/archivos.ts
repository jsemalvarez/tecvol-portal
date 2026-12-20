import { nombreParaRuta } from "@/lib/dominio/archivos";
import { ErrorDePanel } from "../repositorios";
import { obtenerCliente } from "./cliente";
import { errorDePanel } from "./errores";

/**
 * Los PDF de las órdenes, en el bucket privado `ordenes`. Quién sube y quién abre cada uno lo deciden las políticas
 * de la base: el personal, todos; el cliente, los activos de las órdenes de su empresa.
 */
const bucket = () => obtenerCliente().storage.from("ordenes");

/** Cuánto vale el enlace para abrir un PDF, en segundos: lo justo para que el visor del navegador lo termine de bajar. */
const DURACION_ENLACE = 10 * 60;

/** Sube un PDF a la carpeta de la orden. Devuelve el id y la ruta (`{codigo}/{id}/{nombre}.pdf`) para anotarlo. */
export async function subirPdf(codigo: string, archivo: File, alAvanzar: (fraccion: number) => void) {
  const id = crypto.randomUUID();
  const ruta = `${codigo}/${id}/${nombreParaRuta(archivo.name)}`;
  const { data, error } = await bucket().createSignedUploadUrl(ruta);
  if (error) throw errorDePanel(error);
  await enviar(data.signedUrl, archivo, alAvanzar);
  return { id, ruta };
}

/** Sube el PDF al enlace firmado. Con `XMLHttpRequest` y no `fetch`, que no avisa cuánto lleva subido. */
function enviar(url: string, archivo: File, alAvanzar: (fraccion: number) => void): Promise<void> {
  return new Promise((resolver, rechazar) => {
    const pedido = new XMLHttpRequest();
    pedido.open("PUT", url);
    pedido.setRequestHeader("Content-Type", "application/pdf");
    pedido.upload.onprogress = (evento) => {
      if (evento.lengthComputable) alAvanzar(evento.loaded / evento.total);
    };
    pedido.onload = () => (pedido.status >= 200 && pedido.status < 300 ? resolver() : rechazar(new ErrorDePanel("desconocido")));
    pedido.onerror = () => rechazar(new ErrorDePanel("conexion"));
    pedido.send(archivo);
  });
}

/** Enlace temporal para abrir un PDF. Uno que quien pide no puede abrir se informa como si no estuviera. */
export async function enlacePdf(ruta: string | undefined): Promise<string> {
  if (!ruta) throw new ErrorDePanel("archivo-perdido");
  const { data, error } = await bucket().createSignedUrl(ruta, DURACION_ENLACE);
  if (error) throw /not.found/i.test(error.message) ? new ErrorDePanel("archivo-perdido") : errorDePanel(error);
  return data.signedUrl;
}
