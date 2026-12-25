// THE PICTURES IPHONES TAKE (HEIC). Safari shows them by itself; other browsers need a program for it, which is fetched only when such a picture is there.
/** The picture as this browser can show it. */
export async function shown(file: File): Promise<Blob> {
  const kind = new TextDecoder('latin1').decode(await file.slice(4, 12).arrayBuffer());
  if (!/^ftyp(hei[cxmsv]|hev[cxms]|mif1|msf1)/.test(kind)) return file;
  const url = URL.createObjectURL(file), im = new Image();
  im.src = url;
  const can = await im.decode().then(() => true, () => false);
  URL.revokeObjectURL(url);
  if (can) return file;
  const { default: Reader } = await import('./heic-reader?worker'), w = new Reader();
  try {
    return await new Promise<Blob>((yes, no) => {
      w.onmessage = ({ data }: MessageEvent<Blob | string>) => (typeof data === 'string' ? no(new Error(data)) : yes(data));
      w.onerror = (e) => no(new Error(e.message));
      w.postMessage(file);
    });
  } catch (e) { console.warn('heic', e); return file; } finally { w.terminate(); }
}
