import { listCategories, listProjects, listTags } from "@/modules/organization";
import { requireShellSession } from "@/server/auth/shell-session";
import { prisma } from "@/server/db";
import { OrganizationPanel } from "@/ui/organization/organization-panel";

export const metadata = { title: "Organización · MY LIFE OS" };

export default async function OrganizacionPage() {
  const session = await requireShellSession();
  const [{ projects }, { categories }, { tags }] = await Promise.all([
    listProjects(prisma, { userId: session.userId }),
    listCategories(prisma, { userId: session.userId }),
    listTags(prisma, { userId: session.userId }),
  ]);

  return (
    <OrganizationPanel
      initialProjects={projects}
      initialCategories={categories}
      initialTags={tags}
    />
  );
}
