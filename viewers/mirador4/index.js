import Mirador, { getCanvasIndex, getCanvases, getWindowIds, setCanvas } from 'mirador';
import { miradorImageToolsPlugin } from "./plugins/imageTools/index.js";
import { defaultConfig } from "./viewerConfig.js";
import LanguageSelector from "./plugins/LanguageSelector.jsx";
import createMultiVolumeSelector from "./plugins/createMultiVolumeSelector.jsx";
import createBookHistoryPlugin from "./plugins/createBookHistoryPlugin.js";
import CollectionInfo from "./plugins/CollectionInfo.jsx";
import HideBottomNavIndex from "./plugins/HideBottomNavIndex.jsx";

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

if (history === "true" && embeded !== "true") {
  plugins.push(createBookHistoryPlugin({ endpoint, identifier }));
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

const historyWindow = window.parent !== window ? window.parent : window

let currentPage = Number(sequence)

let suppressHistoryUpdate = false

const buildViewUrl = (page) => {
  const targetUrl = new URL(historyWindow.location.href)
  // @TODO: get "book" from the <div> element data-type="book"> attribute. I need to add it to the controller.
  targetUrl.pathname = `/book/${identifier}/${page}`

  return targetUrl
}

const syncViewPageUrl = () => {
  try {
    const state = mirador.store.getState()
    const windowIds = getWindowIds(state)
    const windowId = windowIds[0]

    if (!windowId) return

    const page = getCanvasIndex(state, { windowId }) + 1

    if (!Number.isInteger(page) || page < 1 || page === currentPage) return

    const targetUrl = buildViewUrl(page)

    if (suppressHistoryUpdate) {
      historyWindow.history.replaceState(historyWindow.history.state, '', targetUrl)
      suppressHistoryUpdate = false
    } else if (currentPage === null) {
      historyWindow.history.replaceState(historyWindow.history.state, '', targetUrl)
    } else {
      historyWindow.history.pushState(historyWindow.history.state, '', targetUrl)
    }

    currentPage = page
  } catch (error) {
    console.warn('Failed to sync resource page URL.', error)
  }
}

const syncMiradorPageFromUrl = () => {
  try {
    // @TODO: get "book" from the <div> element data-type="book"> attribute. I need to add it to the controller.
    const match = historyWindow.location.pathname.match(/\/book\/([^/]+)\/(\d+)$/)

    if (!match || match[1] !== identifier) return

    const requestedPage = Number(match[2])

    if (!Number.isInteger(requestedPage) || requestedPage < 1) return

    const state = mirador.store.getState()
    const windowIds = getWindowIds(state)
    const windowId = windowIds[0]

    if (!windowId) return

    const currentPage = getCanvasIndex(state, { windowId }) + 1

    if (requestedPage === currentPage) return

    const canvases = getCanvases(state, { windowId })
    const targetCanvas = canvases[requestedPage - 1]

    if (!targetCanvas?.id) return

    suppressHistoryUpdate = true
    mirador.store.dispatch(setCanvas(windowId, targetCanvas.id))
  } catch (error) {
    console.warn('Failed to sync Mirador page from URL.', error)
  }
}

syncViewPageUrl()

mirador.store.subscribe(syncViewPageUrl)

historyWindow.addEventListener('popstate', syncMiradorPageFromUrl)
