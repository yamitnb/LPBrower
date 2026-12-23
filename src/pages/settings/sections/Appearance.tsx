import { Button, Switch, cn, type Theme } from "@proxyshard/shardx-ui-kit";
import { CheckCircleIcon, ComputerIcon, MoonIcon, SunIcon } from "../../../shared/icons";
import { useT } from "../../../shared/i18n";
import { INTERFACE_SIZES, useInterfaceSize, type InterfaceSizeChoice } from "../../../shared/model/interfaceSize";
import { applyAndPersistTheme } from "../../../shared/model/theme";
import { SelectField } from "../../../shared/ui/SelectField";
import { SettingRow, SettingsGroup, type SettingsProps } from "../SettingRow";
import { dropPref } from "../useSettingsDraft";

function ThemePreviewGraphic({ mode }: { mode: Theme }) {
  if (mode === "system") {
    return (
      <div aria-hidden="true" className="theme-card-preview grid grid-cols-2">
        <div className="flex gap-1 bg-[#f2f5f9] p-1.5">
          <div className="w-[22px] shrink-0 rounded-[4px] bg-white p-1 shadow-2xs ring-1 ring-[#e2e8f0]">
            <div className="mb-1 h-1.5 w-full rounded-full bg-[#2563eb]" />
            <div className="mb-1 h-1 w-3/4 rounded-full bg-[#cbd5e1]" />
            <div className="h-1 w-2/3 rounded-full bg-[#e2e8f0]" />
          </div>
          <div className="flex flex-1 flex-col gap-1 pt-0.5">
            <div className="h-1.5 w-2/3 rounded-full bg-[#0f172a]" />
            <div className="flex-1 rounded-[4px] bg-white p-1 ring-1 ring-[#e2e8f0]">
              <div className="mb-1 h-1 w-4/5 rounded-full bg-[#cbd5e1]" />
              <div className="h-1 w-3/5 rounded-full bg-[#e2e8f0]" />
            </div>
          </div>
        </div>
        <div className="flex gap-1 bg-[#0d1017] p-1.5">
          <div className="w-[22px] shrink-0 rounded-[4px] bg-[#141821] p-1 ring-1 ring-white/10">
            <div className="mb-1 h-1.5 w-full rounded-full bg-[#3b82f6]" />
            <div className="mb-1 h-1 w-3/4 rounded-full bg-[#334155]" />
            <div className="h-1 w-2/3 rounded-full bg-[#1e293b]" />
          </div>
          <div className="flex flex-1 flex-col gap-1 pt-0.5">
            <div className="h-1.5 w-2/3 rounded-full bg-[#f1f5f9]" />
            <div className="flex-1 rounded-[4px] bg-[#1b202c] p-1 ring-1 ring-white/10">
              <div className="mb-1 h-1 w-4/5 rounded-full bg-[#475569]" />
              <div className="h-1 w-3/5 rounded-full bg-[#334155]" />
            </div>
          </div>
        </div>
      </div>
    );
  }
  const dark = mode === "dark";
  return (
    <div
      aria-hidden="true"
      className={cn(
        "theme-card-preview flex gap-1.5 p-1.5",
        dark ? "theme-card-dark" : "theme-card-light",
      )}
    >
      <div
        className={cn(
          "flex w-[32px] shrink-0 flex-col gap-1 rounded-[4px] p-1.5",
          dark ? "bg-[#141821] ring-1 ring-white/10" : "bg-white ring-1 ring-[#e2e8f0]",
        )}
      >
        <div className="h-1.5 w-full rounded-full bg-[#2563eb]" />
        <div className={cn("h-1 w-4/5 rounded-full", dark ? "bg-[#334155]" : "bg-[#cbd5e1]")} />
        <div className={cn("h-1 w-2/3 rounded-full", dark ? "bg-[#1e293b]" : "bg-[#e2e8f0]")} />
        <div className={cn("mt-auto h-1 w-3/4 rounded-full", dark ? "bg-[#334155]" : "bg-[#cbd5e1]")} />
      </div>
      <div className="flex flex-1 flex-col gap-1.5 pt-0.5">
        <div className="flex items-center justify-between gap-2">
          <div className={cn("h-1.5 w-14 rounded-full", dark ? "bg-[#f1f5f9]" : "bg-[#0f172a]")} />
          <div className="h-2.5 w-7 rounded-[3px] bg-[#2563eb]" />
        </div>
        <div
          className={cn(
            "flex flex-1 flex-col justify-center gap-1 rounded-[4px] p-1.5",
            dark ? "bg-[#1b202c] ring-1 ring-white/10" : "bg-white ring-1 ring-[#e2e8f0]",
          )}
        >
          <div className={cn("h-1 w-4/5 rounded-full", dark ? "bg-[#475569]" : "bg-[#cbd5e1]")} />
          <div className={cn("h-1 w-3/5 rounded-full", dark ? "bg-[#334155]" : "bg-[#e2e8f0]")} />
        </div>
      </div>
    </div>
  );
}

