import { BUILTIN_AGENT_SKILLS } from "@rakazo/adapters";
import type { Actor } from "@rakazo/contracts";
import { ClientError, renameSkillMd } from "@rakazo/core";
import type { Prisma } from "@rakazo/db";
import { availableInSpace, lockRows } from "@rakazo/db";

type Reader = Pick<Prisma.TransactionClient, "memoryDocument" | "agentSkill" | "mcpServer">;

export async function takenNames(db: Reader, actor: Actor) {
  const owner = { spaceId: actor.spaceId, userId: actor.userId };
  const documents = await db.memoryDocument.findMany({
    where: { ...owner, scope: "user", botId: null },
    select: { path: true },
  });
  // Names already taken here include the owner's items from other spaces that reach this one.
  const skills = await db.agentSkill.findMany({
    where: availableInSpace(actor),
    select: { name: true },
  });
  const servers = await db.mcpServer.findMany({
    where: availableInSpace(actor),
    select: { slug: true },
  });
  return {
    spaceMemoryPaths: documents.map((document) => document.path),
    skillNames: [...skills, ...BUILTIN_AGENT_SKILLS].map((skill) => skill.name),
    mcpSlugs: servers.map((server) => server.slug),
  };
}

/**
 * Splits the skills to add from the ones the user already has unchanged, perhaps renamed on a
 * clash. Routine mentions of a skipped skill are pointed at theirs.
 */
export async function reuseSkills<S extends { title: string; content: string }>(
  db: Pick<Prisma.TransactionClient, "agentSkill">,
  actor: Actor,
  skills: readonly S[],
) {
  const kept = skills.length
    ? await db.agentSkill.findMany({
        where: {
          // A plugin can be disabled or uninstalled independently of this bot.
          source: "user",
          AND: [
            availableInSpace(actor),
            {
              OR: skills.map((skill) => ({
                name: { startsWith: skill.title, mode: "insensitive" as const },
              })),
            },
          ],
        },
        select: { id: true, name: true, content: true },
        orderBy: { createdAt: "asc" },
      })
    : [];
  const added: S[] = [];
  /** The name theirs has, by the name the skipped skill came with. */
  const reusedSkills = new Map<string, string>();
  const reusedCopies: typeof kept = [];
  for (const skill of skills) {
    const copyName = new RegExp(`^${escapeRegExp(skill.title)}(?:-\\d+)?$`, "i");
    const copy = kept.find(
      (row) =>
        copyName.test(row.name) &&
        // Writing the name again can change its quotes, so the text as it came counts too.
        [skill.content, renameSkillMd(skill.content, row.name)].includes(row.content),
    );
    if (!copy) {
      added.push(skill);
      continue;
    }
    reusedSkills.set(skill.title, copy.name);
    reusedCopies.push(copy);
  }
  return { added, reusedSkills, reusedCopies };
}

/** A reused skill stays as planned until the bot is written: deleting or editing it waits. */
export async function lockReusedSkills(
  tx: Pick<Prisma.TransactionClient, "$queryRaw" | "agentSkill">,
  reused: readonly { id: string; name: string; content: string }[],
): Promise<void> {
  if (!reused.length) return;
  const ids = reused.map(({ id }) => id);
  await lockRows(tx, { agent_skills: ids }, { mode: "share" });
  const current = await tx.agentSkill.findMany({
    where: { id: { in: ids } },
    select: { id: true, name: true, content: true },
  });
  const unchanged = reused.every(({ id, name, content }) =>
    current.some((row) => row.id === id && row.name === name && row.content === content),
  );
  if (!unchanged) {
    throw new ClientError("CONFLICT", "A skill this bot uses just changed. Try again.");
  }
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
