// A room's photographs load three screens ahead, and decode a screen ahead (site-2em, November 6, 2026). Native lazy
// loading starts a picture about 1,250 px before it reaches the window; a fling on his laptop covers 2.6 screens
// (about 3,100 px) in a third of a second, so four of six of Elevation's February photographs were flat colour for
// about half a second after it (jack-review D: "After a fling, every strip and scene already has something in it").
// Every room's photographs sit in a .photo__frame (RoomPhoto.astro and the rooms' own _Pic.astro); each lazy one is
// switched to eager when it comes within three screens (as RoomClip.astro's far observer does for its video), and
// decoded once within one screen, so the first frame it is on screen is the picture, not its preview. Pictures
// already loaded natively are left alone. Anything drawn by a room's own scene code keeps its own loading.
export function nearLoad(): void {
  if (!('IntersectionObserver' in window)) return;
  const imgs = [...document.querySelectorAll<HTMLImageElement>('.photo__frame img[loading="lazy"]')];
  if (!imgs.length) return;
  const far = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        const img = e.target as HTMLImageElement;
        far.unobserve(img);
        img.loading = 'eager';
      }
    },
    { rootMargin: '300% 0px' },
  );
  const near = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        const img = e.target as HTMLImageElement;
        near.unobserve(img);
        img.loading = 'eager';
        // decode off the main thread before it is drawn; a failure (a broken file) is the browser's to show
        img.decode?.().catch(() => {});
      }
    },
    { rootMargin: '100% 0px' },
  );
  for (const img of imgs) {
    far.observe(img);
    near.observe(img);
  }
}
