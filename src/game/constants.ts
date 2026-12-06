export interface SphereTier {
  tier: number;
  emoji: string;
  name: string;
  radius: number;
  fill: string;
  fillLight: string;
  stroke: string;
  points: number;
}

export const WORLD_WIDTH = 380;
export const WORLD_HEIGHT = 540;
export const WALL_THICKNESS = 10;
export const PHYSICS_WALL_DEPTH = 200;
export const SPAWN_Y = 44;
export const OVERFLOW_LINE_Y = 92;
export const DROP_COOLDOWN_MS = 300;
export const OVERFLOW_GRACE_MS = 2500;
export const SETTLE_GRACE_MS = 1200;

export const SPHERE_TIERS: SphereTier[] = [
  {
    tier: 0,
    emoji: '🍒',
    name: 'Cherry',
    radius: 16,
    fill: '#FADCE0',
    fillLight: '#FFF0F2',
    stroke: '#E6B2B9',
    points: 2,
  },
  {
    tier: 1,
    emoji: '🍓',
    name: 'Strawberry',
    radius: 21,
    fill: '#F9D6D2',
    fillLight: '#FFECEA',
    stroke: '#E3ABA5',
    points: 4,
  },
  {
    tier: 2,
    emoji: '🍇',
    name: 'Grape',
    radius: 27,
    fill: '#E7DDF4',
    fillLight: '#F5F0FC',
    stroke: '#C8B6E0',
    points: 8,
  },
  {
    tier: 3,
    emoji: '🍊',
    name: 'Orange',
    radius: 33,
    fill: '#FFE5C7',
    fillLight: '#FFF4E6',
    stroke: '#EAC08F',
    points: 16,
  },
  {
    tier: 4,
    emoji: '🍎',
    name: 'Apple',
    radius: 40,
    fill: '#FAD2D6',
    fillLight: '#FFE9EB',
    stroke: '#DF9FA6',
    points: 32,
  },
  {
    tier: 5,
    emoji: '🍐',
    name: 'Pear',
    radius: 48,
    fill: '#E2F0C9',
    fillLight: '#F2FAE4',
    stroke: '#BED496',
    points: 64,
  },
  {
    tier: 6,
    emoji: '🍑',
    name: 'Peach',
    radius: 57,
    fill: '#FFE0CE',
    fillLight: '#FFF2EA',
    stroke: '#E8B79B',
    points: 128,
  },
  {
    tier: 7,
    emoji: '🍍',
    name: 'Pineapple',
    radius: 67,
    fill: '#FCF0C2',
    fillLight: '#FFF9E2',
    stroke: '#E3CD83',
    points: 256,
  },
  {
    tier: 8,
    emoji: '🍈',
    name: 'Melon',
    radius: 78,
    fill: '#D8F2DC',
    fillLight: '#ECFAEE',
    stroke: '#A4D6AC',
    points: 512,
  },
  {
    tier: 9,
    emoji: '🍉',
    name: 'Watermelon',
    radius: 90,
    fill: '#D5EDE2',
    fillLight: '#EAF8F2',
    stroke: '#96CCB4',
    points: 1024,
  },
];

export const MAX_SPAWN_TIER = 3;

export function pickRandomSpawnTier(): number {
  const weights = [0.38, 0.3, 0.2, 0.12];
  const r = Math.random();
  let acc = 0;
  for (let i = 0; i < weights.length; i++) {
    acc += weights[i];
    if (r <= acc) return i;
  }
  return 0;
}
