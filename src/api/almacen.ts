import {
  CreateBucketCommand,
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadBucketCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import type { Config } from "./config.ts";

export type Almacen = ReturnType<typeof abrirAlmacen>;

/** Un bucket S3 privado. En el de archivos, cada notaría y solicitud va bajo su propio prefijo. */
export function abrirAlmacen(c: Config, Bucket: string) {
  const s3 = new S3Client({
    endpoint: c.S3_URL,
    region: c.S3_REGION,
    credentials: { accessKeyId: c.S3_CLAVE, secretAccessKey: c.S3_SECRETO },
    forcePathStyle: true,
    // R2 y SeaweedFS no aceptan las sumas que el cliente agrega por defecto.
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
  const pagina = async (Prefix: string, ContinuationToken?: string) => {
    const r = await s3.send(new ListObjectsV2Command({ Bucket, Prefix, ContinuationToken }));
    return { claves: (r.Contents ?? []).flatMap(({ Key }) => Key ?? []), sigue: r.NextContinuationToken };
  };
  return {
    async guardar(Key: string, Body: Buffer): Promise<void> {
      await s3.send(new PutObjectCommand({ Bucket, Key, Body }));
    },
    async leer(Key: string): Promise<Buffer> {
      const r = await s3.send(new GetObjectCommand({ Bucket, Key }));
      if (!r.Body) throw new Error("Archivo vacío");
      return Buffer.from(await r.Body.transformToByteArray());
    },
    async borrarUnos(claves: string[]): Promise<void> {
      await Promise.all(claves.map((Key) => s3.send(new DeleteObjectCommand({ Bucket, Key }))));
    },
    async listar(Prefix: string): Promise<string[]> {
      const todas: string[] = [];
      let sigue: string | undefined;
      do {
        const p = await pagina(Prefix, sigue);
        todas.push(...p.claves);
        sigue = p.sigue;
      } while (sigue);
      return todas;
    },
    /** Todo lo que empieza por ese prefijo, que termina en `/`. */
    async borrar(prefijo: string): Promise<void> {
      if (!/^[\w-]+\/$|^[\w-]+\/[\w/-]+\/$/.test(prefijo)) throw new Error("Prefijo inválido");
      for (;;) {
        const Objects = (await pagina(prefijo)).claves.map((Key) => ({ Key }));
        if (!Objects.length) return;
        const r = await s3.send(new DeleteObjectsCommand({ Bucket, Delete: { Objects, Quiet: true } }));
        if (r.Errors?.length) throw new Error("No se pudieron borrar los archivos");
      }
    },
    /** Solo en desarrollo y pruebas: en producción el bucket se crea aparte, con su jurisdicción. */
    async crearSiFalta(): Promise<void> {
      await s3
        .send(new HeadBucketCommand({ Bucket }))
        .catch(() => s3.send(new CreateBucketCommand({ Bucket })))
        // Otro proceso lo creó a la vez.
        .catch((e) => {
          if (!/^Bucket(AlreadyOwnedByYou|AlreadyExists)$/.test(e?.name)) throw e;
        });
    },
    async responde(): Promise<void> {
      await s3.send(new HeadBucketCommand({ Bucket }));
    },
    cerrar: () => s3.destroy(),
  };
}
