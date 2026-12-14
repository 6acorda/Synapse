"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { useForm, Controller } from "react-hook-form"
import { standardSchemaResolver } from "@hookform/resolvers/standard-schema"
import { z } from "zod"
import { Loader2 } from "lucide-react"

import { getAuthErrorMessage } from "@/lib/auth-errors"
import { normalizeRedirectTarget } from "@/lib/auth"
import { useAuthStore } from "@/stores/auth-store"
import { AuthShell } from "@/components/auth-shell"
import { FeishuSignInButton } from "@/components/feishu-sign-in-button"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldSeparator,
} from "@/components/ui/field"
import { EmailInput } from "@/components/ui/email-input"
import { Input } from "@/components/ui/input"
import { PasswordInput } from "@/components/ui/password-input"

const signupSchema = z
  .object({
    name: z.string().min(1, "Informe seu nome."),
    email: z.email("Informe um e-mail válido."),
    password: z.string().min(8, "A senha precisa ter pelo menos 8 caracteres."),
    confirmPassword: z.string().min(1, "Digite sua senha novamente."),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "As duas senhas inseridas não coincidem",
    path: ["confirmPassword"],
  })

type SignupFormValues = z.infer<typeof signupSchema>

export function SignupForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const redirect = normalizeRedirectTarget(searchParams.get("redirect"))
  const { register } = useAuthStore()
  const [submitError, setSubmitError] = useState("")

  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignupFormValues>({
    resolver: standardSchemaResolver(signupSchema),
    defaultValues: {
      name: "",
      email: "",
      password: "",
      confirmPassword: "",
    },
  })

  const onSubmit = handleSubmit(async (values) => {
    setSubmitError("")
    try {
      await register(values.email, values.password, values.name)
      router.push(redirect ?? "/welcome")
    } catch (err) {
      setSubmitError(getAuthErrorMessage(err, "Criar conta"))
    }
  })

  return (
    <AuthShell>
      <Card>
        <CardHeader className="text-center">
          <CardTitle className="text-xl">Criar conta</CardTitle>
          <CardDescription>Criar conta do Synapse</CardDescription>
        </CardHeader>
        <CardContent>
          <form method="post" onSubmit={onSubmit} noValidate>
            <FieldGroup>
              <Field>
                <FeishuSignInButton
                  actionLabel="Criar conta"
                  redirect={redirect}
                  disabled={isSubmitting}
                  onError={setSubmitError}
                />
              </Field>
              <FieldSeparator>Ou registrar com e-mail</FieldSeparator>
              <Field data-invalid={Boolean(errors.name) || undefined}>
                <FieldLabel htmlFor="name">Nome</FieldLabel>
                <Controller
                  control={control}
                  name="name"
                  render={({ field }) => (
                    <Input
                      {...field}
                      id="name"
                      type="text"
                      placeholder="Por exemplo, Ana Silva"
                      autoComplete="name"
                      autoFocus
                      aria-invalid={Boolean(errors.name) || undefined}
                    />
                  )}
                />
                <FieldError
                  errors={
                    errors.name ? [{ message: errors.name.message }] : undefined
                  }
                />
              </Field>
              <Field data-invalid={Boolean(errors.email) || undefined}>
                <FieldLabel htmlFor="email">E-mail</FieldLabel>
                <Controller
                  control={control}
                  name="email"
                  render={({ field }) => (
                    <EmailInput
                      {...field}
                      id="email"
                      placeholder="you@example.com"
                      autoComplete="email"
                      aria-invalid={Boolean(errors.email) || undefined}
                    />
                  )}
                />
                <FieldError
                  errors={
                    errors.email
                      ? [{ message: errors.email.message }]
                      : undefined
                  }
                />
              </Field>
              <Field>
                <Field className="grid grid-cols-2 gap-4">
                  <Field data-invalid={Boolean(errors.password) || undefined}>
                    <FieldLabel htmlFor="password">Senha</FieldLabel>
                    <Controller
                      control={control}
                      name="password"
                      render={({ field }) => (
                        <PasswordInput
                          {...field}
                          id="password"
                          autoComplete="new-password"
                          aria-invalid={Boolean(errors.password) || undefined}
                        />
                      )}
                    />
                  </Field>
                  <Field
                    data-invalid={Boolean(errors.confirmPassword) || undefined}
                  >
                    <FieldLabel htmlFor="confirm-password">
                      Confirmar senha
                    </FieldLabel>
                    <Controller
                      control={control}
                      name="confirmPassword"
                      render={({ field }) => (
                        <PasswordInput
                          {...field}
                          id="confirm-password"
                          autoComplete="new-password"
                          aria-invalid={
                            Boolean(errors.confirmPassword) || undefined
                          }
                        />
                      )}
                    />
                  </Field>
                </Field>
                <FieldError
                  errors={
                    errors.password
                      ? [{ message: errors.password.message }]
                      : errors.confirmPassword
                        ? [{ message: errors.confirmPassword.message }]
                        : submitError
                          ? [{ message: submitError }]
                          : undefined
                  }
                />
              </Field>
              <Field>
                <Button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="size-4 animate-spin" aria-hidden />
                      Criando a conta
                    </>
                  ) : (
                    "Criar conta"
                  )}
                </Button>
              </Field>
              <FieldDescription className="text-center">
                Já tem uma conta?{" "}
                <Link
                  href={
                    redirect
                      ? `/login?redirect=${encodeURIComponent(redirect)}`
                      : "/login"
                  }
                  className="underline-offset-2 hover:underline"
                >
                  Entrar
                </Link>
              </FieldDescription>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>
    </AuthShell>
  )
}
