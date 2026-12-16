import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        vortex: {
          bg: '#0B0B0C',
          surface: '#111113',
          elevated: '#161619',
          border: '#222226',
          text: '#F4F4F5',
          muted: '#94949E',
          subtle: '#5A5A64',
          turbo: '#FF5500',
          emerald: '#10B981',
          blue: '#3B82F6',
          purple: '#8B5CF6',
          amber: '#F59E0B',
          red: '#EF4444',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'Consolas', 'monospace'],
      },
    },
  },
  plugins: [],
};

export default config;
