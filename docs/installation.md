# Installation

**macOS** — Homebrew:

```bash
brew tap ernilambar/tap
brew trust ernilambar/tap
brew install ernilambar/tap/glot
glot --version
```

**macOS** — prebuilt binary (replace `arm64` with `amd64` for Intel Macs):

```bash
curl -fL -o glot https://github.com/ernilambar/glot-cli/releases/latest/download/glot-darwin-arm64
xattr -d com.apple.quarantine glot 2>/dev/null || true
chmod +x glot
sudo mv glot /usr/local/bin/
glot --version
```

**Linux** (replace `amd64` with `arm64` on ARM machines):

```bash
curl -fL -o glot https://github.com/ernilambar/glot-cli/releases/latest/download/glot-linux-amd64
chmod +x glot
sudo mv glot /usr/local/bin/
glot --version
```

**Windows** (amd64):

```powershell
curl.exe -fL -o glot.exe https://github.com/ernilambar/glot-cli/releases/latest/download/glot-windows-amd64.exe
.\glot.exe --version
```

Move `glot.exe` to a directory on your `PATH` (e.g. `%LOCALAPPDATA%\Programs\glot`) to run it as `glot` from any shell.

> **Windows notes:** the data directory (`~/.config/glot-cli`) resolves under `%USERPROFILE%`. The `chmod 600` advice for `config.toml` is a no-op there; keep the file private with filesystem permissions instead.

**From source** (requires Node.js 22.18+ and [Bun](https://bun.sh)):

```bash
git clone https://github.com/ernilambar/glot-cli.git
cd glot-cli
bun install
bun run build
sudo mv dist/glot /usr/local/bin/
```
