import { appClient, managementClient } from "@/lib/auth0"
import { Role, roleFromRoleId } from "@/lib/roles"
import { PageHeader } from "@/components/page-header"

import { CreateInvitationForm } from "./create-invitation-form"
import { InvitationsList } from "./invitations-list"
import { MembersList } from "./members-list"

export default async function Members() {
  const session = await appClient.getSession()
  const { data: members } = await managementClient.organizations.getMembers({
    id: session!.user.org_id!,
    fields: ["user_id", "name", "email", "picture", "roles"].join(","),
    include_fields: true,
  })
  const { data: invitations } =
    await managementClient.organizations.getInvitations({
      id: session!.user.org_id!,
    })

  return (
    <div className="space-y-2">
      <PageHeader
        title="Members"
        description="Manage the members of the organization."
      />

      <MembersList
        members={members.map((m: any) => ({
          id: m.user_id,
          name: m.name,
          email: m.email,
          picture: m.picture,
          role: roleFromRoleId(m.roles?.[0]) as Role,
        }))}
      />

      <InvitationsList
        invitations={invitations.map((i: any) => ({
          id: i.id,
          inviter: {
            name: i.inviter.name,
          },
          invitee: {
            email: i.invitee.email,
          },
          role: roleFromRoleId(i.roles?.[0]),
          url: i.invitation_url,
        }))}
      />

      <CreateInvitationForm />
    </div>
  )
}