// Theme applies & saves immediately to both localStorage and settings.json so
// closing the launcher right after picking Light/Dark never reverts it.
export function AppearanceSection({ p, setP }: SettingsProps) {
  const t = useT();
  const auto = useInterfaceSize((s) => s.auto);

  const themes: { value: Theme; label: string; desc: string; icon: typeof SunIcon }[] = [
    { value: "light", label: t("settings.themeLight"), desc: t("settings.themeLightDesc"), icon: SunIcon },
    { value: "dark", label: t("settings.themeDark"), desc: t("settings.themeDarkDesc"), icon: MoonIcon },
    { value: "system", label: t("settings.themeSystem"), desc: t("settings.themeSystemDesc"), icon: ComputerIcon },
  ];

  const pickTheme = (next: Theme) => {
    applyAndPersistTheme(next);
    dropPref("theme");
  };

  return (
    <SettingsGroup>
      <div data-setting="theme" className="flex flex-col gap-3 py-3.5">
        <div className="flex flex-col gap-0.5">
          <span className="text-ui font-medium text-text-strong-950">{t("settings.themeTitle")}</span>
          <span className="text-help text-text-sub-600">{t("settings.themeHelp")}</span>
        </div>
        <div role="radiogroup" aria-label={t("settings.themeTitle")} className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          {themes.map(({ value, label, desc, icon: Icon }) => {
            const active = p.theme === value;
            return (
              <Button
                key={value}
                type="button"
                role="radio"
                aria-checked={active}
                variant="neutral"
                mode="stroke"
                size="small"
                onClick={() => pickTheme(value)}
                className={cn(
                  "h-auto flex-col items-stretch gap-2 rounded-panel p-2.5 text-left font-normal",
                  active
                    ? "border-primary-base bg-primary-tint/50 ring-1 ring-primary-base/40 hover:bg-primary-tint/70"
                    : "border-stroke-soft-200 bg-bg-white-0 hover:border-stroke-sub-300 hover:bg-bg-weak-50/60",
                )}
              >
                <ThemePreviewGraphic mode={value} />
                <div className="flex items-center justify-between gap-2 px-0.5">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <Icon className={cn("size-3.5 shrink-0", active ? "text-primary-text" : "text-icon-sub-600")} />
                    <div className="flex min-w-0 flex-col">
                      <span className={cn("truncate text-xs font-semibold", active ? "text-primary-text" : "text-text-strong-950")}>
                        {label}
                      </span>
                      <span className="truncate text-[10.5px] text-text-soft-400">{desc}</span>
                    </div>
                  </div>
                  {active && <CheckCircleIcon className="size-4 shrink-0 text-primary-base" />}
                </div>
              </Button>
            );
          })}
        </div>
      </div>
      <SettingRow
        id="interface-size"
        title={t("settings.interfaceSizeTitle")}
        help={t("settings.interfaceSizeHelp")}
        control={({ labelId, helpId }) => (
          <div className="w-[200px]">
            <SelectField
              aria-labelledby={labelId}
              aria-describedby={helpId}
              value={p.size}
              onChange={(v) => setP("size", v)}
              options={[
                { value: "auto" as InterfaceSizeChoice, label: t("settings.interfaceSizeAuto", { n: auto }) },
                ...INTERFACE_SIZES.map((n) => ({ value: n as InterfaceSizeChoice, label: t("settings.interfaceSizePercent", { n }) })),
              ]}
            />
          </div>
        )}
      />
      <SettingRow
        id="motion"
        title={t("settings.reduceMotion")}
        help={t("settings.motionHelp")}
        control={({ labelId, helpId }) => <Switch aria-labelledby={labelId} aria-describedby={helpId} checked={p.reduceMotion} onChange={(on) => setP("reduceMotion", on)} />}
      />
    </SettingsGroup>
  );
}
