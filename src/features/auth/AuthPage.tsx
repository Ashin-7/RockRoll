import { FormEvent, useEffect, useState } from 'react';
import { ActionBar, Button, Field, Input, SectionHeading } from '../../components/ui';
import { useI18n } from '../../i18n/I18nProvider';
import './AuthPage.css';
import {
  AuthStateChangeCallback,
  AuthSession,
  SupabaseCrudSmokeResult,
  getCurrentSession,
  onAuthStateChange,
  runSupabaseCrudSmokeTest,
  sendPasswordResetEmail,
  signInWithEmail,
  signInWithPassword,
  resendSignupConfirmation,
  signUpWithPassword,
  signOut,
  updatePassword,
} from './auth.service';

interface AuthPageProps {
  onAuthStateChange?: (callback: AuthStateChangeCallback) => () => void;
  onGetCurrentSession?: () => Promise<AuthSession | null>;
  onSignIn?: (email: string) => Promise<void>;
  onSignInWithPassword?: (email: string, password: string) => Promise<void>;
  onSignUpWithPassword?: (email: string, password: string) => Promise<AuthSession | null>;
  onResendSignupConfirmation?: (email: string) => Promise<void>;
  onSendPasswordResetEmail?: (email: string) => Promise<void>;
  onUpdatePassword?: (password: string) => Promise<void>;
  onRunSupabaseCrudSmokeTest?: () => Promise<unknown>;
  onSignOut?: () => Promise<void>;
  testLoginEmail?: string;
}

