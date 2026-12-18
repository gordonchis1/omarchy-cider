# Omarchy Cider

A [Cider](https://cider.sh/) plugin that syncs the active [Omarchy](https://omarchy.org/) theme with Cider: colors, light/dark appearance, and the active wallpaper as Cider's **Home Wallpaper**.

# Demo


https://github.com/user-attachments/assets/816351ba-1c95-4f98-b31d-07a199930c61



> [!WARNING]
> **AI-generated code notice:** this project was mostly built with AI-generated code, under manual review and testing. Although it is intended to work with Cider 4.1.0 and Omarchy, it may contain bugs or unexpected behavior. Use it at your own risk.

## Features

- Generates CSS from the active Omarchy theme's colors and loads it into Cider through the theme system in `~/.config/cider/themes/`.
- Syncs Cider's `visual.appearance` (`light` / `dark`) with the Omarchy theme mode.
- Uses Omarchy's active wallpaper as Cider's **Home Wallpaper**:
  - For images, it copies the wallpaper to `~/.config/cider/themes/omarchy/`.
  - For videos, it extracts a frame with `ffmpeg` and uses it as a static background (Cider cannot load the MP4 directly from the local themes server).
- Adds a **Home Wallpaper** option to the plugin settings:
  - Enabled (default): applies Omarchy's wallpaper when Cider has no custom background or when the current background is already managed by Omarchy.
  - Disabled: removes the Omarchy-managed background from Cider and cleans up its IndexedDB entries. It does not remove backgrounds manually chosen in Cider.
- Respects manual Cider backgrounds and does not overwrite them.

## Requirements

- Omarchy on Arch Linux/Hyprland with the `omarchy` command.
- Cider **4.1.0** or newer.
- User-level `systemd`.
- `ffmpeg` for video wallpapers (`sudo pacman -S ffmpeg`).
- Node.js 20+ and `pnpm` 9 to build the plugin (`corepack enable`).
- Standard bash/coreutils tools: `flock`, `sha256sum`, `cmp`, `stat`, `mktemp`.

## Installation and setup (production mode, no Vite)

Replace `<YOUR_USERNAME>` with your GitHub username if you clone from your repository.

### 1. Clone and build the plugin

```bash
git clone https://github.com/<YOUR_USERNAME>/omarchy-cider.git
cd omarchy-cider
corepack enable
pnpm install
pnpm build
```

The build should generate `dist/plugin.js` and `dist/plugin.yml`.

### 2. Install the plugin in Cider (without dev mode)

```bash
mkdir -p ~/.config/cider/plugins/dev.gordonchis.omarchy-cider
install -m 644 dist/plugin.js dist/plugin.yml \
  ~/.config/cider/plugins/dev.gordonchis.omarchy-cider/
```

Then, in Cider:

1. Turn off **Enable Vite** in Cider's developer settings (Settings → Advanced/Developer, depending on the version). If you had the plugin loaded from `http://localhost:3058/src/main.ts`, remove that URL or disable Vite mode.
2. Quit Cider completely and open it again.
3. Go to **Settings → Plugins** and check that **Omarchy Cider** appears and is enabled.
4. If the Omarchy theme is not applied automatically, open Cider's themes/appearance section and select **Omarchy**.

### 3. Install the background sync script

```bash
install -Dm755 deploy/omarchy-cider-background ~/.local/bin/omarchy-cider-background
```

### 4. Install the Omarchy hook

```bash
omarchy hook install theme-set ./deploy/cider-theme
```

This copies the hook to `~/.config/omarchy/hooks/theme-set.d/cider-theme`. Omarchy will run it every time you change themes.

### 5. Install and enable the systemd watcher

The hook handles theme changes, but not changing only the wallpaper within the same theme. A `systemd.path` unit handles that:

```bash
mkdir -p ~/.config/systemd/user
install -m 644 deploy/omarchy-cider-background.path \
  deploy/omarchy-cider-background.service \
  ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now omarchy-cider-background.path
```

### 6. Apply the current theme

To immediately generate the CSS and background for your currently active theme:

```bash
omarchy hook theme-set "$(omarchy theme current)"
```

Or simply change themes normally:

```bash
omarchy theme set <theme-name>
```

From that point on, every theme or wallpaper change should be reflected in Cider automatically. Restart Cider if you just enabled the plugin for the first time.

## How it works

| Path | Purpose |
| --- | --- |
| `~/.local/bin/omarchy-cider-background` | Copies the active wallpaper, or extracts a frame if it is a video. |
| `~/.config/omarchy/hooks/theme-set.d/cider-theme` | Writes `main.css`, `omarchy.json`, and `theme.yml`, then calls the background sync script. |
| `~/.config/systemd/user/omarchy-cider-background.path` | Watches for changes in `~/.local/state/omarchy/current` to detect wallpaper-only changes. |
| `~/.config/cider/themes/omarchy/` | Theme and wallpaper consumed by Cider (`main.css`, `theme.yml`, `omarchy.json`, `background.*`, `background.json`). |
| `~/.config/cider/plugins/dev.gordonchis.omarchy-cider/` | Compiled plugin loaded by Cider in production mode. |

The plugin stores the wallpaper in IndexedDB (`wallpaper-store`) under keys `user-omarchy-<hash>` so Cider treats it as a user background and updates it when the file changes.

## Video wallpapers

Supported video extensions: `mp4`, `m4v`, `webm`, `mkv`, `mov`, `avi`, `ogv`, `flv`, `wmv`.

For videos, `omarchy-cider-background` uses `ffmpeg` to extract a frame (around the 1-second mark; if the video is shorter, it uses the first frame), scales it to at most 3840×2160, and saves it as `background.jpg`. Cider displays that frame as a static background.

If `ffmpeg` is not installed or a frame cannot be extracted, the sync script prints a warning to `stderr` and does not break the hook or systemd.

## Development mode (optional)

```bash
pnpm dev
```

Then enable **Enable Vite** in Cider so it loads `http://localhost:3058/src/main.ts`. In that mode, Cider uses the Vite server instead of the plugin copied to `~/.config/cider/plugins/`.

To return to production mode, disable **Enable Vite**, install the contents of `dist/` as described in step 2, and restart Cider.

## Troubleshooting

- **The theme or background does not appear:** check the files with `ls -la ~/.config/cider/themes/omarchy/` and run this manually:
  ```bash
  omarchy hook theme-set "$(omarchy theme current)"
  ~/.local/bin/omarchy-cider-background
  ```
- **The watcher is not active:**
  ```bash
  systemctl --user status omarchy-cider-background.path
  systemctl --user status omarchy-cider-background.service
  ```
- **The plugin does not load in production:** verify that `~/.config/cider/plugins/dev.gordonchis.omarchy-cider/plugin.js` and `plugin.yml` exist, that **Enable Vite** is disabled, and that you restarted Cider.
- **The background does not change in Cider:** the plugin does not replace a custom background chosen manually in Cider. Remove that custom background in Cider, or turn the **Home Wallpaper** option off and on again.
- **No background for a video:** install `ffmpeg` with `sudo pacman -S ffmpeg` and run the hook or sync script again.
- **The Home Wallpaper option is off and the background is not removed:** update to the latest compiled plugin; turning the option off removes the Omarchy-managed background. If you chose the background manually in Cider, it is intentionally preserved.

## Uninstallation

```bash
systemctl --user disable --now omarchy-cider-background.path
rm -f ~/.config/systemd/user/omarchy-cider-background.path \
  ~/.config/systemd/user/omarchy-cider-background.service
systemctl --user daemon-reload
rm -f ~/.config/omarchy/hooks/theme-set.d/cider-theme \
  ~/.local/bin/omarchy-cider-background
rm -rf ~/.config/cider/plugins/dev.gordonchis.omarchy-cider \
  ~/.config/cider/themes/omarchy
```

Then restart Cider and remove any leftover plugin configuration in `~/.config/cider/spa-config.yml` if desired.
