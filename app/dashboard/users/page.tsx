import { appClient, managementClient } from "@/lib/auth0";
import { Role, roleFromRoleId } from "@/lib/roles";
import { PageHeader } from "@/components/page-header";
import { CreateInvitationForm } from "@/app/dashboard/organization/members/create-invitation-form";
import { InvitationsList } from "@/app/dashboard/organization/members/invitations-list";
import { MembersList } from "@/app/dashboard/organization/members/members-list";

export default async function UsersPage() {
  const session = await appClient.getSession();
  const orgId = session?.user.org_id;

  if (!orgId) {
    return (
      <div className="space-y-2">
        <PageHeader
          title="Users"
          description="No organization context found for this account."
        />
      </div>
    );
  }

  const { data: members } = await managementClient.organizations.getMembers({
    id: orgId,
    fields: ["user_id", "name", "email", "picture", "roles"].join(","),
    include_fields: true,
  });
  const { data: invitations } = await managementClient.organizations.getInvitations({
    id: orgId,
  });

  return (
    <div className="space-y-2">
      <PageHeader
        title="Users"
        description="Manage users and roles for your organization."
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
          inviter: { name: i.inviter.name },
          invitee: { email: i.invitee.email },
          role: roleFromRoleId(i.roles?.[0]),
          url: i.invitation_url,
        }))}
      />

      <CreateInvitationForm />
    </div>
  );
}
