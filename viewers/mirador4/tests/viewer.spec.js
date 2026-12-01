import { test, expect } from '@playwright/test'

// Must match data-identifier in index.html.
const IDENTIFIER = 'woj_mss092_ref14'

const EVENT_NAMES = [
  'viewer:init',
  'viewer:contentready',
  'viewer:sequence:increase',
  'viewer:sequence:decrease',
  'viewer:sequence:change',
  'viewer:sequence:loaded',
  'viewer:sequence:toggleview',
  'viewer:button-fullscreen:on',
  'viewer:button-fullscreen:off',
]

const eventNames = (page) => page.evaluate(() => window.__events.map((e) => e.name))

const clearEvents = (page) => page.evaluate(() => { window.__events.length = 0 })

const waitForEvent = (page, name, count = 1) =>
  page.waitForFunction(
    ([n, c]) => window.__events.filter((e) => e.name === n).length >= c,
    [name, count],
  )

const dispatch = (page, action) =>
  page.evaluate((a) => window.dltsViewer.mirador.store.dispatch(a), action)

const getWindowId = (page) =>
  page.evaluate(() => Object.keys(window.dltsViewer.mirador.store.getState().windows)[0])

const getCanvasIds = (page) =>
  page.evaluate(() => {
    const state = window.dltsViewer.mirador.store.getState()
    const windowId = Object.keys(state.windows)[0]
    const { json } = state.manifests[state.windows[windowId].manifestId]
    return json.items
      ? json.items.map((item) => item.id)
      : json.sequences[0].canvases.map((canvas) => canvas['@id'])
  })

const goToSequence = async (page, sequence) => {
  const windowId = await getWindowId(page)
  const canvasIds = await getCanvasIds(page)
  const canvasId = canvasIds[sequence - 1]
  await dispatch(page, { type: 'mirador/SET_CANVAS', windowId, canvasId, visibleCanvases: [canvasId] })
}

test.beforeEach(async ({ page }) => {
  // Record every viewer event before the app script runs.
  await page.addInitScript((names) => {
    window.__events = []
    names.forEach((name) =>
      document.addEventListener(name, (event) => window.__events.push({ name, detail: event.detail })),
    )
  }, EVENT_NAMES)

  await page.goto(`/book/${IDENTIFIER}/1`)
  await waitForEvent(page, 'viewer:sequence:loaded')
})

test.describe('events', () => {
  test('fires init, contentready and sequence:loaded on load', async ({ page }) => {
    expect(await eventNames(page)).toEqual([
      'viewer:init',
      'viewer:contentready',
      'viewer:sequence:loaded',
    ])

    const ready = await page.evaluate(() => window.__events.find((e) => e.name === 'viewer:contentready').detail)
    expect(ready).toMatchObject({ identifier: IDENTIFIER, sequence: 1 })
    expect(ready.totalSequence).toBeGreaterThan(1)
  })

  test('fires increase/decrease before change, then loaded', async ({ page }) => {
    await clearEvents(page)

    await goToSequence(page, 2)
    await waitForEvent(page, 'viewer:sequence:loaded')

    await goToSequence(page, 1)
    await waitForEvent(page, 'viewer:sequence:loaded', 2)

    expect(await eventNames(page)).toEqual([
      'viewer:sequence:increase',
      'viewer:sequence:change',
      'viewer:sequence:loaded',
      'viewer:sequence:decrease',
      'viewer:sequence:change',
      'viewer:sequence:loaded',
    ])

    const change = await page.evaluate(() => window.__events.find((e) => e.name === 'viewer:sequence:change').detail)
    expect(change).toMatchObject({ sequence: 2, previousSequence: 1 })
  })

  test('fires toggleview when the window view changes', async ({ page }) => {
    await clearEvents(page)
    const windowId = await getWindowId(page)

    await dispatch(page, { type: 'mirador/UPDATE_WINDOW', id: windowId, payload: { view: 'gallery' } })
    await waitForEvent(page, 'viewer:sequence:toggleview')

    const detail = await page.evaluate(() => window.__events[0].detail)
    expect(detail).toMatchObject({ view: 'gallery', previousView: 'single' })
  })

  test('fires fullscreen on/off', async ({ page }) => {
    await clearEvents(page)

    await dispatch(page, { type: 'mirador/SET_WORKSPACE_FULLSCREEN', isFullscreenEnabled: true })
    await dispatch(page, { type: 'mirador/SET_WORKSPACE_FULLSCREEN', isFullscreenEnabled: false })

    expect(await eventNames(page)).toEqual([
      'viewer:button-fullscreen:on',
      'viewer:button-fullscreen:off',
    ])
  })
})

test.describe('history', () => {
  test('pushes the sequence to the URL and follows back/forward', async ({ page }) => {
    await goToSequence(page, 2)
    await expect(page).toHaveURL(new RegExp(`/book/${IDENTIFIER}/2$`))

    await page.goBack()
    await expect(page).toHaveURL(new RegExp(`/book/${IDENTIFIER}/1$`))
    await waitForEvent(page, 'viewer:sequence:decrease')

    await page.goForward()
    await expect(page).toHaveURL(new RegExp(`/book/${IDENTIFIER}/2$`))
    await waitForEvent(page, 'viewer:sequence:increase', 2)
  })
})
