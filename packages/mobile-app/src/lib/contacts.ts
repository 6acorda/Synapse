import type { Actor } from "@shared"
import { extractText } from "@shared"
import type { ContactHubEntryView } from "@/types/api"

export function titleCase(input: string) {
  return input
    .split("_")
    .join(" ")
    .replace(/\b\w/g, (char) => char.toUpperCase())
}

export function actorSummary(actor: Actor) {
  const docs = [...actor.definition.docs].sort(
    (left, right) => right.priority - left.priority
  )
  const summary = docs
    .map((doc) => extractText(doc.content).replace(/\s+/g, " ").trim())
    .find(Boolean)

  return summary || actor.definition.title || titleCase(actor.definition.role)
}

export function scopedContactName(contact: ContactHubEntryView) {
  return contact.title || "Contato sem nome"
}

export function scopedContactSubtitle(contact: ContactHubEntryView) {
  return [contact.workspace.name, contact.subtitle || ""]
    .filter(Boolean)
    .join(" · ")
}

export function scopedContactSummary(contact: ContactHubEntryView) {
  if (contact.kind.startsWith("friend-")) {
    return `Contatos de amigos de ${contact.workspace.name}`
  }
  return `Contatos do espaço de trabalho de ${contact.workspace.name}`
}
