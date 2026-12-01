import Mirador from 'mirador';
import { miradorImageToolsPlugin } from "./plugins/imageTools/index.js";
import { defaultConfig } from "./viewerConfig.js";
import LanguageSelector from "./plugins/LanguageSelector.jsx";
import createMultiVolumeSelector from "./plugins/createMultiVolumeSelector.jsx";
import CollectionInfo from "./plugins/CollectionInfo.jsx";
import HideBottomNavIndex from "./plugins/HideBottomNavIndex.jsx";
import enableHistory from "./modules/history.js";
import enableEvents, { VIEWER_EVENTS } from "./modules/events.js";

import "./style.css";

const uuid = "mirador-app";

const elem = document.getElementById(uuid);

const {
  endpoint,
  identifier,
  type,
  theme, 
  language,
  sequence,
  sequenceTotalSequence,
  multivolume,
  embeded,
  history,
  events,
  search,
  defaultViewTheme,
  showCanvasInfo,
  showCollection,
  imageTools,
  viewType,
} = elem.dataset;

const manifestId = `${endpoint}/api/presentation/${type}/${identifier}/manifest.json`;

const config = {
  ...defaultConfig,
  ...{
    id: uuid,
    // Fall back to the default selected theme if the requested theme
    // isn't defined (e.g. an unrecognized resource type).
    selectedTheme: defaultViewTheme && defaultConfig.themes[defaultViewTheme]
      ? defaultViewTheme
      : defaultConfig.selectedTheme,
    dlts: {
      showCanvasInfo: showCanvasInfo !== "false",
      showCollection: showCollection !== "false",
      sequenceTotalSequence: Number(sequenceTotalSequence) || 0,
    },
    language,
    windows: [
      {
        manifestId: manifestId,
        imageToolsEnabled: true,
        imageToolsOpen: false,
        canvasIndex: Number(sequence) - 1,
        view: viewType,
        hideWindowTitle: false,
      },
    ],
  },
};

if (viewType === "gallery") {
  config.window = {
    allowClose: false,
    allowFullscreen: true,
    allowMaximize: false,
    allowTopMenuButton: true,
    panels: {
      info: true,
      attribution: true,
      canvas: false,
      annotations: false,
      search: false,
      layers: false,
    },
    sideBarOpen: false,
    allowWindowSideBar: true,
    authNewWindowCenter: "screen",
  };
}

const plugins = [LanguageSelector, ...CollectionInfo];

if (type === "photos") {
  elem.classList.add("dlts-photos");
  plugins.push(...HideBottomNavIndex);
  config.windows[0].sideBarOpen = false;
}

if (multivolume === "true") {
  plugins.push(createMultiVolumeSelector({ endpoint, identifier }));
}

if (imageTools === "true") {
  plugins.push(...miradorImageToolsPlugin);
}

// Sort wrap plugins by weight (descending) per target.
// Mirador reverses the plugins array before composing wraps, so descending registration
// order → lower weight = innermost (portal committed first = appears first in panel).
function sortWrapsDescending(plugins, target) {
  const wraps = plugins
    .filter((p) => p.target === target && p.mode === "wrap")
    .sort((a, b) => (b.weight ?? 50) - (a.weight ?? 50));
  const others = plugins.filter(
    (p) => !(p.target === target && p.mode === "wrap"),
  );
  return [...wraps, ...others];
}

let sortedPlugins = sortWrapsDescending(plugins, "WindowSideBarInfoPanel");
sortedPlugins = sortWrapsDescending(sortedPlugins, "ManifestInfo");

const mirador = Mirador.viewer(config, sortedPlugins);

// Opt-out with data-events="false". When embedded, events are also posted to the parent frame.
const viewerEvents = events !== "false"
  ? enableEvents({ mirador, target: elem, identifier, postMessage: embeded === "true" })
  : null;

// Opt-in with data-history="true".
// @TODO: derive pathPrefix from data-type once the controller exposes the URL segment (e.g. "book").
const viewerHistory = history === "true" && embeded !== "true"
  ? enableHistory({ mirador, identifier, pathPrefix: "book" })
  : null;

window.dltsViewer = {
  mirador,
  events: VIEWER_EVENTS,
  on: (...args) => viewerEvents?.on(...args),
  off: (...args) => viewerEvents?.off(...args),
  destroy: () => {
    viewerEvents?.destroy();
    viewerHistory?.destroy();
  },
};
