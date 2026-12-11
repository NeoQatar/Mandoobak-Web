'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

export const themes = [
  { id: 'assurance', name: 'Assurance Blue', detail: 'Ink navigation, cobalt actions and cool white panels', swatches: ['#174df5', '#365eea', '#f4f7fa'] },
  { id: 'nad', name: 'NAD Classic', detail: 'Brand navy with a clear cyan highlight', swatches: ['#153b65', '#1694b7', '#f5f8fc'] },
  { id: 'ocean', name: 'Ocean Blue', detail: 'Deep blue with a bright, crisp accent', swatches: ['#123d78', '#3678ee', '#f3f7ff'] },
  { id: 'emerald', name: 'Emerald', detail: 'Calm green accents on a warm neutral canvas', swatches: ['#174b43', '#159477', '#f4f8f6'] },
  { id: 'lavender', name: 'Lavender', detail: 'Soft violet and a cool lavender canvas', swatches: ['#594097', '#8256c2', '#f6f2fc'] },
  { id: 'rose', name: 'Rose Quartz', detail: 'Berry accents and pale rose surfaces', swatches: ['#913e60', '#c15d81', '#fcf3f6'] },
  { id: 'amber', name: 'Golden Sand', detail: 'Warm amber accents on an ivory canvas', swatches: ['#834e17', '#bb7c34', '#faf5eb'] },
  { id: 'teal', name: 'Lagoon', detail: 'A bright teal palette with sea-glass surfaces', swatches: ['#116b70', '#219a9a', '#edf8f8'] },
  { id: 'sage', name: 'Sage', detail: 'Muted olive and soft botanical greens', swatches: ['#4a6638', '#799551', '#f3f7ee'] },
  { id: 'slate', name: 'Graphite', detail: 'Cool neutral surfaces with slate-blue accents', swatches: ['#425672', '#687e9a', '#f0f4f8'] },
  { id: 'midnight', name: 'Midnight', detail: 'Dark workspace with cool blue highlights', swatches: ['#69c4f2', '#5cd1a7', '#182438'] },
] as const;

export const colorFields = ['primary', 'accent', 'background'] as const;
export type ColorField = typeof colorFields[number];
export type Palette = Record<ColorField, string>;
export type ThemeId = typeof themes[number]['id'];
type SidebarChoice = ThemeId | 'follow';
type ColorOverrides = Partial<Record<ThemeId, Partial<Palette>>>;
type AppearanceSettings = {
  workspaceColors: ColorOverrides;
  sidebarColors: ColorOverrides;
  manualSidebar?: ThemeId;
  expandOnHover: boolean;
  autoCollapse: boolean;
  transparency: number;
};

const defaults: AppearanceSettings = {
  workspaceColors: {},
  sidebarColors: {},
  expandOnHover: true,
  autoCollapse: true,
  transparency: 12,
};
const legacySidebars: Record<string, ThemeId> = {
  ice: 'ocean', mint: 'emerald', orchid: 'lavender', sand: 'amber', pearl: 'slate', ink: 'midnight', smoke: 'midnight',
};
const sidebarChoices = [{ id: 'follow' as const }, ...themes];
const settingsKey = 'nad-auditx-appearance';

type ThemeContextValue = {
  theme: ThemeId;
  setTheme: (theme: ThemeId) => void;
  sidebarChoice: SidebarChoice;
  setSidebarChoice: (choice: SidebarChoice) => void;
  settings: AppearanceSettings;
  updateSettings: (patch: Partial<AppearanceSettings>) => void;
  updateColor: (scope: 'workspaceColors' | 'sidebarColors', theme: ThemeId, field: ColorField, value: string | null) => void;
};
const noAction = () => undefined;
const ThemeContext = createContext<ThemeContextValue>({
  theme: 'nad', setTheme: noAction, sidebarChoice: 'follow', setSidebarChoice: noAction,
  settings: defaults, updateSettings: noAction, updateColor: noAction,
});

export function paletteFor(theme: ThemeId, overrides?: Partial<Palette>): Palette {
  const [primary, accent, background] = themes.find((option) => option.id === theme)!.swatches;
  return { primary, accent, background, ...overrides };
}

export function isHexColor(color: string) {
  return /^#[0-9a-f]{6}$/i.test(color);
}

function colorChannels(hex: string) {
  return [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16) / 255);
}

export function contrastText(hex: string) {
  const [r, g, b] = colorChannels(hex).map((value) => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4);
  return .2126 * r + .7152 * g + .0722 * b > .179 ? '#000000' : '#ffffff';
}

function hsl(hex: string) {
  const [r, g, b] = colorChannels(hex);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  const lightness = (max + min) / 2;
  const saturation = delta ? delta / (1 - Math.abs(2 * lightness - 1)) : 0;
  let hue = 0;
  if (delta) {
    if (max === r) hue = (g - b) / delta;
    else if (max === g) hue = 2 + (b - r) / delta;
    else hue = 4 + (r - g) / delta;
  }
  return `${(hue * 60 + 360) % 360} ${saturation * 100}% ${lightness * 100}%`;
}

function loadOverrides(data: unknown): ColorOverrides {
  const overrides: ColorOverrides = {};
  if (!data || typeof data !== 'object') return overrides;
  for (const { id } of themes) {
    const value = (data as Record<string, unknown>)[id];
    if (!value || typeof value !== 'object') continue;
    const palette: Partial<Palette> = {};
    for (const field of colorFields) {
      const color = (value as Record<string, unknown>)[field];
      if (typeof color === 'string' && isHexColor(color)) palette[field] = color;
    }
    overrides[id] = palette;
  }
  return overrides;
}

