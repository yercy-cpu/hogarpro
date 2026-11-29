export const serviceScenes = [
  'gasfiteria', 'electricidad', 'limpieza', 'carpinteria', 'electrodomesticos', 'soporte-tecnico',
] as const;

export type ServiceScene = typeof serviceScenes[number];

export function isServiceScene(slug: string): slug is ServiceScene {
  return serviceScenes.some(scene => scene === slug);
}

export type PhotoScene = ServiceScene | 'ingreso';

export function servicePhoto(scene: PhotoScene, width: number) {
  return `/assets/escenas/${scene}-${width}.webp`;
}

export function sceneSrcSet(scene: PhotoScene, widths: number[]) {
  return widths.map(width => `${servicePhoto(scene, width)} ${width}w`).join(', ');
}
