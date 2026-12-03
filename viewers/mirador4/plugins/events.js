import {
  MiradorCanvas,
  getCanvasIndex,
  getCanvases,
  getCurrentCanvas,
  getFullScreenEnabled,
  getManifestStatus,
  getVisibleCanvases,
  getWindowIds,
  getWindowViewType,
  selectInfoResponses,
} from 'mirador'

export const VIEWER_EVENTS = Object.freeze({
  INIT: 'viewer:init',
  CONTENT_READY: 'viewer:contentready',
  SEQUENCE_INCREASE: 'viewer:sequence:increase',
  SEQUENCE_DECREASE: 'viewer:sequence:decrease',
  SEQUENCE_CHANGE: 'viewer:sequence:change',
  SEQUENCE_LOADED: 'viewer:sequence:loaded',
  SEQUENCE_TOGGLE_VIEW: 'viewer:sequence:toggleview',
  FULLSCREEN_ON: 'viewer:button-fullscreen:on',
  FULLSCREEN_OFF: 'viewer:button-fullscreen:off',
})

/**
 * Opt-in module that watches the Mirador store and fires DOM CustomEvents
 * (see VIEWER_EVENTS) on `target`. Events bubble, so listeners can be attached
 * to the viewer element or to `document`. `event.detail` is always a plain,
 * structured-cloneable object that includes `identifier`.
 *
 * - viewer:init                    Mirador instance created.
 * - viewer:contentready            Manifest loaded and canvases available (once).
 * - viewer:sequence:increase       Sequence moved forward (fires before :change).
 * - viewer:sequence:decrease       Sequence moved backward (fires before :change).
 * - viewer:sequence:change         Sequence changed (any direction).
 * - viewer:sequence:loaded         Image info for every visible canvas of the
 *                                  current sequence has been fetched (or failed).
 * - viewer:sequence:toggleview     Window view type changed (single, book, gallery, ...).
 * - viewer:button-fullscreen:on    Fullscreen enabled.
 * - viewer:button-fullscreen:off   Fullscreen disabled.
 *
 * When `postMessage` is true and the viewer is inside an <iframe>, each event is
 * also posted to the parent as `{ type: 'dlts:<event name>', ...detail }`.
 *
 * Usage:
 *   const events = enableEvents({ mirador, target: elem, identifier })
 *   const stop = events.on('viewer:sequence:change', (e) => console.log(e.detail))
 */
export default function enableEvents({
  mirador,
  target = document,
  identifier,
  postMessage = false,
  targetOrigin = '*',
}) {
  if (!mirador?.store) {
    throw new Error(`Configuration Error: 'mirador' is required to initialize enableEvents.`)
  }

  const { store } = mirador
  const isEmbedded = window.parent !== window

  const prev = {
    contentReady: false,
    fullscreen: null,
    loadedSequence: null,
    sequence: null,
    view: null,
  }

  const emit = (name, detail = {}) => {
    const payload = { identifier, ...detail }

    target.dispatchEvent(new CustomEvent(name, { bubbles: true, detail: payload }))

    if (postMessage && isEmbedded) {
      try {
        window.parent.postMessage({ type: `dlts:${name}`, ...payload }, targetOrigin)
      } catch (error) {
        console.warn(`Failed to post ${name} message to parent.`, error)
      }
    }
  }

  const on = (name, handler, options) => {
    target.addEventListener(name, handler, options)
    return () => off(name, handler, options)
  }

  const off = (name, handler, options) => target.removeEventListener(name, handler, options)

  const getSequenceLoadStatus = (state, windowId) => {
    const visibleCanvases = getVisibleCanvases(state, { windowId }) || []

    if (visibleCanvases.length === 0) return null

    const infoResponses = selectInfoResponses(state) || {}
    const serviceIds = visibleCanvases.flatMap((canvas) => new MiradorCanvas(canvas).imageServiceIds)
    const settled = serviceIds.every((id) => infoResponses[id] && !infoResponses[id].isFetching)

    if (!settled) return null

    return {
      canvasIds: visibleCanvases.map((canvas) => canvas.id),
      failed: serviceIds.filter((id) => infoResponses[id].error),
    }
  }

  const check = () => {
    const state = store.getState()

    const fullscreen = Boolean(getFullScreenEnabled(state))

    if (prev.fullscreen === null) {
      prev.fullscreen = fullscreen
    } else if (fullscreen !== prev.fullscreen) {
      prev.fullscreen = fullscreen
      emit(fullscreen ? VIEWER_EVENTS.FULLSCREEN_ON : VIEWER_EVENTS.FULLSCREEN_OFF)
    }

    const windowId = getWindowIds(state)[0]

    if (!windowId) return

    const currentCanvas = getCurrentCanvas(state, { windowId })

    if (!currentCanvas) return

    const totalSequence = getCanvases(state, { windowId }).length
    const sequence = getCanvasIndex(state, { windowId }) + 1
    const view = getWindowViewType(state, { windowId })
    const base = { sequence, totalSequence, view, canvasId: currentCanvas.id }

    if (!prev.contentReady) {
      const manifest = getManifestStatus(state, { windowId })

      if (manifest.isFetching || !manifest.json) return

      prev.contentReady = true
      prev.sequence = sequence
      prev.view = view
      emit(VIEWER_EVENTS.CONTENT_READY, base)
    }

    if (sequence !== prev.sequence) {
      const previousSequence = prev.sequence
      const detail = { ...base, previousSequence }

      prev.sequence = sequence
      prev.loadedSequence = null

      emit(sequence > previousSequence ? VIEWER_EVENTS.SEQUENCE_INCREASE : VIEWER_EVENTS.SEQUENCE_DECREASE, detail)
      emit(VIEWER_EVENTS.SEQUENCE_CHANGE, detail)
    }

    if (view !== prev.view) {
      const previousView = prev.view
      prev.view = view
      emit(VIEWER_EVENTS.SEQUENCE_TOGGLE_VIEW, { ...base, previousView })
    }

    if (prev.loadedSequence !== sequence) {
      const status = getSequenceLoadStatus(state, windowId)

      if (status) {
        prev.loadedSequence = sequence
        emit(VIEWER_EVENTS.SEQUENCE_LOADED, { ...base, ...status })
      }
    }
  }

  const unsubscribe = store.subscribe(check)

  emit(VIEWER_EVENTS.INIT)
  check()

  return {
    emit,
    off,
    on,
    destroy() {
      unsubscribe()
    },
  }
}
