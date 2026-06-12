(function () {
  "use strict";

  var cs = new CSInterface();
  var appVersion = "3.1.5";
  var grid = document.getElementById("buttonGrid");
  var tabBar = document.getElementById("tabBar");
  var overlay = document.getElementById("overlay");
  var toastBox = document.getElementById("toast");
  var searchInput = document.getElementById("searchInput");
  var uiLanguageSelect = document.getElementById("uiLanguageSelect");
  var hiddenKey = "wfe.hiddenButtons.v3";
  var tabKey = "wfe.activeTab.v3";
  var flowPresetKey = "wfe.flowPresets.v3";
  var flowLastKey = "wfe.flowLast.v3";
  var fxEffectCacheKey = "wfe.fxEffects.v3.1.2.supportFilesPresets.v2";
  var fxEffectCacheFileName = "fx_effects_cache_v3_1_0_support_files_presets_v2.json";
  var languageKey = "wfe.panelLanguage.v3.1.2.worldwide.englishNames";
  var uiTranslationCacheKey = "wfe.panelTranslationCache.v3.1.2.worldwide.cleanUtf8.v2";
  var uiTranslationLegacyCacheKeys = [
    "wfe.panelTranslationCache.v3.1.2.worldwide.cleanUtf8",
    "wfe.panelTranslationCache.v3.1.2.worldwide",
    "wfe.panelTranslationCache.v3.1.1.worldwide"
  ];
  var soundMutedKey = "wfe.soundMuted.v3";
  var liveCounterInstallKey = "wfe.liveCounterInstallId.v3";
  var sessionKey = "wfe.sessions.v3";
  var sessionRunKey = "wfe.sessionRunning.v3";
  var commandStatsKey = "wfe.commandStats.v3";
  var updateSkipKey = "wfe.updateSkippedVersion.downloadOnly.v4";
  var updateConfig = window.WFV3_UPDATE || {};
  var updateEndpoint = String(updateConfig.endpoint || updateConfig.latestUrl || "").replace(/^\s+|\s+$/g, "");
  var sfxLibrary = window.WFV3_SFX_LIBRARY || [];
  var sfxPreviewAudio = null;
  var liveCounterConfig = window.WFV3_LIVE_COUNTER || {};
  var liveCounterEndpoint = String(liveCounterConfig.endpoint || "").replace(/^\s+|\s+$/g, "");
  var liveCounterPingInterval = clampNumber(liveCounterConfig.pingIntervalMs, 3600000, 300000, 86400000);
  var autoSubtitleEndpoint = "http://127.0.0.1:8787/transcribe";
  var autoSubtitleServerStarted = false;
  var autoSubtitleServerError = "";
  var autoSubtitleProgressStartedAt = 0;
  var vocalRemoverCacheReady = {};
  var vocalRemoverCacheRunning = {};
  var vocalRemoverCacheWaiters = {};
  var activeTab = "home";
  var busy = false;
  var busyTimer = null;
  var busyStartedAt = 0;
  var busyCommand = "";
  var animateGridNext = true;
  var clickAudio = null;
  var flowCleanup = null;
  var sessionTimer = null;
  var sessionSelectedDay = "";
  var fxEffectCache = loadStoredFxEffects() || [];
  var fxEffectCacheLoaded = fxEffectCache.length > 0;
  var fxEffectLoading = false;
  var fxEffectWaiters = [];
  var fxLastSelectionWarmAt = 0;
  var fxHotkeyBridgeStarted = false;
  var fxHotkeyFlagPath = "";
  var fxHotkeyLastMtime = 0;
  var fxHotkeyOpening = false;
  var liveCounterTimer = null;
  var liveCounterLastData = null;
  var guideSeenKey = "wfe.guideSeen.v3.1.2";
  var guideState = { active: false, index: 0, steps: [], direction: 1, resizeTimer: null, previousTab: "", rendering: false, token: 0 };
  var guideRenderTimer = null;
  var guideDrawTimer = null;
  var guideOverlay = null;

  window.onerror = function (message, source, line) {
    try {
      if (grid && !grid.children.length) {
        grid.innerHTML = '<div class="startup-error"><b>WF V3 load error</b><span>' + esc(message || "Unknown error") + '</span><small>Line ' + esc(line || "") + '</small></div>';
      }
    } catch (ignoreStartupError) {}
    return false;
  };

  var tabs = [
    { id: "home", label: "Home" },
    { id: "flow", label: "Flow" },
    { id: "layer", label: "Layer" },
    { id: "render", label: "Render" },
    { id: "align", label: "Align" },
    { id: "effects", label: "Effects" },
    { id: "media", label: "Media" },
    { id: "session", label: "Session" },
    { id: "more", label: "More" }
  ];

  if (!tabExists(activeTab)) activeTab = "home";

  var commands = [
    c("updateVersion", "Update Version", "green", "home", "Panel", function () { checkForUpdates(true); }),
    c("quickReverse", "Quick Reverse", "cyan", "layer", "Layer Tools", openQuickReverse),
    c("precompSelected", "Pre-Comp Each", "cyan", "layer", "Layer Tools"),
    c("precompAll", "Pre-Comp All-In-1", "violet", "layer", "Layer Tools"),
    c("motionTilesPreset", "Motion Tiles", "green", "layer", "Layer Tools"),
    c("textAnimation", "Text Animation", "cyan", "layer", "Layer Tools", function (ev) { openTextAnimation(!!(ev && ev.shiftKey)); }),
    c("motionBlur", "Motion Blur", "cyan", "layer", "Layer Tools"),
    c("interpolate", "Interpolate", "amber", "layer", "Layer Tools", openInterpolate),
    c("addNull", "Add Null", "green", "layer", "Create", function () { openLayerCreateMode("addNull", "Add Null"); }),
    c("addSolid", "Add Solid", "green", "layer", "Create", openSolid),
    c("addAdjustment", "Add Adjustment", "green", "layer", "Create", function () { openLayerCreateMode("addAdjustment", "Add Adjustment"); }),
    c("addCamera", "3D Camera", "green", "layer", "Create"),
    c("sequenceLayers", "Sequence", "cyan", "layer", "Timeline"),
    c("renameTexts", "Rename Texts", "cyan", "layer", "Timeline", openTextManager),
    c("stretchKeyframesToLayer", "Stretch Keyframes", "amber", "layer", "Timeline"),
    c("alignStart", "Align Start", "violet", "layer", "Timeline"),
    c("alignEnd", "Align End", "violet", "layer", "Timeline"),

    c("quickRender444", "ProRes 444", "amber", "render", "Render And Export", null, "Render Apple ProRes 444 will start now. Do not touch After Effects while it renders."),
    c("quickRender4444", "ProRes 4444", "amber", "render", "Render And Export", null, "Render Apple ProRes 4444 will start now. Do not touch After Effects while it renders."),
    c("renderFrame", "Render Current Frame", "amber", "render", "Render And Export"),
    c("sceneEditDetection", "Scene Edit Detection", "cyan", "render", "Render And Export"),
    c("organizeFiles", "Organize Files", "green", "render", "Project"),
    c("deleteUnusedComps", "Delete Unused Comps", "danger", "render", "Project", null, "Delete comps that are not used by another comp. Active, selected, and render-queue comps are kept."),
    c("deleteUnusedMedia", "Delete Unused Media", "danger", "render", "Project", null, "Delete footage/media items that are not used by any comp."),
    c("srtCaptions", "Auto Subtitles", "violet", "render", "Project", openAutoSubtitles),
    c("copyProjectItems", "Copy Project Items", "cyan", "render", "Project Transfer", null, "This saves selected Project panel folders/pre-comps into a transfer AEP, then reopens your current project."),
    c("pasteProjectItems", "Paste Project Items", "green", "render", "Project Transfer"),

    c("align:topLeft", "Top Left", "cyan", "align", "Comp Align"),
    c("align:top", "Top", "cyan", "align", "Comp Align"),
    c("align:topRight", "Top Right", "cyan", "align", "Comp Align"),
    c("align:left", "Left", "cyan", "align", "Comp Align"),
    c("align:center", "Center", "cyan", "align", "Comp Align"),
    c("align:right", "Right", "cyan", "align", "Comp Align"),
    c("align:bottomLeft", "Bottom Left", "cyan", "align", "Comp Align"),
    c("align:bottom", "Bottom", "cyan", "align", "Comp Align"),
    c("align:bottomRight", "Bottom Right", "cyan", "align", "Comp Align"),
    c("fit:comp", "Fit To Comp", "green", "align", "Scale To Comp"),
    c("fit:width", "Fit To Width", "green", "align", "Scale To Comp"),
    c("fit:height", "Fit To Height", "green", "align", "Scale To Comp"),
    c("quickSplit", "Quick Split", "amber", "align", "Timing"),
    c("alignToMarkers", "Align To Markers", "cyan", "align", "Timing"),

    c("favoriteEffects", "Favourite Effects", "pink", "effects", "Effect Tools", function () { openFavorites("effects"); }),
    c("copyEffects", "Copy All Effects", "violet", "effects", "Effect Tools"),
    c("pasteEffects", "Paste All Effects", "violet", "effects", "Effect Tools"),
    c("copySelectedEffects", "Copy Selected Effects", "cyan", "effects", "Effect Tools"),
    c("pasteSelectedEffects", "Paste Selected Effects", "cyan", "effects", "Effect Tools"),
    c("removeEffects", "Remove Effects", "danger", "effects", "Effect Tools"),
    c("fixLag", "Fix Lag And Cache", "danger", "effects", "System", null, "This will purge RAM and empty disk cache."),

    c("favoriteVisuals", "Favourite Visuals", "pink", "media", "Media", function () { openFavorites("visuals"); }),
    c("autoBeat", "Auto Beat Marker", "cyan", "media", "Audio", openAutoBeat),
    c("searchMusic", "Search Music", "green", "media", "Audio", openSearchMusic),
    c("sfxSound", "SFX-SOUND", "cyan", "media", "Audio", openSfxSound),
    c("importSoundDetect", "Import & Detect Song", "amber", "media", "Audio", function () { openSongDetector("import"); }),
    c("downloadMedia", "Download Media", "amber", "media", "Audio", openDownloadMedia),
    c("vocalRemover", "Vocal Remover", "violet", "media", "Audio", openVocalRemover),
    c("clearMediaFiles", "Clear Media Files", "danger", "media", "Media", openClearMediaFiles),

    c("bgRemove", "Auto BG Remover", "green", "media", "Media", openBackgroundRemover),

    c("compSettings", "Comp Settings", "amber", "more", "Composition", openCompSettings),
    c("buttonSettings", "Button Settings", "cyan", "more", "Panel", openButtonSettings),
    c("checkUpdates", "Check Updates", "green", "more", "Panel", function () { checkForUpdates(true); }),
    c("watchGuide", "Watch Guide", "cyan", "more", "Panel", function () { startGuide(true); }),
    c("duplicate", "Duplicate", "green", "more", "Utility"),
    c("resetTransform", "Reset Transform", "amber", "more", "Utility"),
    c("resetAnchor", "Reset Anchor", "amber", "more", "Utility"),
    c("quitAE", "Quit After Effects", "danger", "more", "System", null, "Quit After Effects now?"),
    c("openUrl:telegram", "Telegram Contact", "cyan", "more", "Links"),
    c("openUrl:donate", "Donate Creator", "pink", "more", "Links"),
    c("openUrl:iftiano", "The Mighty Iftiano", "violet", "more", "Links"),
    c("openUrl:wizard", "Wizardftbl", "violet", "more", "Links"),
    c("openUrl:discordWizard", "Wizardftbl Discord", "violet", "more", "Links"),
    c("openUrl:help", "Terms Help", "amber", "more", "Links")
  ];

  function c(id, label, accent, tab, section, action, confirm) {
    return { id: id, label: label, accent: accent, tab: tab, section: section, action: action || null, confirm: confirm || "" };
  }

  var accents = {
    cyan: "#28d8ff",
    green: "#7cff9b",
    pink: "#ff5aa7",
    amber: "#ffc857",
    danger: "#ff4f5f",
    violet: "#a88bff"
  };

  var iconPaths = {
    "tab:home": "M3 8l5-4 5 4v5H9V9H7v4H3z",
    "tab:flow": "M2 12c3-8 7-10 12-10 M2 12h12 M2 12V3 M5 9l2 1 M12 3l2-1",
    "tab:layer": "M3 5l5-3 5 3-5 3z M3 8l5 3 5-3 M3 11l5 3 5-3",
    "tab:render": "M8 3v7 M5 7l3 3 3-3 M4 13h8",
    "tab:align": "M8 3v10 M3 8h10 M5 5h6v6H5z",
    "tab:effects": "M8 3l1.5 3 3.5.5-2.5 2.4.6 3.4L8 11l-3.1 1.9.6-3.4L3 6.5 6.5 6z",
    "tab:media": "M3 5h10v7H3z M5 10l2-2 2 2 1-1 2 2",
    "tab:session": "M8 3a5 5 0 1 1 0 10 5 5 0 0 1 0-10z M8 6v3l2 2 M6 1h4",
    "tab:more": "M4 8h.1 M8 8h.1 M12 8h.1",
    quickReverse: "M3 7a5 5 0 0 1 8-4l1 1 M13 3v4H9 M13 9a5 5 0 0 1-8 4l-1-1 M3 13V9h4",
    precompSelected: "M4 4h8v8H4z M6 6h4v4H6z",
    precompAll: "M3 5h7v7H3z M6 2h7v7",
    motionTilesPreset: "M3 3h4v4H3z M9 3h4v4H9z M3 9h4v4H3z M9 9h4v4H9z",
    textAnimation: "M3 4h10 M8 4v10 M5 14h6",
    motionBlur: "M3 5h7 M5 8h7 M7 11h7",
    interpolate: "M3 4h5v5H3z M8 7h5v5H8z M5 11h2 M10 4h2 M6 2l4 12",
    addNull: "M8 3v10 M3 8h10",
    addSolid: "M4 4h8v8H4z",
    addAdjustment: "M4 4h8v8H4z M6 8h4",
    addCamera: "M3 5h7l3 3-3 3H3z M11 6v4 M13 7v2",
    sequenceLayers: "M3 4l4 4-4 4 M8 4l4 4-4 4",
    renameTexts: "M3 11l7-7 2 2-7 7H3z M4 4h4",
    stretchKeyframesToLayer: "M4 8h8 M5 5l-2 3 2 3 M11 5l2 3-2 3 M7 4v8 M9 4v8",
    alignStart: "M4 3v10 M7 5h6 M7 8h4 M7 11h6",
    alignEnd: "M12 3v10 M3 5h6 M5 8h4 M3 11h6",
    quickRender444: "M8 3v7 M5 7l3 3 3-3 M4 13h8",
    quickRender4444: "M8 3v7 M5 7l3 3 3-3 M4 13h8",
    renderFrame: "M3 5h10v7H3z M5 3h6 M6 8l2 2 3-4",
    sceneEditDetection: "M3 4h10 M5 4v8 M10 4v8 M3 12h10",
    organizeFiles: "M3 5h4l1 2h5v6H3z",
    deleteUnusedComps: "M3 4h10v9H3z M5 6h6 M6 8l4 4 M10 8l-4 4",
    deleteUnusedMedia: "M3 5h10v7H3z M5 7l2 2 2-2 2 3 M6 4l4 10 M10 4L6 14",
    srtCaptions: "M3 5h10v7H3z M5 8h2 M9 8h2 M5 10h6",
    "align:topLeft": "M11 5H5v6 M5 5l6 6",
    "align:top": "M8 4v8 M5 7l3-3 3 3",
    "align:topRight": "M5 5h6v6 M11 5l-6 6",
    "align:left": "M4 8h8 M7 5L4 8l3 3",
    "align:center": "M8 3v10 M3 8h10 M6 6h4v4H6z",
    "align:right": "M4 8h8 M9 5l3 3-3 3",
    "align:bottomLeft": "M5 5v6h6 M5 11l6-6",
    "align:bottom": "M8 4v8 M5 9l3 3 3-3",
    "align:bottomRight": "M11 5v6H5 M11 11L5 5",
    "fit:comp": "M4 4h8v8H4z M6 6h4v4H6z",
    "fit:width": "M3 8h10 M5 6L3 8l2 2 M11 6l2 2-2 2",
    "fit:height": "M8 3v10 M6 5l2-2 2 2 M6 11l2 2 2-2",
    quickSplit: "M4 3l8 10 M12 3L4 13",
    alignToMarkers: "M4 3v10 M4 5h7l-2 2 2 2H4",
    flowGraph: "M3 12c2.2-6.2 5.4-8.6 10-9 M3 12h10 M3 12V3 M5 9l2 1 M11 4l2-1",
    favoriteEffects: "M8 3l1.5 3 3.5.5-2.5 2.4.6 3.4L8 11l-3.1 1.9.6-3.4L3 6.5 6.5 6z",
    copyEffects: "M5 5h7v8H5z M3 3h7",
    pasteEffects: "M4 5h8v8H4z M6 3h4 M6 8h4",
    copySelectedEffects: "M4 4h8v8H4z M6 6h4 M3 3h5",
    pasteSelectedEffects: "M4 5h8v8H4z M6 3h4 M6 8h4 M7 11h2",
    removeEffects: "M4 4l8 8 M12 4l-8 8",
    fixLag: "M4 8a4 4 0 0 1 7-3l1 1 M12 4v4H8 M12 8a4 4 0 0 1-7 3l-1-1 M4 12V8h4",
    copyProjectItems: "M4 5h5l1 2h3v6H4z M6 3h5l1 2 M7 10h5",
    pasteProjectItems: "M4 4h8v8H4z M6 2h4 M7 8h4 M8 11l2-2 2 2",
    favoriteVisuals: "M3 5h10v7H3z M5 10l2-2 2 2 1-1 2 2",
    autoBeat: "M6 12V4l6-1v7 M6 12a2 2 0 1 1-2-2 2 2 0 0 1 2 2z M12 10a2 2 0 1 1-2-2",
    searchMusic: "M7 11a4 4 0 1 1 3-1l3 3 M6 7h4",
    importSoundDetect: "M3 5h5l1 2h4v6H3z M6 11V8l4 2-4 2z",
    clearMediaFiles: "M4 5h10M6 5l1-2h4l1 2M6 7v7M10 7v7M4 7h10M5 14h8",
    bgRemove: "M3 5h10v7H3z M5 10l2-2 2 2 1-1 2 2 M12 3l1 2 2 1-2 1-1 2-1-2-2-1 2-1z",
    compSettings: "M8 5a3 3 0 1 1 0 6 3 3 0 0 1 0-6z M8 2v2 M8 12v2 M2 8h2 M12 8h2 M3.8 3.8l1.4 1.4 M10.8 10.8l1.4 1.4 M12.2 3.8l-1.4 1.4 M5.2 10.8l-1.4 1.4",
    sessionTracker: "M8 3a5 5 0 1 1 0 10 5 5 0 0 1 0-10z M8 6v3l2 2 M6 1h4",
    buttonSettings: "M3 5h10 M3 8h10 M3 11h10 M5 4v2 M10 7v2 M7 10v2",
    checkUpdates: "M4 8a4 4 0 0 1 7-3l1 1 M12 4v4H8 M12 8a4 4 0 0 1-7 3l-1-1 M4 12V8h4",
    watchGuide: "M8 3a5 5 0 1 1 0 10 5 5 0 0 1 0-10z M6.5 6.7A1.8 1.8 0 1 1 9.2 8c-.8.5-1.2 1-1.2 2 M8 12v.1",
    duplicate: "M5 5h7v7H5z M3 3h7v2",
    resetTransform: "M4 5a5 5 0 1 1 1 7 M4 5h4 M4 5v4",
    resetAnchor: "M8 3v10 M3 8h10 M6 8a2 2 0 1 0 4 0 2 2 0 0 0-4 0z",
    quitAE: "M8 3v5 M5 5a5 5 0 1 0 6 0",
    "openUrl:telegram": "M3 8l10-4-2 9-3-3-2 2z",
    "openUrl:donate": "M8 3v10 M5 5h4.5a1.5 1.5 0 0 1 0 3H6 M6 8h4a1.5 1.5 0 0 1 0 3H5",
    "openUrl:iftiano": "M4 4h8v8H4z M6 10l4-4",
    "openUrl:wizard": "M4 4h8v8H4z M6 10l4-4",
    "openUrl:discordWizard": "M5 6c2-1 4-1 6 0l.5 5c-2 1-5 1-7 0z M7 9h.1 M10 9h.1 M4 5c1-1 2-1 3-1 M12 5c-1-1-2-1-3-1",
    "openUrl:help": "M8 12v.1 M6 6a2 2 0 1 1 3 1.7c-.8.5-1 1-1 2",
    "openUrl:website": "M3 8a5 5 0 1 0 10 0 5 5 0 0 0-10 0z M3 8h10 M8 3a7 7 0 0 1 0 10 M8 3a7 7 0 0 0 0 10",
    sfxSound: "M3 5h5l2 2h3v7H3z M6 12V8l4 2-4 2z",
    updateVersion: "M4 8a4 4 0 0 1 7-3l1 1 M12 4v4H8 M12 8a4 4 0 0 1-7 3l-1-1 M4 12V8h4"
  };

  var iconSvg = {
    quickRender444: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v11M8 10l4 4 4-4M5 20h14"/><text x="12" y="8" text-anchor="middle">444</text></svg>',
    quickRender4444: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v11M8 10l4 4 4-4M5 20h14"/><text x="12" y="8" text-anchor="middle">4444</text></svg>',
    "openUrl:telegram": '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 4L3 11l6 2 2 6 10-15zM9 13l8-6"/></svg>',
    "openUrl:donate": '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v18M8 6h6a3 3 0 0 1 0 6H9h6a3 3 0 0 1 0 6H8"/></svg>',
    "openUrl:iftiano": '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4v11a4 4 0 1 1-4-4M9 4c2 4 5 5 8 5"/></svg>',
    "openUrl:wizard": '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4v11a4 4 0 1 1-4-4M9 4c2 4 5 5 8 5"/></svg>',
    "openUrl:discordWizard": '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.3 4.4A18.8 18.8 0 0 0 15.7 3l-.2.4c1.7.5 2.5 1.1 3.3 1.8-1.4-.7-2.8-1-4.2-1.2a13 13 0 0 0-5.2 0C8 4.2 6.6 4.5 5.2 5.2c.8-.7 1.8-1.3 3.3-1.8L8.3 3a18.8 18.8 0 0 0-4.6 1.4C.8 8.8.1 13 .5 17.1A18.6 18.6 0 0 0 6.1 20l1.2-1.6c-.7-.3-1.3-.6-1.9-1.1.2.1.3.2.5.3 3.7 1.7 7.8 1.7 12 0 .2-.1.4-.2.5-.3-.6.5-1.2.8-1.9 1.1l1.2 1.6a18.6 18.6 0 0 0 5.6-2.9c.5-4.8-.8-8.9-3-12.7ZM8.3 14.7c-1.1 0-2-1-2-2.1 0-1.2.9-2.1 2-2.1s2 .9 2 2.1c0 1.1-.9 2.1-2 2.1Zm7.4 0c-1.1 0-2-1-2-2.1 0-1.2.9-2.1 2-2.1s2 .9 2 2.1c0 1.1-.9 2.1-2 2.1Z"/></svg>',
    "openUrl:help": '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 18v.1M9.5 9a2.7 2.7 0 1 1 4.2 2.2c-1.1.7-1.7 1.3-1.7 2.8M4 12a8 8 0 1 0 16 0 8 8 0 0 0-16 0z"/></svg>',
    "openUrl:website": '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a8 8 0 1 0 16 0 8 8 0 0 0-16 0zM4 12h16M12 4a12 12 0 0 1 0 16M12 4a12 12 0 0 0 0 16"/></svg>',
    buttonSettings: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16M8 5v4M15 10v4M11 15v4"/></svg>',
    searchMusic: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 18V5l9-2v12M10 18a3 3 0 1 1-3-3 3 3 0 0 1 3 3zM19 15a3 3 0 1 1-3-3 3 3 0 0 1 3 3z"/></svg>',
    sfxSound: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h6l2 2h10v10H3zM7 15V9l5 3-5 3z"/></svg>',
    stretchKeyframesToLayer: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16M7 8l-4 4 4 4M17 8l4 4-4 4M10 6v12M14 6v12"/></svg>',
    updateVersion: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a8 8 0 0 1 13-6l2 2M19 4v4h-4M20 12a8 8 0 0 1-13 6l-2-2M5 20v-4h4"/></svg>',
    downloadMedia: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v11M8 10l4 4 4-4M5 20h14M4 5h5M15 5h5"/></svg>',
    vocalRemover: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12v-2a4 4 0 0 1 8 0v2M8 16V6M3 16c3 3 7 3 10 0M16 6l5 5M21 6l-5 5M17 16h4"/></svg>'
  };

  function tabExists(id) {
    for (var i = 0; i < tabs.length; i++) {
      if (tabs[i].id === id) return true;
    }
    return false;
  }

  function iconFor(id) {
    if (iconSvg[id]) return iconSvg[id];
    var path = iconPaths[id] || "M4 4h8v8H4z";
    return '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="' + path + '"/></svg>';
  }

  var guideTabText = {
    home: "Start here for the panel overview, creator link, and quick summaries of every workspace.",
    flow: "Use this full-panel graph editor to build easing curves, save presets, and apply them to selected keyframes.",
    layer: "Layer tools handle the daily edit work: pre-comps, reverse presets, text animation, helper layers, and timeline cleanup.",
    render: "Render and project tools export frames or ProRes files, clean unused items, and move project pieces between AEPs.",
    align: "Alignment tools place layers in the comp, fit media to the frame, split clips, and sync layers to markers.",
    effects: "Effect tools store favorites, copy/paste effect stacks, remove effects, and purge laggy cache state.",
    media: "Media tools manage visual favorites, beat/audio helpers, downloads, vocal splitting, and background removal.",
    session: "Session tracks work time and button usage so editors can review today, month, year, and daily history.",
    more: "More holds panel settings, update checks, reset utilities, links, and the replay guide button."
  };

  var guideCommandText = {
    quickReverse: "Open reverse FFX choices and apply a fast reverse/remap setup to selected layers.",
    precompSelected: "Pre-compose each selected layer separately so every clip gets its own clean nested comp.",
    precompAll: "Pre-compose the whole selection into one comp when the edit needs a single nested group.",
    motionTilesPreset: "Apply a Motion Tile style edge extension for shakes, zooms, and edits without black borders.",
    textAnimation: "Open animated text previews. Pick a preset, then import it with glow or without glow.",
    motionBlur: "Enable motion blur on selected layers and the comp switch for smoother movement.",
    interpolate: "Create an interpolated higher-frame-rate video from selected footage, then import the result if chosen.",
    addNull: "Add a null controller to the active comp for parenting, tracking, or expression control.",
    addSolid: "Open solid settings for name, size, and color, then create the solid layer.",
    addAdjustment: "Add an adjustment layer above the current selection for effects that affect layers below.",
    addCamera: "Create a 3D camera in the active comp for depth moves and camera animation.",
    sequenceLayers: "Offset selected layers in order so they play one after another on the timeline.",
    renameTexts: "Find text layers and batch replace their source text in one pass.",
    stretchKeyframesToLayer: "Stretch all selected-layer keyframes to the layer in/out points.",
    alignStart: "Move selected layers so their in-points line up at the same timeline time.",
    alignEnd: "Move selected layers so their out-points line up together.",

    quickRender444: "Render the active comp as Apple ProRes 444 for high-quality RGB exports.",
    quickRender4444: "Render the active comp as Apple ProRes 4444 when alpha transparency is needed.",
    renderFrame: "Export the current comp frame as a still image.",
    sceneEditDetection: "Run scene edit detection to split or mark cuts in selected footage.",
    organizeFiles: "Organize project items and folders so the Project panel is easier to scan.",
    deleteUnusedComps: "Delete comps that are not used elsewhere while keeping active, selected, and render-queue comps.",
    deleteUnusedMedia: "Delete footage and media items that are not used by any comp.",
    srtCaptions: "Create subtitle layers from selected audio using the local speech workflow.",
    copyProjectItems: "Save selected Project panel folders or pre-comps into a transfer AEP.",
    pasteProjectItems: "Paste the last transferred Project items into the current After Effects project.",

    "align:topLeft": "Move selected layers to the comp's top-left corner.",
    "align:top": "Center selected layers along the comp top edge.",
    "align:topRight": "Move selected layers to the comp's top-right corner.",
    "align:left": "Center selected layers along the comp left edge.",
    "align:center": "Place selected layers exactly in the comp center.",
    "align:right": "Center selected layers along the comp right edge.",
    "align:bottomLeft": "Move selected layers to the comp's bottom-left corner.",
    "align:bottom": "Center selected layers along the comp bottom edge.",
    "align:bottomRight": "Move selected layers to the comp's bottom-right corner.",
    "fit:comp": "Scale selected layers until they fill the full comp frame.",
    "fit:width": "Scale selected layers to match the comp width while keeping aspect ratio.",
    "fit:height": "Scale selected layers to match the comp height while keeping aspect ratio.",
    quickSplit: "Split the selected layer at the current time for fast edit cuts.",
    alignToMarkers: "Line selected layers up with timeline markers for beat or cue-based timing.",

    favoriteEffects: "Open saved and pinned effects or FFX presets, then apply them to selected layers.",
    copyEffects: "Copy every effect from the selected source layer.",
    pasteEffects: "Paste the copied full effect stack onto selected layers.",
    copySelectedEffects: "Copy only selected effects instead of the whole layer effect stack.",
    pasteSelectedEffects: "Paste the copied selected effects onto the chosen layers.",
    removeEffects: "Remove effects from selected layers to clean the stack quickly.",
    fixLag: "Purge RAM and empty disk cache when After Effects starts feeling slow.",

    favoriteVisuals: "Open saved visual files, pin favorites, and import the selected assets.",
    autoBeat: "Generate beat markers from audio so edits can snap to music energy.",
    searchMusic: "Search online for music from inside the panel.",
    sfxSound: "Browse SFX folders, preview sounds, and import the selected sound into After Effects.",
    importSoundDetect: "Import audio or video and identify the song from a clean sample.",
    downloadMedia: "Download video or audio media into the panel's media folder.",
    vocalRemover: "Separate vocals and instrumental audio, then import the result back into AE.",
    clearMediaFiles: "Review downloaded media storage and delete selected files.",
    bgRemove: "Remove a selected layer's background with the local background remover workflow.",

    compSettings: "Open composition settings helpers for preview or pixel-related defaults.",
    buttonSettings: "Choose which command buttons stay visible in the panel.",
    updateVersion: "Check for the newest WF V3 update even if this version was skipped before.",
    checkUpdates: "Check the configured update endpoint for a newer WF V3 release.",
    watchGuide: "Replay this button-by-button guide any time after the first run.",
    duplicate: "Duplicate selected layers or project items using the panel shortcut.",
    resetTransform: "Reset transform values on selected layers back to clean defaults.",
    resetAnchor: "Reset or center the anchor point on selected layers.",
    quitAE: "Quit After Effects from the panel after confirmation.",
    "openUrl:telegram": "Open the Telegram contact link for support or creator contact.",
    "openUrl:donate": "Open the donation link for supporting the creator.",
    "openUrl:iftiano": "Open the Mighty Iftiano creator link.",
    "openUrl:wizard": "Open the Wizardftbl link.",
    "openUrl:discordWizard": "Open the Wizardftbl Discord profile link.",
    "openUrl:help": "Open the terms/help link."
  };

  function guideAttr(value) {
    return String(value || "").replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  }

  function guideButtonSelector(id) {
    return 'button[data-id="' + guideAttr(id) + '"]';
  }

  function guideStep(selector, title, text, tab, accent) {
    return {
      selector: selector,
      title: title,
      text: text,
      tab: tab || "",
      accent: accent || "amber"
    };
  }

  function buildGuideSteps() {
    var steps = [];
    var tabById = {};
    for (var i = 0; i < tabs.length; i++) tabById[tabs[i].id] = tabs[i];

    steps.push(guideStep(".logo-row", "WF V3 Panel", "This tour points at every tab and command button, then saves progress so it does not auto-open again.", "", "cyan"));
    steps.push(guideStep("#searchInput", "Search", "Type here to filter commands across the panel when you know the tool name.", "", "cyan"));
    steps.push(guideStep("#clearSearchBtn", "Clear Search", "Clear the search field and return to the current tab's full button list.", "", "cyan"));
    steps.push(guideStep("#uiLanguageSelect", "Panel Language", "Change the panel language without changing After Effects itself.", "", "cyan"));
    steps.push(guideStep("#soundToggleBtn", "Click Sound", "Toggle the panel click sound on or off.", "", "cyan"));
    steps.push(guideStep("#settingsBtn", "Button Settings", "Open the button visibility settings from the header.", "", "cyan"));

    for (var tIndex = 0; tIndex < tabs.length; tIndex++) {
      var tab = tabs[tIndex];
      steps.push(guideStep('[data-guide-tab="' + guideAttr(tab.id) + '"]', tab.label + " Tab", guideTabText[tab.id] || "", tab.id, "cyan"));
      if (tab.id === "home") {
        steps.push(guideStep(".home-hero", "Home Overview", "The home page is a visual overview of WF V3 and the main feature groups.", "home", "cyan"));
        steps.push(guideStep("#homeWebsite", "Creator Website", "Open wizardftbl.com from the panel.", "home", "cyan"));
        steps.push(guideStep(".home-guide", "Feature Cards", "These cards summarize what each tab is made for before you start using the tools.", "home", "cyan"));
      } else if (tab.id === "flow") {
        addFlowGuideSteps(steps);
      } else if (tab.id === "session") {
        addSessionGuideSteps(steps);
      } else {
        addCommandGuideSteps(steps, tab.id);
      }
    }
    return steps;
  }

  function addCommandGuideSteps(steps, tabId) {
    for (var i = 0; i < commands.length; i++) {
      var cmd = commands[i];
      if (cmd.tab !== tabId) continue;
      steps.push(guideStep(guideButtonSelector(cmd.id), cmd.label, guideCommandText[cmd.id] || ("Run " + cmd.label + "."), tabId, cmd.accent));
    }
  }

  function addFlowGuideSteps(steps) {
    steps.push(guideStep("#flowValues", "Bezier Values", "Edit the curve numerically as x1, y1, x2, y2 for exact easing.", "flow", "cyan"));
    steps.push(guideStep("#flowSave", "Save Preset", "Save the current curve so it can be reused later.", "flow", "cyan"));
    steps.push(guideStep("#flowApply", "Apply Flow", "Apply the current curve to selected keyframes in After Effects.", "flow", "cyan"));
    steps.push(guideStep("#flowGraphSvg", "Flow Graph", "Drag the handles to shape the easing curve visually.", "flow", "amber"));
    steps.push(guideStep("#flowP1", "First Handle", "Control how the animation leaves the first keyframe.", "flow", "amber"));
    steps.push(guideStep("#flowP2", "Second Handle", "Control how the animation arrives at the second keyframe.", "flow", "amber"));
    steps.push(guideStep("#flowCopyGraph", "Copy Graph", "Read the selected AE keyframes and copy their current graph into this editor.", "flow", "cyan"));
    steps.push(guideStep("#flowPasteGraph", "Paste Graph", "Paste the current graph back to selected keyframes.", "flow", "cyan"));
    steps.push(guideStep(".flow-preset", "Flow Presets", "Pick a built-in or saved curve preset before applying it.", "flow", "cyan"));
    steps.push(guideStep("#flowDeletePreset", "Delete Saved Preset", "Remove the currently selected saved preset. Built-in presets stay available.", "flow", "danger"));
  }

  function addSessionGuideSteps(steps) {
    steps.push(guideStep("#sessionClock", "Today Timer", "Shows the tracked work time for the current day.", "session", "cyan"));
    steps.push(guideStep("#sessionStats", "Usage Stats", "Compare work time and command usage across today, month, year, and previous periods.", "session", "cyan"));
    steps.push(guideStep(".session-day.today", "Calendar Day", "Select a day to inspect saved session time and command uses for that date.", "session", "cyan"));
    steps.push(guideStep("#sessionResetToday", "Reset Today", "Clear today's saved session time after confirmation.", "session", "danger"));
  }

  function startGuide(manual) {
    closeWarnings();
    closeModal();
    if (searchInput && searchInput.value) searchInput.value = "";
    guideState.active = true;
    guideState.index = 0;
    guideState.direction = 1;
    guideState.previousTab = activeTab;
    guideState.steps = buildGuideSteps();
    ensureGuideOverlay();
    showGuideStep(0, 1);
  }

  function maybeStartGuide() {
    var seen = "";
    try { seen = localStorage.getItem(guideSeenKey) || ""; } catch (ignoreGuideSeenRead) {}
    if (seen === "1") return;
    setTimeout(function () {
      if (!guideState.active) startGuide(false);
    }, 850);
  }

  function finishGuide(skipped) {
    try { localStorage.setItem(guideSeenKey, "1"); } catch (ignoreGuideSeenWrite) {}
    closeGuideOverlay();
    toast(skipped ? "Guide skipped. Replay it from More > Watch Guide." : "Guide complete. Replay it from More > Watch Guide.");
  }

  function closeGuideOverlay() {
    guideState.active = false;
    guideState.rendering = false;
    clearTimeout(guideRenderTimer);
    clearTimeout(guideDrawTimer);
    if (guideOverlay) {
      guideOverlay.className = "guide-overlay hidden";
      guideOverlay.innerHTML = "";
    }
  }

  function ensureGuideOverlay() {
    if (!guideOverlay) {
      guideOverlay = document.createElement("div");
      guideOverlay.className = "guide-overlay hidden";
      document.body.appendChild(guideOverlay);
      window.addEventListener("resize", scheduleGuideGeometry);
      if (grid && grid.addEventListener) grid.addEventListener("scroll", scheduleGuideGeometry);
    }
  }

  function setGuideActionsDisabled(disabled) {
    if (!guideOverlay) return;
    var buttons = guideOverlay.querySelectorAll(".guide-actions button");
    for (var i = 0; i < buttons.length; i++) {
      if (disabled) buttons[i].setAttribute("disabled", "disabled");
      else if (!buttons[i].className || buttons[i].className.indexOf("guide-prev") === -1 || guideState.index > 0) buttons[i].removeAttribute("disabled");
    }
  }

  function prepareGuideStep(step) {
    if (!step) return;
    if (step.tab && activeTab !== step.tab) {
      activeTab = step.tab;
      try { localStorage.setItem(tabKey, activeTab); } catch (ignoreGuideTabStore) {}
      animateGridNext = false;
      renderTabs();
      renderButtons();
    }
  }

  function showGuideStep(index, direction) {
    if (!guideState.active) return;
    if (!guideState.steps.length) {
      finishGuide(false);
      return;
    }
    if (index < 0) index = 0;
    if (index >= guideState.steps.length) {
      finishGuide(false);
      return;
    }
    guideState.index = index;
    guideState.direction = direction || 1;
    guideState.rendering = true;
    guideState.token++;
    setGuideActionsDisabled(true);
    clearTimeout(guideRenderTimer);
    clearTimeout(guideDrawTimer);
    var token = guideState.token;
    prepareGuideStep(guideState.steps[index]);
    guideRenderTimer = setTimeout(function () { renderGuideStep(token); }, 100);
  }

  function renderGuideStep(token) {
    if (!guideState.active || token !== guideState.token) return;
    var step = guideState.steps[guideState.index];
    var target = findGuideTarget(step);
    if (!target) {
      skipMissingGuideTarget();
      return;
    }
    try {
      var scrollTarget = target.scrollIntoView ? target : (target.ownerSVGElement || target);
      if (scrollTarget && scrollTarget.scrollIntoView) scrollTarget.scrollIntoView({ block: "center", inline: "center" });
    } catch (ignoreGuideScroll) {
      try { target.scrollIntoView(false); } catch (ignoreGuideScrollFallback) {}
    }
    guideDrawTimer = setTimeout(function () {
      if (!guideState.active || token !== guideState.token) return;
      target = findGuideTarget(step);
      if (!target) {
        skipMissingGuideTarget();
        return;
      }
      guideState.rendering = false;
      drawGuideOverlay(step, target);
    }, 90);
  }

  function findGuideTarget(step) {
    if (!step || !step.selector) return null;
    var el = null;
    try { el = document.querySelector(step.selector); } catch (ignoreGuideSelector) { el = null; }
    if (!el && step.selector === ".session-day.today") {
      try { el = document.querySelector("[data-session-day]"); } catch (ignoreSessionFallback) { el = null; }
    }
    if (!el) return null;
    var rect = el.getBoundingClientRect ? el.getBoundingClientRect() : null;
    if (!rect || rect.width <= 0 || rect.height <= 0) return null;
    return el;
  }

  function skipMissingGuideTarget() {
    var next = guideState.index + (guideState.direction < 0 ? -1 : 1);
    if (next < 0) next = 0;
    if (next >= guideState.steps.length) {
      finishGuide(false);
      return;
    }
    if (next === guideState.index) {
      finishGuide(true);
      return;
    }
    showGuideStep(next, guideState.direction);
  }

  function drawGuideOverlay(step, target) {
    var total = guideState.steps.length;
    var isLast = guideState.index >= total - 1;
    var accent = guideAccentColor(step.accent);
    var title = step.title || "Guide";
    var text = step.text || "";
    var backLabel = "Back";
    var skipLabel = "Skip Guide";
    var nextLabel = isLast ? "Done" : "Next";
    guideOverlay.innerHTML =
      '<div class="guide-focus"></div>' +
      '<section class="guide-callout" role="dialog" aria-live="polite">' +
        '<div class="guide-kicker"><span data-i18n-source="Guide">' + esc(t("Guide")) + '</span> ' + esc(String(guideState.index + 1)) + ' / ' + esc(String(total)) + '</div>' +
        '<h2 data-i18n-source="' + esc(title) + '">' + esc(t(title)) + '</h2>' +
        '<p data-i18n-source="' + esc(text) + '">' + esc(t(text)) + '</p>' +
        '<div class="guide-actions">' +
          '<button class="mini-btn guide-prev" type="button" data-i18n-source="' + esc(backLabel) + '"' + (guideState.index <= 0 ? ' disabled' : '') + '>' + esc(t(backLabel)) + '</button>' +
          '<button class="mini-btn" type="button" data-guide-action="skip" data-i18n-source="' + esc(skipLabel) + '">' + esc(t(skipLabel)) + '</button>' +
          '<button class="mini-btn primary" type="button" data-guide-action="next" data-i18n-source="' + esc(nextLabel) + '">' + esc(t(nextLabel)) + '</button>' +
        '</div>' +
      '</section>';
    guideOverlay.className = "guide-overlay";
    guideOverlay.style.setProperty("--guide-accent", accent);
    guideOverlay.onclick = function (ev) {
      var action = ev.target && ev.target.getAttribute ? ev.target.getAttribute("data-guide-action") : "";
      if (action === "skip") finishGuide(true);
      if (action === "next" && !guideState.rendering) showGuideStep(guideState.index + 1, 1);
    };
    var prev = guideOverlay.querySelector(".guide-prev");
    if (prev) prev.onclick = function () {
      if (!guideState.rendering) showGuideStep(guideState.index - 1, -1);
    };
    translateStaticText(guideOverlay);
    updateGuideGeometry(target);
  }

  function updateGuideGeometry(target) {
    if (!guideState.active || !guideOverlay) return;
    target = target || findGuideTarget(guideState.steps[guideState.index]);
    if (!target) return;
    var rect = target.getBoundingClientRect();
    var pad = 6;
    var winW = Math.max(1, window.innerWidth || document.documentElement.clientWidth || 1);
    var winH = Math.max(1, window.innerHeight || document.documentElement.clientHeight || 1);
    var focus = guideOverlay.querySelector(".guide-focus");
    var callout = guideOverlay.querySelector(".guide-callout");
    if (!focus || !callout) return;

    var left = Math.max(4, rect.left - pad);
    var top = Math.max(4, rect.top - pad);
    var width = Math.min(winW - left - 4, rect.width + pad * 2);
    var height = Math.min(winH - top - 4, rect.height + pad * 2);
    focus.style.left = left + "px";
    focus.style.top = top + "px";
    focus.style.width = width + "px";
    focus.style.height = height + "px";

    var calloutWidth = Math.min(288, Math.max(220, winW - 20));
    callout.style.width = calloutWidth + "px";
    var targetCenterX = left + width / 2;
    var targetCenterY = top + height / 2;
    var calloutLeft = Math.max(10, Math.min(winW - calloutWidth - 10, targetCenterX - calloutWidth / 2));
    var calloutGap = Math.max(74, Math.min(116, winH * 0.16));
    var calloutEstimate = 128;
    var calloutTop = top + height + calloutGap;
    var place = "below";
    if (calloutTop + calloutEstimate > winH && top > calloutEstimate + calloutGap + 10) {
      place = "above";
      calloutTop = top - calloutEstimate - calloutGap;
    }
    if (calloutTop < 10) calloutTop = 10;
    if (calloutTop + calloutEstimate > winH) calloutTop = Math.max(10, winH - calloutEstimate - 10);
    callout.style.left = calloutLeft + "px";
    callout.style.top = calloutTop + "px";

  }

  function guideClamp(value, min, max) {
    if (max < min) return (min + max) / 2;
    return Math.max(min, Math.min(max, value));
  }

  function guideArrowAnchors(calloutRect, target) {
    var targetRight = target.left + target.width;
    var targetBottom = target.top + target.height;
    var calloutCenterX = calloutRect.left + calloutRect.width / 2;
    var calloutCenterY = calloutRect.top + calloutRect.height / 2;
    var pad = 10;

    if (calloutRect.bottom <= target.top) {
      return {
        sourceX: guideClamp(calloutCenterX, target.left + pad, targetRight - pad),
        sourceY: calloutRect.bottom + 10,
        tipX: guideClamp(calloutCenterX, target.left + pad, targetRight - pad),
        tipY: target.top - 14
      };
    }
    if (calloutRect.top >= targetBottom) {
      return {
        sourceX: guideClamp(calloutCenterX, target.left + pad, targetRight - pad),
        sourceY: calloutRect.top - 10,
        tipX: guideClamp(calloutCenterX, target.left + pad, targetRight - pad),
        tipY: targetBottom + 14
      };
    }
    if (calloutRect.right <= target.left) {
      return {
        sourceX: calloutRect.right + 10,
        sourceY: guideClamp(calloutCenterY, target.top + pad, targetBottom - pad),
        tipX: target.left - 14,
        tipY: guideClamp(calloutCenterY, target.top + pad, targetBottom - pad)
      };
    }
    if (calloutRect.left >= targetRight) {
      return {
        sourceX: calloutRect.left - 10,
        sourceY: guideClamp(calloutCenterY, target.top + pad, targetBottom - pad),
        tipX: targetRight + 14,
        tipY: guideClamp(calloutCenterY, target.top + pad, targetBottom - pad)
      };
    }

    var targetCenterX = target.left + target.width / 2;
    var targetCenterY = target.top + target.height / 2;
    if (Math.abs(calloutCenterY - targetCenterY) >= Math.abs(calloutCenterX - targetCenterX)) {
      if (calloutCenterY < targetCenterY) {
        return {
          sourceX: guideClamp(calloutCenterX, target.left + pad, targetRight - pad),
          sourceY: calloutRect.bottom + 10,
          tipX: guideClamp(calloutCenterX, target.left + pad, targetRight - pad),
          tipY: target.top - 14
        };
      }
      return {
        sourceX: guideClamp(calloutCenterX, target.left + pad, targetRight - pad),
        sourceY: calloutRect.top - 10,
        tipX: guideClamp(calloutCenterX, target.left + pad, targetRight - pad),
        tipY: targetBottom + 14
      };
    }
    if (calloutCenterX < targetCenterX) {
      return {
        sourceX: calloutRect.right + 10,
        sourceY: guideClamp(calloutCenterY, target.top + pad, targetBottom - pad),
        tipX: target.left - 14,
        tipY: guideClamp(calloutCenterY, target.top + pad, targetBottom - pad)
      };
    }
    return {
      sourceX: calloutRect.left - 10,
      sourceY: guideClamp(calloutCenterY, target.top + pad, targetBottom - pad),
      tipX: targetRight + 14,
      tipY: guideClamp(calloutCenterY, target.top + pad, targetBottom - pad)
    };
  }

  function guideCurvedArrow(sourceX, sourceY, tipX, tipY, winW, winH) {
    var dx = tipX - sourceX;
    var dy = tipY - sourceY;
    var len = Math.sqrt(dx * dx + dy * dy);
    if (len < 1) {
      dx = 0;
      dy = 1;
      len = 1;
    }
    var ux = dx / len;
    var uy = dy / len;
    var px = -uy;
    var py = ux;
    var scale = Math.max(0.62, Math.min(1, len / 150));
    var headLen = Math.max(30, Math.min(82, len * 0.34, Math.min(winW, winH) * 0.12 * scale));
    if (headLen > len * 0.54) headLen = Math.max(20, len * 0.54);
    var headHalf = Math.max(22, Math.min(54, headLen * 0.72));
    var bodyHalf = Math.max(9, Math.min(28, len * 0.12 * scale));
    var tailHalf = Math.max(5, Math.min(17, bodyHalf * 0.64));
    var neckX = tipX - ux * headLen;
    var neckY = tipY - uy * headLen;
    var midX = (sourceX + neckX) / 2;
    var midY = (sourceY + neckY) / 2;
    var bendSign = Math.abs(dx) < 12 ? -1 : (tipX < sourceX ? -1 : 1);
    var bend = Math.max(18, Math.min(96, len * 0.34));
    var controlX = midX + px * bend * bendSign;
    var controlY = midY + py * bend * bendSign;
    var tailLeft = [sourceX - px * tailHalf, sourceY - py * tailHalf];
    var tailRight = [sourceX + px * tailHalf, sourceY + py * tailHalf];
    var neckLeft = [neckX - px * bodyHalf, neckY - py * bodyHalf];
    var neckRight = [neckX + px * bodyHalf, neckY + py * bodyHalf];
    var headLeft = [neckX - px * headHalf, neckY - py * headHalf];
    var headRight = [neckX + px * headHalf, neckY + py * headHalf];
    var controlLeft = [controlX - px * bodyHalf, controlY - py * bodyHalf];
    var controlRight = [controlX + px * bodyHalf, controlY + py * bodyHalf];
    var points = [
      tailLeft,
      controlLeft,
      neckLeft,
      headLeft,
      [tipX, tipY],
      headRight,
      neckRight,
      controlRight,
      tailRight
    ];
    for (var i = 0; i < points.length; i++) {
      points[i][0] = roundGuideNumber(points[i][0]);
      points[i][1] = roundGuideNumber(points[i][1]);
    }
    return {
      path: "M" + points[0][0] + " " + points[0][1] +
        " Q" + points[1][0] + " " + points[1][1] + " " + points[2][0] + " " + points[2][1] +
        " L" + points[3][0] + " " + points[3][1] +
        " L" + points[4][0] + " " + points[4][1] +
        " L" + points[5][0] + " " + points[5][1] +
        " L" + points[6][0] + " " + points[6][1] +
        " Q" + points[7][0] + " " + points[7][1] + " " + points[8][0] + " " + points[8][1] +
        " Z"
    };
  }

  function roundGuideNumber(value) {
    return Math.round(value * 10) / 10;
  }

  function scheduleGuideGeometry() {
    if (!guideState.active) return;
    clearTimeout(guideState.resizeTimer);
    guideState.resizeTimer = setTimeout(function () { updateGuideGeometry(); }, 60);
  }

  function guideAccentColor(accent) {
    if (accent === "danger") return accents.danger;
    if (accent === "cyan") return accents.cyan;
    if (accent === "green") return accents.green;
    if (accent === "pink") return accents.pink;
    if (accent === "violet") return accents.violet;
    return accents.amber;
  }

  function quote(s) {
    return JSON.stringify(String(s));
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function flagCountryCode(flag) {
    var parts = String(flag || "").match(/\uD83C[\uDDE6-\uDDFF]/g);
    if (!parts || parts.length < 2) return "";
    var first = parts[0].charCodeAt(1) - 0xDDE6;
    var second = parts[1].charCodeAt(1) - 0xDDE6;
    if (first < 0 || first > 25 || second < 0 || second > 25) return "";
    return String.fromCharCode(97 + first, 97 + second);
  }

  function languageFlagCode(lang) {
    var code = String(lang && lang.code || "").toLowerCase();
    var parts = code.split("-");
    if (parts.length > 1 && parts[1]) return parts[1];
    var map = {
      en: "world", ar: "sa", bn: "bd", es: "es", fr: "fr", de: "de", pt: "pt",
      hi: "in", ur: "pk", ja: "jp", ko: "kr", zh: "cn", ru: "ru", it: "it",
      nl: "nl", tr: "tr", id: "id", ms: "my", th: "th", vi: "vn", fa: "ir",
      he: "il", pl: "pl", uk: "ua", sv: "se", no: "no", da: "dk", fi: "fi",
      el: "gr", ro: "ro", cs: "cz", hu: "hu", bg: "bg", hr: "hr", sr: "rs",
      sk: "sk", sl: "si", lt: "lt", lv: "lv", et: "ee", ca: "es", af: "za",
      sq: "al", am: "et", hy: "am", as: "in", az: "az", eu: "es", be: "by",
      bs: "ba", my: "mm", ceb: "ph", ny: "mw", co: "fr", eo: "world",
      fil: "ph", gl: "es", ka: "ge", gu: "in", ht: "ht", ha: "ng", ig: "ng",
      ga: "ie", jv: "id", kn: "in", kk: "kz", km: "kh", ku: "tr", ky: "kg",
      lo: "la", la: "va", mk: "mk", mg: "mg", ml: "in", mt: "mt", mi: "nz",
      mr: "in", mn: "mn", ne: "np", or: "in", ps: "af", pa: "in", si: "lk",
      so: "so", sw: "tz", ta: "in", te: "in", tl: "ph", uz: "uz", xh: "za",
      yi: "il", yo: "ng", zu: "za", aa: "dj", ab: "ge", ace: "id", ach: "ug",
      ak: "gh", av: "ru", ay: "bo", ba: "ru", bi: "vu", bho: "in", br: "fr",
      ch: "gu", chr: "us", crs: "sc", cv: "ru", cy: "gb", dv: "mv", dz: "bt",
      ee: "gh", fj: "fj", fo: "fo", ff: "sn", fy: "nl", gd: "gb", gn: "py",
      gom: "in", gv: "im", haw: "us", hmn: "world", iba: "my", iu: "ca",
      is: "is", kl: "gl", kri: "sl", lg: "ug", lb: "lu", ln: "cd", lu: "cd",
      mfe: "mu", nd: "zw", nso: "za", om: "et", qu: "pe", rn: "bi", rw: "rw",
      sa: "in", sd: "pk", sm: "ws", sn: "zw", st: "ls", su: "id", tg: "tj",
      ti: "er", tk: "tm", tn: "bw", ts: "za", tt: "ru", tw: "gh", ug: "cn",
      ve: "za", wo: "sn", za: "cn"
    };
    return map[code] || (code.length === 2 ? code : "world");
  }

  function flagHtml(lang) {
    var code = languageFlagCode(lang);
    if (code === "world") {
      return '<span class="flag-globe" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3.8 12h16.4M12 3c2.3 2.4 3.5 5.4 3.5 9s-1.2 6.6-3.5 9M12 3c-2.3 2.4-3.5 5.4-3.5 9s1.2 6.6 3.5 9"/></svg></span>';
    }
    return '<img class="flag-img" src="assets/flags/' + esc(code) + '.png" alt="">';
  }

  var currentLanguage = "en";
  var languageOptions = [
    { code: "en", label: "English (Worldwide)", flag: "🌐" },
    { code: "ar", label: "Arabic", flag: "🇸🇦" },
    { code: "bn", label: "Bangla", flag: "🇧🇩" },
    { code: "es", label: "Spanish", flag: "🇪🇸" },
    { code: "fr", label: "French", flag: "🇫🇷" },
    { code: "de", label: "German", flag: "🇩🇪" },
    { code: "pt", label: "Portuguese", flag: "🇵🇹" },
    { code: "hi", label: "Hindi", flag: "🇮🇳" },
    { code: "ur", label: "Urdu", flag: "🇵🇰" },
    { code: "ja", label: "Japanese", flag: "🇯🇵" },
    { code: "ko", label: "Korean", flag: "🇰🇷" },
    { code: "zh", label: "Chinese", flag: "🇨🇳" },
    { code: "ru", label: "Russian", flag: "🇷🇺" },
    { code: "it", label: "Italian", flag: "🇮🇹" },
    { code: "nl", label: "Dutch", flag: "🇳🇱" },
    { code: "tr", label: "Turkish", flag: "🇹🇷" },
    { code: "id", label: "Indonesian", flag: "🇮🇩" },
    { code: "ms", label: "Malay", flag: "🇲🇾" },
    { code: "th", label: "Thai", flag: "🇹🇭" },
    { code: "vi", label: "Vietnamese", flag: "🇻🇳" },
    { code: "fa", label: "Persian", flag: "🇮🇷" },
    { code: "he", label: "Hebrew", flag: "🇮🇱" },
    { code: "pl", label: "Polish", flag: "🇵🇱" },
    { code: "uk", label: "Ukrainian", flag: "🇺🇦" },
    { code: "sv", label: "Swedish", flag: "🇸🇪" },
    { code: "no", label: "Norwegian", flag: "🇳🇴" },
    { code: "da", label: "Danish", flag: "🇩🇰" },
    { code: "fi", label: "Finnish", flag: "🇫🇮" },
    { code: "el", label: "Greek", flag: "🇬🇷" },
    { code: "ro", label: "Romanian", flag: "🇷🇴" },
    { code: "cs", label: "Czech", flag: "🇨🇿" },
    { code: "hu", label: "Hungarian", flag: "🇭🇺" },
    { code: "bg", label: "Bulgarian", flag: "🇧🇬" },
    { code: "hr", label: "Croatian", flag: "🇭🇷" },
    { code: "sr", label: "Serbian", flag: "🇷🇸" },
    { code: "sk", label: "Slovak", flag: "🇸🇰" },
    { code: "sl", label: "Slovenian", flag: "🇸🇮" },
    { code: "lt", label: "Lithuanian", flag: "🇱🇹" },
    { code: "lv", label: "Latvian", flag: "🇱🇻" },
    { code: "et", label: "Estonian", flag: "🇪🇪" },
    { code: "ca", label: "Catalan", flag: "🇪🇸" },
    { code: "af", label: "Afrikaans", flag: "🇿🇦" },
    { code: "sq", label: "Albanian", flag: "🇦🇱" },
    { code: "am", label: "Amharic", flag: "🇪🇹" },
    { code: "hy", label: "Armenian", flag: "🇦🇲" },
    { code: "as", label: "Assamese", flag: "🇮🇳" },
    { code: "az", label: "Azerbaijani", flag: "🇦🇿" },
    { code: "eu", label: "Basque", flag: "🇪🇸" },
    { code: "be", label: "Belarusian", flag: "🇧🇾" },
    { code: "bs", label: "Bosnian", flag: "🇧🇦" },
    { code: "my", label: "Burmese", flag: "🇲🇲" },
    { code: "ceb", label: "Cebuano", flag: "🇵🇭" },
    { code: "ny", label: "Chichewa", flag: "🇲🇼" },
    { code: "co", label: "Corsican", flag: "🇫🇷" },
    { code: "eo", label: "Esperanto", flag: "🌐" },
    { code: "fil", label: "Filipino", flag: "🇵🇭" },
    { code: "gl", label: "Galician", flag: "🇪🇸" },
    { code: "ka", label: "Georgian", flag: "🇬🇪" },
    { code: "gu", label: "Gujarati", flag: "🇮🇳" },
    { code: "ht", label: "Haitian Creole", flag: "🇭🇹" },
    { code: "ha", label: "Hausa", flag: "🇳🇬" },
    { code: "ig", label: "Igbo", flag: "🇳🇬" },
    { code: "ga", label: "Irish", flag: "🇮🇪" },
    { code: "jv", label: "Javanese", flag: "🇮🇩" },
    { code: "kn", label: "Kannada", flag: "🇮🇳" },
    { code: "kk", label: "Kazakh", flag: "🇰🇿" },
    { code: "km", label: "Khmer", flag: "🇰🇭" },
    { code: "ku", label: "Kurdish", flag: "🇹🇷" },
    { code: "ky", label: "Kyrgyz", flag: "🇰🇬" },
    { code: "lo", label: "Lao", flag: "🇱🇦" },
    { code: "la", label: "Latin", flag: "🇻🇦" },
    { code: "mk", label: "Macedonian", flag: "🇲🇰" },
    { code: "mg", label: "Malagasy", flag: "🇲🇬" },
    { code: "ml", label: "Malayalam", flag: "🇮🇳" },
    { code: "mt", label: "Maltese", flag: "🇲🇹" },
    { code: "mi", label: "Maori", flag: "🇳🇿" },
    { code: "mr", label: "Marathi", flag: "🇮🇳" },
    { code: "mn", label: "Mongolian", flag: "🇲🇳" },
    { code: "ne", label: "Nepali", flag: "🇳🇵" },
    { code: "or", label: "Odia", flag: "🇮🇳" },
    { code: "ps", label: "Pashto", flag: "🇦🇫" },
    { code: "pa", label: "Punjabi", flag: "🇮🇳" },
    { code: "si", label: "Sinhala", flag: "🇱🇰" },
    { code: "so", label: "Somali", flag: "🇸🇴" },
    { code: "sw", label: "Swahili", flag: "🇹🇿" },
    { code: "ta", label: "Tamil", flag: "🇮🇳" },
    { code: "te", label: "Telugu", flag: "🇮🇳" },
    { code: "tl", label: "Tagalog", flag: "🇵🇭" },
    { code: "uz", label: "Uzbek", flag: "🇺🇿" },
    { code: "xh", label: "Xhosa", flag: "🇿🇦" },
    { code: "yi", label: "Yiddish", flag: "🇮🇱" },
    { code: "yo", label: "Yoruba", flag: "🇳🇬" },
    { code: "zu", label: "Zulu", flag: "🇿🇦" }
  ];
  languageOptions = languageOptions.concat([
    { code: "en-US", label: "English - United States", flag: "🇺🇸" },
    { code: "en-GB", label: "English - United Kingdom", flag: "🇬🇧" },
    { code: "en-CA", label: "English - Canada", flag: "🇨🇦" },
    { code: "en-AU", label: "English - Australia", flag: "🇦🇺" },
    { code: "en-NZ", label: "English - New Zealand", flag: "🇳🇿" },
    { code: "en-IE", label: "English - Ireland", flag: "🇮🇪" },
    { code: "en-ZA", label: "English - South Africa", flag: "🇿🇦" },
    { code: "en-SG", label: "English - Singapore", flag: "🇸🇬" },
    { code: "en-IN", label: "English - India", flag: "🇮🇳" },
    { code: "en-PH", label: "English - Philippines", flag: "🇵🇭" },
    { code: "ar-SA", label: "Arabic - Saudi Arabia", flag: "🇸🇦" },
    { code: "ar-AE", label: "Arabic - United Arab Emirates", flag: "🇦🇪" },
    { code: "ar-EG", label: "Arabic - Egypt", flag: "🇪🇬" },
    { code: "ar-MA", label: "Arabic - Morocco", flag: "🇲🇦" },
    { code: "ar-DZ", label: "Arabic - Algeria", flag: "🇩🇿" },
    { code: "ar-TN", label: "Arabic - Tunisia", flag: "🇹🇳" },
    { code: "ar-JO", label: "Arabic - Jordan", flag: "🇯🇴" },
    { code: "ar-LB", label: "Arabic - Lebanon", flag: "🇱🇧" },
    { code: "ar-QA", label: "Arabic - Qatar", flag: "🇶🇦" },
    { code: "ar-KW", label: "Arabic - Kuwait", flag: "🇰🇼" },
    { code: "ar-OM", label: "Arabic - Oman", flag: "🇴🇲" },
    { code: "ar-BH", label: "Arabic - Bahrain", flag: "🇧🇭" },
    { code: "ar-IQ", label: "Arabic - Iraq", flag: "🇮🇶" },
    { code: "ar-YE", label: "Arabic - Yemen", flag: "🇾🇪" },
    { code: "ar-SD", label: "Arabic - Sudan", flag: "🇸🇩" },
    { code: "ar-LY", label: "Arabic - Libya", flag: "🇱🇾" },
    { code: "es-MX", label: "Spanish - Mexico", flag: "🇲🇽" },
    { code: "es-US", label: "Spanish - United States", flag: "🇺🇸" },
    { code: "es-AR", label: "Spanish - Argentina", flag: "🇦🇷" },
    { code: "es-CO", label: "Spanish - Colombia", flag: "🇨🇴" },
    { code: "es-CL", label: "Spanish - Chile", flag: "🇨🇱" },
    { code: "es-PE", label: "Spanish - Peru", flag: "🇵🇪" },
    { code: "es-VE", label: "Spanish - Venezuela", flag: "🇻🇪" },
    { code: "es-EC", label: "Spanish - Ecuador", flag: "🇪🇨" },
    { code: "es-GT", label: "Spanish - Guatemala", flag: "🇬🇹" },
    { code: "es-CR", label: "Spanish - Costa Rica", flag: "🇨🇷" },
    { code: "es-UY", label: "Spanish - Uruguay", flag: "🇺🇾" },
    { code: "es-BO", label: "Spanish - Bolivia", flag: "🇧🇴" },
    { code: "es-DO", label: "Spanish - Dominican Republic", flag: "🇩🇴" },
    { code: "es-HN", label: "Spanish - Honduras", flag: "🇭🇳" },
    { code: "es-NI", label: "Spanish - Nicaragua", flag: "🇳🇮" },
    { code: "es-PA", label: "Spanish - Panama", flag: "🇵🇦" },
    { code: "es-PY", label: "Spanish - Paraguay", flag: "🇵🇾" },
    { code: "es-SV", label: "Spanish - El Salvador", flag: "🇸🇻" },
    { code: "es-PR", label: "Spanish - Puerto Rico", flag: "🇵🇷" },
    { code: "fr-CA", label: "French - Canada", flag: "🇨🇦" },
    { code: "fr-BE", label: "French - Belgium", flag: "🇧🇪" },
    { code: "fr-CH", label: "French - Switzerland", flag: "🇨🇭" },
    { code: "fr-LU", label: "French - Luxembourg", flag: "🇱🇺" },
    { code: "fr-SN", label: "French - Senegal", flag: "🇸🇳" },
    { code: "fr-CI", label: "French - Cote d'Ivoire", flag: "🇨🇮" },
    { code: "fr-CM", label: "French - Cameroon", flag: "🇨🇲" },
    { code: "fr-CD", label: "French - DR Congo", flag: "🇨🇩" },
    { code: "fr-MA", label: "French - Morocco", flag: "🇲🇦" },
    { code: "fr-DZ", label: "French - Algeria", flag: "🇩🇿" },
    { code: "fr-TN", label: "French - Tunisia", flag: "🇹🇳" },
    { code: "fr-HT", label: "French - Haiti", flag: "🇭🇹" },
    { code: "fr-BF", label: "French - Burkina Faso", flag: "🇧🇫" },
    { code: "fr-BJ", label: "French - Benin", flag: "🇧🇯" },
    { code: "fr-ML", label: "French - Mali", flag: "🇲🇱" },
    { code: "fr-NE", label: "French - Niger", flag: "🇳🇪" },
    { code: "pt-BR", label: "Portuguese - Brazil", flag: "🇧🇷" },
    { code: "pt-AO", label: "Portuguese - Angola", flag: "🇦🇴" },
    { code: "pt-MZ", label: "Portuguese - Mozambique", flag: "🇲🇿" },
    { code: "pt-CV", label: "Portuguese - Cape Verde", flag: "🇨🇻" },
    { code: "pt-GW", label: "Portuguese - Guinea-Bissau", flag: "🇬🇼" },
    { code: "pt-ST", label: "Portuguese - Sao Tome and Principe", flag: "🇸🇹" },
    { code: "pt-TL", label: "Portuguese - Timor-Leste", flag: "🇹🇱" },
    { code: "de-AT", label: "German - Austria", flag: "🇦🇹" },
    { code: "de-CH", label: "German - Switzerland", flag: "🇨🇭" },
    { code: "de-LU", label: "German - Luxembourg", flag: "🇱🇺" },
    { code: "de-LI", label: "German - Liechtenstein", flag: "🇱🇮" },
    { code: "nl-BE", label: "Dutch - Belgium", flag: "🇧🇪" },
    { code: "nl-SR", label: "Dutch - Suriname", flag: "🇸🇷" },
    { code: "it-CH", label: "Italian - Switzerland", flag: "🇨🇭" },
    { code: "it-SM", label: "Italian - San Marino", flag: "🇸🇲" },
    { code: "zh-TW", label: "Chinese - Taiwan", flag: "🇹🇼" },
    { code: "zh-HK", label: "Chinese - Hong Kong", flag: "🇭🇰" },
    { code: "zh-SG", label: "Chinese - Singapore", flag: "🇸🇬" },
    { code: "zh-MO", label: "Chinese - Macau", flag: "🇲🇴" },
    { code: "bn-IN", label: "Bangla - India", flag: "🇮🇳" },
    { code: "ur-IN", label: "Urdu - India", flag: "🇮🇳" },
    { code: "pa-PK", label: "Punjabi - Pakistan", flag: "🇵🇰" },
    { code: "ta-LK", label: "Tamil - Sri Lanka", flag: "🇱🇰" },
    { code: "ta-SG", label: "Tamil - Singapore", flag: "🇸🇬" },
    { code: "ta-MY", label: "Tamil - Malaysia", flag: "🇲🇾" },
    { code: "ms-BN", label: "Malay - Brunei", flag: "🇧🇳" },
    { code: "ms-SG", label: "Malay - Singapore", flag: "🇸🇬" },
    { code: "aa", label: "Afar", flag: "🇩🇯" },
    { code: "ab", label: "Abkhaz", flag: "🇬🇪" },
    { code: "ace", label: "Acehnese", flag: "🇮🇩" },
    { code: "ach", label: "Acholi", flag: "🇺🇬" },
    { code: "ak", label: "Akan", flag: "🇬🇭" },
    { code: "av", label: "Avaric", flag: "🇷🇺" },
    { code: "ay", label: "Aymara", flag: "🇧🇴" },
    { code: "ba", label: "Bashkir", flag: "🇷🇺" },
    { code: "bi", label: "Bislama", flag: "🇻🇺" },
    { code: "bho", label: "Bhojpuri", flag: "🇮🇳" },
    { code: "br", label: "Breton", flag: "🇫🇷" },
    { code: "ch", label: "Chamorro", flag: "🇬🇺" },
    { code: "chr", label: "Cherokee", flag: "🇺🇸" },
    { code: "crs", label: "Seychellois Creole", flag: "🇸🇨" },
    { code: "cv", label: "Chuvash", flag: "🇷🇺" },
    { code: "cy", label: "Welsh", flag: "🏴" },
    { code: "dv", label: "Divehi", flag: "🇲🇻" },
    { code: "dz", label: "Dzongkha", flag: "🇧🇹" },
    { code: "ee", label: "Ewe", flag: "🇬🇭" },
    { code: "fj", label: "Fijian", flag: "🇫🇯" },
    { code: "fo", label: "Faroese", flag: "🇫🇴" },
    { code: "ff", label: "Fulah", flag: "🇸🇳" },
    { code: "fy", label: "Frisian", flag: "🇳🇱" },
    { code: "gd", label: "Scottish Gaelic", flag: "🏴" },
    { code: "gn", label: "Guarani", flag: "🇵🇾" },
    { code: "gom", label: "Konkani", flag: "🇮🇳" },
    { code: "gv", label: "Manx", flag: "🇮🇲" },
    { code: "haw", label: "Hawaiian", flag: "🇺🇸" },
    { code: "hmn", label: "Hmong", flag: "🌐" },
    { code: "iba", label: "Iban", flag: "🇲🇾" },
    { code: "iu", label: "Inuktitut", flag: "🇨🇦" },
    { code: "is", label: "Icelandic", flag: "🇮🇸" },
    { code: "kl", label: "Greenlandic", flag: "🇬🇱" },
    { code: "kri", label: "Krio", flag: "🇸🇱" },
    { code: "lg", label: "Ganda", flag: "🇺🇬" },
    { code: "lb", label: "Luxembourgish", flag: "🇱🇺" },
    { code: "ln", label: "Lingala", flag: "🇨🇩" },
    { code: "lu", label: "Luba-Katanga", flag: "🇨🇩" },
    { code: "mfe", label: "Mauritian Creole", flag: "🇲🇺" },
    { code: "nd", label: "Northern Ndebele", flag: "🇿🇼" },
    { code: "nso", label: "Northern Sotho", flag: "🇿🇦" },
    { code: "om", label: "Oromo", flag: "🇪🇹" },
    { code: "qu", label: "Quechua", flag: "🇵🇪" },
    { code: "rn", label: "Rundi", flag: "🇧🇮" },
    { code: "rw", label: "Kinyarwanda", flag: "🇷🇼" },
    { code: "sa", label: "Sanskrit", flag: "🇮🇳" },
    { code: "sd", label: "Sindhi", flag: "🇵🇰" },
    { code: "sm", label: "Samoan", flag: "🇼🇸" },
    { code: "sn", label: "Shona", flag: "🇿🇼" },
    { code: "st", label: "Sesotho", flag: "🇱🇸" },
    { code: "su", label: "Sundanese", flag: "🇮🇩" },
    { code: "tg", label: "Tajik", flag: "🇹🇯" },
    { code: "ti", label: "Tigrinya", flag: "🇪🇷" },
    { code: "tk", label: "Turkmen", flag: "🇹🇲" },
    { code: "tn", label: "Tswana", flag: "🇧🇼" },
    { code: "ts", label: "Tsonga", flag: "🇿🇦" },
    { code: "tt", label: "Tatar", flag: "🇷🇺" },
    { code: "tw", label: "Twi", flag: "🇬🇭" },
    { code: "ug", label: "Uyghur", flag: "🌐" },
    { code: "ve", label: "Venda", flag: "🇿🇦" },
    { code: "wo", label: "Wolof", flag: "🇸🇳" },
    { code: "za", label: "Zhuang", flag: "🇨🇳" }
  ]);
  languageOptions.sort(function (a, b) {
    if (a.code === "en") return -1;
    if (b.code === "en") return 1;
    return String(a.label).toLowerCase() > String(b.label).toLowerCase() ? 1 : -1;
  });

  var uiTranslations = {};
  var translationCodes = ["ar", "es", "fr", "de", "pt", "hi", "ur", "tr", "ru", "zh", "ja", "ko"];
  var uiTranslationRows = [
    ["Panel Language", "لغة اللوحة", "Idioma del panel", "Langue du panneau", "Panel-Sprache", "Idioma do painel", "पैनल भाषा", "پینل زبان", "Panel dili", "Язык панели", "面板语言", "パネル言語", "패널 언어"],
    ["Search", "بحث", "Buscar", "Rechercher", "Suchen", "Pesquisar", "खोज", "تلاش", "Ara", "Поиск", "搜索", "検索", "검색"],
    ["Clear", "مسح", "Limpiar", "Effacer", "Leeren", "Limpar", "साफ करें", "صاف کریں", "Temizle", "Очистить", "清除", "クリア", "지우기"],
    ["Button Settings", "إعدادات الأزرار", "Ajustes de botones", "Réglages des boutons", "Button-Einstellungen", "Configurações dos botões", "बटन सेटिंग्स", "بٹن سیٹنگز", "Düğme ayarları", "Настройки кнопок", "按钮设置", "ボタン設定", "버튼 설정"],
    ["Make your workflow 10x faster", "اجعل سير عملك أسرع 10 مرات", "Haz tu flujo 10 veces más rápido", "Accélérez votre flux 10x", "Workflow 10x schneller machen", "Deixe seu fluxo 10x mais rápido", "वर्कफ़्लो 10 गुना तेज़ करें", "اپنا ورک فلو 10 گنا تیز کریں", "İş akışını 10 kat hızlandır", "Ускорьте рабочий процесс в 10 раз", "让工作流快 10 倍", "ワークフローを10倍速く", "작업 흐름을 10배 빠르게"],
    ["Warning", "تحذير", "Aviso", "Avertissement", "Warnung", "Aviso", "चेतावनी", "انتباہ", "Uyarı", "Предупреждение", "警告", "警告", "경고"],
    ["Select the Audio Amplitude layer.", "حدد طبقة Audio Amplitude.", "Selecciona la capa Audio Amplitude.", "Sélectionnez le calque Audio Amplitude.", "Wähle die Audio-Amplitude-Ebene aus.", "Selecione a camada Amplitude de Áudio.", "Audio Amplitude लेयर चुनें.", "Audio Amplitude لیئر منتخب کریں.", "Audio Amplitude katmanını seç.", "Выберите слой Audio Amplitude.", "请选择 Audio Amplitude 图层。", "Audio Amplitude レイヤーを選択してください。", "Audio Amplitude 레이어를 선택하세요."],
    ["Select a layer first.", "حدد طبقة أولاً.", "Selecciona una capa primero.", "Sélectionnez d'abord un calque.", "Wähle zuerst eine Ebene aus.", "Selecione uma camada primeiro.", "पहले एक लेयर चुनें.", "پہلے ایک لیئر منتخب کریں.", "Önce bir katman seç.", "Сначала выберите слой.", "请先选择图层。", "最初にレイヤーを選択してください。", "먼저 레이어를 선택하세요."],
    ["Select at least one layer.", "حدد طبقة واحدة على الأقل.", "Selecciona al menos una capa.", "Sélectionnez au moins un calque.", "Wähle mindestens eine Ebene aus.", "Selecione pelo menos uma camada.", "कम से कम एक लेयर चुनें.", "کم از کم ایک لیئر منتخب کریں.", "En az bir katman seç.", "Выберите хотя бы один слой.", "请至少选择一个图层。", "少なくとも1つのレイヤーを選択してください。", "레이어를 하나 이상 선택하세요."],
    ["Open a composition first.", "افتح تركيباً أولاً.", "Abre una composición primero.", "Ouvrez d'abord une composition.", "Öffne zuerst eine Komposition.", "Abra uma composição primeiro.", "पहले एक कंपोज़िशन खोलें.", "پہلے کمپوزیشن کھولیں.", "Önce bir kompozisyon aç.", "Сначала откройте композицию.", "请先打开合成。", "最初にコンポジションを開いてください。", "먼저 컴포지션을 여세요."],
    ["Could not load effects.", "تعذر تحميل المؤثرات.", "No se pudieron cargar los efectos.", "Impossible de charger les effets.", "Effekte konnten nicht geladen werden.", "Não foi possível carregar os efeitos.", "इफेक्ट लोड नहीं हो सके.", "ایفیکٹس لوڈ نہیں ہو سکے.", "Efektler yüklenemedi.", "Не удалось загрузить эффекты.", "无法加载效果。", "エフェクトを読み込めませんでした。", "효과를 불러올 수 없습니다."],
    ["First Shift+E only: reading installed effects and presets, then saving the cache forever.", "أول Shift+E فقط: قراءة المؤثرات والبريسِتات وحفظ الكاش دائماً.", "Solo primer Shift+E: leyendo efectos y presets, guardando caché para siempre.", "Premier Shift+E seulement : lecture des effets et presets, puis cache permanent.", "Nur erstes Shift+E: Effekte und Presets lesen und dauerhaft cachen.", "Só no primeiro Shift+E: lendo efeitos e presets e salvando cache permanente.", "सिर्फ पहले Shift+E पर: इफेक्ट और प्रीसेट पढ़कर कैश हमेशा के लिए सेव.", "صرف پہلے Shift+E پر: ایفیکٹس اور پریسیٹس پڑھ کر کیش ہمیشہ محفوظ.", "Sadece ilk Shift+E: efektleri ve presetleri okuyup kalıcı cache kaydet.", "Только первый Shift+E: читаю эффекты и пресеты и сохраняю кэш навсегда.", "仅第一次 Shift+E：读取效果和预设并永久保存缓存。", "初回 Shift+E のみ: エフェクトとプリセットを読み取り永続キャッシュ。", "첫 Shift+E만: 효과와 프리셋을 읽고 캐시를 영구 저장."],
    ["Do not touch After Effects while FX Control is reading. Wait until the cache finishes, otherwise After Effects may crash.", "لا تلمس After Effects أثناء قراءة FX Control. انتظر حتى ينتهي الكاش، وإلا قد يتعطل After Effects.", "No toques After Effects mientras FX Control está leyendo. Espera a que termine la caché, o After Effects puede fallar.", "Ne touchez pas After Effects pendant la lecture de FX Control. Attendez la fin du cache, sinon After Effects peut planter.", "After Effects nicht berühren, während FX Control liest. Warte, bis der Cache fertig ist, sonst kann After Effects abstürzen.", "Não mexa no After Effects enquanto o FX Control está lendo. Espere o cache terminar, senão o After Effects pode travar.", "FX Control पढ़ते समय After Effects को न छुएं। कैश पूरा होने तक प्रतीक्षा करें, वरना After Effects क्रैश हो सकता है.", "FX Control پڑھتے وقت After Effects کو نہ چھوئیں۔ کیش مکمل ہونے تک انتظار کریں، ورنہ After Effects کریش ہو سکتا ہے۔", "FX Control okurken After Effects'e dokunma. Cache bitene kadar bekle, yoksa After Effects çökebilir.", "Не трогайте After Effects, пока FX Control читает данные. Дождитесь окончания кэша, иначе After Effects может вылететь.", "FX Control 读取时不要操作 After Effects。请等缓存完成，否则 After Effects 可能崩溃。", "FX Control の読み取り中は After Effects を操作しないでください。キャッシュ完了まで待たないと After Effects がクラッシュする場合があります。", "FX Control이 읽는 동안 After Effects를 조작하지 마세요. 캐시가 끝날 때까지 기다리세요. 그렇지 않으면 After Effects가 충돌할 수 있습니다."]
  ];
  (function buildTranslations() {
    for (var c = 0; c < translationCodes.length; c++) uiTranslations[translationCodes[c]] = {};
    for (var r = 0; r < uiTranslationRows.length; r++) {
      for (var i = 0; i < translationCodes.length; i++) uiTranslations[translationCodes[i]][uiTranslationRows[r][0]] = uiTranslationRows[r][i + 1];
    }
    uiTranslations.bn = {
      "Panel Language": "প্যানেল ভাষা",
      "Search": "সার্চ",
      "Clear": "মুছুন",
      "Button Settings": "বাটন সেটিংস",
      "Make your workflow 10x faster": "আপনার ওয়ার্কফ্লো ১০ গুণ দ্রুত করুন",
      "Warning": "সতর্কতা",
      "Select the Audio Amplitude layer.": "Audio Amplitude লেয়ারটি নির্বাচন করুন।",
      "Select a layer first.": "প্রথমে একটি লেয়ার নির্বাচন করুন।",
      "Select at least one layer.": "কমপক্ষে একটি লেয়ার নির্বাচন করুন।",
      "Open a composition first.": "প্রথমে একটি কম্পোজিশন খুলুন।",
      "Could not load effects.": "ইফেক্ট লোড করা যায়নি।",
      "First Shift+E only: reading installed effects and presets, then saving the cache forever.": "শুধু প্রথম Shift+E: ইনস্টল করা ইফেক্ট ও প্রিসেট পড়ে ক্যাশ স্থায়ীভাবে সেভ করা হচ্ছে।",
      "Do not touch After Effects while FX Control is reading. Wait until the cache finishes, otherwise After Effects may crash.": "FX Control পড়ার সময় After Effects স্পর্শ করবেন না। ক্যাশ শেষ হওয়া পর্যন্ত অপেক্ষা করুন, না হলে After Effects ক্র্যাশ হতে পারে।"
    };
  }());

  function extendTranslation(code, map) {
    uiTranslations[code] = uiTranslations[code] || {};
    for (var key in map) {
      if (Object.prototype.hasOwnProperty.call(map, key)) uiTranslations[code][key] = map[key];
    }
  }

  extendTranslation("bn", {
    "Home": "হোম",
    "Flow": "ফ্লো",
    "Layer": "লেয়ার",
    "Render": "রেন্ডার",
    "Align": "অ্যালাইন",
    "Effects": "ইফেক্টস",
    "Media": "মিডিয়া",
    "Session": "সেশন",
    "More": "আরও",
    "Layer Tools": "লেয়ার টুলস",
    "Create": "তৈরি",
    "Timeline": "টাইমলাইন",
    "Render And Export": "রেন্ডার ও এক্সপোর্ট",
    "Project": "প্রজেক্ট",
    "Project Transfer": "প্রজেক্ট ট্রান্সফার",
    "Comp Align": "কম্প অ্যালাইন",
    "Scale To Comp": "কম্পে স্কেল",
    "Timing": "টাইমিং",
    "Effect Tools": "ইফেক্ট টুলস",
    "System": "সিস্টেম",
    "Audio": "অডিও",
    "Composition": "কম্পোজিশন",
    "Panel": "প্যানেল",
    "Utility": "ইউটিলিটি",
    "Links": "লিংক",
    "Quick Reverse": "কুইক রিভার্স",
    "Pre-Comp Each": "প্রতিটি প্রি-কম্প",
    "Pre-Comp All-In-1": "সব এক প্রি-কম্প",
    "Motion Tiles": "মোশন টাইলস",
    "Text Animation": "টেক্সট অ্যানিমেশন",
    "Motion Blur": "মোশন ব্লার",
    "Add Null": "নাল যোগ করুন",
    "Add Solid": "সলিড যোগ করুন",
    "Add Adjustment": "অ্যাডজাস্টমেন্ট যোগ",
    "3D Camera": "3D ক্যামেরা",
    "Sequence": "সিকোয়েন্স",
    "Rename Texts": "টেক্সট নাম বদল",
    "Align Start": "শুরুতে অ্যালাইন",
    "Align End": "শেষে অ্যালাইন",
    "ProRes 444": "ProRes 444",
    "ProRes 4444": "ProRes 4444",
    "Render Current Frame": "বর্তমান ফ্রেম রেন্ডার",
    "Scene Edit Detection": "সিন এডিট ডিটেকশন",
    "Organize Files": "ফাইল সাজান",
    "Delete Unused Comps": "অব্যবহৃত কম্প মুছুন",
    "Delete Unused Media": "অব্যবহৃত মিডিয়া মুছুন",
    "Auto Subtitles": "অটো সাবটাইটেল",
    "Copy Project Items": "প্রজেক্ট আইটেম কপি",
    "Paste Project Items": "প্রজেক্ট আইটেম পেস্ট",
    "Top Left": "উপরে বামে",
    "Top": "উপরে",
    "Top Right": "উপরে ডানে",
    "Left": "বামে",
    "Center": "মাঝে",
    "Right": "ডানে",
    "Bottom Left": "নিচে বামে",
    "Bottom": "নিচে",
    "Bottom Right": "নিচে ডানে",
    "Fit To Comp": "কম্পে ফিট",
    "Fit To Width": "প্রস্থে ফিট",
    "Fit To Height": "উচ্চতায় ফিট",
    "Quick Split": "কুইক স্প্লিট",
    "Align To Markers": "মার্কারে অ্যালাইন",
    "Favourite Effects": "প্রিয় ইফেক্টস",
    "Copy All Effects": "সব ইফেক্ট কপি",
    "Paste All Effects": "সব ইফেক্ট পেস্ট",
    "Copy Selected Effects": "নির্বাচিত ইফেক্ট কপি",
    "Paste Selected Effects": "নির্বাচিত ইফেক্ট পেস্ট",
    "Remove Effects": "ইফেক্ট সরান",
    "Fix Lag And Cache": "ল্যাগ ও ক্যাশ ঠিক করুন",
    "Favourite Visuals": "প্রিয় ভিজুয়াল",
    "Auto Beat Marker": "অটো বিট মার্কার",
    "Search Music": "মিউজিক খুঁজুন",
    "Download Media": "মিডিয়া ডাউনলোড",
    "Auto BG Remover": "অটো BG রিমুভার",
    "Comp Settings": "কম্প সেটিংস",
    "Duplicate": "ডুপ্লিকেট",
    "Reset Transform": "ট্রান্সফর্ম রিসেট",
    "Reset Anchor": "অ্যাঙ্কর রিসেট",
    "Quit After Effects": "After Effects বন্ধ",
    "Text Animation: tap for animation. Shift-click or Shift+G for glow. Pre-compose before glow.": "টেক্সট অ্যানিমেশন: অ্যানিমেশনের জন্য ক্লিক করুন। গ্লোর জন্য Shift-ক্লিক বা Shift+G। গ্লোর আগে প্রি-কম্প করুন।",
    "Fast After Effects tools in one dockable panel.": "একটি ডকযোগ্য প্যানেলে দ্রুত After Effects টুলস।",
    "Quick Reverse FFX, Pre-Comp, Text Anim, Add Null/Solid/Adjustment, Sequence, Rename Texts.": "Quick Reverse FFX, Pre-Comp, Text Anim, Null/Solid/Adjustment যোগ, Sequence, Rename Texts।",
    "ProRes 444/4444, Render Current Frame, Scene Edit Detection, Organize Files, Auto Subtitles.": "ProRes 444/4444, বর্তমান ফ্রেম রেন্ডার, সিন এডিট ডিটেকশন, ফাইল সাজানো, অটো সাবটাইটেল।",
    "Copy selected Project panel folders or pre-comps into a transfer AEP, then paste into another project.": "নির্বাচিত Project প্যানেলের ফোল্ডার বা প্রি-কম্প ট্রান্সফার AEP-তে কপি করুন, তারপর অন্য প্রজেক্টে পেস্ট করুন।",
    "Align to comp corners/center, Fit To Comp/Width/Height, Quick Split, Align To Markers.": "কম্পের কোণা/মাঝে অ্যালাইন, Comp/Width/Height ফিট, Quick Split, Markers-এ অ্যালাইন।",
    "Full-panel Flow Graph with draggable handles, auto zoom, snapping, beginner curves, and saved presets.": "ড্র্যাগ হ্যান্ডেল, অটো জুম, স্ন্যাপিং, বিগিনার কার্ভ এবং সেভ করা প্রিসেটসহ ফুল-প্যানেল Flow Graph।",
    "Favourite Effects, pinned stars, Copy/Paste all or selected effects, Remove Effects, Fix Lag And Cache.": "প্রিয় ইফেক্টস, পিন করা স্টার, সব/নির্বাচিত ইফেক্ট Copy/Paste, Remove Effects, Fix Lag And Cache।",
    "Favourite Visuals with pinned stars, Auto Beat Marker, Search Music.": "পিন করা স্টারসহ প্রিয় ভিজুয়াল, Auto Beat Marker, Search Music।",
    "Stopwatch and usage analytics for today, month, and year.": "আজ, মাস এবং বছরের জন্য স্টপওয়াচ ও ব্যবহার অ্যানালিটিক্স।",
    "Comp Settings, Button Settings, Duplicate, Reset tools, links, and Quit AE.": "Comp Settings, Button Settings, Duplicate, Reset tools, links এবং Quit AE।"
  });

  extendTranslation("pt", {
    "Home": "Início",
    "Flow": "Fluxo",
    "Layer": "Camada",
    "Render": "Renderizar",
    "Align": "Alinhar",
    "Effects": "Efeitos",
    "Media": "Mídia",
    "Session": "Sessão",
    "More": "Mais",
    "Layer Tools": "Ferramentas de camada",
    "Create": "Criar",
    "Timeline": "Linha do tempo",
    "Render And Export": "Renderizar e exportar",
    "Project": "Projeto",
    "Project Transfer": "Transferir projeto",
    "Comp Align": "Alinhar composição",
    "Scale To Comp": "Escalar para composição",
    "Timing": "Tempo",
    "Effect Tools": "Ferramentas de efeito",
    "System": "Sistema",
    "Audio": "Áudio",
    "Composition": "Composição",
    "Panel": "Painel",
    "Utility": "Utilitários",
    "Links": "Links",
    "Quick Reverse": "Reverso rápido",
    "Pre-Comp Each": "Pré-compor cada",
    "Pre-Comp All-In-1": "Pré-compor tudo",
    "Motion Tiles": "Motion Tiles",
    "Text Animation": "Animação de texto",
    "Motion Blur": "Desfoque de movimento",
    "Add Null": "Adicionar nulo",
    "Add Solid": "Adicionar sólido",
    "Add Adjustment": "Adicionar ajuste",
    "3D Camera": "Câmera 3D",
    "Sequence": "Sequência",
    "Rename Texts": "Renomear textos",
    "Align Start": "Alinhar início",
    "Align End": "Alinhar fim",
    "Render Current Frame": "Renderizar frame atual",
    "Scene Edit Detection": "Detecção de cortes",
    "Organize Files": "Organizar arquivos",
    "Delete Unused Comps": "Excluir comps não usadas",
    "Delete Unused Media": "Excluir mídia não usada",
    "Auto Subtitles": "Legendas automáticas",
    "Copy Project Items": "Copiar itens do projeto",
    "Paste Project Items": "Colar itens do projeto",
    "Top Left": "Superior esquerdo",
    "Top": "Superior",
    "Top Right": "Superior direito",
    "Left": "Esquerda",
    "Center": "Centro",
    "Right": "Direita",
    "Bottom Left": "Inferior esquerdo",
    "Bottom": "Inferior",
    "Bottom Right": "Inferior direito",
    "Fit To Comp": "Ajustar à composição",
    "Fit To Width": "Ajustar à largura",
    "Fit To Height": "Ajustar à altura",
    "Quick Split": "Divisão rápida",
    "Align To Markers": "Alinhar aos marcadores",
    "Favourite Effects": "Efeitos favoritos",
    "Copy All Effects": "Copiar todos efeitos",
    "Paste All Effects": "Colar todos efeitos",
    "Copy Selected Effects": "Copiar efeitos selecionados",
    "Paste Selected Effects": "Colar efeitos selecionados",
    "Remove Effects": "Remover efeitos",
    "Fix Lag And Cache": "Corrigir lag e cache",
    "Favourite Visuals": "Visuais favoritos",
    "Auto Beat Marker": "Marcador de batida automático",
    "Search Music": "Buscar música",
    "Download Media": "Baixar mídia",
    "Auto BG Remover": "Removedor de fundo",
    "Comp Settings": "Configurações da comp",
    "Duplicate": "Duplicar",
    "Reset Transform": "Redefinir transformação",
    "Reset Anchor": "Redefinir âncora",
    "Quit After Effects": "Sair do After Effects",
    "Text Animation: tap for animation. Shift-click or Shift+G for glow. Pre-compose before glow.": "Animação de texto: clique para animar. Shift-clique ou Shift+G para glow. Pré-componha antes do glow.",
    "Fast After Effects tools in one dockable panel.": "Ferramentas rápidas de After Effects em um painel encaixável.",
    "Quick Reverse FFX, Pre-Comp, Text Anim, Add Null/Solid/Adjustment, Sequence, Rename Texts.": "Quick Reverse FFX, pré-composição, animação de texto, adicionar nulo/sólido/ajuste, sequência e renomear textos.",
    "ProRes 444/4444, Render Current Frame, Scene Edit Detection, Organize Files, Auto Subtitles.": "ProRes 444/4444, renderizar frame atual, detecção de cortes, organizar arquivos e legendas automáticas.",
    "Copy selected Project panel folders or pre-comps into a transfer AEP, then paste into another project.": "Copie pastas ou pré-comps selecionadas do painel Projeto para um AEP de transferência e cole em outro projeto.",
    "Align to comp corners/center, Fit To Comp/Width/Height, Quick Split, Align To Markers.": "Alinhe aos cantos/centro da composição, ajuste à composição/largura/altura, divisão rápida e marcadores.",
    "Full-panel Flow Graph with draggable handles, auto zoom, snapping, beginner curves, and saved presets.": "Gráfico Flow em painel completo com alças arrastáveis, zoom automático, encaixe, curvas iniciais e presets salvos.",
    "Favourite Effects, pinned stars, Copy/Paste all or selected effects, Remove Effects, Fix Lag And Cache.": "Efeitos favoritos, estrelas fixadas, copiar/colar todos ou selecionados, remover efeitos e corrigir lag/cache.",
    "Favourite Visuals with pinned stars, Auto Beat Marker, Search Music.": "Visuais favoritos com estrelas fixadas, marcador de batida automático e busca de música.",
    "Stopwatch and usage analytics for today, month, and year.": "Cronômetro e análise de uso de hoje, mês e ano.",
    "Comp Settings, Button Settings, Duplicate, Reset tools, links, and Quit AE.": "Configurações da comp, botões, duplicar, ferramentas de reset, links e sair do AE."
  });

  function readTranslationCache(key) {
    try { return JSON.parse(localStorage.getItem(key) || "{}") || {}; } catch (e) { return {}; }
  }

  function mergeTranslationCache(targetCache, sourceCache) {
    var changed = false;
    if (!sourceCache) return false;
    for (var lang in sourceCache) {
      if (!Object.prototype.hasOwnProperty.call(sourceCache, lang)) continue;
      var sourceBucket = sourceCache[lang];
      if (!sourceBucket || typeof sourceBucket !== "object") continue;
      targetCache[lang] = targetCache[lang] || {};
      for (var source in sourceBucket) {
        if (!Object.prototype.hasOwnProperty.call(sourceBucket, source)) continue;
        if (targetCache[lang][source]) continue;
        var cleaned = cleanTranslationValue(source, sourceBucket[source]);
        if (!cleaned) continue;
        targetCache[lang][source] = cleaned;
        changed = true;
      }
    }
    return changed;
  }

  var uiTranslationCache = (function () {
    var cache = readTranslationCache(uiTranslationCacheKey);
    var migrated = false;
    for (var i = 0; i < uiTranslationLegacyCacheKeys.length; i++) {
      migrated = mergeTranslationCache(cache, readTranslationCache(uiTranslationLegacyCacheKeys[i])) || migrated;
    }
    if (migrated) {
      try { localStorage.setItem(uiTranslationCacheKey, JSON.stringify(cache)); } catch (e) {}
    }
    return cache || {};
  }());
  var pendingUiTranslationKeys = {};
  var uiTranslationTimer = null;
  var uiTranslationInFlight = false;
  var discoveredUiTranslationSources = {};
  var uiTranslationPrecacheTimer = null;
  var uiTranslationPrecacheRunning = false;
  var uiTranslationRefreshTimer = null;

  function languageBaseCode(code) {
    code = String(code || "en");
    return code.split("-")[0].toLowerCase();
  }

  function translationTargetCode(code) {
    var base = languageBaseCode(code);
    if (base === "zh") return "zh-CN";
    return base;
  }

  function localTranslationDictionaryFor(code) {
    code = String(code || "en");
    if (uiTranslations[code]) return uiTranslations[code];
    return uiTranslations[languageBaseCode(code)] || null;
  }

  function translationDictionaryFor(code) {
    var local = localTranslationDictionaryFor(code);
    var target = translationTargetCode(code);
    var cached = uiTranslationCache[target] || null;
    var merged = {};
    var has = false;
    if (local) {
      for (var a in local) {
        if (!Object.prototype.hasOwnProperty.call(local, a)) continue;
        var localValue = cleanTranslationValue(a, local[a]);
        if (!localValue) continue;
        merged[a] = localValue;
        has = true;
      }
    }
    if (cached) {
      for (var b in cached) {
        if (!Object.prototype.hasOwnProperty.call(cached, b)) continue;
        var cachedValue = cleanTranslationValue(b, cached[b]);
        if (!cachedValue) continue;
        merged[b] = cachedValue;
        has = true;
      }
    }
    return has ? merged : null;
  }

  function isMojibakeText(text) {
    text = String(text == null ? "" : text);
    if (/[\u0080-\u009f\ufffd]/.test(text)) return true;
    if (/\u00e0[\u00a4-\u00a7]/.test(text)) return true;
    if (/[\u00d0\u00d1\u00d8\u00d9]/.test(text)) return true;
    if (/\u00c3[\u0080-\u00bf]/.test(text) || /\u00c2[\u0080-\u00bf]/.test(text)) return true;
    if (/\u00e3[\u0080-\u00bf\u0192]/.test(text)) return true;
    if (/[\u00eb\u00ec\u00ed][\u0080-\u00bf]/.test(text)) return true;
    if (/\u00f0[\u009f\u0178]/.test(text)) return true;
    return false;
  }

  function mojibakeByteFromChar(code) {
    if (code >= 0 && code <= 255) return code;
    var cp1252 = {
      0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84,
      0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02c6: 0x88,
      0x2030: 0x89, 0x0160: 0x8a, 0x2039: 0x8b, 0x0152: 0x8c,
      0x017d: 0x8e, 0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93,
      0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97,
      0x02dc: 0x98, 0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b,
      0x0153: 0x9c, 0x017e: 0x9e, 0x0178: 0x9f
    };
    return Object.prototype.hasOwnProperty.call(cp1252, code) ? cp1252[code] : -1;
  }

  function decodeMojibakeUtf8(text) {
    text = String(text == null ? "" : text);
    var bytes = [];
    for (var i = 0; i < text.length; i++) {
      var value = mojibakeByteFromChar(text.charCodeAt(i));
      if (value < 0) return text;
      bytes.push(value);
    }
    var out = "";
    for (var b = 0; b < bytes.length; b++) {
      var first = bytes[b];
      if (first < 128) {
        out += String.fromCharCode(first);
        continue;
      }
      var codePoint = 0;
      var needed = 0;
      if ((first & 224) === 192) {
        codePoint = first & 31;
        needed = 1;
      } else if ((first & 240) === 224) {
        codePoint = first & 15;
        needed = 2;
      } else if ((first & 248) === 240) {
        codePoint = first & 7;
        needed = 3;
      } else {
        return text;
      }
      if (b + needed >= bytes.length) return text;
      for (var n = 0; n < needed; n++) {
        var next = bytes[++b];
        if ((next & 192) !== 128) return text;
        codePoint = (codePoint << 6) | (next & 63);
      }
      if (codePoint <= 65535) {
        out += String.fromCharCode(codePoint);
      } else {
        codePoint -= 65536;
        out += String.fromCharCode(55296 + (codePoint >> 10), 56320 + (codePoint & 1023));
      }
    }
    return out;
  }

  function repairMojibake(text) {
    text = String(text == null ? "" : text);
    if (!isMojibakeText(text)) return text;
    var fixed = decodeMojibakeUtf8(text);
    if (fixed && fixed !== text && !isMojibakeText(fixed)) return fixed;
    try {
      fixed = decodeURIComponent(escape(text));
      if (fixed && fixed !== text && !isMojibakeText(fixed)) return fixed;
    } catch (e) {}
    return text;
  }

  function cleanTranslationValue(source, value) {
    value = repairMojibake(value);
    if (!value || value === "undefined" || value === "null") return "";
    if (isMojibakeText(value)) return "";
    if (String(value) === String(source)) return "";
    return value;
  }

  function translatedText(source, value) {
    return cleanTranslationValue(source, value) || source;
  }

  function saveTranslationCache() {
    try { localStorage.setItem(uiTranslationCacheKey, JSON.stringify(uiTranslationCache)); } catch (e) {}
  }

  function shouldTranslateUiText(text) {
    text = String(text == null ? "" : text).replace(/^\s+|\s+$/g, "");
    if (!text || text.length > 260) return false;
    if (!/[A-Za-z]/.test(text)) return false;
    if (/https?:\/\//i.test(text) || /\b[a-z0-9-]+\.(com|net|org|io)\b/i.test(text)) return false;
    if (/^WF\s*V/i.test(text) || /Wizardftbl/i.test(text)) return false;
    if (/^[0-9.,:;+\-\s]+$/.test(text)) return false;
    return true;
  }

  function rememberUiTranslationSource(text) {
    text = String(text == null ? "" : text).replace(/^\s+|\s+$/g, "");
    if (!shouldTranslateUiText(text)) return;
    discoveredUiTranslationSources[text] = true;
  }

  function addTranslationSource(list, seen, text) {
    text = String(text == null ? "" : text).replace(/^\s+|\s+$/g, "");
    if (!shouldTranslateUiText(text) || seen[text]) return;
    seen[text] = true;
    list.push(text);
  }

  function panelTranslationSources() {
    var list = [];
    var seen = {};
    for (var i = 0; i < tabs.length; i++) addTranslationSource(list, seen, tabs[i].label);
    for (var c = 0; c < commands.length; c++) {
      addTranslationSource(list, seen, commands[c].label);
      addTranslationSource(list, seen, commands[c].section);
      addTranslationSource(list, seen, commands[c].confirm);
    }
    for (var r = 0; r < uiTranslationRows.length; r++) addTranslationSource(list, seen, uiTranslationRows[r][0]);
    var extras = [
      "Fast After Effects tools in one dockable panel.",
      "Quick Reverse FFX, Pre-Comp, Text Anim, Add Null/Solid/Adjustment, Sequence, Rename Texts.",
      "ProRes 444/4444, Render Current Frame, Scene Edit Detection, Organize Files, Auto Subtitles.",
      "Copy selected Project panel folders or pre-comps into a transfer AEP, then paste into another project.",
      "Align to comp corners/center, Fit To Comp/Width/Height, Quick Split, Align To Markers.",
      "Full-panel Flow Graph with draggable handles, auto zoom, snapping, beginner curves, and saved presets.",
      "Favourite Effects, pinned stars, Copy/Paste all or selected effects, Remove Effects, Fix Lag And Cache.",
      "Favourite Visuals with pinned stars, Auto Beat Marker, Search Music.",
      "Stopwatch and usage analytics for today, month, and year.",
      "Comp Settings, Button Settings, Duplicate, Reset tools, links, and Quit AE.",
      "Text Animation: pick preview 1-5, then import with glow or without glow.",
      "Import With Glow", "Import Without Glow", "Preview", "Selected", "Ready.",
      "Save Preset", "Apply", "Copy Graph", "Paste Graph", "Ease", "Current", "Saved presets empty",
      "Delete Saved Preset", "Edit bezier values", "Enter new values", "Format \"x1, y1, x2, y2\"",
      "Preset name", "Enter four values like 0.50, 0.00, 0.57, 1.87", "Preset saved.", "Preset deleted.",
      "Select a saved preset to delete.", "Delete Preset", "Delete saved Flow preset", "Delete", "Cancel",
      "Close", "Create Subtitles", "Remove BG", "Generate", "Style", "Target", "Selected Video",
      "Comp Markers", "Audio Amplitude Layer", "Option 1 - Normal", "Option 2 - Fast Beats",
      "Option 3 - Small Beats", "Delete Markers", "Search", "Service", "Format", "Link",
      "OK", "Warning", "Run", "Done", "Open Folder", "Download", "Batch Replace",
      "Audio Language", "Subtitle Language", "Words Per Text", "Seconds Per Text", "Sync Offset Sec",
      "Auto Detect", "Original / Auto Detect",
      "Vocal Remover", "Remove Vocals", "Mode", "Import", "High Quality AI", "Fast Preview",
      "Instrumental only", "Instrumental + vocals", "Mute original audio after import",
      "Select a video or audio layer. High Quality AI downloads a large local model on first run.",
      "Clean studio song: 80-90% usable vocal removal.",
      "Normal YouTube/TikTok music: 65-80%.",
      "Heavy reverb, backing vocals, distorted/low-quality audio: 40-65%.",
      "Speech over background music: 60-80% voice separation.",
      "Already compressed/bad audio: can drop to 30-50%.",
      "Select a video or audio layer with sound. Auto Beat will place comp timeline markers.",
      "Select a video or audio layer with sound, or keep an Audio Amplitude layer in the comp.",
      "Could not read the Audio Amplitude slider.",
      "Delete Auto Beat comp markers?", "Beat markers deleted.", "Markers deleted.",
      "TIME TRACKER", "Today", "Yesterday", "This Month", "Last Month", "This Year", "Last Year",
      "Period", "Work Time", "Uses", "Last use", "Never", "uses", "January", "February", "March",
      "April", "May", "June", "July", "August", "September", "October", "November", "December",
      "Mo", "Tu", "We", "Th", "Fr", "Sa", "Su", "Rescan", "FX Search", "No effects found",
      "Reading After Effects effects and Support Files presets again, then replacing the saved cache.",
      "Online", "Total", "Today", "Live Users", "Total Users", "Total Installs", "Uninstalls", "Downloads",
      "Counter offline", "Counter setup", "Users loading",
      "Guide", "Back", "Skip Guide", "Next", "Done"
    ];
    for (var e = 0; e < extras.length; e++) addTranslationSource(list, seen, extras[e]);
    try {
      var guideSources = buildGuideSteps();
      for (var g = 0; g < guideSources.length; g++) {
        addTranslationSource(list, seen, guideSources[g].title);
        addTranslationSource(list, seen, guideSources[g].text);
      }
    } catch (ignoreGuideSources) {}
    for (var key in discoveredUiTranslationSources) {
      if (Object.prototype.hasOwnProperty.call(discoveredUiTranslationSources, key)) addTranslationSource(list, seen, key);
    }
    return list;
  }

  function queueMissingUiTranslation(text) {
    if (languageBaseCode(currentLanguage) === "en") return;
    text = String(text == null ? "" : text);
    if (!shouldTranslateUiText(text)) return;
    var target = translationTargetCode(currentLanguage);
    uiTranslationCache[target] = uiTranslationCache[target] || {};
    var cachedValue = cleanTranslationValue(text, uiTranslationCache[target][text]);
    if (cachedValue) {
      uiTranslationCache[target][text] = cachedValue;
      return;
    }
    delete uiTranslationCache[target][text];
    pendingUiTranslationKeys[target] = pendingUiTranslationKeys[target] || {};
    pendingUiTranslationKeys[target][text] = true;
    clearTimeout(uiTranslationTimer);
    uiTranslationTimer = setTimeout(processPendingUiTranslations, 100);
  }

  function translateBatchNode(target, keys, done) {
    if (!nodeAvailable()) { done(null); return; }
    try {
      var https = require("https");
      var query = encodeURIComponent(keys.join("\n"));
      var url = "https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=" + encodeURIComponent(target) + "&dt=t&q=" + query;
      var finished = false;
      function finish(value) {
        if (finished) return;
        finished = true;
        done(value);
      }
      var request = https.get(url, function (res) {
        var body = "";
        res.setEncoding("utf8");
        res.on("data", function (chunk) { body += chunk; });
        res.on("end", function () {
          try {
            var parsed = JSON.parse(body);
            var joined = "";
            if (parsed && parsed[0]) {
              for (var i = 0; i < parsed[0].length; i++) joined += parsed[0][i][0] || "";
            }
            var parts = joined.split(/\n/);
            if (parts.length !== keys.length) {
              finish(null);
              return;
            }
            for (var pi = 0; pi < parts.length; pi++) parts[pi] = cleanTranslationValue(keys[pi], parts[pi]) || keys[pi];
            finish(parts);
          } catch (e) {
            finish(null);
          }
        });
      });
      request.on("error", function () { finish(null); });
      request.setTimeout(6500, function () {
        try { request.abort(); } catch (ignoreAbortTranslate) {}
        finish(null);
      });
    } catch (e) {
      done(null);
    }
  }

  function schedulePanelTranslationPrecache() {
    if (languageBaseCode(currentLanguage) === "en") return;
    clearTimeout(uiTranslationPrecacheTimer);
    uiTranslationPrecacheTimer = setTimeout(function () {
      precachePanelTranslations(currentLanguage, true);
    }, 120);
  }

  function precachePanelTranslations(code, rerender) {
    var target = translationTargetCode(code);
    if (target === "en") return;
    if (uiTranslationPrecacheRunning) {
      clearTimeout(uiTranslationPrecacheTimer);
      uiTranslationPrecacheTimer = setTimeout(function () {
        precachePanelTranslations(currentLanguage, true);
      }, 300);
      return;
    }
    var dict = translationDictionaryFor(code) || {};
    var source = panelTranslationSources();
    var missing = [];
    uiTranslationCache[target] = uiTranslationCache[target] || {};
    for (var i = 0; i < source.length; i++) {
      if (!cleanTranslationValue(source[i], dict[source[i]]) && !cleanTranslationValue(source[i], uiTranslationCache[target][source[i]])) missing.push(source[i]);
    }
    if (!missing.length) {
      if (rerender) refreshAfterUiTranslations(target);
      return;
    }
    uiTranslationPrecacheRunning = true;
    var index = 0;
    function nextBatch() {
      if (index >= missing.length) {
        uiTranslationPrecacheRunning = false;
        saveTranslationCache();
        if (rerender) refreshAfterUiTranslations(target);
        return;
      }
      var batch = missing.slice(index, index + 20);
      index += batch.length;
      translateBatchNode(target, batch, function (translated) {
        if (translated) {
          for (var b = 0; b < batch.length; b++) {
            var cleaned = cleanTranslationValue(batch[b], translated[b]);
            if (cleaned) uiTranslationCache[target][batch[b]] = cleaned;
            else delete uiTranslationCache[target][batch[b]];
          }
          saveTranslationCache();
          if (rerender) scheduleTranslationRefresh(target);
        }
        nextBatch();
      });
    }
    nextBatch();
  }

  function scheduleTranslationRefresh(target) {
    if (translationTargetCode(currentLanguage) !== target) return;
    clearTimeout(uiTranslationRefreshTimer);
    uiTranslationRefreshTimer = setTimeout(function () {
      refreshAfterUiTranslations(target);
    }, 80);
  }

  function refreshAfterUiTranslations(target) {
    if (translationTargetCode(currentLanguage) !== target) return;
    applyPanelLanguage();
    translateStaticText(document.body);
    if (guideState.active && guideOverlay) {
      translateStaticText(guideOverlay);
      updateGuideGeometry();
    }
    if (overlay && overlay.className.indexOf("hidden") === -1) translateStaticText(overlay);
    var warnings = document.querySelectorAll(".warn-overlay");
    for (var i = 0; i < warnings.length; i++) translateStaticText(warnings[i]);
  }

  function processPendingUiTranslations() {
    if (uiTranslationInFlight) return;
    var target = "";
    for (var key in pendingUiTranslationKeys) {
      if (Object.prototype.hasOwnProperty.call(pendingUiTranslationKeys, key)) {
        target = key;
        break;
      }
    }
    if (!target) return;
    var bucket = pendingUiTranslationKeys[target] || {};
    var keys = [];
    for (var source in bucket) {
      if (Object.prototype.hasOwnProperty.call(bucket, source)) keys.push(source);
      if (keys.length >= 20) break;
    }
    for (var i = 0; i < keys.length; i++) delete bucket[keys[i]];
    var remaining = false;
    for (var left in bucket) if (Object.prototype.hasOwnProperty.call(bucket, left)) remaining = true;
    if (!remaining) delete pendingUiTranslationKeys[target];
    uiTranslationInFlight = true;
    translateBatchNode(target, keys, function (translated) {
      uiTranslationInFlight = false;
      if (translated) {
        uiTranslationCache[target] = uiTranslationCache[target] || {};
        for (var i = 0; i < keys.length; i++) {
          var cleaned = cleanTranslationValue(keys[i], translated[i]);
          if (cleaned) uiTranslationCache[target][keys[i]] = cleaned;
          else delete uiTranslationCache[target][keys[i]];
        }
        saveTranslationCache();
        scheduleTranslationRefresh(target);
      }
      processPendingUiTranslations();
    });
  }

  function t(text) {
    text = String(text == null ? "" : text);
    var dict = translationDictionaryFor(currentLanguage);
    if (dict && dict[text]) {
      var value = cleanTranslationValue(text, dict[text]);
      if (value) return value;
    }
    rememberUiTranslationSource(text);
    queueMissingUiTranslation(text);
    schedulePanelTranslationPrecache();
    return text;
  }

  function loadHidden() {
    try { return JSON.parse(localStorage.getItem(hiddenKey) || "{}"); } catch (e) { return {}; }
  }

  function saveHidden(map) {
    localStorage.setItem(hiddenKey, JSON.stringify(map || {}));
  }

  function extensionPath() {
    var raw = String(cs.getSystemPath(SystemPath.EXTENSION) || "");
    try { raw = decodeURI(raw); } catch (ignoreDecode) {}
    raw = raw.replace(/\\/g, "/");
    raw = raw.replace(/^file:\/\/\/?/i, "");
    raw = raw.replace(/^file:\/?/i, "");
    raw = raw.replace(/^\/([A-Za-z]:\/)/, "$1");
    return raw.replace(/\/+$/, "");
  }

  function hostEvalScript(expression) {
    return "(function(){try{$.evalFile(" + quote(extensionPath() + "/jsx/host.jsx") + ");if(typeof WFE==='undefined'||typeof WFE.runCommand!=='function')return 'Host bridge did not load.';return " + expression + ";}catch(e){return 'Host error: ' + (e&&e.message?e.message:e);}}())";
  }

  function ensureDirectory(fs, dirPath) {
    if (!dirPath || fs.existsSync(dirPath)) return;
    var parent = require("path").dirname(dirPath);
    if (parent && parent !== dirPath) ensureDirectory(fs, parent);
    try { fs.mkdirSync(dirPath); } catch (e) {}
  }

  function clampNumber(value, fallback, min, max, round) {
    value = Number(value);
    if (isNaN(value)) value = fallback;
    value = Math.max(min, Math.min(max, value));
    return round ? Math.round(value) : value;
  }

  function sleep(ms) {
    return new Promise(function (resolve) {
      setTimeout(resolve, ms);
    });
  }

  function nodeAvailable() {
    return typeof require === "function";
  }

  function liveCounterInstallId() {
    var id = "";
    var sharedId = "";
    var sharedFile = "";
    if (nodeAvailable()) {
      try {
        var fs = require("fs");
        var path = require("path");
        var os = require("os");
        var base = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
        var dir = path.join(base || extensionPath(), "WFV3");
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        sharedFile = path.join(dir, "live_counter_install_id.txt");
        if (fs.existsSync(sharedFile)) sharedId = String(fs.readFileSync(sharedFile, "utf8") || "").replace(/^\s+|\s+$/g, "");
      } catch (ignoreSharedRead) {
        sharedId = "";
        sharedFile = "";
      }
    }
    if (sharedId && /^[a-zA-Z0-9_.-]{12,80}$/.test(sharedId)) {
      try { localStorage.setItem(liveCounterInstallKey, sharedId); } catch (ignoreStoreSharedId) {}
      return sharedId;
    }
    try { id = localStorage.getItem(liveCounterInstallKey) || ""; } catch (ignoreReadId) {}
    if (id && /^[a-zA-Z0-9_.-]{12,80}$/.test(id)) {
      if (sharedFile) {
        try { require("fs").writeFileSync(sharedFile, id, "utf8"); } catch (ignoreWriteSharedExisting) {}
      }
      return id;
    }
    id = "wf_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 14);
    try { localStorage.setItem(liveCounterInstallKey, id); } catch (ignoreWriteId) {}
    if (sharedFile) {
      try { require("fs").writeFileSync(sharedFile, id, "utf8"); } catch (ignoreWriteSharedNew) {}
    }
    return id;
  }

  function appendQuery(url, params) {
    var parts = [];
    for (var key in params) {
      if (Object.prototype.hasOwnProperty.call(params, key)) {
        parts.push(encodeURIComponent(key) + "=" + encodeURIComponent(String(params[key] == null ? "" : params[key])));
      }
    }
    return url + (url.indexOf("?") === -1 ? "?" : "&") + parts.join("&");
  }

  function liveCounterGetJson(url, redirectsLeft, done) {
    if (!nodeAvailable()) { done(new Error("Node unavailable")); return; }
    try {
      var parsed = require("url").parse(url);
      var transport = parsed.protocol === "http:" ? require("http") : require("https");
      var finished = false;
      function finish(err, data) {
        if (finished) return;
        finished = true;
        done(err, data);
      }
      parsed.headers = { "User-Agent": "WFV3-LiveCounter/3.1.5" };
      var request = transport.get(parsed, function (res) {
        var location = res.headers && res.headers.location;
        if (location && res.statusCode >= 300 && res.statusCode < 400 && redirectsLeft > 0) {
          res.resume();
          if (/^\//.test(location)) location = parsed.protocol + "//" + parsed.host + location;
          liveCounterGetJson(location, redirectsLeft - 1, finish);
          return;
        }
        var body = "";
        res.setEncoding("utf8");
        res.on("data", function (chunk) { body += chunk; });
        res.on("end", function () {
          if (res.statusCode < 200 || res.statusCode >= 300) {
            finish(new Error("HTTP " + res.statusCode));
            return;
          }
          try {
            finish(null, JSON.parse(String(body || "").replace(/^\uFEFF/, "").replace(/^\u00EF\u00BB\u00BF/, "")));
          } catch (parseErr) {
            finish(parseErr);
          }
        });
      });
      request.setTimeout(12000, function () {
        request.abort();
        finish(new Error("Counter timeout"));
      });
      request.on("error", function (err) { finish(err); });
    } catch (e) {
      done(e);
    }
  }

  function compactCount(value) {
    var n = Number(value || 0);
    if (!isFinite(n)) n = 0;
    if (n >= 1000000) return (Math.round(n / 100000) / 10).toFixed(n >= 10000000 ? 0 : 1) + "M";
    if (n >= 1000) return (Math.round(n / 100) / 10).toFixed(n >= 10000 ? 0 : 1) + "K";
    return String(Math.max(0, Math.round(n)));
  }

  function renderLiveCounter(data, errorText) {
    var badge = document.getElementById("liveCounterBadge");
    var text = document.getElementById("liveCounterText");
    if (!badge || !text) return;
    badge.className = badge.className.replace(/\s?hidden/g, "").replace(/\s?error/g, "");
    if (!liveCounterEndpoint) {
      text.innerHTML = '<span class="live-counter-value">SETUP</span>';
      badge.setAttribute("title", "Paste your Google Apps Script Web App URL into js/live-counter-config.js");
      return;
    }
    if (errorText) {
      badge.className += " error";
      text.innerHTML = '<span class="live-counter-value">OFFLINE</span>';
      badge.setAttribute("title", errorText);
      return;
    }
    data = data || liveCounterLastData || {};
    var online = typeof data.online === "number" ? compactCount(data.online) : "--";
    var totalValue = typeof data.totalUsers === "number" ? data.totalUsers : data.total;
    var total = typeof totalValue === "number" ? compactCount(totalValue) : "--";
    text.innerHTML = '<span class="live-counter-value">' + online + '</span><span class="live-counter-label">' + esc(t("Live Users")) + '</span><span class="live-counter-sep"></span><span class="live-counter-value">' + total + '</span><span class="live-counter-label">' + esc(t("Total Users")) + '</span>';
    var titleParts = ["Anonymous WF users"];
    if (typeof data.activeToday === "number") titleParts.push("Today: " + compactCount(data.activeToday));
    if (typeof totalValue === "number") titleParts.push("Total users: " + compactCount(totalValue));
    if (typeof data.installs === "number") titleParts.push("Installs: " + compactCount(data.installs));
    if (typeof data.uninstalls === "number") titleParts.push("Uninstalls: " + compactCount(data.uninstalls));
    if (typeof data.downloads === "number") titleParts.push("Downloads: " + compactCount(data.downloads));
    badge.setAttribute("title", titleParts.join(" | "));
  }

  function pingLiveCounter() {
    if (!liveCounterEndpoint || !/^https?:\/\//i.test(liveCounterEndpoint)) return;
    var versionNode = document.querySelector(".logo-version");
    var url = appendQuery(liveCounterEndpoint, {
      action: "ping",
      installId: liveCounterInstallId(),
      version: versionNode ? versionNode.textContent : "V3.1.5",
      platform: navigator.platform || "",
      ts: Date.now()
    });
    liveCounterGetJson(url, 4, function (err, data) {
      if (err || !data || data.ok === false) {
        renderLiveCounter(null, err ? err.message : (data && data.error ? data.error : "Counter request failed"));
        return;
      }
      liveCounterLastData = data;
      renderLiveCounter(data, "");
    });
  }

  function startLiveCounter() {
    renderLiveCounter(null, "");
    if (!liveCounterEndpoint || !/^https?:\/\//i.test(liveCounterEndpoint)) return;
    setTimeout(pingLiveCounter, 2500 + Math.floor(Math.random() * 12000));
    if (liveCounterTimer) clearInterval(liveCounterTimer);
    liveCounterTimer = setInterval(pingLiveCounter, liveCounterPingInterval);
  }

  function compareVersions(a, b) {
    var pa = String(a || "0").replace(/^v/i, "").split(".");
    var pb = String(b || "0").replace(/^v/i, "").split(".");
    var len = Math.max(pa.length, pb.length);
    for (var i = 0; i < len; i++) {
      var na = parseInt(pa[i] || "0", 10);
      var nb = parseInt(pb[i] || "0", 10);
      if (isNaN(na)) na = 0;
      if (isNaN(nb)) nb = 0;
      if (na > nb) return 1;
      if (na < nb) return -1;
    }
    return 0;
  }

  function updateWorkDir(path, os) {
    var dir = path.join(localWfDataDir(path, os), "updates");
    ensureDirectory(require("fs"), dir);
    return dir;
  }

  function sha256File(fs, crypto, filePath) {
    var hash = crypto.createHash("sha256");
    hash.update(fs.readFileSync(filePath));
    return hash.digest("hex").toUpperCase();
  }

  function googleDriveFileId(url) {
    var text = String(url || "");
    var match = text.match(/\/file\/d\/([^/?#]+)/i) || text.match(/[?&]id=([^&#]+)/i);
    if (!match || !match[1]) return "";
    try { return decodeURIComponent(match[1]); } catch (ignoreDecodeDriveId) { return match[1]; }
  }

  function normalizeUpdateDownloadUrl(url) {
    var text = String(url || "").replace(/^\s+|\s+$/g, "");
    if (!/\/\/(?:drive|docs)\.google\.com\//i.test(text) && !/\/\/drive\.usercontent\.google\.com\//i.test(text)) return text;
    var id = googleDriveFileId(text);
    if (!id) return text;
    return "https://drive.usercontent.google.com/download?id=" + encodeURIComponent(id) + "&export=download&confirm=t";
  }

  function downloadUpdateFile(url, target, setStatus) {
    return downloadFileWithRetries(normalizeUpdateDownloadUrl(url), target, function (message) {
      if (setStatus) setStatus(String(message || "").replace(/^Downloading FFmpeg/i, "Downloading update"));
    }, 3);
  }

  function downloadFileWithRetries(url, target, setStatus, attempts) {
    var triesLeft = Math.max(1, parseInt(attempts || 1, 10));
    return new Promise(function (resolve, reject) {
      function attempt(index) {
        downloadFileWithProgress(url, target, setStatus)
          .then(resolve)
          ["catch"](function (error) {
            if (triesLeft <= 1) {
              reject(error);
              return;
            }
            triesLeft--;
            if (setStatus) setStatus("Connection dropped. Retrying download (" + (index + 1) + "/" + attempts + ")...");
            setTimeout(function () { attempt(index + 1); }, 900 + index * 900);
          });
      }
      attempt(1);
    });
  }

  function powershellQuote(value) {
    return "'" + String(value || "").replace(/'/g, "''") + "'";
  }

  function writeWindowsUpdaterScript(fs, path, zipPath, version, scriptDir) {
    var workDir = scriptDir || path.dirname(zipPath);
    var target = "";
    try { target = path.normalize(extensionPath()); } catch (ignoreExtensionPath) {}
    if (!target && process.env.APPDATA) target = path.join(process.env.APPDATA, "Adobe", "CEP", "extensions", "WorkflowEnhancerCEP");
    if (!target) throw new Error("Could not locate the current CEP extension folder.");
    var downloadsDir = path.dirname(zipPath);
    var safeVersion = String(version || "update").replace(/[^a-zA-Z0-9_.-]/g, "_");
    var extractDir = path.join(downloadsDir, "wf-v3-" + safeVersion);
    var logPath = path.join(workDir, "install_update.log");
    var scriptPath = path.join(workDir, "install_update.ps1");
    var script =
      "$ErrorActionPreference = \"Stop\"\r\n" +
      "$zip = " + powershellQuote(zipPath) + "\r\n" +
      "$target = " + powershellQuote(target) + "\r\n" +
      "$extract = " + powershellQuote(extractDir) + "\r\n" +
      "$log = " + powershellQuote(logPath) + "\r\n" +
      "function Write-UpdateLog($message) { Add-Content -LiteralPath $log -Value ((Get-Date -Format o) + ' ' + $message) }\r\n" +
      "Add-Type -AssemblyName System.Windows.Forms\r\n" +
      "try {\r\n" +
      "  Write-UpdateLog 'Update started.'\r\n" +
      "  while (Get-Process AfterFX -ErrorAction SilentlyContinue) { Start-Sleep -Seconds 2 }\r\n" +
      "  Get-CimInstance Win32_Process | Where-Object { $_.Name -match '^(python|pythonw|ffmpeg)\\.exe$' -and ($_.ExecutablePath -like ($target + '*') -or $_.CommandLine -like ('*' + $target + '*') -or $_.CommandLine -like '*WFV3*') } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }\r\n" +
      "  Start-Sleep -Seconds 1\r\n" +
      "  Remove-Item -LiteralPath $extract -Recurse -Force -ErrorAction SilentlyContinue\r\n" +
      "  New-Item -ItemType Directory -Path $extract -Force | Out-Null\r\n" +
      "  Expand-Archive -LiteralPath $zip -DestinationPath $extract -Force\r\n" +
      "  $source = Get-Item -LiteralPath $extract\r\n" +
      "  if (-not ((Test-Path -LiteralPath (Join-Path $source.FullName 'index.html')) -and (Test-Path -LiteralPath (Join-Path $source.FullName 'js\\app.js')))) {\r\n" +
      "    $source = Get-ChildItem -LiteralPath $extract -Directory -Recurse | Where-Object { (Test-Path -LiteralPath (Join-Path $_.FullName 'index.html')) -and (Test-Path -LiteralPath (Join-Path $_.FullName 'js\\app.js')) } | Select-Object -First 1\r\n" +
      "  }\r\n" +
      "  if (-not $source) { throw 'Could not find extension files inside the update ZIP.' }\r\n" +
      "  $installer = Join-Path $source.FullName 'install_windows.ps1'\r\n" +
      "  if (-not (Test-Path -LiteralPath $installer)) { throw 'install_windows.ps1 is missing from the update folder.' }\r\n" +
      "  Write-UpdateLog ('Running installer: ' + $installer)\r\n" +
      "  $proc = Start-Process -FilePath 'powershell.exe' -ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-File',$installer) -WorkingDirectory $source.FullName -Wait -PassThru\r\n" +
      "  if ($proc.ExitCode -ne 0) { throw ('Installer failed with exit code ' + $proc.ExitCode) }\r\n" +
      "  $cepCache = Join-Path $env:LOCALAPPDATA 'Temp\\cep_cache'\r\n" +
      "  Remove-Item -LiteralPath $cepCache -Recurse -Force -ErrorAction SilentlyContinue\r\n" +
      "  Write-UpdateLog 'Update installed.'\r\n" +
      "  [System.Windows.Forms.MessageBox]::Show(('WF V3 updated. Files are in Downloads: ' + $extract + '. Restart After Effects, then open Window > Extensions > WF V3.'), 'WF V3 Update') | Out-Null\r\n" +
      "} catch {\r\n" +
      "  Write-UpdateLog ('ERROR: ' + $_.Exception.Message)\r\n" +
      "  [System.Windows.Forms.MessageBox]::Show(('WF V3 update failed: ' + $_.Exception.Message), 'WF V3 Update') | Out-Null\r\n" +
      "}\r\n";
    fs.writeFileSync(scriptPath, script, "utf8");
    return scriptPath;
  }

  function startWindowsUpdater(scriptPath) {
    var childProcess = require("child_process");
    var child = childProcess.spawn("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", scriptPath], {
      detached: true,
      stdio: "ignore",
      windowsHide: true
    });
    child.unref();
  }

  function updateDownloadInfo(manifest) {
    if (!nodeAvailable()) return null;
    var fs = require("fs");
    var path = require("path");
    var os = require("os");
    var crypto = require("crypto");
    var home = "";
    try { home = os.homedir ? os.homedir() : ""; } catch (ignoreUpdateHome) {}
    home = home || process.env.USERPROFILE || process.env.HOME || extensionPath();
    var downloadsDir = path.join(home, "Downloads");
    var zipName = "wf-v3-" + String(manifest && manifest.version ? manifest.version : "update").replace(/[^a-zA-Z0-9_.-]/g, "_") + ".zip";
    return {
      fs: fs,
      path: path,
      os: os,
      crypto: crypto,
      downloadsDir: downloadsDir,
      zipName: zipName,
      zipPath: path.join(downloadsDir, zipName)
    };
  }

  function updateZipIsDownloaded(manifest) {
    try {
      var info = updateDownloadInfo(manifest);
      if (!info || !info.fs.existsSync(info.zipPath)) return false;
      if (manifest && manifest.sha256) {
        var actual = sha256File(info.fs, info.crypto, info.zipPath);
        if (actual !== String(manifest.sha256).replace(/\s+/g, "").toUpperCase()) return false;
      }
      return true;
    } catch (ignoreZipCheck) {
      return false;
    }
  }

  function downloadAndInstallUpdate(manifest, setStatus) {
    return new Promise(function (resolve, reject) {
      if (!nodeAvailable()) {
        reject(new Error("CEP Node access is not available, so the updater cannot download files."));
        return;
      }
      if (!manifest || !manifest.zipUrl || !/^https?:\/\//i.test(manifest.zipUrl)) {
        reject(new Error("Update manifest is missing zipUrl."));
        return;
      }
      var info = updateDownloadInfo(manifest);
      if (!info) {
        reject(new Error("Could not prepare the Downloads folder."));
        return;
      }
      ensureDirectory(info.fs, info.downloadsDir);
      if (setStatus) setStatus("Downloading update...");
      downloadUpdateFile(manifest.zipUrl, info.zipPath, setStatus)
        .then(function () {
          if (manifest.sha256) {
            if (setStatus) setStatus("Verifying update...");
            var actual = sha256File(info.fs, info.crypto, info.zipPath);
            if (actual !== String(manifest.sha256).replace(/\s+/g, "").toUpperCase()) {
              try { info.fs.unlinkSync(info.zipPath); } catch (ignoreBadUpdateZipDelete) {}
              var mismatch = new Error("Update files are not synced yet. Try again later. Creator: upload the newest ZIP and latest.json together.");
              mismatch.code = "WFV3_UPDATE_HASH_MISMATCH";
              throw mismatch;
            }
          }
          resolve({ zipPath: info.zipPath, downloaded: true });
        })
        ["catch"](reject);
    });
  }

  function updatePermissionHelp() {
    return "If update fails, open Edit > Preferences > Scripting & Expressions, enable Allow Scripts to Write Files and Access Network, then restart After Effects.";
  }

  function updateErrorText(error) {
    var message = error && error.message ? error.message : String(error || "Update failed.");
    if (error && error.code === "WFV3_UPDATE_HASH_MISMATCH") return message;
    return message + "\n\n" + updatePermissionHelp();
  }

  function showUpdateAvailable(manifest, manual) {
    var skipped = "";
    try { skipped = localStorage.getItem(updateSkipKey) || ""; } catch (ignoreSkipRead) {}
    var alreadyDownloaded = updateZipIsDownloaded(manifest);
    if (!manual && alreadyDownloaded && skipped && skipped === String(manifest.version || "")) return;
    var notes = manifest.notes ? "\n\n" + manifest.notes : "";
    var installNote = alreadyDownloaded
      ? "\n\nDownloaded: yes. Extract the ZIP from Downloads, open the extracted folder, then run install_windows.bat on Windows. On Mac, drag install_mac.command into Terminal and press Enter."
      : "\n\nDownloaded: no. This warning will keep showing until the ZIP is downloaded.";
    var body =
      '<div class="auto-subtitle-panel">' +
        '<div class="auto-subtitle-status" id="updateStatus">' + esc(alreadyDownloaded ? "Update ZIP already downloaded." : "New update available: V" + (manifest.version || "")) + '</div>' +
        '<pre class="auto-subtitle-details">' + esc("Installed: V" + appVersion + "\nLatest: V" + (manifest.version || "") + notes + installNote) + '</pre>' +
      '</div>';
    openModal("WF V3 Update", body,
      '<button class="mini-btn" id="updateSkip">Skip</button>' +
      '<button class="mini-btn" data-close="1">Later</button>' +
      '<button class="mini-btn primary" id="updateInstall">Download ZIP</button>',
      true
    );
    var status = document.getElementById("updateStatus");
    function setStatus(message, error) {
      if (!status) return;
      status.textContent = message || "";
      status.className = "auto-subtitle-status" + (error ? " error" : "");
    }
    document.getElementById("updateSkip").onclick = function () {
      if (updateZipIsDownloaded(manifest)) {
        try { localStorage.setItem(updateSkipKey, String(manifest.version || "")); } catch (ignoreSkipWrite) {}
      }
      closeModal();
    };
    document.getElementById("updateInstall").onclick = function () {
      var btn = document.getElementById("updateInstall");
      btn.disabled = true;
      downloadAndInstallUpdate(manifest, setStatus)
        .then(function (result) {
          try { localStorage.setItem(updateSkipKey, String(manifest.version || "")); } catch (ignoreDownloadedSkipWrite) {}
          setStatus("Update downloaded to: " + result.zipPath + ". Extract the ZIP, open the extracted folder, then run install_windows.bat on Windows. On Mac, drag install_mac.command into Terminal and press Enter.");
          toast("Update ZIP downloaded to Downloads.");
        })
        ["catch"](function (error) {
          btn.disabled = false;
          setStatus(updateErrorText(error), true);
        });
    };
  }

  function configuredUpdateManifest() {
    var manifest = updateConfig.manifest || updateConfig.latest || null;
    if (!manifest || typeof manifest !== "object") return null;
    return {
      version: manifest.version || "",
      zipUrl: manifest.zipUrl || manifest.url || manifest.downloadUrl || "",
      sha256: manifest.sha256 || manifest.hash || "",
      notes: manifest.notes || ""
    };
  }

  function handleUpdateManifest(data, manual) {
    if (!data || !data.version || compareVersions(data.version, appVersion) <= 0) {
      if (manual) toast("WF V3 is up to date.");
      return;
    }
    showUpdateAvailable(data, manual);
  }

  function checkForUpdates(manual) {
    var fallbackManifest = configuredUpdateManifest();
    if (!updateEndpoint || !/^https?:\/\//i.test(updateEndpoint)) {
      if (fallbackManifest) {
        handleUpdateManifest(fallbackManifest, manual);
        return;
      }
      if (manual) toast("Update URL is not configured in js/update-config.js. " + updatePermissionHelp(), true);
      return;
    }
    liveCounterGetJson(appendQuery(normalizeUpdateDownloadUrl(updateEndpoint), { t: Date.now() }), 4, function (err, data) {
      if (err || !data) {
        if (fallbackManifest) {
          handleUpdateManifest(fallbackManifest, manual);
          return;
        }
        if (manual) toast("Could not check for updates: " + (err && err.message ? err.message : "No response") + ". " + updatePermissionHelp(), true);
        return;
      }
      handleUpdateManifest(data, manual);
    });
  }

  function localWfDataDir(path, os) {
    var base = "";
    var platform = "";
    try { platform = process.platform || ""; } catch (ignorePlatform) {}
    try { base = process.env.LOCALAPPDATA || ""; } catch (ignoreEnv) {}
    if (!base && platform === "darwin") {
      try { base = path.join(os.homedir(), "Library", "Application Support"); } catch (ignoreMacHome) {}
    }
    if (!base) {
      try { base = path.join(os.homedir(), "AppData", "Local"); } catch (ignoreHome) {}
    }
    return path.join(base || extensionPath(), "WFV3");
  }

  function startFxHotkeyBridge() {
    if (fxHotkeyBridgeStarted || !nodeAvailable() || !/Win/i.test(navigator.platform || "")) return;
    fxHotkeyBridgeStarted = true;
    try {
      var childProcess = require("child_process");
      var path = require("path");
      var os = require("os");
      var fs = require("fs");
      var extPath = extensionPath();
      var helper = path.join(extPath, "server", "fx_hotkey_helper.py");
      if (!fs.existsSync(helper)) return;
      var dataDir = localWfDataDir(path, os);
      ensureDirectory(fs, dataDir);
      fxHotkeyFlagPath = path.join(dataDir, "fx_hotkey.flag");
      try {
        fxHotkeyLastMtime = fs.existsSync(fxHotkeyFlagPath) ? fs.statSync(fxHotkeyFlagPath).mtime.getTime() : 0;
      } catch (ignoreFlagTime) {
        fxHotkeyLastMtime = 0;
      }
      var pythonCandidates = [
        path.join(extPath, "python", "python.exe"),
        "python"
      ];
      var python = "";
      for (var i = 0; i < pythonCandidates.length; i++) {
        var candidate = pythonCandidates[i];
        if ((candidate.indexOf("\\") !== -1 || candidate.indexOf("/") !== -1) && !fs.existsSync(candidate)) continue;
        python = candidate;
        break;
      }
      if (!python) return;
      var child = childProcess.spawn(python, [helper, fxHotkeyFlagPath], {
        detached: true,
        stdio: "ignore",
        windowsHide: true
      });
      child.unref();
      setInterval(checkFxHotkeyFlag, 160);
    } catch (ignoreHotkeyBridge) {}
  }

  function checkFxHotkeyFlag() {
    if (!fxHotkeyFlagPath || fxHotkeyOpening || !nodeAvailable()) return;
    if (overlay.className.indexOf("hidden") === -1) return;
    try {
      var fs = require("fs");
      if (!fs.existsSync(fxHotkeyFlagPath)) return;
      var mtime = fs.statSync(fxHotkeyFlagPath).mtime.getTime();
      if (!mtime || mtime <= fxHotkeyLastMtime) return;
      fxHotkeyLastMtime = mtime;
      fxHotkeyOpening = true;
      run("getLayerSelectionState", {}, function (res) {
        fxHotkeyOpening = false;
        var count = res.ok && res.data ? parseInt(res.data.count, 10) : 0;
        if (count > 0) {
          openEffectSearch();
        } else {
          toast("Select a layer, then press Shift+E.", true);
        }
      }, true);
    } catch (ignoreHotkeyFlag) {
      fxHotkeyOpening = false;
    }
  }

  function autoSubtitleHealth() {
    return new Promise(function (resolve) {
      if (!nodeAvailable()) {
        resolve(false);
        return;
      }

      var http = require("http");
      var request = http.get("http://127.0.0.1:8787/health", function (response) {
        var chunks = [];
        response.on("data", function (chunk) { chunks.push(chunk); });
        response.on("end", function () {
          if (response.statusCode < 200 || response.statusCode >= 300) {
            resolve(false);
            return;
          }

          try {
            var Buffer = require("buffer").Buffer;
            var parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
            resolve(parsed && parsed.engine === "local-whisper");
          } catch (e) {
            resolve(false);
          }
        });
      });
      request.setTimeout(1200, function () {
        request.destroy();
        resolve(false);
      });
      request.on("error", function () { resolve(false); });
    });
  }

  function startAutoSubtitleServer() {
    if (autoSubtitleServerStarted || !nodeAvailable()) return;

    var childProcess = require("child_process");
    var path = require("path");
    var fs = require("fs");
    var extPath = extensionPath();
    var serverScript = path.join(extPath, "server", "local_whisper_server.py");
    if (!fs.existsSync(serverScript)) {
      autoSubtitleServerError = "Auto Subtitle server file is missing: " + serverScript;
      return;
    }
    var isMac = /Mac/i.test(navigator.platform || "");
    var pythonCandidates = [
      { command: process.env.AFST_PYTHON, args: [] },
      { command: path.join(extPath, "python", "python.exe"), args: [] },
      { command: path.join(extPath, "python", "bin", "python3"), args: [] },
      { command: path.join(extPath, "runtime", "python.exe"), args: [] },
      { command: path.join(extPath, "runtime", "bin", "python3"), args: [] },
      { command: "/Library/Frameworks/Python.framework/Versions/3.12/bin/python3", args: [] },
      { command: "/Library/Frameworks/Python.framework/Versions/Current/bin/python3", args: [] },
      { command: "/opt/homebrew/bin/python3", args: [] },
      { command: "/usr/local/bin/python3", args: [] },
      { command: "/usr/bin/python3", args: [] },
      { command: "python", args: [] },
      { command: "py", args: ["-3"] },
      { command: "python3", args: [] }
    ].filter(Boolean);
    var logDir = path.join(process.env.LOCALAPPDATA || extPath, "AutoAISubtitles");
    var logFile = path.join(logDir, "server.log");

    var env = {};
    Object.keys(process.env).forEach(function (key) {
      env[key] = process.env[key];
    });
    env.HOST = "127.0.0.1";
    env.PORT = "8787";
    env.LOCAL_WHISPER_MODEL = "base";
    env.MAX_UPLOAD_MB = "200";

    try { ensureDirectory(fs, logDir); } catch (ignoreLogDir) {}

    for (var i = 0; i < pythonCandidates.length; i++) {
      var candidate = pythonCandidates[i];
      if (!candidate || !candidate.command) continue;
      try {
        if (candidate.command.indexOf("\\") !== -1 || candidate.command.indexOf("/") !== -1) {
          if (!fs.existsSync(candidate.command)) continue;
        }
        if (childProcess.spawnSync) {
          var check = childProcess.spawnSync(candidate.command, candidate.args.concat(["--version"]), { windowsHide: true });
          if (check && (check.error || (typeof check.status === "number" && check.status !== 0))) continue;
        }
        var logHandle = "ignore";
        try { logHandle = fs.openSync(logFile, "a"); } catch (ignoreLogOpen) {}
        var child = childProcess.spawn(candidate.command, candidate.args.concat([serverScript]), {
          cwd: extPath,
          detached: true,
          stdio: ["ignore", logHandle, logHandle],
          windowsHide: true,
          env: env
        });
        child.on("error", function (err) {
          autoSubtitleServerStarted = false;
          autoSubtitleServerError = "Could not start Python for Auto Subtitles: " + (err && err.message ? err.message : err);
        });
        child.unref();
        autoSubtitleServerStarted = true;
        autoSubtitleServerError = "";
        return;
      } catch (e) {}
    }
    autoSubtitleServerError = isMac
      ? "Python 3 was not found. Run install_mac.command from the extension folder, then restart After Effects. Log: " + logFile
      : "Python 3 was not found. Run install_windows.bat again, or set AFST_PYTHON to python.exe. Log: " + logFile;
  }

  function ensureAutoSubtitleServer(setStatus) {
    return autoSubtitleHealth().then(function (ready) {
      if (ready) return true;
      if (!nodeAvailable()) throw new Error("CEP Node access is not available. Reinstall the extension and restart After Effects.");
      setStatus(autoSubtitleProgressText(12, "Starting local subtitle engine..."));
      startAutoSubtitleServer();
      if (autoSubtitleServerError) throw new Error(autoSubtitleServerError);

      var attempt = 0;
      function checkAgain() {
        attempt++;
        return sleep(2500).then(autoSubtitleHealth).then(function (ok) {
          if (ok) return true;
          if (attempt >= 240) throw new Error(autoSubtitleServerError || "Could not start the local speech engine. Restart After Effects and try again.");
          setStatus(autoSubtitleProgressText(Math.min(30, 12 + attempt), "Preparing local subtitle tools..."));
          return checkAgain();
        });
      }
      return checkAgain();
    });
  }

  function autoSubtitleBasename(path) {
    return String(path).replace(/\\/g, "/").split("/").pop();
  }

  function autoSubtitleMime(path) {
    var ext = String(path).split(".").pop().toLowerCase();
    var map = {
      mp3: "audio/mpeg",
      mp4: "video/mp4",
      mpeg: "audio/mpeg",
      mpga: "audio/mpeg",
      m4a: "audio/mp4",
      wav: "audio/wav",
      webm: "audio/webm",
      mov: "video/quicktime"
    };
    return map[ext] || "application/octet-stream";
  }

  function autoSubtitleLanguageOptions(kind) {
    var html = kind === "source" ? '<option value="">Auto Detect</option>' : '<option value="original">Original / Auto Detect</option>';
    for (var i = 0; i < languageOptions.length; i++) {
      html += '<option value="' + languageOptions[i].code + '">' + languageOptions[i].label + '</option>';
    }
    return html;
  }

  function autoSubtitleProgressText(percent, message) {
    var safe = Math.max(0, Math.min(100, Math.round(percent)));
    var text = "[" + ("  " + safe).slice(-3) + "%] " + message;
    if (autoSubtitleProgressStartedAt && safe > 0 && safe < 100) {
      var elapsed = Math.max(1, (Date.now() - autoSubtitleProgressStartedAt) / 1000);
      text += " - working " + formatAutoSubtitleEta(elapsed);
    }
    return text;
  }

  function formatAutoSubtitleEta(seconds) {
    seconds = Math.max(1, Math.round(seconds));
    var minutes = Math.floor(seconds / 60);
    var rest = seconds % 60;
    if (minutes <= 0) return rest + " sec";
    return minutes + " min " + rest + " sec";
  }

  function startAutoSubtitleProgress(setStatus, startPercent, maxPercent, message) {
    var percent = startPercent;
    var lastStepAt = Date.now();
    setStatus(autoSubtitleProgressText(percent, message));
    return setInterval(function () {
      var now = Date.now();
      var interval = percent < 80 ? 1400 : 4200;
      if (percent < maxPercent && now - lastStepAt >= interval) {
        percent++;
        lastStepAt = now;
      }
      var displayMessage = percent >= maxPercent ? message.replace(/\.\.\.$/, "") + "... still working" : message;
      setStatus(autoSubtitleProgressText(percent, displayMessage));
    }, 1000);
  }

  function autoSubtitleReadFile(path) {
    var fs = require("fs");
    if (!fs.existsSync(path)) {
      throw new Error("Media file was not found:\n" + path);
    }
    var stats = fs.statSync(path);
    var maxBytes = 200 * 1024 * 1024;
    if (stats.size > maxBytes) {
      throw new Error("The selected media file is " + (stats.size / 1024 / 1024).toFixed(1) + " MB. Use a smaller file.");
    }
    return fs.readFileSync(path);
  }

  function wfPlatform() {
    try { return process.platform || ""; } catch (ignorePlatform) {}
    return /Mac/i.test(navigator.platform || "") ? "darwin" : (/Win/i.test(navigator.platform || "") ? "win32" : "");
  }

  function ffmpegToolDir(path, os) {
    return path.join(localWfDataDir(path, os), "tools", "ffmpeg");
  }

  function ffmpegBinaryName() {
    return wfPlatform() === "win32" ? "ffmpeg.exe" : "ffmpeg";
  }

  function copyFileCompat(fs, from, to) {
    try {
      if (fs.copyFileSync) {
        fs.copyFileSync(from, to);
        return;
      }
    } catch (ignoreCopyFile) {}
    fs.writeFileSync(to, fs.readFileSync(from));
  }

  function findFileRecursive(fs, path, root, fileName, maxDepth) {
    if (!root || maxDepth < 0) return "";
    var items = [];
    try { items = fs.readdirSync(root); } catch (ignoreReadDir) { return ""; }
    for (var i = 0; i < items.length; i++) {
      var full = path.join(root, items[i]);
      var stat = null;
      try { stat = fs.statSync(full); } catch (ignoreStat) {}
      if (!stat) continue;
      if (stat.isFile && stat.isFile() && items[i].toLowerCase() === fileName.toLowerCase()) return full;
      if (stat.isDirectory && stat.isDirectory()) {
        var nested = findFileRecursive(fs, path, full, fileName, maxDepth - 1);
        if (nested) return nested;
      }
    }
    return "";
  }

  function verifyFfmpegCommand(command) {
    try {
      var childProcess = require("child_process");
      var result = childProcess.spawnSync(command, ["-version"], { encoding: "utf8", windowsHide: true });
      if (result && result.status === 0) return true;
    } catch (ignoreVerifyFfmpeg) {}
    return false;
  }

  function ffmpegCandidates() {
    if (!nodeAvailable()) return [];
    var path = require("path");
    var os = require("os");
    var fs = require("fs");
    var toolDir = ffmpegToolDir(path, os);
    var name = ffmpegBinaryName();
    var candidates = [
      path.join(toolDir, name),
      path.join(extensionPath(), "tools", "ffmpeg", name)
    ];
    if (wfPlatform() === "darwin") {
      candidates.push("/opt/homebrew/bin/ffmpeg");
      candidates.push("/usr/local/bin/ffmpeg");
      candidates.push("/usr/bin/ffmpeg");
      candidates.push("ffmpeg");
    } else {
      candidates.push("ffmpeg.exe");
      candidates.push("ffmpeg");
    }
    var out = [];
    var seen = {};
    for (var i = 0; i < candidates.length; i++) {
      var c = candidates[i];
      if (!c || seen[c]) continue;
      seen[c] = true;
      if ((c.indexOf("\\") !== -1 || c.indexOf("/") !== -1) && !fs.existsSync(c)) continue;
      out.push(c);
    }
    return out;
  }

  function findFfmpegCommand() {
    var candidates = ffmpegCandidates();
    for (var i = 0; i < candidates.length; i++) {
      if (verifyFfmpegCommand(candidates[i])) return candidates[i];
    }
    return "";
  }

  function ffmpegDownloadUrl() {
    var platform = wfPlatform();
    if (platform === "win32") return "https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip";
    if (platform === "darwin") {
      var arch = "amd64";
      try { arch = require("os").arch() === "arm64" ? "arm64" : "amd64"; } catch (ignoreArch) {}
      return "https://ffmpeg.martin-riedl.de/redirect/latest/macos/" + arch + "/release/ffmpeg.zip";
    }
    return "";
  }

  function spawnCollect(command, args, options, onData) {
    return new Promise(function (resolve, reject) {
      var childProcess = require("child_process");
      var stdout = "";
      var stderr = "";
      var child = null;
      var spawnOptions = {};
      var onChild = null;
      var cancelMessage = "Process stopped.";
      var key;
      options = options || {};
      for (key in options) {
        if (!Object.prototype.hasOwnProperty.call(options, key)) continue;
        if (key === "onChild") onChild = options[key];
        else if (key === "cancelMessage") cancelMessage = options[key];
        else spawnOptions[key] = options[key];
      }
      try {
        child = childProcess.spawn(command, args || [], spawnOptions);
      } catch (spawnError) {
        reject(spawnError);
        return;
      }
      if (onChild) {
        try { onChild(child); } catch (ignoreOnChild) {}
      }
      child.stdout.on("data", function (chunk) {
        var text = chunk.toString();
        stdout += text;
        if (onData) onData(text, "stdout");
      });
      child.stderr.on("data", function (chunk) {
        var text = chunk.toString();
        stderr += text;
        if (onData) onData(text, "stderr");
      });
      child.on("error", reject);
      child.on("close", function (code) {
        if (code === 0) resolve({ stdout: stdout, stderr: stderr, code: code });
        else if (child.killed) reject(new Error(cancelMessage));
        else reject(new Error((stderr || stdout || (command + " failed with code " + code)).replace(/^\s+|\s+$/g, "")));
      });
    });
  }

  function downloadFileWithProgress(url, target, setStatus) {
    return new Promise(function (resolve, reject) {
      var fs = require("fs");
      var parsed = require("url").parse(url);
      var transport = parsed.protocol === "http:" ? require("http") : require("https");
      var file = fs.createWriteStream(target);
      var finished = false;
      function finish(err) {
        if (finished) return;
        finished = true;
        try { file.close(); } catch (ignoreClose) {}
        if (err) {
          try { fs.unlinkSync(target); } catch (ignoreUnlink) {}
          reject(err);
        } else {
          resolve(target);
        }
      }
      var request = transport.get(parsed, function (response) {
        var location = response.headers && response.headers.location;
        if (location && response.statusCode >= 300 && response.statusCode < 400) {
          response.resume();
          try { file.close(); } catch (ignoreRedirectClose) {}
          try { fs.unlinkSync(target); } catch (ignoreRedirectUnlink) {}
          if (/^\//.test(location)) location = parsed.protocol + "//" + parsed.host + location;
          downloadFileWithProgress(location, target, setStatus).then(resolve)["catch"](reject);
          return;
        }
        if (response.statusCode < 200 || response.statusCode >= 300) {
          response.resume();
          finish(new Error("FFmpeg download failed: HTTP " + response.statusCode));
          return;
        }
        var total = parseInt(response.headers["content-length"] || "0", 10);
        var done = 0;
        response.on("data", function (chunk) {
          done += chunk.length;
          if (setStatus && total > 0) {
            setStatus("Downloading FFmpeg... " + Math.min(99, Math.round((done / total) * 100)) + "%");
          }
        });
        response.pipe(file);
        file.on("finish", function () { finish(); });
      });
      request.setTimeout(120000, function () {
        request.abort();
        finish(new Error("FFmpeg download timed out."));
      });
      request.on("error", finish);
      file.on("error", finish);
    });
  }

  function extractFfmpegZip(zipPath, extractDir, setStatus) {
    var platform = wfPlatform();
    if (setStatus) setStatus("Extracting FFmpeg...");
    if (platform === "win32") {
      return spawnCollect("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", "Expand-Archive -LiteralPath $args[0] -DestinationPath $args[1] -Force", zipPath, extractDir], { windowsHide: true });
    }
    return spawnCollect("unzip", ["-o", zipPath, "-d", extractDir], { windowsHide: true });
  }

  function ensureFfmpegDownloaded(setStatus) {
    return new Promise(function (resolve, reject) {
      if (!nodeAvailable()) {
        reject(new Error("CEP Node access is not available, so FFmpeg cannot be downloaded."));
        return;
      }
      var existing = findFfmpegCommand();
      if (existing) {
        resolve(existing);
        return;
      }
      var url = ffmpegDownloadUrl();
      if (!url) {
        reject(new Error("Automatic FFmpeg download is not configured for this operating system. Install FFmpeg and restart AE."));
        return;
      }
      var fs = require("fs");
      var path = require("path");
      var os = require("os");
      var toolDir = ffmpegToolDir(path, os);
      var workDir = path.join(toolDir, "download");
      var zipPath = path.join(workDir, "ffmpeg.zip");
      var binaryPath = path.join(toolDir, ffmpegBinaryName());
      try {
        ensureDirectory(fs, toolDir);
        if (fs.existsSync(workDir)) clearDirectoryContents(fs, path, workDir);
        ensureDirectory(fs, workDir);
      } catch (dirError) {
        reject(new Error("Could not prepare FFmpeg folder: " + (dirError && dirError.message ? dirError.message : dirError)));
        return;
      }
      downloadFileWithProgress(url, zipPath, setStatus)
        .then(function () { return extractFfmpegZip(zipPath, workDir, setStatus); })
        .then(function () {
          var found = findFileRecursive(fs, path, workDir, ffmpegBinaryName(), 8);
          if (!found) throw new Error("Downloaded FFmpeg ZIP did not contain " + ffmpegBinaryName() + ".");
          copyFileCompat(fs, found, binaryPath);
          if (wfPlatform() !== "win32") {
            try { fs.chmodSync(binaryPath, 493); } catch (ignoreChmod) {}
          }
          try { clearDirectoryContents(fs, path, workDir); } catch (ignoreCleanupFfmpegDownload) {}
          if (!verifyFfmpegCommand(binaryPath)) throw new Error("Downloaded FFmpeg could not be launched.");
          if (setStatus) setStatus("Interpolate ready.");
          resolve(binaryPath);
        })
        ["catch"](reject);
    });
  }

  function formatSecondsCompact(seconds) {
    seconds = Math.max(0, Number(seconds) || 0);
    var minutes = Math.floor(seconds / 60);
    var rest = seconds - (minutes * 60);
    if (minutes <= 0) return rest.toFixed(2) + " sec";
    return minutes + " min " + rest.toFixed(1) + " sec";
  }

  function parseFfmpegTime(text) {
    var match = /time=(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(String(text || ""));
    if (!match) return -1;
    return (parseInt(match[1], 10) * 3600) + (parseInt(match[2], 10) * 60) + parseFloat(match[3]);
  }

  function runFfmpegWithProgress(args, duration, setStatus, label, onChild) {
    return ensureFfmpegDownloaded(setStatus).then(function (ffmpeg) {
      var lastPercent = -1;
      return spawnCollect(ffmpeg, args, {
        windowsHide: true,
        onChild: onChild,
        cancelMessage: (label || "Processing") + " stopped."
      }, function (text, stream) {
        if (stream !== "stderr" || !setStatus || !duration) return;
        var current = parseFfmpegTime(text);
        if (current < 0) return;
        var percent = Math.max(0, Math.min(99, Math.round((current / duration) * 100)));
        if (percent !== lastPercent) {
          lastPercent = percent;
          setStatus((label || "Processing") + "... " + percent + "%");
        }
      });
    });
  }

  function cleanProcessError(error, fallback) {
    var text = error && error.message ? error.message : String(error || "");
    text = text.replace(/\r/g, "\n");
    if (/ffmpeg version|configuration:|libav|Output #\d|Input #\d/i.test(text)) {
      return fallback || "Media processing failed. Try another clip or install FFmpeg again.";
    }
    var lines = text.split(/\n+/);
    var keep = [];
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].replace(/^\s+|\s+$/g, "");
      if (!line) continue;
      if (/^(ffmpeg version|configuration:|built with|libav|libsw|libpostproc|Input #|Output #|Stream #|Metadata:|Duration:)/i.test(line)) continue;
      keep.push(line);
    }
    text = keep.join("\n").replace(/^\s+|\s+$/g, "");
    if (!text) text = fallback || "Something failed. Try again.";
    if (text.length > 420) text = text.slice(0, 420).replace(/\s+\S*$/, "") + "...";
    return text;
  }

  function mediaWorkDir(path, os, name) {
    var dir = path.join(localWfDataDir(path, os), name || "media-temp");
    ensureDirectory(require("fs"), dir);
    return dir;
  }

  function uniqueOutputPath(fs, path, folder, baseName, suffix, ext) {
    var safeBase = String(baseName || "media").replace(/[\\\/:*?"<>|]+/g, "_").replace(/\.[^.]+$/, "");
    var candidate = path.join(folder, safeBase + suffix + ext);
    var n = 2;
    while (fs.existsSync(candidate)) {
      candidate = path.join(folder, safeBase + suffix + "_" + n + ext);
      n++;
    }
    return candidate;
  }

  function prepareSelectedRangeMedia(source, setStatus, label) {
    return new Promise(function (resolve, reject) {
      if (!source || !source.path) {
        reject(new Error("No media source was selected."));
        return;
      }
      if (!source.canTrimSelectedRange || !(Number(source.trimDuration) > 0)) {
        resolve(source);
        return;
      }
      var fs = require("fs");
      var path = require("path");
      var os = require("os");
      var dir = mediaWorkDir(path, os, "selected-ranges");
      var out = uniqueOutputPath(fs, path, dir, autoSubtitleBasename(source.path), "_selected_range", ".wav");
      var start = Math.max(0, Number(source.trimStart) || 0);
      var duration = Math.max(0.1, Number(source.trimDuration) || Number(source.visibleDuration) || 0.1);
      if (setStatus) setStatus("Preparing selected range: " + formatSecondsCompact(duration));
      runFfmpegWithProgress([
        "-y",
        "-ss", String(start),
        "-i", source.path,
        "-t", String(duration),
        "-vn",
        "-ac", "1",
        "-ar", "44100",
        "-c:a", "pcm_s16le",
        out
      ], duration, setStatus, "Preparing selected range")
        .then(function () {
          var prepared = {};
          for (var key in source) {
            if (Object.prototype.hasOwnProperty.call(source, key)) prepared[key] = source[key];
          }
          prepared.originalPath = source.path;
          prepared.path = out;
          prepared.trimmedInput = true;
          prepared.processingStartTime = source.layerInPoint;
          prepared.processingDuration = duration;
          if (setStatus) setStatus((label || "Media") + " selected range ready.");
          resolve(prepared);
        })
        ["catch"](reject);
    });
  }

  function interpolateOutputPath(source, fps) {
    var fs = require("fs");
    var path = require("path");
    var folder = defaultInterpolateOutputDir(path, require("os"));
    ensureDirectory(fs, folder);
    return uniqueOutputPath(fs, path, folder, autoSubtitleBasename(source.path), "_interpolated_" + fps + "fps", ".mp4");
  }

  function interpolateInputExtension(sourcePath) {
    var ext = String(sourcePath || "").replace(/\\/g, "/").split("/").pop().split(".").pop().toLowerCase();
    if (!ext || ext.length > 8 || /[^a-z0-9]/.test(ext)) return ".mp4";
    return "." + ext;
  }

  function prepareInterpolateInput(fs, path, sourcePath) {
    var jobDir = path.join(mediaWorkDir(path, require("os"), "interpolate-temp"), "job_" + Date.now() + "_" + Math.floor(Math.random() * 100000));
    ensureDirectory(fs, jobDir);
    var inputPath = path.join(jobDir, "input" + interpolateInputExtension(sourcePath));
    try { if (fs.existsSync(inputPath)) fs.unlinkSync(inputPath); } catch (ignoreRemoveInput) {}
    try {
      fs.linkSync(sourcePath, inputPath);
    } catch (linkError) {
      if (fs.copyFileSync) fs.copyFileSync(sourcePath, inputPath);
      else fs.writeFileSync(inputPath, fs.readFileSync(sourcePath));
    }
    return { path: inputPath, jobDir: jobDir };
  }

  function cleanupInterpolateInput(fs, path, jobDir) {
    if (!jobDir) return;
    try { clearDirectoryContents(fs, path, jobDir); } catch (ignoreClearInterpolateJob) {}
    try { fs.rmdirSync(jobDir); } catch (ignoreRemoveInterpolateJob) {}
  }

  function ffmpegNumber(value, fallback) {
    value = Number(value);
    if (isNaN(value) || !isFinite(value)) value = Number(fallback) || 0;
    return String(Math.max(0, value).toFixed(6)).replace(/\.?0+$/, "");
  }

  function interpolateFilter(fps) {
    return "minterpolate=fps=" + ffmpegNumber(fps, 60) + ":mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1";
  }

  var ffmpegEncoderCache = {};

  function ffmpegEncoderText(ffmpeg) {
    if (ffmpegEncoderCache[ffmpeg]) return ffmpegEncoderCache[ffmpeg];
    var text = "";
    try {
      var childProcess = require("child_process");
      var result = childProcess.spawnSync(ffmpeg, ["-hide_banner", "-encoders"], { encoding: "utf8", windowsHide: true });
      text = String(result.stdout || "") + "\n" + String(result.stderr || "");
    } catch (ignoreEncoderList) {}
    ffmpegEncoderCache[ffmpeg] = text;
    return text;
  }

  function ffmpegHasEncoder(ffmpeg, name) {
    var text = ffmpegEncoderText(ffmpeg);
    if (!text) return false;
    var escaped = String(name).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp("(^|\\n)\\s*[A-Z\\.]{6}\\s+" + escaped + "\\b", "i").test(text);
  }

  function interpolateEncoderModes(ffmpeg) {
    return ["mpeg4"];
  }

  function interpolateEncoderLabel(mode) {
    if (mode === "mpeg4") return "Fast MPEG-4";
    if (mode === "libx264") return "H.264 libx264";
    return "H.264 " + mode;
  }

  function interpolateEncoderArgs(mode) {
    if (mode === "libx264") {
      return [
        "-c:v", "libx264",
        "-preset", "veryfast",
        "-crf", "12",
        "-pix_fmt", "yuv420p",
        "-max_muxing_queue_size", "1024",
        "-c:a", "aac",
        "-b:a", "192k",
        "-movflags", "+faststart"
      ];
    }
    if (/^h264_/.test(mode)) {
      return [
        "-c:v", mode,
        "-b:v", "50M",
        "-pix_fmt", "yuv420p",
        "-max_muxing_queue_size", "1024",
        "-c:a", "aac",
        "-b:a", "192k",
        "-movflags", "+faststart"
      ];
    }
    return [
      "-c:v", "mpeg4",
      "-qscale:v", "1",
      "-c:a", "copy"
    ];
  }

  function isFfmpegStopped(error) {
    return /stopped|killed|terminated/i.test(error && error.message ? error.message : String(error || ""));
  }

  function interpolateArgs(inputPath, output, source, fps, encoderMode) {
    var start = Math.max(0, Number(source.trimStart) || 0);
    var duration = Math.max(0.1, Number(source.trimDuration) || Number(source.sourceDuration) || Number(source.visibleDuration) || 0.1);
    var shouldTrim = !!source.canTrimSelectedRange && duration > 0;
    var args = ["-y", "-nostdin", "-hide_banner"];
    if (shouldTrim && start > 0) {
      args.push("-ss", ffmpegNumber(start, 0));
    }
    args = args.concat(["-i", inputPath]);
    if (shouldTrim) {
      args = args.concat(["-t", ffmpegNumber(duration, 0.1)]);
    }
    return args.concat([
      "-vf", interpolateFilter(fps)
    ], interpolateEncoderArgs(encoderMode), [
      output
    ]);
  }

  function runInterpolateFfmpeg(source, fps, setStatus, onChild) {
    var fs = require("fs");
    var path = require("path");
    var output = interpolateOutputPath(source, fps);
    var preparedInput = prepareInterpolateInput(fs, path, source.path);
    var duration = Math.max(0.1, Number(source.trimDuration) || Number(source.sourceDuration) || Number(source.visibleDuration) || 0.1);

    return ensureFfmpegDownloaded(setStatus).then(function (ffmpeg) {
      var modes = interpolateEncoderModes(ffmpeg);
      var attempt = 0;

      function runNext(previousError) {
        if (attempt >= modes.length) {
          if (previousError) throw previousError;
          throw new Error("No compatible FFmpeg video encoder was found.");
        }
        var mode = modes[attempt++];
        if (setStatus) {
          setStatus("Creating interpolated video with " + interpolateEncoderLabel(mode) + "...");
        }
        return runFfmpegWithProgress(interpolateArgs(preparedInput.path, output, source, fps, mode), duration, setStatus, "Interpolating", onChild)
          ["catch"](function (error) {
            if (isFfmpegStopped(error)) throw error;
            if (attempt >= modes.length) throw error;
            if (setStatus) setStatus(interpolateEncoderLabel(mode) + " failed. Trying " + interpolateEncoderLabel(modes[attempt]) + "...");
            return runNext(error);
          });
      }

      return runNext(null);
    }).then(function () {
      cleanupInterpolateInput(fs, path, preparedInput.jobDir);
      return output;
    }, function (error) {
      cleanupInterpolateInput(fs, path, preparedInput.jobDir);
      throw error;
    });
  }

  function multipartField(boundary, name, value) {
    var Buffer = require("buffer").Buffer;
    return Buffer.from(
      "--" + boundary + "\r\n" +
      "Content-Disposition: form-data; name=\"" + name + "\"\r\n\r\n" +
      value + "\r\n",
      "utf8"
    );
  }

  function multipartFile(boundary, name, filename, mimeType, data) {
    var Buffer = require("buffer").Buffer;
    return Buffer.concat([
      Buffer.from(
        "--" + boundary + "\r\n" +
        "Content-Disposition: form-data; name=\"" + name + "\"; filename=\"" + filename.replace(/"/g, "") + "\"\r\n" +
        "Content-Type: " + mimeType + "\r\n\r\n",
        "utf8"
      ),
      data,
      Buffer.from("\r\n", "utf8")
    ]);
  }

  function requestAutoSubtitles(source, settings, setStatus) {
    return new Promise(function (resolve, reject) {
      if (!nodeAvailable()) {
        reject(new Error("CEP Node networking is not available. Reinstall the extension and restart AE."));
        return;
      }

      var fileBuffer;
      try {
        fileBuffer = autoSubtitleReadFile(source.path);
      } catch (e) {
        reject(e);
        return;
      }

      var Buffer = require("buffer").Buffer;
      var Url = require("url").URL;
      var parsedUrl = new Url(autoSubtitleEndpoint);
      var transport = parsedUrl.protocol === "http:" ? require("http") : require("https");
      var boundary = "----WFEAS" + Date.now().toString(16);
      var needsTranslate = settings.outputLanguage && settings.outputLanguage !== "original";
      var progressTimer = null;
      var parts = [
        multipartField(boundary, "language", settings.sourceLanguage || ""),
        multipartField(boundary, "outputLanguage", settings.outputLanguage || "original"),
        multipartField(boundary, "task", "transcribe"),
        multipartField(boundary, "maxChars", "42"),
        multipartField(boundary, "maxWords", String(settings.maxWords)),
        multipartField(boundary, "maxSeconds", String(settings.maxSeconds)),
        multipartFile(boundary, "file", autoSubtitleBasename(source.path), autoSubtitleMime(source.path), fileBuffer),
        Buffer.from("--" + boundary + "--\r\n", "utf8")
      ];

      var body = Buffer.concat(parts);
      var request = transport.request({
        method: "POST",
        hostname: parsedUrl.hostname,
        port: parsedUrl.port || 80,
        path: parsedUrl.pathname + parsedUrl.search,
        headers: {
          "Content-Type": "multipart/form-data; boundary=" + boundary,
          "Content-Length": body.length
        }
      }, function (response) {
        var chunks = [];
        response.on("data", function (chunk) { chunks.push(chunk); });
        response.on("end", function () {
          if (progressTimer) clearInterval(progressTimer);
          var responseText = Buffer.concat(chunks).toString("utf8");
          if (response.statusCode >= 200 && response.statusCode < 300) {
            try {
              resolve(JSON.parse(responseText));
            } catch (e) {
              reject(new Error("Subtitle server response was not JSON."));
            }
            return;
          }

          var message = "Subtitle server failed (" + response.statusCode + ").";
          try {
            var parsed = JSON.parse(responseText);
            if (parsed && parsed.error) message += "\n" + (parsed.error.message || parsed.error);
          } catch (ignore) {
            if (responseText) message += "\n" + responseText;
          }
          reject(new Error(message));
        });
      });
      request.on("error", function (error) {
        if (progressTimer) clearInterval(progressTimer);
        reject(new Error("Could not reach subtitle server at " + autoSubtitleEndpoint + ".\n" + (error.message || String(error))));
      });

      setStatus(autoSubtitleProgressText(35, "Uploading media..."));
      progressTimer = startAutoSubtitleProgress(setStatus, 40, 90, needsTranslate ? "Transcribing and translating..." : "Transcribing locally...");
      request.write(body);
      request.end();
    });
  }

  function parseLastJsonLine(text) {
    var lines = String(text || "").split(/\r?\n/);
    for (var i = lines.length - 1; i >= 0; i--) {
      var line = lines[i].replace(/^\s+|\s+$/g, "");
      if (!line || line.charAt(0) !== "{") continue;
      try {
        return JSON.parse(line);
      } catch (ignore) {}
    }
    return null;
  }

  function backgroundPythonCandidates(extPath, path) {
    return [
      { command: process.env.WFE_BG_PYTHON, args: [] },
      { command: path.join(extPath, "python", "python.exe"), args: [] },
      { command: path.join(extPath, "python", "bin", "python3"), args: [] },
      { command: "py", args: ["-3.12"] },
      { command: "py", args: ["-3.11"] },
      { command: "py", args: ["-3.10"] },
      { command: "python", args: [] },
      { command: "python3", args: [] }
    ].filter(function (candidate) {
      return candidate && candidate.command;
    });
  }

  function runBackgroundHelper(helperArgs, setStatus) {
    return new Promise(function (resolve, reject) {
      if (!nodeAvailable()) {
        reject(new Error("CEP Node access is not available. Reinstall the extension and restart After Effects."));
        return;
      }

      var childProcess = require("child_process");
      var path = require("path");
      var fs = require("fs");
      var extPath = extensionPath();
      var helper = path.join(extPath, "server", "bg_remove_helper.py");
      if (!fs.existsSync(helper)) {
        reject(new Error("Background remover helper is missing: " + helper));
        return;
      }

      var candidates = backgroundPythonCandidates(extPath, path);

      function tryCandidate(index, lastError) {
        if (index >= candidates.length) {
          reject(new Error(lastError || "Could not find Python for Auto BG Remover."));
          return;
        }

        var candidate = candidates[index];
        try {
          if ((candidate.command.indexOf("\\") !== -1 || candidate.command.indexOf("/") !== -1) && !fs.existsSync(candidate.command)) {
            tryCandidate(index + 1, lastError);
            return;
          }
        } catch (ignorePathCheck) {}

        var args = candidate.args.concat([helper]).concat(helperArgs);
        var stdout = "";
        var stderr = "";
        var finished = false;

        function finish(error, result) {
          if (finished) return;
          finished = true;
          if (error) {
            tryCandidate(index + 1, error.message || String(error));
            return;
          }

          var parsed = parseLastJsonLine(result.stdout);
          if (parsed && parsed.ok) {
            resolve(parsed);
            return;
          }
          if (parsed && !parsed.ok) {
            reject(new Error(parsed.message || "Background remover failed."));
            return;
          }

          if (result.code !== 0) {
            tryCandidate(index + 1, (result.stderr || result.stdout || "Python failed.").replace(/^\s+|\s+$/g, ""));
            return;
          }
          reject(new Error("Background remover did not return a JSON result."));
        }

        if (setStatus) setStatus("Running local tools with " + autoSubtitleBasename(candidate.command) + "...");
        var child;
        try {
          child = childProcess.spawn(candidate.command, args, {
            cwd: extPath,
            windowsHide: true
          });
        } catch (spawnError) {
          finish(spawnError);
          return;
        }
        child.stdout.on("data", function (chunk) { stdout += chunk.toString(); });
        child.stderr.on("data", function (chunk) { stderr += chunk.toString(); });
        child.on("error", function (error) { finish(error); });
        child.on("close", function (code) {
          finish(null, { code: code, stdout: stdout, stderr: stderr });
        });
      }

      tryCandidate(0);
    });
  }

  function mediaPythonCandidates(extPath, path) {
    return [
      { command: process.env.WFE_MEDIA_PYTHON, args: [] },
      { command: process.env.WFE_BG_PYTHON, args: [] },
      { command: path.join(extPath, "python", "python.exe"), args: [] },
      { command: path.join(extPath, "python", "bin", "python3"), args: [] },
      { command: "py", args: ["-3.12"] },
      { command: "py", args: ["-3.11"] },
      { command: "py", args: ["-3.10"] },
      { command: "python", args: [] },
      { command: "python3", args: [] }
    ].filter(function (candidate) {
      return candidate && candidate.command;
    });
  }

  function defaultMediaDownloadDir(path, os) {
    var home = "";
    try { home = os.homedir ? os.homedir() : ""; } catch (ignoreHome) {}
    home = home || process.env.USERPROFILE || process.env.HOME || extensionPath();
    return path.join(home, "Downloads", "WF V3 Downloads");
  }

  function defaultInterpolateOutputDir(path, os) {
    var home = "";
    try { home = os.homedir ? os.homedir() : ""; } catch (ignoreHome) {}
    home = home || process.env.USERPROFILE || process.env.HOME || extensionPath();
    return path.join(home, "Downloads", "WF V3 Interpolate Clips");
  }

  function formatFileSize(bytes) {
    bytes = Math.max(0, Number(bytes) || 0);
    var units = ["B", "KB", "MB", "GB", "TB"];
    var index = 0;
    while (bytes >= 1024 && index < units.length - 1) {
      bytes = bytes / 1024;
      index++;
    }
    return (index === 0 ? Math.round(bytes) : bytes.toFixed(bytes >= 10 ? 1 : 2)) + " " + units[index];
  }

  function addMediaCleanupTarget(targets, seen, path, id, label, folderPath) {
    if (!folderPath) return;
    var resolved = "";
    try { resolved = path.resolve(folderPath); } catch (ignoreResolve) { resolved = folderPath; }
    var key = resolved.toLowerCase();
    if (seen[key]) return;
    seen[key] = true;
    targets.push({ id: id, label: label, path: resolved });
  }

  function mediaCleanupTargets(path, os) {
    var targets = [];
    var seen = {};
    var home = "";
    try { home = os.homedir ? os.homedir() : ""; } catch (ignoreHome) {}
    home = home || process.env.USERPROFILE || process.env.HOME || extensionPath();
    var appData = process.env.APPDATA || path.join(home, "AppData", "Roaming");
    var localAppData = process.env.LOCALAPPDATA || path.join(home, "AppData", "Local");

    addMediaCleanupTarget(targets, seen, path, "interpolateClips", "Interpolate clips (Downloads)", defaultInterpolateOutputDir(path, os));
    addMediaCleanupTarget(targets, seen, path, "interpolateLocal", "Old Interpolate clips (AppData)", path.join(localAppData, "WFV3", "interpolated"));
    addMediaCleanupTarget(targets, seen, path, "interpolateTemp", "Interpolate temp files", path.join(localAppData, "WFV3", "interpolate-temp"));
    addMediaCleanupTarget(targets, seen, path, "selectedRanges", "Selected range temp audio", path.join(localAppData, "WFV3", "selected-ranges"));
    addMediaCleanupTarget(targets, seen, path, "vocalOutputs", "Vocal Remover WAV/MP3 outputs", path.join(appData, "WFV3VocalRemover", "outputs"));
    addMediaCleanupTarget(targets, seen, path, "downloads", "Downloaded videos/audio", defaultMediaDownloadDir(path, os));
    addMediaCleanupTarget(targets, seen, path, "oldLocalDownloads", "Old WF media download cache", path.join(localAppData, "WFV3", "downloads"));
    addMediaCleanupTarget(targets, seen, path, "oldSfxCache", "Old SFX download cache", path.join(localAppData, "WFV3", "sfx"));
    addMediaCleanupTarget(targets, seen, path, "bgOutputs", "BG Remover outputs", path.join(appData, "WFV3BackgroundRemover", "outputs"));
    addMediaCleanupTarget(targets, seen, path, "localVocalOutputs", "Vocal Remover local outputs", path.join(localAppData, "WFV3VocalRemover", "outputs"));
    addMediaCleanupTarget(targets, seen, path, "localBgOutputs", "BG Remover local outputs", path.join(localAppData, "WFV3BackgroundRemover", "outputs"));
    return targets;
  }

  function folderStats(fs, folderPath) {
    var result = { bytes: 0, files: 0, folders: 0, exists: false };
    function walk(target) {
      var stat;
      try { stat = fs.lstatSync(target); } catch (ignoreStat) { return; }
      if (stat.isDirectory()) {
        result.folders++;
        var children = [];
        try { children = fs.readdirSync(target); } catch (ignoreRead) { return; }
        for (var i = 0; i < children.length; i++) walk(path.join(target, children[i]));
      } else {
        result.files++;
        result.bytes += stat.size || 0;
      }
    }
    try {
      if (!fs.existsSync(folderPath)) return result;
      result.exists = true;
      walk(folderPath);
      if (result.folders > 0) result.folders--;
    } catch (ignoreStats) {}
    return result;
  }

  function mediaCleanupState() {
    if (!nodeAvailable()) return { ok: false, message: "CEP Node access is not available.", targets: [] };
    var fs = require("fs");
    var path = require("path");
    var os = require("os");
    var targets = mediaCleanupTargets(path, os);
    var totalBytes = 0;
    var totalFiles = 0;
    for (var i = 0; i < targets.length; i++) {
      var stats = folderStats(fs, targets[i].path);
      targets[i].exists = stats.exists;
      targets[i].bytes = stats.bytes;
      targets[i].files = stats.files;
      targets[i].folders = stats.folders;
      targets[i].size = formatFileSize(stats.bytes);
      totalBytes += stats.bytes;
      totalFiles += stats.files;
    }
    return { ok: true, targets: targets, totalBytes: totalBytes, totalFiles: totalFiles, totalSize: formatFileSize(totalBytes) };
  }

  function removePathRecursive(fs, path, target) {
    var stat;
    try { stat = fs.lstatSync(target); } catch (ignoreStat) { return; }
    if (stat.isDirectory() && !stat.isSymbolicLink()) {
      var children = [];
      try { children = fs.readdirSync(target); } catch (ignoreRead) { return; }
      for (var i = 0; i < children.length; i++) removePathRecursive(fs, path, path.join(target, children[i]));
      try { fs.rmdirSync(target); } catch (ignoreRmdir) {}
      return;
    }
    try { fs.unlinkSync(target); } catch (ignoreUnlink) {}
  }

  function clearDirectoryContents(fs, path, folderPath) {
    if (!fs.existsSync(folderPath)) return;
    var children = fs.readdirSync(folderPath);
    for (var i = 0; i < children.length; i++) {
      removePathRecursive(fs, path, path.join(folderPath, children[i]));
    }
  }

  function clearMediaCleanupTargets(ids) {
    if (!nodeAvailable()) return { ok: false, message: "CEP Node access is not available." };
    var selected = {};
    for (var i = 0; i < (ids || []).length; i++) selected[ids[i]] = true;
    var fs = require("fs");
    var path = require("path");
    var os = require("os");
    var targets = mediaCleanupTargets(path, os);
    var cleared = [];
    var bytes = 0;
    var files = 0;
    for (var t = 0; t < targets.length; t++) {
      if (!selected[targets[t].id]) continue;
      var stats = folderStats(fs, targets[t].path);
      bytes += stats.bytes;
      files += stats.files;
      clearDirectoryContents(fs, path, targets[t].path);
      cleared.push(targets[t].label);
    }
    return { ok: true, cleared: cleared, bytes: bytes, files: files, size: formatFileSize(bytes) };
  }

  function runMediaDownloader(helperArgs, setStatus) {
    return new Promise(function (resolve, reject) {
      if (!nodeAvailable()) {
        reject(new Error("CEP Node access is not available. Reinstall the extension and restart After Effects."));
        return;
      }

      var childProcess = require("child_process");
      var path = require("path");
      var os = require("os");
      var fs = require("fs");
      var extPath = extensionPath();
      var helper = path.join(extPath, "server", "social_media_downloader.py");
      if (!fs.existsSync(helper)) {
        reject(new Error("Download helper is missing: " + helper));
        return;
      }

      var outputDir = defaultMediaDownloadDir(path, os);
      var depsRoot = process.env.LOCALAPPDATA || process.env.HOME || extPath;
      var depsDir = path.join(depsRoot, "WFV3", "media-deps");
      try {
        ensureDirectory(fs, outputDir);
        ensureDirectory(fs, depsDir);
      } catch (dirError) {
        reject(new Error("Could not create download folder: " + (dirError && dirError.message ? dirError.message : dirError)));
        return;
      }

      var candidates = mediaPythonCandidates(extPath, path);

      function tryCandidate(index, lastError) {
        if (index >= candidates.length) {
          reject(new Error(lastError || "Could not find Python for Download Media."));
          return;
        }

        var candidate = candidates[index];
        try {
          if ((candidate.command.indexOf("\\") !== -1 || candidate.command.indexOf("/") !== -1) && !fs.existsSync(candidate.command)) {
            tryCandidate(index + 1, lastError);
            return;
          }
        } catch (ignorePathCheck) {}

        var args = candidate.args.concat([helper]).concat(helperArgs).concat(["--output-dir", outputDir, "--deps-dir", depsDir]);
        var stdout = "";
        var stderr = "";
        var lineBuffer = "";
        var finished = false;

        function consumeStatus(text) {
          lineBuffer += text;
          var lines = lineBuffer.split(/\r?\n/);
          lineBuffer = lines.pop();
          for (var i = 0; i < lines.length; i++) {
            var line = lines[i].replace(/^\s+|\s+$/g, "");
            if (!line || line.charAt(0) !== "{") continue;
            try {
              var parsed = JSON.parse(line);
              if (parsed && parsed.status && setStatus) setStatus(vocalPublicStatus(parsed.status));
            } catch (ignoreStatus) {}
          }
        }

        function finish(error, result) {
          if (finished) return;
          finished = true;
          if (error) {
            tryCandidate(index + 1, error.message || String(error));
            return;
          }

          var parsed = parseLastJsonLine(result.stdout);
          if (parsed && parsed.ok) {
            resolve(parsed);
            return;
          }
          if (parsed && !parsed.ok) {
            reject(new Error(parsed.message || "Download failed."));
            return;
          }
          if (result.code !== 0) {
            tryCandidate(index + 1, (result.stderr || result.stdout || "Python failed.").replace(/^\s+|\s+$/g, ""));
            return;
          }
          reject(new Error("Download helper did not return a JSON result."));
        }

        if (setStatus) setStatus("Preparing downloader...");
        var child;
        try {
          child = childProcess.spawn(candidate.command, args, {
            cwd: extPath,
            windowsHide: true
          });
        } catch (spawnError) {
          finish(spawnError);
          return;
        }
        child.stdout.on("data", function (chunk) {
          var text = chunk.toString();
          stdout += text;
          consumeStatus(text);
        });
        child.stderr.on("data", function (chunk) { stderr += chunk.toString(); });
        child.on("error", function (error) { finish(error); });
        child.on("close", function (code) {
          finish(null, { code: code, stdout: stdout, stderr: stderr });
        });
      }

      tryCandidate(0);
    });
  }


  function runSongDetectorHelper(source, options, setStatus) {
    return new Promise(function (resolve, reject) {
      if (!nodeAvailable()) {
        reject(new Error("CEP Node access is not available. Reinstall the extension and restart After Effects."));
        return;
      }
      if (!source || !source.path) {
        reject(new Error("No media file was selected for song detection."));
        return;
      }

      var childProcess = require("child_process");
      var path = require("path");
      var fs = require("fs");
      var extPath = extensionPath();
      var helper = path.join(extPath, "server", "song_detector_helper.py");
      if (!fs.existsSync(helper)) {
        reject(new Error("Song detector helper is missing: " + helper));
        return;
      }

      var depsRoot = process.env.LOCALAPPDATA || process.env.HOME || extPath;
      var depsDir = path.join(depsRoot, "WFV3", "song-detector-deps");
      try { ensureDirectory(fs, depsDir); } catch (dirError) {
        reject(new Error("Could not create song detector cache: " + (dirError && dirError.message ? dirError.message : dirError)));
        return;
      }

      var token = String((options && options.apiToken) || "").replace(/^\s+|\s+$/g, "") || "test";
      var startSec = clampNumber(options && options.startSec, 0, 0, 7200);
      var sampleSeconds = clampNumber(options && options.sampleSeconds, 20, 5, 24);
      var candidates = mediaPythonCandidates(extPath, path);

      function tryCandidate(index, lastError) {
        if (index >= candidates.length) {
          reject(new Error(lastError || "Could not find Python for Song Detector."));
          return;
        }

        var candidate = candidates[index];
        try {
          if ((candidate.command.indexOf("\\") !== -1 || candidate.command.indexOf("/") !== -1) && !fs.existsSync(candidate.command)) {
            tryCandidate(index + 1, lastError);
            return;
          }
        } catch (ignorePathCheck) {}

        var args = candidate.args.concat([
          helper,
          "--input", source.path,
          "--api-token", token,
          "--start-sec", String(startSec),
          "--sample-seconds", String(sampleSeconds),
          "--deps-dir", depsDir
        ]);
        var stdout = "";
        var stderr = "";
        var lineBuffer = "";
        var finished = false;

        function consumeStatus(text) {
          lineBuffer += text;
          var lines = lineBuffer.split(/\r?\n/);
          lineBuffer = lines.pop();
          for (var i = 0; i < lines.length; i++) {
            var line = lines[i].replace(/^\s+|\s+$/g, "");
            if (!line || line.charAt(0) !== "{") continue;
            try {
              var parsed = JSON.parse(line);
              if (parsed && parsed.status && setStatus) setStatus(parsed.status);
            } catch (ignoreStatus) {}
          }
        }

        function finish(error, result) {
          if (finished) return;
          finished = true;
          if (error) {
            tryCandidate(index + 1, error.message || String(error));
            return;
          }

          var parsed = parseLastJsonLine(result.stdout);
          if (parsed && parsed.ok) {
            resolve(parsed);
            return;
          }
          if (parsed && !parsed.ok) {
            reject(new Error(parsed.message || "Song detection failed."));
            return;
          }
          if (result.code !== 0) {
            tryCandidate(index + 1, (result.stderr || result.stdout || "Python failed.").replace(/^\s+|\s+$/g, ""));
            return;
          }
          reject(new Error("Song detector did not return a JSON result."));
        }

        if (setStatus) setStatus("Preparing song detector...");
        var child;
        try {
          child = childProcess.spawn(candidate.command, args, {
            cwd: extPath,
            windowsHide: true
          });
        } catch (spawnError) {
          finish(spawnError);
          return;
        }
        child.stdout.on("data", function (chunk) {
          var text = chunk.toString();
          stdout += text;
          consumeStatus(text);
        });
        child.stderr.on("data", function (chunk) { stderr += chunk.toString(); });
        child.on("error", function (error) { finish(error); });
        child.on("close", function (code) {
          finish(null, { code: code, stdout: stdout, stderr: stderr });
        });
      }

      tryCandidate(0);
    });
  }

  function runVocalRemoverHelper(helperArgs, setStatus) {
    return new Promise(function (resolve, reject) {
      if (!nodeAvailable()) {
        reject(new Error("CEP Node access is not available. Reinstall the extension and restart After Effects."));
        return;
      }

      var childProcess = require("child_process");
      var path = require("path");
      var fs = require("fs");
      var extPath = extensionPath();
      var helper = path.join(extPath, "server", "vocal_remove_helper.py");
      if (!fs.existsSync(helper)) {
        reject(new Error("Vocal remover helper is missing: " + helper));
        return;
      }

      var depsRoot = process.env.LOCALAPPDATA || process.env.HOME || extPath;
      var depsDir = path.join(depsRoot, "WFV3", "vocal-deps");
      try { ensureDirectory(fs, depsDir); } catch (dirError) {
        reject(new Error("Could not create vocal remover cache: " + (dirError && dirError.message ? dirError.message : dirError)));
        return;
      }

      var candidates = mediaPythonCandidates(extPath, path);

      function tryCandidate(index, lastError) {
        if (index >= candidates.length) {
          reject(new Error(lastError || "Could not find Python for Vocal Remover."));
          return;
        }

        var candidate = candidates[index];
        try {
          if ((candidate.command.indexOf("\\") !== -1 || candidate.command.indexOf("/") !== -1) && !fs.existsSync(candidate.command)) {
            tryCandidate(index + 1, lastError);
            return;
          }
        } catch (ignorePathCheck) {}

        var args = candidate.args.concat([helper]).concat(helperArgs).concat(["--deps-dir", depsDir]);
        var stdout = "";
        var stderr = "";
        var lineBuffer = "";
        var finished = false;

        function consumeStatus(text) {
          lineBuffer += text;
          var lines = lineBuffer.split(/\r?\n/);
          lineBuffer = lines.pop();
          for (var i = 0; i < lines.length; i++) {
            var line = lines[i].replace(/^\s+|\s+$/g, "");
            if (!line || line.charAt(0) !== "{") continue;
            try {
              var parsed = JSON.parse(line);
              if (parsed && parsed.status && setStatus) setStatus(parsed.status);
            } catch (ignoreStatus) {}
          }
        }

        function finish(error, result) {
          if (finished) return;
          finished = true;
          if (error) {
            tryCandidate(index + 1, error.message || String(error));
            return;
          }

          var parsed = parseLastJsonLine(result.stdout);
          if (parsed && parsed.ok) {
            resolve(parsed);
            return;
          }
          if (parsed && !parsed.ok) {
            reject(new Error(parsed.message || "Vocal remover failed."));
            return;
          }
          if (result.code !== 0) {
            tryCandidate(index + 1, (result.stderr || result.stdout || "Python failed.").replace(/^\s+|\s+$/g, ""));
            return;
          }
          reject(new Error("Vocal remover did not return a JSON result."));
        }

        if (setStatus) setStatus("Preparing vocal remover...");
        var child;
        try {
          child = childProcess.spawn(candidate.command, args, {
            cwd: extPath,
            windowsHide: true
          });
        } catch (spawnError) {
          finish(spawnError);
          return;
        }
        child.stdout.on("data", function (chunk) {
          var text = chunk.toString();
          stdout += text;
          consumeStatus(text);
        });
        child.stderr.on("data", function (chunk) { stderr += chunk.toString(); });
        child.on("error", function (error) { finish(error); });
        child.on("close", function (code) {
          finish(null, { code: code, stdout: stdout, stderr: stderr });
        });
      }

      tryCandidate(0);
    });
  }

  function vocalPublicStatus(message) {
    message = String(message || "");
    message = message.replace(/https?:\/\/\S+/g, "local cache");
    message = message.replace(/Demucs|demucs/g, "Vocal Remover AI");
    if (/selected model|separated tracks|separating track/i.test(message)) return "Processing audio...";
    if (/%\|/.test(message) || /seconds\/s/i.test(message)) {
      var match = message.match(/(\d{1,3})%/);
      return "Processing audio" + (match ? "... " + match[1] + "%" : "...");
    }
    return message;
  }

  function ensureVocalRemoverCache(mode, setStatus) {
    mode = mode === "fast" ? "fast" : "high";
    return new Promise(function (resolve, reject) {
      if (vocalRemoverCacheReady[mode]) {
        if (setStatus) setStatus("Vocal remover cache ready.");
        resolve();
        return;
      }
      vocalRemoverCacheWaiters[mode] = vocalRemoverCacheWaiters[mode] || [];
      vocalRemoverCacheWaiters[mode].push({ resolve: resolve, reject: reject, setStatus: setStatus });
      if (vocalRemoverCacheRunning[mode]) return;

      vocalRemoverCacheRunning[mode] = true;
      function updateWaiters(message) {
        var waiters = vocalRemoverCacheWaiters[mode] || [];
        for (var i = 0; i < waiters.length; i++) {
          if (waiters[i].setStatus) waiters[i].setStatus(message);
        }
      }
      updateWaiters(mode === "high" ? "Reading Vocal Remover AI cache..." : "Reading Vocal Remover fast cache...");
      runVocalRemoverHelper(["--warmup", "--mode", mode], updateWaiters)
        .then(function () {
          vocalRemoverCacheReady[mode] = true;
          vocalRemoverCacheRunning[mode] = false;
          var waiters = vocalRemoverCacheWaiters[mode] || [];
          vocalRemoverCacheWaiters[mode] = [];
          for (var i = 0; i < waiters.length; i++) {
            if (waiters[i].setStatus) waiters[i].setStatus("Vocal remover cache ready.");
            waiters[i].resolve();
          }
        })
        ["catch"](function (error) {
          vocalRemoverCacheRunning[mode] = false;
          var waiters = vocalRemoverCacheWaiters[mode] || [];
          vocalRemoverCacheWaiters[mode] = [];
          for (var i = 0; i < waiters.length; i++) {
            waiters[i].reject(error);
          }
        });
    });
  }

  function normalizeAutoSubtitleCaptions(transcription) {
    if (transcription.captions && transcription.captions.length) return transcription.captions;
    return (transcription.segments || []).map(function (segment) {
      return {
        start: Number(segment.start),
        end: Number(segment.end),
        text: String(segment.text || "").trim()
      };
    }).filter(function (segment) {
      return segment.text && !isNaN(segment.start) && !isNaN(segment.end);
    });
  }

  function runHostPromise(id, payload) {
    return new Promise(function (resolve, reject) {
      run(id, payload || {}, function (result) {
        if (result.ok) {
          resolve(result.data || result);
        } else {
          reject(new Error(result.message || "After Effects command failed."));
        }
      }, true);
    });
  }

  function autoSubtitleSettings() {
    return {
      maxWords: clampNumber(document.getElementById("asWords").value, 7, 1, 20, true),
      maxSeconds: clampNumber(document.getElementById("asSeconds").value, 3, 0.5, 10, false),
      timingOffset: clampNumber(document.getElementById("asOffset").value, -0.15, -5, 5, false),
      sourceLanguage: document.getElementById("asSourceLang").value,
      outputLanguage: document.getElementById("asOutputLang").value
    };
  }

  function todayKey(date) {
    date = date || new Date();
    return date.getFullYear() + "-" + ("0" + (date.getMonth() + 1)).slice(-2) + "-" + ("0" + date.getDate()).slice(-2);
  }

  function loadJson(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key) || "") || fallback; } catch (e) { return fallback; }
  }

  function saveJson(key, value) {
    localStorage.setItem(key, JSON.stringify(value || {}));
  }

  function loadStoredFxEffects() {
    var data = loadJson(fxEffectCacheKey, { items: [], savedAt: 0 });
    if (data && data.items && data.items.length) return data.items;
    return loadStoredFxEffectsFile();
  }

  function saveStoredFxEffects(items) {
    if (!items || !items.length) return;
    try {
      saveJson(fxEffectCacheKey, { items: items, savedAt: Date.now() });
    } catch (ignoreSaveFxCache) {}
    saveStoredFxEffectsFile(items);
  }

  function fxEffectsCacheFile() {
    if (!nodeAvailable()) return "";
    try {
      var path = require("path");
      var base = process.env.LOCALAPPDATA || process.env.APPDATA || "";
      if (!base && process.env.HOME) base = path.join(process.env.HOME, "Library", "Application Support");
      if (!base) return "";
      var dir = path.join(base, "WFV3");
      try { require("fs").mkdirSync(dir, { recursive: true }); } catch (ignoreMakeFxDir) {}
      return path.join(dir, fxEffectCacheFileName);
    } catch (ignoreFxCachePath) {
      return "";
    }
  }

  function loadStoredFxEffectsFile() {
    if (!nodeAvailable()) return null;
    try {
      var file = fxEffectsCacheFile();
      if (!file) return null;
      var fs = require("fs");
      if (!fs.existsSync(file)) return null;
      var data = JSON.parse(fs.readFileSync(file, "utf8"));
      return data && data.items && data.items.length ? data.items : null;
    } catch (ignoreReadFxFile) {
      return null;
    }
  }

  function saveStoredFxEffectsFile(items) {
    if (!nodeAvailable()) return;
    try {
      var file = fxEffectsCacheFile();
      if (!file) return;
      require("fs").writeFileSync(file, JSON.stringify({ items: items, savedAt: Date.now() }), "utf8");
    } catch (ignoreWriteFxFile) {}
  }

  function clearStoredFxEffects() {
    fxEffectCache = [];
    fxEffectCacheLoaded = false;
    try { localStorage.removeItem(fxEffectCacheKey); } catch (ignoreRemoveFxCache) {}
    if (nodeAvailable()) {
      try {
        var file = fxEffectsCacheFile();
        if (file) require("fs").unlinkSync(file);
      } catch (ignoreRemoveFxCacheFile) {}
    }
  }

  function warmEffectCache(done, force) {
    if (force) clearStoredFxEffects();
    if (fxEffectCacheLoaded && !force) {
      if (done) done({ ok: true, data: { items: fxEffectCache }, cached: true });
      return;
    }
    if (done) fxEffectWaiters.push(done);
    if (fxEffectLoading) return;
    fxEffectLoading = true;
    run("getFxControlItems", {}, function (res) {
      fxEffectLoading = false;
      if (res.ok) {
        fxEffectCache = res.data && res.data.items ? res.data.items : [];
        fxEffectCacheLoaded = true;
        saveStoredFxEffects(fxEffectCache);
      }
      var waiters = fxEffectWaiters.slice();
      fxEffectWaiters = [];
      for (var i = 0; i < waiters.length; i++) {
        try { waiters[i](res); } catch (ignoreWaiter) {}
      }
    }, true);
  }

  function startFxSelectionWatcher() {
    setInterval(function () {
      if (busy) return;
      if (Date.now() - fxLastSelectionWarmAt < 900) return;
      fxLastSelectionWarmAt = Date.now();
      run("getLayerSelectionState", {}, function (res) {
        var count = res.ok && res.data ? parseInt(res.data.count, 10) : 0;
        if (!count || count < 1) return;
        if (!fxEffectCacheLoaded && !fxEffectLoading) warmEffectCache();
      }, true);
    }, 1200);
  }

  function shouldTrackCommand(id) {
    return id && id.indexOf("get") !== 0;
  }

  function trackCommandUse(id) {
    if (!shouldTrackCommand(id)) return;
    var stats = loadJson(commandStatsKey, { total: 0, byDay: {}, lastAt: 0, lastCommand: "" });
    var day = todayKey();
    stats.total = (stats.total || 0) + 1;
    stats.byDay = stats.byDay || {};
    stats.byDay[day] = (stats.byDay[day] || 0) + 1;
    stats.lastAt = Date.now();
    stats.lastCommand = id;
    saveJson(commandStatsKey, stats);
  }

  function bootHost() {
    cs.evalScript(hostEvalScript("'ok'"), function (raw) {
      if (raw && raw !== "ok") toast(raw, true);
    });
  }

  function run(id, payload, done, silent) {
    var readOnly = id && (id.indexOf("get") === 0 || id.indexOf("openUrl:") === 0);
    if (busy && !readOnly) {
      var activeTimeoutMs = commandTimeoutMs(busyCommand);
      if (activeTimeoutMs > 0 && Date.now() - busyStartedAt > activeTimeoutMs) {
        busy = false;
        clearTimeout(busyTimer);
      } else {
        if (isQuietBusyCommand(busyCommand)) return;
        if (!silent) toast("After Effects is still finishing " + (busyCommand || "a command") + ". Try again in a moment.", true);
        return;
      }
    }
    if (!readOnly) {
      busy = true;
      busyStartedAt = Date.now();
      busyCommand = id;
    }
    trackCommandUse(id);
    if (!readOnly) {
      clearTimeout(busyTimer);
      var timeoutMs = commandTimeoutMs(id);
      busyTimer = timeoutMs > 0 ? setTimeout(function () {
        busy = false;
        busyStartedAt = 0;
        busyCommand = "";
      }, timeoutMs) : null;
    }
    var body = JSON.stringify(payload || {});
    var script = hostEvalScript("WFE.runCommand(" + quote(id) + "," + quote(body) + ")");
    cs.evalScript(script, function (raw) {
      if (!readOnly) {
        busy = false;
        busyStartedAt = 0;
        busyCommand = "";
        clearTimeout(busyTimer);
      }
      var res;
      try { res = JSON.parse(raw); } catch (e) { res = { ok: false, message: raw || "No response.", data: null }; }
      if (!res.ok && res.data && res.data.action === "confirmOverwrite") {
        confirmDialog("Render Current Frame", res.message, "Overwrite", function () {
          run(id, { overwrite: true, path: res.data.path || "" }, done);
        });
        return;
      }
      if (done) done(res);
      if (!silent) toast(res.message || (res.ok ? "Done" : "Failed"), !res.ok);
    });
  }

  function commandTimeoutMs(id) {
    if (id === "addFavoriteEffects" || id === "addFavoriteVisuals" || id === "addQuickReversePreset" || id === "renderFrame" || id === "importMedia") return 0;
    if (id === "prepareBgRemoveInput" || id === "importBgRemoveResult" || id === "importTextAnimationComp") return 0;
    if (isQuietBusyCommand(id)) return 15000;
    if (id && (id.indexOf("quickRender") === 0 || id === "sceneEditDetection")) return 180000;
    return 45000;
  }

  function isQuietBusyCommand(id) {
    return id === "addAdjustment" ||
      id === "addNull" ||
      id === "lockKeyframesIn" ||
      id === "lockKeyframesOut" ||
      id === "stretchKeyframesToLayer";
  }

  function runTextGlow(payload) {
    run("getGlowSelectionState", {}, function (res) {
      if (!res.ok || !res.data || !res.data.total || res.data.allPrecomp) {
        run("textAnimation", payload);
        return;
      }
      confirmDialog("Glow Warning", "Glow requires selected pre-composed layers. Pre-compose text before adding glow.", "Add Glow", function () {
        run("textAnimation", payload);
      });
    }, true);
  }

  var textAnimationPacks = [
    {
      id: "wizard",
      title: "Wizard Text Animation",
      sourceProject: "assets/text-animation/Text Animation WorkFlowEnhancer.aep",
      usePresetGlow: true,
      useFadeOutPreset: true,
      stripGlowBeforePreset: true,
      stripGlowWithoutGlow: true,
      items: [
        { index: 1, title: "Text Animation 1", compName: "Text Animation 1", preview: "assets/text-animation/Text Animation 1.mp4" },
        { index: 2, title: "Text Animation 2", compName: "Text Animation 2", preview: "assets/text-animation/Text Animation 2.mp4" },
        { index: 3, title: "Text Animation 3", compName: "Text Animation 3", preview: "assets/text-animation/Text Animation 3.mp4" },
        { index: 4, title: "Text Animation 4", compName: "Text Animation 4", preview: "assets/text-animation/Text Animation 4.mp4" },
        { index: 5, title: "Text Animation 5", compName: "Text Animation 5", preview: "assets/text-animation/Text Animation 5.mp4" }
      ]
    },
    {
      id: "syfx96",
      title: "SYFX96 Text Animation",
      sourceProject: "assets/text-animation/syfx96/Text Animation Pack 2 Syfx96.aep",
      usePresetGlow: false,
      useFadeOutPreset: false,
      stripGlowBeforePreset: false,
      stripGlowWithoutGlow: true,
      items: [
        { index: 1, title: "Text Animation 1", compName: "Text Animation 1", preview: "assets/text-animation/syfx96/Text Animation 1.mp4" },
        { index: 2, title: "Text Animation 2", compName: "Text Animation 2", preview: "assets/text-animation/syfx96/Text Animation 2.mp4" },
        { index: 3, title: "Text Animation 3", compName: "Text Animation 3", preview: "assets/text-animation/syfx96/Text Animation 3.mp4" },
        { index: 4, title: "Text Animation 4", compName: "Text Animation 4", preview: "assets/text-animation/syfx96/Text Animation 4.mp4" },
        { index: 5, title: "Text Animation 5", compName: "Text Animation 5", preview: "assets/text-animation/syfx96/Text Animation 5.mp4" },
        { index: 6, title: "Text Animation 6", compName: "Text Animation 6", preview: "assets/text-animation/syfx96/Text Animation 6.mp4" },
        { index: 7, title: "Text Animation 7", compName: "Text Animation 7", preview: "assets/text-animation/syfx96/Text Animation 7.mp4" },
        { index: 8, title: "Text Animation 8", compName: "Text Animation 8", preview: "assets/text-animation/syfx96/Text Animation 8.mp4" },
        { index: 9, title: "Text Animation 9", compName: "Text Animation 9", preview: "assets/text-animation/syfx96/Text Animation 9.mp4" },
        { index: 10, title: "Text Animation 10", compName: "Text Animation 10", preview: "assets/text-animation/syfx96/Text Animation 10.mp4" }
      ]
    }
  ];

  function textAnimationFindPack(packId) {
    for (var i = 0; i < textAnimationPacks.length; i++) {
      if (textAnimationPacks[i].id === packId) return textAnimationPacks[i];
    }
    return textAnimationPacks[0];
  }

  function textAnimationPackItem(pack, item) {
    var data = {};
    for (var key in item) {
      if (Object.prototype.hasOwnProperty.call(item, key)) data[key] = item[key];
    }
    data.packId = pack.id;
    data.packTitle = pack.title;
    data.sourceProject = pack.sourceProject;
    data.usePresetGlow = pack.usePresetGlow;
    data.useFadeOutPreset = pack.useFadeOutPreset;
    data.stripGlowBeforePreset = pack.stripGlowBeforePreset;
    data.stripGlowWithoutGlow = pack.stripGlowWithoutGlow;
    data.maxIndex = pack.items.length;
    return data;
  }

  function textAnimationFindItem(packId, index) {
    var pack = textAnimationFindPack(packId);
    for (var i = 0; i < pack.items.length; i++) {
      if (pack.items[i].index === index) return textAnimationPackItem(pack, pack.items[i]);
    }
    return textAnimationPackItem(pack, pack.items[0]);
  }

  function openInterpolate() {
    var body =
      '<div class="auto-subtitle-panel">' +
        '<div class="field-grid">' +
          '<div class="field"><label>Selected Layer FPS</label><input id="interpSourceFps" type="text" value="Reading..." readonly></div>' +
          '<div class="field"><label>Output FPS</label><select id="interpFps"><option value="30">30 fps</option><option value="50">50 fps</option><option value="60" selected>60 fps</option><option value="100">100 fps</option><option value="120">120 fps</option><option value="240">240 fps</option><option value="custom">Custom</option></select></div>' +
          '<div class="field"><label>Custom FPS</label><input id="interpCustomFps" type="number" min="1" max="1000" step="1" value="60"></div>' +
        '</div>' +
        '<div class="bg-option-stack">' +
          '<label><input type="checkbox" id="interpImport" checked><span>Import result above selected layer</span></label>' +
          '<label><input type="checkbox" id="interpMuteOriginal"><span>Disable original layer after import</span></label>' +
        '</div>' +
        '<p class="auto-subtitle-hint">Select one video footage layer. Split or trimmed layers are processed only for the visible range.</p>' +
        '<pre class="auto-subtitle-details" id="interpDetails">Reading selected layer...</pre>' +
        '<div class="auto-subtitle-status" id="interpStatus">Checking Interpolate setup...</div>' +
        '<button class="mini-btn" id="interpDownload" type="button">FFmpeg Setup Guide</button>' +
      '</div>';
    openModal("Interpolate", body, '<button class="mini-btn danger" id="interpStop" type="button" style="display:none;">Stop</button><button class="mini-btn" data-close="1">Cancel</button><button class="mini-btn primary" id="interpRun">Create Interpolated Video</button>');

    var state = { source: null, ffmpeg: "", job: null };
    var status = document.getElementById("interpStatus");
    var details = document.getElementById("interpDetails");
    var sourceFps = document.getElementById("interpSourceFps");
    var fpsSelect = document.getElementById("interpFps");
    var customFps = document.getElementById("interpCustomFps");
    var downloadButton = document.getElementById("interpDownload");
    var runButton = document.getElementById("interpRun");
    var stopButton = document.getElementById("interpStop");

    function setStatus(message, error) {
      status.textContent = message || "";
      status.className = "auto-subtitle-status" + (error ? " error" : "");
    }

    function setDetails(message) {
      details.textContent = message || "";
    }

    function selectedFpsValue() {
      var raw = fpsSelect.value === "custom" ? customFps.value : fpsSelect.value;
      return clampNumber(raw, 60, 1, 1000, true);
    }

    function setInterpolateBusy(busy) {
      runButton.disabled = !!busy;
      downloadButton.disabled = !!busy;
      stopButton.style.display = busy ? "" : "none";
      stopButton.disabled = !busy;
    }

    function createInterpolateJob(source, fps) {
      var activeChild = null;
      var stopped = false;
      var job = {
        cancel: function () {
          stopped = true;
          if (activeChild) {
            try { activeChild.kill(); } catch (ignoreKillInterpolate) {}
          }
        }
      };
      job.promise = runInterpolateFfmpeg(source, fps, setStatus, function (child) {
        activeChild = child;
        if (stopped && activeChild) {
          try { activeChild.kill(); } catch (ignoreLateKillInterpolate) {}
        }
      });
      return job;
    }

    var modalClosers = overlay.querySelectorAll("[data-close]");
    for (var closeIndex = 0; closeIndex < modalClosers.length; closeIndex++) {
      modalClosers[closeIndex].onclick = function () {
        if (state.job) {
          setStatus("Stopping interpolation...");
          stopButton.disabled = true;
          state.job.cancel();
          return;
        }
        closeModal();
      };
    }

    function describeSource(source) {
      var lines = [];
      lines.push("Layer: " + (source.layerName || "Selected layer"));
      lines.push("Source: " + autoSubtitleBasename(source.path || ""));
      lines.push("Source FPS: " + (source.sourceFrameRate ? Number(source.sourceFrameRate).toFixed(3).replace(/\.?0+$/, "") + " fps" : "Unknown"));
      if (source.sourceWidth && source.sourceHeight) {
        lines.push("Size: " + source.sourceWidth + " x " + source.sourceHeight);
      }
      lines.push("Encoder: MPEG-4, qscale 1, audio copy");
      if (source.needsTrim) {
        lines.push("Selected range: " + formatSecondsCompact(source.trimStart) + " to " + formatSecondsCompact(source.trimStart + source.trimDuration) + " (" + formatSecondsCompact(source.trimDuration) + ")");
      } else {
        lines.push("Range: full visible source");
      }
      return lines.join("\n");
    }

    function refreshFfmpegStatus() {
      state.ffmpeg = findFfmpegCommand();
      if (state.ffmpeg) {
        downloadButton.style.display = "none";
        setStatus("Interpolate ready.");
      } else {
        downloadButton.style.display = "";
        setStatus("Interpolate needs FFmpeg. Watch the setup guide, install FFmpeg, then restart AE.", true);
      }
    }

    downloadButton.onclick = function () {
      run("openUrl:ffmpegGuide", {}, function () {}, true);
      setStatus("Watch the FFmpeg setup guide, install FFmpeg, then restart AE.");
    };

    stopButton.onclick = function () {
      if (!state.job) return;
      setStatus("Stopping interpolation...");
      stopButton.disabled = true;
      state.job.cancel();
    };

    runButton.onclick = function () {
      if (state.job) return;
      if (!findFfmpegCommand()) {
        setStatus("FFmpeg is missing. Watch the setup guide, install FFmpeg, then restart AE.", true);
        downloadButton.style.display = "";
        return;
      }
      var fps = selectedFpsValue();
      var activeSource = null;
      setInterpolateBusy(true);
      setStatus("Reading selected layer...");
      runHostPromise("getInterpolateSource", {})
        .then(function (source) {
          activeSource = source;
          state.source = source;
          sourceFps.value = source.sourceFrameRate ? Number(source.sourceFrameRate).toFixed(3).replace(/\.?0+$/, "") + " fps" : "Unknown";
          setDetails(describeSource(source));
          setStatus("Starting interpolation...");
          state.job = createInterpolateJob(activeSource, fps);
          return state.job.promise;
        })
        .then(function (outputPath) {
          setStatus("Interpolated video created.");
          setDetails(describeSource(activeSource) + "\nOutput: " + outputPath);
          if (!document.getElementById("interpImport").checked) return { outputPath: outputPath };
          setStatus("Importing interpolated video...");
          return runHostPromise("importInterpolatedResult", {
            compId: activeSource.compId,
            layerIndex: activeSource.layerIndex,
            layerName: activeSource.layerName,
            path: outputPath,
            muteOriginal: document.getElementById("interpMuteOriginal").checked
          }).then(function (result) {
            result.outputPath = outputPath;
            return result;
          });
        })
        .then(function (result) {
          setStatus("Done.");
          toast("Interpolated video created.");
        })
        ["catch"](function (error) {
          setStatus(cleanProcessError(error, "Could not create interpolated video. Check the selected layer and FFmpeg setup, then try again."), true);
        })
        .then(function () {
          state.job = null;
          setInterpolateBusy(false);
        });
    };

    fpsSelect.onchange = function () {
      customFps.disabled = fpsSelect.value !== "custom";
    };
    fpsSelect.onchange();

    refreshFfmpegStatus();
    runHostPromise("getInterpolateSource", {})
      .then(function (source) {
        state.source = source;
        sourceFps.value = source.sourceFrameRate ? Number(source.sourceFrameRate).toFixed(3).replace(/\.?0+$/, "") + " fps" : "Unknown";
        setDetails(describeSource(source));
        if (!state.ffmpeg) refreshFfmpegStatus();
      })
      ["catch"](function (error) {
        sourceFps.value = "No valid layer";
        setDetails("");
        setStatus(error && error.message ? error.message : String(error), true);
      });
  }

  function openTextAnimation(preferGlow) {
    var selectedPackId = textAnimationPacks[0].id;
    var selectedIndex = 1;

    var body =
      '<div class="text-animation-panel">' +
        '<div class="text-animation-layer-fields" id="textAnimationLayerFields">' +
          '<div class="text-animation-layer-empty">Loading text layers...</div>' +
        '</div>' +
        '<div class="text-animation-pack-list" id="textAnimationPackList"></div>' +
        '<div class="auto-subtitle-status" id="textAnimationStatus">Ready.</div>' +
        '<pre class="auto-subtitle-details" id="textAnimationDetails"></pre>' +
      '</div>';
    openModal(
      "Text Animation",
      body,
      '<button class="mini-btn" data-close="1">Cancel</button>' +
      '<button class="mini-btn" id="textAnimationNoGlow">Import Without Glow</button>' +
      '<button class="mini-btn primary" id="textAnimationWithGlow">Import With Glow</button>'
    );

    var status = document.getElementById("textAnimationStatus");
    var details = document.getElementById("textAnimationDetails");
    var withGlowButton = document.getElementById("textAnimationWithGlow");
    var noGlowButton = document.getElementById("textAnimationNoGlow");
    var layerFields = document.getElementById("textAnimationLayerFields");
    var packList = document.getElementById("textAnimationPackList");
    var textLayerValuesByKey = {};
    var textLayerMetaByKey = {};
    var textLayerRequest = 0;

    function setStatus(message, error) {
      status.textContent = message || "";
      status.className = "auto-subtitle-status" + (error ? " error" : "");
    }

    function setDetails(message) {
      details.textContent = message || "";
    }

    function selectedKey() {
      return selectedPackId + ":" + selectedIndex;
    }

    function selectedItem() {
      return textAnimationFindItem(selectedPackId, selectedIndex);
    }

    function textAnimationCardHtml(item) {
      var active = item.packId === selectedPackId && item.index === selectedIndex;
      return (
        '<button class="text-animation-card' + (active ? " selected" : "") + '" data-ta-pack="' + esc(item.packId) + '" data-ta-index="' + item.index + '" type="button" aria-pressed="' + (active ? "true" : "false") + '" aria-label="' + esc(item.packTitle + " " + item.title) + '">' +
          '<span class="text-animation-preview">' +
            '<video muted loop playsinline autoplay preload="auto" src="' + esc(item.preview) + '"></video>' +
          '</span>' +
          '<span class="text-animation-meta">' +
            '<strong>' + esc(item.title) + '</strong>' +
            '<small>' + esc(item.compName) + '</small>' +
          '</span>' +
          '<span class="text-animation-selected">Selected</span>' +
        '</button>'
      );
    }

    function renderPackList() {
      var html = "";
      for (var p = 0; p < textAnimationPacks.length; p++) {
        var pack = textAnimationPacks[p];
        var expanded = pack.id === selectedPackId;
        html +=
          '<section class="text-animation-pack' + (expanded ? " expanded" : "") + '" data-ta-pack-section="' + esc(pack.id) + '">' +
            '<button class="text-animation-pack-head" data-ta-pack-toggle="' + esc(pack.id) + '" type="button" aria-expanded="' + (expanded ? "true" : "false") + '">' +
              '<span class="text-animation-folder-mark" aria-hidden="true"></span>' +
              '<span class="text-animation-pack-name">' + esc(pack.title) + '</span>' +
              '<span class="text-animation-pack-count">' + pack.items.length + '</span>' +
            '</button>';
        if (expanded) {
          html += '<div class="text-animation-grid">';
          for (var i = 0; i < pack.items.length; i++) {
            html += textAnimationCardHtml(textAnimationPackItem(pack, pack.items[i]));
          }
          html += '</div>';
        }
        html += '</section>';
      }
      packList.innerHTML = html;
      attachPackEvents();
      playPreviewVideos();
    }

    function playPreviewVideos() {
      var videos = overlay.querySelectorAll(".text-animation-card video");
      for (var v = 0; v < videos.length; v++) {
        try { if (videos[v].play) videos[v].play(); } catch (ignorePlayTextPreview) {}
      }
    }

    function firstTextLayerValue(values) {
      values = values || currentTextLayerValues();
      for (var i = 0; i < values.length; i++) {
        var text = String(values[i] || "").replace(/^\s+|\s+$/g, "");
        if (text) return text;
      }
      return "";
    }

    function currentTextLayerValues() {
      var inputs = layerFields ? layerFields.querySelectorAll("[data-ta-text-slot]") : [];
      var values = [];
      for (var i = 0; i < inputs.length; i++) values.push(String(inputs[i].value || ""));
      return values;
    }

    function saveTextLayerValues() {
      textLayerValuesByKey[selectedKey()] = currentTextLayerValues();
    }

    function textLayerSummary(values) {
      values = values || currentTextLayerValues();
      if (!values.length) return "Text layers: loading...";
      var lines = [];
      for (var i = 0; i < values.length; i++) {
        lines.push("Text " + (i + 1) + ": " + (String(values[i] || "") || "(empty)"));
      }
      return lines.join("\n");
    }

    function fallbackTextLayers() {
      return [{ slot: 0, label: "Text Layer 1", text: "" }];
    }

    function renderTextLayerFields(layers, message) {
      layers = layers && layers.length ? layers : fallbackTextLayers();
      textLayerMetaByKey[selectedKey()] = layers;
      var saved = textLayerValuesByKey[selectedKey()];
      if (!saved || saved.length !== layers.length) {
        saved = [];
        for (var i = 0; i < layers.length; i++) saved.push(String(layers[i].text || ""));
        textLayerValuesByKey[selectedKey()] = saved;
      }
      var html = '<div class="text-animation-layer-title">Text Layers</div>';
      if (message) html += '<div class="text-animation-layer-empty">' + esc(message) + '</div>';
      for (var r = 0; r < layers.length; r++) {
        html +=
          '<label class="text-animation-layer-row">' +
            '<span>' + esc(layers[r].label || ("Text Layer " + (r + 1))) + '</span>' +
            '<input data-ta-text-slot="' + r + '" type="text" maxlength="120" value="' + esc(saved[r] || "") + '">' +
          '</label>';
      }
      layerFields.innerHTML = html;
      var inputs = layerFields.querySelectorAll("[data-ta-text-slot]");
      for (var n = 0; n < inputs.length; n++) {
        inputs[n].oninput = function () {
          saveTextLayerValues();
          setDetails("Pack: " + selectedItem().packTitle + "\nSelected: " + selectedItem().compName + "\n" + textLayerSummary());
        };
      }
      setDetails("Pack: " + selectedItem().packTitle + "\nSelected: " + selectedItem().compName + "\n" + textLayerSummary(saved));
    }

    function loadTextLayers(packId, index) {
      var item = selectedItem();
      var request = ++textLayerRequest;
      if (layerFields) layerFields.innerHTML = '<div class="text-animation-layer-empty">Loading text layers...</div>';
      runHostPromise("inspectTextAnimationTextLayers", {
        index: item.index,
        compName: item.compName,
        packId: item.packId,
        packName: item.packTitle,
        sourceProject: item.sourceProject,
        maxIndex: item.maxIndex,
        extensionPath: extensionPath()
      }).then(function (result) {
        if (request !== textLayerRequest || selectedPackId !== packId || selectedIndex !== index) return;
        var layers = result && result.layers ? result.layers : (result && result.data && result.data.layers ? result.data.layers : null);
        renderTextLayerFields(layers, "");
      })["catch"](function () {
        if (request !== textLayerRequest || selectedPackId !== packId || selectedIndex !== index) return;
        renderTextLayerFields(fallbackTextLayers(), "Could not read text layers here. Import will use these manual fields.");
      });
    }

    function selectCard(packId, index) {
      if (packId !== selectedPackId || index !== selectedIndex) saveTextLayerValues();
      selectedPackId = packId;
      selectedIndex = index;
      var cardButtons = overlay.querySelectorAll(".text-animation-card");
      for (var i = 0; i < cardButtons.length; i++) {
        var card = cardButtons[i];
        var active = card.getAttribute("data-ta-pack") === selectedPackId && parseInt(card.getAttribute("data-ta-index"), 10) === selectedIndex;
        card.className = "text-animation-card" + (active ? " selected" : "");
        card.setAttribute("aria-pressed", active ? "true" : "false");
        var video = card.querySelector("video");
        if (video) {
          try { if (video.play) video.play(); } catch (ignorePreviewVideo) {}
        }
      }
      setDetails("Pack: " + selectedItem().packTitle + "\nSelected: " + selectedItem().compName + "\nText layers: loading...");
      loadTextLayers(selectedPackId, selectedIndex);
    }

    function selectPack(packId) {
      var switchingPack = packId !== selectedPackId;
      if (switchingPack) saveTextLayerValues();
      var pack = textAnimationFindPack(packId);
      selectedPackId = pack.id;
      if (switchingPack) selectedIndex = pack.items && pack.items.length ? pack.items[0].index : 1;
      renderPackList();
      selectCard(selectedPackId, selectedIndex);
    }

    function attachPackEvents() {
      var packButtons = overlay.querySelectorAll("[data-ta-pack-toggle]");
      for (var p = 0; p < packButtons.length; p++) {
        packButtons[p].onclick = function () {
          selectPack(this.getAttribute("data-ta-pack-toggle"));
        };
      }
      var cardButtons = overlay.querySelectorAll(".text-animation-card");
      for (var c = 0; c < cardButtons.length; c++) {
        cardButtons[c].onclick = function () {
          selectCard(this.getAttribute("data-ta-pack"), parseInt(this.getAttribute("data-ta-index"), 10));
        };
      }
    }

    function setBusy(isBusy) {
      withGlowButton.disabled = isBusy;
      noGlowButton.disabled = isBusy;
      var textInputs = layerFields ? layerFields.querySelectorAll("[data-ta-text-slot]") : [];
      for (var t = 0; t < textInputs.length; t++) textInputs[t].disabled = isBusy;
      var cardButtons = overlay.querySelectorAll(".text-animation-card");
      for (var i = 0; i < cardButtons.length; i++) cardButtons[i].disabled = isBusy;
      var packButtons = overlay.querySelectorAll("[data-ta-pack-toggle]");
      for (var p = 0; p < packButtons.length; p++) packButtons[p].disabled = isBusy;
    }

    function importSelected(withGlow) {
      var item = selectedItem();
      saveTextLayerValues();
      var textLayerValues = textLayerValuesByKey[selectedKey()] || currentTextLayerValues();
      var customText = firstTextLayerValue(textLayerValues);
      setBusy(true);
      setStatus("Importing " + item.packTitle + " - " + item.title + (withGlow ? " with glow..." : " without glow..."));
      setDetails("Pack: " + item.packTitle + "\nComp: " + item.compName + "\n" + textLayerSummary(textLayerValues));
      runHostPromise("importTextAnimationComp", {
        index: item.index,
        compName: item.compName,
        packId: item.packId,
        packName: item.packTitle,
        sourceProject: item.sourceProject,
        maxIndex: item.maxIndex,
        usePresetGlow: item.usePresetGlow,
        useFadeOutPreset: item.useFadeOutPreset,
        stripGlowBeforePreset: item.stripGlowBeforePreset,
        stripGlowWithoutGlow: item.stripGlowWithoutGlow,
        customText: customText,
        textLayerValues: textLayerValues,
        withGlow: !!withGlow,
        extensionPath: extensionPath()
      }).then(function (result) {
        setStatus(result.message || "Imported.");
        setDetails(
          "Imported: " + (result.layerName || item.title) +
          "\nPack: " + (result.packName || item.packTitle) +
          "\nSource comp: " + (result.sourceName || item.compName) +
          (result.updatedTextLayers ? "\nText layers updated: " + result.updatedTextLayers : "") +
          "\nFolder kept: " + (result.folderName || "Selected comp only") +
          "\nGlow: " + (withGlow ? "Yes" : "No") +
          (result.appliedGlowPreset ? "\nGlow preset: " + result.appliedGlowPreset : "") +
          (result.glowKeyframesMoved ? "\nGlow keyframes moved to out point: " + result.glowKeyframesMoved : "") +
          (result.glowWarning ? "\nGlow warning: " + result.glowWarning : "") +
          (result.removedGlow ? "\nSource glow cleaned: " + result.removedGlow : "") +
          (result.removedTempItems ? "\nExtra imported items cleaned: " + result.removedTempItems : "")
        );
        toast("Text animation imported.");
      })["catch"](function (error) {
        var message = error && error.message ? error.message : String(error);
        if (message && message.toLowerCase && message.toLowerCase().indexOf("object is invalid") !== -1) {
          message = "Import failed. Click inside your AE comp/timeline, then try again.";
        }
        setStatus(message, true);
      }).then(function () {
        setBusy(false);
      });
    }

    withGlowButton.onclick = function () { importSelected(true); };
    noGlowButton.onclick = function () { importSelected(false); };
    renderPackList();
    selectCard(selectedPackId, selectedIndex);
    setTimeout(function () {
      playPreviewVideos();
    }, 80);
    if (preferGlow) {
      setStatus("Choose a preview, then import with glow.");
      try { withGlowButton.focus(); } catch (ignoreFocusTextAnimation) {}
    }
  }

  function renderTabs() {
    tabBar.innerHTML = "";
    for (var i = 0; i < tabs.length; i++) {
      var tab = tabs[i];
      var btn = document.createElement("button");
      btn.className = "tab-btn" + (tab.id === activeTab ? " active" : "");
      btn.setAttribute("data-tab", tab.id);
      btn.setAttribute("data-guide-tab", tab.id);
      btn.setAttribute("title", t(tab.label));
      btn.setAttribute("aria-label", t(tab.label));
      btn.innerHTML = '<span class="tab-icon">' + iconFor("tab:" + tab.id) + '</span>';
      btn.onclick = function () {
        activeTab = this.getAttribute("data-tab");
        localStorage.setItem(tabKey, activeTab);
        animateGridNext = true;
        renderTabs();
        renderButtons();
      };
      tabBar.appendChild(btn);
    }
  }

  function renderButtons() {
    var hidden = loadHidden();
    var filter = searchInput.value.toLowerCase();
    var page = document.createElement("div");
    var sections = [];
    var sectionMap = {};
    var count = 0;
    clearTimeout(grid._animTimer);
    grid.className = animateGridNext ? "button-grid panel-main animate-entry" : "button-grid panel-main";
    grid.innerHTML = "";
    if (flowCleanup) {
      try { flowCleanup(); } catch (e) {}
      flowCleanup = null;
    }
    if (activeTab !== "session" && sessionTimer) {
      clearInterval(sessionTimer);
      sessionTimer = null;
    }
    if (!filter && activeTab === "flow") {
      grid.appendChild(page);
      renderFlowPage(page);
      translateStaticText(page);
      if (animateGridNext) {
        animateGridNext = false;
        grid._animTimer = setTimeout(function () {
          grid.className = "button-grid panel-main";
        }, 700);
      }
      return;
    }
    if (!filter && activeTab === "session") {
      grid.appendChild(page);
      renderSessionPage(page);
      translateStaticText(page);
      if (animateGridNext) {
        animateGridNext = false;
        grid._animTimer = setTimeout(function () {
          grid.className = "button-grid panel-main";
        }, 700);
      }
      return;
    }
    if (!filter && activeTab === "home") {
      renderHomePage(page);
      grid.appendChild(page);
      translateStaticText(page);
      if (animateGridNext) {
        animateGridNext = false;
        grid._animTimer = setTimeout(function () {
          grid.className = "button-grid panel-main";
        }, 700);
      }
      return;
    }
    for (var i = 0; i < commands.length; i++) {
      var cmd = commands[i];
      if (hidden[cmd.id]) continue;
      if (!filter && cmd.tab !== activeTab) continue;
      if (filter && cmd.label.toLowerCase().indexOf(filter) === -1 && t(cmd.label).toLowerCase().indexOf(filter) === -1) continue;
      if (!sectionMap[cmd.section]) {
        sectionMap[cmd.section] = [];
        sections.push(cmd.section);
      }
      sectionMap[cmd.section].push(cmd);
    }
    page.className = "tab-page";
    for (var s = 0; s < sections.length; s++) {
      var sectionName = sections[s];
      var section = document.createElement("section");
      section.className = "section";
      section.innerHTML = '<div class="section-head">' + esc(t(sectionName)) + '</div>';
      var row = document.createElement("div");
      row.className = "button-row";
      if (sectionMap[sectionName].length === 2) row.className += " two";
      if (sectionMap[sectionName].length === 4) row.className += " four";
      if (sectionName === "Comp Align") row.className += " align-row";
      if (sectionName === "Render And Export") row.className += " render-row";
      if (sectionName === "Links") row.className += " link-row";
      for (var j = 0; j < sectionMap[sectionName].length; j++) {
        cmd = sectionMap[sectionName][j];
        var btn = document.createElement("button");
        var label = buttonLabel(cmd);
        btn.className = "tool-btn";
        btn.style.setProperty("--accent", accents[cmd.accent] || accents.cyan);
        btn.style.setProperty("--i", count);
        btn.setAttribute("title", label);
        btn.setAttribute("aria-label", label);
        btn.setAttribute("data-id", cmd.id);
        btn.setAttribute("data-accent", cmd.accent);
        btn.innerHTML = '<span class="btn-icon">' + iconFor(cmd.id) + '</span><span class="btn-label">' + esc(label) + '</span>';
        btn.onclick = bindCommand(cmd);
        row.appendChild(btn);
        count++;
      }
      section.appendChild(row);
      if (sectionName === "Layer Tools") {
        var note = document.createElement("div");
        note.className = "section-note hotkey-note";
        note.textContent = t("Text Animation: pick preview 1-5, then import with glow or without glow.");
        section.appendChild(note);
      }
      page.appendChild(section);
    }
    if (!sections.length) {
      page.innerHTML = '<div class="section"><div class="section-head">No Buttons</div><div class="section-note">No visible commands</div></div>';
    }
    grid.appendChild(page);
    translateStaticText(page);
    if (animateGridNext) {
      animateGridNext = false;
      grid._animTimer = setTimeout(function () {
        grid.className = "button-grid panel-main";
      }, 700);
    }
  }

  function renderHomePage(page) {
    page.className = "tab-page home-page";
    page.innerHTML =
      '<section class="home-hero">' +
        '<div class="home-gridline"></div>' +
        '<div class="home-logo-stage"><span class="home-ring one"></span><span class="home-ring two"></span><span class="home-scan"></span><img class="home-logo" src="assets/workflow-logo.png" alt="WF V3"></div>' +
        '<div class="home-copy">' +
          '<span class="home-kicker">WF V3</span>' +
          '<h1>V3.1</h1>' +
          '<p>Fast After Effects tools in one dockable panel.</p>' +
          '<button class="home-site" id="homeWebsite" title="wizardftbl.com">wizardftbl.com</button>' +
        '</div>' +
      '</section>' +
      '<section class="home-actions">' +
        homeActionButton("homeUpdateVersion", "updateVersion", "Update Version") +
      '</section>' +
      '<section class="home-guide">' +
        homeCard("Layer", "Quick Reverse FFX, Pre-Comp, Text Anim, Add Null/Solid/Adjustment, Sequence, Rename Texts.") +
        homeCard("Render", "ProRes 444/4444, Render Current Frame, Scene Edit Detection, Organize Files, Auto Subtitles.") +
        homeCard("Project", "Copy selected Project panel folders or pre-comps into a transfer AEP, then paste into another project.") +
        homeCard("Align", "Align to comp corners/center, Fit To Comp/Width/Height, Quick Split, Align To Markers.") +
        homeCard("Flow", "Full-panel Flow Graph with draggable handles, auto zoom, snapping, beginner curves, and saved presets.") +
        homeCard("Effects", "Favourite Effects, pinned stars, Copy/Paste all or selected effects, Remove Effects, Fix Lag And Cache.") +
        homeCard("Media", "Favourite Visuals with pinned stars, Auto Beat Marker, Search Music.") +
        homeCard("Session", "Stopwatch and usage analytics for today, month, and year.") +
        homeCard("More", "Comp Settings, Button Settings, Duplicate, Reset tools, links, and Quit AE.") +
      '</section>';
    var website = page.querySelector("#homeWebsite");
    if (website) website.onclick = function () { run("openUrl:website", {}); };
    var updateButton = page.querySelector("#homeUpdateVersion");
    if (updateButton) updateButton.onclick = function () { checkForUpdates(true); };
  }

  function homeActionButton(id, commandId, label) {
    return '<button class="home-action-btn" id="' + esc(id) + '" type="button" title="' + esc(t(label)) + '" aria-label="' + esc(t(label)) + '">' +
      '<span class="home-action-icon">' + iconFor(commandId) + '</span>' +
      '<span>' + esc(t(label)) + '</span>' +
      '</button>';
  }

  function discordLogoSvg() {
    return '<svg class="discord-logo" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.3 4.4A18.8 18.8 0 0 0 15.7 3l-.2.4c1.7.5 2.5 1.1 3.3 1.8-1.4-.7-2.8-1-4.2-1.2a13 13 0 0 0-5.2 0C8 4.2 6.6 4.5 5.2 5.2c.8-.7 1.8-1.3 3.3-1.8L8.3 3a18.8 18.8 0 0 0-4.6 1.4C.8 8.8.1 13 .5 17.1A18.6 18.6 0 0 0 6.1 20l1.2-1.6c-.7-.3-1.3-.6-1.9-1.1.2.1.3.2.5.3 3.7 1.7 7.8 1.7 12 0 .2-.1.4-.2.5-.3-.6.5-1.2.8-1.9 1.1l1.2 1.6a18.6 18.6 0 0 0 5.6-2.9c.5-4.8-.8-8.9-3-12.7ZM8.3 14.7c-1.1 0-2-1-2-2.1 0-1.2.9-2.1 2-2.1s2 .9 2 2.1c0 1.1-.9 2.1-2 2.1Zm7.4 0c-1.1 0-2-1-2-2.1 0-1.2.9-2.1 2-2.1s2 .9 2 2.1c0 1.1-.9 2.1-2 2.1Z"/></svg>';
  }

  function telegramLogoSvg() {
    return '<svg class="telegram-logo" viewBox="0 0 24 24" aria-hidden="true"><path d="M21.6 3.2 2.9 10.4c-1.2.5-1.2 1.2-.2 1.5l4.8 1.5 1.8 5.5c.2.6.4.8.8.8.4 0 .6-.2.9-.5l2.4-2.3 5 3.7c.9.5 1.5.3 1.8-.9l3.2-15.1c.3-1.3-.5-1.8-1.8-1.3ZM8.2 13l10.2-6.4c.5-.3.9-.1.5.2l-8.3 7.5-.3 3.2-1.3-4.2-.8-.3Z"/></svg>';
  }

  function homeCard(title, text) {
    return '<article class="home-card"><b>' + esc(t(title)) + '</b><span>' + esc(t(text)) + '</span></article>';
  }

  function buttonLabel(cmd) {
    return t(cmd.label);
  }

  function soundToggleLabel() {
    return localStorage.getItem(soundMutedKey) === "1" ? "Sound On" : "Sound Off";
  }

  function soundToggleSvg() {
    var muted = localStorage.getItem(soundMutedKey) === "1";
    var icon = muted
      ? '<path d="M4 10v4h3l4 4V6l-4 4H4zM16 9l4 6M20 9l-4 6"/>'
      : '<path d="M4 10v4h3l4 4V6l-4 4H4zM16 9c1 1 1.5 2 1.5 3S17 14 16 15M18.5 6.5A8 8 0 0 1 21 12a8 8 0 0 1-2.5 5.5"/>';
    return '<svg viewBox="0 0 24 24" aria-hidden="true">' + icon + '</svg>';
  }

  function updateSoundToggleButton() {
    var btn = document.getElementById("soundToggleBtn");
    if (!btn) return;
    btn.innerHTML = soundToggleSvg();
    btn.title = soundToggleLabel();
    btn.setAttribute("aria-label", soundToggleLabel());
    btn.className = "icon-btn sound-toggle-btn" + (localStorage.getItem(soundMutedKey) === "1" ? " muted" : "");
  }

  function toggleClickSound() {
    var muted = localStorage.getItem(soundMutedKey) === "1";
    if (muted) localStorage.removeItem(soundMutedKey);
    else localStorage.setItem(soundMutedKey, "1");
    updateSoundToggleButton();
  }

  function setupSoundToggleButton() {
    var settings = document.getElementById("settingsBtn");
    if (!settings || document.getElementById("soundToggleBtn")) return;
    var btn = document.createElement("button");
    btn.id = "soundToggleBtn";
    btn.type = "button";
    settings.parentNode.insertBefore(btn, settings);
    btn.onclick = toggleClickSound;
    updateSoundToggleButton();
  }

  function languageExists(code) {
    for (var i = 0; i < languageOptions.length; i++) {
      if (languageOptions[i].code === code) return true;
    }
    return false;
  }

  function loadPanelLanguage() {
    var code = "en";
    try { code = localStorage.getItem(languageKey) || "en"; } catch (e) {}
    return languageExists(code) ? code : "en";
  }

  function currentLanguageOption() {
    for (var i = 0; i < languageOptions.length; i++) {
      if (languageOptions[i].code === currentLanguage) return languageOptions[i];
    }
    return languageOptions[0];
  }

  function refreshLanguageButton() {
    if (!uiLanguageSelect) return;
    var lang = currentLanguageOption();
    var flag = uiLanguageSelect.querySelector(".language-picker-flag");
    var name = uiLanguageSelect.querySelector(".language-picker-name");
    if (flag) {
      flag.innerHTML = flagHtml(lang);
      flag.style.display = "grid";
    }
    if (name) name.textContent = lang.label;
    uiLanguageSelect.setAttribute("title", "Panel Language: " + lang.label);
    uiLanguageSelect.setAttribute("aria-label", "Panel Language: " + lang.label);
  }

  function translateElement(root) {
    if (!root || currentLanguage === "en") return;
    var nodes = root.querySelectorAll ? root.querySelectorAll("[data-i18n]") : [];
    for (var i = 0; i < nodes.length; i++) {
      var source = nodes[i].getAttribute("data-i18n") || nodes[i].textContent;
      nodes[i].textContent = t(source);
    }
  }

  function hasNoTranslateAncestor(node) {
    while (node && node !== document) {
      if (node.className && String(node.className).indexOf("language-no-translate") !== -1) return true;
      if (node.className && String(node.className).indexOf("brand") !== -1) return true;
      if (node.className && String(node.className).indexOf("home-site") !== -1) return true;
      if (node.id === "flowValues" || node.id === "languageSearchInput") return true;
      node = node.parentNode;
    }
    return false;
  }

  function translateStaticText(root) {
    if (!root || currentLanguage === "en" || !root.querySelectorAll) return;
    var attrNodes = root.querySelectorAll("[title],[aria-label],[placeholder]");
    for (var a = 0; a < attrNodes.length; a++) {
      var attrNode = attrNodes[a];
      if (hasNoTranslateAncestor(attrNode)) continue;
      var attrs = ["title", "aria-label", "placeholder"];
      for (var ai = 0; ai < attrs.length; ai++) {
        var attr = attrs[ai];
        if (!attrNode.hasAttribute(attr)) continue;
        var sourceAttrName = "data-i18n-" + attr;
        var attrSource = attrNode.getAttribute(sourceAttrName) || attrNode.getAttribute(attr);
        if (!shouldTranslateUiText(attrSource)) continue;
        attrNode.setAttribute(sourceAttrName, attrSource);
        attrNode.setAttribute(attr, t(attrSource));
      }
    }
    var selector = "button,label,option,b,span,p,small,h2,h3,div";
    var nodes = root.querySelectorAll(selector);
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      if (hasNoTranslateAncestor(node)) continue;
      if (node.children && node.children.length) continue;
      var source = node.getAttribute("data-i18n-source");
      if (!source) {
        source = String(node.textContent || "").replace(/^\s+|\s+$/g, "");
        if (!shouldTranslateUiText(source)) continue;
        node.setAttribute("data-i18n-source", source);
      }
      node.textContent = t(source);
    }
  }

  function applyPanelLanguage() {
    currentLanguage = languageExists(currentLanguage) ? currentLanguage : "en";
    document.documentElement.lang = currentLanguage;
    refreshLanguageButton();
    var sub = document.querySelector(".header-sub");
    if (sub) sub.textContent = t("Make your workflow 10x faster");
    if (searchInput) searchInput.setAttribute("placeholder", t("Search"));
    var clear = document.getElementById("clearSearchBtn");
    if (clear) {
      clear.setAttribute("title", t("Clear"));
      clear.setAttribute("aria-label", t("Clear"));
    }
    var settings = document.getElementById("settingsBtn");
    if (settings) {
      settings.setAttribute("title", t("Button Settings"));
      settings.setAttribute("aria-label", t("Button Settings"));
    }
    renderLiveCounter(liveCounterLastData, "");
  }

  function selectPanelLanguage(code) {
    currentLanguage = languageExists(code) ? code : "en";
    localStorage.setItem(languageKey, currentLanguage);
    closeModal();
    applyPanelLanguage();
    renderTabs();
    renderButtons();
    updateSoundToggleButton();
    precachePanelTranslations(currentLanguage, true);
  }

  function setupLanguageSelect() {
    if (!uiLanguageSelect) return;
    refreshLanguageButton();
    uiLanguageSelect.onclick = openLanguagePicker;
  }

  function openLanguagePicker() {
    var body = '<div class="language-picker-panel language-no-translate">' +
      '<div class="language-search-bar"><input id="languageSearchInput" type="search" autocomplete="off" placeholder="Search language"></div>' +
      '<div class="language-count" id="languageCount"></div>' +
      '<div class="language-list" id="languageList"></div>' +
      '</div>';
    openModal("Panel Language", body, "");
    var modal = overlay.querySelector(".modal");
    if (modal) modal.className += " language-modal";

    var input = document.getElementById("languageSearchInput");
    var list = document.getElementById("languageList");
    var count = document.getElementById("languageCount");
    var current = [];
    var activeIndex = 0;

    function renderLanguages(query) {
      var words = String(query || "").toLowerCase().split(/\s+/);
      current = [];
      for (var i = 0; i < languageOptions.length; i++) {
        var item = languageOptions[i];
        var hay = String(item.code + " " + item.label).toLowerCase();
        var ok = true;
        for (var w = 0; w < words.length; w++) {
          if (words[w] && hay.indexOf(words[w]) === -1) { ok = false; break; }
        }
        if (ok) current.push(item);
      }
      if (activeIndex >= current.length) activeIndex = Math.max(0, current.length - 1);
      count.textContent = current.length + " languages";
      if (!current.length) {
        list.innerHTML = '<div class="language-empty">No languages found</div>';
        return;
      }
      var html = "";
      for (var j = 0; j < current.length; j++) {
        var lang = current[j];
        var cls = "language-row" + (lang.code === currentLanguage ? " selected" : "") + (j === activeIndex ? " active" : "");
        html += '<button type="button" class="' + cls + '" data-code="' + esc(lang.code) + '">' +
          '<span class="language-row-flag">' + flagHtml(lang) + '</span>' +
          '<span class="language-row-name">' + esc(lang.label) + '</span>' +
          '</button>';
      }
      list.innerHTML = html;
      var rows = list.querySelectorAll(".language-row");
      for (var r = 0; r < rows.length; r++) {
        rows[r].onclick = function () { selectPanelLanguage(this.getAttribute("data-code")); };
        rows[r].onmousemove = function () {
          var rowList = list.querySelectorAll(".language-row");
          for (var k = 0; k < rowList.length; k++) {
            if (rowList[k] === this) activeIndex = k;
            rowList[k].className = rowList[k].className.replace(/\sactive/g, "");
          }
          this.className += " active";
        };
      }
    }

    input.oninput = function () {
      activeIndex = 0;
      renderLanguages(input.value);
    };
    input.onkeydown = function (ev) {
      if (ev.keyCode === 27) {
        ev.preventDefault();
        closeModal();
        return false;
      }
      if (ev.keyCode === 40 || ev.keyCode === 38) {
        ev.preventDefault();
        if (!current.length) return false;
        activeIndex += ev.keyCode === 40 ? 1 : -1;
        if (activeIndex < 0) activeIndex = current.length - 1;
        if (activeIndex >= current.length) activeIndex = 0;
        renderLanguages(input.value);
        var active = list.querySelector(".language-row.active");
        if (active && active.scrollIntoView) active.scrollIntoView(false);
        return false;
      }
      if (ev.keyCode === 13 && current[activeIndex]) {
        ev.preventDefault();
        selectPanelLanguage(current[activeIndex].code);
        return false;
      }
    };
    renderLanguages("");
    setTimeout(function () {
      if (input) {
        input.focus();
        input.select();
      }
    }, 0);
  }

  function sfxRelativePath(item) {
    var raw = typeof item === "string" ? item : (item && item.path ? item.path : "");
    return String(raw || "").replace(/\\/g, "/").replace(/^assets\/sfx\//i, "").replace(/^SFX\//i, "");
  }

  function sfxLocalRoot(path, os) {
    return path.join(extensionPath(), "assets", "SFX");
  }

  function sfxLocalFilePath(item) {
    if (!nodeAvailable()) return "";
    var path = require("path");
    var os = require("os");
    var parts = sfxRelativePath(item).split("/");
    var args = [sfxLocalRoot(path, os)].concat(parts);
    return path.join.apply(path, args);
  }

  function sfxFileExists(item) {
    if (!nodeAvailable()) return false;
    try {
      return require("fs").existsSync(sfxLocalFilePath(item));
    } catch (ignoreSfxExists) {
      return false;
    }
  }

  function sfxLibraryInstalled() {
    if (!sfxLibrary || !sfxLibrary.length || !nodeAvailable()) return false;
    if (sfxFileExists(sfxLibrary[0])) return true;
    return sfxLibrary.length > 1 && sfxFileExists(sfxLibrary[sfxLibrary.length - 1]);
  }

  function sfxFileUrl(item) {
    var filePath = sfxLocalFilePath(item);
    if (!filePath) return "";
    var clean = filePath.replace(/\\/g, "/");
    clean = clean.replace(/^\/+/, "");
    var encoded = clean.split("/").map(function (part) {
      return encodeURIComponent(part);
    }).join("/");
    encoded = encoded.replace(/^([A-Za-z])%3A/i, "$1:");
    return "file:///" + encoded;
  }

  function sfxStopPreview() {
    try {
      if (sfxPreviewAudio) {
        sfxPreviewAudio.pause();
        sfxPreviewAudio.removeAttribute("src");
        sfxPreviewAudio.load();
      }
    } catch (ignoreSfxStop) {}
  }

  function sfxFormatSize(bytes) {
    var n = Number(bytes || 0);
    if (!isFinite(n) || n <= 0) return "";
    if (n >= 1048576) return (Math.round(n / 104857.6) / 10).toFixed(1).replace(/\.0$/, "") + " MB";
    return Math.max(1, Math.round(n / 1024)) + " KB";
  }

  function sfxCategories(items) {
    var map = {};
    var list = [];
    for (var i = 0; i < items.length; i++) {
      var category = String(items[i].category || "SFX");
      if (!map[category]) {
        map[category] = true;
        list.push(category);
      }
    }
    list.sort();
    return list;
  }

  function openSfxSound() {
    if (!sfxLibrary || !sfxLibrary.length) {
      openModal("SFX-SOUND", '<p class="auto-subtitle-hint">SFX library is missing.</p>', '<button class="mini-btn primary" data-close="1">OK</button>', true);
      return;
    }

    var body =
      '<div class="sfx-panel language-no-translate">' +
        '<div class="sfx-toolbar">' +
          '<input id="sfxSearch" type="search" autocomplete="off" placeholder="Search SFX">' +
          '<button class="mini-btn" id="sfxStopPreview" type="button">Stop Preview</button>' +
        '</div>' +
        '<div class="sfx-pack-tabs">' +
          '<button class="sfx-pack-tab active" id="sfxPackProvided" type="button">Provided SFX</button>' +
          '<button class="sfx-pack-tab" id="sfxPackFlow" type="button">Flow Edits</button>' +
        '</div>' +
        '<div class="sfx-status" id="sfxStatus"></div>' +
        '<div class="sfx-layout">' +
          '<div class="sfx-folders" id="sfxFolders"></div>' +
          '<div class="sfx-list" id="sfxList"></div>' +
        '</div>' +
        '<div class="sfx-player">' +
          '<div class="sfx-now"><b id="sfxNow">No sound selected</b><span id="sfxMeta"></span></div>' +
          '<audio id="sfxAudio" preload="none"></audio>' +
          '<div class="sfx-custom-player">' +
            '<button class="sfx-preview-toggle" id="sfxPreviewToggle" type="button" title="Preview selected">' + sfxPlayButtonSvg(false) + '</button>' +
            '<span class="sfx-time" id="sfxTime">0:00 / 0:00</span>' +
            '<input class="sfx-seek" id="sfxSeek" type="range" min="0" max="1000" step="1" value="0">' +
            '<button class="sfx-mute" id="sfxMute" type="button" title="Mute preview">' + sfxVolumeSvg(false) + '</button>' +
          '</div>' +
        '</div>' +
        '<div class="sfx-credit-box">' +
          '<div class="sfx-credit-line">' +
            '<span>Credit &gt;</span>' +
            '<button class="sfx-credit" id="sfxDiscordCredit" type="button" title="Discord: 12sasd">' + discordLogoSvg() + '<b>12SASD</b></button>' +
            '<em>Thanks For SFX Files</em>' +
          '</div>' +
          '<div class="sfx-credit-line">' +
            '<span>SFX For Flow Edits by -</span>' +
            '<button class="sfx-credit" id="sfxWizardTelegramCredit" type="button" title="Telegram: Wizardftbl">' + telegramLogoSvg() + '<b>Wizardftbl</b></button>' +
          '</div>' +
        '</div>' +
      '</div>';
    openModal("SFX-SOUND", body, '<button class="mini-btn" data-close="1">Close</button><button class="mini-btn primary" id="sfxImportSelected">Import Selected</button>');
    var modal = overlay.querySelector(".modal");
    if (modal) modal.className += " sfx-modal";

    var state = {
      category: "All",
      pack: "provided",
      query: "",
      selectedPath: "",
      filtered: [],
      ready: sfxLibraryInstalled()
    };
    var folders = document.getElementById("sfxFolders");
    var list = document.getElementById("sfxList");
    var search = document.getElementById("sfxSearch");
    var audio = document.getElementById("sfxAudio");
    var now = document.getElementById("sfxNow");
    var meta = document.getElementById("sfxMeta");
    var status = document.getElementById("sfxStatus");
    var importButton = document.getElementById("sfxImportSelected");
    var previewToggle = document.getElementById("sfxPreviewToggle");
    var seek = document.getElementById("sfxSeek");
    var timeReadout = document.getElementById("sfxTime");
    var muteButton = document.getElementById("sfxMute");
    var providedTab = document.getElementById("sfxPackProvided");
    var flowTab = document.getElementById("sfxPackFlow");
    sfxPreviewAudio = audio;
    overlay._sfxCleanup = sfxStopPreview;

    function sfxPlayButtonSvg(playing) {
      return playing
        ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>'
        : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';
    }

    function sfxVolumeSvg(muted) {
      return muted
        ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10v4h4l5 4V6l-5 4H4zM17 9l4 6M21 9l-4 6"/></svg>'
        : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10v4h4l5 4V6l-5 4H4zM16 9c1 1 1.5 2 1.5 3s-.5 2-1.5 3M18.5 6.5A8 8 0 0 1 21 12a8 8 0 0 1-2.5 5.5"/></svg>';
    }

    function sfxTimeText(value) {
      value = isFinite(value) && value > 0 ? value : 0;
      var minutes = Math.floor(value / 60);
      var seconds = Math.floor(value % 60);
      return minutes + ":" + (seconds < 10 ? "0" : "") + seconds;
    }

    function sfxPackItems() {
      var out = [];
      for (var i = 0; i < sfxLibrary.length; i++) {
        var item = sfxLibrary[i];
        var isFlow = /^Flow Edits - /i.test(String(item.category || ""));
        if ((state.pack === "flow" && isFlow) || (state.pack !== "flow" && !isFlow)) out.push(item);
      }
      return out;
    }

    function updateSfxPlayerUi() {
      var duration = audio && isFinite(audio.duration) ? audio.duration : 0;
      var current = audio && isFinite(audio.currentTime) ? audio.currentTime : 0;
      if (previewToggle) previewToggle.innerHTML = sfxPlayButtonSvg(!!audio && !audio.paused && !audio.ended);
      if (muteButton) muteButton.innerHTML = sfxVolumeSvg(!!audio && audio.muted);
      if (timeReadout) timeReadout.textContent = sfxTimeText(current) + " / " + sfxTimeText(duration);
      if (seek) {
        seek.disabled = !duration;
        seek.value = duration ? Math.max(0, Math.min(1000, Math.round((current / duration) * 1000))) : 0;
      }
    }

    function selectedItem() {
      for (var i = 0; i < state.filtered.length; i++) {
        if (state.filtered[i].path === state.selectedPath) return state.filtered[i];
      }
      return null;
    }

    function setStatus(message, error) {
      status.textContent = message || "";
      status.className = "sfx-status" + (error ? " error" : "");
    }

    function refreshSfxReady() {
      state.ready = sfxLibraryInstalled();
      importButton.disabled = !state.ready;
      if (state.ready) setStatus("SFX ready.");
      else setStatus("SFX folder is missing from assets/SFX. Reinstall WF V3.", true);
    }

    function setSelected(item, play) {
      if (!item) return;
      state.selectedPath = item.path;
      now.textContent = item.name || item.fileName || "SFX";
      meta.textContent = (item.category || "SFX") + (item.type ? " / " + String(item.type).toUpperCase() : "") + (item.size ? " / " + sfxFormatSize(item.size) : "");
      if (play) {
        if (!state.ready || !sfxFileExists(item)) {
          setStatus("This SFX file is missing from assets/SFX.", true);
          return;
        }
        try {
          if (audio.getAttribute("data-path") !== item.path) {
            audio.src = sfxFileUrl(item.path);
            audio.setAttribute("data-path", item.path);
          }
          try { audio.currentTime = 0; } catch (ignoreSfxSeekReset) {}
          updateSfxPlayerUi();
          var playPromise = audio.play();
          if (playPromise && playPromise["catch"]) playPromise["catch"](function () {
            toast("Preview could not start. Press the preview button again.", true);
          });
        } catch (playError) {
          toast(playError && playError.message ? playError.message : String(playError), true);
        }
      }
      renderList();
    }

    function renderFolders() {
      var items = sfxPackItems();
      var categories = sfxCategories(items);
      var html = '<button class="sfx-folder active" data-category="All"><span>' + iconFor("sfxSound") + '</span><b>All</b><small>' + items.length + '</small></button>';
      for (var i = 0; i < categories.length; i++) {
        var cat = categories[i];
        var count = 0;
        for (var n = 0; n < items.length; n++) if (items[n].category === cat) count++;
        html += '<button class="sfx-folder" data-category="' + esc(cat) + '"><span>' + iconFor("sfxSound") + '</span><b>' + esc(cat) + '</b><small>' + count + '</small></button>';
      }
      folders.innerHTML = html;
      var buttons = folders.querySelectorAll(".sfx-folder");
      for (var b = 0; b < buttons.length; b++) {
        buttons[b].onclick = function () {
          state.category = this.getAttribute("data-category") || "All";
          renderAll();
        };
      }
    }

    function renderList() {
      if (!state.filtered.length) {
        list.innerHTML = '<div class="sfx-empty">No SFX found</div>';
        return;
      }
      var html = "";
      for (var i = 0; i < state.filtered.length; i++) {
        var item = state.filtered[i];
        var active = item.path === state.selectedPath ? " active" : "";
        html += '<div class="sfx-row' + active + '" data-index="' + i + '">' +
          '<button class="sfx-play" type="button" data-index="' + i + '" title="Preview" aria-label="Preview">' +
            '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>' +
          '</button>' +
          '<button class="sfx-name" type="button" data-index="' + i + '">' +
            '<b>' + esc(item.name || item.fileName || "SFX") + '</b>' +
            '<small>' + esc(item.category || "SFX") + (item.type ? " / " + esc(String(item.type).toUpperCase()) : "") + (item.size ? " / " + esc(sfxFormatSize(item.size)) : "") + '</small>' +
          '</button>' +
        '</div>';
      }
      list.innerHTML = html;
      var rows = list.querySelectorAll(".sfx-name");
      for (var r = 0; r < rows.length; r++) {
        rows[r].onclick = function () {
          var item = state.filtered[parseInt(this.getAttribute("data-index"), 10)];
          setSelected(item, false);
        };
      }
      var plays = list.querySelectorAll(".sfx-play");
      for (var p = 0; p < plays.length; p++) {
        plays[p].onclick = function () {
          var item = state.filtered[parseInt(this.getAttribute("data-index"), 10)];
          setSelected(item, true);
        };
      }
    }

    function renderAll() {
      var query = String(state.query || "").toLowerCase();
      var items = sfxPackItems();
      state.filtered = [];
      for (var i = 0; i < items.length; i++) {
        var item = items[i];
        if (state.category !== "All" && item.category !== state.category) continue;
        var hay = String((item.name || "") + " " + (item.fileName || "") + " " + (item.category || "")).toLowerCase();
        if (query && hay.indexOf(query) === -1) continue;
        state.filtered.push(item);
      }
      if (providedTab) providedTab.className = "sfx-pack-tab" + (state.pack === "provided" ? " active" : "");
      if (flowTab) flowTab.className = "sfx-pack-tab" + (state.pack === "flow" ? " active" : "");
      var folderButtons = folders.querySelectorAll(".sfx-folder");
      for (var f = 0; f < folderButtons.length; f++) {
        var cat = folderButtons[f].getAttribute("data-category") || "All";
        folderButtons[f].className = "sfx-folder" + (cat === state.category ? " active" : "");
      }
      if (!selectedItem() && state.filtered.length) {
        state.selectedPath = state.filtered[0].path;
        now.textContent = state.filtered[0].name || state.filtered[0].fileName || "SFX";
        meta.textContent = (state.filtered[0].category || "SFX") + (state.filtered[0].type ? " / " + String(state.filtered[0].type).toUpperCase() : "") + (state.filtered[0].size ? " / " + sfxFormatSize(state.filtered[0].size) : "");
      }
      renderList();
    }

    search.oninput = function () {
      state.query = search.value || "";
      renderAll();
    };
    providedTab.onclick = function () {
      state.pack = "provided";
      state.category = "All";
      state.selectedPath = "";
      renderFolders();
      renderAll();
    };
    flowTab.onclick = function () {
      state.pack = "flow";
      state.category = "All";
      state.selectedPath = "";
      renderFolders();
      renderAll();
    };
    audio.onplay = updateSfxPlayerUi;
    audio.onpause = updateSfxPlayerUi;
    audio.onended = updateSfxPlayerUi;
    audio.ontimeupdate = updateSfxPlayerUi;
    audio.onloadedmetadata = updateSfxPlayerUi;
    audio.ondurationchange = updateSfxPlayerUi;
    previewToggle.onclick = function () {
      var item = selectedItem();
      if (!item) {
        toast("Select an SFX first.", true);
        return;
      }
      if (!audio.getAttribute("src") || audio.getAttribute("data-path") !== item.path) {
        setSelected(item, true);
        return;
      }
      if (audio.paused || audio.ended) {
        var playPromise = audio.play();
        if (playPromise && playPromise["catch"]) playPromise["catch"](function () {
          toast("Preview could not start.", true);
        });
      } else {
        audio.pause();
      }
      updateSfxPlayerUi();
    };
    seek.oninput = function () {
      var duration = isFinite(audio.duration) ? audio.duration : 0;
      if (!duration) return;
      audio.currentTime = (parseInt(seek.value, 10) / 1000) * duration;
      updateSfxPlayerUi();
    };
    muteButton.onclick = function () {
      audio.muted = !audio.muted;
      updateSfxPlayerUi();
    };
    document.getElementById("sfxStopPreview").onclick = function () {
      sfxStopPreview();
      updateSfxPlayerUi();
    };
    document.getElementById("sfxDiscordCredit").onclick = function () { run("openUrl:discord12sasd", {}); };
    document.getElementById("sfxWizardTelegramCredit").onclick = function () { run("openUrl:wizardTelegram", {}); };
    importButton.onclick = function () {
      var item = selectedItem();
      if (!item) {
        toast("Select an SFX first.", true);
        return;
      }
      if (!state.ready || !sfxFileExists(item)) {
        setStatus("This SFX file is missing from assets/SFX.", true);
        return;
      }
      importButton.disabled = true;
      runHostPromise("importSfxSound", { path: sfxLocalFilePath(item), name: item.name, extensionPath: extensionPath() })
        .then(function () {
          toast("SFX imported.");
        })
        ["catch"](function (error) {
          toast(error && error.message ? error.message : String(error), true);
        })
        .then(function () {
          importButton.disabled = false;
        });
    };

    renderFolders();
    renderAll();
    refreshSfxReady();
    setTimeout(function () { try { search.focus(); } catch (ignoreSfxFocus) {} }, 0);
  }

  function bindCommand(cmd) {
    return function (ev) {
      if (cmd.action) {
        cmd.action(ev);
        return;
      }
      var payload = {};
      if (cmd.id === "textAnimation") payload.shiftKey = !!ev.shiftKey;
      if (cmd.id === "textAnimation" && payload.shiftKey) {
        runTextGlow(payload);
        return;
      }
      if (cmd.confirm) {
        confirmDialog(cmd.label, cmd.confirm, "Run", function () { run(cmd.id, payload); });
      } else {
        run(cmd.id, payload);
      }
    };
  }

  function toast(message, isError) {
    if (!message) return;
    if (isError) {
      showWarning(message);
      return;
    }
    toastBox.textContent = t(message);
    toastBox.className = "toast";
    clearTimeout(toastBox._t);
    toastBox._t = setTimeout(function () { toastBox.className = "toast hidden"; }, 2500);
  }

  function closeWarnings() {
    var warnings = document.querySelectorAll(".warn-overlay");
    for (var i = 0; i < warnings.length; i++) {
      if (warnings[i] && warnings[i].parentNode) warnings[i].parentNode.removeChild(warnings[i]);
    }
    return warnings.length > 0;
  }

  function showWarning(message) {
    closeWarnings();
    var warn = document.createElement("div");
    warn.className = "warn-overlay";
    warn.innerHTML = '<section class="warn-card"><div class="warn-mark">!</div><h2>' + esc(t("Warning")) + '</h2><p>' + esc(t(message)) + '</p><button class="mini-btn primary" id="warnClose">' + esc(t("OK")) + '</button></section>';
    document.body.appendChild(warn);
    translateStaticText(warn);
    var closeButton = warn.querySelector("#warnClose");
    if (closeButton) closeButton.onclick = closeWarn;
    warn.onclick = function (ev) { if (ev.target === warn) closeWarn(); };
    setTimeout(function () {
      try { if (closeButton) closeButton.focus(); } catch (ignoreFocusWarning) {}
    }, 0);
    function closeWarn() {
      if (warn && warn.parentNode) warn.parentNode.removeChild(warn);
    }
  }

  function buttonFromTarget(target) {
    while (target && target !== document) {
      if (target.tagName && target.tagName.toLowerCase() === "button") return target;
      target = target.parentNode;
    }
    return null;
  }

  function playClickSound() {
    try {
      if (localStorage.getItem(soundMutedKey) === "1") return;
      clickAudio = clickAudio || new Audio("assets/click.mp3");
      clickAudio.volume = 0.65;
      clickAudio.currentTime = 0;
      var playPromise = clickAudio.play();
      if (playPromise && playPromise["catch"]) playPromise["catch"](function () {});
    } catch (e) {}
  }

  function revealPath(filePath, folderPath) {
    try {
      var isWin = /Win/i.test(navigator.platform || "");
      var isMac = /Mac/i.test(navigator.platform || "");
      var cleanFile = filePath ? String(filePath) : "";
      var cleanFolder = folderPath ? String(folderPath) : "";
      if (isWin) {
        cleanFile = cleanFile.replace(/\//g, "\\");
        cleanFolder = cleanFolder.replace(/\//g, "\\");
      }
      if (!cleanFolder && cleanFile) {
        if (nodeAvailable()) cleanFolder = require("path").dirname(cleanFile);
        else cleanFolder = cleanFile.replace(/[\\\/][^\\\/]*$/, "");
      }
      var target = cleanFolder || cleanFile;
      if (!target) {
        toast("No download folder yet.", true);
        return;
      }

      if (nodeAvailable()) {
        try {
          var fs = require("fs");
          if (target && !fs.existsSync(target)) ensureDirectory(fs, target);
        } catch (ignoreEnsureFolder) {}
      }

      run("openFolderPath", { path: target }, function (out) {
        if (out && out.ok) return;
        openFolderNodeFallback(target, isWin, isMac, out && out.message);
      }, true);
    } catch (e) {
      toast(e && e.message ? e.message : String(e), true);
    }
  }

  function openFolderNodeFallback(target, isWin, isMac, hostError) {
    if (!nodeAvailable()) {
      toast(hostError || "Could not open folder.", true);
      return;
    }
    try {
      var childProcess = require("child_process");
      var child;
      if (isWin) {
        child = childProcess.spawn("cmd.exe", ["/c", "start", "", target], { detached: true, stdio: "ignore", windowsHide: true });
      } else if (isMac) {
        child = childProcess.spawn("open", [target], { detached: true, stdio: "ignore" });
      } else {
        child = childProcess.spawn("xdg-open", [target], { detached: true, stdio: "ignore" });
      }
      if (child && child.unref) child.unref();
    } catch (e) {
      toast((hostError ? hostError + "\n" : "") + (e && e.message ? e.message : String(e)), true);
    }
  }

  function openModal(title, body, actions, small) {
    overlay.innerHTML = '<section class="modal' + (small ? " small" : "") + '">' +
      '<div class="modal-head"><h2>' + esc(t(title)) + '</h2><button class="icon-btn" data-close="1" title="Close">x</button></div>' +
      '<div class="modal-body">' + body + '</div>' +
      '<div class="modal-actions">' + (actions || "") + '</div>' +
      '</section>';
    overlay.className = "overlay";
    overlay.setAttribute("aria-hidden", "false");
    translateElement(overlay);
    translateStaticText(overlay);
    var closers = overlay.querySelectorAll("[data-close]");
    for (var i = 0; i < closers.length; i++) closers[i].onclick = closeModal;
    return overlay.querySelector(".modal");
  }

  function closeModal() {
    if (overlay._flowCleanup) {
      try { overlay._flowCleanup(); } catch (e) {}
      overlay._flowCleanup = null;
    }
    if (overlay._solidCleanup) {
      try { overlay._solidCleanup(); } catch (e) {}
      overlay._solidCleanup = null;
    }
    if (overlay._sessionCleanup) {
      try { overlay._sessionCleanup(); } catch (e) {}
      overlay._sessionCleanup = null;
    }
    if (overlay._sfxCleanup) {
      try { overlay._sfxCleanup(); } catch (e) {}
      overlay._sfxCleanup = null;
    }
    overlay.className = "overlay hidden";
    overlay.setAttribute("aria-hidden", "true");
    overlay.innerHTML = "";
  }

  function confirmDialog(title, message, yesLabel, yes) {
    openModal(title, '<p style="margin:0;color:#d7e5f5;">' + esc(message) + '</p>',
      '<button class="mini-btn" data-close="1">Cancel</button><button class="mini-btn primary" id="confirmYes">' + esc(yesLabel || "OK") + '</button>', true);
    document.getElementById("confirmYes").onclick = function () {
      closeModal();
      yes();
    };
  }

  function openRename(title, value, done) {
    openModal(title, '<div class="field"><label>Name</label><input id="renameInput" value="' + esc(value) + '"></div>',
      '<button class="mini-btn" data-close="1">Cancel</button><button class="mini-btn primary" id="renameOk">Save</button>', true);
    var input = document.getElementById("renameInput");
    input.focus();
    input.select();
    document.getElementById("renameOk").onclick = function () {
      var next = input.value;
      closeModal();
      done(next);
    };
  }

  function openAutoSubtitles() {
    openAutoSubtitlePanel("selected", "Auto Subtitles", "Create Subtitles", "Select an AE layer with audio. Speech is detected locally and turned into subtitle layers.");
  }

  function songDetectorTitle(data) {
    if (!data || !data.match) return "No song match";
    return [data.artist, data.title].filter(Boolean).join(" - ") || data.title || data.artist || "Song found";
  }

  function songDetectorDetails(data, sourcePath) {
    if (!data || !data.match) {
      return "Source: " + sourcePath + "\nNo song match found.\nTry a later Listen From Sec where the music is clear.";
    }
    var lines = [
      "Song: " + songDetectorTitle(data),
      "Artist: " + (data.artist || ""),
      "Title: " + (data.title || ""),
      "Album: " + (data.album || ""),
      "Release: " + (data.release_date || ""),
      "Label: " + (data.label || ""),
      "Timecode: " + (data.timecode || ""),
      "Link: " + (data.song_link || ""),
      "Source: " + sourcePath
    ];
    return lines.join("\n");
  }

  function openSongDetector(sourceMode) {
    var title = "Music Finder";
    var actionLabel = "Import & Detect Song";
    var body =
      '<div class="auto-subtitle-panel">' +
        '<div class="field-grid">' +
          '<div class="field"><label>Listen From Sec</label><input id="songStart" type="number" min="0" max="7200" step="1" value="0"></div>' +
          '<div class="field"><label>Sample Seconds</label><input id="songSeconds" type="number" min="5" max="24" step="1" value="20"></div>' +
        '</div>' +
        '<p class="auto-subtitle-hint">Import a video or audio file and identify the song from a clean sample.</p>' +
        '<div class="auto-subtitle-status" id="songStatus">Ready.</div>' +
        '<pre class="auto-subtitle-details" id="songDetails"></pre>' +
      '</div>';
    openModal(title, body, '<button class="mini-btn" data-close="1">Close</button><button class="mini-btn primary" id="songDetect">' + esc(actionLabel) + '</button>', true);

    var detect = document.getElementById("songDetect");
    var status = document.getElementById("songStatus");
    var details = document.getElementById("songDetails");

    function setStatus(message, error) {
      status.textContent = message || "";
      status.className = "auto-subtitle-status" + (error ? " error" : "");
    }

    function setDetails(message) {
      details.textContent = message || "";
    }

    detect.onclick = function () {
      detect.disabled = true;
      setDetails("");
      var selectedSource = null;
      var options = {
        apiToken: "test",
        startSec: Number(val("songStart")),
        sampleSeconds: Number(val("songSeconds"))
      };
      setStatus("Choose video or audio file...");
      runHostPromise("importSongDetectionSource", {})
        .then(function (source) {
          if (source && source.cancelled) {
            setStatus("Import cancelled.");
            throw { cancelled: true };
          }
          selectedSource = source;
          setDetails("Source: " + selectedSource.path);
          setStatus("Sending sample to music finder...");
          return runSongDetectorHelper(selectedSource, options, setStatus);
        })
        .then(function (result) {
          var data = result && result.data ? result.data : {};
          setDetails(songDetectorDetails(data, selectedSource.path));
          if (!data.match) {
            setStatus("No song match found.", true);
            return;
          }
          setStatus("Song found: " + songDetectorTitle(data));
          toast("Song found: " + songDetectorTitle(data));
        })
        ["catch"](function (error) {
          if (error && error.cancelled) return;
          setStatus(error.message || String(error), true);
        })
        .then(function () {
          detect.disabled = false;
        });
    };
  }

  function openAutoSubtitlePanel(sourceMode, title, actionLabel, hint) {
    var body =
      '<div class="auto-subtitle-panel">' +
        '<div class="field-grid">' +
          '<div class="field"><label>Audio Language</label><select id="asSourceLang">' + autoSubtitleLanguageOptions("source") + '</select></div>' +
          '<div class="field"><label>Subtitle Language</label><select id="asOutputLang">' + autoSubtitleLanguageOptions("output") + '</select></div>' +
          '<div class="field"><label>Words Per Text</label><input id="asWords" type="number" min="1" max="20" step="1" value="7"></div>' +
          '<div class="field"><label>Seconds Per Text</label><input id="asSeconds" type="number" min="0.5" max="10" step="0.1" value="3.0"></div>' +
          '<div class="field"><label>Sync Offset Sec</label><input id="asOffset" type="number" min="-5" max="5" step="0.05" value="-0.15"></div>' +
        '</div>' +
        '<p class="auto-subtitle-hint">' + esc(hint) + '</p>' +
        '<p class="auto-subtitle-hint">Tip: For better subtitle accuracy, use Vocal Remover first to reduce background noise or separate vocals from music. Cleaner speech gives Auto Subtitles a better result.</p>' +
        '<div class="auto-subtitle-status" id="asStatus">Ready.</div>' +
        '<pre class="auto-subtitle-details" id="asDetails"></pre>' +
      '</div>';
    openModal(title, body, '<button class="mini-btn" data-close="1">Close</button><button class="mini-btn primary" id="asCreate">' + esc(actionLabel) + '</button>');

    var button = document.getElementById("asCreate");
    var status = document.getElementById("asStatus");
    var details = document.getElementById("asDetails");

    function setStatus(message, error) {
      status.textContent = message;
      status.className = "auto-subtitle-status" + (error ? " error" : "");
    }

    function setDetails(message) {
      details.textContent = message || "";
    }

    button.onclick = function () {
      button.disabled = true;
      autoSubtitleProgressStartedAt = Date.now();
      setDetails("");
      var settings = autoSubtitleSettings();
      var selectedSource = null;

      setStatus(autoSubtitleProgressText(0, sourceMode === "import" ? "Choose video or audio file..." : "Reading selected layer..."));
      runHostPromise(sourceMode === "import" ? "importAutoSubtitleSource" : "getAutoSubtitleSource", {})
        .then(function (source) {
          if (source && source.cancelled) {
            setStatus("Import cancelled.");
            throw { cancelled: true };
          }
          selectedSource = source;
          setDetails(autoSubtitleBasename(source.path));
          return ensureAutoSubtitleServer(setStatus);
        })
        .then(function () {
          return requestAutoSubtitles(selectedSource, settings, setStatus);
        })
        .then(function (transcription) {
          var captions = normalizeAutoSubtitleCaptions(transcription);
          if (!captions.length) throw new Error("No subtitle text was returned after translation.");
          setStatus(autoSubtitleProgressText(92, "Creating subtitle layers..."));
          return runHostPromise("applyAutoSubtitles", {
            compId: selectedSource.compId,
            layerStartTime: selectedSource.layerStartTime,
            layerInPoint: selectedSource.layerInPoint,
            layerOutPoint: selectedSource.layerOutPoint,
            layerStretch: selectedSource.stretch,
            timingOffset: settings.timingOffset,
            captions: captions,
            fontSize: 56,
            bottomPercent: 86
          });
        })
        .then(function (result) {
          setStatus(autoSubtitleProgressText(100, "Created " + result.count + " subtitle layers."));
          setDetails(
            "Source: " + selectedSource.path +
            "\nAudio language: " + (settings.sourceLanguage || "Auto Detect") +
            "\nSubtitle language: " + (settings.outputLanguage || "original") +
            "\nWords/text: " + settings.maxWords +
            "\nSeconds/text: " + settings.maxSeconds.toFixed(2) +
            "\nSync offset: " + settings.timingOffset.toFixed(2) + " sec"
          );
          toast("Created " + result.count + " subtitle layers.");
        })
        ["catch"](function (error) {
          if (error && error.cancelled) return;
          setStatus(error.message || String(error), true);
        })
        .then(function () {
          button.disabled = false;
          if (status && status.textContent && status.textContent.indexOf("[100%]") === -1 && status.className.indexOf("error") === -1) {
            autoSubtitleProgressStartedAt = 0;
          }
        });
    };
  }

  function openBackgroundRemover() {
    var body =
      '<div class="bg-remove-panel">' +
        '<div class="field-grid">' +
          '<div class="field"><label>Model</label><select id="brModel">' +
            '<option value="isnet-general-use">IS-Net General</option>' +
            '<option value="u2net">U2-Net</option>' +
            '<option value="u2net_human_seg">U2-Net Human</option>' +
            '<option value="isnet-anime">IS-Net Anime</option>' +
            '<option value="silueta">Silueta Fast</option>' +
          '</select></div>' +
          '<div class="field"><label>Input</label><select id="brInput">' +
            '<option value="auto">Auto</option>' +
            '<option value="source">Original Source File</option>' +
            '<option value="frame">Current Comp Frame</option>' +
          '</select></div>' +
        '</div>' +
        '<div class="bg-option-stack">' +
          '<label><input type="checkbox" id="brAlpha" checked><span>Alpha matting for hair and soft edges</span></label>' +
          '<label><input type="checkbox" id="brPost" checked><span>Clean mask after background pass</span></label>' +
          '<label><input type="checkbox" id="brBackup" checked><span>Backup original before source replace</span></label>' +
          '<label><input type="checkbox" id="brHideOriginal" checked><span>Hide original in comp-frame mode</span></label>' +
        '</div>' +
        '<p class="auto-subtitle-hint">First install/run downloads the local tools and model.</p>' +
        '<div class="auto-subtitle-status" id="brStatus">Ready.</div>' +
        '<pre class="auto-subtitle-details" id="brDetails"></pre>' +
      '</div>';
    openModal("Auto BG Remover", body, '<button class="mini-btn" data-close="1">Close</button><button class="mini-btn primary" id="brRun">Remove BG</button>');

    var button = document.getElementById("brRun");
    var status = document.getElementById("brStatus");
    var details = document.getElementById("brDetails");

    function setStatus(message, error) {
      status.textContent = message;
      status.className = "auto-subtitle-status" + (error ? " error" : "");
    }

    function setDetails(message) {
      details.textContent = message || "";
    }

    button.onclick = function () {
      button.disabled = true;
      setDetails("");
      var model = document.getElementById("brModel").value;
      var inputMode = document.getElementById("brInput").value;
      var alphaMatting = document.getElementById("brAlpha").checked;
      var postProcess = document.getElementById("brPost").checked;
      var backup = document.getElementById("brBackup").checked;
      var hideOriginal = document.getElementById("brHideOriginal").checked;
      var preparedData = null;
      var helperResult = null;

      setStatus("Preparing selected layer...");
      runHostPromise("prepareBgRemoveInput", {
        mode: inputMode,
        model: model
      })
        .then(function (prepared) {
          preparedData = prepared;
          setDetails("Input: " + prepared.inputPath + "\nOutput: " + prepared.outputPath);
          setStatus("Running local tools. First run can take several minutes...");
          var args = [
            "--input", prepared.inputPath,
            "--output", prepared.outputPath,
            "--model", model
          ];
          if (alphaMatting) args.push("--alpha-matting");
          if (postProcess) args.push("--post-process");
          return runBackgroundHelper(args, setStatus);
        })
        .then(function (result) {
          helperResult = result;
          setStatus("Importing transparent PNG...");
          return runHostPromise("importBgRemoveResult", {
            jobFolder: preparedData.jobFolder,
            outputPath: preparedData.outputPath,
            inputMode: preparedData.inputMode,
            layerIndex: preparedData.layerIndex,
            layerName: preparedData.layerName,
            backup: backup,
            hideOriginal: hideOriginal,
            imageWidth: result.width,
            imageHeight: result.height
          });
        })
        .then(function () {
          setStatus("Background removed.");
          setDetails(
            "Model: " + model +
            "\nMode: " + preparedData.inputMode +
            "\nSize: " + helperResult.width + " x " + helperResult.height +
            "\nOutput: " + preparedData.outputPath
          );
          toast("Background removed.");
        })
        ["catch"](function (error) {
          setStatus(error.message || String(error), true);
        })
        .then(function () {
          button.disabled = false;
        });
    };
  }

  function selectedCheckboxValues(root) {
    var values = [];
    var boxes = root.querySelectorAll("input[type=checkbox][data-value]:checked");
    for (var i = 0; i < boxes.length; i++) values.push(boxes[i].getAttribute("data-value"));
    return values;
  }

  function selectedCheckboxPaths(root) {
    var values = [];
    var boxes = root.querySelectorAll("input[type=checkbox][data-path]:checked");
    for (var i = 0; i < boxes.length; i++) values.push(boxes[i].getAttribute("data-path"));
    return values;
  }

  function rowFromTarget(target, root) {
    while (target && target !== root) {
      if (target.className && String(target.className).indexOf("check-row") !== -1) return target;
      target = target.parentNode;
    }
    return null;
  }

  function enableDragSelect(root, done) {
    var box = document.createElement("div");
    var selecting = false;
    var moved = false;
    var suppressClick = false;
    var startRow = null;
    var startX = 0;
    var startY = 0;
    var startContentX = 0;
    var startContentY = 0;
    var dragValue = true;
    var initial = {};
    var lastDragEvent = null;
    var scrollTimer = null;

    root._selectDone = done || null;
    root.className += root.className.indexOf("selectable-list") === -1 ? " selectable-list" : "";
    box.className = "selection-box hidden";
    root.appendChild(box);

    function setRow(row, value) {
      if (!row) return;
      var box = row.querySelector("input[type=checkbox]");
      if (box) box.checked = value;
    }
    function rowValue(row, fallback) {
      var input = row.querySelector("input[type=checkbox]");
      return input ? (input.getAttribute("data-value") || String(fallback)) : String(fallback);
    }
    function rowChecked(row) {
      var input = row.querySelector("input[type=checkbox]");
      return input ? !!input.checked : false;
    }
    function rememberRows() {
      initial = {};
      var rows = root.querySelectorAll(".check-row");
      for (var i = 0; i < rows.length; i++) {
        initial[rowValue(rows[i], i)] = rowChecked(rows[i]);
      }
    }
    function rectsTouch(a, b) {
      return !(a.right < b.left || a.left > b.right || a.bottom < b.top || a.top > b.bottom);
    }
    function pointerContentPoint(ev) {
      var rootRect = root.getBoundingClientRect();
      return {
        x: ev.clientX - rootRect.left + root.scrollLeft,
        y: ev.clientY - rootRect.top + root.scrollTop
      };
    }
    function rowContentRect(row) {
      return {
        left: row.offsetLeft,
        top: row.offsetTop,
        right: row.offsetLeft + row.offsetWidth,
        bottom: row.offsetTop + row.offsetHeight
      };
    }
    function updateBox(ev) {
      var point = pointerContentPoint(ev);
      var left = Math.min(startContentX, point.x);
      var top = Math.min(startContentY, point.y);
      var right = Math.max(startContentX, point.x);
      var bottom = Math.max(startContentY, point.y);
      box.style.left = left + "px";
      box.style.top = top + "px";
      box.style.width = Math.max(1, right - left) + "px";
      box.style.height = Math.max(1, bottom - top) + "px";
      box.className = "selection-box";
      return { left: left, top: top, right: right, bottom: bottom };
    }
    function applyBox(ev) {
      autoScroll(ev);
      var rect = updateBox(ev);
      var rows = root.querySelectorAll(".check-row");
      for (var i = 0; i < rows.length; i++) {
        var row = rows[i];
        var key = rowValue(row, i);
        var hit = row.style.display !== "none" && rectsTouch(rowContentRect(row), rect);
        setRow(row, hit ? dragValue : initial[key]);
        row.className = String(row.className).replace(/\s*marquee-hit/g, "") + (hit ? " marquee-hit" : "");
      }
    }
    function cleanupHits() {
      var rows = root.querySelectorAll(".check-row");
      for (var i = 0; i < rows.length; i++) {
        rows[i].className = String(rows[i].className).replace(/\s*marquee-hit/g, "");
      }
    }
    function autoScroll(ev) {
      if (!ev) return;
      var rect = root.getBoundingClientRect();
      var edge = 34;
      var amount = 0;
      if (ev.clientY < rect.top + edge) amount = -Math.ceil((rect.top + edge - ev.clientY) / 3);
      else if (ev.clientY > rect.bottom - edge) amount = Math.ceil((ev.clientY - (rect.bottom - edge)) / 3);
      if (amount) root.scrollTop += Math.max(-18, Math.min(18, amount));
    }
    function startAutoScroll() {
      if (scrollTimer) return;
      scrollTimer = setInterval(function () {
        if (!selecting || !moved || !lastDragEvent) return;
        applyBox(lastDragEvent);
      }, 35);
    }
    function stopAutoScroll() {
      if (scrollTimer) clearInterval(scrollTimer);
      scrollTimer = null;
      lastDragEvent = null;
    }
    function changed() {
      var rows = root.querySelectorAll(".check-row");
      for (var i = 0; i < rows.length; i++) {
        if (initial[rowValue(rows[i], i)] !== rowChecked(rows[i])) return true;
      }
      return false;
    }
    root.onmousedown = function (ev) {
      if (ev.button !== 0) return;
      startRow = rowFromTarget(ev.target, root);
      startX = ev.clientX;
      startY = ev.clientY;
      var startPoint = pointerContentPoint(ev);
      startContentX = startPoint.x;
      startContentY = startPoint.y;
      moved = false;
      selecting = true;
      suppressClick = true;
      dragValue = startRow ? !rowChecked(startRow) : true;
      rememberRows();
      box.className = "selection-box hidden";
      startAutoScroll();
      ev.preventDefault();
    };
    root.onclick = function (ev) {
      if (!suppressClick) return;
      ev.preventDefault();
      ev.stopPropagation();
      suppressClick = false;
      return false;
    };
    document.addEventListener("mousemove", function (ev) {
      if (!selecting) return;
      if (!moved && Math.abs(ev.clientX - startX) + Math.abs(ev.clientY - startY) < 5) return;
      moved = true;
      lastDragEvent = ev;
      applyBox(ev);
      ev.preventDefault();
    });
    document.addEventListener("mouseup", function (ev) {
      if (!selecting) return;
      selecting = false;
      if (moved) {
        applyBox(ev);
      } else {
        setRow(startRow, dragValue);
      }
      stopAutoScroll();
      box.className = "selection-box hidden";
      cleanupHits();
      if (changed() && root._selectDone) root._selectDone();
      setTimeout(function () { suppressClick = false; }, 0);
    });
  }

  function filterRows(input, root) {
    var q = input.value.toLowerCase();
    var rows = root.querySelectorAll(".check-row");
    for (var i = 0; i < rows.length; i++) {
      rows[i].style.display = rows[i].textContent.toLowerCase().indexOf(q) === -1 ? "none" : "";
    }
  }

  function openQuickReverse() {
    run("getQuickReversePresets", { extensionPath: extensionPath() }, function (res) {
      var items = res.ok && res.data && res.data.items ? res.data.items : [
        { name: "Wizard Reverse V5", preset: "reverse", path: "" },
        { name: "Wizard Remap V1", preset: "remap", path: "" }
      ];
      var html = '<div class="quick-preset-grid" id="quickPresetGrid">';
      for (var i = 0; i < items.length; i++) {
        var iconId = items[i].preset === "remap" ? "resetTransform" : "quickReverse";
        var canDelete = !!items[i].canDelete || items[i].preset === "custom";
        var customIndex = typeof items[i].customIndex === "number" ? items[i].customIndex : i;
        html += '<div class="quick-preset-wrap">' +
          '<button class="tool-btn mini-choice quick-choice" data-preset="' + esc(items[i].preset || "") + '" data-path="' + esc(items[i].path || "") + '" data-name="' + esc(items[i].name || "Reverse FFX") + '"><span class="btn-icon">' + iconFor(iconId) + '</span><span class="btn-label">' + esc(items[i].name || "Reverse FFX") + '</span></button>' +
          (canDelete ? '<button class="quick-preset-delete" data-index="' + customIndex + '" title="Delete custom FFX">x</button>' : '') +
        '</div>';
      }
      html += '</div>';
      openModal("Quick Reverse", html, '<button class="mini-btn" id="quickAddFfx">Add Reverse FFX</button><button class="mini-btn" data-close="1">Close</button>', true);
      var choices = document.querySelectorAll(".quick-choice");
      for (var c = 0; c < choices.length; c++) {
        choices[c].onclick = function () {
          run("quickReverse", {
            preset: this.getAttribute("data-preset") || "reverse",
            path: this.getAttribute("data-path") || "",
            name: this.getAttribute("data-name") || "Reverse FFX",
            extensionPath: extensionPath()
          }, function (out) { if (out.ok) closeModal(); });
        };
      }
      document.getElementById("quickAddFfx").onclick = function () {
        run("addQuickReversePreset", {}, function (out) { if (out.ok) openQuickReverse(); }, true);
      };
      var deleteBtns = document.querySelectorAll(".quick-preset-delete");
      for (var d = 0; d < deleteBtns.length; d++) {
        deleteBtns[d].onclick = function (ev) {
          ev.preventDefault();
          ev.stopPropagation();
          var index = parseInt(this.getAttribute("data-index"), 10);
          confirmDialog("Delete Reverse FFX", "Delete this custom reverse FFX from the list?", "Delete", function () {
            run("removeQuickReversePreset", { index: index }, function (out) { if (out.ok) openQuickReverse(); }, true);
          });
        };
      }
    }, true);
  }

  function openLayerCreateMode(commandId, title) {
    var body =
      '<div class="quick-preset-grid create-mode-grid">' +
        '<button class="tool-btn mini-choice create-mode-choice" data-mode="span">' +
          '<span class="btn-icon">' + iconFor(commandId) + '</span>' +
          '<span class="btn-label">One Big Layer</span>' +
        '</button>' +
        '<button class="tool-btn mini-choice create-mode-choice" data-mode="perLayer">' +
          '<span class="btn-icon">' + iconFor(commandId) + '</span>' +
          '<span class="btn-label">One Per Clip</span>' +
        '</button>' +
      '</div>' +
      '<p class="auto-subtitle-hint">One Big Layer spans the whole selected range. One Per Clip creates matching layers for each selected clip.</p>';
    openModal(title, body, '<button class="mini-btn" data-close="1">Close</button>', true);
    var buttons = document.querySelectorAll(".create-mode-choice");
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].onclick = function () {
        var mode = this.getAttribute("data-mode") || "span";
        run(commandId, { mode: mode }, function (out) { if (out.ok) closeModal(); });
      };
    }
  }

  function openSolid() {
    run("getCompSettings", {}, function (res) {
      var comp = res.ok && res.data ? res.data : { width: 1920, height: 1080, pixelAspect: 1 };
      var body = '<div class="solid-ui">' +
        '<div class="solid-field solid-name"><label>Name</label><input id="solidName" value="Black Solid 1"></div>' +
        '<section class="solid-section"><b>Size</b>' +
          '<div class="solid-size-grid">' +
            '<label>Width</label><input id="solidWidth" value="' + esc(comp.width || 1920) + '"><span>px</span>' +
            '<label>Height</label><input id="solidHeight" value="' + esc(comp.height || 1080) + '"><span>px</span>' +
            '<label>Units</label><select id="solidUnits"><option>pixels</option></select><span></span>' +
            '<label>Pixel Aspect</label><select id="solidPixel"><option>Square Pixels</option></select><span></span>' +
          '</div>' +
          '<label class="solid-check"><input type="checkbox" id="solidLock"> Lock Aspect Ratio</label>' +
          '<button class="mini-btn" id="solidCompSize">Make Comp Size</button>' +
        '</section>' +
        '<section class="solid-section"><b>Color</b>' +
          '<div class="solid-color-grid">' +
            '<div class="solid-sv" id="solidSv"><div class="solid-sv-white"></div><div class="solid-sv-black"></div><i id="solidSvKnob"></i></div>' +
            '<div class="solid-hue" id="solidHue"><i id="solidHueKnob"></i></div>' +
            '<div class="solid-color-fields">' +
              '<div class="solid-preview" id="solidPreview"></div>' +
              '<label>#<input id="solidHex" value="000000"></label>' +
              '<div class="solid-rgb-row"><span>R</span><input id="solidR" value="0"></div>' +
              '<div class="solid-rgb-row"><span>G</span><input id="solidG" value="0"></div>' +
              '<div class="solid-rgb-row"><span>B</span><input id="solidB" value="0"></div>' +
            '</div>' +
          '</div>' +
        '</section>' +
      '</div>';
      openModal("Solid Settings", body, '<button class="mini-btn" data-close="1">Cancel</button><button class="mini-btn primary" id="addSolidOk">OK</button>');
      var modal = overlay.querySelector(".modal");
      if (modal) modal.className += " solid-modal";
      bindSolidPicker(comp);
    }, true);

    function bindSolidPicker(comp) {
      var hue = 0, sat = 0, val = 0;
      var compW = parseInt(comp.width, 10) || 1920;
      var compH = parseInt(comp.height, 10) || 1080;
      var aspect = compW / Math.max(1, compH);
      var solidW = document.getElementById("solidWidth");
      var solidH = document.getElementById("solidHeight");
      var solidLock = document.getElementById("solidLock");
      var dragging = "";
      function clamp255(v) { v = parseInt(v, 10); return isNaN(v) ? 0 : Math.max(0, Math.min(255, v)); }
      function clampSize(v, fallback) { v = parseInt(v, 10); return isNaN(v) || v < 1 ? fallback : Math.min(30000, v); }
      function hsvToRgb(h, s, v) {
        var c = v * s;
        var x = c * (1 - Math.abs((h / 60) % 2 - 1));
        var m = v - c;
        var r = 0, g = 0, b = 0;
        if (h < 60) { r = c; g = x; }
        else if (h < 120) { r = x; g = c; }
        else if (h < 180) { g = c; b = x; }
        else if (h < 240) { g = x; b = c; }
        else if (h < 300) { r = x; b = c; }
        else { r = c; b = x; }
        return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
      }
      function rgbToHex(rgb) {
        var out = "";
        for (var i = 0; i < 3; i++) out += ("0" + clamp255(rgb[i]).toString(16)).slice(-2);
        return out.toUpperCase();
      }
      function hexToRgb(text) {
        var hex = String(text || "").replace(/[^0-9a-f]/gi, "").slice(0, 6);
        while (hex.length < 6) hex += "0";
        return [parseInt(hex.substr(0, 2), 16), parseInt(hex.substr(2, 2), 16), parseInt(hex.substr(4, 2), 16)];
      }
      function rgbToHsv(r, g, b) {
        r /= 255; g /= 255; b /= 255;
        var max = Math.max(r, g, b), min = Math.min(r, g, b);
        var d = max - min;
        var h = 0;
        if (d) {
          if (max === r) h = ((g - b) / d) % 6;
          else if (max === g) h = (b - r) / d + 2;
          else h = (r - g) / d + 4;
          h *= 60;
          if (h < 0) h += 360;
        }
        return [h, max === 0 ? 0 : d / max, max];
      }
      function updateFromHsv() {
        var rgb = hsvToRgb(hue, sat, val);
        document.getElementById("solidR").value = rgb[0];
        document.getElementById("solidG").value = rgb[1];
        document.getElementById("solidB").value = rgb[2];
        document.getElementById("solidHex").value = rgbToHex(rgb);
        document.getElementById("solidPreview").style.background = "rgb(" + rgb.join(",") + ")";
        document.getElementById("solidSv").style.backgroundColor = "hsl(" + hue + ", 100%, 50%)";
        document.getElementById("solidSvKnob").style.left = (sat * 100) + "%";
        document.getElementById("solidSvKnob").style.top = ((1 - val) * 100) + "%";
        document.getElementById("solidHueKnob").style.top = ((hue / 360) * 100) + "%";
      }
      function updateFromRgb() {
        var rgb = [clamp255(document.getElementById("solidR").value), clamp255(document.getElementById("solidG").value), clamp255(document.getElementById("solidB").value)];
        var hsv = rgbToHsv(rgb[0], rgb[1], rgb[2]);
        hue = hsv[0]; sat = hsv[1]; val = hsv[2];
        updateFromHsv();
      }
      function pickSv(ev) {
        var box = document.getElementById("solidSv").getBoundingClientRect();
        sat = Math.max(0, Math.min(1, (ev.clientX - box.left) / box.width));
        val = Math.max(0, Math.min(1, 1 - (ev.clientY - box.top) / box.height));
        updateFromHsv();
      }
      function pickHue(ev) {
        var box = document.getElementById("solidHue").getBoundingClientRect();
        hue = Math.max(0, Math.min(359.99, ((ev.clientY - box.top) / box.height) * 360));
        updateFromHsv();
      }
      document.getElementById("solidSv").onmousedown = function (ev) { dragging = "sv"; pickSv(ev); };
      document.getElementById("solidHue").onmousedown = function (ev) { dragging = "hue"; pickHue(ev); };
      document.addEventListener("mousemove", solidDragMove);
      document.addEventListener("mouseup", solidDragEnd);
      var oldCleanup = overlay._solidCleanup;
      if (oldCleanup) oldCleanup();
      overlay._solidCleanup = function () {
        document.removeEventListener("mousemove", solidDragMove);
        document.removeEventListener("mouseup", solidDragEnd);
      };
      function solidDragMove(ev) {
        if (dragging === "sv") pickSv(ev);
        if (dragging === "hue") pickHue(ev);
      }
      function solidDragEnd() { dragging = ""; }
      solidW.oninput = function () {
        if (solidLock.checked) solidH.value = Math.round(clampSize(solidW.value, compW) / aspect);
      };
      solidH.oninput = function () {
        if (solidLock.checked) solidW.value = Math.round(clampSize(solidH.value, compH) * aspect);
      };
      document.getElementById("solidCompSize").onclick = function () {
        solidW.value = compW;
        solidH.value = compH;
      };
      document.getElementById("solidHex").oninput = function () {
        var rgb = hexToRgb(this.value);
        document.getElementById("solidR").value = rgb[0];
        document.getElementById("solidG").value = rgb[1];
        document.getElementById("solidB").value = rgb[2];
        updateFromRgb();
      };
      document.getElementById("solidR").oninput = updateFromRgb;
      document.getElementById("solidG").oninput = updateFromRgb;
      document.getElementById("solidB").oninput = updateFromRgb;
      document.getElementById("addSolidOk").onclick = function () {
        var rgb = [clamp255(document.getElementById("solidR").value), clamp255(document.getElementById("solidG").value), clamp255(document.getElementById("solidB").value)];
        var payload = {
          name: document.getElementById("solidName").value || "Solid",
          width: clampSize(solidW.value, compW),
          height: clampSize(solidH.value, compH),
          color: [rgb[0] / 255, rgb[1] / 255, rgb[2] / 255]
        };
        if (overlay._solidCleanup) { overlay._solidCleanup(); overlay._solidCleanup = null; }
        closeModal();
        run("addSolid", payload);
      };
      updateFromHsv();
    }
  }

  function openTextManager() {
    run("getTextLayers", {}, function (res) {
      if (!res.ok) return;
      var items = res.data && res.data.items ? res.data.items : [];
      var html = '<div class="list-toolbar"><input id="txtSearch" placeholder="Search"><button class="mini-btn" id="txtToggle">All</button><button class="mini-btn" id="txtNone">None</button></div>' +
        '<div class="item-list" id="txtList">';
      for (var i = 0; i < items.length; i++) {
        html += '<label class="check-row"><input type="checkbox" data-value="' + esc(items[i].id) + '"><span>' + esc(items[i].name) + '<small>' + esc(items[i].compName + " | " + items[i].text) + '</small></span></label>';
      }
      html += '</div><div class="field" style="margin-top:8px;"><label>Replace checked with</label><input id="replaceText" value="NEW TEXT"></div>';
      openModal("Rename Texts", html, '<button class="mini-btn" data-close="1">Close</button><button class="mini-btn primary" id="txtApply">Batch Replace</button>');
      var list = document.getElementById("txtList");
      enableDragSelect(list);
      document.getElementById("txtSearch").oninput = function () { filterRows(this, list); };
      document.getElementById("txtToggle").onclick = function () {
        var boxes = list.querySelectorAll("input[type=checkbox]");
        for (var j = 0; j < boxes.length; j++) if (boxes[j].parentNode.style.display !== "none") boxes[j].checked = true;
      };
      document.getElementById("txtNone").onclick = function () {
        var boxes = list.querySelectorAll("input[type=checkbox]");
        for (var j = 0; j < boxes.length; j++) boxes[j].checked = false;
      };
      document.getElementById("txtApply").onclick = function () {
        run("replaceTextLayers", { ids: selectedCheckboxValues(list), text: document.getElementById("replaceText").value }, function (out) {
          if (out.ok) closeModal();
        });
      };
    }, true);
  }

  function openCompSettings() {
    run("getCompSettings", {}, function (res) {
      if (!res.ok) return;
      var d = res.data;
      var body = '<div class="field-grid">' +
        field("Comp Name", "name", d.name) +
        field("Frame Rate", "frameRate", d.frameRate) +
        field("Width", "width", d.width) +
        field("Height", "height", d.height) +
        '<div class="field"><label>Pixel Aspect</label><select id="pixelIndex"><option value="0">Square Pixels</option><option value="1">D1/DV NTSC</option><option value="2">D1/DV PAL</option><option value="3">HD 1080/24</option></select></div>' +
        '<div class="field"><label>Preview Frame</label><select id="previewIndex"><option value="0">Non-Drop Frame</option><option value="1">Drop Frame</option></select></div>' +
        field("Duration", "durationTc", d.durationTc) +
        '</div>';
      openModal("Composition Settings", body, '<button class="mini-btn" data-close="1">Cancel</button><button class="mini-btn primary" id="compApply">Apply</button>');
      document.getElementById("pixelIndex").value = d.pixelIndex || 0;
      document.getElementById("previewIndex").value = d.previewIndex || 0;
      document.getElementById("compApply").onclick = function () {
        run("applyCompSettings", {
          name: val("name"),
          frameRate: val("frameRate"),
          width: val("width"),
          height: val("height"),
          pixelIndex: val("pixelIndex"),
          previewIndex: val("previewIndex"),
          durationTc: val("durationTc")
        }, function (out) { if (out.ok) closeModal(); });
      };
    }, true);
  }

  function openFlowGraph() {
    activeTab = "flow";
    localStorage.setItem(tabKey, activeTab);
    animateGridNext = true;
    renderTabs();
    renderButtons();
  }

  function renderFlowPage(page) {
    var builtIns = [
      { name: "Simple 1", value: [0.50, 0.00, 0.50, 1.00] },
      { name: "Simple 2", value: [0.36, 0.00, 0.18, 1.00] },
      { name: "Hard 1", value: [0.18, 0.00, 0.02, 1.00] },
      { name: "Hard 2", value: [0.88, 0.00, 0.08, 1.00] }
    ];
    var last = loadFlowLast();
    var state = {
      value: last.value || builtIns[0].value.slice(0),
      name: last.name || "Current"
    };
    var dragHandle = 0;
    var dragView = null;
    var graph = { left: 28, top: 22, width: 256, height: 156, base: 178 };
    var flowMin = -1000000;
    var flowMax = 1000000;

    page.className = "tab-page flow-page";
    page.innerHTML =
      '<div class="flow-panel flow-panel-full">' +
        '<div class="flow-toolbar"><button class="flow-values-btn" id="flowValues" title="Edit bezier values"></button><button class="mini-btn" id="flowSave">Save Preset</button><button class="mini-btn primary" id="flowApply">Apply</button></div>' +
        '<div class="flow-stage flow-stage-full">' +
          '<svg class="flow-graph" id="flowGraphSvg" viewBox="0 0 312 206" aria-label="Flow Graph">' +
            '<defs><linearGradient id="flowGlow" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#28d8ff"/><stop offset="1" stop-color="#ffc857"/></linearGradient></defs>' +
            '<rect class="flow-bg" x="0" y="0" width="312" height="206" rx="6"/>' +
            '<g class="flow-grid">' +
              '<path d="M28 22v156M80 22v156M132 22v156M184 22v156M236 22v156M284 22v156"/>' +
              '<path d="M28 22h256M28 61h256M28 100h256M28 139h256M28 178h256"/>' +
            '</g>' +
            '<rect id="flowUnitBox" class="flow-unit-box" x="28" y="22" width="256" height="156"/>' +
            '<path id="flowGuide1" class="flow-guide" d=""/>' +
            '<path id="flowGuide2" class="flow-guide" d=""/>' +
            '<path id="flowCurve" class="flow-curve" d=""/>' +
            '<circle id="flowP0" class="flow-dot fixed" r="5"/>' +
            '<circle id="flowP3" class="flow-dot fixed" r="5"/>' +
            '<circle id="flowP1" class="flow-dot control" data-handle="1" r="7"/>' +
            '<circle id="flowP2" class="flow-dot control" data-handle="2" r="7"/>' +
          '</svg>' +
        '</div>' +
        '<div class="flow-readout"><span id="flowName"></span><div class="flow-graph-actions"><button class="mini-btn" id="flowCopyGraph">Copy Graph</button><button class="mini-btn primary" id="flowPasteGraph">Paste Graph</button></div><b>Ease</b></div>' +
        '<div class="flow-presets compact" id="flowPresets"></div>' +
        '<div class="flow-preset-actions"><button class="mini-btn danger" id="flowDeletePreset">Delete Saved Preset</button></div>' +
      '</div>';

    var svg = document.getElementById("flowGraphSvg");
    var presetBox = document.getElementById("flowPresets");
    var valuesBtn = document.getElementById("flowValues");
    document.getElementById("flowApply").onclick = function () {
      state.name = state.name || "Current";
      saveFlowLast();
      run("applyFlowEase", { name: state.name || "Flow Graph", value: state.value.slice(0), extensionPath: extensionPath() });
    };
    document.getElementById("flowSave").onclick = showSavePreset;
    document.getElementById("flowDeletePreset").onclick = deleteCurrentPreset;
    document.getElementById("flowCopyGraph").onclick = function () {
      run("copyGraph", {}, function (out) {
        if (out && out.ok && out.data && out.data.value) {
          state.value = normalizeFlowValue(out.data.value);
          state.name = out.data.name || "Copied Graph";
          saveFlowLast();
          renderFlow();
        }
      });
    };
    document.getElementById("flowPasteGraph").onclick = function () { run("pasteGraph", {}); };
    valuesBtn.onclick = showValueEditor;
    var handles = svg.querySelectorAll(".flow-dot.control");
    for (var h = 0; h < handles.length; h++) {
      handles[h].onmousedown = startFlowDrag;
      handles[h].ontouchstart = startFlowDrag;
      if (window.PointerEvent) handles[h].onpointerdown = startFlowDrag;
    }
    document.addEventListener("mousemove", flowMouseMove);
    document.addEventListener("mouseup", flowMouseUp);
    document.addEventListener("touchmove", flowMouseMove, false);
    document.addEventListener("touchend", flowMouseUp, false);
    document.addEventListener("touchcancel", flowMouseUp, false);
    if (window.PointerEvent) {
      document.addEventListener("pointermove", flowMouseMove);
      document.addEventListener("pointerup", flowMouseUp);
      document.addEventListener("pointercancel", flowMouseUp);
    }
    flowCleanup = function () {
      document.removeEventListener("mousemove", flowMouseMove);
      document.removeEventListener("mouseup", flowMouseUp);
      document.removeEventListener("touchmove", flowMouseMove, false);
      document.removeEventListener("touchend", flowMouseUp, false);
      document.removeEventListener("touchcancel", flowMouseUp, false);
      if (window.PointerEvent) {
        document.removeEventListener("pointermove", flowMouseMove);
        document.removeEventListener("pointerup", flowMouseUp);
        document.removeEventListener("pointercancel", flowMouseUp);
      }
    };
    renderFlow();

    function flowDataFile(fileName) {
      if (!nodeAvailable()) return "";
      try {
        var path = require("path");
        var os = require("os");
        return path.join(localWfDataDir(path, os), fileName);
      } catch (e) {
        return "";
      }
    }
    function loadFlowJsonFile(fileName, fallback) {
      if (!nodeAvailable()) return fallback;
      try {
        var fs = require("fs");
        var file = flowDataFile(fileName);
        if (!file || !fs.existsSync(file)) return fallback;
        return JSON.parse(fs.readFileSync(file, "utf8"));
      } catch (e) {
        return fallback;
      }
    }
    function saveFlowJsonFile(fileName, value) {
      if (!nodeAvailable()) return;
      try {
        var fs = require("fs");
        var path = require("path");
        var file = flowDataFile(fileName);
        if (!file) return;
        ensureDirectory(fs, path.dirname(file));
        fs.writeFileSync(file, JSON.stringify(value || null, null, 2), "utf8");
      } catch (e) {}
    }
    function flowRawHasData(item) {
      return !!(item && (item.name || (item.value && item.value.length === 4)));
    }
    function loadFlowLastRaw() {
      try { return JSON.parse(localStorage.getItem(flowLastKey) || "{}") || {}; } catch (e) { return {}; }
    }
    function loadFlowLast() {
      var localRaw = loadFlowLastRaw();
      var fileRaw = loadFlowJsonFile("flow_last.json", {});
      var chosen = {};
      if (flowRawHasData(localRaw) && flowRawHasData(fileRaw)) {
        chosen = (Number(fileRaw.savedAt || 0) > Number(localRaw.savedAt || 0)) ? fileRaw : localRaw;
      } else if (flowRawHasData(localRaw)) {
        chosen = localRaw;
      } else if (flowRawHasData(fileRaw)) {
        chosen = fileRaw;
      }
      if (!flowRawHasData(chosen)) return {};
      var normalized = normalizeFlowState(chosen);
      saveFlowLastData(normalized.name, normalized.value, chosen.savedAt || Date.now());
      return normalized;
    }
    function normalizeFlowPresetList(saved) {
      var out = [];
      if (!saved || !saved.length) return out;
      for (var i = 0; i < saved.length; i++) {
        var item = normalizeFlowState(saved[i]);
        if (item.name) out.push(item);
      }
      return out;
    }
    function mergeFlowPresetLists(fileItems, localItems) {
      var out = [];
      var seen = {};
      function addAll(items) {
        for (var i = 0; i < items.length; i++) {
          var item = normalizeFlowState(items[i]);
          if (!item.name) continue;
          var key = item.name.toLowerCase();
          if (seen[key] !== undefined) out[seen[key]] = item;
          else {
            seen[key] = out.length;
            out.push(item);
          }
        }
      }
      addAll(fileItems || []);
      addAll(localItems || []);
      return out;
    }
    function loadFlowPresets() {
      var local = [];
      try { local = normalizeFlowPresetList(JSON.parse(localStorage.getItem(flowPresetKey) || "[]")); } catch (e) { local = []; }
      var persisted = normalizeFlowPresetList(loadFlowJsonFile("flow_presets.json", []));
      var merged = mergeFlowPresetLists(persisted, local);
      if (merged.length || persisted.length || local.length) saveFlowPresets(merged);
      return merged;
    }
    function saveFlowPresets(items) {
      var normalized = normalizeFlowPresetList(items || []);
      try { localStorage.setItem(flowPresetKey, JSON.stringify(normalized)); } catch (e) {}
      saveFlowJsonFile("flow_presets.json", normalized);
    }
    function saveFlowLastData(name, value, savedAt) {
      var data = { value: normalizeFlowValue(value), name: String(name || "Current"), savedAt: savedAt || Date.now() };
      try { localStorage.setItem(flowLastKey, JSON.stringify(data)); } catch (e) {}
      saveFlowJsonFile("flow_last.json", data);
    }
    function saveFlowLast() { saveFlowLastData(state.name, state.value, Date.now()); }
    function normalizeFlowState(item) {
      item = item || {};
      return { name: String(item.name || ""), value: normalizeFlowValue(item.value) };
    }
    function normalizeFlowValue(value) {
      var fallback = builtIns[0].value.slice(0);
      if (!value || value.length !== 4) return fallback;
      var out = [];
      var allZero = true;
      for (var i = 0; i < 4; i++) {
        out.push(clampFlow(value[i], fallback[i]));
        if (Math.abs(out[i]) > 0.001) allZero = false;
      }
      return allZero ? fallback : out;
    }
    function clampFlow(value, fallback) {
      var n = parseFloat(value);
      if (isNaN(n)) n = fallback;
      return Math.max(flowMin, Math.min(flowMax, n));
    }
    function snapFlow(value) {
      var n = clampFlow(value, 0);
      if (Math.abs(n) < 0.035) return 0;
      if (Math.abs(n - 1) < 0.035) return 1;
      return n;
    }
    function formatValue(v) { return clampFlow(v, 0).toFixed(2); }
    function valuesText(v) { return formatValue(v[0]) + ", " + formatValue(v[1]) + ", " + formatValue(v[2]) + ", " + formatValue(v[3]); }
    function flowView(v) {
      var minX = Math.min(0, 1, v[0], v[2]);
      var maxX = Math.max(0, 1, v[0], v[2]);
      var minY = Math.min(0, 1, v[1], v[3]);
      var maxY = Math.max(0, 1, v[1], v[3]);
      if (minX >= 0 && maxX <= 1) { minX = 0; maxX = 1; }
      else { var px = Math.max(0.08, (maxX - minX) * 0.08); minX -= px; maxX += px; }
      if (minY >= 0 && maxY <= 1) { minY = 0; maxY = 1; }
      else { var py = Math.max(0.08, (maxY - minY) * 0.08); minY -= py; maxY += py; }
      return { minX: minX, maxX: maxX, minY: minY, maxY: maxY };
    }
    function flowPoint(v, index, view) {
      var x = index === 0 ? 0 : (index === 3 ? 1 : v[index === 1 ? 0 : 2]);
      var y = index === 0 ? 0 : (index === 3 ? 1 : v[index === 1 ? 1 : 3]);
      return { x: graph.left + ((x - view.minX) / (view.maxX - view.minX)) * graph.width, y: graph.base - ((y - view.minY) / (view.maxY - view.minY)) * graph.height };
    }
    function flowPath(v, view) {
      var p0 = flowPoint(v, 0, view);
      var p1 = flowPoint(v, 1, view);
      var p2 = flowPoint(v, 2, view);
      var p3 = flowPoint(v, 3, view);
      return "M" + p0.x + " " + p0.y + " C" + p1.x + " " + p1.y + " " + p2.x + " " + p2.y + " " + p3.x + " " + p3.y;
    }
    function previewPath(v) {
      var pv = { minX: 0, maxX: 1, minY: 0, maxY: 1 };
      var old = graph;
      graph = { left: 8, top: 8, width: 72, height: 28, base: 36 };
      var d = flowPath(v, pv);
      graph = old;
      return d;
    }
    function setCircle(id, point) {
      var el = document.getElementById(id);
      el.setAttribute("cx", point.x);
      el.setAttribute("cy", point.y);
    }
    function flowEventPoint(ev) {
      var source = ev;
      if (ev.touches && ev.touches.length) source = ev.touches[0];
      else if (ev.changedTouches && ev.changedTouches.length) source = ev.changedTouches[0];
      return { x: source.clientX || 0, y: source.clientY || 0 };
    }
    function svgPoint(ev) {
      var point = flowEventPoint(ev);
      if (svg.createSVGPoint) {
        var pt = svg.createSVGPoint();
        pt.x = point.x;
        pt.y = point.y;
        var matrix = svg.getScreenCTM ? svg.getScreenCTM() : null;
        if (matrix) return pt.matrixTransform(matrix.inverse());
      }
      var rect = svg.getBoundingClientRect();
      var box = svg.viewBox && svg.viewBox.baseVal ? svg.viewBox.baseVal : { x: 0, y: 0, width: 312, height: 206 };
      return {
        x: box.x + ((point.x - rect.left) / Math.max(1, rect.width)) * box.width,
        y: box.y + ((point.y - rect.top) / Math.max(1, rect.height)) * box.height
      };
    }
    function pointValue(p, view) {
      return {
        x: view.minX + ((p.x - graph.left) / graph.width) * (view.maxX - view.minX),
        y: view.minY + ((graph.base - p.y) / graph.height) * (view.maxY - view.minY)
      };
    }
    function flowMouseMove(ev) {
      if (!dragHandle) return;
      bringFlowHandleToFront(dragHandle);
      var p = svgPoint(ev);
      var next = pointValue(p, dragView || flowView(state.value));
      var xValue = snapFlow(next.x);
      var yValue = snapFlow(next.y);
      if (dragHandle === 1) { state.value[0] = xValue; state.value[1] = yValue; }
      else { state.value[2] = xValue; state.value[3] = yValue; }
      renderFlow();
      ev.preventDefault();
    }
    function flowMouseUp() {
      if (!dragHandle) return;
      dragHandle = 0;
      dragView = null;
      updateFlowHandleState();
      saveFlowLast();
    }
    function renderFlow() {
      var v = state.value;
      var view = flowView(v);
      var p0 = flowPoint(v, 0, view);
      var p1 = flowPoint(v, 1, view);
      var p2 = flowPoint(v, 2, view);
      var p3 = flowPoint(v, 3, view);
      document.getElementById("flowCurve").setAttribute("d", flowPath(v, view));
      document.getElementById("flowGuide1").setAttribute("d", "M" + p0.x + " " + p0.y + " L" + p1.x + " " + p1.y);
      document.getElementById("flowGuide2").setAttribute("d", "M" + p3.x + " " + p3.y + " L" + p2.x + " " + p2.y);
      var box = document.getElementById("flowUnitBox");
      box.setAttribute("x", Math.min(p0.x, p3.x));
      box.setAttribute("y", Math.min(p0.y, p3.y));
      box.setAttribute("width", Math.abs(p3.x - p0.x));
      box.setAttribute("height", Math.abs(p0.y - p3.y));
      setCircle("flowP0", p0); setCircle("flowP1", p1); setCircle("flowP2", p2); setCircle("flowP3", p3);
      updateFlowHandleState();
      valuesBtn.textContent = valuesText(v);
      document.getElementById("flowName").textContent = t(state.name || "Current");
      renderPresets();
      translateStaticText(page);
    }
    function bringFlowHandleToFront(handle) {
      var el = document.getElementById("flowP" + handle);
      if (el && el.parentNode) el.parentNode.appendChild(el);
      updateFlowHandleState();
    }
    function updateFlowHandleState() {
      var p1 = document.getElementById("flowP1");
      var p2 = document.getElementById("flowP2");
      if (p1) p1.setAttribute("class", "flow-dot control" + (dragHandle === 1 ? " active" : ""));
      if (p2) p2.setAttribute("class", "flow-dot control" + (dragHandle === 2 ? " active" : ""));
    }
    function startFlowDrag(ev) {
      var target = ev.currentTarget || ev.target || this;
      dragHandle = parseInt(target.getAttribute("data-handle"), 10);
      dragView = flowView(state.value);
      bringFlowHandleToFront(dragHandle);
      state.name = "Current";
      ev.preventDefault();
      ev.stopPropagation();
    }
    function renderPresets() {
      var presets = loadFlowPresets();
      presetBox.innerHTML = "";
      addPresetButton({ name: "Current", value: state.value }, true, -1);
      for (var b = 0; b < builtIns.length; b++) addPresetButton(builtIns[b], true, -2 - b);
      for (var i = 0; i < presets.length; i++) addPresetButton(presets[i], false, i);
      if (!presets.length) {
        var empty = document.createElement("div");
        empty.className = "flow-empty compact";
        empty.textContent = t("Saved presets empty");
        presetBox.appendChild(empty);
      }
    }
    function addPresetButton(item, builtIn, index) {
      var wrap = document.createElement("div");
      wrap.className = "flow-preset-wrap";
      var b = document.createElement("button");
      b.className = "flow-preset" + (presetMatches(item) ? " active" : "");
      b.setAttribute("data-index", index);
      b.innerHTML = '<svg viewBox="0 0 88 44" aria-hidden="true"><path d="' + previewPath(item.value) + '"/></svg><span>' + esc(t(item.name)) + '</span>';
      b.onclick = function () {
        if (index === -1) return;
        var chosen = null;
        if (index <= -2) chosen = builtIns[-2 - index];
        else chosen = loadFlowPresets()[index];
        if (!chosen) return;
        state.value = chosen.value.slice(0);
        state.name = chosen.name;
        saveFlowLast();
        renderFlow();
      };
      wrap.appendChild(b);
      if (!builtIn) {
        var del = document.createElement("button");
        del.className = "flow-preset-delete";
        del.setAttribute("data-index", index);
        del.setAttribute("title", "Delete preset");
        del.textContent = "x";
        del.onclick = function (ev) {
          ev.preventDefault(); ev.stopPropagation();
          var removeIndex = parseInt(this.getAttribute("data-index"), 10);
          var next = loadFlowPresets();
          if (removeIndex >= 0 && removeIndex < next.length) { next.splice(removeIndex, 1); saveFlowPresets(next); renderFlow(); toast("Preset deleted."); }
        };
        wrap.appendChild(del);
      }
      presetBox.appendChild(wrap);
    }
    function presetMatches(item) {
      if (!item) return false;
      for (var i = 0; i < 4; i++) if (Math.abs(item.value[i] - state.value[i]) > 0.001) return false;
      return true;
    }
    function parseValues(text) {
      var parts = String(text || "").replace(/,/g, " ").split(/\s+/);
      var nums = [];
      for (var i = 0; i < parts.length; i++) if (parts[i] !== "") nums.push(parseFloat(parts[i]));
      if (nums.length !== 4) return null;
      return [clampFlow(nums[0], 0.5), clampFlow(nums[1], 0), clampFlow(nums[2], 0.5), clampFlow(nums[3], 1)];
    }
    function showFlowDialog(title, helper, value, okLabel, onOk) {
      var dialog = document.createElement("div");
      dialog.className = "flow-dialog";
      dialog.innerHTML = '<div class="flow-dialog-box"><h3>' + esc(t(title)) + '</h3><p>' + esc(t(helper)) + '</p><input id="flowDialogInput" value="' + esc(value) + '"><div class="flow-dialog-actions"><button class="mini-btn" id="flowDialogCancel">' + esc(t("Cancel")) + '</button><button class="mini-btn primary" id="flowDialogOk">' + esc(t(okLabel || "OK")) + '</button></div></div>';
      page.appendChild(dialog);
      var input = document.getElementById("flowDialogInput");
      input.focus(); input.select();
      document.getElementById("flowDialogCancel").onclick = function () { page.removeChild(dialog); };
      document.getElementById("flowDialogOk").onclick = function () { if (onOk(input.value) !== false) page.removeChild(dialog); };
    }
    function showValueEditor() {
      showFlowDialog("Enter new values", 'Format "x1, y1, x2, y2"', valuesText(state.value), "OK", function (text) {
        var next = parseValues(text);
        if (!next) { toast("Enter four values like 0.50, 0.00, 0.57, 1.87", true); return false; }
        state.value = next; state.name = "Current"; saveFlowLast(); renderFlow(); return true;
      });
    }
    function showSavePreset() {
      showFlowDialog("Save Preset", "Preset name", state.name === "Current" ? "" : state.name, "Save", function (name) {
        name = String(name || "").replace(/^\s+|\s+$/g, "");
        if (!name) { toast("Enter a preset name.", true); return false; }
        var presets = loadFlowPresets();
        var saved = { name: name, value: state.value.slice(0) };
        var updated = false;
        for (var i = 0; i < presets.length; i++) if (presets[i].name.toLowerCase() === name.toLowerCase()) { presets[i] = saved; updated = true; }
        if (!updated) presets.push(saved);
        saveFlowPresets(presets); state.name = name; saveFlowLast(); renderFlow(); toast("Preset saved."); return true;
      });
    }
    function deleteCurrentPreset() {
      var presets = loadFlowPresets();
      var index = -1;
      for (var i = 0; i < presets.length; i++) {
        var sameName = state.name && presets[i].name === state.name;
        if (sameName || presetMatches(presets[i])) { index = i; break; }
      }
      if (index < 0) { toast("Select a saved preset to delete.", true); return; }
      confirmDialog("Delete Preset", "Delete saved Flow preset \"" + presets[index].name + "\"?", "Delete", function () {
        var next = loadFlowPresets();
        if (index >= 0 && index < next.length) {
          next.splice(index, 1);
          saveFlowPresets(next);
          state.name = "Current";
          saveFlowLast();
          renderFlow();
          toast("Preset deleted.");
        }
      });
    }
  }

  function field(label, id, value) {
    return '<div class="field"><label>' + esc(t(label)) + '</label><input id="' + esc(id) + '" value="' + esc(value) + '"></div>';
  }

  function val(id) {
    return document.getElementById(id).value;
  }

  function favoritePinKey(kind) {
    return "wfe.favoritePins." + kind + ".v3";
  }

  function loadFavoritePins(kind) {
    try { return JSON.parse(localStorage.getItem(favoritePinKey(kind)) || "{}"); } catch (e) { return {}; }
  }

  function saveFavoritePins(kind, pins) {
    localStorage.setItem(favoritePinKey(kind), JSON.stringify(pins || {}));
  }

  function openFavorites(kind) {
    var isFx = kind === "effects";
    var getId = isFx ? "getFavoriteEffects" : "getFavoriteVisuals";
    run(getId, {}, function (res) {
      if (!res.ok) return;
      var items = res.data && res.data.items ? res.data.items : [];
      var pins = loadFavoritePins(kind);
      var viewItems = [];
      for (var v = 0; v < items.length; v++) viewItems.push(items[v]);
      viewItems.sort(function (a, b) {
        var ap = pins[a.path] ? 1 : 0;
        var bp = pins[b.path] ? 1 : 0;
        if (ap !== bp) return bp - ap;
        return String(a.name).localeCompare(String(b.name));
      });
      var title = isFx ? "Favourite Effects" : "Favourite Visuals";
      var html = '<div class="list-toolbar"><input id="favSearch" placeholder="Search"><button class="mini-btn" id="favAdd">' + (isFx ? "Add FFX" : "Add Files") + '</button><button class="mini-btn" id="favRename">Rename</button></div>' +
        '<div class="item-list" id="favList">';
      for (var i = 0; i < viewItems.length; i++) {
        var item = viewItems[i];
        var pinned = !!pins[item.path];
        html += '<label class="check-row fav-row' + (pinned ? ' pinned' : '') + '"><input type="checkbox" data-value="' + item.index + '" data-path="' + esc(item.path) + '"><button type="button" class="fav-pin" data-path="' + esc(item.path) + '" title="' + (pinned ? 'Unpin' : 'Pin') + '">' + (pinned ? '&#9733;' : '&#9734;') + '</button><span>' + esc(item.name) + '<small>' + esc(item.path) + '</small></span></label>';
      }
      if (!items.length) html += '<div style="color:#91a1b3;padding:8px;">Empty</div>';
      html += '</div>';
      var actions = '<button class="mini-btn danger" id="favRemove">Remove</button>';
      if (isFx) actions += '<button class="mini-btn" id="favLockIn" title="Lock keyframes to layer in point">Lock KF In Point</button><button class="mini-btn" id="favLockOut" title="Lock keyframes to layer out point">Lock KF Out Point</button>';
      actions += '<button class="mini-btn primary" id="favApply">' + (isFx ? "Add FFX To Layer" : "Import Selected") + '</button><button class="mini-btn" data-close="1">Close</button>';
      openModal(title, html, actions);
      var list = document.getElementById("favList");
      enableDragSelect(list);
      var pinBtns = list.querySelectorAll(".fav-pin");
      for (var p = 0; p < pinBtns.length; p++) {
        pinBtns[p].onclick = function (ev) {
          ev.preventDefault(); ev.stopPropagation();
          var path = this.getAttribute("data-path");
          var nextPins = loadFavoritePins(kind);
          if (nextPins[path]) delete nextPins[path]; else nextPins[path] = true;
          saveFavoritePins(kind, nextPins);
          openFavorites(kind);
        };
      }
      document.getElementById("favSearch").oninput = function () { filterRows(this, list); };
      document.getElementById("favAdd").onclick = function () {
        run(isFx ? "addFavoriteEffects" : "addFavoriteVisuals", {}, function () { openFavorites(kind); }, true);
      };
      document.getElementById("favRename").onclick = function () {
        var selected = selectedCheckboxValues(list);
        if (selected.length !== 1) { toast("Select one item to rename.", true); return; }
        var current = "";
        for (var n = 0; n < items.length; n++) if (String(items[n].index) === String(selected[0])) current = items[n].name;
        openRename("Rename", current, function (next) {
          run(isFx ? "renameFavoriteEffect" : "renameFavoriteVisual", { index: selected[0], name: next }, function () { openFavorites(kind); }, true);
        });
      };
      document.getElementById("favRemove").onclick = function () {
        var selected = selectedCheckboxValues(list);
        if (!selected.length) { toast("Select item(s) to remove.", true); return; }
        confirmDialog("Remove", "Remove selected item(s) from the list?", "Remove", function () {
          run(isFx ? "removeFavoriteEffects" : "removeFavoriteVisuals", { indices: selected }, function (out) {
            if (out.ok) openFavorites(kind);
          });
        });
      };
      document.getElementById("favApply").onclick = function () {
        var selected = selectedCheckboxValues(list);
        run(isFx ? "applyFavoriteEffects" : "importFavoriteVisuals", { indices: selected, paths: selectedCheckboxPaths(list) }, function (out) {
          if (out.ok) {
            var boxes = list.querySelectorAll("input[type=checkbox]");
            for (var b = 0; b < boxes.length; b++) boxes[b].checked = false;
          }
        });
      };
      if (isFx) {
        document.getElementById("favLockIn").onclick = function () { run("lockKeyframesIn", {}); };
        document.getElementById("favLockOut").onclick = function () { run("lockKeyframesOut", {}); };
      }
    }, true);
  }

  function openEffectSearch() {
    var existingInput = document.getElementById("fxSearchInput");
    if (existingInput) {
      try { existingInput.focus(); existingInput.select(); } catch (ignoreFxFocus) {}
      return;
    }
    if (!fxEffectCacheLoaded) {
      openFxLoadingModal("First Shift+E only: reading installed effects and presets, then saving the cache forever.");
      warmEffectCache(function (res) {
        if (!overlay.querySelector(".fx-loading-modal")) return;
        if (!res.ok) {
          renderFxLoadingError(res.message || "Could not load effects.");
          return;
        }
        openEffectSearch();
      });
      return;
    }
    var body = '<div class="fx-search-panel">' +
      '<div class="fx-search-bar"><input id="fxSearchInput" placeholder="Fx"><span id="fxCount"></span><button class="fx-rescan-btn" id="fxRescan" type="button">Rescan</button></div>' +
      '<div class="fx-list" id="fxList"></div>' +
      '</div>';
    openModal("FX Search", body, "");
    var modal = overlay.querySelector(".modal");
    if (modal) modal.className += " fx-modal";

    var input = document.getElementById("fxSearchInput");
    var list = document.getElementById("fxList");
    var count = document.getElementById("fxCount");
    var rescan = document.getElementById("fxRescan");
    var effects = fxEffectCache || [];
    var current = [];

    setTimeout(function () {
      if (!input) return;
      input.focus();
      input.select();
    }, 0);

    input.oninput = function () {
      renderFxResults(input.value);
    };
    rescan.onclick = function () {
      openFxLoadingModal("Reading After Effects effects and Support Files presets again, then replacing the saved cache.");
      warmEffectCache(function (res) {
        if (!res.ok) {
          renderFxLoadingError(res.message || "Could not load effects.");
          return;
        }
        openEffectSearch();
      }, true);
    };
    input.onkeydown = function (ev) {
      if (ev.keyCode === 27) {
        ev.preventDefault();
        closeModal();
        return false;
      }
      if (ev.keyCode === 13 && current.length) {
        ev.preventDefault();
        applyFx(current[0]);
        return false;
      }
    };

    renderFxResults("");

    function renderFxMessage(message) {
      current = [];
      count.textContent = "";
      list.innerHTML = '<div class="fx-empty">' + esc(message) + '</div>';
    }

    function renderFxResults(query) {
      current = filterEffects(effects, query).slice(0, 80);
      count.textContent = current.length + " shown / " + effects.length + " total";
      var html = "";
      for (var i = 0; i < current.length; i++) {
        html += '<button type="button" class="fx-row' + (i === 0 ? ' active' : '') + '" data-index="' + i + '">' +
          '<b>' + esc(current[i].displayName) + '</b><small>' + esc((current[i].type === "preset" ? "Preset - " : "") + (current[i].category || current[i].matchName)) + '</small></button>';
      }
      if (!current.length) html = '<div class="fx-empty">No effects found</div>';
      list.innerHTML = html;
      var rows = list.querySelectorAll(".fx-row");
      for (var r = 0; r < rows.length; r++) {
        rows[r].onclick = function () {
          var index = parseInt(this.getAttribute("data-index"), 10);
          if (!isNaN(index) && current[index]) applyFx(current[index]);
        };
      }
    }

    function filterEffects(items, query) {
      var words = String(query || "").toLowerCase().split(/\s+/);
      var out = [];
      for (var i = 0; i < items.length; i++) {
        var hay = String(items[i].displayName + " " + items[i].category + " " + items[i].matchName + " " + items[i].type + " " + (items[i].path || "")).toLowerCase();
        var ok = true;
        for (var w = 0; w < words.length; w++) {
          if (words[w] && hay.indexOf(words[w]) === -1) { ok = false; break; }
        }
        if (ok) out.push(items[i]);
      }
      return out;
    }

    function applyFx(item) {
      run("applyFxControlItem", item, function (out) {
        if (out.ok) closeModal();
      });
    }
  }

  function openFxLoadingModal(note) {
    if (overlay.querySelector(".fx-loading-modal")) return;
    var loadingNote = note || "Reading installed effects one time...";
    var safetyNote = "Do not touch After Effects while FX Control is reading. Wait until the cache finishes, otherwise After Effects may crash.";
    var body = '<div class="fx-loading-panel">' +
      '<div class="fx-loading-spinner"></div>' +
      '<div><b>FX Control Reading Values</b><span>' + esc(t(loadingNote)) + '</span><em>' + esc(t(safetyNote)) + '</em></div>' +
      '</div>';
    openModal("FX Control Reading", body, "");
    var modal = overlay.querySelector(".modal");
    if (modal) {
      modal.className += " fx-modal fx-loading-modal";
      var closeBtn = modal.querySelector("[data-close]");
      if (closeBtn) closeBtn.style.display = "none";
    }
  }

  function preloadFxControlOnOpen() {
  }

  function renderFxLoadingDone() {
    var panel = overlay.querySelector(".fx-loading-panel");
    if (!panel) return;
    panel.innerHTML = '<div class="fx-loading-done">OK</div>' +
      '<div><b>FX Control Ready</b><span>' + esc(t("Select a layer, then press Shift+E.")) + '</span></div>';
  }

  function renderFxLoadingError(message) {
    var panel = overlay.querySelector(".fx-loading-panel");
    if (!panel) return;
    panel.innerHTML = '<div class="fx-loading-error">!</div>' +
      '<div><b>FX Control failed</b><span>' + esc(message) + '</span></div>';
    var modal = overlay.querySelector(".modal");
    if (modal) {
      var headClose = modal.querySelector("[data-close]");
      if (headClose) headClose.style.display = "";
      var actions = modal.querySelector(".modal-actions");
      if (actions) actions.innerHTML = '<button class="mini-btn" data-close="1">Close</button>';
      var closers = modal.querySelectorAll("[data-close]");
      for (var i = 0; i < closers.length; i++) closers[i].onclick = closeModal;
    }
  }

  function openAutoBeat() {
    var body = '<div class="field-grid">' +
      '<div class="field"><label>Style</label><select id="beatStyle"><option value="normal">Option 1 - Normal</option><option value="fast">Option 2 - Fast Beats</option><option value="sensitive">Option 3 - Small Beats</option></select></div>' +
      '</div>' +
      '<div class="auto-beat-hint">Select a video or audio layer with sound. Auto Beat will place comp timeline markers.</div>';
    var actions = '<button class="mini-btn danger" id="beatClear">Delete Markers</button><button class="mini-btn primary" id="beatGenerate">Generate</button>';
    openModal("Auto Beat Marker", body, actions, true);
    var style = document.getElementById("beatStyle");
    document.getElementById("beatGenerate").onclick = function () {
      run("autoBeatGenerate", { style: style.value });
    };
    document.getElementById("beatClear").onclick = function () {
      confirmDialog("Delete Markers", "Delete Auto Beat comp markers?", "Delete", function () { run("autoBeatClear", { target: "comp" }); });
    };
  }

  function openSearchMusic() {
    var body = '<div class="field-grid">' +
      '<div class="field"><label>Search</label><input id="musicQuery"></div>' +
      '<div class="field"><label>Service</label><select id="musicService"><option>Google</option><option>YouTube</option><option>Spotify</option><option>TikTok</option><option>Instagram</option><option>Facebook</option><option>SoundCloud</option></select></div>' +
      '</div>';
    openModal("Search Music Online", body, '<button class="mini-btn" data-close="1">Cancel</button><button class="mini-btn primary" id="musicGo">Search</button>', true);
    document.getElementById("musicQuery").focus();
    document.getElementById("musicGo").onclick = function () {
      run("searchMusic", { query: val("musicQuery"), service: val("musicService") }, function (out) { if (out.ok) closeModal(); });
    };
  }

  function mediaCleanupRows(state) {
    if (!state || state.ok === false) {
      return '<div class="auto-subtitle-status error">' + esc(state && state.message ? state.message : "Could not read media folders.") + '</div>';
    }
    var html = '<div id="mediaCleanupList" class="auto-subtitle-panel">';
    for (var i = 0; i < state.targets.length; i++) {
      var item = state.targets[i];
      var disabled = !item.exists || !item.files ? ' disabled' : '';
      var checked = !disabled ? ' checked' : '';
      var summary = item.exists
        ? item.size + " - " + item.files + " file(s)"
        : "Folder not created yet";
      html += '<label class="check-row" title="' + esc(item.path) + '">' +
        '<input type="checkbox" data-value="' + esc(item.id) + '"' + checked + disabled + '>' +
        '<span>' + esc(item.label) + '<small>' + esc(summary + " | " + item.path) + '</small></span>' +
      '</label>';
    }
    html += '</div>';
    return html;
  }

  function openClearMediaFiles() {
    var state = mediaCleanupState();
    var total = state && state.ok ? state.totalSize + " across " + state.totalFiles + " file(s)" : "Unavailable";
    var body = '<div class="auto-subtitle-panel">' +
      '<p class="auto-subtitle-hint">Deletes WF-created media outputs only: Downloads media, Interpolate clips, Vocal Remover outputs, temp audio, old media/SFX caches, and BG Remover outputs. Models/runtimes stay installed.</p>' +
      '<div class="auto-subtitle-status" id="mediaCleanupStatus">Total: ' + esc(total) + '</div>' +
      mediaCleanupRows(state) +
      '</div>';
    openModal("Clear Media Files", body, '<button class="mini-btn" data-close="1">Close</button><button class="mini-btn" id="mediaCleanupRefresh">Refresh</button><button class="mini-btn" id="mediaCleanupOpen">Open Folder</button><button class="mini-btn danger" id="mediaCleanupDelete">Delete Selected</button>', true);

    function selectedCleanupIds() {
      var list = document.getElementById("mediaCleanupList");
      return list ? selectedCheckboxValues(list) : [];
    }

    function setCleanupStatus(message, error) {
      var status = document.getElementById("mediaCleanupStatus");
      if (!status) return;
      status.textContent = message || "";
      status.className = "auto-subtitle-status" + (error ? " error" : "");
    }

    document.getElementById("mediaCleanupRefresh").onclick = openClearMediaFiles;

    document.getElementById("mediaCleanupOpen").onclick = function () {
      var ids = selectedCleanupIds();
      var map = {};
      for (var i = 0; i < ids.length; i++) map[ids[i]] = true;
      var targets = state && state.targets ? state.targets : [];
      for (var t = 0; t < targets.length; t++) {
        if (map[targets[t].id] || (!ids.length && targets[t].exists)) {
          revealPath("", targets[t].path);
          return;
        }
      }
      setCleanupStatus("No media folder exists yet.", true);
    };

    document.getElementById("mediaCleanupDelete").onclick = function () {
      var ids = selectedCleanupIds();
      if (!ids.length) {
        setCleanupStatus("Select at least one media folder to delete.", true);
        return;
      }
      confirmDialog("Delete Media Files", "Delete selected WF media/output files? Models and runtimes will not be deleted.", "Delete", function () {
        var result = clearMediaCleanupTargets(ids);
        if (!result || result.ok === false) {
          toast(result && result.message ? result.message : "Could not delete media files.", true);
          openClearMediaFiles();
          return;
        }
        toast("Cleared " + result.size + " from media files.");
        openClearMediaFiles();
      });
    };
  }

  function openDownloadMedia() {
    var body = '<div class="auto-subtitle-panel">' +
      '<div class="field-grid">' +
      '<div class="field"><label>Link</label><input id="downloadUrl" placeholder="https://..."></div>' +
      '<div class="field"><label>Format</label><select id="downloadFormat"><option value="mp4">MP4 Video</option><option value="mp3">MP3 Audio</option></select></div>' +
      '</div>' +
      '<div class="auto-subtitle-status" id="downloadStatus">Ready.</div>' +
      '<div class="auto-subtitle-details" id="downloadDetails"></div>' +
      '</div>';
    openModal("Download Media", body, '<button class="mini-btn" data-close="1">Cancel</button><button class="mini-btn" id="downloadOpenFolder">Open Folder</button><button class="mini-btn primary" id="downloadGo">Download</button>', true);
    var input = document.getElementById("downloadUrl");
    var formatSelect = document.getElementById("downloadFormat");
    var go = document.getElementById("downloadGo");
    var openFolder = document.getElementById("downloadOpenFolder");
    var lastFile = "";
    var lastFolder = "";
    if (nodeAvailable()) {
      try {
        lastFolder = defaultMediaDownloadDir(require("path"), require("os"));
      } catch (ignoreDefaultFolder) {}
    }

    function setDownloadStatus(message, isError) {
      var box = document.getElementById("downloadStatus");
      if (!box) return;
      box.textContent = message || "";
      box.className = "auto-subtitle-status" + (isError ? " error" : "");
    }

    function setDownloadDetails(message) {
      var box = document.getElementById("downloadDetails");
      if (box) box.textContent = message || "";
    }

    function syncFormatForLink() {
      if (!formatSelect) return;
      if (/tiktok\.com\/music\//i.test(input.value) || /[?&]share_music_id=/i.test(input.value)) {
        formatSelect.value = "mp3";
      }
    }

    input.focus();
    input.oninput = syncFormatForLink;
    input.onpaste = function () { setTimeout(syncFormatForLink, 0); };
    openFolder.onclick = function () {
      if (!lastFolder && nodeAvailable()) {
        try {
          var path = require("path");
          lastFolder = lastFile ? path.dirname(lastFile) : defaultMediaDownloadDir(path, require("os"));
        } catch (ignoreFolder) {}
      }
      revealPath("", lastFolder);
    };
    go.onclick = function () {
      var url = val("downloadUrl").replace(/^\s+|\s+$/g, "");
      var format = val("downloadFormat");
      if (!/^https?:\/\//i.test(url)) {
        setDownloadStatus("Enter a valid link.", true);
        return;
      }
      go.disabled = true;
      setDownloadStatus("Preparing download...");
      setDownloadDetails("");
      runMediaDownloader(["--url", url, "--format", format], function (message) {
        setDownloadStatus(message || "Downloading...");
      }).then(function (result) {
        var data = result.data || {};
        lastFile = data.path || "";
        lastFolder = data.folder || "";
        if (data.action === "spotifySearch") {
          setDownloadStatus(result.message || "Spotify uses DRM.");
          setDownloadDetails(data.query ? "YouTube search: " + data.query : "Spotify uses DRM.");
          if (data.query) run("searchMusic", { query: data.query, service: "YouTube" }, null, true);
          return;
        }
        setDownloadStatus(result.message || "Downloaded.");
        setDownloadDetails(lastFile || lastFolder || "");
      })["catch"](function (error) {
        setDownloadStatus(error && error.message ? error.message : String(error), true);
      }).then(function () {
        go.disabled = false;
      });
    };
  }

  function openVocalRemover() {
    var note =
      "Clean studio song: 80-90% usable vocal removal.\n" +
      "Normal YouTube/TikTok music: 65-80%.\n" +
      "Heavy reverb, backing vocals, distorted/low-quality audio: 40-65%.\n" +
      "Speech over background music: 60-80% voice separation.\n" +
      "Already compressed/bad audio: can drop to 30-50%.";
    var body = '<div class="auto-subtitle-panel">' +
      '<div class="field-grid">' +
      '<div class="field"><label>Mode</label><select id="vocalMode"><option value="high">High Quality AI</option><option value="fast">Fast Preview</option></select></div>' +
      '<div class="field"><label>Import</label><select id="vocalImport"><option value="instrumental">Instrumental only</option><option value="both">Instrumental + vocals</option></select></div>' +
      '</div>' +
      '<div class="bg-option-stack">' +
        '<label><input type="checkbox" id="vocalMuteOriginal" checked><span>Mute original audio after import</span></label>' +
      '</div>' +
      '<p class="auto-subtitle-hint">Select a video or audio layer. High Quality AI downloads a large local model on first run.</p>' +
      '<pre class="auto-subtitle-details">' + esc(note) + '</pre>' +
      '<div class="auto-subtitle-status" id="vocalStatus">Ready.</div>' +
      '<pre class="auto-subtitle-details" id="vocalDetails"></pre>' +
      '</div>';
    openModal("Vocal Remover", body, '<button class="mini-btn" data-close="1">Cancel</button><button class="mini-btn primary" id="vocalRun">Remove Vocals</button>');

    var button = document.getElementById("vocalRun");
    var modeSelect = document.getElementById("vocalMode");
    var status = document.getElementById("vocalStatus");
    var details = document.getElementById("vocalDetails");

    function setStatus(message, error) {
      status.textContent = message || "";
      status.className = "auto-subtitle-status" + (error ? " error" : "");
    }

    function setDetails(message) {
      details.textContent = message || "";
    }

    function warmSelectedMode() {
      var mode = modeSelect ? modeSelect.value : "high";
      ensureVocalRemoverCache(mode, setStatus)["catch"](function (error) {
        setStatus((error && error.message ? error.message : String(error)) + "\nFast Preview may still work.", true);
      });
    }

    if (modeSelect) modeSelect.onchange = warmSelectedMode;
    warmSelectedMode();

    button.onclick = function () {
      button.disabled = true;
      setDetails("");
      var mode = modeSelect ? modeSelect.value : "high";
      var importVocals = document.getElementById("vocalImport").value === "both";
      var muteOriginal = document.getElementById("vocalMuteOriginal").checked;
      var preparedData = null;
      var helperResult = null;

      setStatus("Checking Vocal Remover cache...");
      ensureVocalRemoverCache(mode, setStatus)
        .then(function () {
          setStatus("Preparing selected audio/video layer...");
          return runHostPromise("getVocalRemoverSource", {});
        })
        .then(function (prepared) {
          preparedData = prepared;
          setDetails("Input: " + prepared.path + "\nOutput folder: " + prepared.jobFolder);
          return prepareSelectedRangeMedia(prepared, setStatus, "Vocal Remover");
        })
        .then(function (prepared) {
          preparedData = prepared;
          setDetails(
            "Input: " + prepared.path +
            (prepared.trimmedInput ? "\nSelected range from: " + prepared.originalPath : "") +
            "\nOutput folder: " + prepared.jobFolder
          );
          setStatus(mode === "high" ? "Preparing AI vocal separation..." : "Preparing fast vocal remover...");
          return runVocalRemoverHelper([
            "--input", prepared.path,
            "--output-dir", prepared.jobFolder,
            "--mode", mode
          ], function (message) {
            setStatus(message || "Removing vocals...");
          });
        })
        .then(function (result) {
          helperResult = result.data || result;
          setStatus("Importing separated audio...");
          return runHostPromise("importVocalRemoverResult", {
            compId: preparedData.compId,
            layerIndex: preparedData.layerIndex,
            layerName: preparedData.layerName,
            instrumentalPath: helperResult.instrumentalPath,
            vocalsPath: helperResult.vocalsPath,
            importVocals: importVocals,
            muteOriginal: muteOriginal,
            trimmedInput: !!preparedData.trimmedInput
          });
        })
        .then(function (result) {
          setStatus("Vocals removed.");
          setDetails(
            "Mode: " + (helperResult.mode || mode) +
            "\nImported layers: " + (result.imported || 1) +
            "\nInstrumental: " + helperResult.instrumentalPath +
            (importVocals && helperResult.vocalsPath ? "\nVocals: " + helperResult.vocalsPath : "")
          );
          toast("Vocals removed.");
        })
        ["catch"](function (error) {
          setStatus(error && error.message ? error.message : String(error), true);
        })
        .then(function () {
          button.disabled = false;
        });
    };
  }

  function openSessionTracker() {
    ensureSessionRunning();
    var html = '<div class="session-panel">' +
      '<div class="session-clock" id="sessionClock">00:00:00</div>' +
      '<div class="session-state" id="sessionState">TIME TRACKER</div>' +
      '<div class="session-stats" id="sessionStats"></div>' +
      '<div class="session-calendar" id="sessionCalendar"></div>' +
      '</div>';
    openModal("Session Tracker", html, '<button class="mini-btn danger" id="sessionResetToday">Reset Today</button><button class="mini-btn" data-close="1">Close</button>');
    if (sessionTimer) clearInterval(sessionTimer);
    sessionTimer = setInterval(renderSessionTracker, 1000);
    overlay._sessionCleanup = function () {
      if (sessionTimer) clearInterval(sessionTimer);
      sessionTimer = null;
    };
    document.getElementById("sessionResetToday").onclick = function () {
      confirmDialog("Reset Today", "Reset today's saved session time?", "Reset", function () {
        var data = loadSessionData();
        data.byDay[todayKey()] = 0;
        saveSessionData(data);
        openSessionTracker();
      });
    };
    renderSessionTracker();
  }

  function renderSessionPage(page) {
    ensureSessionRunning();
    page.className = "tab-page session-page";
    page.innerHTML =
      '<div class="session-panel session-page-panel">' +
        '<div class="session-clock" id="sessionClock">00:00:00</div>' +
        '<div class="session-state" id="sessionState">TIME TRACKER</div>' +
        '<div class="session-stats" id="sessionStats"></div>' +
        '<div class="session-calendar" id="sessionCalendar"></div>' +
        '<button class="mini-btn danger" id="sessionResetToday">Reset Today</button>' +
      '</div>';
    if (sessionTimer) clearInterval(sessionTimer);
    sessionTimer = setInterval(renderSessionTracker, 1000);
    document.getElementById("sessionResetToday").onclick = function () {
      confirmDialog("Reset Today", "Reset today's saved session time?", "Reset", function () {
        var data = loadSessionData();
        data.byDay[todayKey()] = 0;
        saveSessionData(data);
        activeTab = "session";
        renderTabs();
        renderButtons();
      });
    };
    renderSessionTracker();
  }

  function normalizeSessionData(data) {
    data = data || {};
    var byDay = data.byDay || {};
    var clean = { byDay: {}, lastAt: Number(data.lastAt) || 0 };
    for (var day in byDay) {
      if (!Object.prototype.hasOwnProperty.call(byDay, day)) continue;
      var value = Number(byDay[day]) || 0;
      if (value > 0) clean.byDay[day] = value;
    }
    return clean;
  }

  function sessionDataFilePath() {
    if (!nodeAvailable()) return "";
    try {
      var path = require("path");
      var os = require("os");
      return path.join(localWfDataDir(path, os), "session_data.json");
    } catch (ignoreSessionPath) {
      return "";
    }
  }

  function loadSessionDataFile() {
    if (!nodeAvailable()) return null;
    try {
      var fs = require("fs");
      var file = sessionDataFilePath();
      if (!file || !fs.existsSync(file)) return null;
      return normalizeSessionData(JSON.parse(fs.readFileSync(file, "utf8")));
    } catch (ignoreSessionRead) {
      return null;
    }
  }

  function saveSessionDataFile(data) {
    if (!nodeAvailable()) return;
    try {
      var fs = require("fs");
      var path = require("path");
      var os = require("os");
      var file = sessionDataFilePath();
      if (!file) return;
      ensureDirectory(fs, path.dirname(file));
      fs.writeFileSync(file, JSON.stringify(normalizeSessionData(data), null, 2), "utf8");
    } catch (ignoreSessionWrite) {}
  }

  function mergeSessionData(a, b) {
    a = normalizeSessionData(a);
    b = normalizeSessionData(b);
    var out = { byDay: {}, lastAt: Math.max(a.lastAt || 0, b.lastAt || 0) };
    var day;
    for (day in a.byDay) {
      if (Object.prototype.hasOwnProperty.call(a.byDay, day)) out.byDay[day] = Math.max(out.byDay[day] || 0, a.byDay[day] || 0);
    }
    for (day in b.byDay) {
      if (Object.prototype.hasOwnProperty.call(b.byDay, day)) out.byDay[day] = Math.max(out.byDay[day] || 0, b.byDay[day] || 0);
    }
    return out;
  }

  function loadSessionData() {
    var local = normalizeSessionData(loadJson(sessionKey, { byDay: {}, lastAt: 0 }));
    var file = loadSessionDataFile();
    var data = file ? mergeSessionData(local, file) : local;
    saveJson(sessionKey, data);
    if (file) saveSessionDataFile(data);
    return data;
  }

  function saveSessionData(data) {
    data = normalizeSessionData(data);
    data.lastAt = Date.now();
    saveJson(sessionKey, data);
    saveSessionDataFile(data);
  }

  function runningSession() {
    return loadJson(sessionRunKey, { running: false, startedAt: 0 });
  }

  function ensureSessionRunning() {
    var running = runningSession();
    if (!running.running || !running.startedAt) {
      saveJson(sessionRunKey, { running: true, startedAt: Date.now() });
    }
  }

  function accrueSessionTime() {
    var running = runningSession();
    if (!running.running || !running.startedAt) {
      ensureSessionRunning();
      return;
    }
    var now = Date.now();
    var elapsed = Math.max(0, now - running.startedAt);
    if (elapsed < 250) return;
    var data = loadSessionData();
    var day = todayKey(new Date(running.startedAt));
    data.byDay[day] = (data.byDay[day] || 0) + elapsed;
    saveSessionData(data);
    saveJson(sessionRunKey, { running: true, startedAt: now });
  }

  function sessionMsForDay(data, key) {
    var total = (data.byDay && data.byDay[key]) || 0;
    return total;
  }

  function commandCountForDay(stats, key) {
    return (stats.byDay && stats.byDay[key]) || 0;
  }

  function addDays(date, amount) {
    var next = new Date(date.getTime());
    next.setDate(next.getDate() + amount);
    return next;
  }

  function monthKey(date) {
    return date.getFullYear() + "-" + ("0" + (date.getMonth() + 1)).slice(-2);
  }

  function sumSessionRange(data, predicate) {
    var total = 0;
    var byDay = data.byDay || {};
    for (var key in byDay) if (byDay.hasOwnProperty(key) && predicate(key)) total += byDay[key] || 0;
    return total;
  }

  function sumCommandRange(stats, predicate) {
    var total = 0;
    var byDay = stats.byDay || {};
    for (var key in byDay) if (byDay.hasOwnProperty(key) && predicate(key)) total += byDay[key] || 0;
    return total;
  }

  function formatDuration(ms) {
    ms = Math.max(0, Math.floor(ms || 0));
    var total = Math.floor(ms / 1000);
    var h = Math.floor(total / 3600);
    var m = Math.floor((total % 3600) / 60);
    var s = total % 60;
    return ("0" + h).slice(-2) + ":" + ("0" + m).slice(-2) + ":" + ("0" + s).slice(-2);
  }

  function formatDateTime(ms) {
    if (!ms) return t("Never");
    var d = new Date(ms);
    return todayKey(d) + " " + ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2);
  }

  var monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

  function compactDuration(ms) {
    var hours = Math.floor((ms || 0) / 3600000);
    var minutes = Math.floor(((ms || 0) % 3600000) / 60000);
    if (hours <= 0 && minutes <= 0) return "0m";
    if (hours <= 0) return minutes + "m";
    return hours + "h " + minutes + "m";
  }

  function sessionMonthTotal(data, year, monthIndex) {
    var prefix = year + "-" + ("0" + (monthIndex + 1)).slice(-2);
    return sumSessionRange(data, function (key) { return key.indexOf(prefix) === 0; });
  }

  function renderSessionCalendar(data, stats, now) {
    var box = document.getElementById("sessionCalendar");
    if (!box) return;
    var year = now.getFullYear();
    var month = now.getMonth();
    var first = new Date(year, month, 1);
    var startOffset = (first.getDay() + 6) % 7;
    var days = new Date(year, month + 1, 0).getDate();
    var today = todayKey(now);
    if (!sessionSelectedDay) sessionSelectedDay = today;
    var selected = sessionSelectedDay;
    var html = '<div class="session-month-title">' + esc(t(monthNames[month]) + " " + year) + '</div>';
    html += '<div class="session-weekdays"><span>' + esc(t("Mo")) + '</span><span>' + esc(t("Tu")) + '</span><span>' + esc(t("We")) + '</span><span>' + esc(t("Th")) + '</span><span>' + esc(t("Fr")) + '</span><span>' + esc(t("Sa")) + '</span><span>' + esc(t("Su")) + '</span></div>';
    html += '<div class="session-day-grid">';
    for (var blank = 0; blank < startOffset; blank++) html += '<span class="session-day muted"></span>';
    for (var day = 1; day <= days; day++) {
      var key = year + "-" + ("0" + (month + 1)).slice(-2) + "-" + ("0" + day).slice(-2);
      var ms = sessionMsForDay(data, key);
      var cls = "session-day" + (key === today ? " today" : "") + (ms > 0 ? " worked" : "") + (key === selected ? " selected" : "");
      html += '<button type="button" class="' + cls + '" data-session-day="' + esc(key) + '"><b>' + day + '</b><small>' + esc(compactDuration(ms)) + '</small></button>';
    }
    html += '</div>';
    html += '<div class="session-day-detail"><span>' + esc(selected) + '</span><b>' + esc(formatDuration(sessionMsForDay(data, selected))) + '</b><small>' + esc(commandCountForDay(stats, selected) + " " + t("uses")) + '</small></div>';
    html += '<div class="session-month-list">';
    for (var m = 0; m < 12; m++) {
      html += '<div><span>' + esc(t(monthNames[m])) + '</span><b>' + esc(compactDuration(sessionMonthTotal(data, year, m))) + '</b></div>';
    }
    html += '</div>';
    box.innerHTML = html;
    var buttons = box.querySelectorAll("[data-session-day]");
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].onclick = function () {
        sessionSelectedDay = this.getAttribute("data-session-day") || today;
        renderSessionTracker();
      };
    }
  }

  function renderSessionTracker() {
    var clock = document.getElementById("sessionClock");
    if (!clock) return;
    accrueSessionTime();
    var data = loadSessionData();
    var stats = loadJson(commandStatsKey, { total: 0, byDay: {}, lastAt: 0, lastCommand: "" });
    var now = new Date();
    var today = todayKey(now);
    var yesterday = todayKey(addDays(now, -1));
    var thisMonth = monthKey(now);
    var lastMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    var lastMonth = monthKey(lastMonthDate);
    var thisYear = String(now.getFullYear());
    var lastYear = String(now.getFullYear() - 1);
    clock.textContent = formatDuration(sessionMsForDay(data, today));
    document.getElementById("sessionState").textContent = t("TIME TRACKER");
    var rows = [
      [t("Today"), formatDuration(sessionMsForDay(data, today)), commandCountForDay(stats, today)],
      [t("Yesterday"), formatDuration(sessionMsForDay(data, yesterday)), commandCountForDay(stats, yesterday)],
      [t("This Month"), formatDuration(sumSessionRange(data, function (key) { return key.indexOf(thisMonth) === 0; })), sumCommandRange(stats, function (key) { return key.indexOf(thisMonth) === 0; })],
      [t("Last Month"), formatDuration(sumSessionRange(data, function (key) { return key.indexOf(lastMonth) === 0; })), sumCommandRange(stats, function (key) { return key.indexOf(lastMonth) === 0; })],
      [t("This Year"), formatDuration(sumSessionRange(data, function (key) { return key.indexOf(thisYear + "-") === 0; })), sumCommandRange(stats, function (key) { return key.indexOf(thisYear + "-") === 0; })],
      [t("Last Year"), formatDuration(sumSessionRange(data, function (key) { return key.indexOf(lastYear + "-") === 0; })), sumCommandRange(stats, function (key) { return key.indexOf(lastYear + "-") === 0; })]
    ];
    var html = '<div class="session-row session-head"><span>' + esc(t("Period")) + '</span><span>' + esc(t("Work Time")) + '</span><span>' + esc(t("Uses")) + '</span></div>';
    for (var i = 0; i < rows.length; i++) {
      html += '<div class="session-row"><span>' + esc(rows[i][0]) + '</span><b>' + esc(rows[i][1]) + '</b><b>' + esc(rows[i][2]) + '</b></div>';
    }
    html += '<div class="session-last">' + esc(t("Last use")) + ': ' + esc(formatDateTime(stats.lastAt || data.lastAt)) + '</div>';
    document.getElementById("sessionStats").innerHTML = html;
    renderSessionCalendar(data, stats, now);
  }

  function openButtonSettings() {
    var hidden = loadHidden();
    var html = '<div class="list-toolbar settings-toolbar"><input id="setSearch" placeholder="Search"><button class="mini-btn" id="setAllOn">All On</button><button class="mini-btn" id="setAllOff">All Off</button></div><div class="item-list" id="setList">';
    for (var i = 0; i < commands.length; i++) {
      html += '<label class="check-row"><input type="checkbox" data-value="' + esc(commands[i].id) + '"' + (!hidden[commands[i].id] ? " checked" : "") + '><span>' + esc(commands[i].label) + '</span></label>';
    }
    html += '</div>';
    openModal("Button Settings", html, '<button class="mini-btn primary" data-close="1">Done</button>');
    var list = document.getElementById("setList");
    enableDragSelect(list, applyFromBoxes);
    document.getElementById("setSearch").oninput = function () { filterRows(this, list); };
    function applyFromBoxes() {
      var next = {};
      var boxes = list.querySelectorAll("input[type=checkbox]");
      for (var j = 0; j < boxes.length; j++) {
        if (!boxes[j].checked) next[boxes[j].getAttribute("data-value")] = true;
      }
      saveHidden(next);
      renderButtons();
    }
    list.onchange = applyFromBoxes;
    document.getElementById("setAllOn").onclick = function () {
      var boxes = list.querySelectorAll("input[type=checkbox]");
      for (var j = 0; j < boxes.length; j++) boxes[j].checked = true;
      applyFromBoxes();
    };
    document.getElementById("setAllOff").onclick = function () {
      var boxes = list.querySelectorAll("input[type=checkbox]");
      for (var j = 0; j < boxes.length; j++) boxes[j].checked = false;
      applyFromBoxes();
    };
  }

  function registerPanelShortcuts() {
    try {
      if (!cs.registerKeyEventsInterest) return;
      var keyInterest = JSON.stringify([
        { keyCode: 69, shiftKey: true, ctrlKey: false, altKey: false, metaKey: false },
        { keyCode: 14, shiftKey: true, ctrlKey: false, altKey: false, metaKey: false },
        { keyCode: 71, shiftKey: true, ctrlKey: false, altKey: false, metaKey: false },
        { keyCode: 5, shiftKey: true, ctrlKey: false, altKey: false, metaKey: false }
      ]);
      cs.registerKeyEventsInterest(keyInterest);
      if (window.__adobe_cep__ && window.__adobe_cep__.registerKeyEventsInterest) {
        window.__adobe_cep__.registerKeyEventsInterest(keyInterest);
      }
    } catch (ignoreRegisterKeys) {}
  }

  function handlePanelKeyDown(ev) {
    if (guideState.active) {
      if (ev.keyCode === 27) {
        ev.preventDefault();
        ev.stopPropagation();
        finishGuide(true);
        return false;
      }
      if (ev.keyCode === 13 || ev.keyCode === 39) {
        ev.preventDefault();
        ev.stopPropagation();
        showGuideStep(guideState.index + 1, 1);
        return false;
      }
      if (ev.keyCode === 37) {
        ev.preventDefault();
        ev.stopPropagation();
        showGuideStep(guideState.index - 1, -1);
        return false;
      }
    }
    var tag = ev.target && ev.target.tagName ? ev.target.tagName.toLowerCase() : "";
    var inField = tag === "input" || tag === "textarea" || tag === "select";
    if (ev.shiftKey && (ev.keyCode === 69 || ev.keyCode === 14) && !inField) {
      ev.preventDefault();
      ev.stopPropagation();
      openEffectSearch();
      return false;
    }
    if (ev.shiftKey && (ev.keyCode === 71 || ev.keyCode === 5) && !inField) {
      ev.preventDefault();
      ev.stopPropagation();
      openTextAnimation(true);
      return false;
    }
    if (ev.keyCode === 27) {
      if (closeWarnings()) return false;
      closeModal();
    }
    if (ev.keyCode === 123 || (ev.ctrlKey && ev.shiftKey && (ev.keyCode === 73 || ev.keyCode === 74 || ev.keyCode === 67)) || (ev.ctrlKey && ev.keyCode === 85)) {
      ev.preventDefault();
      ev.stopPropagation();
      return false;
    }
  }

  currentLanguage = loadPanelLanguage();
  setupLanguageSelect();
  applyPanelLanguage();
  precachePanelTranslations(currentLanguage, true);
  setupSoundToggleButton();
  startLiveCounter();
  startFxHotkeyBridge();
  registerPanelShortcuts();
  setTimeout(registerPanelShortcuts, 600);
  setTimeout(registerPanelShortcuts, 2000);
  document.getElementById("settingsBtn").onclick = openButtonSettings;
  document.getElementById("clearSearchBtn").onclick = function () { searchInput.value = ""; renderButtons(); };
  searchInput.oninput = renderButtons;
  document.addEventListener("mousedown", function (ev) {
    if (buttonFromTarget(ev.target)) playClickSound();
  }, true);
  document.addEventListener("contextmenu", function (ev) { ev.preventDefault(); });
  document.addEventListener("keydown", handlePanelKeyDown);
  window.addEventListener("keydown", handlePanelKeyDown);
  window.addEventListener("beforeunload", accrueSessionTime);

  ensureSessionRunning();
  setInterval(accrueSessionTime, 30000);
  renderTabs();
  renderButtons();
  maybeStartGuide();
  setTimeout(bootHost, 30);
  setTimeout(function () { checkForUpdates(false); }, 6500);
}());

