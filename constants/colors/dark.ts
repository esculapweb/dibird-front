export const DarkColors = {
  backgroundMain: "#121212",
  imageBg: "#374151",
  badgeBg: "#121212",
  overlayBg: "rgba(0,0,0,0.8)",
  overlay: "rgba(0,0,0,0.7)",
  mapOverlay: "rgba(0,0,0,0.25)",
  mainProgressBg: "rgba(0,0,0,0.15)",

  textMain: "#e5e7eb",
  textMiddle: "#ced2d7",
  textSecondary: "#9ca3af",
  textOpposite: "#1F2937",

  main100: "#F0C24B",
  main300: "#30291A",
  mainInk: "#F0C24B",
  accent100: "#1FA14F",
  accent300: "#145A32",
  accentBlue: "#60A5FA",
  // accent: "#A78BFA",
  // accent: "#2DD4BF",
  green: "#1FA14F",
  yellow: "#F0C24B",
  star: "#E8D8B0",

  // Place flags, wherever a card or a row shows them. Their own keys rather
  // than yellow/main100: in the dark theme those two are the same colour, and
  // a favourite star and a want-to-visit flag side by side became one blob.
  favourite: "#F0C24B",
  wantToVisit: "#34D399",

  // Swipe-action buttons of the list rows. Each carries its icon and label in
  // onAction, so every one is picked for >= 4.5:1 against white (the small
  // 11px label needs it) — the brand and status colours above fall short.
  // Same in both themes: the button sits on its own fill, not on the page.
  onAction: "#ffffff",
  actionEdit: "#2563EB",
  actionShare: "#475569",
  actionDelete: "#DC2626",
  actionFavourite: "#B45309",
  actionWantToVisit: "#047857",

  primary100: "#1b1b1b",
  primary200: "#1e293b",
  primary300: "#1f2937",
  error100: "#3f1d1d",
  error500: "#f87171",
  error600: "#ef4444",

  border: "#374151",
  dropdownIcon: "#9ca3af",
  radioBorder: "#69768a",
  divider: "#374151",
  tabBorder: "#374151",
  markerBorder: "#fff",
  dotBorder: "#e5e7eb",
  statIcon: "#9ca3af",
  shadow: "#000",
  switchTrackOff: "#D1D1D6",

  logoText: "#224895",
  logoAccent: "#d93b2e",

  toastSuccess: "rgba(34,197,94,0.8)",
  toastError: "rgba(239,68,68,0.8)",
  toastInfo: "rgba(59,130,246,0.8)",
  toastBorder: "rgba(255,255,255,0.1)",

  compareP1: "rgba(34,197,94,0.9)",
  compareP2: "#f0c24b",

  accuracyFill: "rgba(0,150,255,0.2)",
  accuracyStroke: "rgba(0,150,255,0.4)",

  squareFill: "rgba(239,68,68,0.2)",
  squareStroke: "rgba(239,68,68,0.5)",

  // Observations map. Not the brand green — OSM tiles are themselves beige and
  // green, and a translucent green dot vanished into them. A saturated
  // red-orange is the one hue the basemap never uses, kept fully opaque and
  // ringed in white so it reads over parks, water and dense city alike. The
  // same values serve both themes: the tiles are the raster OSM ones either
  // way, so there is no dark basemap to adapt to (see MapL's RasterSource).
  //
  // One fill for single places and clusters alike: both mean "this many
  // observations", and they share a size scale so they can be compared by eye.
  // What marks a cluster is the halo, not a different colour or size.
  placeDotFill: "#ee4d2e",
  placeDotStroke: "#ffffff",
  clusterHalo: "rgba(238,77,46,0.28)",
  // "You are here" on the place maps. Deliberately the blue every map app
  // uses for the device's own position rather than the places' colour: it is
  // not one of the plotted places and must not be read as one.
  userDotFill: "#1a73e8",
  userDotStroke: "#ffffff",
};
