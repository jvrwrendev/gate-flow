import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { KeyRound, Lock } from 'lucide-react'
import { clearSession } from '@/auth/session'
import { useToast } from '@/components/ui/Toast'
import { Button } from '@/components/ui/Button'
import { Card, CardContent } from '@/components/ui/Card'
import { Field, Input } from '@/components/ui/Field'
import { completePasswordReset, signOutSupabase } from '@/services/users'
import { isSupabaseConfigured, supabase } from '@/services/supabase'
import logo from '@/assets/logo.png'

const schema = z.object({
  password: z.string().min(8, 'Password must be at least 8 characters'),
  confirmPassword: z.string().min(8, 'Confirm your new password'),
}).refine(values => values.password === values.confirmPassword, {
  message: 'Passwords do not match',
  path: ['confirmPassword'],
})

type FormValues = z.infer<typeof schema>

export function ResetPassword() {
  const navigate = useNavigate()
  const { toast } = useToast()
  const [hasRecoverySession, setHasRecoverySession] = useState<boolean | null>(isSupabaseConfigured ? null : false)
  const [error, setError] = useState<string | null>(null)

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { password: '', confirmPassword: '' },
  })

  useEffect(() => {
    if (!supabase) return
    let active = true
    supabase.auth.getSession()
      .then(({ data }) => { if (active) setHasRecoverySession(Boolean(data.session)) })
      .catch(() => { if (active) setHasRecoverySession(false) })

    const { data: authData } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return
      if (event === 'PASSWORD_RECOVERY' || (event === 'SIGNED_IN' && session)) setHasRecoverySession(true)
      if (event === 'SIGNED_OUT') setHasRecoverySession(false)
    })
    return () => {
      active = false
      authData.subscription.unsubscribe()
    }
  }, [])

  const onSubmit = async (values: FormValues) => {
    setError(null)
    try {
      await completePasswordReset(values.password)
      await signOutSupabase()
      clearSession()
      toast('Password updated', 'success', 'Sign in with your new password.')
      navigate('/login', { replace: true })
    } catch (submitError: any) {
      const message = submitError?.message || 'Unable to update your password. Request a new reset link.'
      setError(message)
      toast('Password update failed', 'error', message)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10 sm:px-6">
      <div className="w-full max-w-[440px]">
        <div className="mb-8 text-center">
          <img src={logo} alt="GATEGUARD logo" className="mx-auto h-12 w-auto object-contain" />
          <p className="mt-4 text-sm font-medium tracking-wide text-slate-500">GATEGUARD Administration</p>
        </div>

        <Card className="border-slate-200 shadow-none">
          <CardContent className="p-6 sm:p-8">
            <div className="mb-7 text-center">
              <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-blue-50 text-blue-600">
                <KeyRound className="h-5 w-5" />
              </div>
              <h1 className="font-display text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">Set New Password</h1>
              <p className="mt-2 text-sm leading-6 text-slate-500">
                Enter a new password for your GATEGUARD account.
              </p>
            </div>

            {hasRecoverySession === false ? (
              <div className="space-y-4 text-center">
                <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-800">
                  {isSupabaseConfigured
                    ? 'This password reset link is invalid or has expired. Request a new reset link from the sign-in page.'
                    : 'Supabase authentication is not configured. Add SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY to client/web-client/.env.'}
                </p>
                <Button type="button" className="w-full" onClick={() => navigate('/login', { replace: true })}>
                  Back to Sign In
                </Button>
              </div>
            ) : hasRecoverySession === null ? (
              <p className="py-4 text-center text-sm text-slate-500">Verifying reset link...</p>
            ) : (
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5">
                {error && (
                  <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700">
                    {error}
                  </div>
                )}
                <Field label="New Password" error={form.formState.errors.password?.message} htmlFor="reset-password">
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <Input
                      {...form.register('password')}
                      id="reset-password"
                      type="password"
                      autoComplete="new-password"
                      placeholder="At least 8 characters"
                      className="h-11 pl-10 text-[15px]"
                    />
                  </div>
                </Field>
                <Field label="Confirm Password" error={form.formState.errors.confirmPassword?.message} htmlFor="reset-password-confirm">
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <Input
                      {...form.register('confirmPassword')}
                      id="reset-password-confirm"
                      type="password"
                      autoComplete="new-password"
                      placeholder="Re-enter your new password"
                      className="h-11 pl-10 text-[15px]"
                    />
                  </div>
                </Field>
                <Button type="submit" loading={form.formState.isSubmitting} className="h-11 w-full text-[15px]">
                  Update Password
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
