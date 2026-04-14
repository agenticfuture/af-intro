import { LEGAL_DOCS } from "@/lib/legal"

export default function TermsPage() {
  return (
    <main className="mx-auto max-w-4xl px-6 py-12">
      <article className="prose prose-zinc dark:prose-invert max-w-none">
        <h1>{LEGAL_DOCS.terms.title}</h1>
        <p>
          <strong>Version:</strong> {LEGAL_DOCS.terms.version}
          <br />
          <strong>Effective date:</strong> {LEGAL_DOCS.effectiveDate}
        </p>
        <p>
          These Terms of Service govern access to and use of the ServiceGen platform,
          including tenant registration, authentication, onboarding, and associated
          SaaS features (the "Service"). By creating an account, registering a tenant,
          or using the Service, you agree to these terms.
        </p>

        <h2>1. Service Scope</h2>
        <p>
          ServiceGen provides a multi-tenant software platform for configuring,
          managing, and operating AI-enabled services and related infrastructure.
          Access may require registration, identity verification, and administrator
          approval depending on environment or tenant policy.
        </p>

        <h2>2. Accounts and Tenant Registration</h2>
        <p>
          You are responsible for the accuracy of information submitted during
          registration and onboarding, including organization name and administrator
          identity details. You must not create accounts on behalf of others without
          authorization.
        </p>
        <p>
          We may suspend, reject, or remove registrations that violate applicable law,
          abuse platform resources, or fail verification requirements.
        </p>

        <h2>3. Acceptable Use</h2>
        <p>You agree not to use the Service to:</p>
        <ul>
          <li>violate applicable laws or regulations;</li>
          <li>attempt unauthorized access to systems, tenants, or data;</li>
          <li>upload or process unlawful, malicious, or infringing content;</li>
          <li>interfere with the security, integrity, or availability of the Service.</li>
        </ul>

        <h2>4. Security and Credentials</h2>
        <p>
          You are responsible for safeguarding your credentials and for all activity
          performed through your account, except where caused by our failure to use
          reasonable security controls. We may require additional verification or MFA.
        </p>

        <h2>5. Data, Privacy, and Processing</h2>
        <p>
          Our handling of personal data is described in the <a href={LEGAL_DOCS.privacy.path}>Privacy Policy</a>.
          By using the Service, you acknowledge that certain registration and account
          data will be processed to provision and secure your tenant environment.
        </p>

        <h2>6. Availability and Changes</h2>
        <p>
          We may modify, suspend, or discontinue portions of the Service, including
          during maintenance, security response, or platform upgrades. We will use
          reasonable efforts to minimize disruption.
        </p>

        <h2>7. Limitation and Liability</h2>
        <p>
          To the maximum extent permitted by law, the Service is provided subject to
          the limitations and exclusions agreed in the governing commercial terms or,
          where no separate commercial agreement exists, on an "as available" basis.
        </p>

        <h2>8. Changes to These Terms</h2>
        <p>
          We may update these Terms from time to time. Material changes should be
          reflected by a new version and effective date. Continued use after an update
          constitutes acceptance of the revised Terms.
        </p>

        <h2>9. Contact</h2>
        <p>
          For legal or policy questions, contact the ServiceGen administrators or your
          designated support/legal contact. Replace this placeholder with your official
          legal contact before production rollout.
        </p>

        <hr />
        <p>
          <em>
            Production note: This page is the application-level legal document source
            currently linked from SaaS registration and onboarding consent flows. Final
            legal text must be reviewed and approved before production use.
          </em>
        </p>
      </article>
    </main>
  )
}
