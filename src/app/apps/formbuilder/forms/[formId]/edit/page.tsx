import FormEditor from '@/components/form-editor';

export default async function EditFormPage({
  params,
}: {
  params: Promise<{ formId: string }>;
}) {
  return <FormEditor params={await params} />;
}
