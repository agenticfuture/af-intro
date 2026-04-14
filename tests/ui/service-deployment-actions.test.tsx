import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { ServiceDeploymentActions } from "@/components/service-deployment-actions"

const refresh = vi.fn()

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}))

describe("ServiceDeploymentActions", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    global.fetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({}),
    })) as unknown as typeof fetch
  })

  it("shows Publish when active + deployment unpublished", () => {
    render(
      <ServiceDeploymentActions
        serviceId="svc-1"
        serviceStatus="active"
        deploymentStatus="unpublished"
        publishedVersionsCount={0}
      />,
    )

    expect(screen.getByRole("button", { name: "Publish" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Unpublish" })).not.toBeInTheDocument()
  })

  it("hides Publish/Unpublish when service is not active", () => {
    render(
      <ServiceDeploymentActions
        serviceId="svc-1"
        serviceStatus="inactive"
        deploymentStatus="unpublished"
        publishedVersionsCount={0}
      />,
    )

    expect(screen.queryByRole("button", { name: "Publish" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Unpublish" })).not.toBeInTheDocument()
  })

  it("posts publish transition and refreshes", async () => {
    const user = userEvent.setup()
    render(
      <ServiceDeploymentActions
        serviceId="svc-1"
        serviceStatus="active"
        deploymentStatus="unpublished"
        publishedVersionsCount={0}
      />,
    )

    await user.click(screen.getByRole("button", { name: "Publish" }))

    expect(global.fetch).toHaveBeenCalledWith(
      "/api/service/v1/services/svc-1/deployment/status",
      expect.objectContaining({
        method: "POST",
      }),
    )
    expect(refresh).toHaveBeenCalled()
  })
})

