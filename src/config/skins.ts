export type SkinCategory = 'hat' | 'accessory' | 'outfit';

export interface SkinItem {
  id: string;
  name: string;
  category: SkinCategory;
  price: number;
  description: string;
  previewColor: string;
}

export const SKINS: SkinItem[] = [
  // Hats
  {
    id: 'hat_cap',
    name: 'Street Cap',
    category: 'hat',
    price: 80,
    description: 'Backwards-ready urban cap.',
    previewColor: '#f59e0b',
  },
  {
    id: 'hat_bandana',
    name: 'Ninja Bandana',
    category: 'hat',
    price: 90,
    description: 'Crimson headband with flowing tails.',
    previewColor: '#dc2626',
  },
  {
    id: 'hat_ushanka',
    name: 'Winter Ushanka',
    category: 'hat',
    price: 120,
    description: 'Warm fur hat with ear flaps.',
    previewColor: '#92400e',
  },
  {
    id: 'hat_helmet',
    name: 'Tactical Helmet',
    category: 'hat',
    price: 140,
    description: 'Reinforced combat helmet.',
    previewColor: '#475569',
  },
  {
    id: 'hat_crown',
    name: 'Brawl Crown',
    category: 'hat',
    price: 250,
    description: 'Golden crown for arena champions.',
    previewColor: '#eab308',
  },

  // Accessories
  {
    id: 'acc_mustache',
    name: 'Boss Mustache',
    category: 'accessory',
    price: 60,
    description: 'Distinguished handlebar stache.',
    previewColor: '#451a03',
  },
  {
    id: 'acc_shades',
    name: 'Cool Shades',
    category: 'accessory',
    price: 70,
    description: 'Dark tinted shades.',
    previewColor: '#0f172a',
  },
  {
    id: 'acc_visor',
    name: 'Cyber Visor',
    category: 'accessory',
    price: 160,
    description: 'Glowing cyan tactical HUD visor.',
    previewColor: '#06b6d4',
  },
  {
    id: 'acc_cape',
    name: 'Hero Cape',
    category: 'accessory',
    price: 180,
    description: 'Crimson cape that trails behind you.',
    previewColor: '#e11d48',
  },

  // Outfits
  {
    id: 'outfit_camo',
    name: 'Camo Vest',
    category: 'outfit',
    price: 110,
    description: 'Forest tactical vest.',
    previewColor: '#3f6212',
  },
  {
    id: 'outfit_ninja',
    name: 'Shadow Suit',
    category: 'outfit',
    price: 150,
    description: 'Stealth dark suit with red sash.',
    previewColor: '#1e293b',
  },
  {
    id: 'outfit_gold',
    name: 'Gold Armor',
    category: 'outfit',
    price: 220,
    description: 'Gleaming gilded battle plate.',
    previewColor: '#facc15',
  },
];

export function getSkinById(id: string | null): SkinItem | undefined {
  if (!id) return undefined;
  return SKINS.find((s) => s.id === id);
}
