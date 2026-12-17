export const atlas = new Image();
export const sky = new Image();
let ready: Promise<unknown> | undefined;

export function preloadSurfaces() {
  if (!ready) {
    atlas.src = './art/surfaces.webp';
    sky.src = './art/desert.webp';
    ready = Promise.allSettled([atlas.decode(), sky.decode()]);
  }
  return ready;
}