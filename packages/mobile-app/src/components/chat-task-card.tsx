import Feather from "@expo/vector-icons/Feather"
import { useEffect, useMemo, useRef, useState } from "react"
import {
  Animated,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { ChatMarkdown } from "@/components/chat-markdown"
import { Button } from "@/components/ui"
import type { ChatTaskResolveInput, ChatTaskResolvePayload } from "@/lib/api"
import { theme } from "@/theme/tokens"
import {
  TASK_REQUEST_KIND,
  type TaskInputQuestionSummary,
  type TaskSummary,
  type SharedRuntimeAuthorizationGrantSpec,
  type RuntimeAuthorizationRequestedAction,
} from "@shared"

type TaskResolutionDraftPayload = ChatTaskResolvePayload

type DraftQuestionAnswer = {
  selectedOptionIds: string[]
  otherText: string
  text: string
}

const EMPTY_DRAFT: DraftQuestionAnswer = {
  selectedOptionIds: [],
  otherText: "",
  text: "",
}

function buildDraftQuestionAnswers(
  task: TaskSummary
): Record<string, DraftQuestionAnswer> {
  if (task.kind !== TASK_REQUEST_KIND.USER_INPUT || !task.userInput) {
    return {}
  }

  return Object.fromEntries(
    task.userInput.questions.map((question) => [
      question.id,
      {
        selectedOptionIds: [...(question.answer?.selectedOptionIds || [])],
        otherText: question.answer?.otherText || "",
        text: question.answer?.text || "",
      },
    ])
  )
}

function summarizeQuestionFieldAnswer(question: TaskInputQuestionSummary) {
  const parts: string[] = []

  if (question.answer?.selectedOptionLabels?.length) {
    parts.push(question.answer.selectedOptionLabels.join(", "))
  }

  if (question.answer?.otherText) {
    parts.push(question.answer.otherText)
  }

  if (question.answer?.text) {
    parts.push(question.answer.text)
  }

  return parts.join(" | ")
}

function summarizeTaskAnswers(task: TaskSummary) {
  if (task.kind !== TASK_REQUEST_KIND.USER_INPUT || !task.userInput) {
    return ""
  }

  const questionCount = task.userInput.questions.length
  return task.userInput.questions
    .map((question) => {
      const summary = summarizeQuestionFieldAnswer(question)
      if (!summary) {
        return ""
      }

      return questionCount > 1 ? `${question.prompt}: ${summary}` : summary
    })
    .filter((value) => value.length > 0)
    .join(" | ")
}

type TaskDisplayState =
  | "pending"
  | "answered"
  | "approved"
  | "rejected"
  | "cancelled"
  | "expired"
  | "failed"

function isTaskOpen(task: TaskSummary) {
  return (
    task.lifecycleStatus === "submitted" ||
    task.lifecycleStatus === "working" ||
    task.lifecycleStatus === "input_required" ||
    task.lifecycleStatus === "auth_required"
  )
}

function getTaskDisplayState(task: TaskSummary): TaskDisplayState {
  if (isTaskOpen(task)) return "pending"
  if (task.lifecycleStatus === "cancelled") return "cancelled"
  if (task.lifecycleStatus === "expired") return "expired"
  if (task.lifecycleStatus === "failed") return "failed"
  if (task.kind === TASK_REQUEST_KIND.USER_INPUT) return "answered"
  if (task.kind === TASK_REQUEST_KIND.PLAN_APPROVAL) {
    return task.outcome === "approved" ? "approved" : "rejected"
  }
  return task.outcome === "granted" ? "approved" : "rejected"
}

function getStatusMeta(displayState: TaskDisplayState) {
  switch (displayState) {
    case "pending":
      return {
        label: "Pendente de resposta",
        icon: "clock" as const,
        backgroundColor: "rgba(37, 99, 235, 0.10)",
        borderColor: "rgba(37, 99, 235, 0.18)",
        color: theme.colors.primary,
      }
    case "answered":
      return {
        label: "Concluído",
        icon: "check-circle" as const,
        backgroundColor: "rgba(21, 128, 61, 0.10)",
        borderColor: "rgba(21, 128, 61, 0.18)",
        color: theme.colors.success,
      }
    case "approved":
      return {
        label: "Aprovado",
        icon: "check-circle" as const,
        backgroundColor: "rgba(21, 128, 61, 0.10)",
        borderColor: "rgba(21, 128, 61, 0.18)",
        color: theme.colors.success,
      }
    case "rejected":
      return {
        label: "Pendente de revisão",
        icon: "rotate-ccw" as const,
        backgroundColor: "rgba(245, 158, 11, 0.12)",
        borderColor: "rgba(245, 158, 11, 0.22)",
        color: theme.colors.accent,
      }
    case "cancelled":
      return {
        label: "Cancelado",
        icon: "slash" as const,
        backgroundColor: "rgba(115, 115, 115, 0.10)",
        borderColor: "rgba(115, 115, 115, 0.18)",
        color: theme.colors.textMuted,
      }
    case "expired":
      return {
        label: "Expirado",
        icon: "alert-circle" as const,
        backgroundColor: "rgba(220, 38, 38, 0.10)",
        borderColor: "rgba(220, 38, 38, 0.18)",
        color: theme.colors.danger,
      }
    case "failed":
      return {
        label: "Falha",
        icon: "alert-triangle" as const,
        backgroundColor: "rgba(220, 38, 38, 0.10)",
        borderColor: "rgba(220, 38, 38, 0.18)",
        color: theme.colors.danger,
      }
  }
}

function getStatusNote(
  task: TaskSummary,
  viewerCanResolve: boolean,
  canResolve: boolean
) {
  const targetName = task.target?.name?.trim() || "Usuário especificado"
  const displayState = getTaskDisplayState(task)

  if (task.kind === TASK_REQUEST_KIND.USER_INPUT) {
    if (displayState === "pending") {
      return canResolve || viewerCanResolve
        ? "Clique para começar a responder"
        : `Aguardando resposta de ${targetName}`
    }
    if (displayState === "answered") {
      return "Ver resultado da pergunta"
    }
    if (displayState === "expired") {
      return "Esta pergunta expirou"
    }
    if (displayState === "cancelled") {
      return "Esta pergunta foi cancelada"
    }
    if (displayState === "failed") {
      return "Falha no processamento desta pergunta"
    }
    return "Ver detalhes"
  }

  if (task.kind === TASK_REQUEST_KIND.PLAN_APPROVAL) {
    if (displayState === "pending") {
      return canResolve || viewerCanResolve
        ? "Aprovar ou solicitar alteração"
        : `Aguardando aprovação de ${targetName}`
    }
    if (displayState === "approved") {
      return "Plano aprovado"
    }
    if (displayState === "rejected") {
      return "Plano precisa de alteração"
    }
    if (displayState === "cancelled") {
      return "Esta aprovação foi cancelada"
    }
    return "Ver detalhes do plano"
  }

  if (displayState === "pending") {
    return canResolve
      ? "Selecionar escopo de autorização"
      : "Aguardando membro com permissão para processar"
  }
  if (displayState === "approved") {
    return "Autorização aprovada"
  }
  if (displayState === "rejected") {
    return "Autorização rejeitada"
  }
  if (displayState === "cancelled") {
    return "Solicitação de autorização cancelada"
  }
  return "Ver detalhes"
}

function formatRuntimeAuthorizationPresetLabel(preset: string) {
  switch (preset) {
    case "once":
      return "Apenas esta vez"
    case "actor":
      return "Atual Actor"
    case "conversation":
      return "Atual conversa"
    case "workspace":
      return "Todo o espaço de trabalho"
    default:
      return preset
  }
}

function describeRuntimeAuthorizationSpec(
  scope: SharedRuntimeAuthorizationGrantSpec
) {
  if (scope.capability === "filesystem" && scope.filesystem) {
    return {
      summary:
        scope.filesystem.access === "write"
          ? "Permissão de escrita no sistema de arquivos"
          : "Permissão de leitura apenas no sistema de arquivos",
      detailLines:
        scope.filesystem.pathPrefixes.length > 0
          ? scope.filesystem.pathPrefixes
          : ["Todo o sistema de arquivos"],
    }
  }

  if (scope.capability === "browser" && scope.browser) {
    const target =
      scope.browser.scopeType === "host"
        ? scope.browser.host
        : scope.browser.scopeType === "domain"
          ? scope.browser.registrableDomain
          : scope.browser.scopeType === "origin"
            ? scope.browser.origin
            : undefined
    return {
      summary:
        scope.browser.action === "write"
          ? "Operação de escrita no navegador"
          : "Acesso de leitura apenas no navegador",
      detailLines: [target || "Ambiente do navegador completo"],
    }
  }

  if (scope.capability === "commandline" && scope.commandline) {
    const cmd = scope.commandline
    // Structural narrowing via `"program" in cmd` instead of
    // `cmd.executor === "exec_file"` — see the analogous comment in
    // web-next's message-bubble.tsx. Both narrowings are correct when
    // the shared CommandlinePolicy discriminated union is fresh, but
    // the structural one survives stale @synapse/shared dist that
    // npm-workspace mid-builds occasionally produce.
    if ("program" in cmd) {
      const argv = cmd.argvPrefix ?? []
      const argvSummary = argv.length === 0 ? "" : ` ${argv.join(" ")}`
      const summaryLabel =
        cmd.commandMatchType === "argv_exact"
          ? "Autorização de comandos estruturados (exato)"
          : cmd.commandMatchType === "argv_prefix"
            ? "Autorização de comandos estruturados (prefixo)"
            : "Autorização de comandos estruturados (pré-aprovada)"
      return {
        summary: `${summaryLabel}：${cmd.program}${argvSummary}`,
        detailLines: [
          cmd.workingDirectory
            ? `Diretório de trabalho: ${cmd.workingDirectory}`
            : null,
          cmd.allowBundledToolchain
            ? "Permitir uso da cadeia de ferramentas nativa do Synapse"
            : null,
          cmd.allowedEnv && cmd.allowedEnv.length > 0
            ? `Herdar variáveis de ambiente: ${cmd.allowedEnv.join(", ")}`
            : null,
        ].filter((value): value is string => Boolean(value)),
      }
    }
    if (cmd.executor === "sandbox") {
      return {
        summary: "Autorização de comando do sandbox (shell isolado)",
        detailLines: [
          "Executar qualquer comando dentro do sandbox bwrap (sem rede)",
          cmd.workingDirectory
            ? `Diretório de trabalho: ${cmd.workingDirectory}`
            : null,
          cmd.allowedEnv && cmd.allowedEnv.length > 0
            ? `Herdar variáveis de ambiente: ${cmd.allowedEnv.join(", ")}`
            : null,
        ].filter((value): value is string => Boolean(value)),
      }
    }
    return {
      summary:
        cmd.commandMatchType === "exact"
          ? `Autorização de comando exato (${cmd.executor})`
          : cmd.commandMatchType === "prefix"
            ? `Autorização de prefixo de comando (${cmd.executor})`
            : `Acesso ao terminal de linha de comando (${cmd.executor})`,
      detailLines: [
        cmd.commandText || cmd.executor,
        cmd.workingDirectory
          ? `Diretório de trabalho: ${cmd.workingDirectory}`
          : null,
      ].filter((value): value is string => Boolean(value)),
    }
  }

  return {
    summary:
      scope.cua?.access === "write"
        ? "Permissão de controle de entrada no desktop"
        : "Permissão de observação do desktop",
    detailLines: ["Computer Use / CUA"],
  }
}

function describeRuntimeAuthorizationRequestedAction(
  action: RuntimeAuthorizationRequestedAction
) {
  const describedScope = describeRuntimeAuthorizationSpec(action)
  return {
    summary: action.summary,
    detailLines: action.detail
      ? [action.detail, ...describedScope.detailLines]
      : describedScope.detailLines,
  }
}

function isFieldComplete(
  question: TaskInputQuestionSummary,
  draft: DraftQuestionAnswer
) {
  const textValue = draft.text.trim()
  const otherValue = draft.otherText.trim()
  const selectedCount = draft.selectedOptionIds.length

  if (question.type === "text") {
    return question.required ? textValue.length > 0 : true
  }

  const hasOption = selectedCount > 0
  const hasOther = question.allowOther ? otherValue.length > 0 : false
  const answered = hasOption || hasOther

  if (!question.required && !answered) {
    return true
  }

  if (!answered) {
    return false
  }

  if (
    question.type === "multi_select" &&
    typeof question.minSelections === "number" &&
    selectedCount > 0 &&
    selectedCount < question.minSelections
  ) {
    return false
  }

  return true
}

function buildAnswersPayload(
  questions: TaskInputQuestionSummary[],
  draftAnswers: Record<string, DraftQuestionAnswer>
): TaskResolutionDraftPayload {
  return {
    answers: questions.map((question) => {
      const draft = draftAnswers[question.id] || EMPTY_DRAFT
      return {
        questionId: question.id,
        selectedOptionIds:
          draft.selectedOptionIds.length > 0
            ? draft.selectedOptionIds
            : undefined,
        otherText: draft.otherText.trim() || undefined,
        text: draft.text.trim() || undefined,
      }
    }),
  }
}

function withTaskCommandMetadata(
  task: TaskSummary,
  payload: TaskResolutionDraftPayload
): ChatTaskResolveInput {
  return {
    ...payload,
    commandId:
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `task-${Date.now().toString(36)}-${Math.random()
            .toString(16)
            .slice(2)}`,
    baseRevision: task.revision,
  }
}

function FieldOptionButton({
  selected,
  label,
  description,
  preview,
  disabled,
  onPress,
}: {
  selected: boolean
  label: string
  description?: string
  preview?: string
  disabled?: boolean
  onPress: () => void
}) {
  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.optionCard,
        selected && styles.optionCardSelected,
        pressed && !disabled && styles.optionCardPressed,
        disabled && styles.optionCardDisabled,
      ]}
    >
      <View style={styles.optionCardIcon}>
        {selected ? (
          <Feather name="check-circle" size={18} color={theme.colors.primary} />
        ) : (
          <View style={styles.optionCardDot} />
        )}
      </View>
      <View style={styles.optionCardBody}>
        <Text style={styles.optionCardTitle}>{label}</Text>
        {description ? (
          <Text style={styles.optionCardDescription}>{description}</Text>
        ) : null}
        {preview ? (
          <Text style={styles.optionCardPreview}>{preview}</Text>
        ) : null}
      </View>
    </Pressable>
  )
}

