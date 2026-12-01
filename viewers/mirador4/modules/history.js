import { getCanvasIndex, getCanvases, getCurrentCanvas, getWindowIds, setCanvas } from 'mirador'

/**
 * Opt-in module that keeps the browser URL (`/:pathPrefix/:identifier/:page`)
 * in sync with the current Mirador canvas, and moves Mirador when the user
 * navigates with the browser back/forward buttons.
 *
 * When the viewer runs inside an <iframe>, the parent window's history is used.
 *
 * Usage:
 *   const history = enableHistory({ mirador, identifier })
 *   history.destroy() // stop syncing
 */
export default function enableHistory({ mirador, identifier, pathPrefix = 'book' }) {
  if (!mirador?.store) {
    throw new Error(`Configuration Error: 'mirador' is required to initialize enableHistory.`)
  }

  if (!identifier) {
    throw new Error(`Configuration Error: 'identifier' is required to initialize enableHistory.`)
  }

  const { store } = mirador
  const historyWindow = window.parent !== window ? window.parent : window
  const pathPattern = new RegExp(`/${pathPrefix}/([^/]+)/(\\d+)$`)

  let currentPage = null
  let suppressHistoryUpdate = false

  const getFirstWindowId = (state) => getWindowIds(state)[0]

  const buildViewUrl = (page) => {
    const targetUrl = new URL(historyWindow.location.href)
    targetUrl.pathname = `/${pathPrefix}/${identifier}/${page}`
    return targetUrl
  }

  const syncUrlFromMirador = () => {
    try {
      const state = store.getState()
      const windowId = getFirstWindowId(state)

      // Wait until the manifest is loaded, otherwise the index defaults to 0.
      if (!windowId || !getCurrentCanvas(state, { windowId })) return

      const page = getCanvasIndex(state, { windowId }) + 1

      if (!Number.isInteger(page) || page < 1 || page === currentPage) return

      const targetUrl = buildViewUrl(page)
      const { history } = historyWindow

      if (suppressHistoryUpdate || currentPage === null) {
        history.replaceState(history.state, '', targetUrl)
        suppressHistoryUpdate = false
      } else {
        history.pushState(history.state, '', targetUrl)
      }

      currentPage = page
    } catch (error) {
      console.warn('Failed to sync resource page URL.', error)
    }
  }

  const syncMiradorFromUrl = () => {
    try {
      const match = historyWindow.location.pathname.match(pathPattern)

      if (!match || match[1] !== identifier) return

      const requestedPage = Number(match[2])

      if (!Number.isInteger(requestedPage) || requestedPage < 1) return

      const state = store.getState()
      const windowId = getFirstWindowId(state)

      if (!windowId) return

      if (requestedPage === getCanvasIndex(state, { windowId }) + 1) return

      const targetCanvas = getCanvases(state, { windowId })[requestedPage - 1]

      if (!targetCanvas?.id) return

      suppressHistoryUpdate = true
      store.dispatch(setCanvas(windowId, targetCanvas.id))
    } catch (error) {
      console.warn('Failed to sync Mirador page from URL.', error)
    }
  }

  const unsubscribe = store.subscribe(syncUrlFromMirador)
  historyWindow.addEventListener('popstate', syncMiradorFromUrl)
  syncUrlFromMirador()

  return {
    destroy() {
      unsubscribe()
      historyWindow.removeEventListener('popstate', syncMiradorFromUrl)
    },
  }
}
