import { redirect } from "next/navigation"

export default async function CreateLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  if (!children) redirect("/onboarding/signup")
  return <main className="min-h-screen">{children}</main>
}
