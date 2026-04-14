import { redirect } from "next/navigation";

export default function AccountRootPage() {
  redirect("/dashboard/account/profile");
}
