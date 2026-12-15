export interface PhotoWallItem {
  id: string;
  src: string;
  alt: string;
  quote: string;
  attribution: string;
  note?: string;
  featured?: boolean;
}

export const PHOTO_WALL_ITEMS: PhotoWallItem[] = [
  {
    id: 'wish-you-were-here-fishbowl',
    src: '/wall/wish-you-were-here-fishbowl.jpg',
    alt: '英伦阴沉海岸石台上的玻璃鱼缸与镜像游鱼，1975 16mm 胶片超现实摄影',
    quote: "We're just two lost souls swimming in a fish bowl, year after year...",
    attribution: 'Pink Floyd · Wish You Were Here (1975)',
    note: '16mm Film Still · Surreal Coastline',
    featured: true,
  },
];

export function getFeaturedPhoto(): PhotoWallItem | undefined {
  return PHOTO_WALL_ITEMS.find(item => item.featured) ?? PHOTO_WALL_ITEMS[0];
}
