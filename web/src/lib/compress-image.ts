/**
 * Reduce una foto en el navegador antes de subirla: lado mayor <= maxSide,
 * WEBP (o JPEG si el navegador no codifica WEBP). Re-codificar descarta los
 * metadatos EXIF, incluida la ubicación GPS. Respeta la rotación del celular.
 */
export async function compressImage(file: File, maxSide = 800): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No se pudo procesar la imagen.");
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  const toBlob = (type: string, quality: number) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

  let blob = await toBlob("image/webp", 0.82);
  if (!blob || blob.type !== "image/webp") blob = await toBlob("image/jpeg", 0.85);
  if (!blob) throw new Error("No se pudo procesar la imagen.");
  return blob;
}