function ReadOnlyUserInputQuestion({
  question,
  index,
}: {
  question: TaskInputQuestionSummary
  index: number
}) {
  const answer = question.answer
  const selectedOptionIds = new Set(answer?.selectedOptionIds || [])
  const fallbackSelectionSummary =
    (!question.options || question.options.length === 0) &&
    answer?.selectedOptionLabels?.length
      ? answer.selectedOptionLabels.join(", ")
      : ""
  const hasVisibleAnswer =
    selectedOptionIds.size > 0 ||
    Boolean(fallbackSelectionSummary) ||
    Boolean(answer?.otherText?.trim()) ||
    Boolean(answer?.text?.trim())

  return (
    <View style={styles.summarySection}>
      <Text style={styles.summaryIndex}>{`Questão ${index + 1}`}</Text>
      <Text style={styles.summaryTitle}>{question.prompt}</Text>
      {question.description ? (
        <Text style={styles.summaryDescription}>{question.description}</Text>
      ) : null}

      {question.type === "text" ? (
        <Text style={styles.summaryAnswer}>
          {answer?.text || "Sem respostas ainda"}
        </Text>
      ) : (
        <>
          {(question.options || []).length ? (
            <View style={styles.optionList}>
              {(question.options || []).map((option) => (
                <FieldOptionButton
                  key={option.id}
                  selected={selectedOptionIds.has(option.id)}
                  label={option.label}
                  description={option.description}
                  preview={option.preview}
                  disabled
                  onPress={() => {}}
                />
              ))}
            </View>
          ) : null}

          {fallbackSelectionSummary ? (
            <View style={styles.otherAnswerWrap}>
              <Text style={styles.otherAnswerLabel}>Resposta selecionada</Text>
              <Text style={styles.summaryAnswer}>
                {fallbackSelectionSummary}
              </Text>
            </View>
          ) : null}

          {answer?.otherText ? (
            <View style={styles.otherAnswerWrap}>
              <Text style={styles.otherAnswerLabel}>Outros</Text>
              <Text style={styles.summaryAnswer}>{answer.otherText}</Text>
            </View>
          ) : null}

          {answer?.text ? (
            <View style={styles.otherAnswerWrap}>
              <Text style={styles.otherAnswerLabel}>
                Observações adicionais
              </Text>
              <Text style={styles.summaryAnswer}>{answer.text}</Text>
            </View>
          ) : null}

          {!hasVisibleAnswer ? (
            <Text style={styles.summaryAnswer}>Sem respostas ainda</Text>
          ) : null}
        </>
      )}
    </View>
  )
}

