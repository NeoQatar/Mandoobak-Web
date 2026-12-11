'use client';

import { Check, Palette as PaletteIcon, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { colorFields, contrastText, paletteFor, themes, useTheme, type ColorField, type Palette } from '@/context/theme-context';
import { cn } from '@/lib/utils';

const colorLabels: Record<ColorField, string> = { primary: 'Primary', accent: 'Accent', background: 'Background' };
const gridClass = 'grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5';

function AppearanceCard({ option, palette, selected, onSelect, onColor, onReset, sidebar }: {
  option: typeof themes[number];
  palette: Palette;
  selected: boolean;
  onSelect: () => void;
  onColor: (field: ColorField, value: string) => void;
  onReset?: () => void;
  sidebar: boolean;
}) {
  return (
    <Card className={cn('flex min-w-0 flex-col overflow-hidden rounded-2xl shadow-sm', selected && 'ring-2 ring-primary ring-offset-2 ring-offset-background')}>
      <button type="button" aria-pressed={selected} onClick={onSelect}
        className="block w-full text-start focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary">
        <div className="flex h-28 items-center justify-center p-3" style={{ backgroundColor: palette.background }} aria-hidden="true">
          {sidebar ? (
            <div className="flex h-full w-24 flex-col justify-center gap-1.5 rounded-xl border px-2 shadow-md"
              style={{ backgroundColor: palette.background, borderColor: palette.primary, color: contrastText(palette.background) }}>
              {[0, 1, 2].map((index) => <span key={index} className="flex h-4 items-center gap-2 rounded px-1.5"
                style={{ backgroundColor: index === 0 ? palette.accent : undefined, color: index === 0 ? contrastText(palette.accent) : undefined }}>
                <span className="size-1.5 rounded-sm bg-current" /><span className="h-1 w-10 rounded-full bg-current opacity-70" />
              </span>)}
            </div>
          ) : (
            <div className="flex h-full w-full overflow-hidden rounded-xl border border-black/10 bg-white shadow-sm">
              <div className="w-1/4 shrink-0" style={{ backgroundColor: palette.primary }} />
              <div className="flex min-w-0 flex-1 flex-col gap-2 p-2">
                <div className="h-2 w-1/2 rounded-full" style={{ backgroundColor: palette.accent }} />
                <div className="flex flex-1 gap-1.5">
                  <div className="flex-1 rounded-md" style={{ backgroundColor: palette.background }} />
                  <div className="flex-1 rounded-md" style={{ backgroundColor: palette.background }} />
                </div>
              </div>
            </div>
          )}
        </div>
        <div className="flex items-center justify-between gap-2 px-3 pb-1 pt-3">
          <span className="font-semibold">{option.name}</span>
          {selected && <Check className="size-4 shrink-0 text-primary" aria-hidden="true" />}
        </div>
      </button>
      <div className="flex items-start justify-between gap-2 px-3 pb-2">
        <p className="min-h-8 text-xs text-muted-foreground">{option.detail}</p>
        {onReset && <Button type="button" size="icon" variant="ghost" className="size-6 shrink-0"
          aria-label={`Reset ${option.name} colors`} onClick={onReset}><RotateCcw className="size-3.5" /></Button>}
      </div>
      <fieldset className="mt-auto grid grid-cols-3 gap-1 border-t px-2 pb-3 pt-2.5">
        <legend className="sr-only">{option.name} color palette</legend>
        {colorFields.map((field) => (
          <label key={field} className="grid min-w-0 justify-items-center gap-1 text-center text-[10px] leading-tight text-muted-foreground">
            <input type="color" aria-label={`${option.name} ${colorLabels[field].toLowerCase()} color`}
              title={`${colorLabels[field]} · ${palette[field].toUpperCase()}`}
              className="h-8 w-full max-w-14 cursor-pointer rounded-md border border-input bg-card p-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
              value={palette[field]} onInput={(event) => onColor(field, event.currentTarget.value)} onChange={(event) => onColor(field, event.currentTarget.value)} />
            <span>{colorLabels[field]}</span>
            <span className="font-mono text-[9px] uppercase">{palette[field]}</span>
          </label>
        ))}
      </fieldset>
    </Card>
  );
}

function SidebarSwitch({ title, description, value, onChange }: {
  title: string;
  description: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-3">
      <span><span className="block text-sm font-semibold">{title}</span><span className="block text-xs text-muted-foreground">{description}</span></span>
      <Switch checked={value} onCheckedChange={onChange} aria-label={title} />
    </label>
  );
}

export default function ThemeSettingsPage() {
  const { theme, setTheme, sidebarChoice, setSidebarChoice, settings, updateSettings, updateColor } = useTheme();
  const followsTheme = sidebarChoice === 'follow';

  function chooseSidebar(id: typeof theme) {
    setSidebarChoice(id);
    updateSettings({ manualSidebar: id });
  }

  function onMatchTheme(value: boolean) {
    if (value) {
      if (sidebarChoice !== 'follow') updateSettings({ manualSidebar: sidebarChoice });
      setSidebarChoice('follow');
    } else {
      if (!settings.manualSidebar && settings.workspaceColors[theme]) {
        updateSettings({ sidebarColors: { ...settings.sidebarColors, [theme]: settings.workspaceColors[theme] } });
      }
      chooseSidebar(settings.manualSidebar ?? theme);
    }
  }

  return (
    <main className="min-h-full space-y-5 bg-background p-5 text-foreground md:p-7">
      <header className="flex items-start gap-3">
        <div className="rounded-xl bg-primary/10 p-2.5 text-primary"><PaletteIcon className="size-5" /></div>
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Theme Settings</h1>
          <p className="mt-1 text-sm text-muted-foreground">Preview and customise your workspace. Changes are saved on this device.</p>
        </div>
      </header>
      <Tabs defaultValue="themes">
        <TabsList aria-label="Appearance settings">
          <TabsTrigger value="themes">Theme</TabsTrigger>
          <TabsTrigger value="sidebar">Sidebar</TabsTrigger>
        </TabsList>
        <TabsContent value="themes" className="mt-4">
          <div className={gridClass}>
            {themes.map((option) => <AppearanceCard key={option.id} option={option}
              palette={paletteFor(option.id, settings.workspaceColors[option.id])}
              selected={theme === option.id} onSelect={() => { setTheme(option.id); if (option.id === 'assurance') setSidebarChoice('follow'); }} sidebar={false}
              onColor={(field, value) => { updateColor('workspaceColors', option.id, field, value); if (theme !== option.id) setTheme(option.id); }}
              onReset={Object.keys(settings.workspaceColors[option.id] ?? {}).length
                ? () => { for (const field of colorFields) updateColor('workspaceColors', option.id, field, null); }
                : undefined} />)}
          </div>
        </TabsContent>
        <TabsContent value="sidebar" className="mt-4 space-y-5">
          <Card className="grid gap-x-8 gap-y-4 p-4 md:grid-cols-2">
            <SidebarSwitch title="Match workspace theme" description="Use the active theme’s primary, accent, and background colors." value={followsTheme} onChange={onMatchTheme} />
            <SidebarSwitch title="Expand on mouse hover" description="Open the sidebar and move the workspace aside when you hover over an icon." value={settings.expandOnHover} onChange={(expandOnHover) => updateSettings({ expandOnHover })} />
            <SidebarSwitch title="Collapse automatically" description="Keep the sidebar pinned open when this is off." value={settings.autoCollapse} onChange={(autoCollapse) => updateSettings({ autoCollapse })} />
            <label className="grid gap-1.5 text-sm font-semibold">
              <span className="flex items-center justify-between gap-2"><span>Glass transparency</span><span className="text-xs font-normal tabular-nums text-muted-foreground">{settings.transparency}%</span></span>
              <input type="range" min={0} max={35} step={1} className="w-full accent-primary" value={settings.transparency}
                aria-label="Glass transparency" aria-valuetext={`${settings.transparency}% transparent`} onChange={(event) => updateSettings({ transparency: Number(event.target.value) })} />
              <span className="flex justify-between text-xs font-normal text-muted-foreground"><span>Solid</span><span>More transparent</span></span>
            </label>
          </Card>
          <div className="space-y-2">
            <h2 className="text-lg font-semibold">Sidebar palette</h2>
            {followsTheme && <p className="text-sm text-muted-foreground">Select a preset or edit a swatch to use independent sidebar colors.</p>}
            <div className={gridClass}>
              {themes.map((option) => <AppearanceCard key={option.id} option={option}
                palette={paletteFor(option.id, settings.sidebarColors[option.id])}
                selected={sidebarChoice === option.id} onSelect={() => chooseSidebar(option.id)} sidebar
                onColor={(field, value) => { updateColor('sidebarColors', option.id, field, value); if (sidebarChoice !== option.id) chooseSidebar(option.id); }}
                onReset={Object.keys(settings.sidebarColors[option.id] ?? {}).length
                  ? () => { for (const field of colorFields) updateColor('sidebarColors', option.id, field, null); }
                  : undefined} />)}
            </div>
          </div>
        </TabsContent>
      </Tabs>
    </main>
  );
}
