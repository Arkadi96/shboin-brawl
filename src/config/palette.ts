export type BeadColor = 'red' | 'blue' | 'yellow' | 'teal' | 'purple' | 'green';

export interface ColorStyle {
  id: BeadColor;
  label: string;
  base: string;
  dark: string;
  light: string;
  glow: string;
}

export const BEAD_COLORS: Record<BeadColor, ColorStyle> = {
  red: {
    id: 'red',
    label: 'Red',
    base: '#E53935',
    dark: '#9E1F1D',
    light: '#FF8A80',
    glow: 'rgba(229, 57, 53, 0.55)',
  },
  blue: {
    id: 'blue',
    label: 'Blue',
    base: '#1E88E5',
    dark: '#125396',
    light: '#82B1FF',
    glow: 'rgba(30, 136, 229, 0.55)',
  },
  yellow: {
    id: 'yellow',
    label: 'Yellow',
    base: '#FBC02D',
    dark: '#B5810A',
    light: '#FFF59D',
    glow: 'rgba(251, 192, 45, 0.55)',
  },
  teal: {
    id: 'teal',
    label: 'Teal',
    base: '#00ACC1',
    dark: '#006C7A',
    light: '#84FFFF',
    glow: 'rgba(0, 172, 193, 0.55)',
  },
  purple: {
    id: 'purple',
    label: 'Purple',
    base: '#8E24AA',
    dark: '#5A1170',
    light: '#CE93D8',
    glow: 'rgba(142, 36, 170, 0.55)',
  },
  green: {
    id: 'green',
    label: 'Green',
    base: '#43A047',
    dark: '#256628',
    light: '#A5D6A7',
    glow: 'rgba(67, 160, 71, 0.55)',
  },
};

export const COLOR_ORDER: BeadColor[] = ['red', 'blue', 'yellow', 'teal', 'purple', 'green'];
