import { LEGAL_DOCS } from "@/lib/legal"

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-4xl px-6 py-12">
      <article className="prose prose-zinc dark:prose-invert max-w-none">
        <h1>{LEGAL_DOCS.privacy.title}</h1>
        <p>
          <strong>Version:</strong> {LEGAL_DOCS.privacy.version}
          <br />
          <strong>Effective date:</strong> {LEGAL_DOCS.effectiveDate}
        </p>
        <p>
          This Privacy Policy explains how ServiceGen processes personal data when you
          register, authenticate, and use the ServiceGen platform, including tenant
          onboarding and related SaaS functions.
        </p>

        <h2>1. Data We Collect</h2>
        <ul>
          <li>Registration and account identity data (name, email, organization)</li>
          <li>Authentication and security metadata (session, device, IP, user-agent)</li>
          <li>Operational and audit logs required for security and compliance</li>
          <li>Tenant configuration and service usage metadata</li>
        </ul>

        <h2>2. Why We Process Data</h2>
        <ul>
          <li>Provision and manage tenant access</li>
          <li>Authenticate users and secure the platform</li>
          <li>Prevent abuse, fraud, and unauthorized access</li>
          <li>Maintain auditability, compliance evidence, and incident response</li>
        </ul>

        <h2>3. Legal Consent in Registration</h2>
        <p>
          During registration and onboarding, ServiceGen may require explicit acceptance
          of the <a href={LEGAL_DOCS.terms.path}>Terms of Service</a> and this Privacy Policy.
          Consent evidence (including policy versions and timestamp) is recorded in the
          tenant registration consent ledger.
        </p>

        <h2>4. Security and Data Protection</h2>
        <p>
          ServiceGen uses technical and organizational measures appropriate to the data
          processed, including encryption of stored PII, identity controls, rate limiting,
          and security event logging. Credentials and password hashing are handled by the
          configured identity provider (Keycloak) in the current architecture.
        </p>

        <h2>5. Data Retention</h2>
        <p>
          Pending registrations that are not completed within the configured verification
          window may be purged, including draft tenant and user projection records,
          subject to security and compliance logging requirements.
        </p>

        <h2>6. Sharing and Processors</h2>
        <p>
          ServiceGen may use subprocessors and infrastructure providers (for example,
          identity, database, and hosting services) to deliver and secure the platform.
          Access is limited to what is necessary for service operation.
        </p>

        <h2>7. Your Rights</h2>
        <p>
          Depending on jurisdiction, you may have rights to access, correct, delete, or
          restrict processing of personal data. Production deployments should include a
          documented request and response process for data subject rights.
        </p>

        <h2>8. Changes to This Policy</h2>
        <p>
          We may update this Privacy Policy and will reflect material updates via a new
          version and effective date. Continued use of the Service after changes are made
          constitutes acknowledgement of the updated policy.
        </p>

        <h2>9. Contact</h2>
        <p>
          For privacy questions or requests, contact your ServiceGen administrator or the
          designated privacy contact for your deployment. Replace this placeholder with
          your official privacy contact before production rollout.
        </p>

        <hr />
        <p>
          <em>
            Production note: This page is the application-level privacy policy source
            linked from registration and onboarding consent flows. Final legal text must
            be reviewed and approved before production use.
          </em>
        </p>
      </article>
    </main>
  )
}
