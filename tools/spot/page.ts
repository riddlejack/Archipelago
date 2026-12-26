// The page that spot.mjs opens without a window: it does what the website does with a photo of open country, and sends back what it found.
import { readPhoto, release } from '../../viewer/src/lineup/index';
import { findSpot, type FindSpot } from '../../viewer/src/whereabouts/index';

type Asked = Omit<FindSpot, 'picture' | 'skyline'> & { net: boolean };
const send = (what: string, body: BodyInit): Promise<Response> => fetch(`/spot/${what}`, { method: 'POST', body });

try {
  const asked = (await (await fetch('/spot/asked')).json()) as Asked, picture = await createImageBitmap(await (await fetch('/spot/photo')).blob());
  const skyline = asked.net && !asked.line ? await readPhoto(picture, '/spot/net').then((r) => r.skyline, () => null) : null;
  release();
  const found = await findSpot({ ...asked, picture, skyline }), k = Math.min(1, 1600 / Math.max(picture.width, picture.height)), w = Math.round(picture.width * k), h = Math.round(picture.height * k);
  for (const [i, s] of found.spots.slice(0, 3).entries()) {
    const c = document.createElement('canvas'); c.width = w; c.height = h + 40;
    const g = c.getContext('2d')!, line = (rows: (number | null)[], colour: string, wide: number): void => {
      g.strokeStyle = colour; g.lineWidth = wide; g.beginPath();
      rows.forEach((y, j) => { const at: [number, number] = [((j + 0.5) * w) / rows.length, (y ?? 0) * h]; if (y === null || !j || rows[j - 1] === null) g.moveTo(...at); else g.lineTo(...at); });
      g.stroke();
    };
    g.drawImage(picture, 0, 0, w, h);
    line(found.read, '#ffe14a', 5); line(s.ridge!, '#ff1e1e', 2);
    g.fillStyle = '#111'; g.fillRect(0, h, w, 40); g.fillStyle = '#fff'; g.font = '20px sans-serif';
    g.fillText(`${i + 1}: ${s.lat.toFixed(5)}, ${s.lon.toFixed(5)}  looks ${Math.round(s.bearing)}\u00b0, ${Math.round(s.across)}\u00b0 across.  Red: the land from there. Yellow: the edge read off the photo.`, 12, h + 27, w - 24);
    await send(`drawn/${i + 1}`, (await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', 0.9)))!);
  }
  await send('found', JSON.stringify({ ...found, read: undefined, spots: found.spots.map((s) => ({ ...s, ridge: undefined })) }));
} catch (e) { await send('found', JSON.stringify({ error: e instanceof Error ? e.message : String(e) })); }
