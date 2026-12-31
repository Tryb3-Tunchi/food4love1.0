'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import toast from 'react-hot-toast'
import { ArrowRight, Lock, Mail, ShieldCheck, Sparkles } from 'lucide-react'
import { loginSchema, LoginInput } from '@/lib/validations'
import { createClient } from '@/lib/supabase/client'
import { getPostLoginRedirect } from '@/lib/auth/postLoginRedirect'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Brand } from '@/components/ui/Brand'

const LOGIN_CARDS = [
  {
    title: 'Saved chefs',
    copy: 'Keep your best matches close.',
    tone: 'bg-mint text-meadow',
  },
  {
    title: 'Fast booking',
    copy: 'Talk to cooks directly.',
    tone: 'bg-lilac text-ink',
  },
  {
    title: 'Verified profiles',
    copy: 'Trust built into the flow.',
    tone: 'bg-butter text-ink',
  },
]

export default function LoginPage() {
  // Shown after a password reset sends the person here (/login?reset=1). Read on the client
  // so the page itself stays static.
  const [passwordWasReset, setPasswordWasReset] = useState(false)
  useEffect(() => {
    setPasswordWasReset(
      new URLSearchParams(window.location.search).get('reset') === '1',
    )
  }, [])

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({ resolver: zodResolver(loginSchema) })

  const onSubmit = async (data: LoginInput) => {
    const sb = createClient()
    const loadingToast = toast.loading('Signing you in...')
    try {
      const { data: authData, error } = await sb.auth.signInWithPassword(data)
      if (error || !authData.user) {
        toast.error('Incorrect email or password. Try again.')
        return
      }
      try {
        const nextPath = await getPostLoginRedirect(
          sb,
          authData.user.id,
          new URLSearchParams(window.location.search).get('next'),
        )
        toast.success('Welcome back.')
        window.location.assign(nextPath)
      } catch {
        toast.error(
          'You are signed in, but we could not load your profile. Please try again.',
        )
      }
    } catch {
      toast.error('Could not sign in. Check your connection and try again.')
    } finally {
      toast.dismiss(loadingToast)
    }
  }

  return (
    <div className="theme-buyer f4l-auth-grid px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto grid min-h-[calc(100dvh-3rem)] max-w-7xl gap-6 lg:grid-cols-[0.94fr_1.06fr]">
        <div className="f4l-auth-spotlight hidden rounded-[2.75rem] p-10 text-white lg:flex lg:flex-col lg:justify-between">
          <div className="relative z-10">
            <Brand href="/" size="large" tone="dark" />

            <h1 className="mt-10 max-w-md font-heading text-5xl font-bold leading-[1.02] tracking-[-0.05em]">
              Good food still starts with a real cook.
            </h1>
            <p className="text-white/76 mt-5 max-w-md text-base leading-8">
              Sign in to keep discovering home chefs, saved favorites, and the
              warm meals already waiting in your flow.
            </p>
          </div>

          <div className="relative z-10 space-y-4">
            <div className="landing-marquee landing-marquee-left">
              {[...LOGIN_CARDS, ...LOGIN_CARDS].map((card, index) => (
                <div
                  key={`${card.title}-${index}`}
                  className={`min-w-[14rem] rounded-[1.8rem] ${card.tone} px-5 py-4 shadow-card`}
                >
                  <p className="text-sm font-semibold">{card.title}</p>
                  <p className="mt-2 text-sm opacity-80">{card.copy}</p>
                </div>
              ))}
            </div>

            <div className="border-white/14 rounded-[2rem] border bg-white/10 p-5 backdrop-blur-md">
              <div className="flex items-start gap-3">
                <div className="bg-white/16 flex h-11 w-11 items-center justify-center rounded-2xl">
                  <ShieldCheck className="h-5 w-5 text-white" />
                </div>
                <div>
                  <p className="text-sm font-semibold">
                    Buyer-led color system
                  </p>
                  <p className="text-white/74 mt-2 text-sm leading-7">
                    The app keeps one pattern language, but buyers can lean
                    greener and softer while cooks stay warmer and stronger.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-center">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
            className="f4l-auth-panel w-full max-w-xl rounded-[2.5rem] p-6 sm:p-8 lg:p-10"
          >
            <Brand href="/" size="regular" className="mb-8 lg:hidden" />

            <div className="mb-8">
              <div className="inline-flex items-center gap-2 rounded-full bg-mint px-3 py-1.5 text-xs font-semibold text-meadow">
                <Sparkles className="h-3.5 w-3.5" />
                Your table is ready
              </div>
              <h2 className="mt-4 font-heading text-4xl font-bold tracking-[-0.04em] text-ink">
                Sign in to your account
              </h2>
              <p className="mt-3 text-body text-sm leading-7">
                No account yet?{' '}
                <Link
                  href="/signup"
                  className="font-semibold text-[color:var(--accent)] hover:underline"
                >
                  Create one here
                </Link>
              </p>
              <p className="mt-1 text-body text-sm leading-7">
                Want to cook and earn instead?{' '}
                <Link
                  href="/login/cook"
                  className="font-semibold text-[color:var(--accent)] hover:underline"
                >
                  Cook and earn
                </Link>
              </p>
            </div>

            {passwordWasReset && (
              <p
                role="status"
                className="mb-4 rounded-2xl bg-mint px-4 py-3 text-sm font-medium text-meadow"
              >
                Your password has been updated. Sign in with your new password.
              </p>
            )}

            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              <Input
                label="Email address"
                type="email"
                placeholder="you@example.com"
                leftIcon={<Mail className="h-4 w-4" />}
                error={errors.email?.message}
                {...register('email')}
              />
              <Input
                label="Password"
                type="password"
                placeholder="Enter your password"
                leftIcon={<Lock className="h-4 w-4" />}
                error={errors.password?.message}
                hint="Minimum 6 characters"
                {...register('password')}
              />
              <div className="-mt-1 text-right">
                <Link
                  href="/forgot-password"
                  className="inline-flex min-h-11 items-center text-sm font-semibold text-[color:var(--accent)] hover:underline"
                >
                  Forgot password?
                </Link>
              </div>

              <Button
                type="submit"
                size="lg"
                fullWidth
                loading={isSubmitting}
                rightIcon={
                  !isSubmitting ? <ArrowRight className="h-4 w-4" /> : undefined
                }
                className="mt-2"
              >
                Sign in
              </Button>
            </form>

            <div className="mt-6 border-t border-border pt-6">
              <p className="text-center text-xs text-muted">
                By signing in you agree to our{' '}
                <Link href="/terms" className="underline hover:text-ink">
                  Terms
                </Link>{' '}
                and{' '}
                <Link href="/privacy" className="underline hover:text-ink">
                  Privacy Policy
                </Link>
              </p>
            </div>
          </motion.div>
        </div>
      </div>
    </div>
  )
}
