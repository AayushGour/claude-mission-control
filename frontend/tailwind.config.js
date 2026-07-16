/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    // Extended per design.md's full token set (§1: colors, spacing, radii,
    // typography, shadows, motion). Token names match design.md exactly;
    // component files use these via Tailwind classes, never inline hex/px.
    extend: {
      colors: {
        // Base neutrals (real cream/ink ramp — design.md §1.1)
        canvas: '#FAF9F5',
        surface: {
          soft: '#F5F0E8',
          card: '#EFE9DE',
          'cream-strong': '#E8E0D2',
        },
        hairline: {
          DEFAULT: '#E6DFD8',
          soft: '#EBE6DF',
        },
        muted: {
          soft: '#8E8B82',
          DEFAULT: '#6C6A64',
        },
        body: {
          DEFAULT: '#3D3D3A',
          strong: '#252523',
        },
        ink: '#141413',

        // Dark surfaces (dark-navy family — used for terminal/editor)
        'dark-surface': {
          DEFAULT: '#181715',
          elevated: '#252320',
          soft: '#1F1E1B',
        },
        'on-dark': {
          DEFAULT: '#FAF9F5',
          soft: '#A09D96',
        },

        // Brand / accent (Claude's coral — design.md §1.1)
        accent: {
          50: '#FBF0E9',
          100: '#F3DCCF',
          500: '#CC785C',
          600: '#A9583E',
          disabled: '#E6DFD8',
        },

        // Semantic roles — status states
        status: {
          running: '#5DB872',
          needsInput: '#D4A017',
          finished: '#6C6A64',
          crashed: '#C64545',
          justLaunched: '#3E6FBF',
        },

        // Semantic roles — semantic colors
        danger: {
          50: '#FBE9E4',
          500: '#C64545',
        },
        warning: {
          500: '#D4A017',
        },
        success: {
          500: '#5DB872',
        },
        focus: {
          ring: '#2B6CB0',
        },

        // Context-usage 4-stage ramp (design.md §2.4)
        context: {
          green: '#5DB872',
          yellow: '#D4A017',
          orange: '#C9822F',
          red: '#C64545',
        },
      },

      spacing: {
        // 4px base rhythm — Tailwind-compatible scale (design.md §1.2)
        0: '0',
        1: '4px',
        2: '8px',
        3: '12px',
        4: '16px',
        5: '20px',
        6: '24px',
        8: '32px',
        10: '40px',
        12: '48px',
        16: '64px',
      },

      borderRadius: {
        // Soft rounded corners per design.md §1.3
        xs: '4px',
        sm: '6px',
        md: '8px',
        lg: '12px',
        xl: '16px',
        full: '9999px',
      },

      fontSize: {
        // Dense type scale — design.md §1.4
        xs: ['11px', '16px'],
        sm: ['13px', '18px'],
        base: ['14px', '20px'],
        md: ['15px', '22px'],
        lg: ['18px', '26px'],
        xl: ['22px', '30px'],
      },

      fontFamily: {
        // Humanist sans (StyreneB primary, system fallback stack)
        sans: [
          'StyreneB',
          '-apple-system',
          '"Segoe UI Variable"',
          '"Segoe UI"',
          'Inter',
          'system-ui',
          'sans-serif',
        ],
        // Monospace for code, branches, paths, token counts
        mono: ['"SF Mono"', '"Cascadia Code"', '"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },

      boxShadow: {
        // Warm-tinted shadows using ink-based rgba (design.md §1.5)
        none: 'none',
        sm: '0 1px 2px rgba(46,40,32,0.06)',
        md: '0 4px 12px rgba(46,40,32,0.10)',
        lg: '0 12px 32px rgba(46,40,32,0.16)',
      },

      transitionDuration: {
        // Motion tokens — design.md §1.6
        // Note: these are for basic fade/color transitions;
        // drag/resize interactions use transform directly (§7).
        'motion-fast': '100ms',
        'motion-base': '180ms',
        'motion-slow': '260ms',
      },

      transitionTimingFunction: {
        // All transitions use ease-out unless specified otherwise
        'motion-fast': 'cubic-bezier(0.4, 0, 0.2, 1)',
        'motion-base': 'cubic-bezier(0.4, 0, 0.2, 1)',
        'motion-slow': 'cubic-bezier(0.42, 0, 0.58, 1)', // ease-in-out for slow
      },
    },
  },
  plugins: [],
}
