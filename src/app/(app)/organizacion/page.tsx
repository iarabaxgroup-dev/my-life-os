import { listCalendarEvents } from "@/modules/calendar";
import { listGoals } from "@/modules/goals";
import { listHabits } from "@/modules/habits";
import { listCategories, listProjects, listTags } from "@/modules/organization";
import { listReminders } from "@/modules/reminders";
import { listTasks } from "@/modules/tasks";
import { requireShellSession } from "@/server/auth/shell-session";
import { prisma } from "@/server/db";
import { OrganizationPanel } from "@/ui/organization/organization-panel";

export const metadata = { title: "Organización · MY LIFE OS" };

export default async function OrganizacionPage() {
  const session = await requireShellSession();
  const [
    { projects },
    { categories },
    { tags },
    { tasks },
    { reminders },
    { events },
    { habits },
    { goals },
  ] = await Promise.all([
    listProjects(prisma, { userId: session.userId }),
    listCategories(prisma, { userId: session.userId }),
    listTags(prisma, { userId: session.userId }),
    listTasks(prisma, { userId: session.userId }),
    listReminders(prisma, { userId: session.userId }),
    listCalendarEvents(prisma, { userId: session.userId }),
    listHabits(prisma, { userId: session.userId }, { includeArchived: "true" }),
    listGoals(prisma, { userId: session.userId }),
  ]);

  return (
    <OrganizationPanel
      initialProjects={projects}
      initialCategories={categories}
      initialTags={tags}
      initialTasks={tasks}
      initialReminders={reminders}
      initialEvents={events}
      initialHabits={habits}
      initialGoals={goals}
    />
  );
}
