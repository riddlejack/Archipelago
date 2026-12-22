import * as THREE from 'three/webgpu';
import { App } from './app';

const base = new URLSearchParams(location.search).get('world') ?? document.querySelector<HTMLMetaElement>('meta[name="photocopy-world"]')?.content ?? 'world/';
const app = new App(base.endsWith('/') ? base : `${base}/`);
(window as unknown as { photocopy: App }).photocopy = app;
app.start().catch((e) => {
  console.error(e);
  const m = document.getElementById('status');
  if (m) m.textContent = `This world could not be opened: ${e instanceof Error ? e.message : e}`;
});
void THREE;
