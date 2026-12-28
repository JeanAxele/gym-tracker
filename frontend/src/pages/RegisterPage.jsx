// RegisterPage - centered auth card with the RegisterForm and a link to login.

import { t } from '@/lib/i18n.js';
import { Link } from 'react-router-dom';
import LanguageSelect from '@/components/ui/LanguageSelect.jsx';
import AuthCard from '@/components/ui/AuthCard.jsx';
import RegisterForm from '@/components/auth/RegisterForm.jsx';

export default function RegisterPage() {
  return (
    <main className="flex min-h-dvh flex-col justify-center px-4 py-10 pt-safe">
      <div className="mx-auto w-full max-w-sm">
        <AuthCard
          title={t('Create your account')}
          subtitle={t('Start logging your training today')}
          footer={
            <>
              {t('Already have an account?')}{' '}
              <Link
                to="/login"
                className="font-semibold text-primary underline-offset-4 hover:underline"
              >
                {t('Sign in')}
              </Link>
            </>
          }
        >
          <RegisterForm />
        </AuthCard>
        <div className="mt-6 px-2">
          <LanguageSelect />
        </div>
      </div>
    </main>
  );
}
