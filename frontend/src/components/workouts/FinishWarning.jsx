// Asked before finishing a workout with sets not logged. Closed when `text` is empty.

import { t } from '@/lib/i18n.js';
import Modal from '@/components/ui/Modal.jsx';
import AppButton from '@/components/ui/AppButton.jsx';

export default function FinishWarning({ text, onBack, onConfirm }) {
  return (
    <Modal open={Boolean(text)} title={t('Finish the workout?')} onClose={onBack}>
      <div className="flex flex-col gap-3 p-4">
        <p className="text-sm">{text}</p>
        <AppButton type="button" block size="lg" onClick={onBack}>
          {t('Back to the workout')}
        </AppButton>
        <AppButton type="button" block variant="outline" onClick={onConfirm}>
          {t('Finish anyway')}
        </AppButton>
      </div>
    </Modal>
  );
}
