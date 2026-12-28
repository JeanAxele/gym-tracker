// NotFoundPage - friendly 404 with a route back into the app.

import { t } from '@/lib/i18n.js';
import { Link } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { buttonVariants } from '@/components/ui/AppButton.jsx';

export default function NotFoundPage() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 px-6 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10 text-primary">
        <Compass className="h-8 w-8" aria-hidden="true" />
      </div>
      <div className="space-y-1">
        <h1 className="text-3xl font-bold tracking-tight">{t('Page not found')}</h1>
        <p className="text-sm text-muted-foreground">
          {t("The page you're looking for doesn't exist.")}
        </p>
      </div>
      <Link to="/home" className={buttonVariants({ size: 'lg' })}>
        {t('Back to home')}
      </Link>
    </main>
  );
}