function useAppearancePreference<Id extends string>(key: string, options: readonly { id: Id }[], fallback: Id) {
  const [value, setValue] = useState<Id>(fallback);
  useEffect(() => {
    try {
      const saved = localStorage.getItem(key);
      const choice = key === 'nad-auditx-sidebar-style' && saved ? legacySidebars[saved] ?? saved : saved;
      const option = options.find(({ id }) => id === choice);
      if (option) setValue(option.id);
    } catch { /* Storage may be disabled. */ }
  }, [key, options]);
  const update = useCallback((next: Id) => {
    setValue(next);
    try {
      localStorage.setItem(key, next);
    } catch { /* Keep the setting active for this session. */ }
  }, [key]);
  return [value, update] as const;
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useAppearancePreference('nad-auditx-theme', themes, 'nad');
  const [sidebarChoice, setSidebarChoice] = useAppearancePreference('nad-auditx-sidebar-style', sidebarChoices, 'follow');
  const [settings, setSettings] = useState(defaults);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(settingsKey) ?? '{}') as Partial<AppearanceSettings>;
      setSettings({
        workspaceColors: loadOverrides(saved.workspaceColors),
        sidebarColors: loadOverrides(saved.sidebarColors),
        manualSidebar: themes.find(({ id }) => id === saved.manualSidebar)?.id,
        expandOnHover: typeof saved.expandOnHover === 'boolean' ? saved.expandOnHover : defaults.expandOnHover,
        autoCollapse: typeof saved.autoCollapse === 'boolean' ? saved.autoCollapse : defaults.autoCollapse,
        transparency: typeof saved.transparency === 'number' ? Math.max(0, Math.min(35, saved.transparency)) : defaults.transparency,
      });
    } catch { /* Storage may be disabled or contain an old format. */ }
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (!loaded) return;
    try { localStorage.setItem(settingsKey, JSON.stringify(settings)); } catch { /* Keep the current settings active. */ }
  }, [loaded, settings]);

  useEffect(() => {
    const root = document.documentElement;
    const workspace = paletteFor(theme, settings.workspaceColors[theme]);
    const sidebar = sidebarChoice === 'follow' ? workspace : paletteFor(sidebarChoice, settings.sidebarColors[sidebarChoice]);
    const dark = contrastText(workspace.background) === '#ffffff';
    root.dataset.theme = theme;
    root.dataset.workspaceTone = dark ? 'dark' : 'light';
    root.dataset.sidebarStyle = sidebarChoice;
    const surface = dark ? '#1e293b' : '#ffffff';
    const values = {
      '--background': hsl(workspace.background),
      '--foreground': dark ? '215 30% 93%' : '216 40% 13%',
      '--card': hsl(surface),
      '--card-foreground': dark ? '215 30% 93%' : '216 40% 13%',
      '--popover': hsl(surface),
      '--popover-foreground': dark ? '215 30% 93%' : '216 40% 13%',
      '--muted': dark ? '218 24% 19%' : '220 23% 94%',
      '--muted-foreground': dark ? '216 16% 70%' : '218 16% 40%',
      '--secondary': dark ? '218 24% 19%' : '220 23% 94%',
      '--secondary-foreground': dark ? '215 30% 90%' : '216 40% 13%',
      '--border': dark ? '218 22% 29%' : '218 18% 88%',
      '--input': dark ? '218 22% 29%' : '218 18% 88%',
      '--primary': hsl(workspace.primary),
      '--primary-foreground': hsl(contrastText(workspace.primary)),
      '--ring': hsl(workspace.primary),
      '--accent': hsl(workspace.accent),
      '--accent-foreground': hsl(contrastText(workspace.accent)),
      '--brand-strong': workspace.primary,
      '--brand-accent': workspace.accent,
      '--brand-soft': `color-mix(in srgb, ${workspace.accent} 12%, ${surface})`,
      '--brand-line': `color-mix(in srgb, ${workspace.accent} 31%, ${surface})`,
      '--sidebar-background': hsl(sidebar.background),
      '--sidebar-foreground': hsl(contrastText(sidebar.background)),
      '--sidebar-primary': hsl(sidebar.primary),
      '--sidebar-primary-foreground': hsl(contrastText(sidebar.primary)),
      '--sidebar-accent': hsl(sidebar.accent),
      '--sidebar-accent-foreground': hsl(contrastText(sidebar.accent)),
      '--sidebar-border': hsl(sidebar.accent),
      '--sidebar-ring': hsl(sidebar.primary),
      '--sidebar-glass-opacity': `${100 - settings.transparency}%`,
    };
    for (const [property, value] of Object.entries(values)) root.style.setProperty(property, value);
  }, [theme, sidebarChoice, settings]);

  const updateSettings = useCallback((patch: Partial<AppearanceSettings>) => {
    setSettings((current) => ({ ...current, ...patch }));
  }, []);
  const updateColor = useCallback((scope: 'workspaceColors' | 'sidebarColors', id: ThemeId, field: ColorField, value: string | null) => {
    if (value !== null && !isHexColor(value)) return;
    setSettings((current) => {
      const palette = { ...current[scope][id] };
      if ((palette[field] ?? null) === value) return current;
      if (value === null) delete palette[field];
      else palette[field] = value;
      return { ...current, [scope]: { ...current[scope], [id]: palette } };
    });
  }, []);
  const value = useMemo(() => ({ theme, setTheme, sidebarChoice, setSidebarChoice, settings, updateSettings, updateColor }),
    [theme, setTheme, sidebarChoice, setSidebarChoice, settings, updateSettings, updateColor]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() { return useContext(ThemeContext); }
