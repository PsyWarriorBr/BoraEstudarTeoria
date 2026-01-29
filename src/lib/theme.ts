export type ThemeMode = 'dark' | 'light';

export interface ThemeColors {
  background: string;
  card: string;
  text: string;
  textSecondary: string;
  border: string;
  chipBg: string;
  chipText: string;
  chipSelectedBg: string;
  chipSelectedText: string;
  buttonBg: string;
  buttonText: string;
  buttonStopBg: string;
  success: string;
  warning: string;
  error: string;
  icon: string;
  // New Layout Colors
  surface: string;
  surfaceVariant: string;
  primary: string;
  secondary: string;
  // Specific UI elements
  fretboardBg: string;
  fretLine: string;
  fretDot: string;
  noteText: string;
  activeNoteBorder: string;
  rootNote: string;
}

export const themes: Record<ThemeMode, ThemeColors> = {
  dark: {
    background: '#0B0B0B',
    card: '#141414',
    text: '#FFFFFF',
    textSecondary: '#CFCFCF', // High contrast secondary
    border: '#2A2A2A',
    chipBg: '#242424',
    chipText: '#E0E0E0',
    chipSelectedBg: '#3b82f6',
    chipSelectedText: '#FFFFFF',
    buttonBg: '#3b82f6',
    buttonText: '#FFFFFF',
    buttonStopBg: '#ef4444',
    success: '#22c55e',
    warning: '#f59e0b',
    error: '#ef4444',
    icon: '#FFFFFF',
    surface: '#18181b',
    surfaceVariant: '#27272a',
    primary: '#3b82f6',
    secondary: '#f59e0b', // Amber for auxiliary
    rootNote: '#ef4444', // Red-500 for root notes (User Request)
    fretboardBg: '#18181b', // slightly lighter than bg
    fretLine: '#3f3f46',
    fretDot: '#52525b',
    noteText: '#f59e0b',
    activeNoteBorder: '#FFFFFF',
  },
  light: {
    background: '#F4F4F6',
    card: '#FFFFFF',
    text: '#111111',
    textSecondary: '#444444', // High contrast secondary
    border: '#DDDDDD',
    chipBg: '#E9E9EE',
    chipText: '#222222',
    chipSelectedBg: '#3b82f6',
    chipSelectedText: '#FFFFFF',
    buttonBg: '#3b82f6',
    buttonText: '#FFFFFF',
    buttonStopBg: '#ef4444',
    success: '#16a34a',
    warning: '#d97706',
    error: '#dc2626',
    icon: '#111111',
    surface: '#FFFFFF',
    surfaceVariant: '#F4F4F5',
    primary: '#3b82f6',
    secondary: '#ea580c', // Darker orange
    rootNote: '#dc2626', // Red-600 for root notes (User Request)
    fretboardBg: '#FFFFFF',
    fretLine: '#cbd5e1',
    fretDot: '#94a3b8',
    noteText: '#d97706',
    activeNoteBorder: '#000000',
  },
};
