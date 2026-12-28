// LoginPage - centered auth card with the LoginForm and a link to register.

import { t } from '@/lib/i18n.js';
import { Link } from 'react-router-dom';
import LanguageSelect from '@/components/ui/LanguageSelect.jsx';
import AuthCard from '@/components/ui/AuthCard.jsx';
import LoginForm from '@/components/auth/LoginForm.jsx';

export default function LoginPage() {
  return (
    <main className="flex min-h-dvh flex-col justify-center px-4 py-10 pt-safe">
      <div className="mx-auto w-full max-w-sm">
        <AuthCard
          title={t('Welcome back')}
          subtitle={t('Sign in to track your workouts')}
          footer={
            <>
              {t('New here?')}{' '}
              <Link
                to="/register"
                className="font-semibold text-primary underline-offset-4 hover:underline"
              >
                {t('Create an account')}
              </Link>
            </>
          }
        >
          <LoginForm />
        </AuthCard>
        <div className="mt-6 px-2">
          <LanguageSelect />
        </div>
      </div>
    </main>
  );
}
