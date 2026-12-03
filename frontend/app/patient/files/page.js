'use client';

import { PageHeader, Panel } from '@/components/ui';
import FilesPanel from '@/components/FilesPanel';
import { useI18n } from '@/lib/i18n';

export default function PatientFiles() {
  const { t } = useI18n();
  return (
    <>
      <PageHeader title={t('nav.My files')} description="Upload old reports, scans and discharge papers from other hospitals. Your doctors at Medihome can see them during your visit." />
      <Panel><FilesPanel /></Panel>
    </>
  );
}