export function AuthPage({
  onAuthStateChange: subscribeToAuthState = onAuthStateChange,
  onGetCurrentSession = getCurrentSession,
  onSignIn = signInWithEmail,
  onSignInWithPassword = signInWithPassword,
  onSignUpWithPassword = signUpWithPassword,
  onResendSignupConfirmation = resendSignupConfirmation,
  onSendPasswordResetEmail = sendPasswordResetEmail,
  onUpdatePassword = updatePassword,
  onRunSupabaseCrudSmokeTest = runSupabaseCrudSmokeTest,
  onSignOut = signOut,
  testLoginEmail = import.meta.env.VITE_TEST_LOGIN_EMAIL,
}: AuthPageProps) {
  const { t } = useI18n();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [authMode, setAuthMode] = useState<'signIn' | 'signUp' | 'forgotPassword'>('signIn');
  const [showMagicLink, setShowMagicLink] = useState(false);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(false);
  const [session, setSession] = useState<AuthSession | null>(null);
  const [isLoadingSession, setIsLoadingSession] = useState(true);
  const [isSendingMagicLink, setIsSendingMagicLink] = useState(false);
  const [isSendingPasswordReset, setIsSendingPasswordReset] = useState(false);
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);
  const [isSubmittingPassword, setIsSubmittingPassword] = useState(false);
  const [isResendingConfirmation, setIsResendingConfirmation] = useState(false);
  const [isRunningSmokeTest, setIsRunningSmokeTest] = useState(false);
  const [smokeTestResult, setSmokeTestResult] = useState<SupabaseCrudSmokeResult | null>(null);
  const [pendingConfirmationEmail, setPendingConfirmationEmail] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let isMounted = true;

    async function loadSession() {
      try {
        const currentSession = await onGetCurrentSession();
        if (isMounted) {
          setSession(currentSession);
        }
      } catch (caughtError) {
        if (isMounted) {
          setError(caughtError instanceof Error ? caughtError.message : t('auth.errorFallback'));
        }
      } finally {
        if (isMounted) {
          setIsLoadingSession(false);
        }
      }
    }

    let unsubscribe: () => void = () => undefined;

    try {
      unsubscribe = subscribeToAuthState((nextSession, event) => {
        if (isMounted) {
          setSession(nextSession);
          setIsLoadingSession(false);
          if (event === 'PASSWORD_RECOVERY') {
            setIsPasswordRecovery(true);
            setError('');
            setMessage('');
          }
        }
      });
    } catch (caughtError) {
      if (isMounted) {
        setError(caughtError instanceof Error ? caughtError.message : t('auth.errorFallback'));
        setIsLoadingSession(false);
      }
    }

    loadSession();

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, [onGetCurrentSession, subscribeToAuthState, t]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setMessage('');

    if (authMode === 'forgotPassword') {
      try {
        setIsSendingPasswordReset(true);
        await onSendPasswordResetEmail(email);
        setPendingConfirmationEmail('');
        setMessage('If an account exists for this email, a password reset link has been sent.');
      } catch (caughtError) {
        setError(caughtError instanceof Error ? caughtError.message : t('auth.errorFallback'));
      } finally {
        setIsSendingPasswordReset(false);
      }
      return;
    }

    if (!showMagicLink) {
      try {
        setIsSubmittingPassword(true);
        if (authMode === 'signIn') {
          await onSignInWithPassword(email, password);
          const currentSession = await onGetCurrentSession();
          setSession(currentSession);
          setPendingConfirmationEmail('');
          setMessage('Signed in.');
        } else {
          const nextSession = await onSignUpWithPassword(email, password);
          if (nextSession) {
            setSession(nextSession);
            setPendingConfirmationEmail('');
            setMessage('Signed in.');
          } else {
            setPendingConfirmationEmail(email);
            setMessage('Email confirmation required. Check your inbox before signing in.');
          }
        }
      } catch (caughtError) {
        setError(caughtError instanceof Error ? caughtError.message : t('auth.errorFallback'));
      } finally {
        setIsSubmittingPassword(false);
      }
      return;
    }

    try {
      setIsSendingMagicLink(true);
      await onSignIn(email);
      setPendingConfirmationEmail('');
      setMessage(t('auth.checkEmail'));
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : t('auth.errorFallback'));
    } finally {
      setIsSendingMagicLink(false);
    }
  }

  async function handleResendConfirmation() {
    const confirmationEmail = pendingConfirmationEmail || email;
    setError('');
    setMessage('');
    setIsResendingConfirmation(true);

    try {
      await onResendSignupConfirmation(confirmationEmail);
      setPendingConfirmationEmail(confirmationEmail);
      setMessage('Confirmation email resent.');
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : t('auth.errorFallback'));
    } finally {
      setIsResendingConfirmation(false);
    }
  }

  async function handleUpdatePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setMessage('');

    if (newPassword !== confirmNewPassword) {
      setError('Passwords do not match.');
      return;
    }

    try {
      setIsUpdatingPassword(true);
      await onUpdatePassword(newPassword);
      setNewPassword('');
      setConfirmNewPassword('');
      setIsPasswordRecovery(false);
      setMessage('Password updated.');
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : t('auth.errorFallback'));
    } finally {
      setIsUpdatingPassword(false);
    }
  }

  async function handleSignOut() {
    setError('');
    setMessage('');

    try {
      await onSignOut();
      setSession(null);
      setIsPasswordRecovery(false);
      setNewPassword('');
      setConfirmNewPassword('');
      setPendingConfirmationEmail('');
      setMessage(t('auth.signedOut'));
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : t('auth.errorFallback'));
    }
  }

  async function handleRunSmokeTest() {
    setError('');
    setMessage('');
    setSmokeTestResult(null);
    setIsRunningSmokeTest(true);

    try {
      const result = await onRunSupabaseCrudSmokeTest();
      setSmokeTestResult(result as SupabaseCrudSmokeResult);
      setMessage('Supabase CRUD smoke test passed.');
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : 'Supabase CRUD smoke test failed.');
    } finally {
      setIsRunningSmokeTest(false);
    }
  }

  return (
    <section className="auth-page">
      <section className="auth-page__sheet">
        <header className="auth-page__masthead">
        <SectionHeading
          as="h1"
          className="auth-page__heading"
          eyebrow={t('auth.eyebrow')}
          title={t('auth.title')}
        />
          <span aria-hidden="true" className="auth-page__register-mark" />
        </header>

        <div className="auth-page__content">
          <div aria-live="polite" className="auth-page__notices">
            {isLoadingSession ? <p className="auth-page__notice" role="status">{t('auth.loading')}</p> : null}
            {!isLoadingSession && isSendingMagicLink ? <p className="auth-page__notice" role="status">Sending magic link...</p> : null}
            {!isLoadingSession && message ? <p className="auth-page__notice" role="status">{message}</p> : null}
            {!isLoadingSession && error ? <p className="auth-page__notice auth-page__notice--error" role="alert">{error}</p> : null}
          </div>

          {!isLoadingSession && session && isPasswordRecovery ? (
          <form className="auth-page__form" onSubmit={handleUpdatePassword}>
            <h2>Set a new password</h2>
            <Field label="New password">
              <Input
                id="new-password"
                type="password"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                disabled={isUpdatingPassword}
                minLength={6}
                required
              />
            </Field>
            <Field label="Confirm new password">
              <Input
                id="confirm-new-password"
                type="password"
                value={confirmNewPassword}
                onChange={(event) => setConfirmNewPassword(event.target.value)}
                disabled={isUpdatingPassword}
                minLength={6}
                required
              />
            </Field>
            <ActionBar className="auth-page__actions">
              <Button type="submit" disabled={isUpdatingPassword} variant="primary">
                {isUpdatingPassword ? 'Updating password...' : 'Update password'}
              </Button>
            </ActionBar>
          </form>
        ) : null}

        {!isLoadingSession && session && !isPasswordRecovery ? (
          <section className="auth-page__account-state">
            <p className="auth-page__account-label">{t('auth.signedIn')}</p>
            {session.isDemo ? <p className="auth-page__notice" role="status">Demo Mode：当前不是 Supabase 真实登录</p> : null}
            <p className="auth-page__account-email">
              {t('auth.signedInAs')}: {session.user.email ?? ''}
            </p>
            {smokeTestResult ? (
              <div className="auth-page__smoke-result" role="status">
                <p>Smoke test user: {smokeTestResult.userId}</p>
                <p>Inserted row: {smokeTestResult.insertedId}</p>
                <p>Updated focus: {smokeTestResult.updatedFocusArea}</p>
                <p>Deleted: {smokeTestResult.deleted ? 'yes' : 'no'}</p>
              </div>
            ) : null}
            <ActionBar className="auth-page__actions">
              {!session.isDemo ? (
                <Button type="button" onClick={handleRunSmokeTest} disabled={isRunningSmokeTest}>
                  {isRunningSmokeTest ? 'Running Supabase CRUD smoke test...' : 'Run Supabase CRUD smoke test'}
                </Button>
              ) : null}
              <Button type="button" onClick={handleSignOut} variant="primary">
                {t('auth.signOut')}
              </Button>
            </ActionBar>
          </section>
        ) : null}

        {!isLoadingSession && !session ? (
          <form className="auth-page__form" onSubmit={handleSubmit}>
            {authMode !== 'forgotPassword' ? (
              <div aria-label="Authentication mode" className="auth-page__mode">
                <Button
                  type="button"
                  variant="ghost"
                  aria-pressed={authMode === 'signIn'}
                  onClick={() => {
                    setAuthMode('signIn');
                    setShowMagicLink(false);
                    setError('');
                    setMessage('');
                    setPendingConfirmationEmail('');
                  }}
                >
                  Use existing account
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  aria-pressed={authMode === 'signUp'}
                  onClick={() => {
                    setAuthMode('signUp');
                    setShowMagicLink(false);
                    setError('');
                    setMessage('');
                    setPendingConfirmationEmail('');
                  }}
                >
                  Register new account
                </Button>
              </div>
            ) : (
              <h2>Reset password</h2>
            )}
            <Field label={t('auth.email')}>
              <Input
                id="email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                disabled={isSendingMagicLink || isSendingPasswordReset || isSubmittingPassword}
                required
              />
            </Field>
            {authMode === 'forgotPassword' ? (
              <ActionBar className="auth-page__actions">
                <Button type="submit" disabled={isSendingPasswordReset} variant="primary">
                  {isSendingPasswordReset ? 'Sending password reset link...' : 'Send password reset link'}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setAuthMode('signIn');
                    setError('');
                    setMessage('');
                  }}
                >
                  Back to sign in
                </Button>
              </ActionBar>
            ) : !showMagicLink ? (
              <>
                <Field label="Password">
                  <Input
                    id="password"
                    type="password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    disabled={isSubmittingPassword}
                    minLength={6}
                    required
                  />
                </Field>
                <ActionBar className="auth-page__actions">
                  <Button type="submit" disabled={isSubmittingPassword} variant="primary">
                    {isSubmittingPassword
                      ? authMode === 'signIn'
                        ? 'Signing in...'
                        : 'Creating account...'
                      : authMode === 'signIn'
                        ? 'Sign in'
                        : 'Create account'}
                  </Button>
                  {pendingConfirmationEmail ? (
                    <Button type="button" onClick={handleResendConfirmation} disabled={isResendingConfirmation}>
                      {isResendingConfirmation ? 'Resending confirmation email...' : 'Resend confirmation email'}
                    </Button>
                  ) : null}
                  <Button type="button" onClick={() => setShowMagicLink(true)}>
                    Send a magic link instead
                  </Button>
                  {authMode === 'signIn' ? (
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => {
                        setAuthMode('forgotPassword');
                        setShowMagicLink(false);
                        setError('');
                        setMessage('');
                        setPendingConfirmationEmail('');
                      }}
                    >
                      Forgot password?
                    </Button>
                  ) : null}
                </ActionBar>
              </>
            ) : (
              <ActionBar className="auth-page__actions">
                <Button type="submit" disabled={isSendingMagicLink} variant="primary">
                  {isSendingMagicLink ? 'Sending magic link...' : t('auth.sendMagicLink')}
                </Button>
                <Button type="button" onClick={() => setShowMagicLink(false)} variant="ghost">
                  Use password instead
                </Button>
              </ActionBar>
            )}
            {testLoginEmail ? (
              <Button className="auth-page__test-email" type="button" onClick={() => setEmail(testLoginEmail)} variant="ghost">
                {t('auth.useTestEmail')}
              </Button>
            ) : null}
          </form>
        ) : null}
        </div>
      </section>
    </section>
  );
}
