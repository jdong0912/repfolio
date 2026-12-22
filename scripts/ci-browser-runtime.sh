#!/usr/bin/env bash
# Ubuntu 24.04 x64 only. Take the selected engine and its dependencies from
# Microsoft's v1.62.1-noble linux/amd64 manifest (see docs/ci-performance.md).
set -euo pipefail

[[ $(uname -m) == x86_64 && $(. /etc/os-release && echo "$ID-$VERSION_ID") == ubuntu-24.04 ]] ||
  { echo 'Expected an Ubuntu 24.04 x64 runner' >&2; exit 1; }
[[ $(jq -r .version node_modules/playwright-core/package.json) == 1.62.1 ]] ||
  { echo 'Update the Playwright image pins alongside the lockfile' >&2; exit 1; }

deps=00d16ab601f62bc6b0009d5f5cceeaa5ca6e4e9c1bb085a65f6fc41dca98a897
engine=${GITHUB_JOB%%_*}
case "$engine" in
  chromium)
    layer=4d796d6a81781a9c3c9bbaa6e641a37b96cab44f1854681bb160a619373e1697
    browser=chromium_headless_shell-1234 ;;
  webkit)
    layer=782c0a3f363f1fe1bfe2815ccea30eabeb14192d8736420971909a2b587fc0e5
    browser=webkit-2336 ;;
  *) echo "Unknown engine: $engine" >&2; exit 1 ;;
esac

root=$(mktemp -d "$RUNNER_TEMP/playwright.XXXXXXXX")
cd "$root"
extract() {
  local sha=$1
  shift
  curl -fsSL --proto '=https' --retry 2 --connect-timeout 10 --max-time 90 \
    "https://mcr.microsoft.com/v2/playwright/blobs/sha256:$sha" -o "$sha.tgz"
  echo "$sha  $sha.tgz" | sha256sum --check
  tar --exclude=DEPENDENCIES_VALIDATED --no-same-owner -xzf "$sha.tgz" "$@"
}

# Extract disjoint trees in parallel. No apt, privileged writes or shared cache.
assets=(usr/share/fonts usr/share/fontconfig etc/fonts)
if [[ $engine == webkit ]]; then assets+=(usr/lib/x86_64-linux-gnu usr/share/glvnd); fi
extract "$deps" "${assets[@]}" &
assets_pid=$!
extract "$layer" "ms-playwright/$browser" &
engine_pid=$!
failed=0
wait "$assets_pid" || failed=1
wait "$engine_pid" || failed=1
if ((failed)); then exit 1; fi
test -f "ms-playwright/$browser/INSTALLATION_COMPLETE"

if [[ $engine == webkit ]]; then
  # The headless WPE launcher sets its own library path. Augment its private
  # search directory without replacing any of WebKit's bundled libraries.
  libs="$root/usr/lib/x86_64-linux-gnu"
  wpe="$root/ms-playwright/$browser/minibrowser-wpe"
  # Skip unrelated system alternatives (e.g. BLAS) absent on a clean runner.
  extra=()
  for file in "$libs"/*.so* "$libs"/pulseaudio/*.so; do
    if [[ -e $file && ! -e "$wpe/sys/lib/${file##*/}" ]]; then extra+=("$file"); fi
  done
  ln -s "${extra[@]}" "$wpe/sys/lib/"
  # Playwright's system-wide ldconfig probe cannot see job-local libraries.
  # Check the actual headless binaries and dynamically loaded codecs instead.
  (
    export LD_LIBRARY_PATH="$wpe/lib:$wpe/sys/lib"
    ldd "$wpe"/bin/* > dependencies.txt
    if grep 'not found' dependencies.txt; then exit 1; fi
    python3 -c 'import ctypes; ctypes.CDLL("libGLESv2.so.2"); ctypes.CDLL("libx264.so.164")'
  )
  {
    echo "__EGL_VENDOR_LIBRARY_DIRS=$root/usr/share/glvnd/egl_vendor.d"
    echo "LIBGL_DRIVERS_PATH=$libs/dri"
    echo "BROWSER_PATH=$root/ms-playwright/$browser/pw_run.sh"
    echo "GST_PLUGIN_SYSTEM_PATH_1_0=$libs/gstreamer-1.0"
    echo "GST_PLUGIN_SCANNER=$libs/gstreamer1.0/gstreamer-1.0/gst-plugin-scanner"
  } >> "$GITHUB_ENV"
fi

# Use the image's font discovery rules as well as its fonts. The runner's
# aliases can otherwise change glyph metrics and line wrapping.
for entry in etc/fonts/conf.d/*.conf; do
  target=$(readlink "$entry")
  if [[ $target == /usr/share/fontconfig/* ]]; then ln -sfn "$root$target" "$entry"; fi
  test -f "$entry"
done
cat > fonts.conf <<XML
<fontconfig>
  <dir>$root/usr/share/fonts</dir>
  <include>$root/etc/fonts/conf.d</include>
  <cachedir>$root/font-cache</cachedir>
</fontconfig>
XML
{
  echo "FONTCONFIG_FILE=$root/fonts.conf"
  echo "PLAYWRIGHT_BROWSERS_PATH=$root/ms-playwright"
} >> "$GITHUB_ENV"