function DeviceGrantSpecSection({
  eyebrow,
  summary,
  detailLines,
}: {
  eyebrow: string
  summary: string
  detailLines: string[]
}) {
  return (
    <View style={styles.summarySection}>
      <Text style={styles.summaryIndex}>{eyebrow}</Text>
      <Text style={styles.summaryTitle}>{summary}</Text>
      {detailLines.map((line, index) => (
        <Text key={`${eyebrow}-${index}`} style={styles.summaryAnswer}>
          {line}
        </Text>
      ))}
    </View>
  )
}

export function ChatTaskCard({
  task,
  onResolveTask,
}: {
  task: TaskSummary
  onResolveTask?: (
    taskId: string,
    input: ChatTaskResolveInput
  ) => Promise<TaskSummary>
}) {
  const insets = useSafeAreaInsets()
  const [open, setOpen] = useState(false)
  const [currentIndex, setCurrentIndex] = useState(0)
  const [draftAnswers, setDraftAnswers] = useState<
    Record<string, DraftQuestionAnswer>
  >(() => buildDraftQuestionAnswers(task))
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [resolutionNoteDraft, setResolutionNoteDraft] = useState("")
  const [selectedRuntimeGrantOptionId, setSelectedRuntimeGrantOptionId] =
    useState<string | null>(
      task.runtimeAuthorization?.grantOptions[0]?.id || null
    )
  const draftAnswersRef = useRef(draftAnswers)
  const questionCardOffset = useRef(new Animated.Value(0)).current
  const userInput = task.userInput

  const viewerCanResolve = task.viewerCanResolve === true
  const taskIsOpen = isTaskOpen(task)
  const canResolveUserInput =
    task.kind === TASK_REQUEST_KIND.USER_INPUT &&
    Boolean(onResolveTask) &&
    viewerCanResolve &&
    taskIsOpen
  const canResolvePlanApproval =
    task.kind === TASK_REQUEST_KIND.PLAN_APPROVAL &&
    Boolean(onResolveTask) &&
    viewerCanResolve &&
    taskIsOpen
  const canResolveRuntimeAuthorization =
    task.kind === TASK_REQUEST_KIND.RUNTIME_AUTHORIZATION &&
    Boolean(onResolveTask) &&
    viewerCanResolve &&
    taskIsOpen
  const canResolve =
    canResolveUserInput ||
    canResolvePlanApproval ||
    canResolveRuntimeAuthorization
  const statusMeta = getStatusMeta(getTaskDisplayState(task))

  useEffect(() => {
    const nextDraftAnswers = buildDraftQuestionAnswers(task)
    draftAnswersRef.current = nextDraftAnswers
    setDraftAnswers(nextDraftAnswers)
    setCurrentIndex(0)
    setSubmitting(false)
    setSubmitError(null)
    setResolutionNoteDraft("")
    setSelectedRuntimeGrantOptionId(
      task.runtimeAuthorization?.grantOptions[0]?.id || null
    )
  }, [task.id, task.revision, task.lifecycleStatus, task.outcome])

  useEffect(() => {
    if (!open || !canResolve) {
      questionCardOffset.setValue(0)
      return
    }

    questionCardOffset.setValue(26)
    Animated.spring(questionCardOffset, {
      toValue: 0,
      useNativeDriver: true,
      speed: 18,
      bounciness: 6,
    }).start()
  }, [canResolve, currentIndex, open, questionCardOffset])

  const answerSummary = useMemo(() => summarizeTaskAnswers(task), [task])

  const currentField = userInput?.questions[currentIndex] ?? null
  const currentDraft = currentField
    ? draftAnswers[currentField.id] || EMPTY_DRAFT
    : EMPTY_DRAFT
  const questionCardOpacity = questionCardOffset.interpolate({
    inputRange: [0, 26],
    outputRange: [1, 0],
  })

  function applyDraftAnswer(
    questionId: string,
    updater: (draft: DraftQuestionAnswer) => DraftQuestionAnswer
  ) {
    const nextAnswers = {
      ...draftAnswersRef.current,
      [questionId]: updater(draftAnswersRef.current[questionId] || EMPTY_DRAFT),
    }

    draftAnswersRef.current = nextAnswers
    setDraftAnswers(nextAnswers)
    return nextAnswers
  }

  async function submitAnswers(
    answers: Record<string, DraftQuestionAnswer> = draftAnswersRef.current
  ) {
    if (!userInput || !onResolveTask || !canResolveUserInput) {
      return
    }

    setSubmitting(true)
    setSubmitError(null)
    try {
      await onResolveTask(
        task.id,
        withTaskCommandMetadata(
          task,
          buildAnswersPayload(userInput.questions, answers)
        )
      )
      setOpen(false)
    } catch (error) {
      setSubmitError(
        error instanceof Error
          ? error.message
          : "Falha ao enviar o resultado da resposta."
      )
    } finally {
      setSubmitting(false)
    }
  }

  async function submitTaskResolution(
    payload: TaskResolutionDraftPayload,
    fallbackErrorMessage: string
  ) {
    if (!onResolveTask) {
      return
    }

    setSubmitting(true)
    setSubmitError(null)
    try {
      await onResolveTask(task.id, withTaskCommandMetadata(task, payload))
      setOpen(false)
    } catch (error) {
      setSubmitError(
        error instanceof Error ? error.message : fallbackErrorMessage
      )
    } finally {
      setSubmitting(false)
    }
  }

  function goToNextQuestion(
    answers: Record<string, DraftQuestionAnswer> = draftAnswersRef.current
  ) {
    if (!userInput || !currentField) {
      return
    }

    if (
      !isFieldComplete(currentField, answers[currentField.id] || EMPTY_DRAFT)
    ) {
      return
    }

    if (currentIndex >= userInput.questions.length - 1) {
      void submitAnswers(answers)
      return
    }

    setCurrentIndex((value) =>
      Math.min(value + 1, userInput.questions.length - 1)
    )
  }

  function handleSelectOption(
    field: TaskInputQuestionSummary,
    optionId: string
  ) {
    if (!canResolveUserInput || submitting) {
      return
    }

    const nextAnswers = applyDraftAnswer(field.id, (draft) => {
      if (field.type === "single_select") {
        return {
          ...draft,
          selectedOptionIds: [optionId],
          otherText: "",
        }
      }

      const hasOption = draft.selectedOptionIds.includes(optionId)
      if (hasOption) {
        return {
          ...draft,
          selectedOptionIds: draft.selectedOptionIds.filter(
            (id) => id !== optionId
          ),
        }
      }

      if (
        typeof field.maxSelections === "number" &&
        draft.selectedOptionIds.length >= field.maxSelections
      ) {
        return draft
      }

      return {
        ...draft,
        selectedOptionIds: [...draft.selectedOptionIds, optionId],
      }
    })

    if (field.type === "single_select" && !field.allowOther) {
      goToNextQuestion(nextAnswers)
    }
  }

  const kindMeta =
    task.kind === TASK_REQUEST_KIND.USER_INPUT
      ? {
          label: "Formulário",
          icon: "help-circle" as const,
        }
      : task.kind === TASK_REQUEST_KIND.PLAN_APPROVAL
        ? {
            label: "Aprovação de plano",
            icon: "git-branch" as const,
          }
        : {
            label: "Autorização",
            icon: "shield" as const,
          }

  const cardTitle =
    task.kind === TASK_REQUEST_KIND.USER_INPUT
      ? task.userInput?.title || "Formulário"
      : task.kind === TASK_REQUEST_KIND.PLAN_APPROVAL
        ? task.planApproval?.title || "Aprovação de plano"
        : task.runtimeAuthorization
          ? `Autorizar ${task.runtimeAuthorization.runtimeToolStableKey}`
          : "Solicitação de autorização"

  const cardDescription =
    task.kind === TASK_REQUEST_KIND.USER_INPUT
      ? task.userInput?.instructions
      : task.kind === TASK_REQUEST_KIND.PLAN_APPROVAL
        ? task.planApproval?.summary
        : task.runtimeAuthorization?.reason

  const cardSummary =
    task.kind === TASK_REQUEST_KIND.USER_INPUT
      ? answerSummary
      : task.kind === TASK_REQUEST_KIND.PLAN_APPROVAL
        ? task.resolutionNote
        : task.runtimeAuthorization?.approvedGrant
          ? "Escopo de autorização gerado"
          : task.runtimeAuthorization?.exposureDisplayName

  return (
    <View style={styles.eventWrap}>
      <Pressable
        accessibilityRole="button"
        onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
      >
        <View style={styles.cardHeader}>
          <View style={styles.kindBadge}>
            <Feather
              name={kindMeta.icon}
              size={14}
              color={theme.colors.primary}
            />
            <Text style={styles.kindBadgeText}>{kindMeta.label}</Text>
          </View>
          <View
            style={[
              styles.statusBadge,
              {
                backgroundColor: statusMeta.backgroundColor,
                borderColor: statusMeta.borderColor,
              },
            ]}
          >
            <Feather
              name={statusMeta.icon}
              size={12}
              color={statusMeta.color}
            />
            <Text style={[styles.statusBadgeText, { color: statusMeta.color }]}>
              {statusMeta.label}
            </Text>
          </View>
        </View>

        <Text style={styles.cardTitle}>{cardTitle}</Text>
        {cardDescription ? (
          <Text style={styles.cardDescription}>{cardDescription}</Text>
        ) : null}
        {cardSummary ? (
          <Text numberOfLines={2} style={styles.cardSummary}>
            {cardSummary}
          </Text>
        ) : null}

        <View style={styles.cardFooter}>
          <Text style={styles.cardFooterText}>
            {getStatusNote(task, viewerCanResolve, canResolve)}
          </Text>
          <Feather
            name="chevron-up"
            size={16}
            color={theme.colors.textMuted}
            style={styles.cardFooterIcon}
          />
        </View>
      </Pressable>

      <Modal
        visible={open}
        transparent
        animationType="slide"
        onRequestClose={() => setOpen(false)}
      >
        <KeyboardAvoidingView
          style={styles.sheetOverlay}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setOpen(false)}
          />

          <View
            style={[
              styles.sheet,
              {
                paddingBottom: Math.max(insets.bottom, 12),
              },
            ]}
          >
            <View style={styles.sheetHandle} />
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetEyebrow}>
                {canResolveUserInput && currentField && userInput
                  ? `Pergunta ${currentIndex + 1} de ${userInput.questions.length}`
                  : statusMeta.label}
              </Text>
              <Text style={styles.sheetTitle}>{cardTitle}</Text>
              {cardDescription ? (
                <Text style={styles.sheetDescription}>{cardDescription}</Text>
              ) : null}
            </View>

            {canResolveUserInput && currentField && userInput ? (
              <>
                <ScrollView
                  style={styles.sheetScroll}
                  contentContainerStyle={styles.sheetScrollContent}
                  keyboardShouldPersistTaps="handled"
                >
                  <Animated.View
                    style={[
                      styles.questionCard,
                      {
                        opacity: questionCardOpacity,
                        transform: [{ translateX: questionCardOffset }],
                      },
                    ]}
                  >
                    <View style={styles.questionTopMeta}>
                      <Text style={styles.questionHeader}>
                        {currentField.header}
                      </Text>
                      {currentField.required ? (
                        <Text style={styles.questionRequired}>Obrigatório</Text>
                      ) : null}
                    </View>
                    <Text style={styles.questionTitle}>
                      {currentField.prompt}
                    </Text>
                    {currentField.description ? (
                      <Text style={styles.questionDescription}>
                        {currentField.description}
                      </Text>
                    ) : null}

                    {currentField.type === "text" ? (
                      <TextInput
                        multiline={!currentField.secret}
                        secureTextEntry={Boolean(currentField.secret)}
                        value={currentDraft.text}
                        onChangeText={(value) => {
                          applyDraftAnswer(currentField.id, (draft) => ({
                            ...draft,
                            text: value,
                          }))
                        }}
                        placeholder={
                          currentField.placeholder || "Insira o conteúdo"
                        }
                        placeholderTextColor={theme.colors.textSoft}
                        style={[
                          styles.textAnswerInput,
                          currentField.secret && styles.secretAnswerInput,
                        ]}
                        editable={!submitting}
                      />
                    ) : (
                      <View style={styles.optionList}>
                        {(currentField.options || []).map((option) => (
                          <FieldOptionButton
                            key={option.id}
                            selected={currentDraft.selectedOptionIds.includes(
                              option.id
                            )}
                            label={option.label}
                            description={option.description}
                            preview={option.preview}
                            disabled={submitting}
                            onPress={() =>
                              handleSelectOption(currentField, option.id)
                            }
                          />
                        ))}
                      </View>
                    )}

                    {currentField.allowOther ? (
                      <View style={styles.otherAnswerWrap}>
                        <Text style={styles.otherAnswerLabel}>Outros</Text>
                        <TextInput
                          multiline
                          value={currentDraft.otherText}
                          onChangeText={(value) => {
                            applyDraftAnswer(currentField.id, (draft) => ({
                              ...draft,
                              otherText: value,
                              selectedOptionIds:
                                currentField.type === "single_select" &&
                                value.trim().length > 0
                                  ? []
                                  : draft.selectedOptionIds,
                            }))
                          }}
                          placeholder="Complete your answer"
                          placeholderTextColor={theme.colors.textSoft}
                          style={styles.otherAnswerInput}
                          editable={!submitting}
                        />
                      </View>
                    ) : null}
                  </Animated.View>

                  {submitError ? (
                    <View style={styles.errorCard}>
                      <Feather
                        name="alert-circle"
                        size={16}
                        color={theme.colors.danger}
                      />
                      <Text style={styles.errorText}>{submitError}</Text>
                    </View>
                  ) : null}
                </ScrollView>

                <View style={styles.sheetActions}>
                  <Button
                    label={currentIndex > 0 ? "Previous question" : "Close"}
                    variant="secondary"
                    onPress={() => {
                      if (currentIndex > 0) {
                        setCurrentIndex((value) => Math.max(0, value - 1))
                        return
                      }
                      setOpen(false)
                    }}
                    style={styles.actionButton}
                  />
                  <Button
                    label={
                      submitting
                        ? "Enviando..."
                        : currentIndex >= userInput.questions.length - 1
                          ? "Submit answer"
                          : "Next question"
                    }
                    onPress={() => goToNextQuestion()}
                    disabled={
                      submitting || !isFieldComplete(currentField, currentDraft)
                    }
                    style={styles.actionButton}
                  />
                </View>
              </>
            ) : (
              <>
                <ScrollView
                  style={styles.sheetScroll}
                  contentContainerStyle={styles.sheetScrollContent}
                >
                  {task.kind === TASK_REQUEST_KIND.USER_INPUT ? (
                    (userInput?.questions || []).map((question, index) => {
                      return (
                        <ReadOnlyUserInputQuestion
                          key={question.id}
                          question={question}
                          index={index}
                        />
                      )
                    })
                  ) : task.kind === TASK_REQUEST_KIND.PLAN_APPROVAL ? (
                    <>
                      <View style={styles.summarySection}>
                        <Text style={styles.summaryIndex}>Plan content</Text>
                        {task.planApproval?.planMarkdown ? (
                          <View style={styles.summaryMarkdownWrap}>
                            <ChatMarkdown
                              markdown={task.planApproval.planMarkdown}
                              mine={false}
                            />
                          </View>
                        ) : (
                          <Text style={styles.summaryAnswer}>
                            No plan content yet
                          </Text>
                        )}
                      </View>
                      {(task.planApproval?.checklist || []).map(
                        (step, index) => (
                          <View
                            key={`${step.step}-${index}`}
                            style={styles.summarySection}
                          >
                            <Text
                              style={styles.summaryIndex}
                            >{`Check item ${index + 1}`}</Text>
                            <Text style={styles.summaryTitle}>{step.step}</Text>
                            <Text style={styles.summaryAnswer}>
                              {step.status}
                            </Text>
                          </View>
                        )
                      )}
                      {task.resolutionNote ? (
                        <View style={styles.summarySection}>
                          <Text style={styles.summaryIndex}>Remarks</Text>
                          <Text style={styles.summaryAnswer}>
                            {task.resolutionNote}
                          </Text>
                        </View>
                      ) : null}
                      {canResolvePlanApproval ? (
                        <View style={styles.summarySection}>
                          <Text style={styles.summaryIndex}>
                            Approval remarks
                          </Text>
                          <TextInput
                            multiline
                            value={resolutionNoteDraft}
                            onChangeText={setResolutionNoteDraft}
                            placeholder="Optional: fill in approval comments or modification suggestions"
                            placeholderTextColor={theme.colors.textSoft}
                            style={styles.otherAnswerInput}
                            editable={!submitting}
                          />
                        </View>
                      ) : null}
                    </>
                  ) : (
                    <>
                      <View style={styles.summarySection}>
                        <Text style={styles.summaryIndex}>Device</Text>
                        <Text style={styles.summaryTitle}>
                          {task.runtimeAuthorization?.runtimeDisplayName ||
                            "Dispositivo"}
                        </Text>
                        <Text style={styles.summaryDescription}>
                          {task.runtimeAuthorization?.reason ||
                            "Waiting for authorization"}
                        </Text>
                      </View>
                      <View style={styles.summarySection}>
                        <Text style={styles.summaryIndex}>
                          Exposed capabilities
                        </Text>
                        <Text style={styles.summaryAnswer}>
                          {task.runtimeAuthorization?.exposureDisplayName ||
                            "Not provided"}
                        </Text>
                      </View>
                      {task.runtimeAuthorization?.requestedAction ? (
                        <DeviceGrantSpecSection
                          eyebrow="Requested operation"
                          summary={
                            describeRuntimeAuthorizationRequestedAction(
                              task.runtimeAuthorization.requestedAction
                            ).summary
                          }
                          detailLines={
                            describeRuntimeAuthorizationRequestedAction(
                              task.runtimeAuthorization.requestedAction
                            ).detailLines
                          }
                        />
                      ) : null}
                      {(task.runtimeAuthorization?.grantOptions || []).map(
                        (option) => (
                          <FieldOptionButton
                            key={option.id}
                            selected={
                              selectedRuntimeGrantOptionId === option.id
                            }
                            label={option.summary}
                            description={option.detail}
                            disabled={
                              !canResolveRuntimeAuthorization || submitting
                            }
                            onPress={() =>
                              setSelectedRuntimeGrantOptionId(option.id)
                            }
                          />
                        )
                      )}
                      {(task.runtimeAuthorization?.availablePresets || [])
                        .length ? (
                        <View style={styles.summarySection}>
                          <Text style={styles.summaryIndex}>
                            Authorization scope
                          </Text>
                          <Text style={styles.summaryAnswer}>
                            {(task.runtimeAuthorization?.availablePresets || [])
                              .map((preset) =>
                                formatRuntimeAuthorizationPresetLabel(preset)
                              )
                              .join(" / ")}
                          </Text>
                        </View>
                      ) : null}
                      {task.runtimeAuthorization?.approvedPreset ? (
                        <View style={styles.summarySection}>
                          <Text style={styles.summaryIndex}>
                            Approved scope
                          </Text>
                          <Text style={styles.summaryAnswer}>
                            {formatRuntimeAuthorizationPresetLabel(
                              task.runtimeAuthorization.approvedPreset
                            )}
                          </Text>
                        </View>
                      ) : null}
                      {task.runtimeAuthorization?.approvedGrant ? (
                        <>
                          <DeviceGrantSpecSection
                            eyebrow="Approved authorization"
                            summary={
                              describeRuntimeAuthorizationSpec(
                                task.runtimeAuthorization.approvedGrant
                              ).summary
                            }
                            detailLines={[
                              ...describeRuntimeAuthorizationSpec(
                                task.runtimeAuthorization.approvedGrant
                              ).detailLines,
                              `scope: ${task.runtimeAuthorization.approvedGrant.scope}`,
                              `retention: ${task.runtimeAuthorization.approvedGrant.retention}`,
                            ]}
                          />
                        </>
                      ) : null}
                      {task.resolutionNote ? (
                        <View style={styles.summarySection}>
                          <Text style={styles.summaryIndex}>Remarks</Text>
                          <Text style={styles.summaryAnswer}>
                            {task.resolutionNote}
                          </Text>
                        </View>
                      ) : null}
                      {canResolveRuntimeAuthorization ? (
                        <View style={styles.summarySection}>
                          <Text style={styles.summaryIndex}>
                            Approval remarks
                          </Text>
                          <TextInput
                            multiline
                            value={resolutionNoteDraft}
                            onChangeText={setResolutionNoteDraft}
                            placeholder="Optional: fill in authorization description"
                            placeholderTextColor={theme.colors.textSoft}
                            style={styles.otherAnswerInput}
                            editable={!submitting}
                          />
                        </View>
                      ) : null}
                    </>
                  )}
                  {submitError ? (
                    <View style={styles.errorCard}>
                      <Text style={styles.errorText}>{submitError}</Text>
                    </View>
                  ) : null}
                </ScrollView>

                <View style={styles.sheetActions}>
                  {canResolvePlanApproval ? (
                    <>
                      <Button
                        label={
                          submitting
                            ? "Em processamento..."
                            : "Required modification"
                        }
                        variant="secondary"
                        onPress={() =>
                          void submitTaskResolution(
                            {
                              decision: "revise",
                              note: resolutionNoteDraft.trim() || undefined,
                            },
                            "Falha ao enviar o resultado da aprovação."
                          )
                        }
                        style={styles.actionButton}
                        disabled={submitting}
                      />
                      <Button
                        label={
                          submitting ? "Em processamento..." : "Approve plan"
                        }
                        onPress={() =>
                          void submitTaskResolution(
                            {
                              decision: "approve",
                              note: resolutionNoteDraft.trim() || undefined,
                            },
                            "Falha ao enviar o resultado da aprovação."
                          )
                        }
                        style={styles.actionButton}
                        disabled={submitting}
                      />
                    </>
                  ) : canResolveRuntimeAuthorization ? (
                    <View style={styles.multiActionWrap}>
                      {(task.runtimeAuthorization?.availablePresets || []).map(
                        (preset) => (
                          <Button
                            key={preset}
                            label={
                              submitting
                                ? "Em processamento..."
                                : formatRuntimeAuthorizationPresetLabel(preset)
                            }
                            onPress={() =>
                              selectedRuntimeGrantOptionId
                                ? void submitTaskResolution(
                                    {
                                      decision: "approve",
                                      preset,
                                      selectedGrantOptionId:
                                        selectedRuntimeGrantOptionId,
                                      note:
                                        resolutionNoteDraft.trim() || undefined,
                                    },
                                    "Falha ao enviar o resultado da autorização."
                                  )
                                : undefined
                            }
                            style={styles.singleActionButton}
                            disabled={
                              submitting || !selectedRuntimeGrantOptionId
                            }
                          />
                        )
                      )}
                      <Button
                        label={submitting ? "Em processamento..." : "Rejeitar"}
                        variant="secondary"
                        onPress={() =>
                          void submitTaskResolution(
                            {
                              decision: "reject",
                              note: resolutionNoteDraft.trim() || undefined,
                            },
                            "Falha ao enviar o resultado da autorização."
                          )
                        }
                        style={styles.singleActionButton}
                        disabled={submitting}
                      />
                    </View>
                  ) : (
                    <Button
                      label="Close"
                      variant="secondary"
                      onPress={() => setOpen(false)}
                      style={styles.singleActionButton}
                    />
                  )}
                </View>
              </>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  )
}

