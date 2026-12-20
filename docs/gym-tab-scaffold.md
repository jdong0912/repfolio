# Gym view scaffold (not integrated)

This drafts only the Gym list and empty states. The owner is still aligning the field
contract separately. It reads the existing gym IDs and names, optionally cities.
No schema, app navigation, editor, relationships, or backup/import behavior changes.
No real catalog, photo or fixture is committed.

After the app-shell PR is settled:

1. Register the Gym stylesheet and module in the build allowlist and precache.
2. Mount once in the independent Gym view with `mountGyms(view, { onSelect })`.
   The callback, when supplied, receives the stable gym ID. No callback renders
   informational rows without a fake click affordance.
3. Initialize with `view.render(snapshot.data)` through the returned view object
   and call it on app updates. Keep the mounted subtree between tab changes so its
   search persists. The shell owns view-switch focus and scroll; this renderer
   does not focus search on mount or navigate on row selection by itself.
4. Revisit row descriptors, search fields, ordering, row entry points and styling
   against the approved spec. The existing snapshot is the only state source.
   Keep global whole-library backup as the only user backup path.

The default synthetic harness uses the existing shared typography, search surface,
row rhythm, and icon affordances, without importing anything from Drive.
