import { useColorScheme } from 'react-native';

const light = {
  bg: '#f4f2f8', card: '#ffffff', text: '#1c1a24', muted: '#6b6878', line: '#e5e2ec',
  input: '#f0edf5', accent: '#6d28d9', accent2: '#db2777', accentSoft: '#ede7fb', danger: '#dc2626', onAccent: '#ffffff',
};
const dark = {
  bg: '#15131b', card: '#211e2a', text: '#ece9f3', muted: '#a19cb0', line: '#34303f',
  input: '#2c2837', accent: '#a78bfa', accent2: '#f472b6', accentSoft: '#2e2546', danger: '#f87171', onAccent: '#15131b',
};
export const useTheme = () => (useColorScheme() === 'dark' ? dark : light);
