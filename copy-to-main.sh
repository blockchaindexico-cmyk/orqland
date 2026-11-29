#!/usr/bin/env bash
# Copies ONLY the module files (Orders, Delivery, Bookings, Rentals, Realtime, Maps) into your main repositories.
# By default it never overwrites an existing file (prints a CONFLICT line instead) and never edits host files.
#
#   ./copy-to-main.sh /path/to/orqland-engine /path/to/orqland-web
#   ./copy-to-main.sh --update /path/to/orqland-engine /path/to/orqland-web
#
# --update: you already merged an earlier round of these modules. Files listed below that differ from yours are
# replaced (UPDATED); everything outside this list — your host files — is still never touched. Commit first.
set -euo pipefail

UPDATE=0
if [[ "${1:-}" == "--update" ]]; then UPDATE=1; shift; fi
USAGE="usage: $0 [--update] <orqland-engine path> <orqland-web path>"
ENGINE_DST="${1:?$USAGE}"
WEB_DST="${2:?$USAGE}"
HERE="$(cd "$(dirname "$0")" && pwd)"

ENGINE_FILES=(
  src/infrastructure/database/schema/orders.schema.ts
  src/infrastructure/database/schema/delivery-management.schema.ts
  src/infrastructure/database/schema/delivery-support.schema.ts
  src/infrastructure/database/schema/service-bookings.schema.ts
  src/infrastructure/database/schema/rentals.schema.ts
  src/config/orders.config.ts
  src/config/delivery.config.ts
  src/config/bookings.config.ts
  src/config/maps.config.ts
  src/core/utils/db-executor.ts
  src/core/utils/firebase-app.ts
  src/core/utils/gql-enum.ts
  src/core/utils/money.ts
  src/core/utils/public-codes.ts
  src/core/utils/workspace-access.ts
)
ENGINE_DIRS=(src/modules/orders src/modules/delivery src/modules/bookings src/modules/rentals src/modules/realtime src/modules/maps)

WEB_FILES=(
  "src/app/(protected)/(dashboard)/orders/page.tsx"
  "src/app/(protected)/(dashboard)/delivery/page.tsx"
  "src/app/(protected)/(account_center)/orqland-run/page.tsx"
  "src/app/(protected)/(account_center)/my-orders/page.tsx"
  "src/app/(protected)/(dashboard)/bookings/page.tsx"
  "src/app/(protected)/(dashboard)/rentals/page.tsx"
  "src/app/(protected)/(account_center)/my-bookings/page.tsx"
  src/styles/ops-theme.css
  src/styles/order-cards.css
  # Map primitive (Mapbox GL, replaces the earlier Leaflet version on --update)
  src/components/ui/map-view.tsx
)
# New shared primitives: copied only if you don't already have a file with the same name — never replaced, even with
# --update, because a host component may share the name (e.g. shadcn's table.tsx).
WEB_PRIMITIVES=(
  src/components/ui/bar-chart.tsx
  src/components/ui/form-field.tsx
  src/components/ui/metric.tsx
  src/components/ui/panel.tsx
  src/components/ui/status-dot.tsx
  src/components/ui/table.tsx
  src/components/ui/timeline.tsx
  src/components/ui/underline-tabs.tsx
)
WEB_DIRS=(
  src/features/dashboard/common src/features/dashboard/orders src/features/dashboard/delivery
  src/features/dashboard/bookings src/features/dashboard/rentals
  src/features/orqlandRun src/features/myOrders src/features/myBookings
)

copied=0; updated=0; unchanged=0; conflicts=0
copy_one() { # src_root dst_root relative_path
  local src="$1/$3" dst="$2/$3"
  if [[ -e "$dst" ]]; then
    if cmp -s "$src" "$dst"; then unchanged=$((unchanged+1)); return; fi
    if [[ $UPDATE == 1 ]]; then cp "$src" "$dst"; echo "UPDATED: $dst"; updated=$((updated+1)); return; fi
    echo "CONFLICT (kept yours): $dst"; conflicts=$((conflicts+1)); return
  fi
  mkdir -p "$(dirname "$dst")"; cp "$src" "$dst"; copied=$((copied+1))
}
copy_tree() { # src_root dst_root relative_dir
  while IFS= read -r -d '' f; do copy_one "$1" "$2" "${f#"$1"/}"; done < <(find "$1/$3" -type f -print0)
}

for f in "${ENGINE_FILES[@]}"; do copy_one "$HERE/orqland-engine" "$ENGINE_DST" "$f"; done
for d in "${ENGINE_DIRS[@]}"; do copy_tree "$HERE/orqland-engine" "$ENGINE_DST" "$d"; done
for f in "${WEB_FILES[@]}"; do copy_one "$HERE/orqland-web" "$WEB_DST" "$f"; done
for f in "${WEB_PRIMITIVES[@]}"; do UPDATE=0 copy_one "$HERE/orqland-web" "$WEB_DST" "$f"; done
for d in "${WEB_DIRS[@]}"; do copy_tree "$HERE/orqland-web" "$WEB_DST" "$d"; done

echo
echo "Copied $copied new file(s); updated $updated; $unchanged already identical; $conflicts conflict(s)."
echo "Next: follow the manual steps in MERGE_GUIDE.md (index.ts exports, AppModule, deps, env, migration, navigation links)."