const styles = StyleSheet.create({
  eventWrap: {
    alignItems: "center",
    paddingVertical: 4,
  },
  card: {
    width: "92%",
    maxWidth: 360,
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 16,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    gap: 10,
  },
  cardPressed: {
    opacity: 0.92,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  kindBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: theme.radii.pill,
    backgroundColor: theme.colors.primarySoft,
  },
  kindBadgeText: {
    fontSize: 12,
    fontWeight: "700",
    color: theme.colors.primary,
  },
  statusBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: theme.radii.pill,
    borderWidth: 1,
  },
  statusBadgeText: {
    fontSize: 12,
    fontWeight: "700",
  },
  cardTitle: {
    fontSize: 16,
    lineHeight: 23,
    fontWeight: "800",
    color: theme.colors.text,
  },
  cardDescription: {
    fontSize: 13,
    lineHeight: 20,
    color: theme.colors.textMuted,
  },
  cardSummary: {
    fontSize: 12,
    lineHeight: 18,
    color: theme.colors.text,
    backgroundColor: theme.colors.backgroundAlt,
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  cardFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    marginTop: 2,
  },
  cardFooterText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 18,
    color: theme.colors.textSoft,
  },
  cardFooterIcon: {
    transform: [{ rotate: "180deg" }],
  },
  sheetOverlay: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: theme.colors.overlay,
  },
  sheet: {
    maxHeight: "82%",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    backgroundColor: theme.colors.background,
    paddingHorizontal: 18,
    paddingTop: 10,
    gap: 14,
  },
  sheetHandle: {
    alignSelf: "center",
    width: 42,
    height: 5,
    borderRadius: 999,
    backgroundColor: theme.colors.borderStrong,
  },
  sheetHeader: {
    gap: 6,
  },
  sheetEyebrow: {
    fontSize: 12,
    fontWeight: "700",
    color: theme.colors.primary,
  },
  sheetTitle: {
    fontSize: 20,
    lineHeight: 28,
    fontWeight: "800",
    color: theme.colors.text,
  },
  sheetDescription: {
    fontSize: 14,
    lineHeight: 22,
    color: theme.colors.textMuted,
  },
  sheetScroll: {
    maxHeight: 420,
  },
  sheetScrollContent: {
    gap: 12,
    paddingBottom: 4,
  },
  questionCard: {
    paddingTop: 2,
    gap: 12,
  },
  questionTopMeta: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  questionHeader: {
    fontSize: 12,
    lineHeight: 18,
    fontWeight: "700",
    color: theme.colors.primary,
  },
  questionTitle: {
    fontSize: 18,
    lineHeight: 26,
    fontWeight: "800",
    color: theme.colors.text,
  },
  questionDescription: {
    fontSize: 14,
    lineHeight: 22,
    color: theme.colors.textMuted,
  },
  questionRequired: {
    alignSelf: "flex-start",
    fontSize: 11,
    fontWeight: "700",
    color: theme.colors.textSoft,
    backgroundColor: theme.colors.backgroundAlt,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: theme.radii.pill,
  },
  optionList: {
    gap: 10,
  },
  optionCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.background,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  optionCardSelected: {
    borderColor: "rgba(37, 99, 235, 0.22)",
    backgroundColor: theme.colors.primarySoft,
  },
  optionCardPressed: {
    opacity: 0.88,
  },
  optionCardDisabled: {
    opacity: 0.7,
  },
  optionCardIcon: {
    width: 20,
    alignItems: "center",
    paddingTop: 1,
  },
  optionCardDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginTop: 5,
    backgroundColor: theme.colors.textSoft,
  },
  optionCardBody: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  optionCardTitle: {
    fontSize: 15,
    lineHeight: 21,
    fontWeight: "700",
    color: theme.colors.text,
  },
  optionCardDescription: {
    fontSize: 13,
    lineHeight: 19,
    color: theme.colors.textMuted,
  },
  optionCardPreview: {
    marginTop: 4,
    fontSize: 12,
    lineHeight: 18,
    color: theme.colors.textSoft,
  },
  textAnswerInput: {
    minHeight: 132,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.background,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    lineHeight: 22,
    color: theme.colors.text,
    textAlignVertical: "top",
  },
  secretAnswerInput: {
    minHeight: 54,
  },
  otherAnswerWrap: {
    gap: 8,
  },
  otherAnswerLabel: {
    fontSize: 13,
    fontWeight: "700",
    color: theme.colors.textMuted,
  },
  otherAnswerInput: {
    minHeight: 96,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.background,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    lineHeight: 22,
    color: theme.colors.text,
    textAlignVertical: "top",
  },
  errorCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    borderRadius: 16,
    backgroundColor: theme.colors.dangerSoft,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  errorText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
    color: theme.colors.danger,
  },
  sheetActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  actionButton: {
    flex: 1,
  },
  singleActionButton: {
    flex: 1,
  },
  multiActionWrap: {
    flex: 1,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  summarySection: {
    gap: 6,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  summaryIndex: {
    fontSize: 11,
    fontWeight: "700",
    color: theme.colors.primary,
  },
  summaryTitle: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "800",
    color: theme.colors.text,
  },
  summaryDescription: {
    fontSize: 13,
    lineHeight: 19,
    color: theme.colors.textMuted,
  },
  summaryAnswer: {
    fontSize: 14,
    lineHeight: 21,
    color: theme.colors.text,
    backgroundColor: theme.colors.backgroundAlt,
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  summaryMarkdownWrap: {
    borderRadius: 14,
    backgroundColor: theme.colors.backgroundAlt,
    paddingHorizontal: 10,
    paddingVertical: 9,
    overflow: "hidden",
  },
})
