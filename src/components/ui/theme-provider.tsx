import { useLayoutEffect, useState, useSyncExternalStore } from 'react';
import {
  ThemeProviderContext,
  themeSchema,
  type Theme,
} from '@/hooks/use-theme';

type ThemeProviderProps = {
  children: React.ReactNode;
  defaultTheme?: Theme;
  storageKey?: string;
};

const systemThemeQuery = '(prefers-color-scheme: dark)';

function getSystemTheme() {
  return window.matchMedia(systemThemeQuery).matches ? 'dark' : 'light';
}

function subscribeToSystemTheme(onChange: () => void) {
  const media = window.matchMedia(systemThemeQuery);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

const subscribeToExplicitTheme = () => () => {};

export function ThemeProvider({
  children,
  defaultTheme = 'system',
  storageKey = 'vite-ui-theme',
  ...props
}: ThemeProviderProps) {
  const [theme, setTheme] = useState<Theme>(
    () =>
      themeSchema.safeParse(localStorage.getItem(storageKey)).data ??
      defaultTheme
  );

  const resolvedTheme = useSyncExternalStore(
    theme === 'system' ? subscribeToSystemTheme : subscribeToExplicitTheme,
    () => (theme === 'system' ? getSystemTheme() : theme)
  );

  useLayoutEffect(() => {
    const root = window.document.documentElement;
    root.classList.remove('light', 'dark');
    root.classList.add(resolvedTheme);
  }, [resolvedTheme]);

  const value = {
    theme,
    resolvedTheme,
    setTheme: (theme: Theme) => {
      localStorage.setItem(storageKey, theme);
      setTheme(theme);
    },
  };

  return (
    <ThemeProviderContext.Provider {...props} value={value}>
      {children}
    </ThemeProviderContext.Provider>
  );
}
