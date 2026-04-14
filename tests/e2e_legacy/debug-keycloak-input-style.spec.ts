import { test } from "@playwright/test"

test("debug keycloak register input computed style", async ({ page }) => {
  const authUrl =
    "https://auth.servicegen.local/realms/saas-servicegen/protocol/openid-connect/registrations?client_id=saas-servicegen&redirect_uri=https%3A%2F%2Fsaas.servicegen.local%2Fauth%2Fcallback&response_type=code&scope=openid"
  await page.goto(authUrl, { waitUntil: "domcontentloaded", timeout: 180_000 })
  await page.waitForTimeout(1500)

  const result = await page.evaluate(() => {
    const input =
      document.querySelector<HTMLInputElement>('input[name="email"]') ||
      document.querySelector<HTMLInputElement>("#email") ||
      document.querySelector<HTMLInputElement>('input[name="username"]') ||
      document.querySelector<HTMLInputElement>("#username")
    if (!input) return { missing: true }
    const wrapper = input.closest(".pf-v5-c-form-control")
    const parent = input.parentElement
    const i = getComputedStyle(input)
    const w = wrapper ? getComputedStyle(wrapper) : null
    const p = parent ? getComputedStyle(parent) : null
    return {
      missing: false,
      bodyClass: document.body.className,
      inputClass: input.className,
      valueColor: i.color,
      valueBg: i.backgroundColor,
      webkitTextFillColor: i.webkitTextFillColor,
      opacity: i.opacity,
      wrapperClass: wrapper?.className ?? null,
      wrapperColor: w?.color ?? null,
      wrapperBg: w?.backgroundColor ?? null,
      parentClass: parent?.className ?? null,
      parentColor: p?.color ?? null,
      parentBg: p?.backgroundColor ?? null,
    }
  })

  // eslint-disable-next-line no-console
  console.log("KEYCLOAK_INPUT_STYLE", JSON.stringify(result))
})

