"use client"

import { useState } from "react"
import slugify from "@sindresorhus/slugify"
import Link from "next/link"
import { toast } from "sonner"

import { LEGAL_DOCS } from "@/lib/legal"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Code } from "@/components/code"
import { SubmitButton } from "@/components/submit-button"
import { Checkbox } from "@/components/ui/checkbox"

import { createOrganization } from "./actions"

type CreateOrganizationFormProps = {
  email: string
  initialOrganizationName?: string
}

export function CreateOrganizationForm({ email, initialOrganizationName = "" }: CreateOrganizationFormProps) {
  const [name, setName] = useState(initialOrganizationName)
  const [consentAccepted, setConsentAccepted] = useState(false)

  return (
    <form
      action={async (formData: FormData) => {
        const { error } = await createOrganization(formData)

        if (error) {
          toast.error(error)
        } else {
          toast.success("Your organization has been created.")
        }
      }}
    >
      <input type="hidden" name="terms_version" value={LEGAL_DOCS.terms.version} />
      <input type="hidden" name="privacy_version" value={LEGAL_DOCS.privacy.version} />
      <div className="grid gap-4">
        <div className="grid gap-2">
          <Label htmlFor="email">Email</Label>
          <Input
            value={email}
            id="email"
            placeholder="name@example.com"
            type="email"
            disabled
            readOnly
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="organization_name">Organization Name</Label>
          <Input
            id="organization_name"
            name="organization_name"
            placeholder="Acme Corp"
            type="text"
            autoCapitalize="none"
            autoComplete="off"
            autoCorrect="off"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <p className="text-sm text-muted-foreground">
            Slug: <Code>{slugify(name || "Acme Corp")}</Code>
          </p>
        </div>
        <div className="flex items-start space-x-3 rounded-md border p-3">
          <Checkbox
            id="consent_accepted"
            name="consent_accepted"
            checked={consentAccepted}
            onCheckedChange={(checked) => setConsentAccepted(checked === true)}
            aria-required="true"
          />
          <div className="grid gap-1.5 leading-none">
            <label
              htmlFor="consent_accepted"
              className="text-sm font-medium leading-snug cursor-pointer"
            >
              I agree to the{" "}
              <Link href={LEGAL_DOCS.terms.path} className="underline underline-offset-4" target="_blank">
                Terms of Service
              </Link>{" "}
              and{" "}
              <Link href={LEGAL_DOCS.privacy.path} className="underline underline-offset-4" target="_blank">
                Privacy Policy
              </Link>
              .
            </label>
            <p className="text-xs text-muted-foreground">
              Required to create and activate your ServiceGen tenant workspace.
            </p>
          </div>
        </div>
        <SubmitButton>Create Organization</SubmitButton>
      </div>
    </form>
  )
}
