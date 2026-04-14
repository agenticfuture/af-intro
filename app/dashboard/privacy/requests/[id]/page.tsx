import { PrivacyRequestView } from "@/components/dashboard/privacy-request-view"

export default async function PrivacyRequestPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return <PrivacyRequestView requestId={id} />
}
