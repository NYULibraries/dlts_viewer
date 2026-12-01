import { test, expect } from '@playwright/test'

test('renders related titles without a MenuList context error', async ({ page }) => {
  const pageErrors = []
  page.on('pageerror', (error) => pageErrors.push(error.message))

  await page.route('**/book/fales_sc000040/1', async (route) => {
    const response = await route.fetch()
    const html = (await response.text())
      .replace('data-identifier="woj_mss092_ref14"', 'data-identifier="fales_sc000040"')
      .replace('data-type="photos"', 'data-type="books"')
      .replace('data-default-view-theme="photo_light"', 'data-default-view-theme="book_dark"')

    await route.fulfill({ response, body: html })
  })

  await page.route('**/api/presentation/multivolume/fales_sc000040/manifest.json', (route) =>
    route.fulfill({
      json: {
        items: [
          {
            id: 'https://stage-sites.dlib.nyu.edu/viewer/api/presentation/books/fales_sc000040/manifest.json',
            label: { en: ['The history of Miss Leonora Meadowson'] },
          },
        ],
      },
    }),
  )

  await page.goto('/book/fales_sc000040/1')
  await expect(page.getByText('View Related Titles')).toBeVisible()
  await page.getByRole('button', { name: /expand View Related Titles/i }).click()
  await expect(page.getByText('The history of Miss Leonora Meadowson').first()).toBeVisible()
  expect(pageErrors).toEqual([])
})
